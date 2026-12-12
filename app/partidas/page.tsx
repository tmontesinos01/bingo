import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSupabaseServer } from "@/lib/supabase/server";
import { salir } from "@/app/actions/auth";
import JoinForm from "@/components/JoinForm";
import type { GameStatus } from "@/lib/supabase/types";

const ESTADO: Record<GameStatus, string> = {
  lobby: "En la sala de espera",
  running: "En juego",
  verifying: "Revisando un canto",
  claim_window: "Ventana de reclamos",
  finished: "Terminada",
};

export default function MisPartidas() {
  return (
    <Suspense
      fallback={
        <main className="contenido" style={{ maxWidth: 640, paddingTop: "10vh" }}>
          <p>Buscando tus partidas…</p>
        </main>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/entrar?volver=/partidas");

  const { data: perfil } = await supabase.from("profiles").select("alias").eq("id", user.id).maybeSingle();
  const { data: membresias } = await supabase
    .from("game_players")
    .select("game_id, games(id, code, status, host_id, variant, pattern, updated_at)")
    .eq("user_id", user.id)
    .order("joined_at", { ascending: false });

  const partidas = (membresias ?? [])
    .map((m) => m.games as unknown as { id: string; code: string; status: GameStatus; host_id: string; variant: number } | null)
    .filter(Boolean) as { id: string; code: string; status: GameStatus; host_id: string; variant: number }[];
  const activas = partidas.filter((p) => p.status !== "finished");
  const terminadas = partidas.filter((p) => p.status === "finished");

  return (
    <main className="contenido" style={{ maxWidth: 640 }}>
      <div className="topbar">
        <span className="marca">Club del Cartón</span>
        <form action={salir}>
          <button className="btn btn--chico btn--papel" type="submit">
            Cerrar sesión
          </button>
        </form>
      </div>

      <h1 style={{ fontSize: "3rem" }}>Hola, {perfil?.alias ?? "jugador"}</h1>

      {activas.length > 0 && (
        <section className="tarjeta" style={{ marginTop: "1rem" }}>
          <h2 style={{ fontSize: "1.8rem" }}>Tu mesa está servida</h2>
          <ul style={{ listStyle: "none", padding: 0 }}>
            {activas.map((p) => (
              <li key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", padding: "0.5rem 0" }}>
                <span>
                  <strong>{p.variant} bolas</strong> · {ESTADO[p.status]}
                  {p.host_id === user.id ? " · sos el anfitrión" : ""}
                </span>
                <Link className="btn btn--chico" href={`/mesa/${p.code}`}>
                  Volver a la mesa
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="tarjeta" style={{ marginTop: "1rem" }}>
        <h2 style={{ fontSize: "1.8rem" }}>Crear partida</h2>
        <p className="ayuda">Elegís la variante, el objetivo y quién canta los números.</p>
        <Link className="btn" href="/partidas/nueva">
          Crear partida
        </Link>
      </section>

      <section className="tarjeta" style={{ marginTop: "1rem" }}>
        <h2 style={{ fontSize: "1.8rem" }}>Unirme con código</h2>
        <JoinForm />
      </section>

      {terminadas.length > 0 && (
        <section style={{ marginTop: "1rem" }}>
          <h2 style={{ fontSize: "1.4rem" }}>Mesas anteriores</h2>
          <ul style={{ listStyle: "none", padding: 0 }}>
            {terminadas.map((p) => (
              <li key={p.id} style={{ padding: "0.3rem 0" }}>
                <Link href={`/mesa/${p.code}`}>{p.code}</Link> · {p.variant} bolas · terminada
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
