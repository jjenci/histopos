"use client";

// Sidebar del workbench: rail de secciones + panel de la sección abierta. Las
// secciones siguen el flujo de análisis (datos → consultas → grupos → bloques →
// escenarios) y REUTILIZAN el contenido de los paneles del registry (los
// componentes de panel son autónomos).
//
// El rail DICE cómo se llama cada sección: con el panel abierto, el nombre va
// junto al icono; plegado, el `blurb` del registry se enseña en un `Tooltip` de
// verdad (antes era un `title` del navegador, que tarda un segundo, no se puede
// enfocar con el teclado y no se lee en táctil). Seis iconos sin etiqueta era
// adivinar dónde está cada cosa.
//
// Responsive (§8): no se monta por debajo de `md`, y por debajo de `lg` abrir una
// sección pliega el panel de datos (`seccionYPanel.ts`).

import { useAppStore } from "@/lib/store";
import { PANEL_REGISTRY, panelesVisibles, tituloDe } from "@/components/panels/registry";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { Tooltip } from "@/components/ui/Tooltip";
import { useDesde } from "@/lib/hooks/usePuntoCorte";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { WbSeccion } from "@/lib/store/types";
import { alternarSeccion } from "./seccionYPanel";

export default function Sidebar() {
  const t = useT();
  const locale = useLocale();
  const seccionPersistida = useAppStore((s) => s.wbSeccion);
  const activo = useDominioActivo()?.id ?? null;
  const montado = useDesde("md");

  // Las secciones las da el registro de paneles (zona `rail`, en su orden): el flujo del
  // analista, elegir datos y codificación → consultar/filtrar → agrupar y comparar →
  // clasificar → guardar el análisis como escenario versionado. Cinco (§3.4): fusionar y
  // reasignar ubicaciones viven dentro de Grupos («Unidades del escenario»), y «clasificador»
  // se rotula Clases, o Bloques si el dominio que se mira rellena su hueco (`tituloDe`). El
  // rail es del núcleo (un dominio solo aporta pestañas, `ZonaPanelDominio`): sus ids son
  // secciones del store.
  const secciones = panelesVisibles(PANEL_REGISTRY, "rail", activo).map((p) => p.id as WbSeccion);
  // La sección abierta se DERIVA (no se corrige el store): si la que había deja de
  // verse, el rail se plega —abrir otra en su lugar sería decidir por el usuario—, y al
  // volver a lo que se miraba reaparece donde estaba.
  const seccion =
    seccionPersistida && secciones.includes(seccionPersistida) ? seccionPersistida : null;
  const abierto = seccion !== null;

  // En móvil el sidebar no se monta: es MODO CONSULTA (mirar, navegar,
  // compartir). Las cinco decisiones de la vista siguen estando en las fichas de
  // la cabecera y en Ctrl+K; lo que se queda fuera son las secciones de edición,
  // que no caben ni se manejan con el dedo. El `hidden md:flex` lo oculta mientras
  // tanto: el servidor no sabe el ancho y lo pinta, y se desmonta al hidratar.
  if (!montado) return null;

  return (
    <div className="hidden md:flex min-h-0 shrink-0">
      <nav
        className={`flex flex-col gap-1 py-2 border-r border-border bg-surface-1 ${
          abierto ? "w-40 px-2 items-stretch" : "w-11 px-1.5 items-center"
        }`}
        aria-label={t("workbench.rail.secciones")}
      >
        {secciones.map((id) => {
          const meta = { ...PANEL_REGISTRY[id], title: tituloDe(id, activo, locale) };
          const Icon = meta.icon;
          const activa = seccion === id;
          const boton = (
            <button
              key={id}
              className={`inline-flex items-center h-8 rounded-md border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${
                abierto ? "w-full gap-2 px-2" : "w-8 justify-center"
              } ${
                activa
                  ? "bg-accent text-accent-fg border-accent"
                  : "border-transparent text-fg-muted hover:text-fg hover:bg-surface-2"
              }`}
              onClick={() => alternarSeccion(id)}
              aria-label={meta.title}
              // `aria-pressed` dice «está seleccionado»; `aria-expanded` dice que
              // además despliega un panel. Sin él, un lector de pantalla no anuncia
              // que el botón abre nada.
              aria-pressed={activa}
              aria-expanded={activa}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {abierto && (
                <span className="truncate text-xs font-medium">{meta.title}</span>
              )}
            </button>
          );
          // Con el panel abierto el nombre ya está a la vista: el tooltip solo
          // hace falta cuando el rail es de iconos.
          return abierto ? (
            boton
          ) : (
            <Tooltip key={id} content={t(meta.claveBlurb)} placement="right">
              {boton}
            </Tooltip>
          );
        })}
      </nav>

      {/* Panel de la sección abierta */}
      {seccion && (
        <section className="w-[340px] min-h-0 flex flex-col border-r border-border bg-surface-0">
          <div className="flex items-center justify-between px-3 h-8 border-b border-border shrink-0">
            <span className="text-xs font-semibold text-fg-muted uppercase tracking-wide">
              {tituloDe(seccion, activo, locale)}
            </span>
            <button
              className="text-fg-subtle hover:text-fg text-xs focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
              onClick={() => alternarSeccion(seccion)}
              title={t("workbench.rail.plegar")}
              aria-label={t("workbench.rail.plegar")}
            >
              ⟨
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-auto"><ErrorBoundary que={tituloDe(seccion, activo, locale)}>{PANEL_REGISTRY[seccion].render()}</ErrorBoundary></div>
        </section>
      )}
    </div>
  );
}
