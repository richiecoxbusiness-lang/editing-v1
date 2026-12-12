import { z } from "zod";
import { enqueueAgentRun, jsonError, withActor } from "@/lib/agents";
import { exists } from "@/lib/files";

/** List the actor's agents (the dashboard polls this). */
export async function GET() {
  return withActor(async ({ userId }, store) => {
    const agents = await store.listAgents(userId);
    return Response.json({
      agents: agents.map(({ id, title, status, status_detail, error, created_at }) => ({
        id, title, status, status_detail, error, created_at,
      })),
    });
  });
}

const Body = z.object({
  assetId: z.string().uuid(),
  note: z.string().max(2000).optional(),
});

/** Step 2 of an upload: create an agent for the uploaded footage and queue its run. */
export async function POST(request: Request) {
  return withActor(async ({ userId }, store) => {
    const parsed = Body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return jsonError("Bad request");

    const asset = await store.getAsset(userId, parsed.data.assetId);
    if (!asset) return jsonError("Upload not found", 404);
    if (!(await exists(asset.r2_key))) return jsonError("The upload did not finish. Please try again.");

    await store.updateAsset(asset.id, { status: "ready" });
    const agent = await store.createAgent({
      user_id: userId,
      title: asset.name.replace(/\.[^.]+$/, "").slice(0, 80) || "Untitled edit",
      source_asset_ids: [asset.id],
      note: parsed.data.note?.trim() || null,
      status: "queued",
    });

    try {
      await enqueueAgentRun(agent.id, userId);
    } catch (e) {
      console.error(e);
      await store.updateAgent(agent.id, {
        status: "failed",
        error: `Could not queue the edit (${e instanceof Error ? e.message : "queue error"}). Press retry.`,
      });
    }
    return Response.json({ agentId: agent.id });
  });
}
