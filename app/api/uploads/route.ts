import { z } from "zod";
import { jsonError } from "@/lib/agents";
import { keys, presignPut } from "@/lib/r2";
import { supabaseServer } from "@/lib/supabase/server";

const MAX_BYTES = 4 * 1024 ** 3; // 4 GB

const Body = z.object({
  filename: z.string().min(1).max(300),
  contentType: z.string().regex(/^video\//, "Please upload a video file"),
  size: z.number().int().positive().max(MAX_BYTES, "Videos must be under 4 GB"),
});

/** Step 1 of an upload: create the asset row and hand back a presigned R2 PUT URL. */
export async function POST(request: Request) {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return jsonError("Not signed in", 401);

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Bad request");
  const { filename, contentType, size } = parsed.data;

  const assetId = crypto.randomUUID();
  const r2Key = keys.upload(auth.user.id, assetId, filename);
  const { error } = await supabase.from("assets").insert({
    id: assetId,
    user_id: auth.user.id,
    type: "footage",
    r2_key: r2Key,
    name: filename,
    content_type: contentType,
    size_bytes: size,
    status: "uploading",
  });
  if (error) return jsonError(error.message, 500);

  const uploadUrl = await presignPut(r2Key, contentType);
  return Response.json({ assetId, uploadUrl });
}
