"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { empezarPartida, cantar, revancha } from "@/app/actions/games";
import { VARIANTS } from "@/lib/bingo/variants";
import { goalText, formatBall, claimButtonText, winStamp } from "@/lib/bingo/announce";
import { cardCanClaim } from "@/lib/bingo/claims";
import { numberedCells } from "@/lib/bingo/patterns";
import BingoCard from "@/components/BingoCard";
import type { CardRow, ClaimRow, DrawRow, GameRow, PlayerRow } from "@/lib/supabase/types";

type Fase = "cargando" | "unirse" | "sala" | "error";

function Confetti() {
  const piezas = useMemo(
    () =>
      Array.from({ length: 90 }, (_, i) => ({
        left: `${(i * 37) % 100}%`,
        retraso: `${(i % 20) * 0.08}s`,
        dur: `${2 + (i % 5) * 0.4}s`,
        giro: `${360 + (i % 7) * 140}deg`,
        color: ["var(--papel)", "var(--tinta-suave)", "var(--naranja)", "var(--lima)"][i % 4],
      })),
    [],
  );
  return (
    <>
      {piezas.map((p, i) => (
        <span
          key={i}
          className="confetti"
          aria-hidden="true"
          style={{
            left: p.left,
            background: p.color,
            ["--retraso" as string]: p.retraso,
            ["--dur" as string]: p.dur,
            ["--giro" as string]: p.giro,
          }}
        />
      ))}
    </>
  );
}

