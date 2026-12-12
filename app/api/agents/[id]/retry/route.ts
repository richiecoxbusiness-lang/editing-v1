import { enqueueAgentRun, jsonError } from "@/lib/agents";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return jsonError("Not signed in", 401);

  const { data: agent } = await supabase.from("agents").select("id,status").eq("id", id).maybeSingle();
  if (!agent) return jsonError("Agent not found", 404);
  if (agent.status !== "failed") return jsonError("Only failed agents can be retried");

  await enqueueAgentRun(agent.id, auth.user.id);
  return Response.json({ ok: true });
}
