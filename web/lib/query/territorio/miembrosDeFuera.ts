"use client";

// ─────────────────────────────────────────────────────────────────────────────
// LOS MIEMBROS DE OTRO NIVEL en el punto único (generalización, fase 4, D6b).
//
// Un grupo puede tener miembros de un nivel que la vista no carga (el municipio de Madrid en un grupo
// con la provincia de Burgos mientras se miran provincias), y la vista de las secciones de un municipio
// tiene ese municipio por ámbito sin cargar su nivel. Hasta D6b el Inspector traía su dato por su cuenta
// (`useDatoEnNiveles`: el nivel ENTERO de cada uno, 70 KB de renta municipal de toda España para un
// municipio) y el mapa, la Tabla y la exportación no los contaban: el mismo grupo valía 3.689.685 en el
// Inspector y 357.650 en el mapa.
//
// Desde D6b entran en la petición del punto único como ubicaciones sueltas (`u=`, `PeticionDatos.
// ubicaciones`): UNA petición por medida, con el nivel de la vista y esos miembros, que el servidor sirve
// cada uno en su nivel (su fuente y su periodo, los de una petición a su nivel; el año servido no depende
// de `u=`). Su valor lo leen todas las superficies del mismo sitio (`IndicadorData.fuera`).
//
// Cuáles entran (`miembrosDeFuera`, pura):
//   · de los grupos (todos: el Inspector enseña uno fijado aunque estén ocultos, y así enseñarlos u
//     ocultarlos no cambia la petición), los que en el render de la vista NO aparecen
//     (`codigoRender === null`: un nivel más bajo, o de otra rama), que es justo cuando
//     `selectGroupMembers` los busca por su clave entre las filas. Uno de un nivel MÁS ALTO se compone
//     de las filas de la vista, como siempre: no entra;
//   · del camino del drill, los de un nivel que se pide por padre (el municipio cuyas secciones se ven),
//     el mismo criterio con que el Inspector los traía (`useMiembrosExternos`);
//   · solo los nombrados por su entidad (`id:N`): un código de otro esquema no se sabe situar, y una
//     fusión o una unidad virtual no existen en la BD. Sin repetir, en orden, hasta `MAX_UBICACIONES`.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { codigoRender } from "@/lib/core/codigoRender";
import { codigoOficial, esFusion, esVirtual } from "@/lib/core/ambito";
import { esClaveEntidad, profundidadDeNivel } from "@/lib/core/clave";
import { MAX_UBICACIONES } from "@/lib/core/datos";
import type { Hierarchy } from "@/lib/core/hierarchy";
import type { Fila } from "@/lib/core/fila";
import type { Miembro, SelectionGroup } from "@/lib/types";
import { esPasoPorToken } from "@/lib/vista/enlaceAmbito";
import { pintarPorGrupo, selectGroupAggregate, type PintadoPorGrupo } from "@/lib/store/selectors";

/**
 * Un nivel que la vista no carga y se pide por padre (municipios, secciones): el criterio de
 * `useMiembrosExternos` (`esNivelPorPadre` de `useMovidos.ts`, aquí sin importar ese módulo, que lee el
 * punto único: el ciclo).
 */
const pedible = (nivel: string, base: Hierarchy) =>
  base.parentLevel(nivel) !== null && base.unidadesDe(nivel).length === 0 && profundidadDeNivel(nivel) === null;

/** La clave de una unidad por su entidad (`id:N`), o `null` si no se nombra así. */
function claveDelMiembro(m: Miembro): string | null {
  const c = codigoOficial(m.codigo).trim();
  return esClaveEntidad(c) && !esVirtual(c) && !esFusion(m.codigo) ? c : null;
}

/**
 * Los miembros de otro nivel que entran en la petición del punto único (ver la cabecera). Pura. Cada uno
 * con su clave (`id:N`) por código, en el orden de los grupos y luego del drill, sin repetir.
 */
export function miembrosDeFuera(
  grupos: readonly SelectionGroup[],
  drill: readonly Miembro[],
  nivel: string,
  hierarchy: Hierarchy,
  base: Hierarchy,
): Miembro[] {
  const out: Miembro[] = [];
  const vistos = new Set<string>();
  const poner = (m: Miembro, codigo: string) => {
    if (vistos.has(codigo) || out.length >= MAX_UBICACIONES) return;
    vistos.add(codigo);
    out.push({ nivel: m.nivel, codigo });
  };
  for (const g of grupos) {
    for (const m of g.miembros) {
      // El de la vista y uno más alto tienen código en el render (`codigoRender`): no entran.
      if (hierarchy.level(m.nivel) === null || codigoRender(m, nivel, hierarchy) !== null) continue;
      const c = claveDelMiembro(m);
      if (c) poner(m, c);
    }
  }
  for (const d of drill) {
    if (d.nivel === nivel || !pedible(d.nivel, base)) continue;
    const c = claveDelMiembro(d);
    if (c) poner(d, c);
  }
  return out;
}

