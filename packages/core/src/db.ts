/**
 * Supabase client with the service role (bypasses RLS — server only!).
 */
import type { Database } from "@gitadvent/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env";

let client: SupabaseClient<Database> | undefined;

export function db(): SupabaseClient<Database> {
  client ??= createClient<Database>(env.supabaseUrl(), env.supabaseServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
