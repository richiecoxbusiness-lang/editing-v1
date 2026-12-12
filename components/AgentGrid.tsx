"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { AgentRow } from "@/lib/db.types";
import { supabaseBrowser } from "@/lib/supabase/client";
import { StatusBadge } from "./StatusBadge";

export type AgentCard = Pick<AgentRow, "id" | "title" | "status" | "status_detail" | "error" | "created_at">;

/** One card per agent; statuses update live through Supabase Realtime. */
export function AgentGrid({ initial, userId }: { initial: AgentCard[]; userId: string }) {
  const [agents, setAgents] = useState(initial);

  useEffect(() => {
    const supabase = supabaseBrowser();
    const channel = supabase
      .channel(`agents:${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "agents", filter: `user_id=eq.${userId}` },
        (payload) => {
          setAgents((prev) => {
            if (payload.eventType === "DELETE") return prev.filter((a) => a.id !== (payload.old as AgentRow).id);
            const row = payload.new as AgentRow;
            const i = prev.findIndex((a) => a.id === row.id);
            if (i === -1) return [row, ...prev];
            const next = [...prev];
            next[i] = { ...next[i], ...row };
            return next;
          });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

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
