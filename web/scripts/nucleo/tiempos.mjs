#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Puerta de tiempos de la ruta de datos (generalización, fase 4, D0; plan § 3). Mide una lista corta y
// fija de peticiones GET (`tiempos/peticiones.tsv`) contra un servidor que se le pasa y graba la base
// (`lib/__tests__/fixtures/tiempos/base.json`); después, `comparar` mide de nuevo y falla si el p95 de
// alguna petición pasa del umbral. D3, D6a y D11 pasan esta puerta: «p95 nuevo ≤ 1,10 × p95 base».
//
// Solo hace GET, en serie (nunca dos peticiones a la vez). En este PC Node vive en Docker:
//
//   docker run --rm --user 1001:1001 --network datamaps_net -v <checkout>:/repo \
//     -v /proc/loadavg:/host/loadavg:ro -w /repo/web node:22-alpine \
//     node scripts/nucleo/tiempos.mjs grabar http://datamaps-web-prod:3000 --sha <sha> --loadavg /host/loadavg
//
//   grabar <base> --sha <sha de la build medida> [--carga "1m 5m 15m" | --loadavg <fichero>]
//          [--salida <fichero>] [--tiradas 20] [--frio] [--solo id,patrón*,…]
//       Por cada petición, una tirada de calentamiento y `--tiradas` medidas en serie; escribe p50, p95,
//       mínimo, máximo, bytes (JSON sin comprimir) y bytes con gzip (lo que viaja: se pide con
//       `Accept-Encoding: gzip`, como un navegador). Por defecto escribe la base; `--salida` la manda a
//       otro fichero (un ensayo). La primera tirada de cada petición se apunta aparte (`primera_ms`),
//       sin puerta: con `--frio` (el servidor acaba de arrancar y no ha servido nada) la de la primera
//       petición es el arranque en frío de verdad; las demás, la primera vez de ESA consulta.
//       La carga de la máquina se apunta al empezar y al acabar: `--carga` (texto de /proc/loadavg o
//       tres números) o `--loadavg` (un /proc/loadavg montado). Sin ninguno, la del /proc/loadavg que
//       vea el contenedor (en este PC es la del host, porque comparten núcleo; en otro, puede no serlo).
//   comparar <base> [--contra <base.json>] [--umbral 1.10] [--suelo-ms 25] [--salida <fichero>]
//          [--sha …] [--carga … | --loadavg …] [--tiradas 20] [--solo …]
//       Mide de nuevo y compara con la base: falla (sale con 1) si en alguna petición no es el mismo
//       caso (otra ruta u otro número de peticiones por tirada), el estado HTTP cambia, alguna tirada
//       no da 2xx o un cuerpo no es JSON, la base traía filas y ahora no, los bytes caen por debajo de
//       la mitad de los de la base (una respuesta vacía no es «rápida», es otra), o el p95 pasa de
//       max(umbral × p95 base, p95 base + suelo). Cada petición espera `--espera` segundos (180); un
//       tiempo agotado es una respuesta sin estado (0) y cuenta como error. `grabar` no escribe una
//       base con errores, cuerpos que no son JSON o peticiones sin filas.
//       El SUELO absoluto (25 ms por defecto) es para las peticiones de pocos milisegundos, donde manda
//       el ruido: el p95 de 20 tiradas es la segunda peor, y una pausa del recolector de Node o del
//       planificador de la máquina (10–30 ms con carga) la mueve más que un 10 % de 40 ms. Con el suelo,
//       una petición de 40 ms falla a partir de 65 ms y una de 2 s a partir de 2,2 s.
//   cruzar <baseA> <baseB> [--umbral 1.10] [--suelo-ms 25] [--salida <fichero>] [--carga … | --loadavg …]
//          [--tiradas 20] [--solo …]
//       Las dos builds a la vez, como `paridad.mjs cruzar`: por petición, calentamiento en las dos y las
//       tiradas ALTERNADAS (A, B, A, B…), y la misma puerta con A como base. Con la máquina cargada, la
//       carga cae igual en los dos lados; frente a una base grabada días antes, no (en el ensayo del
//       2026-11-27, la misma build contra su propia base, con carga ~13, se salió en dos peticiones
//       municipales y provinciales un 30 % y un 75 %).
//
// Percentiles por rango más cercano: con n medidas ordenadas, el pK es la medida ⌈K/100·n⌉ (con 20,
// el p50 es la décima y el p95 la decimonovena).
// ─────────────────────────────────────────────────────────────────────────────

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { escribirTodo, filtroSolo, urlDe } from "./paridad.mjs";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const RUTA_PETICIONES_TIEMPOS = path.join(WEB, "scripts/nucleo/tiempos/peticiones.tsv");
export const RUTA_BASE_TIEMPOS = path.join(WEB, "lib/__tests__/fixtures/tiempos/base.json");
export const UMBRAL = 1.1;
export const SUELO_MS = 25;
export const TIRADAS = 20;
/** Lo que espera cada petición (s) antes de darla por perdida. */
export const ESPERA_S = 180;
/** Por debajo de esta fracción de los bytes de la base, la respuesta «se desploma»: no es más rápida, es otra. */
export const BYTES_MIN = 0.5;

