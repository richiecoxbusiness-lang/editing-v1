import "server-only";
import { GetBucketCorsCommand, HeadBucketCommand } from "@aws-sdk/client-s3";
import { runs } from "@trigger.dev/sdk";
import { spawnSync } from "node:child_process";
import { AUTH_MODE, getActor } from "./actor";
import { fakeAiEnabled } from "./fakeAi";
import { r2Configured } from "./files";
import { triggerConfigured } from "./queue";
import { r2 } from "./r2";
import { getStore, supabaseConfigured } from "./store";

export type Check = { name: string; ok: boolean | "warn"; detail: string; fix?: string };

async function attempt(name: string, fn: () => Promise<Omit<Check, "name">>): Promise<Check> {
  try {
    return { name, ...(await fn()) };
  } catch (e) {
    return { name, ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

/** Live checks of everything an edit needs. Shows key NAMES only, never values. */
export async function runSetupChecks(origin: string): Promise<Check[]> {
  const onVercel = Boolean(process.env.VERCEL);
  const checks: Check[] = [];
  const localJobs = !triggerConfigured();

  checks.push(
    await attempt("Database", async () => ({
      ok: supabaseConfigured() ? true : onVercel ? false : "warn",
      detail: await getStore().healthCheck(),
      fix: supabaseConfigured()
        ? undefined
        : onVercel
          ? "Vercel can't keep files between requests. Set up Supabase, or test locally with `npm run dev`."
          : "Fine for testing. Set up Supabase before launch.",
    })),
  );
  checks.push(
    await attempt("Account", async () => {
      const { userId } = await getActor();
      return { ok: true, detail: `${AUTH_MODE === "none" ? "Sign-in off, single owner" : "Google sign-in"} (${userId.slice(0, 8)}…)` };
    }),
  );

  if (r2Configured()) {
    checks.push(
      await attempt("File storage (R2)", async () => {
        await r2().send(new HeadBucketCommand({ Bucket: process.env.R2_BUCKET! }));
        return { ok: true, detail: `Bucket "${process.env.R2_BUCKET}" reachable` };
      }),
      await attempt("R2 CORS (browser uploads)", async () => {
        try {
          const cors = await r2().send(new GetBucketCorsCommand({ Bucket: process.env.R2_BUCKET! }));
          const allowed = (cors.CORSRules ?? []).some(
            (r) => (r.AllowedOrigins ?? []).some((o) => o === "*" || o === origin) && (r.AllowedMethods ?? []).includes("PUT"),
          );
          return allowed
            ? { ok: true, detail: `${origin} may upload` }
            : { ok: false, detail: `${origin} is not allowed to PUT`, fix: `Add "${origin}" to the bucket's CORS AllowedOrigins (see README).` };
        } catch (e) {
          return { ok: false, detail: `No CORS policy (${e instanceof Error ? e.name : "error"})`, fix: "Add the CORS policy from the README." };
        }
      }),
    );
  } else {
    checks.push({
      name: "File storage",
      ok: onVercel ? false : "warn",
      detail: "Saving files to .data/files on this computer (R2 not set up)",
      fix: onVercel ? "Vercel can't store uploads. Set up R2, or test locally with `npm run dev`." : "Fine for testing.",
    });
  }

  if (triggerConfigured()) {
    checks.push(
      await attempt("Job queue (Trigger.dev)", async () => {
        await runs.list({ limit: 1 });
        const dev = process.env.TRIGGER_SECRET_KEY!.startsWith("tr_dev_");
        return dev && process.env.VERCEL_ENV === "production"
          ? { ok: "warn", detail: "Key works, but it's a DEV key: edits only run while `npm run trigger:dev` runs on your computer.", fix: "Use the PROD key and `npm run trigger:deploy`." }
          : { ok: true, detail: `Key works (${dev ? "dev" : "prod"})` };
      }),
    );
  } else {
    checks.push({
      name: "Job queue",
      ok: onVercel ? false : true,
      detail: "Edits run inside this app process (Trigger.dev not set up)",
      fix: onVercel ? "Vercel can't render video. Set up Trigger.dev, or test locally with `npm run dev`." : undefined,
    });
  }

  if (localJobs) {
    const ff = spawnSync(/*turbopackIgnore: true*/ process.env.FFMPEG_PATH || "ffmpeg", ["-version"]);
    checks.push({
      name: "ffmpeg",
      ok: ff.status === 0,
      detail: ff.status === 0 ? String(ff.stdout).split("\n")[0] : "Not found on this computer",
      fix: ff.status === 0 ? undefined : "Install it: `brew install ffmpeg` (Mac) or `winget install ffmpeg` (Windows).",
    });
    const missingAi = ["ANTHROPIC_API_KEY", "ELEVENLABS_API_KEY"].filter((k) => !process.env[k]);
    checks.push(
      fakeAiEnabled()
        ? { name: "AI keys", ok: "warn", detail: "FAKE_AI=1: using a made-up transcript and plan (tests the product flow only)." }
        : {
            name: "AI keys",
            ok: missingAi.length === 0,
            detail: missingAi.length ? `Missing: ${missingAi.join(", ")}` : "ANTHROPIC_API_KEY and ELEVENLABS_API_KEY set",
            fix: missingAi.length ? "Add them to .env.local and restart `npm run dev`." : undefined,
          },
    );
  } else {
    checks.push({
      name: "AI keys",
      ok: "warn",
      detail: "Jobs run in Trigger.dev, so ANTHROPIC_API_KEY and ELEVENLABS_API_KEY must be set there.",
    });
  }
  return checks;
}
