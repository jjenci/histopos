/**
 * Solo para tests: las columnas planas de antes de la fase 4 (D6c) ↔ las celdas de una fila
 * (`Fila.valores`, `lib/core/fila.ts`). Los fixtures y las aserciones de antes se escriben y se
 * leen en columnas (`indicadores`, `indicadoresProcedencia`, `indicadoresFuente`,
 * `indicadoresPorFuente`, `licencias`, todas por ranura), y aquí se trasponen, campo a campo y con
 * el mismo orden de valores, para que cada aserción conserve su fuerza.
 *
 * No lee ni escribe `valores` a mano: va por `celdasDeFila` y `EditorValores`, como la app.
 */
import {
  EditorValores, celdasDeFila, claveDeRanura, conValores, ranuraDeClave, type Celda, type Fila, type ValoresFila,
} from "@/lib/core/fila";
import type { FlagsLicencia } from "@/lib/core/licencias";
import type { Procedencia } from "@/lib/core/procedencia";
import { desdeFilaPlana, type BloqueElectoral } from "@/lib/dominios/electoral/tipos";

/** Las columnas planas de una fila, por ranura (claveEfectiva u operando de fórmula). */
export interface ColumnasPlanas {
  indicadores?: Record<string, number>;
  indicadoresProcedencia?: Record<string, Procedencia>;
  indicadoresFuente?: Record<string, string>;
  indicadoresPorFuente?: Record<string, Record<string, number>>;
  licencias?: Record<string, FlagsLicencia>;
}

const NOMBRES = [
  "indicadores", "indicadoresProcedencia", "indicadoresFuente", "indicadoresPorFuente", "licencias",
] as const satisfies readonly (keyof ColumnasPlanas)[];

/**
 * Las columnas de una fila leídas de sus celdas: cada una, ausente si no tiene nada (como las
 * escribía la app). Los valores, en el orden de sus celdas.
 */
export function columnas(f: ValoresFila): ColumnasPlanas;
export function columnas(f: ValoresFila | null | undefined): ColumnasPlanas | undefined;
export function columnas(f: ValoresFila | null | undefined): ColumnasPlanas | undefined {
  if (f == null) return undefined;
  const out: { -readonly [K in keyof ColumnasPlanas]: Record<string, unknown> } = {};
  const poner = (col: keyof ColumnasPlanas, ranura: string, v: unknown) => {
    if (v !== undefined) (out[col] ??= {})[ranura] = v;
  };
  for (const [clave, c] of celdasDeFila(f)) {
    const ranura = ranuraDeClave(clave);
    if (ranura === null) continue;
    poner("indicadores", ranura, c.v === null ? undefined : c.v);
    poner("indicadoresProcedencia", ranura, c.origen);
    poner("indicadoresFuente", ranura, c.fuente);
    poner("indicadoresPorFuente", ranura, c.porFuente);
    poner("licencias", ranura, c.licencia);
  }
  return out as ColumnasPlanas;
}

/** Las celdas que dicen unas columnas: primero las de los valores, en su orden. */
export function celdasDeColumnas(cols: ColumnasPlanas): EditorValores {
  const editor = new EditorValores(undefined);
  const ranuras = new Set<string>();
  for (const col of NOMBRES) for (const r of Object.keys(cols[col] ?? {})) ranuras.add(r);
  for (const r of ranuras) {
    const celda: Celda = {
      v: cols.indicadores?.[r] ?? null,
      origen: cols.indicadoresProcedencia?.[r],
      fuente: cols.indicadoresFuente?.[r],
      porFuente: cols.indicadoresPorFuente?.[r],
      licencia: cols.licencias?.[r],
    };
    editor.poner(claveDeRanura(r), celda);
  }
  return editor;
}

/** Sin las columnas de antes: las de los valores (a celdas) y las del bloque electoral (a su ranura, fase 5, P6d). */
type SinColumnas<T> = Omit<T, keyof ColumnasPlanas | keyof BloqueElectoral>;

/**
 * Un fixture escrito en columnas, a celdas. Como un spread de antes: las columnas que trae `o`
 * sustituyen ENTERAS a las que ya tuviera por sus celdas (`{ ...fila, indicadores: {…} }` deja la
 * procedencia de `fila` y cambia todos sus valores). Las columnas del bloque electoral (`partidos`,
 * `ganador`…), a su ranura (`desdeFilaPlana`).
 */
export function conColumnas<T extends object>(o: T): SinColumnas<T> & Pick<Fila, "valores"> {
  const plano = o as T & ColumnasPlanas & Partial<Fila>;
  const previas = celdasDeFila(plano).length > 0 ? columnas(plano) : {};
  const cols: ColumnasPlanas = { ...previas };
  let alguna = false;
  const resto = { ...o } as Record<string, unknown>;
  for (const col of NOMBRES) {
    if (!(col in resto)) continue;
    alguna = true;
    (cols as Record<string, unknown>)[col] = resto[col];
    delete resto[col];
  }
  if (!alguna) return desdeFilaPlana(o as unknown as Fila) as unknown as SinColumnas<T> & Pick<Fila, "valores">;
  // Sin celdas previas: el resto no trae `valores` (o los trae vacíos) y se escriben de cero.
  return desdeFilaPlana(conValores(resto as ValoresFila, celdasDeColumnas(cols).valores()) as unknown as Fila) as unknown as
    SinColumnas<T> & Pick<Fila, "valores">;
}

/** Una fila con sus columnas a la vista (para comparar filas enteras con `toEqual`). */
export function plana<T extends Fila>(f: T): Omit<T, "valores"> & ColumnasPlanas {
  return { ...conValores(f, undefined), ...columnas(f) };
}
