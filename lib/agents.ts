import "server-only";
import { tasks } from "@trigger.dev/sdk";
import type { agentRun } from "@/jobs/agentRun";
import { supabaseAdmin } from "./supabase/admin";

/** Queue an agent run. Never awaits the edit itself: the job updates the DB as it goes. */
export async function enqueueAgentRun(agentId: string, userId: string) {
  const handle = await tasks.trigger<typeof agentRun>(
    "agent-run",
    { agentId },
    { concurrencyKey: userId, tags: [`user_${userId}`, `agent_${agentId}`] },
  );
  await supabaseAdmin()
    .from("agents")
    .update({ status: "queued", status_detail: "Waiting for a free agent slot", error: null, run_id: handle.id })
    .eq("id", agentId);
  return handle.id;
}

export function jsonError(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}
