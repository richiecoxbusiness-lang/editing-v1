"use client";
import Link from "next/link";
import { useState } from "react";
import type { AgentRow } from "@/lib/db.types";
import { isWorking } from "./status";
import { StatusBadge } from "./StatusBadge";
import { usePoll } from "./usePoll";

export type AgentCard = Pick<AgentRow, "id" | "title" | "status" | "status_detail" | "error" | "created_at">;

/** One card per agent. Polls for status while any agent is working. */
export function AgentGrid({ initial }: { initial: AgentCard[] }) {
  const [agents, setAgents] = useState(initial);
  const anyWorking = agents.some((a) => isWorking(a.status));

  usePoll(
    async () => {
      const res = await fetch("/api/agents", { cache: "no-store" });
      if (res.ok) setAgents((await res.json()).agents);
    },
    anyWorking ? 2000 : 10000,
  );

  if (!agents.length) {
    return <p className="text-sm text-neutral-500">No agents yet. Drop a video above to start one.</p>;
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {agents.map((a) => (
        <Link
          key={a.id}
          href={`/agents/${a.id}`}
          className="group rounded-xl border border-neutral-800 bg-neutral-900/60 p-4 transition hover:border-neutral-600"
        >
          <div className="flex items-start justify-between gap-3">
            <p className="line-clamp-2 font-medium group-hover:text-white">{a.title}</p>
            <StatusBadge status={a.status} />
          </div>
          <p className="mt-3 truncate text-xs text-neutral-500">
            {a.status === "failed" ? a.error : (a.status_detail ?? new Date(a.created_at).toLocaleString())}
          </p>
        </Link>
      ))}
    </div>
  );
}
