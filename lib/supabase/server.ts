import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { assertPublicEnv } from "./env";

/** Cliente con la sesión del usuario (cookies). Sólo lectura/escritura bajo RLS + RPCs. */
export async function getSupabaseServer() {
  const { url, key } = assertPublicEnv();
  const cookieStore = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(toSet) {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // En Server Components las cookies no se pueden escribir; proxy.ts las renueva.
        }
      },
    },
  });
}
