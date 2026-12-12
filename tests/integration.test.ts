/**
 * Integración contra Supabase local (`npx supabase start`).
 * Se saltea si no hay SUPABASE_SERVICE_ROLE_KEY en .env.local.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { generateCard, cardSignature } from "@/lib/bingo/cards";
import { randomInt } from "node:crypto";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SKIP = !URL || !ANON || !SERVICE;

const rng = () => randomInt(2 ** 32) / 2 ** 32;

const admin = SKIP ? null : createClient(URL!, SERVICE!, { auth: { persistSession: false } });

async function crearUsuario(alias: string) {
  const email = `${alias.toLowerCase()}-${randomInt(1e9)}@test.local`;
  const password = "contra-segura-123";
  const { data, error } = await admin!.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { alias },
  });
  if (error || !data.user) throw error ?? new Error("sin user");
  const client = createClient(URL!, ANON!);
  const { error: e2 } = await client.auth.signInWithPassword({ email, password });
  if (e2) throw e2;
  return { user: data.user, client };
}

async function crearPartida(host: SupabaseClient, over: Record<string, unknown> = {}) {
  const { data: code, error } = await host.rpc("create_game", {
    p_variant: 90,
    p_pattern: "two_rows",
    p_cards_per_player: 2,
    p_marking: "manual",
    p_caller: "manual",
    p_interval_seconds: 7,
    ...over,
  });
  if (error) throw error;
  const { data: game } = await host.from("games").select("*").eq("code", code).single();
  return game as { id: string; code: string; host_id: string; round: number; cards_per_player: number };
}

async function repartirYEmpezar(gameId: string, hostId: string) {
  const { data: players } = await admin!.from("game_players").select("user_id").eq("game_id", gameId);
  const { data: game } = await admin!.from("games").select("*").eq("id", gameId).single();
  const sigs = new Set<string>();
  const payload = players!.flatMap((p) =>
    Array.from({ length: game.cards_per_player }, (_, i) => {
      let cells = generateCard(rng, game.variant);
      let sig = cardSignature(cells);
      let g = 0;
      while (sigs.has(sig) && g++ < 50) {
        cells = generateCard(rng, game.variant);
        sig = cardSignature(cells);
      }
      sigs.add(sig);
      return { user_id: p.user_id, position: i + 1, cells, signature: sig };
    }),
  );
  const { error } = await admin!.rpc("start_round", { p_game: gameId, p_actor: hostId, p_cards: payload });
  if (error) throw error;
}

describe.skipIf(SKIP)("supabase local", () => {
  let host: Awaited<ReturnType<typeof crearUsuario>>;
  let guest: Awaited<ReturnType<typeof crearUsuario>>;
  let outsider: Awaited<ReturnType<typeof crearUsuario>>;

  beforeAll(async () => {
    host = await crearUsuario("HostTest");
    guest = await crearUsuario("GuestTest");
    outsider = await crearUsuario("OutTest");
  });

  it("el anfitrión crea y el invitado entra por código; el de afuera no ve nada", async () => {
    const game = await crearPartida(host.client);

    const { data: entrada } = await guest.client.rpc("join_game", { p_code: game.code });
    expect(entrada).toBe(game.code);

    // RLS: quien no es miembro no ve la partida ni por código.
    const { data: vista } = await outsider.client.from("games").select("id").eq("code", game.code);
    expect(vista).toEqual([]);

    // Unirse de nuevo devuelve la misma partida (idempotente).
    const { data: otra } = await guest.client.rpc("join_game", { p_code: game.code });
    expect(otra).toBe(game.code);

    const { data: jugadores } = await guest.client.from("game_players").select("alias").eq("game_id", game.id);
    expect(jugadores!.map((j) => j.alias).sort()).toEqual(["GuestTest", "HostTest"]);
  });

  it("al empezar: cartones sólo para el dueño, ingreso cerrado, reglas fijas", async () => {
    const game = await crearPartida(host.client);
    await guest.client.rpc("join_game", { p_code: game.code });
    await repartirYEmpezar(game.id, host.user.id);

    // Cada jugador ve únicamente sus cartones.
    const { data: misCartones } = await guest.client.from("cards").select("*").eq("game_id", game.id);
    expect(misCartones).toHaveLength(2);
    expect(misCartones!.every((c) => c.user_id === guest.user.id)).toBe(true);
    const { data: cartonesHost } = await host.client.from("cards").select("*").eq("game_id", game.id);
    expect(cartonesHost!.every((c) => c.user_id === host.user.id)).toBe(true);

    // Ingreso cerrado.
    const { error } = await outsider.client.rpc("join_game", { p_code: game.code });
    expect(error?.message).toContain("ya empezó");

    // Ni el anfitrión cambia reglas fuera del lobby.
    const { error: e2 } = await host.client.rpc("update_game_settings", {
      p_game: game.id, p_variant: 75, p_pattern: "row", p_cards_per_player: 1,
      p_marking: "manual", p_caller: "manual", p_interval_seconds: 7,
    });
    expect(e2?.message).toContain("quedaron fijas");
  });

  it("el cantador manual: sólo el anfitrión, sin bolas duplicadas ni repetidas", async () => {
    const game = await crearPartida(host.client, { p_cards_per_player: 1 });
    await guest.client.rpc("join_game", { p_code: game.code });
    await repartirYEmpezar(game.id, host.user.id);

    // El invitado no puede sacar bolas.
    const { error: e1 } = await guest.client.rpc("draw_ball", { p_game: game.id, p_expected_seq: 0 });
    expect(e1?.message).toContain("quien creó la sala");

    // Doble toque con la misma secuencia esperada: una sola bola.
    const { data: s1 } = await host.client.rpc("draw_ball", { p_game: game.id, p_expected_seq: 0 });
    const { data: s2 } = await host.client.rpc("draw_ball", { p_game: game.id, p_expected_seq: 0 });
    expect(s1).toBe(1);
    expect(s2).toBe(1);
    const { data: draws } = await guest.client.from("draws").select("*").eq("game_id", game.id);
    expect(draws).toHaveLength(1);

    // Sin repetición en 90 bolas.
    for (let seq = 1; seq < 90; seq++) {
      const { error } = await host.client.rpc("draw_ball", { p_game: game.id, p_expected_seq: seq });
      expect(error).toBeNull();
    }
    const { data: todas } = await host.client.from("draws").select("number").eq("game_id", game.id);
    expect(new Set(todas!.map((d) => d.number)).size).toBe(90);
    expect(todas).toHaveLength(90);

    // No hay bola 91.
    const { data: g } = await host.client.from("games").select("last_seq").eq("id", game.id).single();
    const { data: s91 } = await host.client.rpc("draw_ball", { p_game: game.id, p_expected_seq: g!.last_seq });
    expect(s91).toBe(90);
  });

  it("marcado: sólo el dueño, sólo números cantados, tocar dos veces desmarca", async () => {
    const game = await crearPartida(host.client, { p_cards_per_player: 1 });
    await repartirYEmpezar(game.id, host.user.id);

    const { data: cartones } = await host.client.from("cards").select("*").eq("game_id", game.id);
    const card = cartones![0];
    const numeroNoCantado = card.cells.find((n: number) => n > 0)!;

    // Marcar un número que no salió.
    const { error: e1 } = await host.client.rpc("toggle_mark", { p_card: card.id, p_number: numeroNoCantado });
    expect(e1?.message).toContain("todavía no salió");

    // Otro jugador no puede tocar el cartón ajeno.
    const { error: e2 } = await guest.client.rpc("toggle_mark", { p_card: card.id, p_number: numeroNoCantado });
    expect(e2?.message).toContain("no es tuyo");

    // Sacamos una bola y, si está en el cartón, se marca y desmarca.
    const { data: seq } = await host.client.rpc("draw_ball", { p_game: game.id, p_expected_seq: 0 });
    const { data: draw } = await host.client.from("draws").select("number").eq("game_id", game.id).eq("seq", seq).single();
    const enCarton = card.cells.includes(draw!.number);
    const { error: e3 } = await host.client.rpc("toggle_mark", { p_card: card.id, p_number: draw!.number });
    if (enCarton) {
      expect(e3).toBeNull();
      const { data: marcado } = await host.client.from("cards").select("marked").eq("id", card.id).single();
      expect(marcado!.marked).toContain(draw!.number);
      const { error: e4 } = await host.client.rpc("toggle_mark", { p_card: card.id, p_number: draw!.number });
      expect(e4).toBeNull();
      const { data: desmarcado } = await host.client.from("cards").select("marked").eq("id", card.id).single();
      expect(desmarcado!.marked).not.toContain(draw!.number);
    } else {
      expect(e3?.message).toContain("no está en tu cartón");
    }
  });

  it("reclamo: válido abre ventana, comparte victoria y el sorteo se detiene", async () => {
    const game = await crearPartida(host.client, { p_cards_per_player: 1, p_pattern: "full" });
    await guest.client.rpc("join_game", { p_code: game.code });
    await repartirYEmpezar(game.id, host.user.id);

    // Cantamos todas las bolas y marcamos ambos cartones por completo (modo manual).
    for (let seq = 0; seq < 90; seq++) {
      await host.client.rpc("draw_ball", { p_game: game.id, p_expected_seq: seq });
    }
    for (const jug of [host, guest]) {
      const { data: cartones } = await jug.client.from("cards").select("*").eq("game_id", game.id);
      for (const n of cartones![0].cells.filter((n: number) => n > 0)) {
        await jug.client.rpc("toggle_mark", { p_card: cartones![0].id, p_number: n });
      }
    }

    // Un reclamo inválido no puede venir del cartón de otro.
    const { data: cartonesHost } = await host.client.from("cards").select("*").eq("game_id", game.id);
    const cardHost = cartonesHost![0];
    const { error: e1 } = await admin!.rpc("begin_claim", {
      p_actor: guest.user.id,
      p_card: cardHost.id,
      p_request_id: crypto.randomUUID(),
    });
    expect(e1?.message).toContain("no es tuyo");

    // Host reclama: el servidor (admin) valida → ventana.
    const { data: b1 } = await admin!.rpc("begin_claim", {
      p_actor: host.user.id,
      p_card: cardHost.id,
      p_request_id: crypto.randomUUID(),
    });
    expect(b1.ball_seq).toBe(90);
    await admin!.rpc("resolve_claim", { p_claim: b1.claim_id, p_valid: true, p_reason: null, p_winning_cells: [] });
    const { data: g1 } = await host.client.from("games").select("status").eq("id", game.id).single();
    expect(g1!.status).toBe("claim_window");

    // El invitado reclama sobre la misma bola y también gana.
    const { data: cartonesGuest } = await guest.client.from("cards").select("*").eq("game_id", game.id);
    const { data: b2 } = await admin!.rpc("begin_claim", {
      p_actor: guest.user.id,
      p_card: cartonesGuest![0].id,
      p_request_id: crypto.randomUUID(),
    });
    expect(b2.ball_seq).toBe(90); // misma extracción
    await admin!.rpc("resolve_claim", { p_claim: b2.claim_id, p_valid: true, p_reason: null, p_winning_cells: [] });

    // El cantador no avanza durante la ventana.
    const { error: eDraw } = await host.client.rpc("draw_ball", { p_game: game.id, p_expected_seq: 90 });
    expect(eDraw).not.toBeNull();

    // Cerramos la ventana (tick simula el paso del tiempo actualizando ends_at).
    await admin!.from("games").update({ claim_window_ends_at: new Date(Date.now() - 1000).toISOString() }).eq("id", game.id);
    await host.client.rpc("tick_game", { p_game: game.id });
    const { data: g2 } = await host.client.from("games").select("status").eq("id", game.id).single();
    expect(g2!.status).toBe("finished");

    // Ambos reclamos válidos comparten la victoria.
    const { data: validos } = await guest.client.from("claims").select("alias").eq("game_id", game.id).eq("status", "valid");
    expect(validos!.map((c) => c.alias).sort()).toEqual(["GuestTest", "HostTest"]);
  });

  it("reclamo inválido explica el motivo y el sorteo se reanuda", async () => {
    const game = await crearPartida(host.client, { p_cards_per_player: 1, p_pattern: "full" });
    await repartirYEmpezar(game.id, host.user.id);
    await host.client.rpc("draw_ball", { p_game: game.id, p_expected_seq: 0 });

    const { data: cartones } = await host.client.from("cards").select("*").eq("game_id", game.id);
    const card = cartones![0];
    const { data: b } = await admin!.rpc("begin_claim", {
      p_actor: host.user.id,
      p_card: card.id,
      p_request_id: crypto.randomUUID(),
    });
    // Estado: verifying, pausado.
    const { data: g } = await host.client.from("games").select("status").eq("id", game.id).single();
    expect(g!.status).toBe("verifying");

    await admin!.rpc("resolve_claim", {
      p_claim: b.claim_id,
      p_valid: false,
      p_reason: "Te falta el 42 para el cartón lleno.",
      p_winning_cells: [],
    });
    const { data: g2 } = await host.client.from("games").select("status").eq("id", game.id).single();
    expect(g2!.status).toBe("running");
    const { data: claim } = await host.client.from("claims").select("*").eq("id", b.claim_id).single();
    expect(claim!.status).toBe("invalid");
    expect(claim!.reason).toContain("Te falta");
  });

  it("las RPCs de arbitraje no las puede llamar un usuario", async () => {
    const { error } = await guest.client.rpc("begin_claim", {
      p_actor: guest.user.id,
      p_card: crypto.randomUUID(),
      p_request_id: crypto.randomUUID(),
    });
    expect(error).not.toBeNull();
    expect(error!.message + error!.code).toMatch(/permission|denied|42501/i);
  });
});
