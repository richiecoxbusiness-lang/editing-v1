import "server-only";
import { tasks } from "@trigger.dev/sdk";
import type { agentRun } from "@/jobs/agentRun";
import { getStore } from "./store";

/**
 * Every edit is a job; the web request only enqueues it.
 * - TRIGGER_SECRET_KEY set: Trigger.dev runs it (production).
 * - Otherwise: it runs in the background inside this Next.js process, a few
 *   at a time. Fine for testing on your own computer, not for Vercel.
 */
export const triggerConfigured = () => Boolean(process.env.TRIGGER_SECRET_KEY);

type LocalQueue = { running: number; waiting: Array<() => void> };
const g = globalThis as unknown as { __agentQueue?: LocalQueue };
const localQueue = (g.__agentQueue ??= { running: 0, waiting: [] });
const LOCAL_CONCURRENCY = Number(process.env.AGENT_CONCURRENCY_PER_USER ?? 3);

export async function enqueueAgentRun(agentId: string, userId: string) {
  const store = getStore();
  if (triggerConfigured()) {
    const handle = await tasks.trigger<typeof agentRun>(
      "agent-run",
      { agentId },
      { concurrencyKey: userId, tags: [`user_${userId}`, `agent_${agentId}`] },
    );
    await store.updateAgent(agentId, {
      status: "queued", status_detail: "Waiting for a free agent slot", error: null, run_id: handle.id,
    });
    return handle.id;
  }

  await store.updateAgent(agentId, { status: "queued", status_detail: "Waiting for a free agent slot", error: null });
  const runId = `local_${Date.now().toString(36)}`;
  void runLocally(agentId, runId);
  return runId;
}

async function runLocally(agentId: string, runId: string) {
  if (localQueue.running >= LOCAL_CONCURRENCY) {
    await new Promise<void>((resolve) => localQueue.waiting.push(resolve));
  }
  localQueue.running++;
  // Imported lazily so the web bundle never loads Remotion unless a local job runs.
  const { runAgentPipeline, markFailed } = await import("./agentPipeline");
  try {
    await runAgentPipeline(agentId, runId, (m) => console.log(`[agent ${agentId.slice(0, 8)}] ${m}`));
  } catch (e) {
    console.error(`[agent ${agentId.slice(0, 8)}] failed`, e);
    await markFailed(agentId, e);
  } finally {
    localQueue.running--;
    localQueue.waiting.shift()?.();
  }
}
