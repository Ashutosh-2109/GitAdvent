/**
 * Supabase client with the service role (bypasses RLS — server only!).
 * TODO(Dev A): once the designer runs `pnpm db:types`, import the generated
 * `Database` type from @gitadvent/db and pass it: createClient<Database>(…).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env";

let client: SupabaseClient | undefined;

export function db(): SupabaseClient {
  client ??= createClient(env.supabaseUrl(), env.supabaseServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
