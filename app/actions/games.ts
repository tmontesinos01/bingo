"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { randomInt } from "node:crypto";
import { getSupabaseServer } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { VARIANTS, type PatternId, type Variant } from "@/lib/bingo/variants";
import { generateCard, cardSignature } from "@/lib/bingo/cards";
import { evaluateClaim } from "@/lib/bingo/claims";
import type { BeginClaimResult } from "@/lib/supabase/types";
import type { Rng } from "@/lib/bingo/rng";

export interface ActionState {
  error?: string;
}

const settingsSchema = z.object({
  variant: z.coerce.number().refine((v): v is Variant => v === 75 || v === 80 || v === 90),
  pattern: z.string(),
  cards_per_player: z.coerce.number().int().min(1).max(3),
  marking: z.enum(["manual", "auto"]),
  caller: z.enum(["manual", "auto"]),
  interval_seconds: z.coerce.number().int().min(5).max(10),
});

function parseSettings(formData: FormData) {
  const parsed = settingsSchema.safeParse({
    variant: formData.get("variant"),
    pattern: formData.get("pattern"),
    cards_per_player: formData.get("cards_per_player"),
    marking: formData.get("marking"),
    caller: formData.get("caller"),
    interval_seconds: formData.get("interval_seconds") ?? 7,
  });
  if (!parsed.success) return null;
  const s = parsed.data;
  if (!VARIANTS[s.variant].patterns.includes(s.pattern as PatternId)) return null;
  return { ...s, pattern: s.pattern as PatternId };
}

async function requireUser() {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

export async function crearPartida(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  if (!user) return { error: "Tenés que iniciar sesión." };
  const s = parseSettings(formData);
  if (!s) return { error: "Esa combinación de reglas no es válida." };

  const { data, error } = await supabase.rpc("create_game", {
    p_variant: s.variant,
    p_pattern: s.pattern,
    p_cards_per_player: s.cards_per_player,
    p_marking: s.marking,
    p_caller: s.caller,
    p_interval_seconds: s.interval_seconds,
  });
  if (error) return { error: "No pudimos crear la partida. Probá de nuevo." };
  redirect(`/mesa/${data}`);
}

export async function unirme(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  if (!user) return { error: "Tenés que iniciar sesión." };
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{4,8}$/.test(code)) return { error: "El código tiene 6 letras y números." };

  const { data, error } = await supabase.rpc("join_game", { p_code: code });
  if (error) return { error: error.message || "No pudimos sumarte a la partida." };
  redirect(`/mesa/${data}`);
}

const secureRng: Rng = () => randomInt(2 ** 32) / 2 ** 32;

/** Reparte cartones únicos para cada jugador de la sala y arranca la ronda. */
export async function empezarPartida(gameId: string): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  if (!user) return { error: "Tenés que iniciar sesión." };

  const { data: game } = await supabase.from("games").select("*").eq("id", gameId).maybeSingle();
  if (!game) return { error: "No encontramos esa partida." };
  if (game.host_id !== user.id) return { error: "Sólo quien creó la sala puede empezar." };
  if (game.status !== "lobby") return { error: "La partida ya empezó." };

  const { data: players } = await supabase
    .from("game_players")
    .select("user_id")
    .eq("game_id", gameId);
  if (!players || players.length === 0) return { error: "Todavía no hay nadie en la mesa." };

  // Generamos cartones únicos por firma dentro de la partida.
  const cardsPayload: { user_id: string; position: number; cells: number[]; signature: string }[] = [];
  const signatures = new Set<string>();
  for (const p of players) {
    for (let pos = 1; pos <= game.cards_per_player; pos++) {
      let cells = generateCard(secureRng, game.variant);
      let sig = cardSignature(cells);
      let guard = 0;
      while (signatures.has(sig) && guard++ < 50) {
        cells = generateCard(secureRng, game.variant);
        sig = cardSignature(cells);
      }
      signatures.add(sig);
      cardsPayload.push({ user_id: p.user_id, position: pos, cells, signature: sig });
    }
  }

  const admin = getSupabaseAdmin();
  const { error } = await admin.rpc("start_round", {
    p_game: gameId,
    p_actor: user.id,
    p_cards: cardsPayload,
  });
  if (error) return { error: "No pudimos empezar. Probá de nuevo." };
  return {};
}

export interface ClaimReply {
  ok: boolean;
  reason?: string;
  duplicate?: boolean;
}

/**
 * Reclamo de línea/bingo: el servidor verifica el cartón contra el historial
 * oficial hasta la bola reclamada. No aceptamos la declaración del cliente.
 */
export async function cantar(cardId: string, requestId: string): Promise<ClaimReply> {
  const { user } = await requireUser();
  if (!user) return { ok: false, reason: "Tenés que iniciar sesión." };
  if (!z.string().uuid().safeParse(cardId).success || !z.string().uuid().safeParse(requestId).success) {
    return { ok: false, reason: "Ese reclamo no es válido." };
  }

  const admin = getSupabaseAdmin();
  const { data: begin, error: beginError } = await admin.rpc("begin_claim", {
    p_actor: user.id,
    p_card: cardId,
    p_request_id: requestId,
  });
  if (beginError) return { ok: false, reason: beginError.message || "No pudimos tomar el reclamo." };

  const r = begin as BeginClaimResult;
  if (r.duplicate) {
    return {
      ok: r.status === "valid" || r.status === "pending",
      reason: r.status === "invalid" ? r.reason ?? undefined : undefined,
      duplicate: true,
    };
  }

  const verdict = evaluateClaim({
    variant: r.variant!,
    pattern: r.pattern!,
    cells: r.cells!,
    marked: r.marked ?? [],
    drawn: r.drawn ?? [],
    marking: r.marking!,
  });

  const { error: resolveError } = await admin.rpc("resolve_claim", {
    p_claim: r.claim_id,
    p_valid: verdict.valid,
    p_reason: verdict.reason ?? null,
    p_winning_cells: verdict.winningCells ?? [],
  });
  if (resolveError) return { ok: false, reason: "No pudimos verificar el reclamo. Probá de nuevo." };
  return { ok: verdict.valid, reason: verdict.reason };
}

export async function revancha(gameId: string): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  if (!user) return { error: "Tenés que iniciar sesión." };
  const { error } = await supabase.rpc("rematch", { p_game: gameId });
  if (error) return { error: error.message || "No pudimos armar la revancha." };
  return {};
}
