import { AgentGrid } from "@/components/AgentGrid";
import { AppHeader } from "@/components/AppHeader";
import { UploadCard } from "@/components/UploadCard";
import { requireActor } from "@/lib/page";

export default async function Dashboard() {
  const { store, userId, email } = await requireActor();
  const agents = await store.listAgents(userId);

  return (
    <>
      <AppHeader email={email} />
      <main className="mx-auto max-w-6xl space-y-10 px-6 py-10">
        <section className="max-w-2xl">
          <h1 className="mb-4 text-xl font-semibold">New edit</h1>
          <UploadCard />
        </section>
        <section>
          <h2 className="mb-4 text-xl font-semibold">Your agents</h2>
          <AgentGrid
            initial={agents.map(({ id, title, status, status_detail, error, created_at }) => ({
              id, title, status, status_detail, error, created_at,
            }))}
          />
        </section>
      </main>
    </>
  );
}
