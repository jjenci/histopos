"use client";

import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { avisar } from "@/lib/store/toastSlice";
import { PROFUNDIDAD_PAIS, profundidadDeNivel } from "@/lib/core/clave";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { consultaUbicaciones, tokenDeAmbito } from "@/lib/query/territorio/nivelServido";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { reintentarSiTransitorio } from "@/lib/query/errorHttp";
import { abrirEnSuPadre, esPasoPorToken, nivelDeUbicacion, pasosDeUbicacion, tokenDePaso } from "./enlaceAmbito";

/** El aviso de un ámbito que no se abre: uno solo aunque el enlace se relea. */
const ID_AVISO = "enlace-ambito-desconocido";

/**
 * El ámbito de un enlace por la clave de una ubicación (`a=id:N`, `a=iso_3166_1_alpha3:FRA`,
 * fase 3, C5a: `lib/vista/enlaceAmbito.ts`): cada paso por token se pregunta a `/api/ubicaciones` y
 * se reescribe con su nivel según el dato (`nivelDeUbicacion`: su profundidad declarada o su fila en
 * el listado de la raíz, la misma consulta que hace `useHierarchy`) y su clave canónica. Mientras
 * quede uno, `ConfirmarNivel` espera: el nivel del enlace se confirma con el camino ya resuelto.
 *
 * Un fallo pasajero de esas dos preguntas (un 503 de la BD ocupada, la red) no es «no existe»: se
 * reintenta (`reintentarSiTransitorio`) y solo se da por perdido tras los reintentos. Antes, con un solo
 * 503 de `/api/ubicaciones` el paso se quitaba y el enlace acababa en España (fase 3, C12c).
 *
 * Uno que no resuelve (no existe, o no se sabe de qué nivel es) se quita y se avisa; si con él se
 * va el único ámbito y el nivel pedido es uno bajo el país (`n=2`), la vista se abre en el nivel de
 * un enlace sin `n=`: sin país no habría nada que pedir y el mapa se quedaría cargando.
 *
 * Un componente que no pinta nada, montado junto a `ConfirmarNivel`.
 */
export default function ResolverAmbitoEnlace() {
  const t = useT();
  const { hierarchy, clavesNivel } = useHierarchy();
  const locale = useLocale();
  const drillPath = useAppStore((s) => s.drillPath);
  const fuente = useAppStore((s) => s.fuenteFronteras);

  // El primer paso del camino que es el token de una ubicación, si lo hay.
  const paso = useMemo(
    () => (clavesNivel ? (drillPath.find((d) => esPasoPorToken(d, clavesNivel)) ?? null) : null),
    [drillPath, clavesNivel],
  );
  const token = paso ? tokenDePaso(paso) : null;
  const ubicacionQ = useQuery({
    ...consultaUbicaciones(token, fuente, locale),
    enabled: token !== null,
    retry: reintentarSiTransitorio,
  });
  // El listado de la raíz, con la clave de `useHierarchy`: comparten caché.
  const raiz = hierarchy.raiz;
  const claveRaiz = raiz?.codigo ? tokenDeAmbito({ nivel: raiz.nivel, codigo: raiz.codigo.trim() }) : null;
  const raizQ = useQuery({
    ...consultaUbicaciones(claveRaiz, null, locale),
    enabled: token !== null && claveRaiz !== null,
    retry: reintentarSiTransitorio,
  });

  useEffect(() => {
    if (!paso) return;
    const ambito = ubicacionQ.data?.ambito ?? null;
    if (!ambito && !ubicacionQ.isError) return;
    const nivel = ambito
      ? nivelDeUbicacion(hierarchy, { ...ambito, cartografia: ubicacionQ.data?.cartografia?.id ?? null }, raizQ.data)
      : null;
    // Sin nivel por la profundidad, se espera al listado de la raíz (si se puede pedir).
    if (ambito && nivel === null && claveRaiz !== null && raizQ.isPending) return;
    // Con su padre servido delante si la jerarquía no se lo conoce (un municipio, fase 3, C7).
    const resuelto = ambito && nivel ? pasosDeUbicacion(hierarchy, ambito, nivel) : null;
    useAppStore.setState((s) => {
      // Una ubicación del nivel de la vista no la acota: se abre dentro de su padre, seleccionada (C8): el
      // EFECTIVO si el escenario la movió (Treviño, en Álava; C12a ronda 1), como `pasosDeUbicacion`.
      const padre = (ambito && nivel ? hierarchy.parentOf(ambito.clave, nivel) : null) ?? ambito?.padre;
      const abierta = resuelto ? abrirEnSuPadre(hierarchy, resuelto, padre, s.nivel) : null;
      const pasos = abierta?.pasos ?? null;
      const yaEstan = new Set(s.drillPath.map((d) => `${d.nivel}:${d.codigo}`));
      const nuevos = pasos?.filter((r, i) => i === pasos.length - 1 || !yaEstan.has(`${r.nivel}:${r.codigo}`)) ?? [];
      const camino = s.drillPath.flatMap((d) => (d !== paso ? [d] : nuevos));
      if (resuelto) {
        const seleccion = abierta?.seleccion && !s.seleccion ? { seleccion: abierta.seleccion } : {};
        return { drillPath: camino, ...seleccion };
      }
      const bajoElPais = (profundidadDeNivel(s.nivel) ?? PROFUNDIDAD_PAIS) > PROFUNDIDAD_PAIS;
      if (camino.length > 0 || !bajoElPais || !s.nivelPorConfirmar) return { drillPath: camino };
      return { drillPath: camino, nivel: s.nivelPorConfirmar.siNoExiste, nivelPorConfirmar: null };
    });
    if (!resuelto) avisar({ id: ID_AVISO, tono: "info", mensaje: t("workbench.enlaceCompartido.ambitoDesconocido") });
  }, [paso, ubicacionQ.data, ubicacionQ.isError, raizQ.data, raizQ.isPending, claveRaiz, hierarchy, t]);
  return null;
}
