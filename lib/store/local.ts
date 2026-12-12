import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type {
  AgentRow,
  AssetRow,
  MessageRow,
  ProfileRow,
  RunCostRow,
  TranscriptRow,
  VersionRow,
} from "../db.types";
import { DEFAULT_CAPTION_STYLE } from "../editList";
import type { Store } from "./types";

/**
 * Local testing backend: one JSON file at .data/db.json.
 * Reads and writes are synchronous, so operations never interleave inside the
 * single Next.js process that runs both the web app and the jobs locally.
 */
type DB = {
  profiles: ProfileRow[];
  assets: AssetRow[];
  agents: AgentRow[];
  versions: VersionRow[];
  messages: MessageRow[];
  transcripts: TranscriptRow[];
  run_costs: RunCostRow[];
};

export const DATA_DIR = path.resolve(process.cwd(), ".data");
const FILE = path.join(DATA_DIR, "db.json");

function load(): DB {
  if (!existsSync(FILE)) {
    return { profiles: [], assets: [], agents: [], versions: [], messages: [], transcripts: [], run_costs: [] };
  }
  return JSON.parse(readFileSync(FILE, "utf8"));
}

function save(db: DB) {
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(db));
  renameSync(tmp, FILE);
}

function tx<T>(fn: (db: DB) => T): T {
  const db = load();
  const out = fn(db);
  save(db);
  return out;
}

const now = () => new Date().toISOString();

export function localStore(): Store {
  return {
    kind: "local",
    async getProfile(userId) {
      return (
        load().profiles.find((p) => p.id === userId) ?? {
          id: userId,
          email: null,
          plan: "local",
          concurrent_agent_limit: 3,
          saved_style_rules: [],
          caption_style: DEFAULT_CAPTION_STYLE,
          created_at: now(),
        }
      );
    },
    async createAsset(a) {
      return tx((db) => {
        const row: AssetRow = {
          id: randomUUID(), content_type: null, size_bytes: null, duration: null, width: null, height: null,
          proxy_r2_key: null, tags: [], status: "uploading", created_at: now(), ...a,
        };
        db.assets.push(row);
        return row;
      });
    },
    async getAsset(userId, id) {
      return load().assets.find((a) => a.id === id && a.user_id === userId) ?? null;
    },
    async updateAsset(id, patch) {
      tx((db) => {
        const a = db.assets.find((x) => x.id === id);
        if (a) Object.assign(a, patch);
      });
    },
    async createAgent(a) {
      return tx((db) => {
        const row: AgentRow = {
          id: randomUUID(), title: "Untitled edit", status: "queued", status_detail: null, error: null,
          source_asset_ids: [], reference_asset_ids: [], note: null, current_version_id: null, run_id: null,
          created_at: now(), updated_at: now(), ...a,
        };
        db.agents.push(row);
        return row;
      });
    },
    async getAgent(userId, id) {
      return load().agents.find((a) => a.id === id && a.user_id === userId) ?? null;
    },
    async getAgentById(id) {
      return load().agents.find((a) => a.id === id) ?? null;
    },
    async listAgents(userId, limit = 100) {
      return load()
        .agents.filter((a) => a.user_id === userId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, limit);
    },
    async updateAgent(id, patch) {
      tx((db) => {
        const a = db.agents.find((x) => x.id === id);
        if (a) Object.assign(a, patch, { updated_at: now() });
      });
    },
    async getTranscript(assetId) {
      return load().transcripts.find((t) => t.asset_id === assetId) ?? null;
    },
    async saveTranscript(t) {
      tx((db) => {
        db.transcripts.push({ id: randomUUID(), language: null, events: [], created_at: now(), ...t });
      });
    },
    async latestVersionNumber(agentId) {
      return Math.max(0, ...load().versions.filter((v) => v.agent_id === agentId).map((v) => v.number));
    },
    async createVersion(v) {
      return tx((db) => {
        const row: VersionRow = { id: randomUUID(), plan: null, render_r2_key: null, duration: null, created_at: now(), ...v };
        db.versions.push(row);
        return row;
      });
    },
    async listVersions(userId, agentId) {
      return load()
        .versions.filter((v) => v.agent_id === agentId && v.user_id === userId)
        .sort((a, b) => b.number - a.number);
    },
    async getVersion(userId, agentId, versionId) {
      return load().versions.find((v) => v.id === versionId && v.agent_id === agentId && v.user_id === userId) ?? null;
    },
    async createMessage(m) {
      tx((db) => {
        db.messages.push({ id: randomUUID(), version_id: null, created_at: now(), ...m });
      });
    },
    async listMessages(userId, agentId) {
      return load()
        .messages.filter((m) => m.agent_id === agentId && m.user_id === userId)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
    },
    async insertRunCost(c) {
      tx((db) => {
        db.run_costs.push({
          id: randomUUID(), version_id: null, run_id: null, kind: "initial", transcription_seconds: 0,
          claude_model: null, claude_input_tokens: 0, claude_output_tokens: 0, claude_cache_read_tokens: 0,
          claude_cache_write_tokens: 0, render_seconds: 0, output_seconds: 0, estimated_usd: null,
          created_at: now(), ...c,
        });
      });
    },
    async healthCheck() {
      tx(() => undefined);
      return `Saving to ${path.relative(process.cwd(), FILE)} on this computer (Supabase not set up)`;
    },
  } satisfies Store;
}
