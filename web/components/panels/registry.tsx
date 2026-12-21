import type { ReactNode } from "react";
import {
  Crosshair,
  GitBranch,
  Group,
  ListFilter,
  ScatterChart,
  LineChart,
  Blocks,
  Table,
  Database,
  Braces,
} from "lucide-react";
import InspectorPanel from "./InspectorPanel";
import DepuracionPanel from "./DepuracionPanel";
import GestorDatosPanel from "./GestorDatosPanel";
import GruposPanel from "./GruposPanel";
import QueryPanel from "./QueryPanel";
import ScatterPanel from "./ScatterPanel";
import SeriesPanel from "./SeriesPanel";
import ClassificationEditorPanel from "./ClassificationEditorPanel";
import EscenariosPanel from "./EscenariosPanel";
import TablaPanel from "./TablaPanel";
import { kindsOfrecidosEn, catalogo, type IdDominio } from "@/lib/core/medida";
import { INTERFAZ, type InterfazRegistrada } from "@/lib/dominios/interfaz";
import type { HuecoPanel, IconoPanel, ZonaPanel } from "@/lib/dominios/tipos";
import type { WbPanelTab, WbSeccion } from "@/lib/store/types";
import { t, type ClaveI18n, type Locale } from "@/lib/i18n";

/**
 * Identificador de panel: una sección del rail (`WbSeccion`) o una pestaña del panel de datos
 * (`WbPanelTab`), del núcleo o de un dominio. Fuente única: las claves de `PANEL_REGISTRY`.
 */
export type PanelId = WbSeccion | WbPanelTab;

/** Los paneles por id (`PANEL_REGISTRY`). */
export type RegistroPaneles = Record<string, PanelMeta>;

export interface PanelMeta {
  id: PanelId;
  /** El título: una clave, porque el registro se evalúa al importarse y aún no hay idioma. */
  claveTitulo: ClaveI18n;
  /** Una línea de qué hace el panel (tooltip del lanzador). Se lee con `blurbDe`. */
  claveBlurb: ClaveI18n;
  /** @deprecated en español; usa `tituloDe(id, activo, locale)` */
  readonly title: string;
  /** @deprecated en español; usa `blurbDe(id, locale)` */
  readonly blurb: string;
  icon: IconoPanel;
  /** Dónde vive: el rail, las pestañas de la ubicación o las de análisis de toda la vista. */
  zona: ZonaPanel;
  /** Su puesto en la zona (menor, antes): el rail, las pestañas y el cajón se ordenan por él. */
  orden: number;
  /**
   * El dominio que lo aporta (`InterfazDominio.paneles`); `null` = el núcleo. Uno de dominio solo
   * se ve mirando lo de su dominio (Reparto, Pactos y Editar, con una elección). Es la única
   * fuente de esa clasificación: el rail, las pestañas y la matriz dorada la leen de aquí.
   */
  dominio: IdDominio | null;
  /**
   * El hueco que tiene: si el dominio que se mira lo rellena (`InterfazDominio.huecos`), el
   * contenido y el título los pone él (el clasificador se llama «Bloques» con una elección). Se
   * lee con `tituloDe`, no a mano.
   */
  hueco?: HuecoPanel;
  /** Si se ve mirando el dominio `activo`, además de por su `dominio`. Ausente = siempre. */
  visible?(activo: IdDominio | null): boolean;
  render: () => ReactNode;
}

type BasePanel = Omit<PanelMeta, "title" | "blurb">;

/** Un panel a partir de sus claves. `title` y `blurb` se resuelven al leerlos, no al importar. */
function panel(base: BasePanel): PanelMeta {
  return {
    ...base,
    get title() {
      return t(base.claveTitulo);
    },
    get blurb() {
      return t(base.claveBlurb);
    },
  };
}

/**
 * ¿Ofrece la Dispersión algún eje mirando el dominio `activo`? Sus ejes son las medidas que se
 * ofrecen en la vista `dispersion` del núcleo (un indicador) o del dominio que se mira (con una
 * elección, la participación, el % de un partido…).
 */
export function hayEjesDispersion(activo: IdDominio | null): boolean {
  return kindsOfrecidosEn("dispersion").some((k) => {
    const d = catalogo().medida(k)?.dominio;
    return d === null || d === activo;
  });
}

