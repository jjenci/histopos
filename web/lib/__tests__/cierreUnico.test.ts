/**
 * Un solo cierre de agregación (fase 4, D1b): `combinarRollup`, `agregarValores` y `agregar()`
 * cierran con la regla única (`lib/core/agregacion.ts`) y no cambia ni una cifra.
 *
 * Cruce antes/después: las tres funciones del commit base, copiadas sin tocar
 * (`fixtures/agregacionAntes.ts`), frente a las de hoy, con entradas generadas con semilla fija.
 * «Ni una cifra» es literal: cada número se compara con `Object.is` (bit a bit, con `-0` y `NaN`) y
 * el resultado tiene que tener la misma forma, con las claves en el mismo orden (también la
 * procedencia con su `nHijos`, la licencia, la fuente y la base de las ranuras de `agregar()`).
 *
 * Las entradas cubren todas las reglas que sirve la BD (`fixtures/metaDato.json`: suma, media
 * ponderada por población y por PIB con su expresión, reglas por expresión, `no_agregable` y un
 * código sin regla), las claves con expresión y con ranura de fórmula, y los casos raros: sin peso,
 * peso cero, peso negativo, todo nulo, un solo miembro, miembros repetidos, miembros
 * reconstruidos y repartidos (lo observado junto a lo reconstruido), licencias que no dejan
 * derivar, `NaN`, `±Infinity`, `null`, desbordamientos y, en el servidor, filas con `scnt` 0.
 */
import { describe, expect, it } from "vitest";
import { agregarValores, clavesDePeso, type CoberturaAgregado } from "@/lib/core/agregado";
import { agregar } from "@/lib/core/ambito";
import type { Dimensiones } from "@/lib/core/claveIndicador";
import type { Fila } from "@/lib/core/fila";
import { indicadorAgg } from "@/lib/core/indicadores";
import type { FlagsLicencia } from "@/lib/core/licencias";
import type { Procedencia } from "@/lib/core/procedencia";
import { combinarRollup } from "@/lib/core/rollup";
import type { ObservacionRollup } from "@/lib/types";
import { agregarAntes, agregarValoresAntes, combinarRollupAntes } from "./fixtures/agregacionAntes";
import meta from "./fixtures/metaDato.json";
import { type ColumnasPlanas, columnas, conColumnas } from "@/lib/__tests__/_columnas";

const CASOS = 20_000;

// ─── Generador con semilla ───────────────────────────────────────────────────

/** mulberry32: el mismo flujo en cada ejecución. */
function generador(semilla: number) {
  let a = semilla >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const entero = (n: number) => Math.floor(r() * n);
  const de = <T>(xs: readonly T[]): T => xs[entero(xs.length)]!;
  const p = (prob: number) => r() < prob;
  return { r, entero, de, p };
}
type Gen = ReturnType<typeof generador>;

// ─── Universo de claves: las reglas de la BD ─────────────────────────────────

type Meta = {
  indicadores: Record<string, { regla?: { agregacion?: string } }>;
  expresiones: { indicador: string; cuando: Record<string, string> }[];
};
const META = meta as unknown as Meta;
const POR_REGLA = new Map<string, string[]>();
for (const [cod, m] of Object.entries(META.indicadores)) {
  const r = m.regla?.agregacion ?? "sin_regla";
  (POR_REGLA.get(r) ?? POR_REGLA.set(r, []).get(r)!).push(cod);
}
const conExpresion = (cod: string, dims: Record<string, string>) =>
  `${cod}#${Object.entries(dims).map(([k, v]) => `${k}=${v}`).join(",")}`;
/** Claves por expresión con regla propia (`expresiones` del registro). */
const CLAVES_EXPRESION = META.expresiones.map((e) => conExpresion(e.indicador, e.cuando));
const DIMS_EXPRESION: Dimensiones[] = META.expresiones.map((e) => e.cuando);
const SIN_REGLA = "codigo_que_no_existe";

/** Una clave de valor: un código de cada regla, con expresión o con ranura de fórmula. */
function claveDeValor(g: Gen): string {
  const t = g.r();
  let cod: string;
  if (t < 0.3) cod = g.de(POR_REGLA.get("media_ponderada")!);
  else if (t < 0.55) cod = g.de(POR_REGLA.get("suma")!);
  else if (t < 0.7) cod = g.de(POR_REGLA.get("no_agregable")!);
  else if (t < 0.85) cod = g.de(CLAVES_EXPRESION);
  else if (t < 0.9) cod = SIN_REGLA;
  else cod = g.de(["esperanza_vida", "poblacion", "pib", "renta", "deuda_pde_pib"]);
  if (g.p(0.1)) cod = `${cod}~r${g.entero(3)}`; // ranura de fórmula
  return cod;
}

