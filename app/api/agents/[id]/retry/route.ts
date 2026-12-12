import { enqueueAgentRun, jsonError, withActor } from "@/lib/agents";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withActor(async ({ userId }, store) => {
    const agent = await store.getAgent(userId, id);
    if (!agent) return jsonError("Agent not found", 404);
    if (agent.status !== "failed") return jsonError("Only failed agents can be retried");
    await enqueueAgentRun(agent.id, userId);
    return Response.json({ ok: true });
  });
}
