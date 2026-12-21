"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Enrutado central de interacción sobre territorios (Fase 6, paso 4). Una proyección
// (mapa, scatter, …) NO debe cablear a mano `setHovered`/`select`/`setActiveTab`:
// emite "interacción sobre el código X" y el shell la enruta según la regla de la
// Arquitectura UX §6 — hover → preview efímero en el Inspector; click → se fija en el
// Inspector. Este hook es esa única vía; antes vivía duplicada en `MapCanvas` y
// `ScatterPanel`.
//
// Desde la fase 1.4 también vive aquí el GESTO DE DETALLE (Alt+clic / Alt+Mayús+clic),
// que estaba dentro de `MapCanvas`. No por limpieza: era inalcanzable para quien no
// conociera el atajo, y para darle un botón hacía falta que alguien más pudiera
// invocarlo. La regla es la misma la lance un teclado o un botón.
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback } from "react";
import { useAppStore } from "@/lib/store";
import { useAmbito } from "@/lib/query/useAmbito";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { codigoOficial, esAgregado } from "@/lib/core/ambito";
import { claveProfunda, fronteraOpera } from "@/lib/core/frontera";
import { esCodigoDeLaRaiz, esPadreColapsado, padreDeHijoDesplegado } from "@/lib/core/menuUbicacion";

export interface GestoDetalle {
  /** `true` = fundir con su unidad padre (Alt+Mayús); `false` = expandir a sus hijos. */
  collapse: boolean;
  /** Propiedades de la feature pulsada, cuando el gesto viene del mapa. */
  props?: Record<string, unknown>;
}

export interface TerritoryInteraction {
  /** Hover sobre un territorio → preview efímero en el Inspector (null = salir). */
  hoverTerritory: (codigo: string | null) => void;
  /** Click sobre un territorio → fija la selección y enfoca el Inspector, en cualquier nivel
   *  (fase 3, C6b: antes solo en las provincias, herencia del simulador). */
  selectTerritory: (codigo: string) => void;
  /** Lo mismo desde una lista que conoce el NIVEL de cada fila (los miembros de un
   *  grupo): el código a secas se leería contra el nivel en pantalla y nombraría a otra. */
  selectMiembro: (miembro: { nivel: string; codigo: string }) => void;
  /** Click en el mapa fuera de cualquier unidad (mar/fondo) → suelta el foco puntual
   *  SIN cambiar de vista: el Inspector cae en la ubicación por defecto del nivel mayor
   *  que se observa (ámbito del drill o raíz) y, si esa vista no tiene ninguna, conserva
   *  los datos de la última ubicación clicada. */
  clearTerritory: () => void;
  /** Frontera de detalle: expandir una unidad a sus hijos o fundirla con su padre. */
  gestoDetalle: (codigo: string, opts: GestoDetalle) => void;
  /** ¿Tiene sentido el gesto de detalle en la vista actual? (`fronteraOpera`: un nivel con hijas que la
   *  vista sabe componer). Lo usan los botones para no ofrecer un no-op. */
  gestoDetallePosible: boolean;
}

