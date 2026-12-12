import { z } from "zod";
import { jsonError, withActor } from "@/lib/agents";
import { keys, uploadUrl } from "@/lib/files";

const MAX_BYTES = 4 * 1024 ** 3; // 4 GB

const Body = z.object({
  filename: z.string().min(1).max(300),
  contentType: z.string().regex(/^video\//, "Please upload a video file"),
  size: z.number().int().positive().max(MAX_BYTES, "Videos must be under 4 GB"),
});

/** Step 1 of an upload: create the asset and hand back where to PUT the file. */
export async function POST(request: Request) {
  return withActor(async ({ userId }, store) => {
    const parsed = Body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Bad request");
    const { filename, contentType, size } = parsed.data;

    const assetId = crypto.randomUUID();
    const key = keys.upload(userId, assetId, filename);
    await store.createAsset({
      id: assetId,
      user_id: userId,
      type: "footage",
      r2_key: key,
      name: filename,
      content_type: contentType,
      size_bytes: size,
      status: "uploading",
    });
    return Response.json({ assetId, uploadUrl: await uploadUrl(key, contentType) });
  });
}
