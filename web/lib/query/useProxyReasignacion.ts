"use client";

// ─────────────────────────────────────────────────────────────────────────────
// El PROXY de las piezas que salen de la raíz en el escenario (fase 3 del reparto):
// decide si hace falta, elige el año, pide el proxy al nivel de las piezas y al del
// país, y devuelve sus cuotas (`lib/core/aproximacion.ts`).
//
// «España intacta»: sin piezas que salgan, sin indicador extensivo con proxy declarado
// o con el autocompletado apagado, no pide NADA (ninguna URL nueva) y devuelve `null`.
// Con proxy, dos peticiones pequeñas (el nivel de las piezas, ~19 o ~52 filas, y el
// país, ~40) cacheadas por (proxy, año).
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { codigoOficial } from "@/lib/core/ambito";
import { claveDeEntidad, esClaveEntidad } from "@/lib/core/clave";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { esPermisiva } from "@/lib/core/licencias";
import { cuotasProxy, type CuotaProxy, type ProxyEnUso } from "@/lib/core/aproximacion";
import { proxyParaReasignacion, type ProxyReasignacion } from "@/lib/core/proxiesReasignacion";
import { eligePeriodo, sumaComoPython } from "@/lib/core/repartoProxy";
import type { IndicadorDisponible, Miembro } from "@/lib/types";
import type { IndicadorReq } from "./evaluateQuery";
import { claveDeReq, fetchJSON, reintentarIndicador, urlDe, type IndicadorResponse } from "./useIndicadorData";
import { consultaCatalogo } from "./useIndicadores";
import { useHierarchy } from "./useHierarchy";
import { useDatoActivo } from "./useDatoActivo";
import { useLocale } from "@/lib/i18n/navegacion";
import { nivelesDeLaRama, sobreLaRaiz } from "@/lib/core/raiz";

export interface ProxyReasignacionActivo {
  /** Clave efectiva del dato que se aproxima (la del dato activo). */
  clave: string;
  cuotas: ReadonlyMap<string, CuotaProxy>;
  proxy: ProxyEnUso;
  /** Lo que acredita la fuente del proxy (`useCreditos`). */
  credito: { indicador: string; nivel: string; periodo: string; fuente: string };
  nombreDe: (m: Miembro) => string | undefined;
}

export interface EntradaProxyReasignacion {
  /** Clave efectiva del dato activo; `null` = no es un indicador. */
  clave: string | null;
  /** Periodo que se está mostrando del dato activo. */
  periodo: string | null;
  /** Piezas que salen de la raíz (comunidades, provincias). */
  piezas: readonly Miembro[];
  /** El país de origen con el código del mapa (su clave, `id:N`): con él se nombran sus items. */
  origen: string | null;
  /**
   * El mismo país con su código para mostrarlo (el ISO-3, `ESP`): el que conocen los proxies del
   * módulo de dominio (`proxiesReasignacion`) y el que lleva su fila en la serie del proxy.
   */
  origenPais: string | null;
  /**
   * El nivel del país de origen en el dato (el de la raíz en la jerarquía: los países), al que se pide
   * su total. Sin él no se pide el total y se usa la suma de las piezas.
   */
  nivelOrigen: string | null;
  /** El interruptor: autocompletado y vista por países con piezas de la raíz. */
  activo: boolean;
  /** Nombres de las unidades de un nivel, para el texto («Cataluña ≈ 19,0 % de España»). */
  nombres?: ReadonlyArray<{ codigo: string; nombre: string }>;
  /** El nivel de `nombres` (el primero bajo la raíz: las comunidades). */
  nivelNombres?: string | null;
}

const anioDe = (periodo: string | null): number | null =>
  periodo && /^-?\d{1,4}$/.test(periodo.trim()) ? Number(periodo.trim()) : null;

const mismasDims = (a: Record<string, string>, b: Record<string, string>) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);

