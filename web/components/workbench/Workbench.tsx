"use client";

// Workbench "Data Analyst": EL shell de la app — sidebar de análisis · lienzo
// (mapa con sus overlays, timeline y leyenda) · panel de datos a la derecha.
//
// Reutiliza SIN tocar: MapCanvas y todos los controles superpuestos del mapa, y el
// contenido de los paneles vía PANEL_REGISTRY. No hay drag-and-drop ni ventanas
// flotantes: disposición fija.
//
// El mapa ya no es intocable: la cabecera elige la vista (`SelectorVista`) — solo el
// mapa, mapa + panel de datos, o solo el panel. El panel reúne el inspector y el
// análisis (tabla, series, dispersión) en una columna REAL, no un overlay: el mapa
// encoge con ella y sus overlays se quedan en sus esquinas (`components/map/anclajes.ts`).

import { lazy, Suspense, useRef } from "react";
import { CLASE_SALTO } from "@/components/ui/salto";
import WorkbenchHeader from "./WorkbenchHeader";
import Sidebar from "./Sidebar";
import PanelDatos from "./PanelDatos";
import AsaPanel from "./AsaPanel";
import Timeline, { ID_CINTA } from "./Timeline";
import { AvisoSinDato } from "@/components/map/LeyendaFuente";
import Onboarding from "./Onboarding";
import BottomBar from "./BottomBar";
import AvisosVista, { ID_RESUMEN_LIENZO } from "./AvisosVista";
import MapCanvas from "@/components/map/MapCanvas";
import { useAppStore } from "@/lib/store";
import { useT } from "@/lib/i18n/navegacion";
import { enfocarZona, resolverLandmark, useF6 } from "@/lib/hooks/useF6";
import { useSyncSistemaClasificacion } from "@/lib/query/useSyncSistemaClasificacion";
import { VistaUrlProvider } from "@/lib/vista/VistaUrlProvider";
import { EsperarCartografias } from "@/lib/query/EsperarCartografias";
import ConfirmarNivel from "@/lib/vista/ConfirmarNivel";
import ResolverAmbitoEnlace from "@/lib/vista/ResolverAmbitoEnlace";
import { TerritoryDataProvider } from "@/lib/query/TerritoryDataProvider";
import { useVersionGeo } from "@/lib/query/versionGeo";
import { useSincronizarAnioVigente } from "@/lib/query/useAnioVigente";
import { useLineaTemporalUnica } from "@/lib/query/useEjeTiempo";
import { useCoherenciaEleccion } from "@/lib/dominios/electoral/useElecciones";

/** El lienzo: el `<main>` de la página. */
export const ID_LIENZO = "lienzo";

/**
 * El gancho del comparador de dos builds (`window.__dmVista`, `lib/query/territorio/exponerVista.ts`),
 * solo en los builds con `NEXT_PUBLIC_E2E_HOOKS=1`. Next sustituye la variable al compilar (siempre
 * tiene valor: `next.config.ts`): sin ella la condición es falsa, el `import()` queda en una rama
 * muerta y el módulo no llega al bundle.
 */
const ExponerVista =
  process.env.NEXT_PUBLIC_E2E_HOOKS === "1" ? lazy(() => import("@/lib/query/territorio/exponerVista")) : null;

/**
 * Las zonas que recorre F6, en orden (diseño §9.1): cabecera → rail → sección → mapa →
 * cinta → panel → barra inferior. Las etiquetas se resuelven al landmark de primer
 * nivel del shell (ver `useF6`).
 */
export const ZONAS_F6 = ["header", "nav", "section", "main", `#${ID_CINTA}`, "aside", "footer"] as const;

/** Un salto: invisible hasta que tiene el foco, y entonces arriba a la izquierda. */
const SALTO = CLASE_SALTO;

