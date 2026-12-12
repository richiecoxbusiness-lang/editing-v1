import type { AgentStatus } from "@/lib/db.types";
import { STATUS_LABEL, isWorking, statusTone } from "./status";

export function StatusBadge({ status }: { status: AgentStatus }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${statusTone(status)}`}>
      {isWorking(status) ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" /> : null}
      {STATUS_LABEL[status]}
    </span>
  );
}
