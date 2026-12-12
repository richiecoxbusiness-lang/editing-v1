# Cutroom: AI editing agents for short-form video

Creators drop raw footage and get back a post-ready 9:16 edit. Each video is an
**agent**, and every edit runs as a **job on a queue** (Trigger.dev), so agents run
side by side and never block the web app.

> "Cutroom" is a placeholder name. Change it in `app/layout.tsx` and `components/AppHeader.tsx`.

## Test the product on your computer (no Supabase, R2 or Trigger.dev)

You need Node 20+, ffmpeg (`brew install ffmpeg` on Mac), and two keys in a file
called `.env.local` in the project folder:

```
ANTHROPIC_API_KEY=sk-ant-...
ELEVENLABS_API_KEY=...
```

Then:

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000, click **Get started**, drop a video. There's no
sign-in. Everything is saved in a `.data/` folder: uploads, renders and the
list of agents. Jobs run inside the app itself. Open http://localhost:3000/setup to see what is connected.

To try the flow with no keys at all, run `FAKE_AI=1 npm run dev`. The captions
will be made up, but upload, the agent, rendering, preview and download all
run for real.

Each service switches on when its keys are present:

| Keys present | Used for | Without them |
|---|---|---|
| Supabase | database | `.data/db.json` |
| R2 | file storage | `.data/files/` |
| Trigger.dev | job queue | runs inside the app |
| `AUTH_MODE=google` (+ Supabase anon key) | Google sign-in | no sign-in, single owner |

**Vercel:** the Vercel site needs Supabase, R2 and Trigger.dev, because Vercel can't
store files or render video. Until those are set up, test on your computer.

## How an edit works

```
upload ─▶ R2 ─▶ agent row ─▶ Trigger.dev job "agent-run"
                               1. FFmpeg: 1080x1920 30fps proxy (cached on the asset)
                               2. ElevenLabs Scribe: word timestamps (cached per file)
                               3. Claude: word-level EditPlan (keep/reorder words, hook, zooms)
                               4. lib/timeline.ts: plan ─▶ exact EditList (cuts, captions, zooms)
                               5. Remotion: EditList ─▶ MP4 ─▶ R2
                               6. versions row + agent status ─▶ Supabase Realtime ─▶ browser
```

Claude never edits video and never has to output exact timestamps. It picks
**which words** to keep and in what order; `lib/timeline.ts` computes the exact
cut points from the word timestamps, removes pauses and "um"s, and builds the
captions from the surviving words. That keeps captions in sync. The
`EditList` (`lib/editList.ts`) is what gets stored, revised and rendered.

## Folder structure

```
app/
  page.tsx                     landing
  login/page.tsx               Google sign-in
  auth/callback/route.ts       OAuth code exchange
  dashboard/page.tsx           upload + agent cards (live status)
  agents/[id]/page.tsx         preview left, agent panel right
  api/uploads/route.ts         create asset + presigned R2 upload URL
  api/agents/route.ts          create agent + queue its run
  api/agents/[id]/retry/       retry a failed agent
  api/agents/[id]/video/       signed URL for preview / download
components/                    UploadCard, AgentGrid, AgentLive, StatusBadge…
jobs/agentRun.ts               the agent pipeline (Trigger.dev task)
lib/
  editList.ts                  Zod schema for the edit list
  plan.ts                      Claude planner (structured output)
  timeline.ts                  plan → edit list: cuts, captions, zooms
  transcribe.ts                ElevenLabs Scribe
  media.ts                     FFmpeg / FFprobe helpers
  render/renderEditList.ts     Remotion render
  render/remotion/             the Remotion composition (captions, zooms, hook)
  r2.ts                        Cloudflare R2 (S3 API)
  costs.ts                     cost-per-run estimate
  supabase/                    browser, server and service-role clients
  db.types.ts                  table types
proxy.ts                       session refresh + auth gate (Next 16 "middleware")
supabase/migrations/           schema + row-level security
scripts/edit-local.ts          run the whole pipeline on a local file
scripts/test-timeline.ts       tests for the timing math
trigger.config.ts              Trigger.dev build (ffmpeg, Chrome libs)
```

## Setup

