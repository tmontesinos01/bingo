import type { Metadata } from "next";
import { Caveat_Brush, Bricolage_Grotesque } from "next/font/google";
import "./globals.css";

const titulo = Caveat_Brush({
  weight: "400",
  subsets: ["latin"],
  variable: "--fb-titulo",
});

const cuerpo = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--fb-cuerpo",
});

export const metadata: Metadata = {
  title: "Club del Cartón",
  description: "Bingo entre amigos en salas privadas. Sin apuestas: sólo cartones, números y la emoción de cantar.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${titulo.variable} ${cuerpo.variable}`}>
      <body>{children}</body>
    </html>
  );
}