/**
 * Años con dato del proxy en ese nivel, según la cobertura del catálogo (106). Sin
 * catálogo o sin cobertura, el propio año: si la fuente no lo tiene, la respuesta
 * vuelve vacía y no hay aproximación, que es lo honesto.
 */
export function aniosDelProxy(
  catalogo: readonly IndicadorDisponible[] | undefined,
  proxy: ProxyReasignacion,
  nivel: string,
  anio: number,
): number[] {
  const ind = catalogo?.find((i) => i.codigo === proxy.indicador);
  const exp = ind?.expresiones.find((e) => mismasDims(e.dimensiones, proxy.dimensiones));
  const rangos = (ind?.cobertura ?? [])
    .filter((c) => c.sourceId === proxy.fuente && c.nivel === nivel && exp && c.expresion === exp.clave)
    .flatMap((c) => c.rangos);
  if (rangos.length === 0) return [anio];
  const out = new Set<number>();
  for (const [d, h] of rangos) for (let a = d; a <= h; a++) out.add(a);
  return [...out];
}

export function useProxyReasignacion(e: EntradaProxyReasignacion): ProxyReasignacionActivo | null {
  const locale = useLocale();
  const anio = anioDe(e.periodo);
  const proxy = e.activo && e.clave && e.origen && e.piezas.length > 0 ? proxyParaReasignacion(e.clave, locale) : null;
  const origen = e.origen?.trim() ?? null;
  const origenPais = e.origenPais?.trim() ?? null;
  const nivelOrigen = e.nivelOrigen;
  const niveles = proxy && origen && origenPais && proxy.paises.includes(origenPais)
    ? proxy.niveles.filter((n) => e.piezas.some((p) => p.nivel === n))
    : [];
  const necesita = proxy !== null && niveles.length > 0 && anio !== null;
  const nivelesKey = niveles.join(",");

  // El catálogo solo se LEE (ya lo tiene el mapa); se pide si de verdad hace falta.
  const catalogo = useQuery({ ...consultaCatalogo, enabled: necesita });
  const anioProxy = necesita
    ? eligePeriodo(proxy!.periodo, aniosDelProxy(catalogo.data?.indicadores, proxy!, niveles[0]!, anio!), anio!)
    : null;

  const reqs = useMemo(() => {
    if (!necesita || anioProxy === null) return [];
    const req: IndicadorReq = {
      codigo: proxy!.indicador, dimensiones: proxy!.dimensiones, periodo: String(anioProxy), fuente: proxy!.fuente,
    };
    // Las piezas de un nivel que se nombra por su clave (las comunidades, fase 3, C5a) se buscan por
    // la entidad de cada fila (`entidad=1`), como su dato en el mapa; el país, por su ISO-3.
    const porEntidad = (nivel: string) =>
      e.piezas.some((p) => p.nivel === nivel && esClaveEntidad(codigoOficial(p.codigo).trim()));
    return [
      ...nivelesKey.split(",").map((nivel) => ({ nivel, req, entidad: porEntidad(nivel) })),
      ...(nivelOrigen && !nivelesKey.split(",").includes(nivelOrigen) ? [{ nivel: nivelOrigen, req, entidad: false }] : []),
    ];
    // `e.piezas` solo decide si se pide por entidad: entra por `nivelesKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [necesita, anioProxy, proxy, nivelesKey, nivelOrigen]);

  const resultados = useQueries({
    queries: reqs.map(({ nivel, req, entidad }) => ({
      // La misma clave que `useIndicadorData` sin completar: comparte caché.
      queryKey: ["indicador", nivel, claveDeReq(req), false, entidad ? "entidad" : null],
      queryFn: () => fetchJSON<IndicadorResponse>(urlDe(req, nivel, false, entidad)),
      staleTime: Infinity,
      retry: reintentarIndicador,
    })),
  });
  const listoKey = resultados.map((r) => r.dataUpdatedAt).join(",");

  const nombresKey = e.nombres?.length ?? 0;
  return useMemo(() => {
    if (!necesita || anioProxy === null || reqs.length === 0) return null;
    if (resultados.some((r) => !r.data)) return null;
    const porNivel = new Map<string, Map<string, number>>();
    reqs.forEach(({ nivel, entidad }, i) => {
      porNivel.set(
        nivel,
        new Map(
          resultados[i]!.data!.items.map((it) => [
            entidad && it.entidad_id != null ? claveDeEntidad(it.entidad_id) : it.clave.trim(),
            it.valor,
          ]),
        ),
      );
    });
    const pais = nivelOrigen ? porNivel.get(nivelOrigen) : undefined;
    const primero = porNivel.get(reqs[0]!.nivel);
    const cuotas = cuotasProxy({
      piezas: e.piezas.map((pieza) => ({ pieza, origen: origen! })),
      proxyDe: (m) => porNivel.get(m.nivel)?.get(codigoOficial(m.codigo).trim()),
      // Sin el total del país en la serie (la población de Eurostat), la suma de las
      // piezas del nivel, que cubren el país entero. La serie nombra al país por su ISO-3.
      totalDe: (o) =>
        (o === origen && origenPais ? pais?.get(origenPais) : undefined) ??
        (primero && primero.size > 0 ? sumaComoPython(primero.values()) : undefined),
    });
    if (cuotas.size === 0) return null;
    const lic = resultados[0]!.data!.licencia;
    const nombres = new Map((e.nombres ?? []).map((c) => [c.codigo, c.nombre]));
    return {
      clave: e.clave!,
      cuotas,
      proxy: {
        clave: proxy!.clave,
        rotulo: proxy!.rotulo(anioProxy),
        anio: anioProxy,
        sourceId: proxy!.fuente,
        licencia: lic && !esPermisiva(lic) ? lic : null,
      },
      credito: {
        indicador: claveEfectiva(proxy!.indicador, proxy!.dimensiones),
        nivel: reqs[0]!.nivel,
        periodo: String(anioProxy),
        fuente: proxy!.fuente,
      },
      nombreDe: (m: Miembro) =>
        m.nivel === e.nivelNombres ? nombres.get(codigoOficial(m.codigo).trim()) : undefined,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [necesita, anioProxy, reqs, listoKey, e.clave, origen, origenPais, nivelOrigen, e.piezas, nombresKey, e.nivelNombres]);
}

/**
 * El mismo proxy, resuelto desde el store y la jerarquía para quien no tiene a mano el
 * pipeline del territorio (los créditos). Las mismas consultas en caché.
 */
export function useProxyReasignacionActivo(): ProxyReasignacionActivo | null {
  const nivel = useAppStore((s) => s.nivel);
  const autocompletar = useAppStore((s) => s.autocompletar);
  const { hierarchy, afectados } = useHierarchy();
  const { metrica, periodoActivo } = useDatoActivo();
  const raiz = hierarchy.raiz;
  // Las piezas son las unidades de la rama de la raíz con que se componen sus agregados (las
  // comunidades y las provincias de España: `nivelesDeLaRama`, por la jerarquía) que salen de ella.
  const piezas = useMemo(() => {
    if (!raiz) return [];
    const rama = nivelesDeLaRama(hierarchy);
    return afectados.salidasProfundasDe({ nivel: raiz.nivel, codigo: raiz.codigo }).filter((h) => rama.includes(h.nivel));
  }, [afectados, raiz, hierarchy]);
  return useProxyReasignacion({
    clave: metrica?.kind === "indicador" ? claveEfectiva(metrica.codigo, metrica.dimensiones) : null,
    periodo: periodoActivo,
    piezas,
    origen: raiz?.codigo ?? null,
    origenPais: raiz?.codigoPais ?? null,
    nivelOrigen: raiz?.nivel ?? null,
    // En el mundo sobre la raíz (los países, las subregiones), donde lo que sale cambia un país.
    activo: autocompletar && sobreLaRaiz(nivel, hierarchy),
  });
}
