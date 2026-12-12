import type { ClaudeUsage } from "./plan";

/**
 * Rough unit prices for cost-per-video tracking. Override with env vars when
 * your contracts differ. Values are USD.
 */
const num = (name: string, fallback: number) => Number(process.env[name] ?? fallback);

const CLAUDE_PRICES: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  // per million tokens
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

export type RunCost = {
  transcriptionSeconds: number;
  claude: ClaudeUsage | null;
  renderSeconds: number;
};

export function estimateUsd(cost: RunCost): number {
  const stt = (cost.transcriptionSeconds / 3600) * num("COST_TRANSCRIPTION_USD_PER_HOUR", 0.4);
  let llm = 0;
  if (cost.claude) {
    const p = CLAUDE_PRICES[cost.claude.model] ?? CLAUDE_PRICES["claude-opus-5-5"];
    llm =
      (cost.claude.inputTokens * p.input +
        cost.claude.outputTokens * p.output +
        cost.claude.cacheReadTokens * p.cacheRead +
        cost.claude.cacheWriteTokens * p.cacheWrite) /
      1_000_000;
  }
  // Compute time of the render machine (Trigger.dev large-1x by default).
  const render = cost.renderSeconds * num("COST_RENDER_USD_PER_SECOND", 0.0006);
  return Math.round((stt + llm + render) * 10000) / 10000;
}
