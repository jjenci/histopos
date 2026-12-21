// Los CASOS del dorado de URLs del punto único (generalización, fase 0, P4; fase 2, E5): las
// coordenadas que fija en el store, y cómo se fijan. Salen de `urlsPuntoUnico.test.tsx` (fase 3,
// S1) para que el comparador de dos builds abra las MISMAS vistas en el navegador:
// `vistasComparar.test.ts` las escribe como enlaces en `e2e/vistas-comparar.json`.
//
// Cambiar un caso cambia los dos dorados: regenera los dos y revisa los diffs.

import { useAppStore } from "@/lib/store";
import type { DatoActivo, DrillStep, Nivel, QueryMetric } from "@/lib/store/types";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { MEDIDA_RESULTADO } from "@/lib/dominios/electoral/resultado";
import type { UbicacionReasignada } from "@/lib/types";
import { CLAVE_COMUNIDAD, CLAVE_MUNICIPIO, CLAVE_PAIS, CLAVE_PROVINCIA } from "./_paisesPorClave";

export const ES = "generales-2023-07-23";
export const BT = "de-bundestag-2025-02-23";

// ── Coordenadas ──────────────────────────────────────────────────────────────────

/** Lo que el caso fija en el store; el resto queda como al abrir la aplicación. */
export interface Caso {
  id: string;
  nivel: Nivel;
  drillPath?: DrillStep[];
  fuenteFronteras?: string | null;
  asOf?: string | null;
  autocompletar?: boolean;
  /** `null` = la elección activa: el resultado electoral (`{ kind: "resultado" }`), salvo `sinDato`. */
  indicador: { codigo: string; dimensiones: Record<string, string> | null } | null;
  /** Sin dato (`metrica: null`) y con el mapa político: el aterrizaje. Solo con `indicador: null`. */
  sinDato?: true;
  eleccionId?: string;
  paisEleccion?: string[] | null;
  /**
   * El resto del recorte del dato activo (`reqDe`): periodo, edición fijada (`fuente=`),
   * dataset y variante. Sin ellos, el dato va «el más reciente, de la fuente vigente».
   */
  recorte?: { periodo?: string; fuente?: string; dataset?: string; variante?: Record<string, string> };
  /** Reasignaciones del escenario (activan las peticiones por hijo del plan de ámbito). */
  reasignaciones?: UbicacionReasignada[];
}

const TOTAL = { normalizacion: "total" };
/** PIB per cápita en dólares corrientes de mercado: la expresión mundial (pide la población de peso). */
const PIB_PC_USD = { conversion: "mercado", moneda: "USD", normalizacion: "per_capita", precios: "corrientes" };
/** PIB per cápita en euros: la expresión de la contabilidad regional española. */
const PIB_PC_EUR = { conversion: "ninguna", moneda: "EUR", normalizacion: "per_capita", precios: "corrientes" };

const poblacion = { codigo: "poblacion", dimensiones: TOTAL };
const pibPcUsd = { codigo: "pib", dimensiones: PIB_PC_USD };
const pibPcEur = { codigo: "pib", dimensiones: PIB_PC_EUR };

// Burgos por su clave (`id:N`, su entidad; fase 3, C6a), la de las respuestas grabadas.
export const PROV_09: DrillStep = { nivel: "provincia", codigo: CLAVE_PROVINCIA["09"] };
// El municipio de Burgos por su clave (fase 3, C7).
const MUNI_09059: DrillStep = { nivel: "municipio", codigo: CLAVE_MUNICIPIO["09059"] };
// Los países por su clave (`id:N`, su entidad; fase 3, C3), la de las respuestas grabadas.
const FRA: DrillStep = { nivel: "pais", codigo: CLAVE_PAIS.FRA };
// Una región de Francia por su entidad (Auvergne-Rhône-Alpes): desde C2b los niveles bajo los
// países son servidos (su clave, la profundidad) y sus unidades se nombran por su entidad.
const REGION_FRA: DrillStep = { nivel: "1", codigo: "id:566721" };
const DEU: DrillStep = { nivel: "pais", codigo: CLAVE_PAIS.DEU };