// ─── Valores ─────────────────────────────────────────────────────────────────

const RAROS: unknown[] = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, null, undefined, 1e308, -1e308];

function valor(g: Gen, raros: boolean): number {
  const t = g.r();
  if (raros && t < 0.04) return g.de(RAROS) as number;
  if (t < 0.25) return g.entero(2_000_000) - 1000;
  if (t < 0.5) return g.r() * 1e6;
  if (t < 0.6) return g.de([0, -0, 0.1, 0.2, 0.7, 1e-9, 3.3, -2.5]);
  if (t < 0.7) return g.r() * 1e15;
  if (t < 0.8) return (g.r() - 0.5) * 200;
  return Math.round(g.r() * 1e4) / 100;
}

function peso(g: Gen, raros: boolean): number | undefined {
  const t = g.r();
  if (t < 0.15) return undefined;                 // sin peso
  if (t < 0.22) return 0;                         // peso cero
  if (t < 0.27) return -g.r() * 1000;             // peso negativo
  if (raros && t < 0.3) return g.de(RAROS) as number;
  if (t < 0.6) return g.entero(10_000_000);
  return g.r() * 1e6;
}

const LIC_PERMISIVA: FlagsLicencia = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" };
const LIC_SIN_DERIVAR: FlagsLicencia = { redistribuible: true, derivable: false, comercial: true, copyleft: false, clasificacion: "manual" };
const LIC_DESCONOCIDA: FlagsLicencia = { redistribuible: null, derivable: null, comercial: null, copyleft: null, clasificacion: null };

function procedencia(g: Gen): Procedencia | undefined {
  const t = g.r();
  if (t < 0.55) return undefined;
  if (t < 0.65) return { tipo: "observado" };
  if (t < 0.85) {
    return {
      tipo: "reconstruido", nivelOrigen: g.de(["municipio", "provincia", null]), nHijos: g.entero(5), nHijosTotal: 5,
      ...(g.p(0.7) ? { coberturaPeso: g.de([g.r(), 1, 0, 0.5, 2 / 3]) } : {}),
    };
  }
  if (t < 0.95) return { tipo: "repartido", metodo: "area", cobertura: g.de([g.r(), 1, 0, 0.25]), nOrigenes: 1 + g.entero(3) };
  return { tipo: "bloqueado", motivo: "licencia", flag: "derivable" } as Procedencia;
}

let siguienteId = 1;

/** Un miembro con valores para algunas claves y, a veces, sus pesos, procedencias, licencias y fuentes. */
function miembro(g: Gen, claves: readonly string[], raros: boolean): Fila {
  const id = siguienteId++;
  const f: Fila = { id, clave: `M${id}`, nombre: `M${id}` };
  if (g.p(0.05)) return f; // sin indicadores
  const indicadores: Record<string, number> = {};
  const procs: Record<string, Procedencia> = {};
  const lics: Record<string, FlagsLicencia> = {};
  const fuentes: Record<string, string> = {};
  for (const c of claves) {
    if (g.p(0.8)) indicadores[c] = valor(g, raros);
    for (const k of clavesDePeso(c)) {
      const w = peso(g, raros);
      if (w !== undefined && indicadores[k] === undefined) indicadores[k] = w;
    }
    if (g.p(0.35)) { const p = procedencia(g); if (p) procs[c] = p; }
    if (g.p(0.08)) lics[c] = g.de([LIC_PERMISIVA, LIC_SIN_DERIVAR, LIC_DESCONOCIDA]);
    if (g.p(0.3)) fuentes[c] = g.de(["ine", "eurostat", "banco_mundial"]);
  }
  // Se generan en columnas, como antes, y se trasponen a celdas (`_columnas.ts`).
  const cols: ColumnasPlanas = {};
  if (Object.keys(indicadores).length > 0 || g.p(0.5)) cols.indicadores = indicadores;
  if (Object.keys(procs).length > 0) cols.indicadoresProcedencia = procs;
  if (Object.keys(lics).length > 0) cols.licencias = lics;
  if (Object.keys(fuentes).length > 0) cols.indicadoresFuente = fuentes;
  return conColumnas({ ...f, ...cols });
}

