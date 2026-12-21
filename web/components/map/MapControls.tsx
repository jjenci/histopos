"use client";

import {
  ArrowRightLeft,
  Compass,
  Eye,
  EyeOff,
  Info,
  Layers,
  LayoutGrid,
  MapPin,
  MousePointerClick,
  Shapes,
  X,
} from "lucide-react";
import { ANCLAJE, EN_MOVIL } from "@/components/map/anclajes";
import { cn } from "@/components/ui/cn";
import { useAppStore } from "@/lib/store";
import { useAmbito } from "@/lib/query/useAmbito";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import FronteraToolbar from "./FronteraToolbar";
import FuenteFronterasSelector from "./FuenteFronterasSelector";
import OpcionesMapaMovil from "./OpcionesMapaMovil";
import MapaBaseSelector from "./MapaBaseSelector";
import { MAX_FUSIONES, etiquetaPorDefecto } from "@/lib/store/fusionSlice";
import { codigosDelNivel, nombresDelNivel } from "@/lib/store/selectors";
import { TextoMarcado } from "@/components/ui/TextoMarcado";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { codigosDelModoLibre, fronteraOpera, padreAgrupable } from "@/lib/core/frontera";
import { etiquetaDeNivel } from "@/lib/core/hierarchy";
import { enMinuscula } from "@/lib/core/unidadDeNivel";
import { etiquetaNivel } from "@/lib/map/nombresMapa";
import { conArticuloIndeterminado } from "@/lib/i18n/articulos";

/**
 * Controles superpuestos al mapa: la barra de la frontera de detalle
 * (`FronteraToolbar`), el chip del modo libre, y atajos.
 *
 * Aquí YA NO se decide qué se está mirando. El breadcrumb («‹ España › Sevilla») y el
 * selector «Ver por: Países · Comunidades · …» se han retirado: duplicaban, encima del
 * mapa, las fichas «Ámbito» y «Granularidad» de la cabecera (`workbench/FichasVista`),
 * que escriben en el MISMO estado (`drillDown`/`drillUp`/`verNivel`) y ofrecen los
 * mismos niveles (`nivelesPorDebajo`). Eran cuatro superficies para dos decisiones, y
 * se habían ido añadiendo sin retirar las anteriores. El «volver» de un clic que daba
 * el breadcrumb vive ahora junto a la ficha «Ámbito», dentro de esa única barra.
 */