/** @typedef {{ id: string, ruta: string, serie?: { desde: number, hasta: number } }} PeticionTiempos */

/**
 * `tiempos/peticiones.tsv` → `[{id, ruta, serie?}]`.
 * @returns {PeticionTiempos[]}
 */
export function leerPeticionesTiempos(texto = readFileSync(RUTA_PETICIONES_TIEMPOS, "utf8")) {
  /** @type {PeticionTiempos[]} */
  const out = [];
  for (const linea of texto.split("\n")) {
    if (!linea.trim() || linea.startsWith("#")) continue;
    const [id, ruta, extra, ...sobra] = linea.split("\t");
    if (!id || !ruta?.startsWith("/api/") || extra === "" || sobra.length > 0) {
      throw new Error(`tiempos/peticiones.tsv: línea mal formada: ${linea}`);
    }
    if (out.some((p) => p.id === id)) throw new Error(`tiempos/peticiones.tsv: id repetido: ${id}`);
    /** @type {PeticionTiempos} */
    const p = { id, ruta };
    if (extra !== undefined) {
      const m = /^serie=(\d{4})-(\d{4})$/.exec(extra);
      if (!m || Number(m[1]) > Number(m[2])) throw new Error(`tiempos/peticiones.tsv: «${extra}» no es serie=AAAA-BBBB: ${linea}`);
      if (/[?&]periodo=/.test(ruta)) throw new Error(`tiempos/peticiones.tsv: una serie no lleva periodo: ${linea}`);
      p.serie = { desde: Number(m[1]), hasta: Number(m[2]) };
    }
    out.push(p);
  }
  return out;
}

/** Las rutas que forman UNA tirada de la petición: la suya, o una por año de la serie. */
export function rutasDe(/** @type {PeticionTiempos} */ p) {
  if (!p.serie) return [p.ruta];
  const sep = p.ruta.includes("?") ? "&" : "?";
  const out = [];
  for (let a = p.serie.desde; a <= p.serie.hasta; a++) out.push(`${p.ruta}${sep}periodo=${a}`);
  return out;
}

/**
 * Percentil por rango más cercano (la medida ⌈k·n⌉ de las ordenadas).
 * @param {number[]} xs
 * @param {number} k entre 0 y 1
 */
export function percentil(xs, k) {
  if (xs.length === 0) return NaN;
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.min(o.length, Math.max(1, Math.ceil(k * o.length))) - 1];
}

const r1 = (x) => Math.round(x * 10) / 10;

/**
 * Las medidas de una petición → su resumen. `tiradas`: `{ms, bytes, bytesGzip, estados, filas?,
 * noJson?}` por tirada (la primera, la de calentamiento, aparte en `primera`). `errores`: respuestas
 * que no son 2xx (estado 0 = sin respuesta); `no_json`: cuerpos que no son JSON; `filas`: las de la
 * última tirada (suma de `items` de sus respuestas).
 */
export function resumirTiradas({ ruta, n, primera, tiradas }) {
  const ms = tiradas.map((t) => t.ms);
  const todas = [primera, ...tiradas];
  const estados = todas.flatMap((t) => t.estados);
  const ultima = tiradas.at(-1) ?? primera;
  return {
    ruta,
    peticiones: n,
    estado: ultima.estados.at(-1),
    errores: estados.filter((e) => e < 200 || e >= 300).length,
    no_json: todas.reduce((s, t) => s + (t.noJson ?? 0), 0),
    filas: ultima.filas ?? null,
    tiradas: tiradas.length,
    p50_ms: r1(percentil(ms, 0.5)),
    p95_ms: r1(percentil(ms, 0.95)),
    min_ms: r1(Math.min(...ms)),
    max_ms: r1(Math.max(...ms)),
    bytes: ultima.bytes,
    bytes_gzip: ultima.bytesGzip,
    primera_ms: r1(primera.ms),
  };
}

