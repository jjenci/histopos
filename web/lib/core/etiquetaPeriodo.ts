// ─────────────────────────────────────────────────────────────────────────────
// LA GRAMÁTICA DE LAS ETIQUETAS DE PERIODO (generalización, fase 4, D11b; ING-42 en la app). El ÚNICO
// sitio que lee el texto de una etiqueta (`2024`, `2024-S1`, `2024-T2`, `2024-M06`, `2024-06-03`, `-500`):
// lo comparten servidor y cliente, y un trinquete (`etiquetaPeriodoUnica.test.ts`) falla si otro fichero
// analiza una etiqueta con expresiones regulares o cortando el texto.
//
// Lo que se sabe de un periodo TIPADO no se saca de aquí: el año, el primer día y la frecuencia los dice
// el servidor (`PeriodoServido` de `/api/datos`; `fechas` y `frecuencia` del catálogo, `lib/datos/
// periodos.ts`; los años de cada lista de periodos del catálogo, `IndicadorNivel.anios`). Esto queda para
// las etiquetas que solo existen como TEXTO: la que guarda el estado (`dato.periodo`) o trae una URL
// antigua (`t=2020-M06`), la que llega en `periodo=` a la ruta vieja, y el intervalo de días de una
// etiqueta con su frecuencia (`intervaloDePeriodo`, `lib/core/tiempo.ts`).
//
// Puro: sin React, sin BD, sin nombres de nada. Solo importa tipos.
// ─────────────────────────────────────────────────────────────────────────────

import type { Frecuencia } from "./tiempo";

/** Un año a secas, con signo y de una a cuatro cifras (`2024`, `730`, `-500`). */
const RE_ANIO = /^(-?\d{1,4})$/;
/** Un año delante de todo lo demás: el corte de cualquier etiqueta nuestra. */
const RE_ANIO_DELANTE = /^(-?\d{1,4})(?:$|-)/;
/** Un semestre, un trimestre o un mes: `2024-S1`, `2024-T2`, `2024-M06`. */
const RE_SUB = /^(-?\d{1,4})-([SMT])(\d{1,2})$/;
/** Un día (de una serie diaria o semanal): `2024-06-03`, año con cuatro cifras y signo. */
const RE_DIA = /^-?\d{4}-\d{2}-\d{2}$/;

const FRECUENCIA_DE: Readonly<Record<string, "semestral" | "trimestral" | "mensual">> = {
  S: "semestral",
  T: "trimestral",
  M: "mensual",
};

/**
 * El año de una etiqueta: todas las que publica la ingesta empiezan por él (`2024`, `2024-M06`,
 * `2024-T2`, `2024-S1`, `2024-06-30`); Maddison baja hasta el año `1`, y los años antes de Cristo
 * van con signo (`-500`). `null` si no es de las nuestras.
 */
export function anioDeEtiqueta(periodo: string | null | undefined): number | null {
  const m = RE_ANIO_DELANTE.exec(periodo ?? "");
  return m ? parseInt(m[1]!, 10) : null;
}

/** ¿La etiqueta es un año a secas (y no un mes, trimestre o día de ese año)? */
export function esEtiquetaDeAnio(periodo: string | null | undefined): boolean {
  return RE_ANIO.test(periodo ?? "");
}

/** El año de una etiqueta anual (`Number` del texto entero), o `null` si no es un año a secas. */
export function anioDeEtiquetaAnual(periodo: string): number | null {
  const m = RE_ANIO.exec(periodo);
  return m ? Number(m[1]) : null;
}

/** Las partes de un semestre, trimestre o mes: su año, su frecuencia, su número y sus cifras. */
export interface EtiquetaSubanual {
  anio: number;
  frecuencia: "semestral" | "trimestral" | "mensual";
  n: number;
  /** Cuántas cifras lleva el número (`M06`: 2; `T2`: 1). */
  cifras: number;
}

/** Lee un semestre, un trimestre o un mes (`2024-S1`, `2024-T2`, `2024-M06`); `null` si no lo es. */
export function etiquetaSubanual(periodo: string): EtiquetaSubanual | null {
  const m = RE_SUB.exec(periodo);
  if (!m) return null;
  return { anio: Number(m[1]), frecuencia: FRECUENCIA_DE[m[2]!]!, n: Number(m[3]), cifras: m[3]!.length };
}

/** ¿Tiene la etiqueta la forma de un día (`2024-06-03`)? Si el día existe lo dice `lib/core/tiempo.ts`. */
export function esEtiquetaDeDia(periodo: string): boolean {
  return RE_DIA.test(periodo);
}

/**
 * La clave con que se ORDENA una etiqueta que solo se tiene como texto: el número con que empieza
 * (`parseInt`), o `null`. Es la regla de siempre de las listas de periodos (el año manda; como texto,
 * `999` iría tras `2022`). Las listas del catálogo ya traen su año (`IndicadorNivel.anios`): esto es
 * la reserva para un catálogo que no los trae.
 */
export function anioParaOrdenar(periodo: string): number | null {
  const n = parseInt(periodo, 10);
  return Number.isNaN(n) ? null : n;
}

/** Un periodo con su año (el que dice el servidor; `null` si no lo tiene). */
export interface EtiquetaConAnio {
  periodo: string;
  anio: number | null;
}

/**
 * Orden temporal de periodos con su año: el AÑO manda; a igual año (o sin año), la etiqueta como
 * texto (`localeCompare`). Sin repetidos (entra la primera vez que aparece cada etiqueta).
 */
export function ordenarConAnio(periodos: Iterable<EtiquetaConAnio>): string[] {
  const vistos = new Map<string, number | null>();
  for (const p of periodos) if (!vistos.has(p.periodo)) vistos.set(p.periodo, p.anio);
  return [...vistos.keys()].sort((a, b) => {
    const ya = vistos.get(a)!, yb = vistos.get(b)!;
    if (ya !== null && yb !== null && ya !== yb) return ya - yb;
    return a.localeCompare(b);
  });
}

/** Las partes de una etiqueta para rotularla corta (`lib/core/serie.ts`: `etiquetaPeriodoEn`). */
export type PartesRotulo =
  | { tipo: "mes"; anio: string; mes: string }
  | { tipo: "trimestre"; anio: string; n: string }
  | { tipo: "semestre"; anio: string; n: string }
  | { tipo: "dia"; anio: string; mes: string; dia: string };

/**
 * Las partes de una etiqueta de año con cuatro cifras y sin signo, para el rótulo corto del eje X;
 * `null` si es un año o algo que se rotula tal cual.
 */
export function partesParaRotulo(p: string): PartesRotulo | null {
  const m = /^(\d{4})-M(\d{2})$/.exec(p);
  if (m) return { tipo: "mes", anio: m[1]!, mes: m[2]! };
  const tri = /^(\d{4})-T(\d)$/.exec(p);
  if (tri) return { tipo: "trimestre", anio: tri[1]!, n: tri[2]! };
  const sem = /^(\d{4})-S(\d)$/.exec(p);
  if (sem) return { tipo: "semestre", anio: sem[1]!, n: sem[2]! };
  const dia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p);
  if (dia) return { tipo: "dia", anio: dia[1]!, mes: dia[2]!, dia: dia[3]! };
  return null;
}

/** Frecuencias de dentro del año, para quien comprueba si una etiqueta es de alguna. */
export const FRECUENCIAS_SUBANUALES: readonly Frecuencia[] = ["semestral", "trimestral", "mensual"];
