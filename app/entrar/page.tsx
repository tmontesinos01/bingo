import { Suspense } from "react";
import Link from "next/link";
import InkBackground from "@/components/InkBackground";
import AuthForm from "@/components/AuthForm";

async function Contenido({ searchParams }: { searchParams: Promise<{ volver?: string; error?: string }> }) {
  const { volver, error } = await searchParams;
  return (
    <>
      {error === "link" && (
        <p className="aviso">El enlace venció o ya se usó. Entrá con tu contraseña o pedí otro registro.</p>
      )}
      <div className="tarjeta" style={{ marginTop: "1rem" }}>
        <AuthForm modo="entrar" volver={volver} />
        <p style={{ marginBottom: 0 }}>
          ¿Primera vez? <Link href="/registro">Creá tu cuenta</Link>
        </p>
      </div>
    </>
  );
}

export default function Entrar({
  searchParams,
}: {
  searchParams: Promise<{ volver?: string; error?: string }>;
}) {
  return (
    <div className="pagina">
      <InkBackground intensity="hero" />
      <main className="contenido" style={{ maxWidth: 460 }}>
        <Link className="marca" href="/">
          ← Club del Cartón
        </Link>
        <h1 style={{ fontSize: "3rem", marginTop: "1rem" }}>¡Hola de nuevo!</h1>
        <Suspense>
          <Contenido searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
