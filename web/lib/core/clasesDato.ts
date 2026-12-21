// ─────────────────────────────────────────────────────────────────────────────
// Clases de un dato: la versión de «Clasificar» para el dominio de DATOS.
//
// Con una elección, clasificar es agrupar partidos en bloques. Con un indicador no
// hay partidos: lo que se clasifica es el VALOR de cada ubicación, en tramos con
// etiqueta y color («renta baja / media / alta»). Es el «classify» de cualquier GIS:
// la coropleta continua se sustituye por clases discretas que se pueden leer, nombrar
// y comparar, y de ahí volcarse a grupos de ubicaciones.
//
// Funciones puras sobre el modelo; el estado vive en `clasesDatoSlice` y se guarda
// en el escenario (workspace) como cualquier otra parte del análisis.
// ─────────────────────────────────────────────────────────────────────────────

import type { QueryMetric } from "@/lib/store/types";
import type { Fila } from "./fila";
import { catalogo, claveMedida } from "./medida";
import { PASOS_RAMPA, RAMPA_SECUENCIAL, colorDePaso, pasosDeClases } from "@/lib/map/rampas";
import { t, type Locale } from "@/lib/i18n";

export interface ClaseDato {
  id: string;
  label: string;
  /** Color fijo de la clase. Si hay `paso`, es solo la reserva (el del tema claro). */
  color: string;
  /**
   * Paso de la rampa secuencial (1…9, fraccionario con más de nueve clases) del que sale el
   * color: se resuelve con la rampa del TEMA vigente (`colorDeClase`), así que una clase
   * generada se ve bien en claro y en oscuro. Sin él manda `color`: es lo que queda cuando
   * el usuario elige un color a mano. Opcional y aditivo: un escenario guardado sin él se
   * pinta como siempre y no cambia el schema.
   */
  paso?: number;
  /** Límite superior INCLUSIVO del tramo; `null` = sin límite (todo lo que sobra). */
  hasta: number | null;
}

export interface ClasificacionDato {
  id: string;
  label: string;
  /** La clave del dato al que se aplica (`claveClases`): la efectiva de un indicador. */
  clave: string;
  clases: ClaseDato[];
}

/**
 * La clave con que una clasificación se pega a su dato, para cualquier medida NUMÉRICA: la de
 * su valor en la fila si se guarda en ella (`DescriptorMedida.ranura`: la clave efectiva de un
 * indicador, la de siempre) o, si se calcula al leer, su identidad (`claveMedida`: `fx:<id>`,
 * `pct_votos:PSOE`). `null` si no se clasifica: una medida de texto (el ganador) o una que el
 * catálogo no describe.
 */
export function claveClases(m: QueryMetric): string | null {
  const d = catalogo().medida(m.kind);
  const tipo = d ? (d.tipoDe?.(m) ?? d.tipo) : null;
  if (!d || tipo === "texto" || tipo === "categoria") return null;
  return d.ranura?.(m) ?? claveMedida(m);
}

export type MetodoClases = "iguales" | "cuantiles";

/**
 * El color con que se pinta una clase: el de su `paso` en la rampa `pasos` (los `--seq-*`
 * vigentes) si lo tiene, o su `color` fijo. Sin `pasos`, el `color` guardado.
 */
export function colorDeClase(clase: Pick<ClaseDato, "color" | "paso">, pasos?: readonly string[]): string {
  return pasos && esPaso(clase.paso) ? colorDePaso(clase.paso, pasos) : clase.color;
}

function esPaso(p: unknown): p is number {
  return typeof p === "number" && Number.isFinite(p) && p >= 1 && p <= PASOS_RAMPA;
}

/** Colores de `n` clases: los pasos de `pasosDeClases(n)` en la rampa `pasos` (por defecto, la del tema claro). */
export function coloresParaClases(n: number, pasos: readonly string[] = RAMPA_SECUENCIAL.claro): string[] {
  return pasosDeClases(n).map((p) => colorDePaso(p, pasos));
}

