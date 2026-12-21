// ─────────────────────────────────────────────────────────────────────────────
// Las vistas de detalle GUARDADAS (`analysis.saved_view`, tipo `frontera`) en su forma de BD
// (generalización, fase 7, NIV-70).
//
// El store guarda la frontera como la pinta el mapa: `expandidas` son unidades del nivel BASE por
// su código del mapa (`03` una provincia, `id:N` una unidad servida) o, si bajan desde una hija,
// `nivelHijo:codigo` (`claveProfunda`); `colapsadas`, unidades del nivel PADRE por su código
// oficial. Un código suelto (`03`) no dice de qué nivel es: guardado así, aplicado en otra vista
// se leía en otro espacio (`09` es Burgos entre las provincias y Cataluña entre las comunidades).
//
// Forma nueva (`v: 2`): cada miembro es la CLAVE de su ubicación (`lib/core/clave.ts`): el código
// suelto del nivel base se escribe `nivel:codigo` (`provincia:03`), el del padre
// `nivelPadre:codigo`; lo que ya es una clave (`id:N`, una expansión profunda `municipio:…`) y lo
// que no es una ubicación con clave (`VIR:…`, `FUS:…`, un nivel servido sin nombre de prefijo) va
// tal cual. Se guardan también los dos niveles.
//
// Forma vieja (sin `v`, 2 filas en la BD del PC, de pruebas de humo de junio): `{expandidas,
// colapsadas}` con códigos sueltos. Se LEE tal cual —el store recibe lo mismo que antes, así que
// pinta lo mismo— y no se migra; al volver a guardar sale la forma nueva.
//
// Puro: sin React. Lo usan `useSavedFronteras` (lectura) y `FronteraToolbar` (traducción antes de
// `setFrontera` y antes de guardar; el store no cambia).
// ─────────────────────────────────────────────────────────────────────────────

import { RE_CODIGO_CLAVE, RE_PREFIJO_CLAVE, leerClave } from "./clave";

/** Una frontera como la tiene el store: códigos del mapa del nivel que se mira. */
export interface FronteraStore {
  expandidas: string[];
  colapsadas: string[];
}

/** La forma vieja: códigos sueltos, sin nivel. */
export interface FronteraGuardadaVieja extends FronteraStore {
  v?: undefined;
}

/** La forma nueva: miembros por su clave, con el nivel base y su padre. */
export interface FronteraGuardadaV2 extends FronteraStore {
  v: 2;
  /** Nivel base de la vista en que se guardó (clave de nivel del store). */
  nivel: string;
  /** Su nivel padre (en el que se agrupan las `colapsadas`), o `null`. */
  nivelPadre: string | null;
}

export type FronteraGuardada = FronteraGuardadaVieja | FronteraGuardadaV2;

const textos = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

/** Lee defensivamente el payload de BD, en cualquiera de sus dos formas. */
export function leerFronteraGuardada(raw: unknown): FronteraGuardada {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const base = { expandidas: textos(r.expandidas), colapsadas: textos(r.colapsadas) };
  if (r.v === 2 && typeof r.nivel === "string") {
    return { v: 2, nivel: r.nivel, nivelPadre: typeof r.nivelPadre === "string" ? r.nivelPadre : null, ...base };
  }
  return base;
}

/** El código del mapa de una unidad de `nivel`, como clave de su ubicación. */
function aClave(codigo: string, nivel: string | null): string {
  if (codigo.includes(":")) return codigo; // ya es una clave, o un código de otro espacio (VIR:, FUS:)
  if (nivel === null || !RE_PREFIJO_CLAVE.test(nivel) || !RE_CODIGO_CLAVE.test(codigo)) return codigo;
  return `${nivel}:${codigo}`;
}

/** La inversa de `aClave` para la vista de `nivel`: `nivel:codigo` → `codigo`; lo demás, tal cual. */
function deClave(clave: string, nivel: string | null): string {
  if (nivel === null) return clave;
  const c = leerClave(clave);
  if (c === null || "id" in c || c.prefijo !== nivel || c.codigo.includes(":")) return clave;
  return c.codigo;
}

/** La frontera del store, en la forma con que se guarda (v2). */
export function fronteraParaGuardar(
  f: FronteraStore,
  nivel: string,
  nivelPadre: string | null,
): FronteraGuardadaV2 {
  return {
    v: 2,
    nivel,
    nivelPadre,
    expandidas: f.expandidas.map((c) => aClave(c, nivel)),
    colapsadas: f.colapsadas.map((c) => aClave(c, nivelPadre)),
  };
}

/**
 * Lo que recibe `setFrontera` al aplicar una frontera guardada en la vista de `nivel` (padre
 * `nivelPadre`). La forma vieja pasa tal cual (lo de siempre); de la nueva, las claves del nivel de
 * la vista vuelven a su código del mapa y las demás se quedan como clave: una de otro nivel no se
 * confunde con una unidad de este.
 */
export function fronteraParaAplicar(
  g: FronteraGuardada,
  nivel: string,
  nivelPadre: string | null,
): FronteraStore {
  if (g.v !== 2) return { expandidas: [...g.expandidas], colapsadas: [...g.colapsadas] };
  return {
    expandidas: g.expandidas.map((c) => deClave(c, nivel)),
    colapsadas: g.colapsadas.map((c) => deClave(c, nivelPadre)),
  };
}