/** Los paneles del núcleo: no dependen de la naturaleza del dato (algunos tienen hueco). */
const PANELES_NUCLEO: readonly BasePanel[] = [
  // ─ El rail, en el orden del flujo del analista (§3.4): elegir datos y codificación →
  // consultar/filtrar → agrupar y comparar → clasificar → guardar el análisis como escenario ─
  {
    id: "datos",
    claveTitulo: "paneles.registro.datos.titulo",
    icon: Database,
    claveBlurb: "paneles.registro.datos.blurb",
    zona: "rail",
    orden: 10,
    dominio: null,
    // Al final, lo del dominio que se mira (con una elección, los bloques de partidos).
    hueco: "gestor",
    render: () => <GestorDatosPanel />,
  },
  {
    id: "query",
    claveTitulo: "paneles.registro.query.titulo",
    icon: ListFilter,
    claveBlurb: "paneles.registro.query.blurb",
    zona: "rail",
    orden: 20,
    // Las condiciones se construyen con las métricas que se pueden leer (`kindsDeConsulta`) y los
    // items se enriquecen con los indicadores que pidan.
    dominio: null,
    render: () => <QueryPanel />,
  },
  {
    id: "comparacion",
    claveTitulo: "paneles.registro.comparacion.titulo",
    icon: Group,
    // Incluye, al final, las «Unidades del escenario» (fusionar y reasignar ubicaciones),
    // que fueron sección propia hasta el rail de cinco (§3.4): son operaciones sobre
    // ubicaciones, como los grupos.
    claveBlurb: "secciones.gruposBlurb",
    zona: "rail",
    orden: 30,
    dominio: null,
    // Bajo la barra de grupos, lo del dominio que se mira (con una elección, el reparto de
    // escaños de un grupo).
    hueco: "grupos",
    render: () => <GruposPanel />,
  },
  {
    id: "clasificador",
    // Las clases de valor del dato (tramos con etiqueta y color), para cualquier dato numérico.
    // Con una elección el dominio electoral rellena el hueco: partidos → «Bloques».
    claveTitulo: "secciones.clases",
    icon: Blocks,
    claveBlurb: "paneles.registro.clasificador.blurb",
    zona: "rail",
    orden: 40,
    dominio: null,
    hueco: "clasificar",
    render: () => <ClassificationEditorPanel />,
  },
  {
    id: "escenarios",
    claveTitulo: "paneles.registro.escenarios.titulo",
    icon: GitBranch,
    claveBlurb: "paneles.registro.escenarios.blurb",
    zona: "rail",
    orden: 50,
    // El workspace en BD y el árbol de escenarios valen para cualquier dato (un escenario
    // guarda ediciones de indicador); lo de un dominio va en su hueco (con una elección, las
    // transformaciones globales y las reglas de reparto).
    dominio: null,
    hueco: "escenarios",
    render: () => <EscenariosPanel />,
  },
  // ─ Las pestañas de la ubicación seleccionada: los dominios meten las suyas entre el
  // Inspector y la pestaña de depuración ─
  {
    id: "inspector",
    claveTitulo: "paneles.registro.inspector.titulo",
    icon: Crosshair,
    claveBlurb: "paneles.registro.inspector.blurb",
    zona: "ubicacion",
    orden: 10,
    dominio: null,
    render: () => <InspectorPanel />,
  },
  {
    id: "json",
    claveTitulo: "paneles.registro.json.titulo",
    icon: Braces,
    claveBlurb: "paneles.registro.json.blurb",
    zona: "ubicacion",
    orden: 90,
    // Depuración: vuelca lo que haya, sea el dominio que sea.
    dominio: null,
    render: () => <DepuracionPanel />,
  },
  // ─ Las pestañas de análisis de toda la vista ─
  {
    id: "tabla",
    claveTitulo: "paneles.registro.tabla.titulo",
    icon: Table,
    claveBlurb: "paneles.registro.tabla.blurb",
    zona: "analisis",
    orden: 10,
    dominio: null,
    render: () => <TablaPanel />,
  },
  {
    id: "series",
    claveTitulo: "paneles.registro.series.titulo",
    icon: LineChart,
    claveBlurb: "paneles.registro.series.blurb",
    zona: "analisis",
    orden: 20,
    // Lo del núcleo, la evolución del dato por periodos; con una elección, por elecciones.
    dominio: null,
    hueco: "series",
    render: () => <SeriesPanel />,
  },
  {
    id: "scatter",
    claveTitulo: "paneles.registro.scatter.titulo",
    icon: ScatterChart,
    claveBlurb: "paneles.registro.scatter.blurb",
    zona: "analisis",
    orden: 30,
    // Cualquier par de datos numéricos: dos indicadores, un indicador y el % de un partido…
    dominio: null,
    visible: hayEjesDispersion,
    render: () => <ScatterPanel />,
  },
];

/**
 * El registro de paneles: los del núcleo y los que aportan los dominios encendidos (`interfaz`),
 * por id. Un id repetido es un error de programación y lanza.
 */
export function componerPaneles(
  nucleo: readonly BasePanel[],
  interfaz: Pick<InterfazRegistrada, "paneles">,
): RegistroPaneles {
  const registro: RegistroPaneles = {};
  for (const base of [...nucleo, ...interfaz.paneles]) {
    if (Object.hasOwn(registro, base.id)) throw new Error(`Registro de paneles: el id «${base.id}» está repetido.`);
    registro[base.id] = panel(base);
  }
  return registro;
}

export const PANEL_REGISTRY: RegistroPaneles = componerPaneles(PANELES_NUCLEO, INTERFAZ);

/**
 * Los paneles de una zona que se ven mirando el dominio `activo` (el de `useDominioActivo`), en
 * su orden: los del núcleo y los del dominio activo, si lo son y si su `visible` lo deja. Recibe el
 * registro para que quien lo pinte (y sus pruebas) lo tome de un solo sitio.
 */
export function panelesVisibles(
  registro: Readonly<RegistroPaneles>,
  zona: ZonaPanel,
  activo: IdDominio | null,
): PanelMeta[] {
  return Object.values(registro)
    .filter((p) => p.zona === zona && (p.dominio === null || p.dominio === activo) && (p.visible?.(activo) ?? true))
    .sort((a, b) => a.orden - b.orden);
}

/** La clave del título de un panel mirando el dominio `activo`: la del hueco, si la rellena. */
export function claveTituloDe(id: PanelId, activo: IdDominio | null): ClaveI18n {
  const meta = PANEL_REGISTRY[id];
  return (meta.hueco && INTERFAZ.hueco(meta.hueco, activo)?.claveTitulo) || meta.claveTitulo;
}

/** El título de un panel mirando el dominio `activo` (el del hueco, si lo rellena). */
export function tituloDe(id: PanelId, activo: IdDominio | null, locale: Locale = "es"): string {
  return t(claveTituloDe(id, activo), undefined, locale);
}

/** La línea de qué hace un panel, para el tooltip de su lanzador. */
export function blurbDe(id: PanelId, locale: Locale = "es"): string {
  return t(PANEL_REGISTRY[id].claveBlurb, undefined, locale);
}
