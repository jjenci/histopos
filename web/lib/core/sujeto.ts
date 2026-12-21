// ─────────────────────────────────────────────────────────────────────────────
// SUJETO: aquello de lo que la Tabla y las Series cuentan un valor.
//
// Hasta ahora esas vistas solo sabían de ubicaciones (una fila = una `clave`). Un
// grupo de ubicaciones, una fusión o el total del ámbito también tienen valor —el
// Inspector ya lo enseña— pero cada superficie lo resolvía a su manera o no lo
// resolvía. Aquí hay UNA unión discriminada y UN resolver por tipo, que delega en las
// mismas funciones puras que ya componen esos agregados en el resto de la app
// (`selectGroupAggregate`, `fusionarUbicaciones`, `agregar`): la fila de un grupo en la
// Tabla y su ficha en el Inspector no pueden divergir.
//
// La unión está ABIERTA a propósito. El siguiente tipo previsto es «una selección de
// agentes de un tipo» (partidos, personas, empresas…): entrará como una variante más
// con su rama en `resolverSujeto`/`miembrosDeSujeto`, sin que Tabla ni Series cambien.
// Por eso ninguna firma de este módulo habla de «ubicación» salvo la variante que lo es.
// ─────────────────────────────────────────────────────────────────────────────

import type { SelectionGroup, UbicacionFusionada } from "@/lib/types";
import type { Fila } from "./fila";
import type { OperacionAgregado } from "./agregado";
import { agregar, esFusion, fusionCode, idDeFusion } from "./ambito";
import { AMBITO_TODO } from "./ambitoPeticion";
import { fusionarUbicaciones, miembrosDeFusion } from "./fusion";
import { esReconstruido, type Procedencia } from "./procedencia";
import type { Hierarchy } from "./hierarchy";
import { selectGroupAggregate, selectGroupMembers } from "@/lib/store/selectors";
import { memoPorIdioma } from "./porIdioma";
import { t, type Locale } from "@/lib/i18n";
import { rotuloGuardado } from "@/lib/store/rotulos";

export type Sujeto =
  | { tipo: "ubicacion"; codigo: string }
  | { tipo: "grupo"; id: string }
  | { tipo: "fusion"; id: string }
  /** El total de lo que se está viendo: el país, o la unidad en la que se ha entrado. */
  | { tipo: "ambito" }
  /**
   * El mundo como UNA ubicación sin geometría (nivel `mundo`, código `WLD`): los
   * precios de materias primas del FMI no son de ningún país. Su valor se pide a la
   * API a nivel `mundo` y no sale de los items del mapa (ver `useSerieDato`).
   */
  | { tipo: "mundo" };
// Previsto (no implementado): | { tipo: "agentes"; tipoAgente: string; urns: string[] }

/** Clave estable de un sujeto, para mapas, `key` de React y CSV. */
export function claveSujeto(s: Sujeto): string {
  switch (s.tipo) {
    case "ubicacion": return `u:${s.codigo}`;
    case "grupo": return `g:${s.id}`;
    case "fusion": return `f:${s.id}`;
    case "ambito": return "a";
    case "mundo": return "w";
  }
}

/** Inversa de `claveSujeto`; `null` si la clave no es de este módulo. */
export function sujetoDeClave(k: string): Sujeto | null {
  if (k === "a") return { tipo: "ambito" };
  if (k === "w") return { tipo: "mundo" };
  if (k.startsWith("u:")) return { tipo: "ubicacion", codigo: k.slice(2) };
  if (k.startsWith("g:")) return { tipo: "grupo", id: k.slice(2) };
  if (k.startsWith("f:")) return { tipo: "fusion", id: k.slice(2) };
  return null;
}

/**
 * El código de la fila del sujeto «ámbito» (el total de lo que se ve): el neutro del «sin ámbito»
 * (`AMBITO_TODO`), que no es el de ninguna ubicación. Hasta la fase 3 (C9a) era el de España en la
 * escalera (`ES`), así que España como ubicación (seleccionada, o la nación como una sola unidad) se
 * confundía con el ámbito (NIV-16).
 */
export const CODIGO_SUJETO_AMBITO = AMBITO_TODO;

/**
 * Sujeto que corresponde a un código tal como circula por la app: el de una fusión
 * (`FUS:<id>`) es la fusión, el del sujeto «ámbito» es el ámbito y cualquier otro, una
 * ubicación (también España: la nación es el país España, una ubicación más).
 */
export function sujetoDeCodigo(codigo: string): Sujeto {
  const idFus = idDeFusion(codigo);
  if (idFus !== null) return { tipo: "fusion", id: idFus };
  if (codigo === CODIGO_SUJETO_AMBITO) return { tipo: "ambito" };
  return { tipo: "ubicacion", codigo };
}