function Lienzo() {
  const t = useT();
  // Clasificación del sistema desde BD (fallback: constante del slice).
  useSyncSistemaClasificacion();
  // Un solo año para el mapa electoral, el de datos y el histórico.
  useLineaTemporalUnica();
  // La vista cuadra con su elección: una de fuera se mira en sus circunscripciones.
  useCoherenciaEleccion();

  const vista = useAppStore((s) => s.wbVista);
  const setVista = useAppStore((s) => s.setWbVista);
  const setPanelTab = useAppStore((s) => s.setWbPanelTab);

  const raiz = useRef<HTMLDivElement>(null);
  useF6(raiz, ZONAS_F6);

  /** Enfoca lo que dé `destino` cuando ya se ha pintado (si hubo que sacarlo de donde se ocultaba). */
  const enfocarTrasPintar = (destino: (r: HTMLElement) => HTMLElement | null) =>
    requestAnimationFrame(() => {
      const el = raiz.current && destino(raiz.current);
      if (el) enfocarZona(el);
    });
  const panel = (r: HTMLElement) => resolverLandmark(r, "aside");

  return (
    // `grid-cols-[minmax(0,1fr)]` no es decorativo: sin él la columna implícita se
    // dimensiona al max-content de la fila más ancha, y una cabecera que no quepa
    // ensancha el shell ENTERO —mapa incluido— por encima del viewport en vez de
    // recortarse ella. Con las cinco fichas la cabecera ya va al límite.
    <div
      ref={raiz}
      // `dvh` (con `h-screen` de reserva): en un móvil `100vh` cuenta la barra del navegador y
      // la BottomBar quedaba debajo de ella (§8).
      className="grid h-screen w-screen grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] overflow-hidden bg-surface-0 supports-[height:100dvh]:h-dvh"
    >
      {/* Primer elemento tabulable de la página: sin él, llegar al mapa con el
          teclado exige recorrer la cabecera entera y el rail cada vez.

          Enfoca el CANVAS de MapLibre, no el contenedor: el manejador de teclado
          del mapa (flechas para desplazarse, +/− para acercar) escucha en su propio
          canvas, así que dejar el foco en el div daba un salto que no servía para
          nada. El contenedor queda de reserva por si el mapa aún no ha montado. */}
      <button
        type="button"
        className={SALTO}
        onClick={() => {
          // En la vista «solo datos» el mapa está oculto y no admite el foco: primero
          // se le devuelve su sitio, y se enfoca cuando ya se ha pintado.
          if (vista === "datos") setVista("dividida");
          enfocarTrasPintar(
            (r) =>
              // Con la comparación activa hay dos mapas: el foco va al principal (la A).
              r.querySelector<HTMLElement>('[data-mapa="principal"] canvas.maplibregl-canvas') ??
              r.querySelector<HTMLElement>(`#${ID_LIENZO}`),
          );
        }}
      >
        {t("lienzo.saltarMapa")}
      </button>
      {/* Los otros dos destinos de §9.1. Igual que el del mapa: si la vista los tiene
          ocultos, primero se les devuelve su sitio. */}
      <button
        type="button"
        className={SALTO}
        onClick={() => {
          if (vista === "mapa") setVista("dividida");
          enfocarTrasPintar(panel);
        }}
      >
        {t("lienzo.saltarPanel")}
      </button>
      <button
        type="button"
        className={SALTO}
        onClick={() => {
          // La cinta va dentro del lienzo: en «solo datos» está oculta con él.
          if (vista === "datos") setVista("dividida");
          // Al control del año (el eje, que es el único de la cinta con su propio
          // `tabindex`), para poder moverlo con las flechas sin más; si no, a la cinta.
          enfocarTrasPintar((r) => {
            const cinta = r.querySelector<HTMLElement>(`#${ID_CINTA}`);
            return cinta?.querySelector<HTMLElement>('[role="slider"], [tabindex="0"]') ?? cinta;
          });
        }}
      >
        {t("lienzo.saltarCinta")}
      </button>

      <AvisosVista />
      <WorkbenchHeader />

      <div className="flex min-h-0 overflow-hidden">
        <Sidebar />
        {/* Mapa + panel de datos. Contenedor propio para que el ancho del panel se acote
            contra ESTE hueco y no contra el que incluye el sidebar. Por debajo de `lg`
            apila, mapa arriba y panel abajo (§8): en 768 no caben lado a lado el rail,
            una sección, 240 de mapa y 320 de panel. */}
        <div className="flex flex-1 min-w-0 min-h-0 flex-col lg:flex-row">
          {/* El `<main>` de la página (no hay otro: ni el layout ni `app/page.tsx` lo
              ponen). El resumen vivo del mapa —qué dato, qué año, qué fuente, cuánto
              cubre— es su descripción, y lo mantiene `AvisosVista`. */}
          <main
            id={ID_LIENZO}
            // Foco propio para que «Saltar al mapa» aterrice en algo y el teclado
            // pueda manejar el mapa: con el contenedor enfocado, MapLibre atiende las
            // flechas para desplazarse y +/− para acercar.
            tabIndex={-1}
            aria-label={t("lienzo.mapa")}
            aria-describedby={ID_RESUMEN_LIENZO}
            // En la vista «solo datos» el mapa se OCULTA, no se desmonta: MapCanvas es un
            // singleton y montarlo de nuevo perdería su estado y su contexto WebGL.
            className={`relative flex-1 min-w-0 min-h-0 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
              vista === "datos" ? "hidden" : ""
            }`}
          >
            {/* La alternativa al mapa (§9.3, punto 1): la Tabla tiene los mismos sujetos,
                valores y procedencia. Primer elemento del lienzo, visible al enfocarlo. */}
            <button
              type="button"
              className={SALTO}
              onClick={() => {
                // `setWbPanelTab` ya saca de «solo mapa» a la vista dividida.
                setPanelTab("tabla");
                enfocarTrasPintar(panel);
              }}
            >
              {t("lienzo.verComoTabla")}
            </button>
            <MapCanvas />
            <Timeline />
            <AvisoSinDato />
          </main>
          {/* En «solo mapa», por debajo de `lg`, queda el asa: la tira de pestañas que devuelve
              el panel con el dedo (§8). En escritorio su CSS la oculta. */}
          {vista !== "mapa" ? <PanelDatos /> : <AsaPanel />}
        </div>
      </div>

      <BottomBar />
      {/* Fuera del lienzo (§6.3): el lienzo se oculta en «solo datos», y los pasos se anclan
          también a la cabecera y al panel. Sus popovers van en un portal; aquí solo queda la
          capa muda que copia la caja del ancla (`position: fixed`, fuera de la rejilla). */}
      <Onboarding />
    </div>
  );
}