export default function GameRoom({ code }: { code: string }) {
  const supabase = useMemo(() => getSupabaseBrowser(), []);
  const [fase, setFase] = useState<Fase>("cargando");
  const [error, setError] = useState("");
  const [me, setMe] = useState("");
  const [game, setGame] = useState<GameRow | null>(null);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [cards, setCards] = useState<CardRow[]>([]);
  const [draws, setDraws] = useState<DrawRow[]>([]);
  const [claims, setClaims] = useState<ClaimRow[]>([]);
  const [anuncio, setAnuncio] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [celebrando, setCelebrando] = useState<string | null>(null);
  const [confetti, setConfetti] = useState(false);
  const requestIds = useRef<Record<string, string>>({});
  const cardRef = useRef(cards);
  const gameRef = useRef(game);
  useEffect(() => {
    cardRef.current = cards;
    gameRef.current = game;
  }, [cards, game]);

  const avisar = useCallback((msg: string) => setAnuncio(`${Date.now()}:${msg}`), []);

  const cargar = useCallback(
    async (uid: string) => {
      const { data: g } = await supabase.from("games").select("*").eq("code", code).maybeSingle();
      if (!g) {
        setFase("unirse");
        return null;
      }
      const game = g as GameRow;
      const [{ data: ps }, { data: cs }, { data: ds }, { data: cl }] = await Promise.all([
        supabase.from("game_players").select("*").eq("game_id", game.id).order("joined_at"),
        supabase.from("cards").select("*").eq("game_id", game.id).eq("round", game.round).eq("user_id", uid).order("position"),
        supabase.from("draws").select("*").eq("game_id", game.id).eq("round", game.round).order("seq"),
        supabase.from("claims").select("*").eq("game_id", game.id).eq("round", game.round).order("created_at"),
      ]);
      setGame(game);
      setPlayers((ps ?? []) as PlayerRow[]);
      setCards((cs ?? []) as CardRow[]);
      setDraws((ds ?? []) as DrawRow[]);
      setClaims((cl ?? []) as ClaimRow[]);
      setFase("sala");
      return game;
    },
    [supabase, code],
  );

  // Carga inicial + sesión.
  useEffect(() => {
    let vivo = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!vivo) return;
      const uid = data.user?.id;
      if (!uid) {
        setError("Tenés que iniciar sesión para entrar a la mesa.");
        setFase("error");
        return;
      }
      setMe(uid);
      cargar(uid);
    });
    return () => {
      vivo = false;
    };
  }, [supabase, cargar]);

  // Resincronización de respaldo: si un evento de realtime se pierde
  // (suscripción tardía, reconexión), el estado converge igual.
  const sincronizar = useCallback(
    async (g: GameRow, uid: string) => {
      const [{ data: ps }, { data: cs }, { data: ds }, { data: cl }] = await Promise.all([
        supabase.from("game_players").select("*").eq("game_id", g.id).order("joined_at"),
        supabase.from("cards").select("*").eq("game_id", g.id).eq("round", g.round).eq("user_id", uid).order("position"),
        supabase.from("draws").select("*").eq("game_id", g.id).eq("round", g.round).order("seq"),
        supabase.from("claims").select("*").eq("game_id", g.id).eq("round", g.round).order("created_at"),
      ]);
      setPlayers((ps ?? []) as PlayerRow[]);
      setCards((cs ?? []) as CardRow[]);
      setDraws((ds ?? []) as DrawRow[]);
      setClaims((cl ?? []) as ClaimRow[]);
    },
    [supabase],
  );

  // Suscripción en tiempo real.
  useEffect(() => {
    if (!game?.id || fase !== "sala") return;
    const id = game.id;
    const canal = supabase
      .channel(`mesa-${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games", filter: `id=eq.${id}` }, (p) => {
        const g = p.new as GameRow;
        setGame(g);
        if (g.status === "finished") setConfetti(g.pattern === "full");
        void sincronizar(g, me);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "game_players", filter: `game_id=eq.${id}` }, (p) =>
        setPlayers((prev) => [...prev, p.new as PlayerRow]),
      )
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "draws", filter: `game_id=eq.${id}` }, (p) => {
        const d = p.new as DrawRow;
        setDraws((prev) => {
          if (prev.some((x) => x.seq === d.seq)) return prev;
          const g = gameRef.current;
          if (g) avisar(`Salió el ${formatBall(g.variant, d.number)}`);
          return [...prev, d];
        });
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "claims", filter: `game_id=eq.${id}` },
        (p) => {
          const c = p.new as ClaimRow;
          setClaims((prev) => {
            const i = prev.findIndex((x) => x.id === c.id);
            if (i === -1) {
              avisar(`${c.alias} cantó…`);
              return [...prev, c];
            }
            const antes = prev[i].status;
            const next = [...prev];
            next[i] = c;
            if (antes === "pending" && c.status === "valid") avisar(`¡${c.alias} ${c.pattern === "full" ? "cantó bingo" : "cantó línea"}!`);
            if (antes === "pending" && c.status === "invalid") avisar(`El canto de ${c.alias} no valía.`);
            return next;
          });
          if (c.status === "valid" && cardRef.current.some((k) => k.id === c.card_id)) {
            setCelebrando(c.card_id);
            window.setTimeout(() => setCelebrando((v) => (v === c.card_id ? null : v)), 3200);
          }
        },
      )
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "cards", filter: `game_id=eq.${id}` }, (p) => {
        const c = p.new as CardRow;
        if (c.user_id !== me) return;
        setCards((prev) => prev.map((x) => (x.id === c.id ? c : x)));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "cards", filter: `game_id=eq.${id}` }, (p) => {
        const c = p.new as CardRow;
        if (c.user_id !== me || c.round !== game.round) return;
        setCards((prev) => (prev.some((x) => x.id === c.id) ? prev : [...prev, c]));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, game?.id, game?.round, fase, me, avisar]);

  // Tick: empuja el reloj del servidor (bolas automáticas y cierre de ventana).
  const enJuego = game && ["running", "verifying", "claim_window"].includes(game.status);
  useEffect(() => {
    if (!enJuego || !game) return;
    const t = window.setInterval(() => {
      supabase.rpc("tick_game", { p_game: game.id }).then(() => {});
    }, 1200);
    return () => window.clearInterval(t);
  }, [supabase, enJuego, game]);

  useEffect(() => {
    if (fase !== "sala" || !game || !me) return;
    const t = window.setInterval(() => {
      supabase
        .from("games")
        .select("*")
        .eq("id", game.id)
        .single()
        .then(({ data }) => {
          if (data) {
            const g = data as GameRow;
            setGame(g);
            if (g.status === "finished") setConfetti(g.pattern === "full");
            void sincronizar(g, me);
          }
        });
    }, 4000);
    return () => window.clearInterval(t);
  }, [supabase, fase, game, me, sincronizar]);

  const drawnSet = useMemo(() => new Set(draws.map((d) => d.number)), [draws]);
  const soyAnfitrion = game?.host_id === me;

  const markedIndexSet = useCallback(
    (card: CardRow) => {
      const s = new Set<number>();
      card.cells.forEach((n, i) => {
        if (n === 0 && i === VARIANTS[game!.variant].freeCenter) s.add(i);
        else if (n > 0 && (game!.marking === "auto" ? drawnSet.has(n) : card.marked.includes(n))) s.add(i);
      });
      return s;
    },
    [game, drawnSet],
  );

  const markedNumbers = useCallback(
    (card: CardRow) =>
      game!.marking === "auto" ? card.cells.filter((n) => n > 0 && drawnSet.has(n)) : card.marked,
    [game, drawnSet],
  );

  async function tocarFicha(card: CardRow, index: number) {
    if (!game || game.marking !== "manual") return;
    const n = card.cells[index];
    if (!drawnSet.has(n)) {
      avisar("Ese número todavía no salió.");
      return;
    }
    const { data, error } = await supabase.rpc("toggle_mark", { p_card: card.id, p_number: n });
    if (error) {
      avisar(error.message || "No pudimos marcar esa ficha.");
      return;
    }
    setCards((prev) => prev.map((c) => (c.id === card.id ? { ...c, marked: data as number[] } : c)));
  }

  async function sacarBola() {
    if (!game || ocupado) return;
    setOcupado(true);
    const { error } = await supabase.rpc("draw_ball", { p_game: game.id, p_expected_seq: game.last_seq });
    setOcupado(false);
    if (error) avisar(error.message || "No pudimos sacar la bola.");
  }

  async function reclamar(card: CardRow) {
    if (!game || ocupado) return;
    if (!requestIds.current[card.id]) requestIds.current[card.id] = crypto.randomUUID();
    setOcupado(true);
    const r = await cantar(card.id, requestIds.current[card.id]);
    setOcupado(false);
    if (!r.ok && r.reason) avisar(r.reason);
    else if (r.ok) avisar("Recibimos tu canto, lo estamos verificando…");
  }

  async function empezar() {
    if (!game || ocupado) return;
    setOcupado(true);
    const r = await empezarPartida(game.id);
    setOcupado(false);
    if (r.error) avisar(r.error);
  }

  async function otraVuelta() {
    if (!game || ocupado) return;
    setOcupado(true);
    setConfetti(false);
    const r = await revancha(game.id);
    setOcupado(false);
    if (r.error) avisar(r.error);
  }

  async function sumarme() {
    setOcupado(true);
    const { error } = await supabase.rpc("join_game", { p_code: code });
    if (error) {
      setOcupado(false);
      setError(error.message);
      setFase("error");
      return;
    }
    const g = await cargar(me);
    if (!g) {
      setError("No pudimos abrir la partida.");
      setFase("error");
    }
    setOcupado(false);
  }

  // ---------------------------------------------------------------------------

  if (fase === "cargando") {
    return (
      <main className="contenido" style={{ maxWidth: 560, textAlign: "center", paddingTop: "15vh" }}>
        <p role="status">Preparando la mesa…</p>
        <span className="sr-only" aria-live="polite" />
      </main>
    );
  }

  if (fase === "error") {
    return (
      <main className="contenido" style={{ maxWidth: 560 }}>
        <div className="tarjeta" style={{ marginTop: "10vh" }}>
          <h1 style={{ fontSize: "2.4rem" }}>Uy</h1>
          <p>{error}</p>
          <Link className="btn btn--papel" href="/partidas">
            Volver a mis partidas
          </Link>
        </div>
      </main>
    );
  }

  if (fase === "unirse") {
    return (
      <main className="contenido" style={{ maxWidth: 560 }}>
        <div className="tarjeta" style={{ marginTop: "10vh", textAlign: "center" }}>
          <h1 style={{ fontSize: "2.6rem" }}>Mesa {code}</h1>
          <p>Es una sala privada. ¿Te sumás?</p>
          <button className="btn" onClick={sumarme} disabled={ocupado}>
            {ocupado ? "Sumando…" : "Sumarme a la mesa"}
          </button>
          <p>
            <Link href="/partidas">Volver a mis partidas</Link>
          </p>
        </div>
      </main>
    );
  }

  if (!game) return null;

  // ----------------------------------- lobby -----------------------------------
  if (game.status === "lobby") {
    return (
      <main className="contenido" style={{ maxWidth: 640 }}>
        <div className="topbar">
          <Link className="marca" href="/partidas">
            ← Mis partidas
          </Link>
        </div>
        <h1 style={{ fontSize: "2.8rem" }}>Sala de espera</h1>

        <div className="tarjeta" style={{ textAlign: "center", marginTop: "1rem" }}>
          <p className="ayuda" style={{ margin: 0 }}>Pasales este código a tus amigos</p>
          <div className="codigo">{game.code}</div>
          <div style={{ marginTop: "0.8rem" }}>
            <CopyButton texto={game.code} />
          </div>
        </div>

        <div className="tarjeta" style={{ marginTop: "1rem" }}>
          <h2 style={{ fontSize: "1.6rem" }}>En la mesa</h2>
          <ul className="jugadores">
            {players.map((p) => (
              <li key={p.user_id} className={p.user_id === game.host_id ? "anfitrion" : ""}>
                {p.alias}
                {p.user_id === game.host_id ? " ★" : ""}
              </li>
            ))}
          </ul>
        </div>

        <div className="tarjeta" style={{ marginTop: "1rem" }}>
          <h2 style={{ fontSize: "1.6rem" }}>Las reglas</h2>
          <ul style={{ lineHeight: 1.7, paddingLeft: "1.2rem" }}>
            <li>{goalText(game.variant, game.pattern)}</li>
            <li>{game.cards_per_player} {game.cards_per_player === 1 ? "cartón" : "cartones"} por jugador</li>
            <li>
              Marcado {game.marking === "manual" ? "manual: tocás tus fichas" : "automático: se marcan solas"} ·
              Cantador {game.caller === "manual" ? "manual: el anfitrión saca las bolas" : `automático cada ${game.interval_seconds}s`}
            </li>
            <li>Ventana de reclamo: 5 segundos · en empate, la victoria se comparte</li>
          </ul>
          {soyAnfitrion ? (
            <>
              <button className="btn" onClick={empezar} disabled={ocupado}>
                {ocupado ? "Repartiendo cartones…" : "Empezar partida"}
              </button>
              <p className="ayuda">Al empezar se cierra el ingreso y las reglas quedan fijas.</p>
            </>
          ) : (
            <p className="ayuda">Esperando a que {players.find((p) => p.user_id === game.host_id)?.alias ?? "el anfitrión"} empiece…</p>
          )}
        </div>
        <AriaLive mensaje={anuncio} />
      </main>
    );
  }

  // ---------------------------------- resultado --------------------------------
  if (game.status === "finished") {
    const ganadores = claims.filter((c) => c.status === "valid");
    return (
      <main className="contenido" style={{ maxWidth: 720, textAlign: "center" }}>
        {confetti && <Confetti />}
        <div style={{ marginTop: "8vh" }}>
          <span className="sello">{winStamp(game.pattern)}</span>
          <h1 style={{ fontSize: "2.4rem", marginTop: "1rem" }}>
            {ganadores.length === 0
              ? "Nadie cantó"
              : ganadores.length === 1
                ? `${ganadores[0].alias} ganó`
                : `¡Empate! Ganaron ${ganadores.map((g) => g.alias).join(" y ")}`}
          </h1>
          {ganadores.length > 0 && (
            <p>
              con {goalText(game.variant, game.pattern).toLowerCase()} hasta la bola nº{" "}
              {ganadores[0].ball_seq}
            </p>
          )}

          <div className="mesa__cartones" style={{ maxWidth: 520, margin: "1.4rem auto" }}>
            {ganadores.map((g) => (
              <div key={g.id}>
                <p style={{ fontWeight: 800 }}>El cartón de {g.alias}</p>
                <BingoCard
                  variant={game.variant}
                  cells={g.card_cells}
                  marked={new Set(numberedCells(g.card_cells))}
                  drawn={drawnSet}
                  winning={new Set(g.winning_cells)}
                  disabled
                  label={`Cartón ganador de ${g.alias}`}
                />
              </div>
            ))}
          </div>

          <div style={{ display: "flex", gap: "0.8rem", justifyContent: "center", flexWrap: "wrap" }}>
            {soyAnfitrion && (
              <button className="btn" onClick={otraVuelta} disabled={ocupado}>
                {ocupado ? "Preparando…" : "Revancha (sorteo y cartones nuevos)"}
              </button>
            )}
            <Link className="btn btn--papel" href="/partidas">
              Volver a mis partidas
            </Link>
          </div>
        </div>
        <AriaLive mensaje={anuncio} />
      </main>
    );
  }

  // ----------------------------------- mesa ------------------------------------
  const ultima = draws[draws.length - 1];
  const enPausa = game.status === "verifying" || game.status === "claim_window";
  const reclamoPendiente = claims.find((c) => c.status === "pending");
  const ventana = game.status === "claim_window";

  return (
    <main className="contenido">
      <div className="topbar">
        <Link className="marca" href="/partidas">
          ← Salir de la mesa
        </Link>
        <strong>{goalText(game.variant, game.pattern)}</strong>
      </div>

      {reclamoPendiente && (
        <p className="banner" role="status">
          {reclamoPendiente.alias} cantó: estamos verificando su cartón…
        </p>
      )}
      {ventana && (
        <p className="banner" role="status">
          ¡Hay canto! Todavía podés reclamar sobre esta misma bola.
        </p>
      )}

      <div className="mesa">
        <section className="mesa__panel" aria-label="Cantador">
          <div className="tarjeta" style={{ textAlign: "center" }}>
            <p className="ayuda" style={{ margin: 0 }}>Última bola</p>
            <span key={ultima?.seq ?? 0} className={`bola-grande ${ultima ? "bola-grande--nueva" : ""}`}>
              {ultima ? formatBall(game.variant, ultima.number) : "—"}
            </span>
            <p className="ayuda">
              {draws.length} de {game.variant} cantadas
            </p>
            {game.caller === "manual" && soyAnfitrion && (
              <button className="btn btn--tinta" onClick={sacarBola} disabled={ocupado || enPausa}>
                {enPausa ? "Cantador en pausa" : ocupado ? "Sacando…" : "Sacar bola"}
              </button>
            )}
            {game.caller === "auto" && <p className="ayuda">El cantador automático saca una bola cada {game.interval_seconds}s.</p>}
          </div>

          <details className="tarjeta historial-plegable" style={{ marginTop: "1rem" }} open={draws.length <= 20}>
            <summary>
              Historial ({draws.length})
            </summary>
            <div className="historial">
              {draws.map((d) => (
                <span key={d.seq} className={`historial__bola ${d.seq === ultima?.seq ? "historial__bola--ultima" : ""}`}>
                  {formatBall(game.variant, d.number)}
                </span>
              ))}
            </div>
          </details>
        </section>

        <section className="mesa__cartones" aria-label="Tus cartones">
          {cards.map((card, idx) => {
            const marcadasIdx = markedIndexSet(card);
            const numerosMarcados = markedNumbers(card);
            const puede = enJuego && cardCanClaim(game.variant, game.pattern, card.cells, numerosMarcados, game.marking);
            const yaCanto = claims.some((c) => c.card_id === card.id && c.status !== "invalid");
            return (
              <div key={card.id} style={{ position: "relative" }}>
                {celebrando === card.id && <div className="mancha-lima" aria-hidden="true" />}
                <BingoCard
                  variant={game.variant}
                  cells={card.cells}
                  marked={marcadasIdx}
                  drawn={drawnSet}
                  onToggle={game.marking === "manual" ? (i) => tocarFicha(card, i) : undefined}
                  winning={claims.find((c) => c.card_id === card.id && c.status === "valid") ? new Set(claims.find((c) => c.card_id === card.id && c.status === "valid")!.winning_cells) : undefined}
                  celebrating={celebrando === card.id}
                  label={`Tu cartón ${cards.length > 1 ? idx + 1 : ""}`}
                />
                <div style={{ display: "flex", justifyContent: "center", marginTop: "0.6rem" }}>
                  <button
                    className="btn btn--naranja"
                    disabled={!puede || yaCanto || ocupado}
                    onClick={() => reclamar(card)}
                  >
                    {yaCanto ? "Ya cantaste" : claimButtonText(game.pattern)}
                  </button>
                </div>
              </div>
            );
          })}
          {cards.length === 0 && <p>Repartiendo tus cartones…</p>}
        </section>
      </div>
      <AriaLive mensaje={anuncio} />
    </main>
  );
}

function AriaLive({ mensaje }: { mensaje: string }) {
  const texto = mensaje.includes(":") ? mensaje.slice(mensaje.indexOf(":") + 1) : mensaje;
  return (
    <div className="sr-only" aria-live="polite" aria-atomic="true">
      {texto}
    </div>
  );
}

function CopyButton({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      className="btn btn--chico btn--papel"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setCopiado(true);
          window.setTimeout(() => setCopiado(false), 1500);
        } catch {
          setCopiado(false);
        }
      }}
    >
      {copiado ? "¡Copiado! ✓" : "Copiar código"}
    </button>
  );
}
