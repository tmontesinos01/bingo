import Link from "next/link";
import CreateGameForm from "@/components/CreateGameForm";

export default function NuevaPartida() {
  return (
    <main className="contenido">
      <div className="topbar">
        <Link className="marca" href="/partidas">
          ← Mis partidas
        </Link>
      </div>
      <h1 style={{ fontSize: "3rem", marginBottom: "1.2rem" }}>Armemos la mesa</h1>
      <CreateGameForm />
    </main>
  );
}
