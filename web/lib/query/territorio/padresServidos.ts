/**
 * LOS PADRES SERVIDOS de las unidades sueltas (generalización, fase 3, C7, NIV-11): las unidades de un
 * nivel que la jerarquía no enumera (un municipio, una sección: sus aristas no viajan en
 * `/api/hierarchy`) que el espacio de trabajo nombra sin tenerlas cargadas —el hijo, el origen y el
 * destino de una reasignación, los miembros de un grupo o de una fusión—. Hasta C7 su padre salía de
 * cortar su código (`padrePorPrefijo`: el de un municipio empieza por el de su provincia); desde que
 * se nombran por su clave (`id:N`) no lleva dentro el de nadie, y su padre lo dice el servidor: el
 * `padre` del ámbito en `/api/ubicaciones?ambito=<su clave>` (la misma consulta con la que el
 * cargador nombra un ámbito). Con él la jerarquía de la BD gana una arista SUELTA por unidad
 * (`conAristasSueltas`): no enumera su nivel, pero `parentOf`, `ancestros` y el escenario la ven.
 *
 * Puro salvo el hook (`useAristasSueltas`, que lo llama `useHierarchy`).
 */
import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { codigoOficial, esVirtual } from "@/lib/core/ambito";
import { esClaveEntidad, profundidadDeNivel } from "@/lib/core/clave";
import type { Hierarchy } from "@/lib/core/hierarchy";
import type { Locale } from "@/lib/i18n";
import type { HierarchyData, HierarchyEdge, Miembro } from "@/lib/types";
import { consultaUbicaciones } from "./nivelServido";

/** Identidad estable de «ninguna arista suelta». */
export const SIN_ARISTAS_SUELTAS: readonly HierarchyEdge[] = Object.freeze([]) as readonly HierarchyEdge[];

/**
 * ¿Hace falta preguntar al servidor por el padre de `m`? Si es una unidad real por su clave, de un
 * nivel con padre que la jerarquía no enumera ni le conoce padre. Un nivel servido (su clave es su
 * profundidad: las divisiones de otro país) se queda fuera: su cartografía es la del mapa y su padre
 * lo dicen sus propiedades y el camino de drill (C2b). Pura.
 */
export function sinPadreConocido(m: Miembro, base: Pick<Hierarchy, "parentLevel" | "parentOf" | "unidadesDe">): boolean {
  const c = codigoOficial(m.codigo).trim();
  if (esVirtual(c) || !esClaveEntidad(c) || profundidadDeNivel(m.nivel) !== null) return false;
  if (base.parentLevel(m.nivel) === null || base.unidadesDe(m.nivel).length > 0) return false;
  return base.parentOf(c, m.nivel) === null;
}

/**
 * Las unidades sueltas cuyo padre hay que preguntar: de `nombradas`, las que `sinPadreConocido`, y
 * los padres ya sabidos (`padres`) que a su vez lo son (una sección suelta: su municipio, y el de
 * éste), sin repetir y en orden. Pura.
 */
export function unidadesSinPadre(
  nombradas: readonly Miembro[],
  base: Pick<Hierarchy, "parentLevel" | "parentOf" | "unidadesDe">,
  padres: ReadonlyMap<string, Miembro>,
): Miembro[] {
  const out: Miembro[] = [];
  const vistas = new Set<string>();
  const pila = [...nombradas];
  while (pila.length > 0) {
    const m = pila.shift()!;
    const u = { nivel: m.nivel, codigo: codigoOficial(m.codigo).trim() };
    const k = `${u.nivel}:${u.codigo}`;
    if (vistas.has(k) || !sinPadreConocido(u, base)) continue;
    vistas.add(k);
    out.push(u);
    const p = padres.get(k);
    if (p) pila.push(p);
  }
  return out;
}

/** Las aristas sueltas de los padres sabidos, en el orden de `unidades`. Pura. */
export function aristasSueltas(unidades: readonly Miembro[], padres: ReadonlyMap<string, Miembro>): HierarchyEdge[] {
  const out: HierarchyEdge[] = [];
  for (const u of unidades) {
    const p = padres.get(`${u.nivel}:${u.codigo}`);
    if (p) out.push({ hijoCodigo: u.codigo, hijoNivel: u.nivel, padreCodigo: p.codigo, padreNivel: p.nivel });
  }
  return out;
}

