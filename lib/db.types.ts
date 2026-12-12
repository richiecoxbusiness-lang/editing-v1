/**
 * Hand-written to match supabase/migrations. Regenerate with
 *   npx supabase gen types typescript --project-id <ref> > lib/db.types.ts
 * once the project exists (keep the Row aliases at the bottom).
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Table<Row, Required extends keyof Row = never> = {
  Row: Row;
  Insert: Partial<Row> & Pick<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};

export type AgentStatus =
  | "queued" | "transcribing" | "planning" | "finding_overlays" | "rendering" | "ready" | "revising" | "failed";

export type ProfileRow = {
  id: string;
  email: string | null;
  plan: string;
  concurrent_agent_limit: number;
  saved_style_rules: Json;
  caption_style: Json;
  created_at: string;
};
export type AssetRow = {
  id: string;
  user_id: string;
  type: "footage" | "logo" | "product" | "gif" | "music" | "overlay" | "reference";
  r2_key: string;
  name: string;
  content_type: string | null;
  size_bytes: number | null;
  duration: number | null;
  width: number | null;
  height: number | null;
  proxy_r2_key: string | null;
  tags: string[];
  status: "uploading" | "ready" | "failed";
  created_at: string;
};
export type AgentRow = {
  id: string;
  user_id: string;
  title: string;
  status: AgentStatus;
  status_detail: string | null;
  error: string | null;
  source_asset_ids: string[];
  reference_asset_ids: string[];
  note: string | null;
  current_version_id: string | null;
  run_id: string | null;
  created_at: string;
  updated_at: string;
};
export type VersionRow = {
  id: string;
  agent_id: string;
  user_id: string;
  number: number;
  edit_list: Json;
  plan: Json | null;
  render_r2_key: string | null;
  duration: number | null;
  created_at: string;
};
export type MessageRow = {
  id: string;
  agent_id: string;
  user_id: string;
  role: "user" | "agent";
  content: string;
  version_id: string | null;
  created_at: string;
};
export type StyleProfileRow = {
  id: string;
  user_id: string;
  reference_asset_id: string;
  profile: Json;
  created_at: string;
};
export type TranscriptRow = {
  id: string;
  user_id: string;
  asset_id: string;
  language: string | null;
  words: Json;
  events: Json;
  created_at: string;
};
export type RunCostRow = {
  id: string;
  user_id: string;
  agent_id: string;
  version_id: string | null;
  run_id: string | null;
  kind: "initial" | "revision";
  transcription_seconds: number;
  claude_model: string | null;
  claude_input_tokens: number;
  claude_output_tokens: number;
  claude_cache_read_tokens: number;
  claude_cache_write_tokens: number;
  render_seconds: number;
  output_seconds: number;
  estimated_usd: number | null;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<ProfileRow, "id">;
      assets: Table<AssetRow, "user_id" | "type" | "r2_key" | "name">;
      agents: Table<AgentRow, "user_id">;
      versions: Table<VersionRow, "agent_id" | "user_id" | "number" | "edit_list">;
      messages: Table<MessageRow, "agent_id" | "user_id" | "role" | "content">;
      style_profiles: Table<StyleProfileRow, "user_id" | "reference_asset_id" | "profile">;
      transcripts: Table<TranscriptRow, "user_id" | "asset_id" | "words">;
      run_costs: Table<RunCostRow, "user_id" | "agent_id">;
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
