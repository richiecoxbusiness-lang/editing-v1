import type { AgentStatus } from "@/lib/db.types";

export const STATUS_LABEL: Record<AgentStatus, string> = {
  queued: "Queued",
  transcribing: "Transcribing",
  planning: "Planning",
  finding_overlays: "Finding overlays",
  rendering: "Rendering",
  ready: "Ready",
  revising: "Revising",
  failed: "Failed",
};

export const STATUS_STEPS: AgentStatus[] = ["queued", "transcribing", "planning", "rendering", "ready"];

export function statusTone(s: AgentStatus) {
  if (s === "ready") return "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30";
  if (s === "failed") return "bg-red-500/15 text-red-300 ring-red-500/30";
  if (s === "queued") return "bg-neutral-500/15 text-neutral-300 ring-neutral-500/30";
  return "bg-sky-500/15 text-sky-300 ring-sky-500/30";
}

export const isWorking = (s: AgentStatus) => s !== "ready" && s !== "failed";
