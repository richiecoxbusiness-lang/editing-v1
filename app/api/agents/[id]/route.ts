import { jsonError, withActor } from "@/lib/agents";

/** Live status of one agent (the agent page polls this). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withActor(async ({ userId }, store) => {
    const a = await store.getAgent(userId, id);
    if (!a) return jsonError("Agent not found", 404);
    const { status, status_detail, error, current_version_id } = a;
    return Response.json({ agent: { id, status, status_detail, error, current_version_id } });
  });
}
