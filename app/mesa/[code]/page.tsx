import { Suspense } from "react";
import GameRoom from "@/components/GameRoom";
import InkBackground from "@/components/InkBackground";

async function Mesa({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <GameRoom code={code.toUpperCase()} />;
}

export default function MesaPage({ params }: { params: Promise<{ code: string }> }) {
  return (
    <div className="pagina">
      <InkBackground intensity="margins" />
      <Suspense
        fallback={
          <main className="contenido" style={{ maxWidth: 560, textAlign: "center", paddingTop: "15vh" }}>
            <p>Preparando la mesa…</p>
          </main>
        }
      >
        <Mesa params={params} />
      </Suspense>
    </div>
  );
}
