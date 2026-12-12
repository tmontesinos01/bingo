/**
 * Criterio de aceptación: dos sesiones, una sala de 90 bolas con doble línea,
 * misma secuencia de bolas, recarga sin perder el cartón, reclamo verificado,
 * mismo resultado en ambas y el sorteo se detiene.
 */
import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function envLocal(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of fs.readFileSync(path.resolve(__dirname, "../../.env.local"), "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

const ENV = envLocal();
const admin = createClient(ENV.NEXT_PUBLIC_SUPABASE_URL, ENV.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const HOST = { alias: "Anfitriona", email: `host-${randomInt(1e9)}@test.local`, password: "contra-segura-123" };
const GUEST = { alias: "Invitada", email: `guest-${randomInt(1e9)}@test.local`, password: "contra-segura-123" };

async function login(page: Page, u: { email: string; password: string }) {
  await page.goto("/entrar");
  await page.getByLabel("Email").fill(u.email);
  await page.getByLabel("Contraseña").fill(u.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/partidas/, { timeout: 15000 });
}

/** Marca todas las fichas cantables de la página. */
async function marcarTodo(page: Page) {
  const fichas = page.locator("button.tile--cantable");
  const n = await fichas.count();
  for (let i = 0; i < n; i++) await fichas.nth(i).click();
}

/** Texto de la última bola. */
const ultimaBola = (page: Page) => page.locator(".bola-grande").innerText();

test("dos sesiones comparten una partida de 90 con doble línea", async ({ browser }) => {
  // Usuarias creadas ya confirmadas por la API admin.
  for (const u of [HOST, GUEST]) {
    const { error } = await admin.auth.admin.createUser({
      email: u.email,
      password: u.password,
      email_confirm: true,
      user_metadata: { alias: u.alias },
    });
    expect(error).toBeNull();
  }

  const ctxA: BrowserContext = await browser.newContext();
  const ctxB: BrowserContext = await browser.newContext();
  const host = await ctxA.newPage();
  const guest = await ctxB.newPage();

  await login(host, HOST);
  await login(guest, GUEST);

  // --- La anfitriona crea la partida: 90, doble línea, 2 cartones, todo manual.
  await host.getByRole("link", { name: "Crear partida" }).first().click();
  await host.getByRole("button", { name: "90", exact: true }).click();
  await host.locator("label", { hasText: "Dos filas" }).click();
  await host.getByLabel("Cartones por jugador").selectOption("2");
  await host.getByRole("button", { name: "Yo las saco" }).click();
  await host.getByRole("button", { name: "Crear partida", exact: true }).click();
  await host.waitForURL(/\/mesa\/[A-Z0-9]{6}/, { timeout: 15000 });
  const code = host.url().split("/mesa/")[1];

  // --- La invitada entra por el código desde Mis partidas.
  await guest.getByLabel("Código de la mesa").fill(code);
  await guest.getByRole("button", { name: "Unirme" }).click();
  await guest.waitForURL(new RegExp(`/mesa/${code}`));
  await expect(guest.locator(".codigo")).toHaveText(code);
  await expect(guest.locator(".jugadores")).toContainText("Anfitriona");

  // --- Empieza: ambas ven 2 cartones.
  await host.getByRole("button", { name: "Empezar partida" }).click();
  await expect(host.locator(".mesa__cartones .carton")).toHaveCount(2, { timeout: 20000 });
  await expect(guest.locator(".mesa__cartones .carton")).toHaveCount(2, { timeout: 20000 });

  // --- El reclamo arranca deshabilitado (sin marcas no hay dos filas).
  await expect(guest.getByRole("button", { name: "Cantar doble línea" }).first()).toBeDisabled();

  // --- Sorteo: la anfitriona saca; ambas ven la misma bola.
  const sacar = host.getByRole("button", { name: "Sacar bola" });
  await sacar.click();
  await expect(guest.locator(".bola-grande")).not.toHaveText("—", { timeout: 10000 });
  expect(await ultimaBola(guest)).toBe(await ultimaBola(host));

  // --- Recarga: la invitada conserva su cartón.
  const cartonesAntes = await guest.locator(".mesa__cartones .carton button").allInnerTexts();
  await guest.reload();
  await expect(guest.locator(".mesa__cartones .carton")).toHaveCount(2, { timeout: 20000 });
  const cartonesDespues = await guest.locator(".mesa__cartones .carton button").allInnerTexts();
  expect(cartonesDespues).toEqual(cartonesAntes);

  // --- Jugamos hasta que alguien pueda cantar (tope: todas las bolas).
  let alguienPudo = false;
  for (let i = 1; i < 90 && !alguienPudo; i++) {
    const seq = (await guest.locator(".historial__bola").count()) + 1;
    // Esperamos a que el invitado vea la bola nueva.
    const anterior = await ultimaBola(guest);
    await sacar.click();
    await expect
      .poll(async () => ultimaBola(guest), { timeout: 8000, message: `bola ${seq}` })
      .not.toBe(anterior);
    await marcarTodo(guest);
    await marcarTodo(host);
    const puedeGuest = await guest.getByRole("button", { name: "Cantar doble línea" }).first().isEnabled();
    const puedeHost = await host.getByRole("button", { name: "Cantar doble línea" }).first().isEnabled();
    alguienPudo = puedeGuest && puedeHost;
  }
  expect(alguienPudo).toBe(true);

  // --- Misma secuencia en ambas sesiones.
  const histHost = await host.locator(".historial__bola").allInnerTexts();
  const histGuest = await guest.locator(".historial__bola").allInnerTexts();
  expect(histGuest).toEqual(histHost);

  // --- Reclamo verificado: la invitada canta, luego la anfitriona en la ventana.
  await guest.getByRole("button", { name: "Cantar doble línea" }).first().click();
  await expect(host.locator(".banner")).toContainText("podés reclamar", { timeout: 10000 });
  await host.getByRole("button", { name: "Cantar doble línea" }).first().click();

  // --- Resultado: ambas ven el mismo final y el sorteo se detuvo.
  await expect(guest.locator(".sello")).toContainText("Doble línea", { timeout: 15000 });
  await expect(host.locator(".sello")).toContainText("Doble línea", { timeout: 15000 });
  await expect(guest.getByRole("heading", { level: 1 })).toContainText(/Empate|ganó/);
  await expect(host.getByRole("heading", { level: 1 })).toContainText(/Empate|ganó/);

  // Estado final en la base: terminada y el sorteo no avanza.
  const { data: g } = await admin.from("games").select("status,last_seq").eq("code", code).single();
  expect(g!.status).toBe("finished");
  const { count } = await admin.from("draws").select("seq", { count: "exact", head: true }).eq("game_id", g ? (await admin.from("games").select("id").eq("code", code).single()).data!.id : "").eq("round", 1);
  expect(count).toBe(g!.last_seq);

  await ctxA.close();
  await ctxB.close();
});
