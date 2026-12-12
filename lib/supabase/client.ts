"use client";

import { createBrowserClient } from "@supabase/ssr";
import { assertPublicEnv } from "./env";
import type { SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;

export function getSupabaseBrowser(): SupabaseClient {
  if (!client) {
    const { url, key } = assertPublicEnv();
    client = createBrowserClient(url, key);
  }
  return client;
}
