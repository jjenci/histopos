"use client";

/**
 * EL PLAN DE LA NAVEGACIÓN POR ZOOM de la vista (generalización, fase 3, C11, plan § B.4): sus niveles
 * (el de la vista, su padre agrupable, sus hijas y sus nietas) y los zooms que la cambian de banda
 * (`planZoom` en `lib/core/zoomNav.ts`), o `null` si la vista no navega por zoom.
 *
 * Navega por zoom la vista de un PAÍS O DE ALGO DENTRO DE ÉL (su nivel, por debajo del de los países:
 * el mapa mundial y las subregiones, no) donde opera la frontera de detalle (`fronteraOpera`) o cuyo nivel
 * no cabe ni por padres bajo su ámbito (se pinta por el encuadre desde su zoom, fase 3, C9g). Los zooms
 * salen de lo que `/api/ubicaciones` sirve de los niveles bajo el país de la vista (`zoomMin` de
 * `geo.nivel_local` o, sin él, el área y el número de unidades: plan § B.3): la del país del drill, la
 * misma consulta de la que la jerarquía cuelga sus niveles servidos (`contextoServidos`), o, en la rama
 * de la raíz, la de la raíz, que llega con la jerarquía. Ninguna petición nueva.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { cartografiaDe } from "@/lib/core/cartografia";
import { PROFUNDIDAD_PAIS, profundidadDeNivel } from "@/lib/core/clave";
import { fronteraOpera, padreAgrupable } from "@/lib/core/frontera";
import { enLaRamaDeLaRaiz } from "@/lib/core/raiz";
import { modoDePeticion } from "@/lib/core/resolucion";
import { planZoom, type DatosNivelZoom, type PlanZoom } from "@/lib/core/zoomNav";
import { useLocale } from "@/lib/i18n/navegacion";
import { useAmbito } from "@/lib/query/useAmbito";
import { contextoServidos, useHierarchy } from "@/lib/query/useHierarchy";
import { useAppStore } from "@/lib/store";
import { consultaUbicaciones, tokenDeAmbito } from "./nivelServido";

const SIN_DRILL: ReadonlyArray<{ nivel: string; codigo: string }> = [];

export function usePlanZoom(): PlanZoom | null {
  const nivel = useAppStore((s) => s.nivel);
  const drillPath = useAppStore((s) => s.drillPath) ?? SIN_DRILL;
  const fuente = useAppStore((s) => s.fuenteFronteras);
  const { ambito } = useAmbito();
  const { hierarchy } = useHierarchy();
  const locale = useLocale();
  const historica = cartografiaDe(fuente)?.conFecha === true;
  const raiz = hierarchy.raiz;
  const profundidad = hierarchy.level(nivel)?.profundidad ?? null;
  const bajoElPais = !historica && profundidad !== null && profundidad > PROFUNDIDAD_PAIS;
  // Un nivel servido que bajo su ámbito no cabe ni por padres (`modoDePeticion` «excede»: lo que el
  // cargador avisa con `NivelDemasiadoGrandeError`) se pinta por el encuadre (fase 3, C9g). Cuántas son,
  // de `/api/ubicaciones` del ámbito: la misma consulta con que el cargador lo nombra (ninguna petición
  // nueva).
  const servidoConAmbito = bajoElPais && ambito != null && profundidadDeNivel(nivel) !== null;
  const delAmbito = useQuery({
    ...consultaUbicaciones(servidoConAmbito && ambito ? tokenDeAmbito(ambito) : null, fuente, locale),
    enabled: servidoConAmbito,
  });
  const nUnidadesVista = delAmbito.data?.niveles.find((n) => n.clave === nivel)?.nUnidades;
  const porEncuadre = servidoConAmbito && modoDePeticion(nUnidadesVista) === "excede";
  const aplica = bajoElPais && (porEncuadre || fronteraOpera(nivel, ambito, hierarchy));
  // El país de la vista: el del drill (con la cartografía de la vista) o, en la rama de la raíz, la raíz
  // (en la suya, la de defecto).
  const contexto = aplica ? contextoServidos(nivel, drillPath, raiz?.nivel ?? null, raiz ?? null, historica) : undefined;
  const token = !aplica
    ? null
    : (contexto ?? (raiz && enLaRamaDeLaRaiz(nivel, hierarchy) ? raiz.codigo.trim() : null));
  const delPais = useQuery({
    ...consultaUbicaciones(token, contexto ? fuente : null, locale),
    enabled: token !== null,
  });
  const niveles = delPais.data?.niveles;
  return useMemo(() => {
    if (!aplica || !niveles) return null;
    const porProfundidad = new Map(niveles.map((n) => [n.clave, n] as const));
    const datos = (clave: string): DatosNivelZoom | null => {
      const p = hierarchy.level(clave)?.profundidad;
      return p == null ? null : (porProfundidad.get(String(p)) ?? null);
    };
    const hijas = hierarchy.childLevel(nivel);
    return planZoom({
      nivel,
      padre: padreAgrupable(nivel, ambito, hierarchy),
      hijas,
      nietas: hijas ? hierarchy.childLevel(hijas) : null,
      datos,
      porEncuadre,
    });
  }, [aplica, niveles, hierarchy, nivel, ambito, porEncuadre]);
}
