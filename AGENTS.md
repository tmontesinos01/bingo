# Club del Cartón

Bingo entre amigos (sin apuestas). Todo el texto de UI va en español rioplatense con voseo.

## Comandos

- `npm run db:start` / `npm run db:reset` — Supabase local (Docker). Requerido por tests de integración y e2e.
- `npm run dev`, `npm run build`, `npm run lint`, `npm run typecheck`
- `npm test` — unitarios (`lib/bingo`) + integración RLS/RPC
- `npm run test:e2e` — aceptación con dos sesiones (necesita dev server en :3000)

## Arquitectura

- `lib/bingo/` — única fuente de verdad de reglas: cartones (75/80/90), patrones, validación de reclamos. No tocar la lógica sin actualizar tests.
- `lib/supabase/` — `client.ts` (browser), `server.ts` (cookies), `admin.ts` (service_role, `server-only`).
- `supabase/migrations/` — esquema, RLS (sólo SELECT para miembros), RPCs `SECURITY DEFINER`. Las RPCs `start_round`, `begin_claim` y `resolve_claim` sólo las ejecuta `service_role`.
- `components/GameRoom.tsx` — lobby + mesa + resultado con Realtime + resync de respaldo cada 4s.
- Next 16: `proxy.ts` (ex-middleware) renueva sesión y protege `/partidas` y `/mesa`. Con `cacheComponents`, los `searchParams`/`params`/`cookies()` van dentro de `<Suspense>`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
