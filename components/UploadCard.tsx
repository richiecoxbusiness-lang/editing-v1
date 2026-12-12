"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Stage = { kind: "idle" } | { kind: "uploading"; pct: number } | { kind: "starting" } | { kind: "error"; message: string };

/** Drop one raw video, optionally add a note, and start an editing agent. */
export function UploadCard() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [drag, setDrag] = useState(false);
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  const busy = stage.kind === "uploading" || stage.kind === "starting";

  async function start() {
    if (!file) return;
    try {
      setStage({ kind: "uploading", pct: 0 });
      const res = await fetch("/api/uploads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ filename: file.name, contentType: file.type || "video/mp4", size: file.size }),
      });
      const up = await res.json();
      if (!res.ok) throw new Error(up.error ?? "Upload failed");

      const onPct = (pct: number) => setStage({ kind: "uploading", pct });
      if (up.uploadUrl.startsWith("/")) await putChunks(up.uploadUrl, file, onPct); // local storage
      else await putWithProgress(up.uploadUrl, file, onPct); // straight to R2

      setStage({ kind: "starting" });
      const res2 = await fetch("/api/agents", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ assetId: up.assetId, note: note || undefined }),
      });
      const agent = await res2.json();
      if (!res2.ok) throw new Error(agent.error ?? "Could not start the agent");
      router.push(`/agents/${agent.agentId}`);
    } catch (e) {
      setStage({ kind: "error", message: e instanceof Error ? e.message : "Something went wrong" });
    }
  }

  return (
    <div className="rounded-2xl border border-neutral-800 bg-neutral-900/60 p-5">
      <div
        onClick={() => !busy && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files[0];
          if (f) setFile(f);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
          drag ? "border-sky-400 bg-sky-400/5" : "border-neutral-700 hover:border-neutral-500"
        }`}
      >
        <input
          ref={input}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        {file ? (
          <>
            <p className="font-medium">{file.name}</p>
            <p className="mt-1 text-sm text-neutral-400">{(file.size / 1024 / 1024).toFixed(1)} MB · click to change</p>
          </>
        ) : (
          <>
            <p className="font-medium">Drop raw footage here</p>
            <p className="mt-1 text-sm text-neutral-400">or click to choose a video</p>
          </>
        )}
      </div>

      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Optional note for the editor, e.g. “keep it under 45 seconds, hook on the price”"
        rows={2}
        className="mt-4 w-full resize-none rounded-lg border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
      />

      <div className="mt-4 flex items-center justify-between gap-4">
        <p className="text-sm text-neutral-400">
          {stage.kind === "uploading" && `Uploading ${stage.pct}%`}
          {stage.kind === "starting" && "Starting your agent…"}
          {stage.kind === "error" && <span className="text-red-400">{stage.message}</span>}
        </p>
        <button
          onClick={start}
          disabled={!file || busy}
          className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Edit this video
        </button>
      </div>
      {stage.kind === "uploading" ? (
        <div className="mt-3 h-1 overflow-hidden rounded bg-neutral-800">
          <div className="h-full bg-sky-500 transition-all" style={{ width: `${stage.pct}%` }} />
        </div>
      ) : null}
    </div>
  );
}

const CHUNK = 8 * 1024 * 1024;

/** Local storage: upload in 8 MB pieces (Next.js caps request bodies at 10 MB). */
async function putChunks(url: string, file: File, onPct: (pct: number) => void) {
  for (let offset = 0; offset < file.size; offset += CHUNK) {
    const res = await fetch(`${url}?offset=${offset}`, { method: "PUT", body: file.slice(offset, offset + CHUNK) });
    if (!res.ok) throw new Error(`Upload failed (${res.status})`);
    onPct(Math.round((Math.min(offset + CHUNK, file.size) / file.size) * 100));
  }
}

function putWithProgress(url: string, file: File, onPct: (pct: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type || "video/mp4");
    xhr.upload.onprogress = (e) => e.lengthComputable && onPct(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection (and R2 CORS settings)."));
    xhr.send(file);
  });
}
