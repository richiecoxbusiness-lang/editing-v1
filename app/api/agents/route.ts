import { z } from "zod";
import { enqueueAgentRun, jsonError } from "@/lib/agents";
import { exists } from "@/lib/r2";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

const Body = z.object({
  assetId: z.string().uuid(),
  note: z.string().max(2000).optional(),
});

/** Step 2 of an upload: create an agent for the uploaded footage and queue its run. */
export async function POST(request: Request) {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return jsonError("Not signed in", 401);

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Bad request");

  // RLS: this only finds the asset if the user owns it.
  const { data: asset } = await supabase.from("assets").select("*").eq("id", parsed.data.assetId).maybeSingle();
  if (!asset) return jsonError("Upload not found", 404);
  if (!(await exists(asset.r2_key))) return jsonError("The upload did not finish. Please try again.");

  const admin = supabaseAdmin();
  await admin.from("assets").update({ status: "ready" }).eq("id", asset.id);
  const { data: agent, error } = await admin
    .from("agents")
    .insert({
      user_id: auth.user.id,
      title: asset.name.replace(/\.[^.]+$/, "").slice(0, 80) || "Untitled edit",
      source_asset_ids: [asset.id],
      note: parsed.data.note?.trim() || null,
      status: "queued",
    })
    .select("id")
    .single();
  if (error || !agent) return jsonError(error?.message ?? "Could not create agent", 500);

  try {
    await enqueueAgentRun(agent.id, auth.user.id);
  } catch (e) {
    await admin
      .from("agents")
      .update({ status: "failed", error: "Could not queue the edit. Please press retry." })
      .eq("id", agent.id);
    console.error(e);
  }
  return Response.json({ agentId: agent.id });
}
