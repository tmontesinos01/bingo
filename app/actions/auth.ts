"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { getSupabaseServer } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/supabase/env";

export interface AuthState {
  error?: string;
  info?: string;
}

const aliasSchema = z
  .string()
  .trim()
  .min(2, "El alias necesita al menos 2 letras.")
  .max(24, "El alias no puede pasar de 24 letras.")
  .regex(/^[\p{L}\p{N} _.'-]+$/u, "El alias sólo puede tener letras, números, espacios y . _ ' -");

const registroSchema = z.object({
  alias: aliasSchema,
  email: z.string().trim().toLowerCase().email("Ese email no parece válido."),
  password: z.string().min(8, "La contraseña necesita al menos 8 caracteres."),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Ese email no parece válido."),
  password: z.string().min(1, "Escribí tu contraseña."),
});

export async function registrar(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = registroSchema.safeParse({
    alias: formData.get("alias"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await getSupabaseServer();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { alias: parsed.data.alias },
      emailRedirectTo: `${siteUrl}/auth/confirm`,
    },
  });
  if (error) {
    if (error.code === "user_already_exists" || /already registered/i.test(error.message)) {
      return { error: "Ese email ya tiene cuenta. Probá entrar." };
    }
    if (/password/i.test(error.message)) return { error: "Elegí una contraseña más segura (mínimo 8 caracteres)." };
    return { error: "No pudimos crear la cuenta. Probá de nuevo en un rato." };
  }
  if (data.user && data.user.identities?.length === 0) {
    return { error: "Ese email ya tiene cuenta. Probá entrar." };
  }
  return { info: "¡Listo! Te mandamos un email para confirmar la cuenta. Revisá tu correo (y el spam)." };
}

export async function entrar(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await getSupabaseServer();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") {
      return { error: "Todavía no confirmaste tu email. Revisá el correo que te mandamos." };
    }
    if (error.code === "invalid_credentials") {
      return { error: "Email o contraseña incorrectos." };
    }
    return { error: "No pudimos entrar. Probá de nuevo en un rato." };
  }
  const volver = formData.get("volver");
  redirect(typeof volver === "string" && volver.startsWith("/") ? volver : "/partidas");
}

export async function salir() {
  const supabase = await getSupabaseServer();
  await supabase.auth.signOut();
  redirect("/");
}
