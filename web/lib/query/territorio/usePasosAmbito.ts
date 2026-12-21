"use client";

/**
 * Los peldaños de la ficha «Ámbito» con sus unidades (`lib/core/pasosAmbito.ts`) y el nombre de lo que
 * se mira (generalización, fase 3, C12a). Lo comparten la ficha y la comparación con otra ubicación
 * (`gruposComparables`): las mismas unidades, de la misma consulta.
 *
 *  - Los PELDAÑOS y su valor, de la jerarquía y del camino del ámbito (`peldanosAmbito`).
 *  - Sus UNIDADES, de `/api/ubicaciones` bajo la unidad elegida en el anterior (`consultaUnidadesDeNivel`),
 *    con el escenario aplicado (`opcionesDePeldano`). Si ese padre no lo eligió quien mira (lo hereda del
 *    sitio en el que se está), la lista se amplía (`ambitosDeLasOpciones`: los países del mundo; bajo el
 *    país, las de todo el país) con las de su padre primero; si la ampliada no llega, la de su padre.
 *    Solo se piden con `conOpciones` (el editor abierto): para nombrar el ámbito no hacen falta. Una
 *    cartografía con fecha (la histórica) no tiene niveles que listar: los de la rama de la raíz, que la
 *    vista histórica conserva (C9c), se listan en la cartografía de la raíz; el peldaño del nivel de la
 *    vista, si no, lista sus unidades dibujadas.
 *  - Las UNIDADES DEL NIVEL DE LA VISTA (`unidadesVista`, con `unidadesDeLaVista`), si no es un peldaño:
 *    de `/api/ubicaciones` (`peldanoDeLaVista`) y, sin lista servida, las filas dibujadas.
 *  - Los NOMBRES de las unidades del camino, por su clave (`nombresUbicacion.ts`).
 *  - Si se ENTRA en la unidad elegida en un peldaño o solo se selecciona (`useEntraAlElegir`).
 */
import { useCallback, useMemo } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { asOfEfectivo } from "@/lib/core/asOf";
import { cartografiaDe } from "@/lib/core/cartografia";
import { codigoOficial, esAgregado, esFusion, esVirtual } from "@/lib/core/ambito";
import {
  ambitosDeLasOpciones,
  entraEnLaUnidad,
  opcionesConSuPadre,
  opcionesDePeldano,
  pasosAmbito,
  peldanoDeLaVista,
  peldanosAmbito,
  type EscenarioDePeldano,
  type OpcionAmbito,
  type PasoAmbito,
  type PeldanoAmbito,
} from "@/lib/core/pasosAmbito";
import type { Fila } from "@/lib/core/fila";
import { compararTexto } from "@/lib/i18n/formato";
import { useAppStore } from "@/lib/store";
import { rotuloGuardado } from "@/lib/store/rotulos";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { useLocale } from "@/lib/i18n/navegacion";
import type { Miembro } from "@/lib/types";
import { profundidadDelNivel } from "@/lib/core/inferiores";
import { enLaRamaDeLaRaiz } from "@/lib/core/raiz";
import { consultaUbicacionesEnLaFecha, fuenteDeUbicacion } from "@/lib/query/useUbicacionesInferiores";
import { reintentarSiTransitorio } from "@/lib/query/errorHttp";
import { tokenDeAmbito } from "./nivelServido";
import { consultaUnidadesDeNivel, padrePedible } from "./unidadesDeNivel";
import { useNombresDeUbicaciones } from "./nombresUbicacion";

const SIN_FILAS: readonly Fila[] = [];
const SIN_MIEMBROS: Miembro[] = [];

export interface PasosAmbitoVista {
  pasos: PasoAmbito[];
  /** El nombre de una unidad por su clave (las del camino, la de la otra ubicación…), o `null`. */
  nombreDe: (m: Miembro) => string | null;
  /** Las unidades del nivel de la vista (sin agregados ni fusiones), como opciones. */
  unidadesVista: OpcionAmbito[];
}

/** La consulta de las unidades de `p` bajo `ambito`, encendida si se pueden pedir. */
function consultaDePeldano(
  p: PeldanoAmbito | null,
  ambito: Miembro | null,
  encendida: boolean,
  hierarchy: Parameters<typeof profundidadDelNivel>[1],
  fuente: string | null,
  locale: ReturnType<typeof useLocale>,
) {
  const profundidad = p ? profundidadDelNivel(p.nivel, hierarchy) : null;
  return {
    ...consultaUnidadesDeNivel(ambito, profundidad ?? 0, fuente, locale),
    enabled: encendida && p !== null && profundidad !== null && padrePedible(ambito),
  };
}

