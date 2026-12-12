import { copyFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { serveFile } from "./localServer";
import * as r2 from "./r2";
import { DATA_DIR } from "./store/local";

/**
 * File storage: Cloudflare R2 when its keys are set, otherwise .data/files on this computer.
 * Keys are the same in both (see r2.keys).
 */
export const r2Configured = () =>
  ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"].every((k) => process.env[k]);

export const keys = r2.keys;
const FILES_DIR = path.join(DATA_DIR, "files");

/** Absolute path for a local key; refuses anything that escapes the files folder. */
export function localPath(key: string) {
  const p = path.resolve(FILES_DIR, key);
  if (!p.startsWith(FILES_DIR + path.sep)) throw new Error("Bad file key");
  return p;
}

const localUrl = (key: string) => `/api/local-files/${key.split("/").map(encodeURIComponent).join("/")}`;

/** Where the browser should PUT the upload (absolute for R2, same-origin path locally). */
export async function uploadUrl(key: string, contentType: string) {
  return r2Configured() ? r2.presignPut(key, contentType) : localUrl(key);
}

/** URL to view or download a file (absolute for R2, same-origin path locally). */
export async function viewUrl(key: string, opts: { downloadName?: string } = {}) {
  if (r2Configured()) return r2.presignGet(key, { expiresIn: 60 * 60, downloadName: opts.downloadName });
  const q = opts.downloadName ? `?download=${encodeURIComponent(opts.downloadName)}` : "";
  return localUrl(key) + q;
}

export async function exists(key: string) {
  if (r2Configured()) return r2.exists(key);
  try {
    return (await stat(localPath(key))).isFile();
  } catch {
    return false;
  }
}

export async function downloadToFile(key: string, dest: string) {
  if (r2Configured()) return r2.downloadToFile(key, dest);
  await copyFile(localPath(key), dest);
}

export async function uploadFile(key: string, src: string, contentType: string) {
  if (r2Configured()) return r2.uploadFile(key, src, contentType);
  const dest = localPath(key);
  await mkdir(path.dirname(dest), { recursive: true });
  await copyFile(src, dest);
}

/** A URL Remotion can read the file from during a render. Call close() afterwards. */
export async function renderSourceUrl(key: string): Promise<{ url: string; close: () => void }> {
  if (r2Configured()) return { url: await r2.presignGet(key), close: () => {} };
  return serveFile(localPath(key));
}
