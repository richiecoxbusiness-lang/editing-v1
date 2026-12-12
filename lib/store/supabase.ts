import type { Json } from "../db.types";
import { supabaseAdmin } from "../supabase/admin";
import type { Store } from "./types";

/** Supabase backend. Uses the service role and filters by user_id explicitly. */
export function supabaseStore(): Store {
  const db = () => supabaseAdmin();
  const must = <T>(r: { data: T | null; error: { message: string } | null }, what: string): T => {
    if (r.error) throw new Error(`Database (${what}): ${r.error.message}`);
    return r.data as T;
  };
  const ok = (r: { error: { message: string } | null }, what: string) => {
    if (r.error) throw new Error(`Database (${what}): ${r.error.message}`);
  };

  return {
    kind: "supabase",
    async getProfile(userId) {
      return must(await db().from("profiles").select("*").eq("id", userId).maybeSingle(), "profile");
    },
    async createAsset(a) {
      return must(await db().from("assets").insert(a).select("*").single(), "create asset");
    },
    async getAsset(userId, id) {
      return must(await db().from("assets").select("*").eq("id", id).eq("user_id", userId).maybeSingle(), "asset");
    },
    async updateAsset(id, patch) {
      ok(await db().from("assets").update(patch).eq("id", id), "update asset");
    },
    async createAgent(a) {
      return must(await db().from("agents").insert(a).select("*").single(), "create agent");
    },
    async getAgent(userId, id) {
      return must(await db().from("agents").select("*").eq("id", id).eq("user_id", userId).maybeSingle(), "agent");
    },
    async getAgentById(id) {
      return must(await db().from("agents").select("*").eq("id", id).maybeSingle(), "agent");
    },
    async listAgents(userId, limit = 100) {
      return must(
        await db().from("agents").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(limit),
        "agents",
      );
    },
    async updateAgent(id, patch) {
      ok(await db().from("agents").update(patch).eq("id", id), "update agent");
    },
    async getTranscript(assetId) {
      return must(await db().from("transcripts").select("*").eq("asset_id", assetId).maybeSingle(), "transcript");
    },
    async saveTranscript(t) {
      ok(await db().from("transcripts").insert(t), "save transcript");
    },
    async latestVersionNumber(agentId) {
      const row = must<{ number: number } | null>(
        await db().from("versions").select("number").eq("agent_id", agentId).order("number", { ascending: false }).limit(1).maybeSingle(),
        "versions",
      );
      return row?.number ?? 0;
    },
    async createVersion(v) {
      return must(await db().from("versions").insert(v).select("*").single(), "create version");
    },
    async listVersions(userId, agentId) {
      return must(
        await db().from("versions").select("*").eq("agent_id", agentId).eq("user_id", userId).order("number", { ascending: false }),
        "versions",
      );
    },
    async getVersion(userId, agentId, versionId) {
      return must(
        await db().from("versions").select("*").eq("id", versionId).eq("agent_id", agentId).eq("user_id", userId).maybeSingle(),
        "version",
      );
    },
    async createMessage(m) {
      ok(await db().from("messages").insert(m), "create message");
    },
    async listMessages(userId, agentId) {
      return must(
        await db().from("messages").select("*").eq("agent_id", agentId).eq("user_id", userId).order("created_at"),
        "messages",
      );
    },
    async insertRunCost(c) {
      ok(await db().from("run_costs").insert(c), "run cost");
    },
    async healthCheck() {
      const r = await db().from("run_costs").select("id", { head: true, count: "exact" });
      if (r.error) throw new Error(`${r.error.message}. Run supabase/migrations/0001_init.sql in the SQL editor.`);
      return "Supabase connected, tables exist";
    },
  } satisfies Store;
}

export type { Json };