/** ¿Su valor sale de miembros (no tiene observación propia en la BD)? */
export function esSujetoAgregado(s: Sujeto): boolean {
  if (s.tipo === "mundo") return false;
  return s.tipo !== "ubicacion" || esFusion(s.codigo);
}

/** Nivel y código con los que el mundo existe en `indicadores.observacion` (migración 096). */
export const NIVEL_MUNDO = "mundo";
export const CODIGO_MUNDO = "WLD";

/**
 * La fila base del mundo, sin valores (una `Fila` neutra: identidad y nada más): quien pide el
 * nivel `mundo` la enriquece con la respuesta (`enriquecerConIndicadores`) y obtiene la fila del
 * sujeto.
 */
export const itemMundo = memoPorIdioma((locale): Fila => ({
  id: 0,
  clave: CODIGO_MUNDO,
  nombre: t("nucleo.sujeto.mundo", undefined, locale),
}));

export function mismoSujeto(a: Sujeto, b: Sujeto): boolean {
  return claveSujeto(a) === claveSujeto(b);
}

/** Lo que hace falta del estado para resolver cualquier sujeto contra unos items. */
export interface CtxSujetos {
  grupos: SelectionGroup[];
  fusiones: UbicacionFusionada[];
  /** Jerarquía activa; sin ella un miembro de otro nivel no se resuelve (no se inventa). */
  hierarchy: Hierarchy | null;
  /** Nivel de los `items` (el que se está pintando). */
  nivel: string;
  /** El reparto de los grupos y las fusiones: la operación del escenario sobre su agregado (de su dominio). */
  reparto?: OperacionAgregado | null;
  /** Nombre del total visible («España», o la unidad del drill). */
  nombreAmbito: string;
}

function grupoDe(ctx: CtxSujetos, id: string): SelectionGroup | null {
  return ctx.grupos.find((g) => g.id === id) ?? null;
}
function fusionDe(ctx: CtxSujetos, id: string): UbicacionFusionada | null {
  return ctx.fusiones.find((f) => f.id === id) ?? null;
}
function fallbackDe(ctx: CtxSujetos): { hierarchy: Hierarchy; nivel: string } | undefined {
  return ctx.hierarchy ? { hierarchy: ctx.hierarchy, nivel: ctx.nivel } : undefined;
}

/** Nombre y color (identidad, no dato) con los que se rotula un sujeto. */
export function etiquetaSujeto(
  s: Sujeto,
  ctx: CtxSujetos,
  items: readonly Fila[] = [],
  locale: Locale = "es",
): { nombre: string; color: string | null } {
  switch (s.tipo) {
    case "grupo": {
      const g = grupoDe(ctx, s.id);
      return { nombre: g ? rotuloGuardado(g.label, locale) : s.id, color: g?.color ?? null };
    }
    case "fusion": {
      const f = fusionDe(ctx, s.id);
      return { nombre: f ? rotuloGuardado(f.label, locale) : s.id, color: f?.color ?? null };
    }
    case "ambito":
      return { nombre: ctx.nombreAmbito, color: null };
    case "mundo":
      return { nombre: t("nucleo.sujeto.mundo", undefined, locale), color: null };
    case "ubicacion": {
      if (esFusion(s.codigo)) return etiquetaSujeto(sujetoDeCodigo(s.codigo), ctx, items, locale);
      const it = items.find((i) => i.clave === s.codigo);
      return { nombre: it?.nombre ?? s.codigo, color: null };
    }
  }
}

/**
 * La fila de un sujeto sobre `itemsBase`: los items del nivel pintado
 * SIN fusionar (los miembros de una fusión ya no están en los fusionados, y un grupo
 * que contenga uno de ellos debe encontrarlo). Null = no hay con qué componerlo.
 */