### 1. Keys to collect

Everything goes in `.env.local` (copy `.env.example`). Phase 1 needs:

| Service | Keys | Where |
|---|---|---|
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API |
| Cloudflare R2 | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | R2 → Manage API tokens (Object Read & Write) |
| Trigger.dev | `TRIGGER_PROJECT_REF`, `TRIGGER_SECRET_KEY` | Project → API keys |
| Anthropic | `ANTHROPIC_API_KEY` | console.anthropic.com → API keys |
| ElevenLabs | `ELEVENLABS_API_KEY` | Settings → API keys (Speech to Text) |
| Google OAuth | client ID + secret (entered in Supabase, not in `.env`) | Google Cloud Console → Credentials |

### 2. Supabase

1. Create a project. Run `supabase/migrations/0001_init.sql` in the SQL editor
   (or `npx supabase db push`).
2. Authentication → Providers → Google: paste the Google OAuth client ID/secret.
   In Google Cloud, add `https://<project>.supabase.co/auth/v1/callback` as an
   authorized redirect URI.
3. Authentication → URL Configuration: site URL `http://localhost:3000`, and add
   `http://localhost:3000/auth/callback` (plus your Vercel URL later) to redirect URLs.

### 3. Cloudflare R2

Create a bucket (e.g. `editing-agents`). The browser uploads straight to R2, so
add this CORS policy (bucket → Settings → CORS):

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000", "https://your-app.vercel.app"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

### 4. Trigger.dev

Create a project, put its ref and dev secret key in `.env.local`. With
`trigger.dev dev`, jobs run **on your machine**, so you need `ffmpeg` installed
locally (`brew install ffmpeg`). Remotion downloads its own headless Chrome the
first time it renders.

### 5. Run it

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run trigger:dev
```

Open http://localhost:3000, sign in with Google, drop a video.

## Testing Phase 1

1. Sign in with Google: you land on `/dashboard`.
2. Drop a raw talking-head video (with an optional note) → **Edit this video**.
3. You're taken to the agent page. The status moves live through
   Transcribing → Planning → Rendering N% → Ready, with no refresh.
4. The edit plays on the left; the agent's summary of what it cut and why is on the right.
5. **Download MP4** gives a 1080x1920 file.
6. Check: dead air, false starts and "um"s are gone; the strongest line is at the
   front with hook text; captions are white, black outline, 2–3 words, no
   punctuation, and in sync; there are punch-in zooms.
7. Failure path: upload a video with no audio. The agent shows a readable error and a Retry button.
8. Costs: `select * from run_costs` shows transcription seconds, Claude tokens,
   render seconds and an estimated USD per run.

**Fast quality loop without the web app.** Needs only `ANTHROPIC_API_KEY` and
`ELEVENLABS_API_KEY` in `.env.local`, plus ffmpeg:

```bash
npm run edit:local -- ~/Movies/raw.mp4 --note "keep it under 40 seconds"
```

It writes `out/raw.mp4`, plus `out/raw.edit.json` (the plan and edit list) and a
cached transcript, so re-runs only re-plan and re-render. Add `--fake` to test
rendering alone with no API calls.

```bash
npm test
```

runs the timing-math tests.

## Deploy

- **Vercel:** import the repo and add the env vars (`TRIGGER_SECRET_KEY` = the prod key).
- **Trigger.dev:** `npm run trigger:deploy`, then add the job's env vars in the
  Trigger.dev dashboard (Supabase URL + service role, R2, Anthropic, ElevenLabs,
  optional Remotion license). Jobs render on `large-1x` machines.
- Add the production URL to Supabase redirect URLs and to R2 CORS.

## Notes

- **Remotion license:** Remotion is free for individuals and companies of up to 3
  people. A company of more than 3 people needs a company license before charging customers.
  Set `REMOTION_LICENSE_KEY` once you have one.
- **Concurrency:** runs are keyed by user (`concurrencyKey = userId`) with
  `AGENT_CONCURRENCY_PER_USER` slots each. Phase 5 sets this per plan.
- **Cost estimates** use the unit prices in `lib/costs.ts`; override with the
  `COST_*` env vars to match your bills.
