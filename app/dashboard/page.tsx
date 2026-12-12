import { AgentGrid } from "@/components/AgentGrid";
import { AppHeader } from "@/components/AppHeader";
import { UploadCard } from "@/components/UploadCard";
import { requireUser } from "@/lib/supabase/server";

export default async function Dashboard() {
  const { supabase, user } = await requireUser();
  const { data: agents } = await supabase
    .from("agents")
    .select("id,title,status,status_detail,error,created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-6xl space-y-10 px-6 py-10">
        <section className="max-w-2xl">
          <h1 className="mb-4 text-xl font-semibold">New edit</h1>
          <UploadCard />
        </section>
        <section>
          <h2 className="mb-4 text-xl font-semibold">Your agents</h2>
          <AgentGrid initial={agents ?? []} userId={user.id} />
        </section>
      </main>
    </>
  );
}
