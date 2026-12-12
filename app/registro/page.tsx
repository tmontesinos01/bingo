import Link from "next/link";
import InkBackground from "@/components/InkBackground";
import AuthForm from "@/components/AuthForm";

export default function Registro() {
  return (
    <div className="pagina">
      <InkBackground intensity="hero" />
      <main className="contenido" style={{ maxWidth: 460 }}>
        <Link className="marca" href="/">
          ← Club del Cartón
        </Link>
        <h1 style={{ fontSize: "3rem", marginTop: "1rem" }}>Sumate al club</h1>
        <div className="tarjeta" style={{ marginTop: "1rem" }}>
          <AuthForm modo="registro" />
          <p style={{ marginBottom: 0 }}>
            ¿Ya tenés cuenta? <Link href="/entrar">Entrá por acá</Link>
          </p>
        </div>
        <p className="ayuda" style={{ marginTop: "1rem" }}>
          Tu email sólo se usa para entrar: nunca se muestra en la mesa.
        </p>
      </main>
    </div>
  );
}
