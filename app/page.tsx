import Link from "next/link";
import InkBackground from "@/components/InkBackground";
import { Rayitos, Asterisco, Onditas } from "@/components/Ornaments";

export default function Inicio() {
  return (
    <div className="pagina">
      <InkBackground intensity="hero" />
      <main className="contenido">
        <section className="hero">
          <div>
            <p style={{ display: "flex", alignItems: "center", gap: "0.6rem", fontWeight: 800 }}>
              <Asterisco /> El bingo de siempre, con amigos <Asterisco />
            </p>
            <h1 className="titulo-gigante">
              Club del <span className="resaltado">Cartón</span>
            </h1>
            <p style={{ fontSize: "1.15rem", maxWidth: "34ch", fontWeight: 600 }}>
              Salas privadas con código, un cantador digital y tus cartones. Sin apuestas ni premios: el plan es juntarse.
            </p>
            <Onditas />
            <div className="hero__acciones">
              <Link className="btn" href="/registro">
                Crear cuenta
              </Link>
              <Link className="btn btn--papel" href="/entrar">
                Ya tengo cuenta
              </Link>
            </div>
          </div>
          <div style={{ position: "relative", display: "grid", placeItems: "center" }}>
            <div style={{ position: "absolute", top: 0, right: "12%" }}>
              <Rayitos />
            </div>
            <div className="ficha-muestra" aria-hidden="true">
              <div className="ficha-muestra__cara ficha-muestra__frente">75</div>
              <div className="ficha-muestra__cara ficha-muestra__dorso">✓</div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
