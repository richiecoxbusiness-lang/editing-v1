"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { AgentRow, AgentStatus } from "@/lib/db.types";
import { usePoll } from "./usePoll";
import { STATUS_LABEL, STATUS_STEPS, isWorking } from "./status";
import { StatusBadge } from "./StatusBadge";

type Live = Pick<AgentRow, "id" | "status" | "status_detail" | "error" | "current_version_id">;

/** Live status for one agent (polled). Refreshes the page when a new version lands. */
export function AgentLive({ initial }: { initial: Live }) {
  const router = useRouter();
  const [agent, setAgent] = useState(initial);
  const [retrying, setRetrying] = useState(false);
  const lastVersion = useRef(initial.current_version_id);

  usePoll(
    async () => {
      const res = await fetch(`/api/agents/${initial.id}`, { cache: "no-store" });
      if (!res.ok) return;
      const row: Live = (await res.json()).agent;
      setAgent(row);
      if (row.status !== "failed") setRetrying(false);
      if (row.current_version_id !== lastVersion.current) {
        lastVersion.current = row.current_version_id;
        router.refresh();
      }
    },
    2000,
    isWorking(agent.status) || retrying,
  );

  const stepIndex = STATUS_STEPS.indexOf(agent.status as AgentStatus);

  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
      <div className="flex items-center justify-between">
        <StatusBadge status={agent.status} />
        <span className="text-xs text-neutral-400">{agent.status_detail}</span>
      </div>
      {isWorking(agent.status) ? (
        <ol className="mt-4 flex gap-1.5">
          {STATUS_STEPS.slice(1, -1).map((s, i) => (
            <li key={s} className="flex-1">
              <div className={`h-1 rounded ${i + 1 < stepIndex ? "bg-sky-500" : i + 1 === stepIndex ? "animate-pulse bg-sky-500/70" : "bg-neutral-800"}`} />
              <p className="mt-1.5 text-[11px] text-neutral-500">{STATUS_LABEL[s]}</p>
            </li>
          ))}
        </ol>
      ) : null}
      {agent.status === "failed" ? (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-red-300">{agent.error ?? "Something went wrong."}</p>
          <button
            disabled={retrying}
            onClick={async () => {
              setRetrying(true);
              const res = await fetch(`/api/agents/${agent.id}/retry`, { method: "POST" });
              if (!res.ok) setRetrying(false);
              else setAgent((a) => ({ ...a, status: "queued", error: null, status_detail: "Waiting for a free agent slot" }));
            }}
            className="rounded-lg bg-neutral-100 px-3 py-1.5 text-sm font-semibold text-neutral-900 hover:bg-white disabled:opacity-50"
          >
            {retrying ? "Retrying…" : "Retry"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
