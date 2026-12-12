-- AI editing agents: initial schema. Row-level security is on for every table:
-- users only ever see their own rows. Background jobs use the service role.

create extension if not exists "pgcrypto";

-- profiles -------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  plan text not null default 'trial',
  concurrent_agent_limit int not null default 1,
  saved_style_rules jsonb not null default '[]'::jsonb,  -- string[]
  caption_style jsonb not null default '{
    "font": "Montserrat", "size": 78, "color": "#FFFFFF",
    "outline": {"color": "#000000", "width": 10},
    "position": "lower", "punctuation": false, "uppercase": false, "wordsPerLine": 3
  }'::jsonb,
  created_at timestamptz not null default now()
);

-- Create a profile for every new auth user.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- assets ---------------------------------------------------------------------
create table public.assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('footage','logo','product','gif','music','overlay','reference')),
  r2_key text not null,
  name text not null,
  content_type text,
  size_bytes bigint,
  duration numeric,           -- seconds, for video/audio
  width int,
  height int,
  proxy_r2_key text,          -- normalized 1080x1920 proxy (footage)
  tags text[] not null default '{}',
  status text not null default 'uploading' check (status in ('uploading','ready','failed')),
  created_at timestamptz not null default now()
);
create index assets_user_idx on public.assets (user_id, created_at desc);

-- agents ---------------------------------------------------------------------
create table public.agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled edit',
  status text not null default 'queued' check (status in
    ('queued','transcribing','planning','finding_overlays','rendering','ready','revising','failed')),
  status_detail text,         -- e.g. "Rendering 45%"
  error text,                 -- readable error when status = failed
  source_asset_ids uuid[] not null default '{}',
  reference_asset_ids uuid[] not null default '{}',
  note text,
  current_version_id uuid,
  run_id text,                -- Trigger.dev run id of the latest job
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index agents_user_idx on public.agents (user_id, created_at desc);

-- versions -------------------------------------------------------------------
create table public.versions (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  number int not null,
  edit_list jsonb not null,
  plan jsonb,                 -- Claude's word-level plan the edit list was built from
  render_r2_key text,
  duration numeric,
  created_at timestamptz not null default now(),
  unique (agent_id, number)
);

alter table public.agents
  add constraint agents_current_version_fk
  foreign key (current_version_id) references public.versions(id) on delete set null;

-- messages (chat revisions, Phase 2) -------------------------------------------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','agent')),
  content text not null,
  version_id uuid references public.versions(id) on delete set null,
  created_at timestamptz not null default now()
);
create index messages_agent_idx on public.messages (agent_id, created_at);

-- style_profiles (references, Phase 3) ------------------------------------------
create table public.style_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reference_asset_id uuid not null unique references public.assets(id) on delete cascade,
  profile jsonb not null,
  created_at timestamptz not null default now()
);

-- transcripts (cached per source file) ----------------------------------------
create table public.transcripts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  asset_id uuid not null unique references public.assets(id) on delete cascade,
  language text,
  words jsonb not null,       -- TranscriptWord[]
  events jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- run_costs: what each agent run cost, to measure cost per video ---------------
create table public.run_costs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  version_id uuid references public.versions(id) on delete set null,
  run_id text,
  kind text not null default 'initial' check (kind in ('initial','revision')),
  transcription_seconds numeric not null default 0,  -- 0 when the transcript was cached
  claude_model text,
  claude_input_tokens int not null default 0,
  claude_output_tokens int not null default 0,
  claude_cache_read_tokens int not null default 0,
  claude_cache_write_tokens int not null default 0,
  render_seconds numeric not null default 0,
  output_seconds numeric not null default 0,
  estimated_usd numeric(10,4),
  created_at timestamptz not null default now()
);
create index run_costs_agent_idx on public.run_costs (agent_id);

-- Row-level security -----------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.assets enable row level security;
alter table public.agents enable row level security;
alter table public.versions enable row level security;
alter table public.messages enable row level security;
alter table public.style_profiles enable row level security;
alter table public.transcripts enable row level security;
alter table public.run_costs enable row level security;

-- Profiles: read own; update only the user-editable style fields (plan and
-- limits are set by the server / Stripe webhook).
create policy "own profile read" on public.profiles for select using (id = auth.uid());
create policy "own profile update" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from authenticated;
grant update (saved_style_rules, caption_style) on public.profiles to authenticated;

create policy "own assets" on public.assets for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own agents" on public.agents for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own messages" on public.messages for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Written only by jobs (service role); users can read their own.
create policy "own versions read" on public.versions for select using (user_id = auth.uid());
create policy "own style profiles read" on public.style_profiles for select using (user_id = auth.uid());
create policy "own transcripts read" on public.transcripts for select using (user_id = auth.uid());
create policy "own run costs read" on public.run_costs for select using (user_id = auth.uid());

-- Users may not set job-owned agent fields directly.
revoke update on public.agents from authenticated;
grant update (title, note) on public.agents to authenticated;

-- updated_at
create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger agents_touch before update on public.agents
  for each row execute function public.touch_updated_at();

-- Live status on the dashboard (Supabase Realtime respects RLS).
alter publication supabase_realtime add table public.agents, public.versions, public.messages;
