import { logger, task } from "@trigger.dev/sdk";
import { markFailed, runAgentPipeline } from "../lib/agentPipeline";

export type AgentRunPayload = { agentId: string };

/**
 * Production queue: one Trigger.dev run per agent edit, keyed by user
 * (concurrencyKey) so each user gets their own lane. Needs Supabase and R2 set
 * up in the Trigger.dev environment. The pipeline itself is lib/agentPipeline.ts.
 */
export const agentRun = task({
  id: "agent-run",
  machine: "large-1x",
  maxDuration: 60 * 60,
  concurrency: { perKey: Number(process.env.AGENT_CONCURRENCY_PER_USER ?? 3) },
  retry: { maxAttempts: 2 },
  run: async (payload: AgentRunPayload, { ctx }) =>
    runAgentPipeline(payload.agentId, ctx.run.id, (m) => logger.info(m)),
  onFailure: async ({ payload, error }) => markFailed(payload.agentId, error),
});