/**
 * Los peldaños de la vista activa con sus unidades (con `conOpciones`) y el nombre de las unidades
 * del camino y de `otras` (p. ej. la otra ubicación de una comparación). `itemsVista`, las filas de la
 * vista (las del punto único); con `unidadesDeLaVista`, las unidades de su nivel se piden al servidor
 * (la comparación con otra ubicación: sus filas pueden no ser las de su nivel).
 */
export function usePasosAmbito({
  conOpciones,
  itemsVista = SIN_FILAS,
  otras = SIN_MIEMBROS,
  unidadesDeLaVista = false,
}: {
  conOpciones: boolean;
  itemsVista?: readonly Fila[];
  otras?: readonly Miembro[];
  unidadesDeLaVista?: boolean;
}): PasosAmbitoVista {
  const locale = useLocale();
  const { hierarchy, afectados } = useHierarchy();
  const drillPath = useAppStore((s) => s.drillPath);
  const nivel = useAppStore((s) => s.nivel);
  const fuente = useAppStore((s) => s.fuenteFronteras);
  const conFecha = cartografiaDe(fuente)?.conFecha === true;

  const peldanos = useMemo(() => peldanosAmbito(hierarchy, drillPath, nivel), [hierarchy, drillPath, nivel]);
  const elegidas = useMemo(
    () => [
      ...peldanos.flatMap((p) => (p.valor !== null ? [{ nivel: p.nivel, codigo: p.valor }] : [])),
      ...drillPath.map((d) => ({ nivel: d.nivel, codigo: d.codigo })),
      ...otras,
    ],
    [peldanos, drillPath, otras],
  );
  const nombreDe = useNombresDeUbicaciones(elegidas);

  const dibujadas = useMemo<OpcionAmbito[]>(
    () =>
      itemsVista
        .filter((it) => !esAgregado(it.clave) && !esFusion(it.clave))
        .map((it) => ({ codigo: it.clave, nombre: it.nombre })),
    [itemsVista],
  );

  // Con fecha, la cartografía del mapa no lista niveles; los de la rama de la raíz (las comunidades, las
  // provincias), que la vista histórica conserva (C9c), se listan en la de la raíz, como se dibujan.
  const deLaRama = (p: PeldanoAmbito | null) => p !== null && enLaRamaDeLaRaiz(p.nivel, hierarchy);
  const pide = (p: PeldanoAmbito | null) => conOpciones && (!conFecha || deLaRama(p));
  const fuenteDe = (p: PeldanoAmbito | null) => (conFecha && deLaRama(p) ? null : fuente);
  const ambitos = useMemo(() => ambitosDeLasOpciones(peldanos, hierarchy), [peldanos, hierarchy]);
  const consultas = useQueries({
    queries: peldanos.map((p, i) => consultaDePeldano(p, ambitos[i].ambito, pide(p), hierarchy, fuenteDe(p), locale)),
  });
  // Si la lista ampliada no llega (un error, o más de lo que el servidor sirve de una vez), la de su padre.
  const respaldos = useQueries({
    queries: peldanos.map((p, i) =>
      consultaDePeldano(p, p.padre, pide(p) && ambitos[i].ampliado && consultas[i]?.isError === true, hierarchy, fuenteDe(p), locale),
    ),
  });
  const deLaVista = useMemo(
    () => (unidadesDeLaVista ? peldanoDeLaVista(peldanos, nivel) : null),
    [unidadesDeLaVista, peldanos, nivel],
  );
  const consultaVista = useQueries({
    queries: [consultaDePeldano(deLaVista, deLaVista?.padre ?? null, pide(deLaVista), hierarchy, fuenteDe(deLaVista), locale)],
  })[0];
  // `useQueries` devuelve un array nuevo en cada render: lo que cambia es su dato.
  const datosKey = [...consultas, ...respaldos, consultaVista]
    .map((q) => `${q.dataUpdatedAt}:${q.isLoading ? 1 : 0}:${q.isError ? 1 : 0}`)
    .join(",");

  const virtuales = useMemo(
    () =>
      afectados.virtualesVivas.map((v) => ({
        id: v.id,
        nivel: v.nivel,
        padre: v.padre ?? null,
        nombre: rotuloGuardado(v.label, locale),
      })),
    [afectados, locale],
  );

  const pasos = useMemo(() => {
    const esc: EscenarioDePeldano = {
      hierarchy, salidasDe: afectados.salidasDe, entradasDe: afectados.entradasDe, virtuales, nombreDe,
    };
    const opcionesDe = (p: PeldanoAmbito, i: number) => {
      if (!conOpciones) return { opciones: [] as OpcionAmbito[], cargando: false };
      const ampliada = consultas[i];
      const respaldo = respaldos[i];
      const usarRespaldo = ambitos[i].ampliado && ampliada?.isError === true;
      const q = usarRespaldo ? respaldo : ampliada;
      const servidas = q?.data?.ubicaciones ?? null;
      if (servidas && ambitos[i].ampliado && !usarRespaldo) {
        const { opciones, delPadre } = opcionesConSuPadre(p, servidas, esc, locale);
        return { opciones, cargando: false, ...(delPadre < opciones.length ? { delPadre } : {}) };
      }
      const opciones = opcionesDePeldano(p, servidas, esc, locale);
      // Sin lista servida (una cartografía con fecha, o un nivel que la cartografía no lista), el del
      // nivel de la vista lista sus unidades dibujadas, que ya vienen recortadas al ámbito.
      if (opciones.length === 0 && p.nivel === nivel && !q?.isLoading) {
        return { opciones: [...dibujadas].sort((a, b) => compararTexto(a.nombre, b.nombre, locale)), cargando: false };
      }
      return { opciones, cargando: q?.isLoading ?? false };
    };
    return pasosAmbito(hierarchy, peldanos, opcionesDe, locale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hierarchy, peldanos, ambitos, conOpciones, datosKey, afectados, virtuales, nombreDe, nivel, dibujadas, locale]);

  // Las del nivel de la vista: las servidas bajo la unidad elegida más honda (`peldanoDeLaVista`) y, sin
  // ellas (una cartografía con fecha, una lista demasiado grande), las dibujadas.
  const unidadesVista = useMemo<OpcionAmbito[]>(() => {
    const servidas = consultaVista.data?.ubicaciones ?? null;
    if (deLaVista && servidas) {
      return opcionesDePeldano(
        deLaVista,
        servidas,
        { hierarchy, salidasDe: afectados.salidasDe, entradasDe: afectados.entradasDe, virtuales, nombreDe },
        locale,
      );
    }
    return dibujadas;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deLaVista, datosKey, dibujadas, hierarchy, afectados, virtuales, nombreDe, locale]);

  return useMemo(() => ({ pasos, nombreDe, unidadesVista }), [pasos, nombreDe, unidadesVista]);
}

/**
 * ¿Se ENTRA en una unidad al elegirla en un peldaño, o solo se selecciona? Se entra si la jerarquía le
 * da un nivel por debajo (`childLevel`) y lo que `/api/ubicaciones` dice de ella lo confirma
 * (`entraEnLaUnidad`): tiene niveles con unidades (Gibraltar, Guam u Hong Kong no: se seleccionan) y, en
 * una vista con fecha (una cartografía histórica y su año), valen ese año. Es la misma petición que la
 * del Inspector de esa unidad (`useUbicacionDe`, C12b: su cartografía, o la del mapa y su año), así que
 * casi siempre ya está en la caché. En el mapa de 1900, elegir España la selecciona: sus comunidades son
 * las de hoy (el servidor responde con la cartografía del IGN, sin fecha) y no existían. Sin respuesta
 * (un fallo que no se resuelve reintentando), se selecciona. Una unidad del escenario no se pregunta: la
 * BD no la conoce.
 */
export function useEntraAlElegir(): (nivel: string, codigo: string) => Promise<boolean> {
  const client = useQueryClient();
  const locale = useLocale();
  const { hierarchy } = useHierarchy();
  const fuenteMapa = useAppStore((s) => s.fuenteFronteras);
  const asOf = useAppStore((s) => s.asOf);
  return useCallback(
    async (nivel: string, codigo: string) => {
      if (hierarchy.childLevel(nivel, codigo) === null) return false;
      const c = codigoOficial(codigo).trim();
      if (esVirtual(c)) return true;
      const fecha = asOfEfectivo(fuenteMapa, asOf);
      const ref = { nivel, codigo: c };
      const fuente = fecha !== null ? fuenteMapa : fuenteDeUbicacion(ref, hierarchy, fuenteMapa);
      try {
        const respuesta = await client.fetchQuery({
          ...consultaUbicacionesEnLaFecha(tokenDeAmbito(ref), fuente, locale, fecha),
          retry: reintentarSiTransitorio,
        });
        return entraEnLaUnidad(respuesta, fecha !== null);
      } catch {
        return false;
      }
    },
    [client, locale, hierarchy, fuenteMapa, asOf],
  );
}
