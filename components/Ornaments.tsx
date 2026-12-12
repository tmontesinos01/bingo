/** Ornamentos propios del afiche: rayitos, asteriscos, ondas y el sello LIBRE. */

export function LibreStamp() {
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label="Libre">
      <circle cx="50" cy="50" r="44" fill="none" stroke="var(--naranja)" strokeWidth="4" strokeDasharray="6 5" />
      <circle cx="50" cy="50" r="36" fill="none" stroke="var(--tinta)" strokeWidth="2" />
      <text
        x="50"
        y="56"
        textAnchor="middle"
        fontSize="24"
        fontWeight="900"
        fill="var(--naranja)"
        style={{ fontFamily: "var(--font-titulo)", letterSpacing: "0.08em" }}
        transform="rotate(-6 50 50)"
      >
        LIBRE
      </text>
    </svg>
  );
}

export function Rayitos({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <line
          key={a}
          x1="20"
          y1="6"
          x2="20"
          y2="14"
          stroke="var(--naranja)"
          strokeWidth="3.5"
          strokeLinecap="round"
          transform={`rotate(${a} 20 20)`}
        />
      ))}
    </svg>
  );
}

export function Asterisco({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 2v20M4 6l16 12M20 6L4 18"
        stroke="var(--lima-fuerte)"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <path d="M12 4v16M6 7l12 10M18 7L6 17" stroke="var(--tinta)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function Onditas({ width = 120 }: { width?: number }) {
  return (
    <svg width={width} height={16} viewBox="0 0 120 16" aria-hidden="true">
      <path
        d="M0 8 Q7.5 0 15 8 T30 8 T45 8 T60 8 T75 8 T90 8 T105 8 T120 8"
        fill="none"
        stroke="var(--tinta-suave)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