/**
 * La puerta: cada petición de `base` frente a la misma de `ahora`. Falla una petición si falta en
 * alguno de los dos lados; si no es el mismo caso (otra ruta u otro número de peticiones por tirada);
 * si cambia su estado HTTP, alguna tirada no dio 2xx o algún cuerpo no es JSON; si la base traía filas
 * y ahora no; si los bytes caen por debajo de `BYTES_MIN` × los de la base (una respuesta vacía no es
 * «rápida», es otra); o si su p95 pasa de `max(umbral × p95 base, p95 base + sueloMs)`. Pura.
 * @returns {{ ok: boolean, filas: { id: string, ok: boolean, motivo: string, p95Base: number | null, p95Ahora: number | null, limite: number | null }[] }}
 */
export function evaluarPuerta(base, ahora, { umbral = UMBRAL, sueloMs = SUELO_MS } = {}) {
  const ids = [...new Set([...Object.keys(base.peticiones ?? {}), ...Object.keys(ahora.peticiones ?? {})])];
  const filas = ids.map((id) => {
    const b = base.peticiones?.[id];
    const a = ahora.peticiones?.[id];
    if (!b || !a) {
      return { id, ok: false, motivo: b ? "no se midió ahora" : "no está en la base", p95Base: b?.p95_ms ?? null, p95Ahora: a?.p95_ms ?? null, limite: null };
    }
    const limite = r1(Math.max(umbral * b.p95_ms, b.p95_ms + sueloMs));
    const comun = { id, p95Base: b.p95_ms, p95Ahora: a.p95_ms, limite };
    const mal = (motivo) => ({ ...comun, ok: false, motivo });
    if (a.ruta !== b.ruta || a.peticiones !== b.peticiones) {
      return mal(`otro caso: ${b.peticiones} × ${b.ruta} → ${a.peticiones} × ${a.ruta}`);
    }
    if (a.estado !== b.estado) return mal(`estado ${b.estado} → ${a.estado}`);
    if (a.errores > 0) return mal(`${a.errores} respuestas que no son 2xx`);
    if ((a.no_json ?? 0) > 0) return mal(`${a.no_json} respuestas que no son JSON`);
    if ((b.filas ?? 0) > 0 && !((a.filas ?? 0) > 0)) return mal(`sin filas (la base trae ${b.filas})`);
    if (!(a.bytes >= BYTES_MIN * b.bytes)) return mal(`bytes ${b.bytes} → ${a.bytes}: se desploman`);
    if (!(a.p95_ms <= limite)) return mal(`p95 ${a.p95_ms} ms > ${limite} ms`);
    return { ...comun, ok: true, motivo: "" };
  });
  return { ok: filas.every((f) => f.ok), filas };
}

/**
 * Por qué una medida NO vale como base (lista vacía si vale): alguna respuesta que no es 2xx o no es
 * JSON, o una petición sin filas (todas las de la lista las traen). `grabar` no escribe una base así.
 */
export function problemasDeBase(m) {
  const out = [];
  for (const [id, r] of Object.entries(m.peticiones ?? {})) {
    if (r.errores > 0) out.push(`${id}: ${r.errores} respuestas que no son 2xx`);
    if ((r.no_json ?? 0) > 0) out.push(`${id}: ${r.no_json} respuestas que no son JSON`);
    if (!((r.filas ?? 0) > 0)) out.push(`${id}: sin filas`);
  }
  if (Object.keys(m.peticiones ?? {}).length === 0) out.push("ninguna petición medida");
  return out;
}

/**
 * La carga de la máquina: `--carga` (tres números, o el texto de /proc/loadavg), `--loadavg <fichero>`
 * (un /proc/loadavg montado) o, sin ninguno, la que ve este proceso. `null` si no se puede leer.
 * @param {{ carga?: string | null, loadavg?: string | null }} [o]
 */