export default function MapControls() {
  const t = useT();
  const locale = useLocale();
  const { hierarchy } = useHierarchy();
  const nivel = useAppStore((s) => s.nivel);
  const { ambito } = useAmbito();
  const expandidas = useAppStore((s) => s.expandidas);
  const colapsadas = useAppStore((s) => s.colapsadas);
  const modoLibre = useAppStore((s) => s.modoLibre);
  const setModoLibre = useAppStore((s) => s.setModoLibre);
  const navegacionZoom = useAppStore((s) => s.navegacionZoom);
  const setNavegacionZoom = useAppStore((s) => s.setNavegacionZoom);
  const fichaHover = useAppStore((s) => s.fichaHover);
  const setFichaHover = useAppStore((s) => s.setFichaHover);
  const representacion = useAppStore((s) => s.representacion);
  const setRepresentacion = useAppStore((s) => s.setRepresentacion);
  const fronterasVisibles = useAppStore((s) => s.fronterasVisibles);
  const setFronterasVisibles = useAppStore((s) => s.setFronterasVisibles);
  const fronterasSuperiores = useAppStore((s) => s.fronterasSuperiores);
  const setFronterasSuperiores = useAppStore((s) => s.setFronterasSuperiores);
  const resetFrontera = useAppStore((s) => s.resetFrontera);
  const activeGroupId = useAppStore((s) => s.activeGroupId);
  const groups = useAppStore((s) => s.selectionGroups);
  const gruposVisibles = useAppStore((s) => s.gruposVisibles);
  const setGruposVisibles = useAppStore((s) => s.setGruposVisibles);
  const gruposEstilo = useAppStore((s) => s.gruposEstilo);
  const setGruposEstilo = useAppStore((s) => s.setGruposEstilo);
  const setInspectorFocoGrupo = useAppStore((s) => s.setInspectorFocoGrupo);
  const setWbPanelTab = useAppStore((s) => s.setWbPanelTab);
  const setWbSeccion = useAppStore((s) => s.setWbSeccion);
  const nivelActivo = useAppStore((s) => s.nivel);
  const crearFusion = useAppStore((s) => s.crearFusion);
  const fusiones = useAppStore((s) => s.fusiones);
  const reasignaciones = useAppStore((s) => s.reasignaciones);
  const fusionesVisibles = useAppStore((s) => s.fusionesVisibles);
  const setFusionesVisibles = useAppStore((s) => s.setFusionesVisibles);
  const onboardingDismissed = useAppStore((s) => s.onboardingDismissed);
  const { filasNivel, itemsBase } = useTerritoryData();

  // Frontera de detalle: opera donde el nivel de la vista tiene hijas que la vista sabe componer
  // (`fronteraOpera`, el mismo alcance que el gesto; fase 3, C11).
  const conFrontera = fronteraOpera(nivel, ambito, hierarchy);
  const fronteraActiva = conFrontera && (expandidas.length > 0 || colapsadas.length > 0);

  // Modo libre (opción C): el mapa muestra solo los grupos. Activo en cualquier nivel con algún miembro
  // de los grupos de ese nivel (`codigosDelModoLibre`). Toma el sitio de la barra de frontera.
  const gruposConDatos = groups.filter((g) => g.miembros.length > 0).length;
  const libreActivo = modoLibre && codigosDelModoLibre(groups, nivel).length > 0;

  // La pista del gesto, con las etiquetas de los niveles: «Alt + clic en una provincia para ver sus
  // municipios · Alt + Mayús + clic para agrupar por comunidades autónomas».
  const etiqueta = (n: string, numero: "sing" | "plur") =>
    enMinuscula(etiquetaNivel(n, etiquetaDeNivel(hierarchy, n, numero, locale), numero, locale));
  const nivelHijas = hierarchy.childLevel(nivel);
  const nivelPadre = padreAgrupable(nivel, ambito, hierarchy);
  const pista = conFrontera && nivelHijas
    ? [
        t("mapa.controles.pista.desplegar", {
          unidad: conArticuloIndeterminado(etiqueta(nivel, "sing"), locale),
          hijas: etiqueta(nivelHijas, "plur"),
        }),
        ...(nivelPadre ? [t("mapa.controles.pista.agrupar", { padres: etiqueta(nivelPadre, "plur") })] : []),
      ].join(" · ")
    : null;

  const activeGroup = activeGroupId ? groups.find((g) => g.id === activeGroupId) ?? null : null;

  return (
    <>
      {/* Interruptor del modo típico de navegación por zoom (abajo-izquierda) */}
      <button
        onClick={() => {
          const next = !navegacionZoom;
          setNavegacionZoom(next);
          // Al apagarlo, limpia el detalle que hubiera fijado el zoom (vuelve a
          // provincias homogéneas y al drill manual).
          if (!next) resetFrontera();
        }}
        aria-pressed={navegacionZoom}
        title={
          navegacionZoom
            ? t("mapa.controles.zoom.activa")
            : t("mapa.controles.zoom.activar")
        }
        data-testid="navegacion-zoom"
        className={`pointer-events-auto ${ANCLAJE.abajoIzquierda} ${EN_MOVIL.oculto} z-20 flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-1/95 backdrop-blur px-2 py-1 shadow-lg text-xs text-fg-muted hover:bg-surface-2 transition-colors`}
      >
        <Compass className={cn("h-3.5 w-3.5", navegacionZoom ? "text-accent" : "text-fg-subtle")} />
        <span className="font-medium text-fg">{t("lienzo.opcionesMapa.navegacionZoom")}</span>
        <span
          className={cn(
            "rounded px-1 py-0.5 text-2xs font-semibold uppercase tracking-wide",
            navegacionZoom ? "bg-accent text-accent-fg" : "bg-surface-2 text-fg-subtle",
          )}
        >
          {t(navegacionZoom ? "mapa.controles.zoom.on" : "mapa.controles.zoom.off")}
        </span>
      </button>

      {/* Ficha de información al pasar el cursor (arriba-derecha, bajo el zoom) */}
      <button
        onClick={() => setFichaHover(!fichaHover)}
        aria-pressed={fichaHover}
        title={
          fichaHover
            ? t("mapa.controles.ficha.activa")
            : t("mapa.controles.ficha.activar")
        }
        className={`pointer-events-auto ${ANCLAJE.derecha1} ${EN_MOVIL.oculto} z-20 flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-1/95 backdrop-blur px-2 py-1 shadow-lg text-2xs text-fg-muted hover:bg-surface-2 transition-colors`}
      >
        <Info className={cn("h-3.5 w-3.5", fichaHover ? "text-accent" : "text-fg-subtle")} />
        <span className="font-medium text-fg">{t("mapa.controles.ficha.nombre")}</span>
      </button>

      {/* Con qué fuente se dibujan las fronteras. Se pinta solo si el nivel ofrece
          más de una (hoy, el mundial); él mismo decide si aparece. */}
      <FuenteFronterasSelector />

      {/* En móvil (§8) los chips de esta columna y el de abajo a la izquierda se retiran
          (`EN_MOVIL.oculto`) y los reúne este menú, que ocupa su primer escalón. */}
      <OpcionesMapaMovil />
      {/* Qué se ve del mapa de fondo: solo la geografía o también lo actual. */}
      <MapaBaseSelector />

      {/* Cómo se dibuja el mapa: territorios como áreas o asentamientos como puntos.
          Con puntos, las líneas de frontera quedan como referencia y se pueden apagar. */}
      <div
        role="group"
        aria-label={t("lienzo.opcionesMapa.representacion")}
        className={`pointer-events-auto ${ANCLAJE.derecha5} ${EN_MOVIL.oculto} z-20 flex items-center gap-0.5 rounded-lg border border-border-strong bg-surface-1/95 backdrop-blur px-1 py-1 shadow-lg text-xs`}
      >
        {(
          [
            ["areas", t("lienzo.opcionesMapa.areas"), Shapes, t("mapa.controles.areasAyuda")],
            ["puntos", t("lienzo.opcionesMapa.asentamientos"), MapPin, t("mapa.controles.asentamientosAyuda")],
          ] as const
        ).map(([valor, etiqueta, Icono, ayuda]) => (
          <button
            key={valor}
            onClick={() => setRepresentacion(valor)}
            aria-pressed={representacion === valor}
            title={ayuda}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors",
              representacion === valor
                ? "bg-accent text-accent-fg font-medium"
                : "text-fg-muted hover:text-fg hover:bg-surface-2",
            )}
          >
            <Icono className="h-3.5 w-3.5" aria-hidden />
            {etiqueta}
          </button>
        ))}
        {/* La frontera gruesa del nivel superior (comunidades sobre provincias…), ya con
            las reasignaciones aplicadas. Siempre disponible: es lo que enseña el efecto de
            mover una ubicación, y en el mapa por puntos sigue a «Fronteras». */}
        <button
          onClick={() => setFronterasSuperiores(!fronterasSuperiores)}
          aria-pressed={fronterasSuperiores}
          aria-label={t("lienzo.opcionesMapa.fronterasSuperiores")}
          title={
            fronterasSuperiores
              ? t("mapa.controles.ocultarSuperiores")
              : t("mapa.controles.mostrarSuperiores")
          }
          className="ml-0.5 inline-flex items-center gap-1 rounded-md border-l border-border px-2 py-1 text-fg-muted hover:text-fg hover:bg-surface-2 transition-colors"
        >
          {fronterasSuperiores ? (
            <Eye className="h-3.5 w-3.5 text-accent" aria-hidden />
          ) : (
            <EyeOff className="h-3.5 w-3.5 text-fg-subtle" aria-hidden />
          )}
          <span className="hidden sm:inline">{t("lienzo.opcionesMapa.fronterasSuperiores")}</span>
        </button>
        {representacion === "puntos" && (
          <button
            onClick={() => setFronterasVisibles(!fronterasVisibles)}
            aria-pressed={fronterasVisibles}
            title={t(fronterasVisibles ? "mapa.controles.ocultarLineas" : "mapa.controles.mostrarLineas")}
            className="ml-0.5 inline-flex items-center gap-1 rounded-md border-l border-border px-2 py-1 text-fg-muted hover:text-fg hover:bg-surface-2 transition-colors"
          >
            {fronterasVisibles ? (
              <Eye className="h-3.5 w-3.5 text-accent" aria-hidden />
            ) : (
              <EyeOff className="h-3.5 w-3.5 text-fg-subtle" aria-hidden />
            )}
            {t("mapa.controles.fronteras")}
          </button>
        )}
      </div>

      {/* Dibujo de los grupos (arriba-derecha): verlos/ocultarlos y con qué estilo.
          Solo aparece si hay algún grupo con territorios que pintar. Va DEBAJO del
          chip de la ficha, que a su vez va debajo del control de zoom de MapLibre:
          los tres comparten esa esquina y ninguno debe taparse. */}
      {gruposConDatos > 0 && (
        <div className={`pointer-events-auto ${ANCLAJE.derecha2} ${EN_MOVIL.oculto} z-20 flex items-center gap-1 rounded-lg border border-border-strong bg-surface-1/95 backdrop-blur px-1 py-1 shadow-lg text-xs`}>
          <button
            onClick={() => setGruposVisibles(!gruposVisibles)}
            aria-pressed={!gruposVisibles}
            title={
              gruposVisibles
                ? t("mapa.controles.grupos.ocultar")
                : t("mapa.controles.grupos.mostrar")
            }
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-fg-muted hover:text-fg hover:bg-surface-2 transition-colors"
          >
            {gruposVisibles ? (
              <Eye className="h-3.5 w-3.5 text-accent" />
            ) : (
              <EyeOff className="h-3.5 w-3.5 text-fg-subtle" />
            )}
            <span className="font-medium text-fg">{t("mapa.controles.grupos.nombre")}</span>
          </button>
          <div
            className={cn(
              "flex items-center gap-0.5 border-l border-border pl-1",
              !gruposVisibles && "opacity-40",
            )}
          >
            {(
              [
                ["relleno", t("lienzo.opcionesMapa.relleno"), t("mapa.controles.grupos.rellenoAyuda")],
                ["frontera", t("lienzo.opcionesMapa.frontera"), t("mapa.controles.grupos.fronteraAyuda")],
              ] as const
            ).map(([valor, etiqueta, ayuda]) => (
              <button
                key={valor}
                onClick={() => {
                  setGruposEstilo(valor);
                  if (!gruposVisibles) setGruposVisibles(true);
                }}
                aria-pressed={gruposEstilo === valor}
                title={ayuda}
                className={cn(
                  "rounded-md px-2 py-1 transition-colors",
                  gruposEstilo === valor
                    ? "bg-accent text-accent-fg font-medium"
                    : "text-fg-muted hover:text-fg hover:bg-surface-2",
                )}
              >
                {etiqueta}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Modo libre activo: chip con salida (precede a la barra de frontera). */}
      {libreActivo ? (
        <div
          // Vuelve al primer escalón siempre: el breadcrumb, que era quien se lo
          // ocupaba al entrar en una comunidad, ya no está.
          className={`pointer-events-auto ${ANCLAJE.arribaIzquierda} z-20 flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-1/95 backdrop-blur px-2 py-1 shadow-lg text-xs text-fg-muted`}
        >
          <LayoutGrid className="h-3.5 w-3.5 text-accent" aria-hidden />
          <span className="font-medium text-fg">{t("mapa.controles.libre.nombre")}</span>
          <span className="text-fg-subtle">
            {t("mapa.controles.libre.aislados", { count: gruposConDatos })}
          </span>
          <button
            onClick={() => setModoLibre(false)}
            title={t("mapa.controles.libre.salirAyuda")}
            className="ml-1 inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-fg-muted hover:text-fg hover:bg-surface-2 transition-colors"
          >
            <X className="h-3 w-3" />
            {t("mapa.controles.libre.salir")}
          </button>
        </div>
      ) : (
        /* Barra de la frontera de detalle (arriba-izquierda): resumen + aplicar/guardar/
           borrar vistas de detalle + restablecer. Solo en la vista de toda España. */
        <FronteraToolbar />
      )}

      {/* Pista del gesto de niveles mixtos (abajo-centro), mientras no haya frontera */}
      {pista && !fronteraActiva && !libreActivo && onboardingDismissed && !activeGroup && (
        <div className={`pointer-events-none ${ANCLAJE.abajoCentro2} ${EN_MOVIL.oculto} z-20 flex items-center gap-1.5 rounded-full border border-border bg-surface-1/90 backdrop-blur px-3 py-1 shadow text-2xs text-fg-subtle`}>
          <Layers className="h-3 w-3 text-accent/80" />
          <span>
            <TextoMarcado texto={pista} claseNegrita="font-semibold text-fg-muted" />
          </span>
        </div>
      )}

      {/* Recordatorio de atajo mientras se construye un grupo (arriba-centro) */}
      {activeGroup && onboardingDismissed && (
        <div className={`pointer-events-none ${ANCLAJE.arribaCentro} ${EN_MOVIL.oculto} z-30 flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-1/95 backdrop-blur px-3 py-1 shadow-lg text-xs text-fg-muted`}>
          <MousePointerClick className="h-3.5 w-3.5 text-accent" />
          <span>
            <TextoMarcado
              texto={t("mapa.controles.pista.grupo", { grupo: activeGroup.label })}
              claseNegrita="font-semibold text-fg"
            />
          </span>
          {/* Atajo a la ficha agregada: el grupo ya no se cuela solo en el Inspector
              (añadir territorios no debe robar el foco), así que se pide explícitamente. */}
          <button
            className="pointer-events-auto text-accent hover:underline underline-offset-2 shrink-0"
            onClick={() => {
              setInspectorFocoGrupo(activeGroup.id);
              setWbPanelTab("inspector");
            }}
            title={t("mapa.controles.verFichaAyuda")}
          >
            {t("mapa.controles.verFicha")}
          </button>
          {/* Fusionar: el grupo deja de ser una lectura superpuesta y pasa a ser UNA
              ubicación (sus miembros desaparecen del mapa). Se gestiona en Grupos, en el
              bloque «Unidades del escenario», y allí se lleva la vista. */}
          {codigosDelNivel(activeGroup, nivelActivo).length >= 2 && fusiones.length < MAX_FUSIONES && (
            <button
              className="pointer-events-auto text-accent hover:underline underline-offset-2 shrink-0"
              onClick={() => {
                // Los nombres son los de las unidades del NIVEL EN PANTALLA: buscando en las
                // provincias, fusionar Cataluña (CCAA 09) se rotulaba «Burgos». Las filas que el
                // punto único conoce de ese nivel siguen ahí porque dentro de una comunidad
                // `itemsBase` sólo trae las suyas y el grupo puede tener otras.
                const nombreDe = nombresDelNivel([...filasNivel(nivelActivo, { real: true }), ...itemsBase], nivelActivo);
                const codigos = codigosDelNivel(activeGroup, nivelActivo);
                const id = crearFusion({
                  nivel: nivelActivo,
                  codigos,
                  label: etiquetaPorDefecto(codigos.map((c) => nombreDe.get(c) ?? c)),
                  color: activeGroup.color,
                });
                if (!id) return;
                setInspectorFocoGrupo(null);
                setWbSeccion("comparacion", "unidades");
                setWbPanelTab("inspector");
              }}
              title={t("mapa.controles.fusionarAyuda")}
            >
              {t("mapa.controles.fusionar")}
            </button>
          )}
        </div>
      )}

      {/* Chip de fusiones y de reasignaciones. Comparten pastilla (y esquina) a propósito:
          la columna derecha ya está repartida entre los overlays que aparecen y
          desaparecen, y una segunda pastilla debajo pisaría el selector de fronteras. */}
      {(fusiones.length > 0 || reasignaciones.length > 0) && (
        <div className={`pointer-events-auto ${ANCLAJE.derecha3} ${EN_MOVIL.oculto} z-20 flex items-center gap-1 rounded-lg border border-border-strong bg-surface-1/95 backdrop-blur px-2 py-1 shadow-lg text-xs`}>
          {fusiones.length > 0 && (
            <>
              <button
                className="text-fg-muted hover:text-fg"
                onClick={() => setFusionesVisibles(!fusionesVisibles)}
                title={
                  fusionesVisibles
                    ? t("mapa.controles.fusiones.verSeparadas")
                    : t("mapa.controles.fusiones.reaplicar")
                }
                aria-label={t("mapa.controles.fusiones.etiqueta")}
                aria-pressed={fusionesVisibles}
              >
                {fusionesVisibles ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>
              <button
                className="text-2xs text-fg-muted hover:text-fg"
                onClick={() => setWbSeccion("comparacion", "unidades")}
                title={t("secciones.unidades.abrir")}
              >
                {t("mapa.controles.fusiones.n", { count: fusiones.length })}
              </button>
            </>
          )}
          {fusiones.length > 0 && reasignaciones.length > 0 && (
            <span className="h-3 w-px bg-border-strong" aria-hidden />
          )}
          {reasignaciones.length > 0 && (
            <button
              className="inline-flex items-center gap-1 text-2xs text-fg-muted hover:text-fg"
              onClick={() => setWbSeccion("comparacion", "unidades")}
              title={t("secciones.unidades.abrirReasignaciones")}
            >
              <ArrowRightLeft className="h-3 w-3" aria-hidden />
              {t("mapa.controles.reasignaciones", { count: reasignaciones.length })}
            </button>
          )}
        </div>
      )}
    </>
  );
}
