"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Shader, Marble, FilmGrain } from "shaders/react";

function useReducedMotion() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

/**
 * Fondo decorativo de tinta: dos tintas (verde hoja y lima) que se mezclan
 * lentamente sobre el papel, con movimiento propio. Nunca intercepta toques.
 * Sin WebGPU o con prefers-reduced-motion → degradado estático.
 */
export default function InkBackground({ intensity = "hero" }: { intensity?: "hero" | "margins" }) {
  const reduced = useReducedMotion();
  const [gpu, setGpu] = useState<boolean | null>(() => {
    const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown | null> } };
    return nav.gpu ? null : false;
  });
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown | null> } };
    if (!nav.gpu) return;
    let activo = true;
    nav.gpu
      .requestAdapter()
      .then((adapter) => {
        if (activo) setGpu(!!adapter);
      })
      .catch(() => {
        if (activo) setGpu(false);
      });
    return () => {
      activo = false;
    };
  }, []);

  if (reduced || fallo || gpu === false) {
    return <div className="fondo-estatico" aria-hidden="true" />;
  }
  if (gpu === null) {
    return null; // mientras detectamos, papel plano
  }

  return (
    <div className={`fondo-tinta fondo-tinta--${intensity}`} aria-hidden="true">
      <Shader
        style={{ width: "100%", height: "100%", display: "block" }}
        disableTelemetry
        onUnavailable={() => setFallo(true)}
      >
        <Marble
          colorA="#f4ecd6"
          colorB="#2f6b3e"
          colorC="#c9f24b"
          scale={2.2}
          turbulence={7}
          speed={0.05}
          seed={7}
        />
        <FilmGrain strength={0.12} animated />
      </Shader>
    </div>
  );
}