export function leerCarga({ carga = null, loadavg = null } = {}) {
  const trocear = (texto, origen) => {
    const [a, b, c] = texto.trim().split(/\s+/).map(Number);
    return [a, b, c].every(Number.isFinite) ? { "1m": a, "5m": b, "15m": c, origen } : null;
  };
  if (carga) return trocear(carga, "argumento");
  if (loadavg) return existsSync(loadavg) ? trocear(readFileSync(loadavg, "utf8"), loadavg) : null;
  const r2 = (x) => Math.round(x * 100) / 100;
  const [a, b, c] = os.loadavg();
  return { "1m": r2(a), "5m": r2(b), "15m": r2(c), origen: "os.loadavg() del proceso" };
}

// ── Red ──────────────────────────────────────────────────────────────────────

const agentes = { "http:": new http.Agent({ keepAlive: true, maxSockets: 1 }), "https:": new https.Agent({ keepAlive: true, maxSockets: 1 }) };

/**
 * Las filas de un cuerpo: las de `items` o, en una respuesta de `/api/datos` (lo electoral desde P11,
 * fase 5), sus valores (`filas.v`). Pura.
 */
export function filasDe(cuerpo) {
  if (Array.isArray(cuerpo?.items)) return cuerpo.items.length;
  if (Array.isArray(cuerpo?.filas?.v)) return cuerpo.filas.v.length;
  return null;
}

/**
 * Un GET con gzip que NUNCA lanza: estado, ms hasta el último byte, bytes que viajan, bytes del cuerpo,
 * si el cuerpo es JSON y sus filas (`filasDe`). Sin respuesta (tiempo agotado, red): estado 0 y `error`.
 */
export function pedir(url, { esperaMs = ESPERA_S * 1000 } = {}) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const fallo = (error) => resolve({ estado: 0, ms: performance.now() - t0, bytes: 0, bytesGzip: 0, json: false, filas: null, error });
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.get(
      url,
      { agent: agentes[url.protocol], headers: { accept: "application/json", "accept-encoding": "gzip" } },
      (res) => {
        const trozos = [];
        res.on("data", (t) => trozos.push(t));
        res.on("end", () => {
          clearTimeout(reloj);
          const ms = performance.now() - t0;
          const crudo = Buffer.concat(trozos);
          const gz = /gzip/.test(String(res.headers["content-encoding"] ?? ""));
          let texto;
          try {
            texto = gz ? gunzipSync(crudo) : crudo;
          } catch {
            texto = Buffer.alloc(0);
          }
          let json = true;
          let filas = null;
          try {
            const c = JSON.parse(texto.toString("utf8"));
            filas = filasDe(c);
          } catch {
            json = false;
          }
          resolve({ estado: res.statusCode ?? 0, ms, bytesGzip: crudo.length, bytes: texto.length, json, filas });
        });
        res.on("error", (e) => fallo(`sin respuesta: ${e.message}`));
      },
    );
    const reloj = setTimeout(() => {
      req.destroy();
      fallo(`tiempo agotado tras ${Math.round(esperaMs / 1000)} s`);
    }, esperaMs);
    req.on("error", (e) => {
      clearTimeout(reloj);
      fallo(`sin respuesta: ${e.message}`);
    });
  });
}

/**
 * Una tirada: todas las rutas de la petición, una detrás de otra, con `pedirFn` (inyectable). Suma
 * tiempos, bytes y filas; cuenta los cuerpos que no son JSON; avisa (`log`) de cada respuesta perdida.
 */
export async function tirada(base, rutas, { pedirFn = pedir, esperaMs = ESPERA_S * 1000, log = (_t) => {} } = {}) {
  let ms = 0;
  let bytes = 0;
  let bytesGzip = 0;
  let filas = 0;
  let noJson = 0;
  const estados = [];
  for (const r of rutas) {
    const x = await pedirFn(urlDe(r, base), { esperaMs });
    if (x.error) log(`${r} (${base}): ${x.error}`);
    ms += x.ms;
    bytes += x.bytes;
    bytesGzip += x.bytesGzip;
    filas += x.filas ?? 0;
    if (!x.json) noJson++;
    estados.push(x.estado);
  }
  return { ms, bytes, bytesGzip, estados, filas, noJson };
}

