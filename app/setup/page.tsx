import Link from "next/link";
import { headers } from "next/headers";
import { AUTH_MODE } from "@/lib/actor";
import { runSetupChecks } from "@/lib/setupChecks";

export default async function SetupPage() {
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const checks = await runSetupChecks(origin);
  const allOk = checks.every((c) => c.ok !== false);

  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <Link href="/dashboard" className="text-sm text-neutral-400 hover:text-neutral-100">
        ← Dashboard
      </Link>
      <h1 className="mt-3 text-2xl font-semibold">Setup check</h1>
      <p className="mt-2 text-sm text-neutral-400">
        Live checks of everything an edit needs. Sign-in is {AUTH_MODE === "none" ? "off" : "on (Google)"}.
      </p>
      <p className={`mt-4 text-sm font-medium ${allOk ? "text-emerald-400" : "text-amber-300"}`}>
        {allOk ? "Everything the web app needs is working." : "Some things need fixing before edits will run."}
      </p>
      <ul className="mt-6 space-y-3">
        {checks.map((c) => (
          <li key={c.name} className="rounded-xl border border-neutral-800 p-4">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${c.ok === true ? "bg-emerald-400" : c.ok === "warn" ? "bg-amber-300" : "bg-red-400"}`}
              />
              <span className="font-medium">{c.name}</span>
            </div>
            <p className="mt-1 text-sm text-neutral-300">{c.detail}</p>
            {c.fix ? <p className="mt-1 text-sm text-neutral-500">→ {c.fix}</p> : null}
          </li>
        ))}
      </ul>
    </main>
  );
}
