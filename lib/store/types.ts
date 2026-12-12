import type {
  AgentRow,
  AssetRow,
  MessageRow,
  ProfileRow,
  RunCostRow,
  TranscriptRow,
  VersionRow,
} from "../db.types";

type Ins<T, Req extends keyof T> = Partial<T> & Pick<T, Req>;

/**
 * Everything the app reads and writes, behind one interface.
 * Two backends: Supabase (production) and a JSON file on disk (local testing).
 * Every call that reads user data takes userId so both backends scope the same way.
 */
export interface Store {
  readonly kind: "supabase" | "local";

  getProfile(userId: string): Promise<ProfileRow | null>;

  createAsset(a: Ins<AssetRow, "user_id" | "type" | "r2_key" | "name">): Promise<AssetRow>;
  getAsset(userId: string, id: string): Promise<AssetRow | null>;
  updateAsset(id: string, patch: Partial<AssetRow>): Promise<void>;

  createAgent(a: Ins<AgentRow, "user_id">): Promise<AgentRow>;
  getAgent(userId: string, id: string): Promise<AgentRow | null>;
  /** Job-side lookup by id only (the job is trusted). */
  getAgentById(id: string): Promise<AgentRow | null>;
  listAgents(userId: string, limit?: number): Promise<AgentRow[]>;
  updateAgent(id: string, patch: Partial<AgentRow>): Promise<void>;

  getTranscript(assetId: string): Promise<TranscriptRow | null>;
  saveTranscript(t: Ins<TranscriptRow, "user_id" | "asset_id" | "words">): Promise<void>;

  latestVersionNumber(agentId: string): Promise<number>;
  createVersion(v: Ins<VersionRow, "agent_id" | "user_id" | "number" | "edit_list">): Promise<VersionRow>;
  listVersions(userId: string, agentId: string): Promise<VersionRow[]>;
  getVersion(userId: string, agentId: string, versionId: string): Promise<VersionRow | null>;

  createMessage(m: Ins<MessageRow, "agent_id" | "user_id" | "role" | "content">): Promise<void>;
  listMessages(userId: string, agentId: string): Promise<MessageRow[]>;

  insertRunCost(c: Ins<RunCostRow, "user_id" | "agent_id">): Promise<void>;

  /** For /setup: throws if the backend is unusable. */
  healthCheck(): Promise<string>;
}