export default function Workbench() {
  // Vigila la versión de los territorios: si /admin/territorios cambia una forma o
  // una jerarquía, el mapa la vuelve a pedir con otra URL (ver `versionGeo.ts`).
  useVersionGeo();
  // Empuja al store el año al que mira la vista (`anioVigente`), que decide qué
  // reasignaciones con rango de fechas rigen. Una sola vez, aquí (ver el hook).
  useSincronizarAnioVigente();
  // La rehidratación del navegador ya NO se dispara aquí: la orquesta
  // `useVistaUrl` dentro del provider, porque el orden importa —primero el
  // localStorage, después el enlace, que manda sobre la pregunta— y ese orden
  // tiene que estar en un solo sitio.
  return (
    // Sin saber qué cartografías tienen fecha no se lee la URL ni se pide nada (fase 4, D9): si el
    // script de arranque falló, se espera a `?meta=1` con el HTML del servidor en pantalla.
    <Suspense fallback={null}>
      <EsperarCartografias>
        <VistaUrlProvider>
          {/* El pipeline territorial de la vista activa, calculado una sola vez para todo
              el shell (ver `TerritoryDataProvider`). */}
          <TerritoryDataProvider>
            {ExponerVista && (
              <Suspense fallback={null}>
                <ExponerVista />
              </Suspense>
            )}
            {/* El nivel de una vista llegada de fuera (enlace, escenario, vista), contra la jerarquía cargada. */}
            <ResolverAmbitoEnlace />
            <ConfirmarNivel />
            <Lienzo />
          </TerritoryDataProvider>
        </VistaUrlProvider>
      </EsperarCartografias>
    </Suspense>
  );
}
