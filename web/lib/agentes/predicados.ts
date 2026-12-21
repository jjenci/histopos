// Fragmentos SQL compartidos por la lista y las facetas. Cada eje del filtro se
// traduce UNA vez aquí para que la lista, los conteos de la ficha y cada faceta
// no puedan discrepar en qué significa «1900».

import type postgres from "postgres";
import { sql } from "@/lib/db";
import { limiteDePagina } from "@/lib/ingesta/sqlBuilder";
import { rangoFechas, type FiltrosAgentes } from "./filtros";

export type Fragmento = postgres.PendingQuery<postgres.Row[]>;

export const NADA = sql``;

/** `[desde-01-01, (hasta+1)-01-01)`; un extremo nulo deja el rango abierto. */
export function rango(f: FiltrosAgentes): Fragmento {
  const { desde, hasta } = rangoFechas(f);
  return sql`daterange(${desde}::date, ${hasta}::date, '[)')`;
}

export function hayTiempo(f: FiltrosAgentes): boolean {
  return f.desde !== null || f.hasta !== null;
}

/** Solapamiento de vigencia con el intervalo pedido (nunca igualdad). `col` es
 *  un identificador ya verificado, no viene del cliente. */
export function solapa(col: string, f: FiltrosAgentes): Fragmento {
  return hayTiempo(f) ? sql`AND ${sql.unsafe(col)} && ${rango(f)}` : NADA;
}

/** Un año entre `desde` y `hasta` (observaciones). */
export function anyoEntre(col: string, f: FiltrosAgentes): Fragmento {
  const partes: Fragmento[] = [];
  if (f.desde !== null) partes.push(sql`AND ${sql.unsafe(col)} >= ${f.desde}`);
  if (f.hasta !== null) partes.push(sql`AND ${sql.unsafe(col)} <= ${f.hasta}`);
  return partes.length === 0 ? NADA : partes.reduce((a, b) => sql`${a} ${b}`);
}

/** Dos columnas de rango de años [desde, hasta] que se solapen con el pedido. */
export function anyosSolapan(colDesde: string, colHasta: string, f: FiltrosAgentes): Fragmento {
  const partes: Fragmento[] = [];
  if (f.desde !== null) partes.push(sql`AND ${sql.unsafe(colHasta)} >= ${f.desde}`);
  if (f.hasta !== null) partes.push(sql`AND ${sql.unsafe(colDesde)} <= ${f.hasta}`);
  return partes.length === 0 ? NADA : partes.reduce((a, b) => sql`${a} ${b}`);
}

export function igual(col: string, v: string | null): Fragmento {
  return v === null ? NADA : sql`AND ${sql.unsafe(col)} = ${v}`;
}

/**
 * Tamaño de página: el de `/api/ingesta` (`limiteDePagina`), entero y acotado a
 * [1, LIMITE_MAXIMO]. Un valor que no es un número (`?limite=abc`) es un 400
 * (`MetamodeloError`), no un `NaN` que acababa en el `LIMIT` de Postgres como 500.
 */
export function limite(n: number | undefined): number {
  return limiteDePagina(n);
}

/** `daterange` → texto legible para la UI (`[1833-01-01,1978-12-31)` tal cual). */
export function rangoATexto(v: unknown): string | null {
  return v == null ? null : String(v);
}
