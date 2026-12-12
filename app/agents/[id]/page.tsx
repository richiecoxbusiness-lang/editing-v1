import Link from "next/link";
import { notFound } from "next/navigation";
import { AgentLive } from "@/components/AgentLive";
import { AppHeader } from "@/components/AppHeader";
import { requireActor } from "@/lib/page";

export default async function AgentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ version?: string }>;
}) {
  const { id } = await params;
  const { version: versionParam } = await searchParams;
  const { store, userId, email } = await requireActor();

  const agent = await store.getAgent(userId, id);
  if (!agent) notFound();
  const [versions, messages] = await Promise.all([
    store.listVersions(userId, id),
    store.listMessages(userId, id),
  ]);
  const shownId = versionParam ?? agent.current_version_id;
  const shown = versions.find((v) => v.id === shownId) ?? null;
  const videoUrl = shown ? `/api/agents/${id}/video?version=${shown.id}` : null;

  return (
    <>
      <AppHeader email={email} />
      <main className="mx-auto grid max-w-6xl gap-8 px-6 py-8 lg:grid-cols-[minmax(0,420px)_1fr]">
        {/* Preview */}
        <section>
          <Link href="/dashboard" className="text-sm text-neutral-400 hover:text-neutral-100">
            ← All agents
          </Link>
          <div className="mt-3 aspect-[9/16] w-full overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900">
            {videoUrl ? (
              <video key={videoUrl} src={videoUrl} controls playsInline className="h-full w-full bg-black object-contain" />
            ) : (
              <div className="flex h-full items-center justify-center p-8 text-center text-sm text-neutral-500">
                Your edit will appear here when the agent finishes.
              </div>
            )}
          </div>
          {shown ? (
            <a
              href={`/api/agents/${id}/video?version=${shown.id}&download=1`}
              className="mt-4 flex w-full items-center justify-center rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-400"
            >
              Download MP4 (v{shown.number})
            </a>
          ) : null}
        </section>

        {/* Agent panel (chat arrives in Phase 2) */}
        <section className="flex min-w-0 flex-col gap-4">
          <h1 className="text-xl font-semibold">{agent.title}</h1>
          <AgentLive
            initial={{
              id: agent.id,
              status: agent.status,
              status_detail: agent.status_detail,
              error: agent.error,
              current_version_id: agent.current_version_id,
            }}
          />

          {agent.note ? (
            <div className="rounded-xl border border-neutral-800 p-4 text-sm">
              <p className="mb-1 text-xs uppercase tracking-wide text-neutral-500">Your note</p>
              {agent.note}
            </div>
          ) : null}

          <div className="space-y-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl p-4 text-sm leading-relaxed ${
                  m.role === "agent" ? "bg-neutral-900 text-neutral-200" : "ml-10 bg-sky-500/10 text-sky-100"
                }`}
              >
                {m.content}
              </div>
            ))}
          </div>

          {versions.length > 1 ? (
            <div className="rounded-xl border border-neutral-800 p-4">
              <p className="mb-2 text-xs uppercase tracking-wide text-neutral-500">Versions</p>
              <div className="flex flex-wrap gap-2">
                {versions.map((v) => (
                  <Link
                    key={v.id}
                    href={`/agents/${id}?version=${v.id}`}
                    className={`rounded-md px-2.5 py-1 text-sm ${v.id === shown?.id ? "bg-neutral-100 text-neutral-900" : "bg-neutral-900 text-neutral-300 hover:bg-neutral-800"}`}
                  >
                    v{v.number}
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      </main>
    </>
  );
}