export function useTerritoryInteraction(): TerritoryInteraction {
  const select = useAppStore((s) => s.select);
  const seleccionarMiembro = useAppStore((s) => s.seleccionarMiembro);
  const setHovered = useAppStore((s) => s.setHovered);
  const seguirSeleccion = useAppStore((s) => s.seguirSeleccion);
  const soltarFoco = useAppStore((s) => s.soltarFoco);
  const nivel = useAppStore((s) => s.nivel);
  const toggleExpandida = useAppStore((s) => s.toggleExpandida);
  const toggleColapsada = useAppStore((s) => s.toggleColapsada);
  const setNavegacionZoom = useAppStore((s) => s.setNavegacionZoom);
  const { ambito } = useAmbito();
  const { hierarchy } = useHierarchy();

  const hoverTerritory = useCallback((codigo: string | null) => setHovered(codigo), [setHovered]);

  // Seleccionar lleva al Inspector en CUALQUIER nivel (ELL-106, NIV-69): un país, una comunidad, una
  // provincia, un municipio, una sección o una división del mundo. Antes solo en las provincias (la
  // circunscripción del simulador). `seguirSeleccion` no saca de una pestaña de análisis abierta.
  const selectTerritory = useCallback(
    (codigo: string) => {
      select(codigo);
      seguirSeleccion();
    },
    [select, seguirSeleccion],
  );

  const selectMiembro = useCallback(
    (miembro: { nivel: string; codigo: string }) => {
      seleccionarMiembro(miembro);
      seguirSeleccion();
    },
    [seleccionarMiembro, seguirSeleccion],
  );

  const clearTerritory = useCallback(() => soltarFoco(), [soltarFoco]);

  // Opera en cualquier vista cuyo nivel tenga hijas que la vista sabe componer (`fronteraOpera`, fase 3,
  // C11): las comunidades, las provincias y los municipios de la rama de la raíz (con ámbito o sin él),
  // las divisiones de un país (que SIEMPRE tienen ámbito: el país o la división en la que se ha entrado)
  // y el mapa mundial por países. Mismo alcance que `baseFrontera` en `useTerritoryData`.
  const gestoDetallePosible = fronteraOpera(nivel, ambito, hierarchy);

  // Gesto de frontera, dirigido por la jerarquía del grafo:
  // - Sobre una unidad base → expandir a sus hijos · fundir con su padre.
  // - Sobre un hijo ya expandido → deshacer la expansión de su unidad base.
  // - Sobre un agregado (padre colapsado) → deshacer el colapso.
  const gestoDetalle = useCallback(
    (codigo: string, { collapse, props }: GestoDetalle) => {
      if (!gestoDetallePosible) return;

      // Pedir detalle a mano APAGA la navegación por zoom. No es una preferencia: ese
      // modo reescribe la frontera entera en cada `moveend` (`MapCanvas.handleViewportChange`),
      // así que sin esto el despliegue que acaba de pedirse se borra al primer paneo —
      // y como está encendida por defecto, le pasaba a todo el mundo. El chip
      // «Navegación por zoom OFF» de `MapControls` lo cuenta sin texto nuevo.
      // OJO: `setNavegacionZoom` NO limpia la frontera (eso solo lo hace el `onClick`
      // del interruptor), así que apagarla aquí no se lleva por delante el gesto.
      setNavegacionZoom(false);

      const oficial = codigoOficial(codigo);

      // Hijo pintado por una expansión (cualquier profundidad): bajar un nivel más desde
      // él, o —con «superior»— volver a ver la unidad que lo desplegó sin desglosar.
      const nivelHijo = typeof props?.nivel_hijo === "string" ? props.nivel_hijo : null;
      if (nivelHijo) {
        if (collapse) {
          if (typeof props?.desplegado_de === "string") toggleExpandida(props.desplegado_de);
        } else if (hierarchy.childLevel(nivelHijo, oficial)) {
          toggleExpandida(claveProfunda(nivelHijo, codigo));
        }
        return;
      }

      // Un agregado del nivel PADRE es una unidad colapsada → deshacer el colapso (una CCAA en
      // la vista por provincias, una subregión ONU en el mapa mundial). Los demás agregados NO son
      // padres y caen por las ramas de abajo. Las comunidades de su vista ya no son agregados:
      // son unidades base por su clave (fase 3, C5a).
      if (esAgregado(codigo) && esPadreColapsado(codigo, nivel, hierarchy)) {
        toggleColapsada(oficial);
        return;
      }

      // Hijo ya expandido → deshacer la expansión de su unidad base padre. Se resuelve
      // con el MISMO núcleo puro que redacta el menú (`padreDeHijoDesplegado`), para que
      // el texto no pueda prometer algo distinto de lo que el gesto hace.
      const padreDelHijo = padreDeHijoDesplegado(oficial, props, nivel, hierarchy);
      if (padreDelHijo) {
        toggleExpandida(padreDelHijo);
        return;
      }

      // Unidad base (provincia en base provincia): expandir, o fundir en su padre. Una que cuelga
      // de la raíz (una comunidad) no se funde: el país entero no se pinta agrupado.
      if (collapse) {
        const padre = hierarchy.parentOf(oficial, nivel);
        if (padre && !esCodigoDeLaRaiz(padre, hierarchy)) toggleColapsada(padre);
      } else {
        toggleExpandida(oficial);
      }
    },
    [gestoDetallePosible, nivel, hierarchy, toggleExpandida, toggleColapsada, setNavegacionZoom],
  );

  return {
    hoverTerritory,
    selectTerritory,
    selectMiembro,
    clearTerritory,
    gestoDetalle,
    gestoDetallePosible,
  };
}
