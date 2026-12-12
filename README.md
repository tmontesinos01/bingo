# Club del Cartón

Un afiche que se puede jugar: bingo entre amigos en salas privadas, con cantador
digital y cartones interactivos. Sin apuestas, pagos ni premios en dinero.

## Stack

- Next.js 16 (App Router) + React 19 + TypeScript + CSS Modules/variables.
- Supabase (Auth + Postgres + Realtime) — local con Docker vía `supabase` CLI.
- `shaders` (WebGPU) para el fondo de tinta, con degradado CSS de respaldo.

## Puesta en marcha

1. **Requisitos:** Node 20+, Docker Desktop corriendo.

2. **Dependencias**

   ```bash
   npm install
   ```

3. **Supabase local** (levanta Postgres, GoTrue, Realtime y Mailpit)

   ```bash
   npm run db:start
   ```

   Al terminar imprime las claves. Para verlas de nuevo: `npx supabase status -o env`.

4. **Variables de entorno**

   ```bash
   cp .env.example .env.local
   ```

   Completá `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y
   `SUPABASE_SERVICE_ROLE_KEY` con los valores del paso anterior. La service key
   es sólo del servidor: nunca entra al navegador.

5. **La app**

   ```bash
   npm run dev
   ```

   http://localhost:3000

Los emails de confirmación no se envían de verdad en local: se leen en
**Mailpit** → http://127.0.0.1:54324. El "Studio" no se levanta por defecto
(`supabase start` sin `-x` lo incluye en el puerto 54323).

### Migraciones

El esquema vive en `supabase/migrations/`. `supabase start` las aplica solo;
para reaplicar desde cero: `npm run db:reset`.

## Pruebas

| Comando | Qué cubre |
| --- | --- |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript estricto |
| `npm run build` | Build de producción |
| `npm test` | Vitest: dominio (`lib/bingo`) + integración RLS/RPC contra Supabase local |
| `npm run test:e2e` | Playwright: dos sesiones reales jugando una partida de 90 bolas |

Los tests de integración y el e2e necesitan el stack local levantado
(`npm run db:start`) y `.env.local` completo.

## Cómo está resguardada la partida

- **Sólo lectura para el cliente:** RLS permite `SELECT` únicamente a miembros
  de la sala; cada cartón lo ve únicamente su dueño (el ganador se muestra por
  snapshot en `claims`). No hay escrituras directas: todo pasa por funciones
  `SECURITY DEFINER` con bloqueo de fila o por Server Actions autenticadas.
- **Un solo sorteo:** las bolas viven en `draws` con restricciones únicas por
  partida y ronda. El cantador automático avanza con `tick_game` — los
  navegadores avisan, la base decide cuándo corresponde la bola.
- **Reclamos verificados:** el primer reclamo pausa el sorteo; el servidor
  valida el cartón contra el historial oficial hasta esa bola. Si no vale,
  explica el motivo y se reanuda. Si vale, hay 5 segundos de ventana para que
  otros reclamen sobre la misma extracción: los válidos comparten la victoria.
- **Anti doble toque:** `draw_ball` exige la secuencia esperada, `begin_claim`
  es idempotente por `request_id`.
- **Autorización:** sólo el anfitrión empieza, saca bolas manuales y arma la
  revancha; nadie entra a una partida empezada; nadie toca cartones ajenos.

## Notas

- La carpeta está dentro de OneDrive: `node_modules` puede sincronizar lento.
  Se recomienda excluirla de la sincronización.
- El fondo con shader requiere WebGPU (Chrome/Edge). En otros navegadores o con
  `prefers-reduced-motion` se ve un degradado estático.
