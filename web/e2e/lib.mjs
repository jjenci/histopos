// Utilidades del smoke test visual. Ver docs/e2e.md.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

export const BASE = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const ORIGEN = new URL(BASE).origin;
const FECHA = new Date().toISOString().slice(0, 10);
export const OUT = path.resolve(process.env.E2E_OUT ?? "e2e-out", FECHA);

// Tema(s) con que corre cada flujo (`E2E_TEMA`). Sin variable, `oscuro`: es como arranca la app
// sin nada en localStorage (dark-first), así que el uso de siempre no cambia. Con `ambos`, cada
// flujo corre dos veces, primero en claro y luego en oscuro.
const TEMAS_POR_VALOR = { oscuro: ["oscuro"], claro: ["claro"], ambos: ["claro", "oscuro"] };
const E2E_TEMA = process.env.E2E_TEMA || "oscuro";
if (!Object.hasOwn(TEMAS_POR_VALOR, E2E_TEMA)) {
  throw new Error(`E2E_TEMA=${E2E_TEMA} no vale: usa oscuro, claro o ambos (ver docs/e2e.md).`);
}
export const TEMAS = TEMAS_POR_VALOR[E2E_TEMA];

// La ventana de siempre (escritorio) y las del responsive (diseño §8): un móvil y una tablet
// en vertical. Las de responsive solo las recorren algunos flujos (1 y 3), cada una en su propio
// contexto, como los temas; sus capturas llevan el ancho detrás del tema (`1-carga-claro-390.png`).
export const VENTANA = { width: 1440, height: 900 };
export const VENTANAS_RESPONSIVE = [
  { sufijo: "390", width: 390, height: 844 },
  { sufijo: "900", width: 900, height: 1200 },
];
// Lo que guarda la app en `localStorage['datamaps-theme']` (`lib/store/uiSlice.ts`) y lee el script
// antiparpadeo de `app/raiz.tsx` antes del primer pintado.
const CLAVE_TEMA = "datamaps-theme";
const VALOR_TEMA = { claro: "light", oscuro: "dark" };

// Ruido externo que no es un fallo de la app: teselas, favicon, fuentes.
// Los mensajes genéricos de red de la consola («Failed to load resource», «net::ERR_») no dicen el
// origen; se toleran porque los fallos del PROPIO origen se registran aparte (`response` >= 400 y
// `requestfailed`), así que este filtro no puede taparlos.
const RUIDO_CONSOLA = [
  /tiles\.openfreemap/i,
  /elevation-tiles-prod/i, // relieve del mapa base (AWS Terrain Tiles)
  /favicon/i,
  /https?:\/\/[^\s/]*openhistoricalmap\.org/i, // solo URLs externas de OHM
  /Failed to load resource/i,
  /net::ERR_/i,
];
const HOST_OHM = /(^|\.)openhistoricalmap\.org$/i;
const esOhm = (u) => {
  try {
    return HOST_OHM.test(new URL(u).hostname);
  } catch {
    return false;
  }
};

export async function lanzar() {
  const executablePath = process.env.E2E_CHROMIUM;
  if (!executablePath) {
    throw new Error("Falta E2E_CHROMIUM: ruta al ejecutable de Chromium (ver docs/e2e.md).");
  }
  return chromium.launch({
    executablePath,
    args: [
      "--no-sandbox",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--ignore-gpu-blocklist",
      "--disable-dev-shm-usage",
    ],
  });
}

/**
 * Contexto nuevo con vigilancia de errores del propio origen. Su localStorage solo lleva el tema
 * (`datamaps-theme`), escrito por un init script antes de que corra ningún script de la página.
 * `ventana` cambia el tamaño de la ventana (por defecto, `VENTANA`). Solo el tamaño: lo que se
 * comprueba es la maqueta (§8), y un contexto táctil o «móvil» cambiaría más cosas a la vez.
 */