export interface MiembrosDeFuera {
  /** Los miembros (su clave `id:N` por código). Estable por contenido. */
  miembros: readonly Miembro[];
  /** Sus claves: las ubicaciones sueltas (`u=`) de la petición del nivel de la vista. Estable por contenido. */
  claves: readonly string[];
  /**
   * Se sabe ya cuáles son. Con grupos o drill hace falta la jerarquía (el nivel de cada miembro); sin
   * ellos, siempre. Mientras no, el punto único espera: pedir sin `u=` y luego con él serían dos peticiones.
   */
  listo: boolean;
}

const NINGUNO: readonly Miembro[] = [];
const SIN_CLAVES: readonly string[] = [];
const SIN_FUERA: MiembrosDeFuera = { miembros: NINGUNO, claves: SIN_CLAVES, listo: true };

/** Los miembros de otro nivel de la vista (`miembrosDeFuera` con el estado y la jerarquía). */
export function useMiembrosDeFuera(): MiembrosDeFuera {
  const grupos = useAppStore((s) => s.selectionGroups);
  const drillPath = useAppStore((s) => s.drillPath);
  const nivel = useAppStore((s) => s.nivel);
  const { hierarchy, base, isLoading, clavesNivel } = useHierarchy();
  const hayCandidatos = grupos.some((g) => g.miembros.some((m) => m.nivel !== nivel)) || drillPath.some((d) => d.nivel !== nivel);
  // Un paso del drill que aún es el token de un enlace (`a=id:N`, lo reescribe `ResolverAmbitoEnlace` con
  // su nivel) tampoco se sabe situar todavía: se espera a que se resuelva (o se quite).
  const drillPorResolver = drillPath.length > 0 && (clavesNivel === null || drillPath.some((d) => esPasoPorToken(d, clavesNivel)));
  const esperando = hayCandidatos && (isLoading || drillPorResolver);
  const lista = useMemo(
    () => (hayCandidatos && !esperando ? miembrosDeFuera(grupos, drillPath, nivel, hierarchy, base) : NINGUNO),
    [hayCandidatos, esperando, grupos, drillPath, nivel, hierarchy, base],
  );
  // Por contenido: un grupo nuevo pero igual (o una jerarquía que llega otra vez) no cambia la petición.
  const clave = lista.map((m) => `${m.nivel}\u0000${m.codigo}`).join("\u0001");
  return useMemo(() => {
    if (esperando) return { miembros: NINGUNO, claves: SIN_CLAVES, listo: false };
    if (lista.length === 0) return SIN_FUERA;
    return { miembros: lista, claves: lista.map((m) => m.codigo), listo: true };
    // `clave` es el contenido de `lista`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, esperando]);
}

/**
 * Las filas de los miembros de otro nivel, sin dato (su clave y, de nombre, la que diga `nombreDe` o la
 * misma clave): las que cada superficie enriquece con el suyo (`enriquecerFuera`) y suma a las de la
 * vista para resolver los grupos. No se pintan: no tienen geometría. Pura.
 */
export function filasDeFuera(miembros: readonly Miembro[], nombreDe?: (m: Miembro) => string | null): Fila[] {
  return miembros.map((m, i) => ({ id: -1 - i, clave: m.codigo, nombre: nombreDe?.(m) ?? m.codigo }));
}

const SIN_FILAS: Fila[] = [];

/** `filasDeFuera` de la vista, estable por contenido. */
export function useFilasDeFuera(): Fila[] {
  const { miembros } = useMiembrosDeFuera();
  return useMemo(() => (miembros.length === 0 ? SIN_FILAS : filasDeFuera(miembros)), [miembros]);
}

/** Lo que agrega un grupo además de sus miembros: el reparto y el nivel de la vista con su jerarquía. */
interface OpcionesGrupo {
  reparto?: Parameters<typeof selectGroupAggregate>[2];
  fallback: { hierarchy: Hierarchy; nivel: string };
}

/**
 * `pintarPorGrupo` con los miembros de otro nivel (`fuera`, ya con su dato): cuentan en el valor de su
 * grupo, pero no se pintan (los `items` que salen son los de la vista, en su orden). Sin ellos, lo de
 * siempre. Pura: la comparten el mapa y el «mismo valor».
 */
export function pintarGruposConFuera<T extends Fila>(
  items: readonly T[],
  fuera: readonly T[],
  grupos: SelectionGroup[],
  opts: OpcionesGrupo,
): PintadoPorGrupo<T> {
  if (fuera.length === 0) return pintarPorGrupo(items, grupos, opts);
  const p = pintarPorGrupo([...items, ...fuera], grupos, opts);
  return { items: p.items.slice(0, items.length), porCodigo: p.porCodigo };
}

/**
 * El agregado de cada grupo con miembros (los de otro nivel con su dato, `fuera`), en su orden: las
 * filas de los grupos de la exportación. Pura.
 */
export function agregadosDeGrupos<T extends Fila>(
  items: readonly T[],
  fuera: readonly T[],
  grupos: readonly SelectionGroup[],
  opts: OpcionesGrupo,
): T[] {
  const base = fuera.length > 0 ? [...items, ...fuera] : items;
  return grupos.flatMap((g) => {
    if (g.miembros.length === 0) return [];
    const agregado = selectGroupAggregate(base, g, opts.reparto, opts.fallback);
    return agregado ? [agregado] : [];
  });
}
