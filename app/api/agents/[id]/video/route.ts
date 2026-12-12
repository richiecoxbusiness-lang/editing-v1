import { jsonError, withActor } from "@/lib/agents";
import { viewUrl } from "@/lib/files";

/**
 * Redirects to the render of a version (storage URL).
 * ?version=<id> picks a version (default: current), ?download=1 forces a download.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(request.url);
  return withActor(async ({ userId }, store) => {
    const agent = await store.getAgent(userId, id);
    if (!agent) return jsonError("Agent not found", 404);
    const versionId = url.searchParams.get("version") ?? agent.current_version_id;
    if (!versionId) return jsonError("No render yet", 404);
    const version = await store.getVersion(userId, id, versionId);
    if (!version?.render_r2_key) return jsonError("No render yet", 404);

    const download = url.searchParams.get("download") === "1";
    const target = await viewUrl(version.render_r2_key, {
      downloadName: download ? `${agent.title || "edit"}-v${version.number}.mp4` : undefined,
    });
    return Response.redirect(new URL(target, request.url), 302);
  });
}
