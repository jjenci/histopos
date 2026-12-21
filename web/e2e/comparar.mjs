// ─────────────────────────────────────────────────────────────────────────────
// Comparador de dos builds (generalización, fase 3, § A.4): abre cada vista de
// `e2e/vistas-comparar.json` en el lado A y en el lado B (dos servidores de la app construidos con
// `NEXT_PUBLIC_E2E_HOOKS=1`) y compara lo que ve el usuario, leído con `window.__dmVista()`
// (`lib/query/territorio/exponerVista.ts`). Las peticiones `/api/*`, los errores de la página y
// los píxeles solo se informan.
//
// Una vista puede llevar `almacen` (y `almacenA` para el lado A): el escenario sembrado en el almacén
// del navegador antes de abrirla (`localStorage` `datamaps-layout`, con la URL marcada como propia de
// la pestaña para que el enlace no lo aparte), para las vistas con reasignaciones, que no viajan en el
// enlace (fase 3, C4; S10 y C2b lo hicieron con un parche temporal).
//
// Una vista puede llevar `urlA`, el enlace del lado A cuando la forma del enlace cambia en el paso
// (fase 3, C2b: `n=adm1&a=pais:FRA/adm1:ADM:500` en A es `n=1&a=pais:FRA/1:id:564216` en B), e
// `identidad: "nombre"`: las unidades se comparan por su NOMBRE y no por su código, porque el código
// es justo lo que cambia (el id de la fila de una cartografía frente a la entidad). Los pasos del
// camino, la selección y lo desplegado de los dos enlaces se emparejan por posición.
//
// Una vista puede llevar `inspector: true` (fase 3, C12b): a su instantánea se le añade lo que se lee del
// Inspector en pantalla (`inspectorDom`, de `e2e/inspectorDom.mjs`: el texto sin ficha, el «volver» y el
// «ver …», el código, los campos, el desglose por ubicaciones inferiores y el gobierno), leído del DOM
// con el MISMO lector en los dos lados, porque el gancho de cada build solo trae el nombre y la franja.
//
// Una vista puede llevar `paneles: true` y `mapa: true` (fase 5, P0b): a su instantánea se le añade lo que
// se lee de los paneles abiertos (`panelesDom`, de `e2e/panelesDom.mjs`: la pestaña del Panel de datos y la
// sección del raíl, con su texto, sus controles y sus gráficos: los escaños de Reparto y su hemiciclo,
// Pactos, las líneas de Series) y el color de cada unidad del mapa tal como se pinta (`mapaDom`, de
// `e2e/mapaDom.mjs`: lo que distingue una lente de otra). Las vistas sin esas claves no cambian.
//
// Si una ficha tiene su editor abierto, el menú contextual de una ubicación está a la vista o hay una
// comparación, la instantánea lo lleva (`editor`, `menuUbicacion`, `comparar`; fase 3, C12a), leído del
// DOM con `e2e/fichasDom.mjs` en los dos lados.
//
// Una vista puede llevar `acciones`, lo que se hace en ella antes de leerla, sobre la vista quieta:
// teclas sobre el lienzo (`teclas`), abrir el menú de una ficha (`abrir`), pulsar un control por su
// papel y su nombre accesible, dentro de una región si se dice (`pulsar`), o elegir una opción de un
// desplegable por su nombre (`elegir`). Las dos últimas (fase 3, C5b) abren una simulación, que no
// viaja ni en el enlace ni en el almacén: «+ Nueva simulación» en Escenarios y otro método de reparto.
// Y buscar (`buscar`, fase 3, C12c): ⌘K, escribir, leer lo hallado (a la instantánea, `buscador`) y,
// si se dice, elegir un resultado por su nombre. Y un control sin nombre accesible (`control`, fase 5,
// P0b) por su selector CSS y un texto de su fila: el swing de un partido, el trasvase, los votos de Editar.
//
// Cada vista se lee una vez. Solo las que llevan teclas (zoom, navegación) se releen si difieren,
// hasta LECTURAS veces, porque la frontera de detalle depende de cuándo llega cada `moveend`; lo que
// vieron sus lecturas previas va siempre al informe, y lo que difería fuera del borde (ni features,
// ni filas, ni leyenda) cuenta como diferencia aunque la última lectura salga igual.
//
// Lo lanza `scripts/nucleo/comparar-builds.sh` (construye los dos lados, los arranca y corre esto
// en la imagen de Playwright con el `node` de node:22-bookworm-slim). A mano, con dos servidores ya
// en marcha:
//   CMP_A=http://… CMP_B=http://… E2E_CHROMIUM=<chrome> node e2e/comparar.mjs
//
// Variables: CMP_A, CMP_B (orígenes), CMP_ETIQUETA_A/B (qué es cada lado, para el informe),
// CMP_OUT (carpeta de salida; por defecto e2e-out/comparar/<fecha>), CMP_VISTAS (ids separados por
// `|`; por defecto, todas), E2E_CHROMIUM (ejecutable de Chromium).
//
// Salida: <CMP_OUT>/informe.md, resumen.json y, por vista, a/NN.json, b/NN.json (la instantánea)
// y a/NN.png, b/NN.png. Sale con 1 si hay diferencias fuera de `e2e/comparar-aprobadas.json`, y
// con 2 si alguna vista no se pudo leer en algún lado.
//
// Cómo se comparan dos instantáneas, la huella de cada diferencia y las reglas que la aprueban
// (con su huella, si la fijan) están en `e2e/compararDif.mjs`, sin navegador.
// ─────────────────────────────────────────────────────────────────────────────

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lanzar } from "./lib.mjs";
import { aprobar, diferencias, paraComparar, reglasDe } from "./compararDif.mjs";
import { leerInspectorDom } from "./inspectorDom.mjs";
import { leerFichasDom } from "./fichasDom.mjs";
import { leerPanelesDom } from "./panelesDom.mjs";
import { leerMapaDom } from "./mapaDom.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const ahora = () => new Date().toISOString().slice(11, 19);
const log = (m) => console.log(`[${ahora()}] ${m}`);

