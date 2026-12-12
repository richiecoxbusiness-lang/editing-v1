import { localStore } from "./local";
import { supabaseStore } from "./supabase";
import type { Store } from "./types";

export type { Store };

/** Supabase when its keys are set, otherwise a JSON file on this computer. */
export const supabaseConfigured = () =>
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

let store: Store | null = null;
export function getStore(): Store {
  store ??= supabaseConfigured() ? supabaseStore() : localStore();
  return store;
}