export async function pagina(browser, tema, { ventana = VENTANA } = {}) {
  const valor = VALOR_TEMA[tema];
  if (!valor) throw new Error(`tema desconocido: ${tema}`);
  const context = await browser.newContext({
    viewport: { width: ventana.width, height: ventana.height },
    locale: "es-ES",
  });
  // Corre en cada documento antes que los scripts de la página. Solo escribe si no hay valor, para
  // que un flujo que cambie de tema y recargue conserve el suyo. Los marcos sin origen (about:blank)
  // no tienen localStorage: el try lo traga.
  await context.addInitScript(
    ([clave, v]) => {
      try {
        if (window.localStorage.getItem(clave) === null) window.localStorage.setItem(clave, v);
      } catch {
        /* sin almacenamiento en este marco */
      }
    },
    [CLAVE_TEMA, valor],
  );
  const errores = [];
  // Violaciones de la Content-Security-Policy (`proxy.ts`): el navegador las anuncia como un
  // evento del documento y como `console.error`, pero ese mensaje lleva la URL bloqueada y
  // `RUIDO_CONSOLA` taparía las de los hosts de teselas. El evento se apunta ANTES del filtro.
  await context.exposeBinding("__cspViolacion", (_fuente, detalle) => {
    errores.push(`csp: ${detalle}`);
  });
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      window.__cspViolacion?.(`${e.violatedDirective} bloquea ${e.blockedURI || "inline"} en ${e.documentURI}`);
    });
  });
  const page = await context.newPage();
  /** Fallos de hosts externos de OpenHistoricalMap (5xx o red): solo el flujo 4 los usa para saltarse. */
  const ohmCaido = [];
  page.on("response", (r) => {
    if (r.status() >= 400 && r.url().startsWith(ORIGEN)) errores.push(`HTTP ${r.status()} ${r.url()}`);
    else if (r.status() >= 500 && esOhm(r.url())) ohmCaido.push(`HTTP ${r.status()} ${r.url()}`);
  });
  page.on("requestfailed", (req) => {
    const motivo = req.failure()?.errorText ?? "desconocido";
    if (esOhm(req.url())) return void ohmCaido.push(`${motivo} ${req.url()}`);
    if (!req.url().startsWith(ORIGEN)) return;
    // `net::ERR_ABORTED` en el propio origen lo produce la navegación o React al cancelar peticiones
    // en vuelo (cambio de vista, RSC prefetch, `AbortController` de React Query): no es un fallo de red.
    if (motivo === "net::ERR_ABORTED") return;
    errores.push(`requestfailed ${motivo} ${req.url()}`);
  });
  page.on("pageerror", (e) => errores.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    // Una violación de CSP se registra aunque nombre un host del ruido: es un fallo nuestro.
    if (/Content Security Policy/i.test(t)) return void errores.push(`console.error: ${t}`);
    if (!RUIDO_CONSOLA.some((re) => re.test(t))) errores.push(`console.error: ${t}`);
  });
  return { context, page, errores, ohmCaido };
}

export function url(params = {}, ruta = "/") {
  const p = new URLSearchParams(params);
  const q = p.toString();
  return `${BASE}${ruta}${q ? `?${q}` : ""}`;
}

/**
 * La leyenda que se ve a este ancho (§8): en escritorio el overlay del mapa (`leyenda`); por
 * debajo de 640 ese overlay no se pinta y la leyenda es la fila plegada de la BottomBar
 * (`leyenda-movil`), que lleva el nombre del dato. Son dos nodos distintos para que ningún
 * localizador caiga en el modo estricto de Playwright.
 */
export const localizadorLeyenda = (page) =>
  page.getByTestId(page.viewportSize().width < 640 ? "leyenda-movil" : "leyenda");

/**
 * «Mapa listo»: leyenda visible, lienzo presente y red en calma. Sin esperas fijas.
 * Se llama DESPUÉS de goto; la navegación espera a `load`, y aquí se espera lo demás.
 */
export async function esperarMapa(page, { leyenda = true } = {}) {
  await page.locator("canvas").first().waitFor({ state: "attached", timeout: 60_000 });
  if (leyenda) await localizadorLeyenda(page).waitFor({ state: "visible", timeout: 60_000 });
  await page.waitForLoadState("networkidle", { timeout: 60_000 });
}

/**
 * Calienta servidor y navegador con una carga de `/` que no cuenta como flujo. La primera
 * página de cada ejecución paga el arranque del GPU por software (SwiftShader), la compilación
 * de shaders y las rutas en frío del servidor; con ~1 núcleo, la red puede quedar en calma
 * mientras el lienzo aún no ha pintado nada, y la captura del flujo 1 salía con el mapa vacío.
 * Si falla, solo se avisa: los flujos dirán lo que haya que decir.
 */
