import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createReadStream, createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { env } from "./env";

/** Cloudflare R2 through its S3-compatible API. */
let client: S3Client | null = null;
export function r2() {
  client ??= new S3Client({
    region: "auto",
    endpoint: `https://${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env("R2_ACCESS_KEY_ID"),
      secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    },
  });
  return client;
}

const bucket = () => env("R2_BUCKET");

/** Key layout. Everything a user owns lives under users/{userId}/. */
export const keys = {
  upload: (userId: string, assetId: string, filename: string) =>
    `users/${userId}/assets/${assetId}/${safeName(filename)}`,
  proxy: (userId: string, assetId: string) => `users/${userId}/proxies/${assetId}.mp4`,
  audio: (userId: string, assetId: string) => `users/${userId}/audio/${assetId}.mp3`,
  render: (userId: string, agentId: string, versionNumber: number) =>
    `users/${userId}/renders/${agentId}/v${versionNumber}.mp4`,
};

export function safeName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-120) || "file";
}

export async function presignPut(key: string, contentType: string, expiresIn = 60 * 60) {
  return getSignedUrl(
    r2(),
    new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: contentType }),
    { expiresIn },
  );
}

export async function presignGet(
  key: string,
  opts: { expiresIn?: number; downloadName?: string } = {},
) {
  return getSignedUrl(
    r2(),
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
      ResponseContentDisposition: opts.downloadName
        ? `attachment; filename="${safeName(opts.downloadName)}"`
        : undefined,
    }),
    { expiresIn: opts.expiresIn ?? 60 * 60 * 6 },
  );
}

export async function exists(key: string) {
  try {
    await r2().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return true;
  } catch {
    return false;
  }
}

export async function downloadToFile(key: string, path: string) {
  const res = await r2().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
  if (!res.Body) throw new Error(`R2 object ${key} has no body`);
  await pipeline(res.Body as Readable, createWriteStream(path));
}

export async function uploadFile(key: string, path: string, contentType: string) {
  const { size } = await stat(path);
  await r2().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: createReadStream(path),
      ContentType: contentType,
      ContentLength: size,
    }),
  );
}