/** Unos miembros: de 0 a 9, a veces con alguno repetido (el mismo objeto dos veces). */
function miembros(g: Gen, raros: boolean, minimo = 0): Fila[] {
  const n = minimo + g.entero(g.p(0.2) ? 2 : 9);
  const claves = Array.from({ length: 1 + g.entero(4) }, () => claveDeValor(g));
  const out: Fila[] = [];
  for (let i = 0; i < n; i++) {
    out.push(i > 0 && g.p(0.07) ? g.de(out) : miembro(g, claves, raros));
  }
  // Un miembro que es a su vez un agregado (lo observado junto a lo reconstruido).
  if (out.length > 0 && g.p(0.2)) {
    const hijas = Array.from({ length: 1 + g.entero(4) }, () => miembro(g, claves, raros));
    const id = siguienteId++;
    out.push({ id, clave: `A${id}`, nombre: `A${id}`, ...agregarValoresAntes(hijas, { nivelMiembros: "municipio", nMiembrosTotal: 5 }) });
  }
  return out;
}

function cobertura(g: Gen): CoberturaAgregado {
  const t = g.r();
  if (t < 0.3) return {};
  return {
    nivelMiembros: t < 0.4 ? null : g.de(["provincia", "municipio", "pais"]),
    ...(g.p(0.6) ? { nMiembrosTotal: g.entero(12) } : {}),
  };
}

// ─── Comparación bit a bit ───────────────────────────────────────────────────

