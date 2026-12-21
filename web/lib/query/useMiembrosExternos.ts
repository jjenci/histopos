"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Datos de los miembros de un ámbito que NO están en el nivel que se está mirando.
//
// Con miembros multinivel, un ámbito puede contener dos municipios mientras el mapa
// pinta provincias. `useTerritoryData` sólo carga el nivel activo (más las filas de la base de
// composición, las provincias, cuando un grupo o una fusión las nombran: `filasNivel`, fase 3, C6b),
// y los municipios se piden POR PROVINCIA: no hay ninguna vía para
// «tráeme estos dos municipios». Sin esto, esos miembros salen como «sin datos» y el
// agregado del ámbito los deja fuera sin que nada explique por qué.
//
// El QUIÉN ya lo resolvió `selectGroupMembers`; aquí va el DE DÓNDE. Las claves de
// React Query son EXACTAMENTE las del drill y las del desglose (`consultasAmbito.ts`,
// `consultaUbicaciones`), así que pedir los municipios de una provincia que ya se visitó no cuesta
// una petición nueva. Como el desglose: con su identidad de `/api/ubicaciones` (a la que el dato
// activo pega su valor, que viene en la petición del nivel de la vista: fase 4, D6b, `enriquecerFuera`;
// antes, el nivel entero de cada uno, y antes aún la geometría de todas las hermanas), y
// con sus resultados solo mirando una elección (`useResultadoActivo`). Con el dominio electoral
// apagado no se pide nada suyo (fase 2, E17).
//
// Lo usa también el ámbito del drill que la vista no carga (fase 3, C12b): el municipio cuyas
// secciones se ven es una unidad suelta más, y con su fila el Inspector lo enseña a él por defecto
// (antes caía en su provincia, la que sí tenía fila).
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { usePartidosEleccion } from "@/lib/dominios/electoral/usePartidosEleccion";
import { useEscenarioEfectivo } from "@/lib/dominios/electoral/useEscenarioEfectivo";
import { useResultadoActivo } from "@/lib/dominios/electoral/useResultadoActivo";
import { filasSimuladas } from "@/lib/dominios/electoral/simulacion";
import { codigoOficial, esFusion, esVirtual } from "@/lib/core/ambito";
import { profundidadDeNivel } from "@/lib/core/clave";
import type { Fila } from "@/lib/core/fila";
import { esNivelPorPadre } from "@/lib/query/useMovidos";
import { ambitoKey, type AmbitoRef } from "@/lib/core/ambitoPeticion";
import type { Miembro } from "@/lib/types";
import { CARTOGRAFIA_DE_LA_RAIZ, consultaResultadosDeAmbito, nivelPedido } from "@/lib/query/consultasAmbito";
import { consultaUbicaciones, filasDeUbicaciones, tokenDeAmbito } from "@/lib/query/territorio/nivelServido";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { useLocale } from "@/lib/i18n/navegacion";
import { reintentarSiTransitorio } from "@/lib/query/errorHttp";
import { useEleccionVista } from "@/lib/dominios/electoral/useEleccionVista";

/**
 * Niveles que se cargan BAJO DEMANDA y por tanto hay que pedir: los que se piden por
 * padre (`esNivelPorPadre`, el mismo criterio que el drill y `useMovidos`: los que la jerarquía no
 * enumera), municipios y secciones. Los demás no se piden porque no hace falta: las provincias las
 * tiene el punto único cuando un grupo las nombra (`filasNivel`) y una CCAA es la suma de las suyas.
 * Las divisiones del mundo se piden por padre pero no se traen aquí (como hasta ahora). De QUIÉN
 * cuelga cada uno ya no se escribe aquí: lo dice la jerarquía (con el padre servido de las unidades
 * sueltas: un municipio por su clave no lleva dentro el código de su provincia, fase 3, C7), y el
 * ámbito viaja con su nivel.
 */