export async function calentar(browser) {
  const { context, page } = await pagina(browser, TEMAS[0]);
  try {
    await page.goto(url());
    await esperarMapa(page);
  } catch (e) {
    console.log(`# calentamiento incompleto: ${String(e?.message ?? e).split("\n")[0]}`);
  } finally {
    await context.close();
  }
}

/**
 * Comprueba que el tema pedido es el que pinta la app: `<html class="dark">` en oscuro y sin la
 * clase en claro. Si el init script no llegase a tiempo, las capturas de los dos temas saldrían
 * iguales; esto lo convierte en un fallo en vez de en una captura engañosa.
 */
export async function comprobarTema(assert, page, tema) {
  const oscuro = await page.evaluate(() => document.documentElement.classList.contains("dark"));
  assert.equal(oscuro ? "oscuro" : "claro", tema, "la app no pinta el tema pedido");
}

// La pantalla está «quieta» cuando las capturas seguidas no cambian durante QUIETA_MS.
const QUIETA_MS = 2_000;
const TOPE_QUIETA_MS = 60_000;

/**
 * Espera a que la pantalla deje de cambiar y devuelve la última captura (PNG). La «red en calma»
 * no basta: en una máquina pequeña (~1 núcleo, WebGL por software) MapLibre y React pueden seguir pintando, o
 * no haber empezado, cuando la red ya lleva medio segundo quieta; la captura salía con el mapa
 * vacío y el texto de la leyenda con los códigos crudos en vez de los nombres. Un spinner o una
 * animación cuentan como cambio. Si en TOPE_QUIETA_MS no se aquieta, devuelve la última y avisa.
 */
export async function esperarQuieta(page, nombre = "vista") {
  const tope = Date.now() + TOPE_QUIETA_MS;
  let previa = await page.screenshot();
  let quietaDesde = Date.now();
  for (;;) {
    await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
    const actual = await page.screenshot();
    if (!actual.equals(previa)) {
      previa = actual;
      quietaDesde = Date.now();
    } else if (Date.now() - quietaDesde >= QUIETA_MS) {
      return previa;
    }
    if (Date.now() > tope) {
      console.log(`# ${nombre}: la pantalla no se aquieta en ${TOPE_QUIETA_MS / 1000} s; va la última captura`);
      return previa;
    }
  }
}

/**
 * Captura con el tema en el nombre (`<flujo>-claro.png` / `<flujo>-oscuro.png`), cuando la
 * pantalla ha dejado de cambiar (`esperarQuieta`). Con `sufijo` (el ancho de una ventana de
 * responsive), detrás del tema: `<flujo>-claro-390.png`.
 */
export async function capturar(page, flujo, tema, sufijo) {
  fs.mkdirSync(OUT, { recursive: true });
  const f = path.join(OUT, `${flujo}-${tema}${sufijo ? `-${sufijo}` : ""}.png`);
  fs.writeFileSync(f, await esperarQuieta(page, `${flujo}-${tema}`));
  return f;
}

export function sinErrores(assert, errores) {
  assert.deepEqual(errores, [], `Errores del propio origen durante el flujo:\n${errores.join("\n")}`);
}

/**
 * Las reglas del responsive (diseño §8) que se pueden medir en cualquier pantalla: (1) la página
 * no se desplaza en horizontal y (2) el mapa no baja de 240 × 200. Con `vistaDividida`, además,
 * por debajo de 1024 el panel va DEBAJO del mapa, a todo el ancho del lienzo. En móvil, la cabecera
 * son dos filas (no tres) y la cinta mide 48 px como mucho.
 */
