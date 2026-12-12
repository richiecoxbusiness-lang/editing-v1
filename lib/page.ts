import "server-only";
import { redirect } from "next/navigation";
import { getActor, NotSignedIn } from "./actor";
import { getStore } from "./store";

/** For pages: the actor, or a redirect to /login when sign-in is on and missing. */
export async function requireActor() {
  try {
    return { ...(await getActor()), store: getStore() };
  } catch (e) {
    if (e instanceof NotSignedIn) redirect("/login");
    throw e;
  }
}