async function medir(base, o) {
  const peticiones = leerPeticionesTiempos().filter((p) => o.coincide(p.id));
  if (peticiones.length === 0) throw new Error("ninguna petición que medir");
  const carga = leerCarga(o);
  const out = {
    version: 1,
    fecha: new Date().toISOString(),
    servidor: base,
    sha: o.sha,
    carga,
    tiradas: o.tiradas,
    primeraEnFrio: o.frio,
    peticiones: {},
  };
  for (const p of peticiones) {
    const rutas = rutasDe(p);
    const ctx = { esperaMs: o.esperaMs, log: (t) => console.error(`${p.id}: ${t}`) };
    const primera = await tirada(base, rutas, ctx);
    const tiradas = [];
    for (let i = 0; i < o.tiradas; i++) tiradas.push(await tirada(base, rutas, ctx));
    out.peticiones[p.id] = resumirTiradas({ ruta: p.ruta + (p.serie ? ` (serie ${p.serie.desde}-${p.serie.hasta})` : ""), n: rutas.length, primera, tiradas });
    const r = out.peticiones[p.id];
    console.error(`${p.id}: p50 ${r.p50_ms} ms, p95 ${r.p95_ms} ms, ${r.bytes_gzip} B gzip, primera ${r.primera_ms} ms, estado ${r.estado}`);
  }
  out.cargaAlAcabar = leerCarga(o);
  return out;
}

/**
 * Las dos builds a la vez (`cruzar`): por cada petición, la tirada de calentamiento en A y en B y
 * luego las medidas ALTERNADAS (A, B, A, B…), para que la carga de la máquina caiga igual en las dos.
 */
export async function medirCruzado(baseA, baseB, o, {
  peticiones = leerPeticionesTiempos().filter((p) => o.coincide(p.id)),
  tiradaFn = tirada,
  carga = () => leerCarga(o),
  log = (/** @type {string} */ t) => console.error(t),
} = {}) {
  if (peticiones.length === 0) throw new Error("ninguna petición que medir");
  const cabecera = (servidor) => ({ version: 1, fecha: new Date().toISOString(), servidor, tiradas: o.tiradas, primeraEnFrio: false, peticiones: {} });
  const a = { ...cabecera(baseA), carga: carga() };
  const b = { ...cabecera(baseB), carga: a.carga };
  for (const p of peticiones) {
    const rutas = rutasDe(p);
    const ruta = p.ruta + (p.serie ? ` (serie ${p.serie.desde}-${p.serie.hasta})` : "");
    const ctx = { esperaMs: o.esperaMs, log: (t) => log(`${p.id}: ${t}`) };
    const primeraA = await tiradaFn(baseA, rutas, ctx);
    const primeraB = await tiradaFn(baseB, rutas, ctx);
    const ta = [];
    const tb = [];
    for (let i = 0; i < o.tiradas; i++) {
      ta.push(await tiradaFn(baseA, rutas, ctx));
      tb.push(await tiradaFn(baseB, rutas, ctx));
    }
    a.peticiones[p.id] = resumirTiradas({ ruta, n: rutas.length, primera: primeraA, tiradas: ta });
    b.peticiones[p.id] = resumirTiradas({ ruta, n: rutas.length, primera: primeraB, tiradas: tb });
    log(`${p.id}: p95 A ${a.peticiones[p.id].p95_ms} ms, B ${b.peticiones[p.id].p95_ms} ms`);
  }
  a.cargaAlAcabar = b.cargaAlAcabar = carga();
  return { a, b };
}

/** Las líneas del resultado de la puerta: una por petición y el recuento. Pura. */
export function textoPuerta(filas, { umbral = UMBRAL, sueloMs = SUELO_MS } = {}) {
  return [
    ...filas.map((f) => `${f.ok ? "ok " : "MAL"} ${f.id}: p95 ${f.p95Base} → ${f.p95Ahora} ms (límite ${f.limite} ms)${f.motivo ? ` — ${f.motivo}` : ""}`),
    `tiempos: ${filas.filter((f) => f.ok).length} de ${filas.length} dentro (umbral ${umbral}, suelo ${sueloMs} ms)`,
  ];
}