/**
 * El payload con las aristas sueltas detrás de las suyas, sin enumerar sus niveles
 * (`nivelesEnumerados`: los de las aristas del servidor, como si no estuvieran). Sin aristas, EL MISMO
 * objeto. Pura.
 */
export function conAristasSueltas(
  data: HierarchyData | undefined,
  sueltas: readonly HierarchyEdge[],
): HierarchyData | undefined {
  if (!data || sueltas.length === 0) return data;
  const enumerados = data.nivelesEnumerados ?? [...new Set(data.edges.map((e) => e.hijoNivel))];
  return { ...data, edges: [...data.edges, ...sueltas], nivelesEnumerados: enumerados };
}

/** Identidad estable de «ninguna unidad esperando su padre». */
const NINGUNA: ReadonlySet<string> = new Set();

/**
 * Las aristas sueltas de las unidades que nombra el espacio de trabajo (`nombradas`), preguntando al
 * servidor el padre de cada una (una petición por unidad, guardada una hora y compartida con quien
 * pida su ámbito). `pendientes`: alguna aún no ha respondido; `esperando`, cuáles (`nivel:codigo`). La
 * MISMA lista mientras no cambien.
 */
export function useAristasSueltas(
  nombradas: readonly Miembro[],
  base: Hierarchy,
  locale: Locale,
): { aristas: readonly HierarchyEdge[]; pendientes: boolean; esperando: ReadonlySet<string> } {
  // Primera vuelta con las nombradas; cada padre que llega y que también es suelto entra en la
  // siguiente (la lista crece, las peticiones ya hechas no se repiten).
  const iniciales = useMemo(() => unidadesSinPadre(nombradas, base, new Map()), [nombradas, base]);
  const primeras = useQueries({
    queries: iniciales.map((u) => ({ ...consultaUbicaciones(u.codigo, null, locale), retry: 1 })),
  });
  // `useQueries` devuelve un array nuevo en cada render: lo que cambia es su dato.
  const primerasKey = primeras.map((q) => q.dataUpdatedAt).join(",");
  const padres = useMemo(() => {
    const out = new Map<string, Miembro>();
    iniciales.forEach((u, i) => {
      const p = primeras[i]?.data?.ambito?.padre;
      const nivel = base.parentLevel(u.nivel);
      if (typeof p === "string" && nivel) out.set(`${u.nivel}:${u.codigo}`, { nivel, codigo: p });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iniciales, base, primerasKey]);
  const todas = useMemo(() => unidadesSinPadre(nombradas, base, padres), [nombradas, base, padres]);
  const segundas = useQueries({
    queries: todas
      .filter((u) => !iniciales.some((x) => x.nivel === u.nivel && x.codigo === u.codigo))
      .map((u) => ({ ...consultaUbicaciones(u.codigo, null, locale), retry: 1 })),
  });
  const segundasKey = segundas.map((q) => q.dataUpdatedAt).join(",");
  const aristas = useMemo(() => {
    if (todas.length === 0) return SIN_ARISTAS_SUELTAS;
    const extra = todas.filter((u) => !iniciales.some((x) => x.nivel === u.nivel && x.codigo === u.codigo));
    const todosPadres = new Map(padres);
    extra.forEach((u, i) => {
      const p = segundas[i]?.data?.ambito?.padre;
      const nivel = base.parentLevel(u.nivel);
      if (typeof p === "string" && nivel) todosPadres.set(`${u.nivel}:${u.codigo}`, { nivel, codigo: p });
    });
    const out = aristasSueltas(todas, todosPadres);
    return out.length > 0 ? out : SIN_ARISTAS_SUELTAS;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todas, iniciales, padres, base, segundasKey]);
  const extra = todas.filter((u) => !iniciales.some((x) => x.nivel === u.nivel && x.codigo === u.codigo));
  const clavesEsperando = [
    ...iniciales.filter((_, i) => primeras[i]?.isLoading),
    ...extra.filter((_, i) => segundas[i]?.isLoading),
  ].map((u) => `${u.nivel}:${u.codigo}`);
  const esperandoKey = clavesEsperando.join(",");
  const esperando = useMemo(
    () => (esperandoKey === "" ? NINGUNA : new Set(esperandoKey.split(","))),
    [esperandoKey],
  );
  return { aristas, pendientes: esperando.size > 0, esperando };
}
