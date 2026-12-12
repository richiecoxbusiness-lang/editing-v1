import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { r2Configured, localPath } from "@/lib/files";
import { jsonError } from "@/lib/agents";
import { safeName } from "@/lib/r2";

/**
 * Local file storage, used only when R2 is not set up (testing on your own computer).
 * PUT uploads a file, GET serves it with Range support so <video> can seek.
 */
type Ctx = { params: Promise<{ key: string[] }> };

async function resolve(ctx: Ctx) {
  if (r2Configured()) return null;
  const { key } = await ctx.params;
  try {
    return localPath(key.map(decodeURIComponent).join("/"));
  } catch {
    return null;
  }
}

/**
 * Uploads arrive in chunks (?offset=<bytes>) because Next.js caps request bodies
 * at 10 MB when a proxy is present. offset=0 starts the file; later chunks append.
 */
export async function PUT(request: Request, ctx: Ctx) {
  const file = await resolve(ctx);
  if (!file) return jsonError("Not found", 404);
  if (!request.body) return jsonError("Empty upload");
  const offset = Number(new URL(request.url).searchParams.get("offset") ?? 0);
  await mkdir(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true });
  if (offset > 0) {
    const size = await stat(/*turbopackIgnore: true*/ file).then((s) => s.size, () => -1);
    if (size !== offset) return jsonError(`Chunk out of order (have ${size} bytes, got offset ${offset})`, 409);
  }
  await pipeline(
    Readable.fromWeb(request.body as import("node:stream/web").ReadableStream),
    createWriteStream(/*turbopackIgnore: true*/ file, { flags: offset > 0 ? "a" : "w" }),
  );
  return new Response(null, { status: 200 });
}

export async function GET(request: Request, ctx: Ctx) {
  const file = await resolve(ctx);
  if (!file) return jsonError("Not found", 404);
  let size: number;
  try {
    size = (await stat(/*turbopackIgnore: true*/ file)).size;
  } catch {
    return jsonError("Not found", 404);
  }
  const download = new URL(request.url).searchParams.get("download");
  const headers: Record<string, string> = {
    "Content-Type": file.endsWith(".mp4") ? "video/mp4" : "application/octet-stream",
    "Accept-Ranges": "bytes",
    ...(download ? { "Content-Disposition": `attachment; filename="${safeName(download)}"` } : {}),
  };
  const range = request.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    const stream = Readable.toWeb(createReadStream(/*turbopackIgnore: true*/ file, { start, end })) as ReadableStream;
    return new Response(stream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  const stream = Readable.toWeb(createReadStream(/*turbopackIgnore: true*/ file)) as ReadableStream;
  return new Response(stream, { headers: { ...headers, "Content-Length": String(size) } });
}