/** La tabla del § 1.2 del plan de la fase 0, en su orden. */
export const CASOS: Caso[] = [
  { id: "pais · null · poblacion total", nivel: "pais", indicador: poblacion },
  { id: "pais · null · pib per cápita", nivel: "pais", indicador: pibPcUsd },
  { id: "pais · natural_earth · poblacion total", nivel: "pais", fuenteFronteras: "natural_earth", indicador: poblacion },
  { id: "pais · natural_earth · pib per cápita", nivel: "pais", fuenteFronteras: "natural_earth", indicador: pibPcUsd },
  {
    id: "pais · openhistoricalmap 1900 · poblacion total", nivel: "pais",
    fuenteFronteras: "openhistoricalmap", asOf: "1900", indicador: poblacion,
  },
  {
    id: "pais · cliopatria 1500 · poblacion total", nivel: "pais",
    fuenteFronteras: "cliopatria", asOf: "1500", indicador: poblacion,
  },
  { id: "subregion · null · pib per cápita", nivel: "subregion", indicador: pibPcUsd },
  { id: "nacion España · null · pib per cápita · autocompletar", nivel: "nacion", indicador: pibPcEur },
  { id: "nacion España · null · pib per cápita · sin autocompletar", nivel: "nacion", autocompletar: false, indicador: pibPcEur },
  { id: "ccaa España · null · pib per cápita · autocompletar", nivel: "ccaa", indicador: pibPcEur },
  { id: "ccaa España · null · pib per cápita · sin autocompletar", nivel: "ccaa", autocompletar: false, indicador: pibPcEur },
  { id: "provincia España · null · poblacion total", nivel: "provincia", indicador: poblacion },
  { id: "provincia España · null · deuda_pde_pib", nivel: "provincia", indicador: { codigo: "deuda_pde_pib", dimensiones: null } },
  { id: "municipio provincia 09 · null · poblacion total", nivel: "municipio", drillPath: [PROV_09], indicador: poblacion },
  {
    id: "seccion municipio 09059 · null · renta", nivel: "seccion", drillPath: [PROV_09, MUNI_09059],
    indicador: { codigo: "renta", dimensiones: null },
  },
  { id: "1 FRA · null · pib per cápita", nivel: "1", drillPath: [FRA], indicador: pibPcUsd },
  { id: "1 FRA · natural_earth · pib per cápita", nivel: "1", drillPath: [FRA], fuenteFronteras: "natural_earth", indicador: pibPcUsd },
  { id: "2 id:566721 · null · poblacion total", nivel: "2", drillPath: [FRA, REGION_FRA], indicador: poblacion },
  {
    id: "circunscripcion DEU Bundestag · null · poblacion total", nivel: "circunscripcion", drillPath: [DEU],
    eleccionId: BT, paisEleccion: ["DEU", "DE", CLAVE_PAIS.DEU], indicador: poblacion,
  },
  { id: "seccion municipio 09059 · null · sin métrica", nivel: "seccion", drillPath: [PROV_09, MUNI_09059], indicador: null },
  { id: "1 FRA · null · sin métrica", nivel: "1", drillPath: [FRA], indicador: null },
  // Huecos que encontró el verificador del P4: sin estos dos, mutar `periodo` o `fuente` en
  // `urlDe` (`useIndicadorData.ts`), o la rama de peticiones por hijo de `useTerritoryData`,
  // no rompía el dorado. El recorte va completo: periodo con edición fijada (la `fuente=`
  // manda sobre el dataset, `reqDe`), y periodo con dataset y variante.
  {
    id: "pais · null · pib per cápita · periodo 2020 · edición fijada", nivel: "pais", indicador: pibPcUsd,
    recorte: { periodo: "2020", fuente: "imf_weo_2026_10" },
  },
  {
    id: "provincia España · null · poblacion total · periodo 2021 · dataset y variante", nivel: "provincia",
    indicador: poblacion, recorte: { periodo: "2021", dataset: "ine_datos_abiertos", variante: { sexo: "total" } },
  },
  // La Rioja con Burgos dentro, pidiendo municipios: el plan de ámbito pide además los de
  // Burgos por su cuenta (`porHijoGeom`/`porHijoRes`, `useTerritoryData.ts`, «Una petición
  // por cada unidad que ha ENTRADO»).
  {
    id: "municipio La Rioja con Burgos reasignada · null · sin métrica", nivel: "municipio",
    // La Rioja, por su clave (fase 3, C5a).
    drillPath: [{ nivel: "ccaa", codigo: CLAVE_COMUNIDAD["17"] }], indicador: null,
    reasignaciones: [
      { id: "r-burgos", hijo: { nivel: "provincia", codigo: CLAVE_PROVINCIA["09"] }, padre: { nivel: "ccaa", codigo: CLAVE_COMUNIDAD["17"] } },
    ],
  },
  // Fase 3, C7: Álava con el Condado de Treviño dentro, pidiendo municipios: los municipios por su
  // clave por el cargador genérico (`/api/geom?ambito=<Álava>&nivel=3`), la pieza movida en su origen
  // (la respuesta de Burgos, la misma consulta) y su padre en la BD, que la jerarquía no conoce: el
  // `padre` de su ámbito en `/api/ubicaciones` (ya no se corta su código).
  {
    id: "municipio Álava con Treviño reasignado · null · sin métrica", nivel: "municipio",
    drillPath: [{ nivel: "provincia", codigo: CLAVE_PROVINCIA["01"] }], indicador: null,
    reasignaciones: [
      { id: "r-trevino", hijo: { nivel: "municipio", codigo: CLAVE_MUNICIPIO["09109"] }, padre: { nivel: "provincia", codigo: CLAVE_PROVINCIA["01"] } },
    ],
  },
  // Fase 2, E5: SIN DATO. El aterrizaje (el mundo por países con el mapa político) y la misma
  // pregunta por provincias de España: ninguna petición electoral (enmienda 8 del plan).
  ...aterrizajes(),
];