const LADOS = ["a", "b"].map((id) => {
  const base = (process.env[`CMP_${id.toUpperCase()}`] ?? "").replace(/\/$/, "");
  if (!/^https?:\/\//.test(base)) throw new Error(`falta CMP_${id.toUpperCase()} (origen http del lado ${id.toUpperCase()})`);
  return { id, base, etiqueta: process.env[`CMP_ETIQUETA_${id.toUpperCase()}`] ?? base };
});
const FECHA = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const OUT = path.resolve(process.env.CMP_OUT ?? path.join(AQUI, "..", "e2e-out", "comparar", FECHA));
const DOC_VISTAS = JSON.parse(fs.readFileSync(path.join(AQUI, "vistas-comparar.json"), "utf8"));
const APROBADAS = JSON.parse(fs.readFileSync(path.join(AQUI, "comparar-aprobadas.json"), "utf8")).aprobadas ?? [];
/**
 * Los códigos de A que en B se escriben de otra forma (fase 3, C6a: las provincias por su clave; C7:
 * los municipios, su código INE frente al número de su clave, de `equivalencias-municipios.json`,
 * grabada de `/api/ubicaciones?ambito=<España>&nivel=3`; C8: las secciones de las provincias de las
 * vistas y del zoom (Burgos, Madrid y las que rodean Madrid), su código INE frente al de su clave, de `equivalencias-secciones.json`;
 * `vistasComparar.test.ts` las comprueba). Las del documento mandan.
 */
const leerEquivalencias = (fichero) => {
  const ruta = path.join(AQUI, fichero);
  return Object.entries(fs.existsSync(ruta) ? JSON.parse(fs.readFileSync(ruta, "utf8")) : {});
};
const EQUIVALENCIAS_A = new Map([
  ...leerEquivalencias("equivalencias-municipios.json"),
  ...leerEquivalencias("equivalencias-secciones.json"),
  ...Object.entries(DOC_VISTAS.equivalenciasA ?? {}),
]);
const SOLO = process.env.CMP_VISTAS ? new Set(process.env.CMP_VISTAS.split("|")) : null;

/** Topes: la vista que no se aquieta en TOPE_QUIETA_MS se lee igual y se avisa. */
const TOPE_CARGA_MS = 120_000;
const TOPE_QUIETA_MS = 120_000;
/** Lecturas iguales seguidas que dan la vista por quieta; con algo «cargando», muchas más. */
const IGUALES_QUIETA = 2;
const IGUALES_CARGANDO = 8;
/**
 * Lecturas de una vista CON TECLAS (zoom, navegación) que difiere antes de darla por distinta: la
 * navegación por zoom despliega a veces una provincia de borde de más (depende de qué estaba
 * pintado en cada `moveend`). Las demás vistas se leen una sola vez: releerlas escondería una
 * diferencia real que solo sale a veces.
 */
const LECTURAS = 3;
/**
 * Lo que una provincia de borde que entra o no puede cambiar: las features, las filas y la leyenda.
 * Una lectura previa que difiere en otra cosa CUENTA como diferencia aunque la siguiente salga igual.
 */
const RUTA_DE_BORDE = /^(features|filas|leyenda)(\.|\[|$)/;
const deBorde = (d) => RUTA_DE_BORDE.test(d.ruta);
const conTeclas = (vista) => (vista.acciones ?? []).some((a) => a.teclas);
const ordinal = (i) => `${i}.ª lectura`;
/** Pausa tras cada tecla: la animación de MapLibre (300 ms) y el `moveend`. */
const PAUSA_TECLA_MS = 1_200;
/** Pausa tras aquietarse cada tecla, para que MapLibre acabe de pintar lo que ha llegado. */
const PAUSA_PINTADO_MS = 1_500;

// ── Normalización y comparación ─────────────────────────────────────────────

/** `/api/…` con la consulta ordenada y sin `gv=` (la versión de la geometría no es la pregunta). */
function normalizarApi(u) {
  const url = new URL(u);
  const pares = [...url.searchParams].filter(([k]) => k !== "gv").sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `${url.pathname}${pares.length ? `?${pares.map(([k, v]) => `${k}=${v}`).join("&")}` : ""}`;
}

const REGLAS = reglasDe(APROBADAS);

// ── El navegador ────────────────────────────────────────────────────────────

/**
 * Lee la vista hasta que deja de cambiar: tres lecturas iguales seguidas (una por segundo) sin
 * nada cargando. Una vista que se queda «cargando» para siempre (una elección que no existe) es
 * también un estado: con nueve lecturas iguales se da por quieta así (`quieta: "cargando"`).
 */
async function aquietar(page, vista) {
  const tope = Date.now() + TOPE_QUIETA_MS;
  let previa = null;
  let iguales = 0;
  for (;;) {
    await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
    const leida = await page.evaluate(() => window.__dmVista());
    // El editor abierto de una ficha, el menú de una ubicación y la comparación, leídos del DOM con el
    // MISMO lector en los dos lados (fase 3, C12a, `fichasDom.mjs`); nada si no están a la vista.
    Object.assign(leida, await page.evaluate(leerFichasDom).catch(() => ({})));
    // Lo del Inspector entra en la instantánea (y en «quieta»): su desglose llega después del mapa.
    // Sin argumento: el lector toma el documento de la página y su tope de filas (`FILAS_INFERIORES`).
    if (vista?.inspector) leida.inspectorDom = await page.evaluate(leerInspectorDom).catch(() => null);
    // Los paneles abiertos (Reparto, Pactos, Series, Escenarios…) y los colores del mapa, en las vistas
    // que los piden (fase 5, P0b: `panelesDom.mjs`, `mapaDom.mjs`); como el Inspector, entran en «quieta».
    if (vista?.paneles) leida.panelesDom = await page.evaluate(leerPanelesDom).catch((e) => ({ error: String(e?.message ?? e).split("\n")[0] }));
    if (vista?.mapa) leida.mapaDom = await page.evaluate(leerMapaDom).catch((e) => ({ error: String(e?.message ?? e).split("\n")[0] }));
    const texto = JSON.stringify(leida);
    const inst = JSON.parse(texto);
    iguales = texto === previa ? iguales + 1 : 0;
    previa = texto;
    // Un mapa que aún trocea o pinta lo que llegó (`mapaDom`, P0b) tampoco está quieto.
    const pintando = Object.values(inst.mapaDom ?? {}).some((m) => m?.pintando);
    if (iguales >= IGUALES_QUIETA && !inst.estado.cargando && !pintando) return { inst, quieta: "sí" };
    if (iguales >= IGUALES_CARGANDO) return { inst, quieta: "cargando" };
    if (Date.now() > tope) return { inst, quieta: "NO" };
    await page.waitForTimeout(1_000);
  }
}

/**
 * Lo que enseña el buscador universal (⌘K) tras escribir: una fila por resultado con el texto de cada
 * trozo (nombre, detalle, código), cuando deja de cambiar y sin la rueda de «buscando».
 */
async function leerBuscador(dialogo, page) {
  let previa = null;
  let filas = [];
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(500);
    const cargando = (await dialogo.locator(".animate-spin").count()) > 0;
    filas = await dialogo
      .locator('[role="option"]')
      .evaluateAll((els) => els.map((e) => [...e.querySelectorAll("span")].map((s) => s.textContent.trim()).join(" | ")));
    const texto = JSON.stringify(filas);
    if (!cargando && texto === previa) break;
    previa = texto;
  }
  return filas;
}

async function accion(page, a, extra) {
  if (a.teclas) {
    // El encuadre inicial (fitBounds) anima: se deja acabar antes de mover la cámara.
    await page.waitForTimeout(1_500);
    const lienzo = page.locator('[data-mapa="principal"] canvas.maplibregl-canvas');
    await lienzo.focus();
    // Tras cada tecla, la vista quieta antes de la siguiente: si el hilo principal sigue ocupado
    // desplegando la frontera de detalle, la tecla siguiente parte de un encuadre a medio animar y
    // la cámara final cambia de una lectura a otra (una provincia de borde entra o no).
    for (const tecla of a.teclas) {
      await lienzo.focus();
      await page.keyboard.press(tecla);
      await page.waitForTimeout(PAUSA_TECLA_MS);
      await aquietar(page, null);
      // Lo cargado aún se tesela y se pinta (WebGL por software): la siguiente tecla, después.
      await page.waitForTimeout(PAUSA_PINTADO_MS);
    }
    await lienzo.evaluate((el) => el.blur());
  } else if (a.abrir) {
    const ficha = page.locator(`[data-ficha="${a.abrir}"]`).first();
    await ficha.click();
    await page.locator(`[data-ficha="${a.abrir}"][aria-expanded="true"]`).first().waitFor({ timeout: 10_000 });
  } else if (a.pulsar) {
    const { nombre, rol = "button", en } = a.pulsar;
    const raiz = en ? page.getByRole(en.rol, { name: en.nombre, exact: true }).first() : page;
    await raiz.getByRole(rol, { name: nombre, exact: true }).first().click({ timeout: 15_000 });
  } else if (a.elegir) {
    await page.getByRole("combobox", { name: a.elegir.nombre, exact: true }).first().selectOption(a.elegir.valor, { timeout: 15_000 });
  } else if (a.control) {
    // Un control SIN nombre accesible (fase 5, P0b: los deslizadores del swing, los desplegables del
    // trasvase, los votos de un partido en Editar): el `n`-ésimo elemento de `selector` (CSS), dentro
    // de una región si se dice, que contenga el texto exacto `conTexto` si se dice, y dentro de él
    // `dentro` si se dice. Con `valor`, se elige (desplegable) o se escribe (deslizador, número); sin
    // él, se pulsa.
    const { selector, conTexto, n = 0, dentro, valor, en } = a.control;
    const raiz = en ? page.getByRole(en.rol, { name: en.nombre, exact: true }).first() : page;
    let objetivo = raiz.locator(selector);
    if (conTexto) objetivo = objetivo.filter({ has: page.getByText(conTexto, { exact: true }) });
    objetivo = objetivo.nth(n);
    if (dentro) objetivo = objetivo.locator(dentro).first();
    if (valor === undefined) await objetivo.click({ timeout: 15_000 });
    else if ((await objetivo.evaluate((el) => el.tagName, null, { timeout: 15_000 })) === "SELECT") await objetivo.selectOption(String(valor), { timeout: 15_000 });
    else await objetivo.fill(String(valor), { timeout: 15_000 });
  } else if (a.buscar) {
    // El buscador universal (fase 3, C12c): ⌘K, lo escrito, lo hallado (va a la instantánea, en
    // `buscador`) y, si se pide, elegir la opción por su nombre (y un trozo de su detalle). Si no está
    // (un lado no la encuentra), se cierra el buscador y la instantánea lo dice.
    const { texto, elegir, detalle } = a.buscar;
    await page.keyboard.press("Control+k");
    const dialogo = page.getByRole("dialog");
    await dialogo.waitFor({ timeout: 15_000 });
    await dialogo.locator("input").fill(texto);
    const resultados = await leerBuscador(dialogo, page);
    let elegido = null;
    if (elegir) {
      const i = resultados.findIndex((f) => f.split(" | ")[0] === elegir && (!detalle || f.includes(detalle)));
      if (i >= 0) {
        elegido = resultados[i];
        await dialogo.locator('[role="option"]').nth(i).locator("button").click();
      }
    }
    if (!elegido) await page.keyboard.press("Escape");
    extra.buscador.push({ texto, resultados, elegido });
  } else {
    throw new Error(`acción desconocida: ${JSON.stringify(a)}`);
  }
}

async function leerVista(browser, lado, vista) {
  const url = lado.id === "a" ? (vista.urlA ?? vista.url) : vista.url;
  const context = await browser.newContext({ viewport: vista.ventana ?? DOC_VISTAS.ventana, locale: "es-ES" });
  const almacen = lado.id === "a" ? (vista.almacenA ?? vista.almacen) : vista.almacen;
  if (almacen) {
    // El escenario en el almacén del navegador y la URL como propia de la pestaña (ver la cabecera).
    await context.addInitScript((layout) => {
      try {
        if (localStorage.getItem("datamaps-layout") === null) localStorage.setItem("datamaps-layout", layout);
        if (sessionStorage.getItem("datamaps-url-propia") === null) {
          sessionStorage.setItem("datamaps-url-propia", new URLSearchParams(location.search).toString());
        }
      } catch {
        /* sin almacenamiento: la vista se lee sin escenario y la diferencia lo dirá */
      }
    }, almacen);
  }
  const page = await context.newPage();
  const api = new Set();
  const errores = [];
  page.on("request", (r) => {
    if (r.url().startsWith(`${lado.base}/api/`)) api.add(normalizarApi(r.url()));
  });
  page.on("response", (r) => {
    if (r.status() >= 400 && r.url().startsWith(lado.base)) errores.push(`HTTP ${r.status()} ${normalizarApi(r.url())}`);
  });
  page.on("pageerror", (e) => errores.push(`pageerror: ${e.message.split("\n")[0]}`));
  const t0 = Date.now();
  try {
    await page.goto(`${lado.base}${url}`, { waitUntil: "load", timeout: TOPE_CARGA_MS });
    await page.waitForFunction(() => typeof window.__dmVista === "function", null, { timeout: TOPE_CARGA_MS });
    // Cada acción, sobre la vista ya quieta: la siguiente tecla (o el siguiente menú) parte de
    // un mapa con todo lo pedido ya pintado.
    let r = await aquietar(page, vista);
    const extra = { buscador: [] };
    for (const a of vista.acciones ?? []) {
      await accion(page, a, extra);
      r = await aquietar(page, vista);
    }
    // Lo que enseñó el buscador, con lo demás de la vista.
    if (extra.buscador.length > 0) r = { ...r, inst: { ...r.inst, buscador: extra.buscador } };
    const png = await page.screenshot();
    return { ok: true, ...r, png, api: [...api].sort(), errores, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, error: String(e?.message ?? e).split("\n")[0], api: [...api].sort(), errores, ms: Date.now() - t0 };
  } finally {
    await context.close();
  }
}

// ── Informe ─────────────────────────────────────────────────────────────────

const seg = (ms) => `${(ms / 1000).toFixed(1)} s`;
const celda = (t) => String(t).replace(/\|/g, "\\|").replace(/\n/g, " ");

function informe(filas, usadas, t0) {
  const n = (f) => filas.filter(f).length;
  const conPendientes = n((f) => f.pendientes.length > 0);
  const sinLeer = n((f) => !f.a.ok || !f.b.ok);
  const resultado = sinLeer > 0 ? "FALLO (vistas sin leer)" : conPendientes > 0 ? "FALLO (diferencias)" : "OK";
  const l = [
    `# Comparador de dos builds · ${path.basename(OUT)}`,
    "",
    `- **A**: ${LADOS[0].etiqueta}`,
    `- **B**: ${LADOS[1].etiqueta}`,
    `- Vistas: ${filas.length} · iguales ${n((f) => f.a.ok && f.b.ok && f.difs.length === 0)} · solo con aprobadas ` +
      `${n((f) => f.difs.length > 0 && f.pendientes.length === 0)} · con diferencias ${conPendientes} · sin leer ${sinLeer}`,
    `- Tiempo: ${seg(Date.now() - t0)}`,
    `- **Resultado: ${resultado}**`,
    "",
    "## Diferencias fuera de `e2e/comparar-aprobadas.json`",
    "",
  ];
  if (conPendientes === 0 && sinLeer === 0) l.push("Ninguna.", "");
  for (const f of filas) {
    if (!f.a.ok || !f.b.ok) {
      l.push(`### ${f.vista.id}`, "", `Sin leer: A ${f.a.ok ? "ok" : f.a.error} · B ${f.b.ok ? "ok" : f.b.error}`, "");
      continue;
    }
    if (f.pendientes.length === 0) continue;
    const urls = f.vista.urlA ? `A \`${f.vista.urlA}\` · B \`${f.vista.url}\`` : `\`${f.vista.url}\``;
    l.push(`### ${f.vista.id}`, "", `${urls} · ${f.pendientes.length} diferencias${f.vista.identidad === "nombre" ? " (por nombre)" : ""}`, "");
    for (const c of f.conjuntos ?? []) {
      l.push(`- regla ${c.regla} (\`${c.ruta}\`, de conjunto): no aprueba; el conjunto de ${c.n} diferencias tiene la huella \`${c.huella}\``);
    }
    for (const d of f.pendientes.slice(0, 200)) {
      l.push(`- \`${d.ruta}\`${d.lectura ? ` (${d.lectura})` : ""}: A «${d.a}» → B «${d.b}» · \`${d.huella}\``);
    }
    if (f.pendientes.length > 200) l.push(`- … y ${f.pendientes.length - 200} más (ver a/${f.n}.json y b/${f.n}.json)`);
    l.push("");
  }
  const aprobadas = filas.flatMap((f) => f.aprobadas.map((d) => ({ ...d, vista: f.vista.id })));
  l.push("## Diferencias aprobadas", "");
  if (aprobadas.length === 0) l.push("Ninguna.", "");
  for (const r of REGLAS) {
    const suyas = aprobadas.filter((d) => d.regla === r.i);
    l.push(`- ${r.vista} · \`${r.ruta}\` (${r.motivo}): ${suyas.length} diferencias${usadas.has(r.i) ? "" : " · **regla sin usar**"}`);
  }
  l.push(
    "",
    "## Solo informativo",
    "",
    "`quieta`: «sí» (tres lecturas iguales sin nada cargando), «cargando» (nueve iguales con algo cargando) o «NO» (tope).",
    "",
    "| # | vista | A | B | quieta | píxeles | /api/* | errores |",
    "|---|---|---|---|---|---|---|---|",
  );
  for (const f of filas) {
    const api = f.apiSoloA.length + f.apiSoloB.length;
    l.push(
      `| ${f.n} | ${celda(f.vista.id)} | ${seg(f.a.ms)} | ${seg(f.b.ms)} | ` +
        `${f.a.ok && f.b.ok ? `${f.a.quieta}/${f.b.quieta}` : "—"}${f.inestable ? " (inestable)" : ""} | ` +
        `${f.pixeles} | ${api === 0 ? "iguales" : `${f.apiSoloA.length} solo A, ${f.apiSoloB.length} solo B`} | ` +
        `${f.a.errores.length}/${f.b.errores.length} |`,
    );
  }
  // Las lecturas previas de las vistas con teclas, siempre, separadas de la última.
  const conPrevias = filas.filter((f) => f.previas?.length);
  if (conPrevias.length > 0) {
    l.push("", "### Lecturas previas de las vistas con teclas", "");
    l.push("De borde = features, filas o leyenda (una provincia de borde que entra o no): solo se informan.");
    l.push("Fuera del borde: cuentan como diferencia (arriba) aunque la última lectura saliera igual.", "");
    for (const f of conPrevias) {
      l.push(`- **${f.vista.id}**${f.inestable ? " · inestable" : ""}`);
      for (const p of f.previas) {
        if (!p.leida) {
          l.push(`  - ${p.lectura}: sin leer (${celda(p.error)})`);
          continue;
        }
        const borde = p.pendientes.filter((d) => d.deBorde).length;
        l.push(`  - ${p.lectura}: ${p.pendientes.length} diferencias (${borde} de borde, ${p.pendientes.length - borde} fuera del borde)`);
        for (const d of p.pendientes.filter((x) => !x.deBorde).slice(0, 50)) {
          l.push(`    - \`${d.ruta}\` (fuera del borde): A «${d.a}» → B «${d.b}»`);
        }
      }
    }
  }
  const conApi = filas.filter((f) => f.apiSoloA.length + f.apiSoloB.length > 0);
  if (conApi.length > 0) {
    l.push("", "### Peticiones /api/* distintas", "");
    for (const f of conApi) {
      l.push(`- **${f.vista.id}**`);
      for (const u of f.apiSoloA) l.push(`  - solo A: \`${u}\``);
      for (const u of f.apiSoloB) l.push(`  - solo B: \`${u}\``);
    }
  }
  const conErrores = filas.filter((f) => f.a.errores.length + f.b.errores.length > 0);
  if (conErrores.length > 0) {
    l.push("", "### Errores de la página", "");
    for (const f of conErrores) {
      for (const e of f.a.errores) l.push(`- ${f.vista.id} · A: ${celda(e)}`);
      for (const e of f.b.errores) l.push(`- ${f.vista.id} · B: ${celda(e)}`);
    }
  }
  return { texto: `${l.join("\n")}\n`, resultado, conPendientes, sinLeer };
}

// ── Principal ───────────────────────────────────────────────────────────────

/** Lee una vista en los dos lados y la compara. */
async function compararVista(browser, vista, n) {
  const a = await leerVista(browser, LADOS[0], vista);
  const b = await leerVista(browser, LADOS[1], vista);
  const fila = { n, vista, a, b, difs: [], pendientes: [], aprobadas: [], conjuntos: [], apiSoloA: [], apiSoloB: [], pixeles: "—", inestable: null };
  if (a.ok && b.ok) {
    fila.difs = diferencias(...paraComparar(vista, a.inst, b.inst, EQUIVALENCIAS_A));
    Object.assign(fila, aprobar(REGLAS, vista.id, fila.difs));
    fila.pixeles = a.png.equals(b.png) ? "iguales" : "distintos";
  }
  const sa = new Set(a.api);
  const sb = new Set(b.api);
  fila.apiSoloA = a.api.filter((u) => !sb.has(u));
  fila.apiSoloB = b.api.filter((u) => !sa.has(u));
  return fila;
}


async function main() {
  const t0 = Date.now();
  const vistas = DOC_VISTAS.vistas.filter((v) => !SOLO || SOLO.has(v.id));
  for (const d of ["a", "b"]) fs.mkdirSync(path.join(OUT, d), { recursive: true });
  log(`A ${LADOS[0].base} (${LADOS[0].etiqueta}) · B ${LADOS[1].base} (${LADOS[1].etiqueta}) · ${vistas.length} vistas → ${OUT}`);
  const browser = await lanzar();
  const filas = [];
  const usadas = new Set();
  try {
    for (const [i, vista] of vistas.entries()) {
      const n = String(i + 1).padStart(2, "0");
      let fila = await compararVista(browser, vista, n);
      // Solo una vista con teclas que difiere (o no se lee) se vuelve a leer en los dos lados, hasta
      // LECTURAS veces. Lo que vieron las lecturas previas se guarda siempre: si difería fuera del
      // borde (ni features, ni filas, ni leyenda), cuenta como diferencia aunque la última salga
      // igual; si solo difería en el borde, la vista queda como INESTABLE (se informa).
      const previas = [];
      while (conTeclas(vista) && (fila.pendientes.length > 0 || !fila.a.ok || !fila.b.ok) && previas.length < LECTURAS - 1) {
        previas.push(fila);
        fila = await compararVista(browser, vista, n);
      }
      if (previas.length > 0) {
        fila.previas = previas.map((p, i) => ({
          lectura: ordinal(i + 1),
          leida: p.a.ok && p.b.ok,
          error: p.a.ok && p.b.ok ? null : `A ${p.a.ok ? "ok" : p.a.error} · B ${p.b.ok ? "ok" : p.b.error}`,
          pendientes: p.pendientes.map((d) => ({ ...d, deBorde: deBorde(d) })),
        }));
        const yaEstan = new Set(fila.pendientes.map((d) => `${d.ruta}\u0000${d.a}\u0000${d.b}`));
        for (const p of fila.previas) {
          for (const d of p.pendientes) {
            const clave = `${d.ruta}\u0000${d.a}\u0000${d.b}`;
            if (d.deBorde || yaEstan.has(clave)) continue;
            yaEstan.add(clave);
            fila.pendientes.push({ ...d, lectura: p.lectura });
          }
        }
        if (fila.a.ok && fila.b.ok && fila.pendientes.length === 0) {
          fila.inestable = fila.previas
            .map((p) => `${p.lectura}: ${p.leida ? `${p.pendientes.length} diferencias de borde` : "sin leer"}`)
            .join(", ");
        }
      }
      for (const d of fila.aprobadas) usadas.add(d.regla);
      for (const [lado, r] of [["a", fila.a], ["b", fila.b]]) {
        if (r.ok) {
          fs.writeFileSync(path.join(OUT, lado, `${n}.json`), `${JSON.stringify(r.inst, null, 2)}\n`);
          fs.writeFileSync(path.join(OUT, lado, `${n}.png`), r.png);
        }
      }
      filas.push(fila);
      const { a, b } = fila;
      log(
        `(${n}/${vistas.length}) ${vista.id}: A ${a.ok ? seg(a.ms) : `ERROR ${a.error}`} · B ${b.ok ? seg(b.ms) : `ERROR ${b.error}`}` +
          ` · ${fila.pendientes.length} diferencias${fila.aprobadas.length ? ` (+${fila.aprobadas.length} aprobadas)` : ""}` +
          `${fila.inestable ? ` (inestable: ${fila.inestable})` : ""}`,
      );
    }
  } finally {
    await browser.close();
  }
  const inf = informe(filas, usadas, t0);
  fs.writeFileSync(path.join(OUT, "informe.md"), inf.texto);
  fs.writeFileSync(
    path.join(OUT, "resumen.json"),
    `${JSON.stringify(
      {
        fecha: FECHA,
        a: LADOS[0].etiqueta,
        b: LADOS[1].etiqueta,
        resultado: inf.resultado,
        vistas: filas.map((f) => ({
          n: f.n,
          id: f.vista.id,
          a: { ok: f.a.ok, ms: f.a.ms, quieta: f.a.quieta ?? null, error: f.a.error ?? null },
          b: { ok: f.b.ok, ms: f.b.ms, quieta: f.b.quieta ?? null, error: f.b.error ?? null },
          diferencias: f.pendientes.length,
          inestable: f.inestable,
          previas: (f.previas ?? []).map((p) => ({
            lectura: p.lectura,
            leida: p.leida,
            diferencias: p.pendientes.length,
            deBorde: p.pendientes.filter((d) => d.deBorde).length,
          })),
          aprobadas: f.aprobadas.length,
          pixeles: f.pixeles,
        })),
      },
      null,
      2,
    )}\n`,
  );
  log(`informe: ${path.join(OUT, "informe.md")}`);
  log(`COMPARAR ${inf.resultado}`);
  process.exitCode = inf.sinLeer > 0 ? 2 : inf.conPendientes > 0 ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`comparar: ${e?.stack ?? e}`);
    process.exitCode = 2;
  });
}
