import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "../env";
import type { Database } from "../db.types";

/**
 * Service-role client. Bypasses RLS: only use it in background jobs and in
 * server code that has already checked ownership. Never import from client code.
 */
let admin: SupabaseClient<Database> | null = null;
export function supabaseAdmin(): SupabaseClient<Database> {
  admin ??= createClient<Database>(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}