function opciones(args) {
  const o = {
    sha: null, carga: null, loadavg: null, salida: null, tiradas: TIRADAS, frio: false, solo: null,
    coincide: filtroSolo(null), contra: RUTA_BASE_TIEMPOS, umbral: UMBRAL, sueloMs: SUELO_MS, esperaMs: ESPERA_S * 1000,
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--sha") o.sha = args[++i];
    else if (a === "--carga") o.carga = args[++i];
    else if (a === "--loadavg") o.loadavg = args[++i];
    else if (a === "--salida") o.salida = args[++i];
    else if (a === "--tiradas") o.tiradas = Number(args[++i]);
    else if (a === "--frio") o.frio = true;
    else if (a === "--solo") {
      o.solo = args[++i];
      o.coincide = filtroSolo(o.solo);
    } else if (a === "--contra") o.contra = args[++i];
    else if (a === "--umbral") o.umbral = Number(args[++i]);
    else if (a === "--suelo-ms") o.sueloMs = Number(args[++i]);
    else if (a === "--espera") o.esperaMs = Number(args[++i]) * 1000;
    else throw new Error(`opción desconocida: ${a}`);
  }
  if (!Number.isInteger(o.tiradas) || o.tiradas < 1) throw new Error("--tiradas es un entero ≥ 1");
  if (!(o.umbral >= 1) || !(o.sueloMs >= 0)) throw new Error("--umbral ≥ 1 y --suelo-ms ≥ 0");
  if (!(o.esperaMs > 0)) throw new Error("--espera es un número de segundos > 0");
  return o;
}

const escribir = (f, v) => {
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);
};

async function main() {
  const [orden, base, ...resto] = process.argv.slice(2);
  const esBase = (x) => !!x && /^https?:\/\//.test(x);
  // `process.exitCode` y no `process.exit`: con la salida en una tubería, salir a la fuerza la corta.
  if (!["grabar", "comparar", "cruzar"].includes(orden) || !esBase(base) || (orden === "cruzar" && !esBase(resto[0]))) {
    console.error("uso: node scripts/nucleo/tiempos.mjs grabar|comparar <base http(s)> [opciones] | cruzar <baseA> <baseB> [opciones] (ver la cabecera)");
    process.exitCode = 2;
    return;
  }
  if (orden === "cruzar") {
    const [baseB, ...mas] = resto;
    const o = opciones(mas);
    const { a, b } = await medirCruzado(base, baseB, o);
    if (o.salida) escribir(o.salida, { a, b });
    const { ok, filas } = evaluarPuerta(a, b, o);
    await escribirTodo([`A: ${base}; B: ${baseB}; carga ${JSON.stringify(a.carga)} → ${JSON.stringify(a.cargaAlAcabar)}`, ...textoPuerta(filas, o)].join("\n"));
    if (!ok) process.exitCode = 1;
    return;
  }
  const o = opciones(resto);
  if (orden === "grabar") {
    if (!o.sha) throw new Error("grabar necesita --sha (la build medida)");
    const m = await medir(base, o);
    const problemas = problemasDeBase(m);
    if (problemas.length > 0) {
      // Una base con errores haría pasar por «rápido» lo que falla: no se escribe.
      await escribirTodo(["tiempos: NO se graba la base:", ...problemas.map((x) => `  ${x}`)].join("\n"));
      process.exitCode = 1;
      return;
    }
    const f = o.salida ?? RUTA_BASE_TIEMPOS;
    escribir(f, m);
    await escribirTodo(`tiempos: ${Object.keys(m.peticiones).length} peticiones en ${f} (carga ${JSON.stringify(m.carga)} → ${JSON.stringify(m.cargaAlAcabar)})`);
    return;
  }
  if (!existsSync(o.contra)) throw new Error(`no hay base en ${o.contra}: grábala antes con «grabar»`);
  const b = JSON.parse(readFileSync(o.contra, "utf8"));
  const baseFiltrada = { ...b, peticiones: Object.fromEntries(Object.entries(b.peticiones).filter(([id]) => o.coincide(id))) };
  const m = await medir(base, o);
  if (o.salida) escribir(o.salida, m);
  const { ok, filas } = evaluarPuerta(baseFiltrada, m, o);
  await escribirTodo([
    `base: ${o.contra} (${b.fecha}, sha ${b.sha}, carga ${JSON.stringify(b.carga)}); ahora: carga ${JSON.stringify(m.carga)}`,
    ...textoPuerta(filas, o),
  ].join("\n"));
  if (!ok) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`tiempos: ${e.message}`);
    process.exitCode = 1;
  });
}
