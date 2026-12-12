import "server-only";
import { envOr } from "./env";
import { supabaseConfigured } from "./store";
import { supabaseAdmin } from "./supabase/admin";
import { supabaseServer } from "./supabase/server";

/**
 * Who is using the app.
 *
 * AUTH_MODE=none (default for now): no sign-in. Everything belongs to one owner.
 *   With Supabase set up, that owner is a real Supabase user the app creates.
 *   Without Supabase (local testing), it is a fixed local id.
 * AUTH_MODE=google: Google sign-in through Supabase.
 */
export const AUTH_MODE: "none" | "google" = process.env.AUTH_MODE === "google" ? "google" : "none";
export const LOCAL_OWNER_ID = "00000000-0000-4000-8000-000000000001";

export type Actor = { userId: string; email: string | null };

export class NotSignedIn extends Error {
  constructor() {
    super("Not signed in");
  }
}

let ownerId: Promise<string> | null = null;

/** Finds or creates the single Supabase owner account used when sign-in is off. */
function getSupabaseOwnerId(): Promise<string> {
  ownerId ??= (async () => {
    const admin = supabaseAdmin();
    const email = envOr("OWNER_EMAIL", "owner@editing-agents.local");
    const created = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (created.data.user) return created.data.user.id;
    for (let page = 1; page < 50; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      const found = data.users.find((u) => u.email === email);
      if (found) return found.id;
      if (data.users.length < 200) break;
    }
    throw new Error(`Could not create the owner account: ${created.error?.message ?? "unknown error"}`);
  })().catch((e) => {
    ownerId = null;
    throw e;
  });
  return ownerId;
}

export async function getActor(): Promise<Actor> {
  if (AUTH_MODE === "none") {
    if (!supabaseConfigured()) return { userId: LOCAL_OWNER_ID, email: null };
    return { userId: await getSupabaseOwnerId(), email: null };
  }
  const db = await supabaseServer();
  const { data } = await db.auth.getUser();
  if (!data.user) throw new NotSignedIn();
  return { userId: data.user.id, email: data.user.email ?? null };
}