export async function comprobarResponsive(assert, page, { vistaDividida = false, soloPagina = false } = {}) {
  const { width } = page.viewportSize();
  const m = await page.evaluate(() => {
    const caja = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    return {
      anchoPagina: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
      ventana: window.innerWidth,
      mapa: caja('[data-mapa="principal"]') ?? caja("#lienzo"),
      lienzo: caja("#lienzo"),
      panel: caja('aside[aria-label="Panel de datos"]'),
      cabecera: caja("header"),
      filas: document.querySelector("header")?.getAttribute("data-filas") ?? null,
      cinta: caja("#cinta"),
    };
  });
  assert.ok(m.anchoPagina <= m.ventana, `scroll horizontal de página: ${m.anchoPagina} > ${m.ventana}`);
  // Una pantalla sin Workbench (el explorador): no hay mapa, ni cinta, ni su cabecera de dos filas.
  if (soloPagina) return;
  assert.ok(m.mapa && m.mapa.w >= 240 && m.mapa.h >= 200, `el mapa baja de 240 × 200: ${JSON.stringify(m.mapa)}`);
  if (vistaDividida && width < 1024) {
    assert.ok(m.panel && m.lienzo, "sin panel o sin lienzo en la vista dividida");
    assert.ok(m.panel.y >= m.lienzo.y + m.lienzo.h - 1, `el panel no va debajo del mapa: ${JSON.stringify(m)}`);
    assert.ok(Math.abs(m.panel.w - m.lienzo.w) <= 1, `el panel no ocupa el ancho del lienzo: ${JSON.stringify(m)}`);
  }
  if (width < 640) {
    assert.equal(m.filas, "2", "la cabecera del móvil no está en dos filas");
    assert.ok(m.cabecera && m.cabecera.h <= 82, `la cabecera del móvil pasa de dos filas: ${m.cabecera?.h} px`);
    if (m.cinta) assert.ok(m.cinta.h <= 48.5, `la cinta compacta pasa de 48 px: ${m.cinta.h}`);
    await comprobarMovil(assert, page, m.cinta);
  }
}

/** ¿Se cruzan dos cajas `{x, y, w, h}`? */
const seSolapan = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Lo que §8 retira del lienzo por debajo de 640: el overlay de la leyenda y los chips de
 * escritorio no se pintan (sin cajas), la leyenda es la fila plegada de la BottomBar, el ⚙
 * «Opciones del mapa» está, y nada de lo que queda se cruza con la cinta.
 */
async function comprobarMovil(assert, page, cinta) {
  const m = await page.evaluate(() => {
    const cajas = (sel) =>
      [...document.querySelectorAll(sel)]
        .flatMap((el) => [...el.getClientRects()])
        .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }));
    return {
      overlayLeyenda: cajas('[data-testid="leyenda"]'),
      navegacionZoom: cajas('[data-testid="navegacion-zoom"]'),
      // Los chips del lienzo (los que quedan): fuera de la cinta, que tiene los suyos.
      chips: cajas("#lienzo button[aria-pressed]:not(#cinta *)"),
      // Las fichas de la cabecera (cada botón con su valor). Un elemento sin caja (plegado u oculto)
      // no entra; el valor se mide por su caja real.
      fichas: [...document.querySelectorAll("header button:has([data-ficha-valor])")].flatMap((b) => {
        const r = b.getBoundingClientRect();
        const v = b.querySelector("[data-ficha-valor]").getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return [];
        return [{ x: r.x, y: r.y, w: r.width, h: r.height, vw: v.width, vh: v.height, t: b.getAttribute("title") }];
      }),
    };
  });
  assert.equal(m.overlayLeyenda.length, 0, "en móvil el overlay de la leyenda no debe pintarse");
  assert.equal(m.navegacionZoom.length, 0, "en móvil el chip «Navegación por zoom» no debe pintarse");
  await page.getByTestId("leyenda-movil").waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Opciones del mapa" }).waitFor({ state: "visible" });
  // Las fichas de la cabecera: ni se pisan entre sí ni dejan su valor aplastado o recortado a nada.
  assert.ok(m.fichas.length > 0, "en móvil la cabecera no enseña ninguna ficha de vista");
  for (const [i, f] of m.fichas.entries()) {
    assert.ok(f.vw >= 8 && f.vh >= 8, `el valor de la ficha «${f.t}» mide ${f.vw} × ${f.vh} px (mínimo 8 × 8)`);
    for (const g of m.fichas.slice(i + 1)) {
      assert.ok(!seSolapan(f, g), `las fichas «${f.t}» y «${g.t}» se pisan: ${JSON.stringify([f, g])}`);
    }
  }
  if (cinta) {
    for (const c of m.chips) assert.ok(!seSolapan(c, cinta), `un chip del mapa se pisa con la cinta: ${JSON.stringify(c)}`);
  }
}
