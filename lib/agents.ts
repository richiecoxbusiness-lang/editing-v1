import "server-only";
import { getActor, NotSignedIn, type Actor } from "./actor";
import { getStore, type Store } from "./store";

export { enqueueAgentRun } from "./queue";

export function jsonError(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

/** Runs an API handler with the current actor and store; setup problems become readable JSON errors. */
export async function withActor(fn: (actor: Actor, store: Store) => Promise<Response>): Promise<Response> {
  let actor: Actor;
  try {
    actor = await getActor();
  } catch (e) {
    if (e instanceof NotSignedIn) return jsonError("Not signed in", 401);
    console.error(e);
    return jsonError(`Server setup problem: ${e instanceof Error ? e.message : e}. Open /setup to check.`, 500);
  }
  try {
    return await fn(actor, getStore());
  } catch (e) {
    console.error(e);
    return jsonError(e instanceof Error ? e.message : "Something went wrong", 500);
  }
}