const pedible = (nivel: string, base: Hierarchy) => esNivelPorPadre(nivel, base) && profundidadDeNivel(nivel) === null;

export interface MiembrosExternos {
  /** Items de los niveles que no están cargados, listos para unir a la base agrupable. */
  items: Fila[];
  /** Los mismos, por su nivel (el pedido). */
  porNivel: ReadonlyMap<string, Fila[]>;
  /** Miembros cuyo nivel no se puede pedir: la interfaz debe decir por qué, no callarlo. */
  sinResolver: Miembro[];
  /** Niveles distintos del activo que SÍ se han pedido (para enriquecerlos después). */
  nivelesPedidos: string[];
  loading: boolean;
}

const VACIO: Fila[] = [];
const SIN_MIEMBROS: Miembro[] = [];

/**
 * Trae las filas de los miembros que viven fuera del nivel activo. `miembros` debe venir
 * memoizada por el llamante: su identidad gobierna las peticiones.
 */
export function useMiembrosExternos(miembros: readonly Miembro[]): MiembrosExternos {
  const eleccionId = useEleccionVista();
  const nivel = useAppStore((s) => s.nivel);
  const { base, afectados, padresPendientes } = useHierarchy();
  const partidos = usePartidosEleccion();
  // El escenario que se resuelve: el mismo criterio que el mapa y el desglose
  // (`useEscenarioEfectivo`, el único), para que un ámbito no sume algo simulado bajo una
  // coropleta de un indicador ni una simulación que el mapa no aplica.
  const { operacion } = useEscenarioEfectivo();
  // ¿Con sus resultados (mirando una elección) o con su identidad?
  const resultado = useResultadoActivo();
  const locale = useLocale();

  // Qué hay que pedir: un ámbito por (nivel, padre), no uno por miembro. Dos municipios
  // de la misma provincia son UNA petición, que además ya puede estar en caché.
  const { peticiones, unidades, sinResolver } = useMemo(() => {
    const vistos = new Set<string>();
    const peticiones: Array<{ nivel: string; ambito: AmbitoRef }> = [];
    // Cada unidad, una vez (su identidad sin elección: la suya en `/api/ubicaciones`).
    const unidades: Miembro[] = [];
    const unidadesVistas = new Set<string>();
    const sinResolver: Miembro[] = [];

    for (const m of miembros) {
      // El nivel activo ya está cargado, y una fusión no cuelga de la jerarquía.
      if (m.nivel === nivel || esFusion(m.codigo)) continue;
      if (!pedible(m.nivel, base)) continue; // provincia/ccaa/… ya están
      // Una unidad VIRTUAL (un municipio hecho de secciones) no existe en la BD: no hay petición que
      // la traiga. Se dice, no se esconde.
      if (esVirtual(codigoOficial(m.codigo))) {
        sinResolver.push(m);
        continue;
      }

      // El ámbito con el que se PIDE un miembro es el de su padre en la BASE DE DATOS,
      // no el efectivo: el servidor acota por la FK (`?ambitoNivel=provincia
      // &ambitoCodigo=09`), así que un municipio que el escenario ha movido de Burgos a
      // Álava sigue viniendo en la respuesta de Burgos y NO en la de Álava. Pedir el
      // ámbito del destino efectivo no lo traería nunca y el miembro saldría «sin datos».
      // `origenDe` da ese padre base para los movidos; para el resto, `base.parentOf`
      // (que coincide con el efectivo). El miembro se elige después POR CÓDIGO entre los
      // items, así que no importa de qué ámbito llegue.
      const origen = afectados.origenDe({ nivel: m.nivel, codigo: m.codigo });
      const nivelPadre = origen ? origen.nivel : base.parentLevel(m.nivel);
      const padre = origen ? origen.codigo : nivelPadre ? base.parentOf(m.codigo, m.nivel) : null;
      if (!nivelPadre || !padre) {
        // Su padre servido aún viaja (`useHierarchy`): se espera, no se da por perdido.
        if (padresPendientes) continue;
        // Sin padre no hay forma de acotar la petición: se dice, no se esconde.
        sinResolver.push(m);
        continue;
      }
      const codigo = codigoOficial(m.codigo).trim();
      if (!unidadesVistas.has(`${m.nivel}:${codigo}`)) {
        unidadesVistas.add(`${m.nivel}:${codigo}`);
        unidades.push({ nivel: m.nivel, codigo });
      }
      const ambito = { nivel: nivelPadre, codigo: padre };
      const clave = `${m.nivel}/${ambitoKey(ambito)}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      peticiones.push({ nivel: m.nivel, ambito });
    }
    return { peticiones, unidades, sinResolver: sinResolver.length > 0 ? sinResolver : SIN_MIEMBROS };
  }, [miembros, nivel, base, afectados, padresPendientes]);

  // La MISMA clave que el drill y el desglose: comparten caché, no se duplica nada (un municipio, por
  // el camino general y su resultado por entidad: `nivelPedido`).
  const resultados = useQueries({
    queries: (resultado ? peticiones : []).map((p) =>
      consultaResultadosDeAmbito(nivelPedido(p.nivel, base), eleccionId, p.ambito),
    ),
  });
  // Sin elección, su identidad: la de cada una en `/api/ubicaciones?ambito=<su clave>` (su nombre y
  // su código), la MISMA consulta con que los padres servidos preguntan su padre (`padresServidos.ts`):
  // ya está en la caché, no se pide nada más (fase 3, C12b, ronda 1; antes, las hijas de su padre).
  const ubicaciones = useQueries({
    queries: (resultado ? [] : unidades).map((u) => ({
      ...consultaUbicaciones(tokenDeAmbito(u), CARTOGRAFIA_DE_LA_RAIZ.fuente, locale),
      retry: reintentarSiTransitorio,
    })),
  });

  const cargando =
    resultados.some((r) => r.isLoading) || ubicaciones.some((r) => r.isLoading) || (padresPendientes && miembros.length > 0);
  // `useQueries` devuelve un array nuevo en cada render; la identidad de los datos es
  // lo que gobierna el recálculo.
  const datosKey =
    resultados.map((r) => r.dataUpdatedAt).join(",") + "|" + ubicaciones.map((r) => r.dataUpdatedAt).join(",");

  // Las filas de cada nivel pedido: quien las usa sabe de qué nivel es cada una (el ámbito del drill se
  // busca por nivel; el dato se les pega con `enriquecerFuera`, D6b).
  const porNivel = useMemo(() => {
    const out = new Map<string, Fila[]>();
    const poner = (n: string, filas: readonly Fila[]) => {
      if (filas.length === 0) return;
      const delNivel = out.get(n);
      if (delNivel) delNivel.push(...filas);
      else out.set(n, [...filas]);
    };
    if (!resultado) {
      unidades.forEach((u, i) => {
        const a = ubicaciones[i]?.data?.ambito;
        if (!a) return;
        poner(u.nivel, filasDeUbicaciones([
          { clave: u.codigo, nombre: a.nombre, codigo: a.codigo, esquema: a.esquema, padre: a.padre ?? null, nHijos: 0, profundidad: a.profundidad ?? 0 },
        ]));
      });
      return out;
    }
    peticiones.forEach((p, i) => poner(p.nivel, resultados[i]?.data?.items ?? VACIO));
    for (const [n, filas] of out) out.set(n, filasSimuladas(operacion, filas as ResultadoAmbito[], partidos));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datosKey, peticiones, unidades, resultado, operacion, partidos]);
  const items = useMemo<Fila[]>(() => {
    const filas = [...porNivel.values()].flat();
    return filas.length === 0 ? VACIO : filas;
  }, [porNivel]);

  const nivelesPedidos = useMemo(
    () => [...new Set(peticiones.map((p) => p.nivel))],
    [peticiones],
  );

  return { items, porNivel, sinResolver, nivelesPedidos, loading: cargando };
}