let contador = 0;
export function idClase(): string {
  contador += 1;
  return `c${Date.now().toString(36)}${contador.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Las clases en el orden en que se evalúan: por límite superior ascendente, y las
 * abiertas (`hasta: null`) al final. Se ordena al EVALUAR, no al guardar: así el
 * usuario puede escribir un límite sin que la fila se le mueva bajo el cursor.
 */
export function clasesOrdenadas(clases: readonly ClaseDato[]): ClaseDato[] {
  return [...clases].sort((a, b) => {
    if (a.hasta === null) return b.hasta === null ? 0 : 1;
    if (b.hasta === null) return -1;
    return a.hasta - b.hasta;
  });
}

/** La clase a la que pertenece un valor: la primera cuyo límite no se supera. */
export function claseDe(valor: number | string | null | undefined, clases: readonly ClaseDato[]): ClaseDato | null {
  if (typeof valor !== "number" || !Number.isFinite(valor)) return null;
  for (const c of clasesOrdenadas(clases)) {
    if (c.hasta === null || valor <= c.hasta) return c;
  }
  return null;
}

/** Límite inferior (exclusivo) de cada clase, derivado del anterior: `[desde, hasta]`. */
export function tramosDe(clases: readonly ClaseDato[]): Array<{ clase: ClaseDato; desde: number | null; hasta: number | null }> {
  let desde: number | null = null;
  return clasesOrdenadas(clases).map((clase) => {
    const tramo = { clase, desde, hasta: clase.hasta };
    desde = clase.hasta;
    return tramo;
  });
}

/** Rótulo legible de un tramo: «≤ 10», «10 – 20», «> 20». */
export function rotuloTramo(
  desde: number | null,
  hasta: number | null,
  fmt: (n: number) => string,
  locale: Locale = "es",
): string {
  if (desde === null && hasta === null) return t("nucleo.clases.todo", undefined, locale);
  if (desde === null) return `≤ ${fmt(hasta as number)}`;
  if (hasta === null) return `> ${fmt(desde)}`;
  return `${fmt(desde)} – ${fmt(hasta)}`;
}

/** Cuantil `q` (0..1) de valores YA ordenados, interpolando. */
function cuantil(ordenados: readonly number[], q: number): number {
  if (ordenados.length === 0) return NaN;
  const pos = (ordenados.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return ordenados[lo];
  return ordenados[lo] + (ordenados[hi] - ordenados[lo]) * (pos - lo);
}

/** Redondea un límite a una cifra «legible» (3 cifras significativas). */
export function redondearLimite(x: number): number {
  if (x === 0 || !Number.isFinite(x)) return x;
  const magnitud = Math.pow(10, Math.floor(Math.log10(Math.abs(x))) - 2);
  return Math.round(x / magnitud) * magnitud;
}

/**
 * Genera `n` clases a partir de los valores que se ven: con `iguales`, tramos de la
 * misma anchura entre el mínimo y el máximo; con `cuantiles`, tramos con el mismo
 * número de ubicaciones. La última clase queda abierta (`hasta: null`) para que un
 * valor por encima del máximo visto (otro año, otra ubicación) no se quede sin clase.
 * Sin valores, devuelve `n` clases abiertas por arriba con límites a 0.
 */
export function generarClases(
  valores: readonly number[],
  n: number,
  metodo: MetodoClases,
  locale: Locale = "es",
): ClaseDato[] {
  const k = Math.max(1, Math.min(12, Math.floor(n)));
  const pasos = pasosDeClases(k);
  const limpios = valores.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const limites: Array<number | null> = [];
  if (limpios.length === 0) {
    for (let i = 0; i < k - 1; i++) limites.push(0);
  } else if (metodo === "iguales") {
    const min = limpios[0];
    const max = limpios[limpios.length - 1];
    for (let i = 1; i < k; i++) limites.push(redondearLimite(min + ((max - min) * i) / k));
  } else {
    for (let i = 1; i < k; i++) limites.push(redondearLimite(cuantil(limpios, i / k)));
  }
  limites.push(null);
  return limites.map((hasta, i) => ({
    id: idClase(),
    label: t("nucleo.clases.clase", { n: i + 1 }, locale),
    color: colorDePaso(pasos[i], RAMPA_SECUENCIAL.claro),
    paso: pasos[i],
    hasta,
  }));
}

/** Cuántas ubicaciones caen en cada clase (por id de clase). */
export function contarPorClase(
  valores: readonly (number | string | null | undefined)[],
  clases: readonly ClaseDato[],
): Map<string, number> {
  const out = new Map<string, number>(clases.map((c) => [c.id, 0]));
  for (const v of valores) {
    const c = claseDe(v, clases);
    if (c) out.set(c.id, (out.get(c.id) ?? 0) + 1);
  }
  return out;
}

/**
 * Colores del mapa por clase: lo que `MapCanvas` pasa como override en lugar del
 * gradiente, con cada clase resuelta en la rampa del tema (`pasos`, ver `colorDeClase`).
 * Una ubicación sin valor, o cuyo valor no cae en ninguna clase, se queda fuera (sin
 * relleno), igual que sin dato.
 */
export function coloresPorClase<T extends Fila>(
  items: readonly T[],
  valorDe: (item: T) => number | string | null,
  clases: readonly ClaseDato[],
  pasos?: readonly string[],
): Array<{ clave: string; color: string }> {
  const ordenadas = clasesOrdenadas(clases);
  const colores = new Map(ordenadas.map((c) => [c.id, colorDeClase(c, pasos)]));
  const out: Array<{ clave: string; color: string }> = [];
  for (const item of items) {
    const v = valorDe(item);
    if (typeof v !== "number") continue;
    const c = claseDe(v, ordenadas);
    if (c) out.push({ clave: item.clave, color: colores.get(c.id) ?? c.color });
  }
  return out;
}

// ─── Saneado (lo que llega del escenario guardado o del navegador) ────────────

function esClase(x: unknown): x is ClaseDato {
  if (!x || typeof x !== "object") return false;
  const c = x as Partial<ClaseDato>;
  return (
    typeof c.id === "string" &&
    typeof c.label === "string" &&
    typeof c.color === "string" &&
    (c.hasta === null || (typeof c.hasta === "number" && Number.isFinite(c.hasta)))
  );
}

/** Una clasificación de dato bien formada; lo demás se descarta al cargar. */
export function esClasificacionDato(x: unknown): x is ClasificacionDato {
  if (!x || typeof x !== "object") return false;
  const c = x as Partial<ClasificacionDato>;
  return (
    typeof c.id === "string" &&
    typeof c.label === "string" &&
    typeof c.clave === "string" &&
    c.clave.length > 0 &&
    Array.isArray(c.clases) &&
    c.clases.every(esClase)
  );
}

/** Una clase sin un `paso` que no sea un paso de la rampa: se queda con su `color`. */
function sanearClase(c: ClaseDato): ClaseDato {
  if (c.paso === undefined || esPaso(c.paso)) return c;
  const resto = { ...c };
  delete resto.paso;
  return resto;
}

/**
 * Filtra una lista cruda dejando solo las clasificaciones bien formadas. El `paso` de cada
 * clase viaja tal cual; uno roto se quita y la clase se pinta con su `color`.
 */
export function sanearClasificacionesDato(xs: unknown): ClasificacionDato[] {
  if (!Array.isArray(xs)) return [];
  return xs
    .filter(esClasificacionDato)
    .map((c) => (c.clases.every((k) => k.paso === undefined || esPaso(k.paso)) ? c : { ...c, clases: c.clases.map(sanearClase) }));
}