/** Los casos «sin dato» (filas nuevas de E5), con el mapa político. */
export function aterrizajes(): Caso[] {
  return [
    { id: "aterrizaje · pais · sin dato · politico", nivel: "pais", indicador: null, sinDato: true },
    { id: "sin dato · provincias de toda España · politico", nivel: "provincia", indicador: null, sinDato: true },
    { id: "sin dato · comunidades · politico", nivel: "ccaa", indicador: null, sinDato: true },
  ];
}

/** Los enlaces fríos: la URL con la que se abre la aplicación. */
export const ENLACES_FRIOS = ["d=resultado&n=provincia", "n=pais", `n=pais&sel=${CLAVE_PAIS.ESP}`, "n=subregion"] as const;

// ── El caso en el store ──────────────────────────────────────────────────────────

/** El estado del store al cargar (antes de que ningún caso lo toque). */
export const INICIAL = useAppStore.getState();

/** Deja el store como la coordenada del caso; el resto, como al abrir la aplicación. */
export function aplicarCaso(c: Caso) {
  useAppStore.setState(INICIAL, true);
  const dato: DatoActivo = c.indicador
    ? {
        ...DATO_INICIAL,
        metrica: { kind: "indicador", codigo: c.indicador.codigo } satisfies QueryMetric,
        dimensiones: c.indicador.dimensiones,
        periodo: c.recorte?.periodo ?? null,
        dataset: c.recorte?.dataset ?? null,
        variante: c.recorte?.variante ?? null,
        vintage: c.recorte?.fuente ? { modo: "fijado", sourceId: c.recorte.fuente } : { modo: "vigente" },
      }
    : c.sinDato
      ? DATO_INICIAL
      : { ...DATO_INICIAL, metrica: MEDIDA_RESULTADO };
  useAppStore.setState({
    eleccionId: c.eleccionId ?? ES,
    paisEleccion: c.paisEleccion ?? null,
    vuelta: 1,
    tier: 1,
    nivel: c.nivel,
    drillPath: c.drillPath ?? [],
    expandidas: [],
    colapsadas: [],
    viewportBbox: null,
    modoLibre: false,
    fuenteFronteras: c.fuenteFronteras ?? null,
    asOf: c.asOf ?? null,
    selectionGroups: [],
    autocompletar: c.autocompletar ?? true,
    fusiones: [],
    fusionesVisibles: true,
    vistaUrlPendiente: false,
    fronterasSuperiores: true,
    reasignaciones: c.reasignaciones ?? [],
    virtuales: [],
    anioVigente: null,
    simVersions: [],
    activeVersionId: "real",
    activeGlobalVersionId: null,
    dato,
  });
}
