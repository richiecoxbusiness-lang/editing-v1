import { jsonError } from "@/lib/agents";
import { presignGet } from "@/lib/r2";
import { supabaseServer } from "@/lib/supabase/server";

/**
 * Redirects to a short-lived R2 URL for a version's render.
 * ?version=<id> picks a version (default: current), ?download=1 forces a download.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(request.url);
  const supabase = await supabaseServer();

  const { data: agent } = await supabase.from("agents").select("id,title,current_version_id").eq("id", id).maybeSingle();
  if (!agent) return jsonError("Agent not found", 404);
  const versionId = url.searchParams.get("version") ?? agent.current_version_id;
  if (!versionId) return jsonError("No render yet", 404);

  const { data: version } = await supabase
    .from("versions")
    .select("number,render_r2_key")
    .eq("id", versionId)
    .eq("agent_id", id)
    .maybeSingle();
  if (!version?.render_r2_key) return jsonError("No render yet", 404);

  const download = url.searchParams.get("download") === "1";
  const signed = await presignGet(version.render_r2_key, {
    expiresIn: 60 * 60,
    downloadName: download ? `${agent.title || "edit"}-v${version.number}.mp4` : undefined,
  });
  return Response.redirect(signed, 302);
}