/** La primera diferencia entre `a` y `b` (ruta y qué), o null si son iguales bit a bit y en forma. */
function diferencia(a: unknown, b: unknown, ruta = "$"): string | null {
  if (typeof a === "number" || typeof b === "number") {
    return typeof a === typeof b && Object.is(a, b) ? null : `${ruta}: ${String(a)} ≠ ${String(b)}`;
  }
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    return Object.is(a, b) ? null : `${ruta}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`;
  }
  if (a === b) return null;
  if (Array.isArray(a) !== Array.isArray(b)) return `${ruta}: array frente a objeto`;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.join("\u0000") !== kb.join("\u0000")) return `${ruta}: claves [${ka.join(",")}] ≠ [${kb.join(",")}]`;
  for (const k of ka) {
    const d = diferencia((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${ruta}.${k}`);
    if (d) return d;
  }
  const sa = Object.getOwnPropertySymbols(a);
  const sb = Object.getOwnPropertySymbols(b);
  if (sa.length !== sb.length) return `${ruta}: ${sa.length} símbolos ≠ ${sb.length}`;
  for (let i = 0; i < sa.length; i++) {
    if (sa[i] !== sb[i]) return `${ruta}: símbolo ${String(sa[i])} ≠ ${String(sb[i])}`;
    const d = diferencia(
      (a as Record<symbol, unknown>)[sa[i]!], (b as Record<symbol, unknown>)[sb[i]!], `${ruta}[${String(sa[i])}]`,
    );
    if (d) return d;
  }
  return null;
}

/** Cuenta lo que ha salido en las cifras, para saber que los casos raros se han ejercitado. */
function contarCifras(r: unknown, c: Record<string, number>) {
  const inds = columnas(r as Fila | null)?.indicadores;
  for (const v of Object.values(inds ?? {})) {
    if (Number.isNaN(v)) c.nan = (c.nan ?? 0) + 1;
    else if (!Number.isFinite(v)) c.infinito = (c.infinito ?? 0) + 1;
    else c.finitas = (c.finitas ?? 0) + 1;
  }
}

// ─── El cruce ────────────────────────────────────────────────────────────────

describe("cierre único: antes y después dan lo mismo, bit a bit", () => {
  it(`agregarValores: ${CASOS} conjuntos`, () => {
    const g = generador(0xd1b0001);
    const visto: Record<string, number> = {};
    const fallos: string[] = [];
    for (let i = 0; i < CASOS; i++) {
      const raros = g.p(0.3);
      const ms = miembros(g, raros);
      const opts = cobertura(g);
      // A veces el universo de la cobertura es más grande que los miembros (`agregadoConjunto`).
      const universo = g.p(0.15) ? [...ms, ...miembros(g, raros)] : ms;
      const antes = agregarValoresAntes(ms, opts, universo);
      const despues = agregarValores(ms, opts, universo);
      contarCifras(antes, visto);
      if (ms.length === 0) visto.vacios = (visto.vacios ?? 0) + 1;
      if (ms.length === 1) visto.uno = (visto.uno ?? 0) + 1;
      const d = diferencia(antes, despues);
      if (d && fallos.length < 5) fallos.push(`caso ${i}: ${d}`);
    }
    expect(fallos).toEqual([]);
    // Los casos raros han salido de verdad.
    expect(visto.nan).toBeGreaterThan(0);
    expect(visto.infinito).toBeGreaterThan(0);
    expect(visto.finitas).toBeGreaterThan(CASOS);
    expect(visto.vacios).toBeGreaterThan(0);
    expect(visto.uno).toBeGreaterThan(0);
  });

  it(`agregar(): ${CASOS} conjuntos`, () => {
    const g = generador(0xd1b0002);
    const fallos: string[] = [];
    let conRanuras = 0;
    for (let i = 0; i < CASOS; i++) {
      const ms = miembros(g, g.p(0.3), 1);
      const opts = { id: -1, clave: "G", nombre: "Grupo", ...cobertura(g) };
      const antes = agregarAntes(ms, opts);
      const despues = agregar(ms, opts);
      if (Object.getOwnPropertySymbols(antes ?? {}).length > 0) conRanuras++;
      const d = diferencia(antes, despues);
      if (d && fallos.length < 5) fallos.push(`caso ${i}: ${d}`);
    }
    expect(fallos).toEqual([]);
    expect(conRanuras).toBeGreaterThan(0);
    expect(agregar([], { id: -1, clave: "G", nombre: "G" })).toBe(agregarAntes([], { id: -1, clave: "G", nombre: "G" }));
  });

  it(`combinarRollup: ${CASOS} conjuntos de filas`, () => {
    const g = generador(0xd1b0003);
    const fallos: string[] = [];
    const visto: Record<string, number> = {};
    const numeroCualquiera = () =>
      g.p(0.15) ? (g.de([...RAROS.filter((x) => typeof x === "number"), 0, -0]) as number) : valor(g, false);
    for (let i = 0; i < CASOS; i++) {
      const cod = claveDeValor(g).split("~")[0]!.split("#")[0]!;
      const dims: Dimensiones | null | undefined = g.de([undefined, null, g.de(DIMS_EXPRESION)]);
      const regla = indicadorAgg(cod, dims).modo;
      visto[regla] = (visto[regla] ?? 0) + 1;
      const filas: ObservacionRollup[] = [];
      for (let n = g.entero(5); n > 0; n--) {
        let wnum: number, wden: number, snum: number, scnt: number;
        if (g.p(0.6)) {
          // Como las da el SQL: Σ v·w y Σ w de los que traen peso positivo, Σ v y n.
          wnum = 0; wden = 0; snum = 0; scnt = 0;
          for (let k = 1 + g.entero(6); k > 0; k--) {
            const v = valor(g, false);
            const w = peso(g, false);
            if (w !== undefined && w > 0) { wnum += v * w; wden += w; }
            snum += v; scnt += 1;
          }
        } else {
          // Cualquier cosa: también scnt 0, negativos, fracciones, NaN e infinitos.
          wnum = numeroCualquiera(); wden = g.p(0.3) ? 0 : numeroCualquiera(); snum = numeroCualquiera();
          scnt = g.de([0, 0, 1, 2, 7, -1, 0.5, Number.NaN]);
        }
        if (scnt === 0) visto.scnt0 = (visto.scnt0 ?? 0) + 1;
        filas.push({
          clave: `C${g.entero(100)}`,
          ...(g.p(0.5) ? { entidad_id: g.p(0.2) ? null : g.entero(1000) } : {}),
          wnum, wden, snum, scnt,
          nivel_origen: g.p(0.4) ? null : g.de(["municipio", "provincia"]),
          n_hijos: g.entero(10), n_hijos_total: g.entero(12),
          cobertura_peso: g.p(0.5) ? null : g.r(),
        });
      }
      const d = diferencia(combinarRollupAntes(cod, filas, dims), combinarRollup(cod, filas, dims));
      if (d && fallos.length < 5) fallos.push(`caso ${i} (${cod}): ${d}`);
    }
    expect(fallos).toEqual([]);
    expect(visto.suma).toBeGreaterThan(0);
    expect(visto.media_ponderada).toBeGreaterThan(0);
    expect(visto.no_agregable).toBeGreaterThan(0);
    expect(visto.scnt0).toBeGreaterThan(0);
  });
});