export function resolverSujeto<T extends Fila>(
  s: Sujeto,
  itemsBase: readonly T[],
  ctx: CtxSujetos,
): T | null {
  switch (s.tipo) {
    case "ubicacion":
      if (esFusion(s.codigo)) return resolverSujeto(sujetoDeCodigo(s.codigo), itemsBase, ctx);
      return itemsBase.find((i) => i.clave === s.codigo) ?? null;
    case "grupo": {
      const g = grupoDe(ctx, s.id);
      return g ? selectGroupAggregate(itemsBase, g, ctx.reparto, fallbackDe(ctx)) : null;
    }
    case "fusion": {
      const f = fusionDe(ctx, s.id);
      if (!f) return null;
      const codigo = fusionCode(f.id);
      return (
        fusionarUbicaciones({ features: [], items: itemsBase }, [f], { reparto: ctx.reparto }).items.find(
          (i) => i.clave === codigo,
        ) ?? null
      );
    }
    case "mundo":
      // No es una fila del mapa: su valor se pide a nivel `mundo` y lo resuelve quien
      // lo pide (`useSerieDato`). Si alguien pasa el item `WLD`, se encuentra; si no, null.
      return itemsBase.find((i) => i.clave === CODIGO_MUNDO) ?? null;
    case "ambito":
      return agregar(itemsBase, {
        id: 0,
        clave: CODIGO_SUJETO_AMBITO,
        nombre: ctx.nombreAmbito,
        nivelMiembros: ctx.nivel,
        nMiembrosTotal: itemsBase.length,
      });
  }
}

export interface MiembroDeSujeto<T extends Fila = Fila> {
  /** Código con el que el miembro aparece en `itemsBase` (el que llevan los overrides). */
  codigo: string;
  item: T | null;
  /**
   * `false` cuando el item no es una fila de `itemsBase` sino un agregado compuesto
   * al vuelo (un miembro de otro nivel reconstruido desde sus inferiores): no tiene
   * override propio, así que una edición repartida no le llegaría.
   */
  directo: boolean;
}

/**
 * Los miembros de un sujeto agregado, resueltos por la MISMA vía que su agregado
 * (`selectGroupMembers`, `miembrosDeFusion`): es lo que se edita cuando se edita el
 * agregado. Los miembros absorbidos por otro (`cubiertoPor`) no aparecen: no sumaron.
 * Una ubicación se devuelve a sí misma.
 */
export function miembrosDeSujeto<T extends Fila>(
  s: Sujeto,
  itemsBase: readonly T[],
  ctx: CtxSujetos,
): MiembroDeSujeto<T>[] {
  const directos = new Set(itemsBase.map((i) => i.clave));
  // Un agregado reconstruido no es una fila propia: lo dice la procedencia del resultado que
  // lleve la fila (la del bloque electoral, que el núcleo lee por su forma: no importa el
  // dominio). Una fila sin bloque no la lleva.
  const esDirecto = (codigo: string, item: T | null) =>
    item !== null && directos.has(codigo) && !esReconstruido((item as { procedencia?: Procedencia }).procedencia);
  switch (s.tipo) {
    case "ubicacion": {
      if (esFusion(s.codigo)) return miembrosDeSujeto(sujetoDeCodigo(s.codigo), itemsBase, ctx);
      const item = itemsBase.find((i) => i.clave === s.codigo) ?? null;
      return [{ codigo: s.codigo, item, directo: esDirecto(s.codigo, item) }];
    }
    case "grupo": {
      const g = grupoDe(ctx, s.id);
      if (!g) return [];
      return selectGroupMembers(itemsBase, g, fallbackDe(ctx))
        .filter((m) => !m.cubiertoPor)
        .map((m) => ({ codigo: m.codigo, item: m.item, directo: esDirecto(m.codigo, m.item) }));
    }
    case "fusion": {
      const f = fusionDe(ctx, s.id);
      if (!f) return [];
      return miembrosDeFusion(f, itemsBase).map((m) => ({
        codigo: m.codigo, item: m.item, directo: esDirecto(m.codigo, m.item),
      }));
    }
    case "ambito":
      return itemsBase.map((it) => ({ codigo: it.clave, item: it, directo: esDirecto(it.clave, it) }));
    case "mundo":
      return [];
  }
}

/**
 * Sujetos que Tabla y Series enseñan sin que el usuario pida nada: el total, la
 * selección, los grupos que se ven y las fusiones que se ven. Una fusión oculta no
 * entra: sus miembros ya están como ubicaciones y aparecería dos veces lo mismo.
 */
export function sujetosPorDefecto(c: {
  selectedCodigo: string | null;
  grupos: SelectionGroup[];
  gruposVisibles: boolean;
  fusiones: UbicacionFusionada[];
  fusionesVisibles: boolean;
}): Sujeto[] {
  const out: Sujeto[] = [{ tipo: "ambito" }];
  if (c.gruposVisibles) for (const g of c.grupos) if (g.miembros.length > 0) out.push({ tipo: "grupo", id: g.id });
  if (c.fusionesVisibles) for (const f of c.fusiones) out.push({ tipo: "fusion", id: f.id });
  if (c.selectedCodigo) {
    const s = sujetoDeCodigo(c.selectedCodigo);
    if (!out.some((x) => mismoSujeto(x, s))) out.push(s);
  }
  return out;
}
