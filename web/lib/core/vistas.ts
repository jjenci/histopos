// ─────────────────────────────────────────────────────────────────────────────
// VISTAS (tarea 15): el paquete «dato + lente + ámbito + muebles» con nombre.
//
// Una vista NO es un segundo formato de estado: es la PREGUNTA (qué se mide, dónde,
// cuándo y cómo se pinta — la misma que lleva la URL) más dos muebles que la URL no
// lleva y que dan sentido a la vista (qué ficha enseña el Inspector y qué pestaña del
// panel está abierta). Aplicarla es lo que ya hace un enlace: lo ausente vuelve al
// defecto, y NO se toca el análisis (grupos, fusiones, reasignaciones, simulaciones,
// consultas, clasificaciones).
//
// Este módulo es puro: tipos, saneado y reconciliación contra el catálogo. Aplicar
// (`vistasSlice`), persistir (`/api/escenarios`) y leer de la URL (`useVistaUrl`) están
// fuera.
//
// SANEADO. Una vista guardada vive en la BD compartida entre builds y sobrevive a los
// indicadores que referencia: `sanearVista` la deja siempre en una forma que este build
// sabe aplicar (lo que no entiende cae a su valor por defecto, como hace el store con
// las lentes desconocidas) y `reconciliarVista` la contrasta con el catálogo cuando
// llega. Una vista que no es un objeto no se aplica (`null`).
// ─────────────────────────────────────────────────────────────────────────────

import type { DatoActivo, DrillStep, Lens, Nivel, WbPanelTab, WbVista, WorkspacePayload } from "@/lib/store/types";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { sanearComparacion, sanearDato, sanearLente } from "@/lib/store/workspaceSchema";
import { esAsOfValido } from "@/lib/core/asOf";
import { cartografiaDe, segundaOpinionValida } from "@/lib/core/cartografia";
import { esRepresentacion, type Representacion } from "@/lib/core/puntos";
import { sanearTier, sanearVuelta, type Tier, type Vuelta } from "@/lib/core/eleccion";
import { comparacionAGuardar, type ComparacionGuardada, type Comparison } from "@/lib/core/compare";
import { expresionCasa } from "@/lib/core/ejeTiempo";
import {
  coincideConPreset,
  esHuecoId,
  inspectorPresets,
  itemKey,
  itemsDePreset,
  sanearItems,
  seleccionEfectiva,
  type HuecoId,
  type InspectorItem,
} from "@/lib/core/inspectorFields";
import { esPestanaRegistrada, VISTAS } from "@/components/workbench/disposicion";
import { esClaveNivel } from "@/lib/core/clave";
import type { IndicadorDisponible } from "@/lib/types";
import { t, type Locale } from "@/lib/i18n";

/** De dónde sale una vista: las que trae el build o las que el usuario guardó en la BD. */
export type OrigenVista = "defecto" | "guardada";

/** La selección del Inspector de una vista: un preset por su id o una lista propia. */
export type InspectorDeVista = { presetId: string } | { items: InspectorItem[] };

/** Preset al que cae una vista cuyo preset ya no existe. */
export const PRESET_VISTA_RESPALDO = "general";

export interface VistaPaquete {
  /** Slug (las de fábrica) o uuid del escenario (las guardadas). */
  id: string;
  nombre: string;
  descripcion: string;
  // ── La pregunta ──────────────────────────────────────────────────────────
  dato: DatoActivo;
  lens: Lens;
  nivel: Nivel;
  drillPath: DrillStep[];
  fuenteFronteras: string | null;
  /** Ausente = sin segunda opinión (una vista guardada antes de que existiera). */
  segundaOpinion?: string | null;
  asOf: string | null;
  representacion: Representacion;
  /**
   * En su forma GUARDADA (`comparacionAGuardar`): la de siempre, que es la que lee un build anterior
   * (la B de otra elección, `{ eleccionId, vuelta?, tier? }`; fase 5, P8c1). Se aplica a través del
   * workspace, que la lee con `sanearComparacion`.
   */
  comparacion: ComparacionGuardada | null;
  /** Ausente = se queda la elección que hubiera (una vista de Política no elige país). */
  eleccionId?: string;
  /**
   * La vuelta y el tier de la elección: la 1.ª y la 2.ª vuelta francesas son dos mapas.
   * Una vista guardada sin ellos (anterior a guardarlos) abre en la 1.ª, como siempre.
   */
  vuelta: Vuelta;
  tier: Tier;
  /** ¿Se dibujan las fronteras? Ausente al guardar = sí, el valor de siempre. */
  fronterasVisibles: boolean;
  /** Autocompletar la frontera de detalle. Ausente = se queda el que hubiera. */
  autocompletar?: boolean;
  // ── Los muebles que dan sentido a la vista ───────────────────────────────
  inspector: InspectorDeVista;
  panel: WbPanelTab;
  /** Ausente = se queda la disposición del lienzo que hubiera. */
  wbVista?: WbVista;
  /**
   * Lo que la vista no puede enseñar porque no hay fuente cargada (religión, régimen…).
   * Siempre derivado de los ítems `hueco` del Inspector: se guarda para que se pueda
   * contar sin resolver el preset, nunca como una segunda fuente de verdad.
   */
  huecos: HuecoId[];
}

const esObjeto = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);

/** Un paso de drill bien formado. Un camino con un eslabón malo se tira ENTERO. */
const esDrillStep = (d: unknown): d is DrillStep =>
  esObjeto(d) && typeof d.nivel === "string" && d.nivel !== "" && typeof d.codigo === "string" && d.codigo !== "";

/** Los items de un Inspector de vista, resueltos. */
export function itemsDeInspector(i: InspectorDeVista): InspectorItem[] {
  return "items" in i ? i.items : itemsDePreset(i.presetId);
}

/** Los huecos que declara una selección, sin repetir y en orden. */
export function huecosDeItems(items: readonly InspectorItem[]): HuecoId[] {
  const out: HuecoId[] = [];
  for (const it of items) if (it.tipo === "hueco" && !out.includes(it.id)) out.push(it.id);
  return out;
}

function sanearInspector(raw: unknown): InspectorDeVista {
  if (esObjeto(raw)) {
    if (typeof raw.presetId === "string" && inspectorPresets().some((p) => p.id === raw.presetId))
      return { presetId: raw.presetId };
    const items = sanearItems(raw.items);
    if (items && items.length > 0) return { items };
  }
  return { presetId: PRESET_VISTA_RESPALDO };
}

/**
 * Valida y normaliza una vista leída de la BD, de la URL o de un payload cualquiera.
 * `null` si no es un objeto: no se aplica. Idempotente: sanear dos veces es sanear una.
 */
export function sanearVista(raw: unknown, locale: Locale = "es"): VistaPaquete | null {
  if (!esObjeto(raw)) return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const nombre =
    typeof raw.nombre === "string" && raw.nombre.trim()
      ? raw.nombre.trim().slice(0, 200)
      : t("nucleo.vistas.nombrePorDefecto", undefined, locale);
  const inspector = sanearInspector(raw.inspector);
  return {
    id,
    nombre,
    descripcion: typeof raw.descripcion === "string" ? raw.descripcion.slice(0, 2000) : "",
    dato: sanearDato(raw.dato) ?? { ...DATO_INICIAL },
    lens: sanearLente(raw.lens) ?? { kind: "politico" },
    // De un nivel se mira la FORMA (`Nivel` es una clave de dato): qué niveles hay lo dice la
    // jerarquía cargada, que no está cuando se sanea (las de fábrica se leen al cargar el módulo).
    nivel: esClaveNivel(raw.nivel) ? raw.nivel : "pais",
    drillPath: Array.isArray(raw.drillPath) && raw.drillPath.every(esDrillStep) ? raw.drillPath : [],
    fuenteFronteras:
      typeof raw.fuenteFronteras === "string" && raw.fuenteFronteras ? raw.fuenteFronteras : null,
    ...(segundaOpinionValida(cartografiaDe(raw.fuenteFronteras as string | null), cartografiaDe(raw.segundaOpinion as string | null))
      ? { segundaOpinion: raw.segundaOpinion as string }
      : {}),
    asOf: esAsOfValido(raw.asOf) ? raw.asOf : null,
    representacion: esRepresentacion(raw.representacion) ? raw.representacion : "areas",
    // Una B que es una simulación no tiene dónde vivir en una vista: se descarta.
    comparacion: comparacionAGuardar(sanearComparacion(raw.comparacion, () => false)),
    ...(typeof raw.eleccionId === "string" && raw.eleccionId ? { eleccionId: raw.eleccionId } : {}),
    vuelta: sanearVuelta(raw.vuelta),
    tier: sanearTier(raw.tier),
    fronterasVisibles: raw.fronterasVisibles !== false,
    ...(typeof raw.autocompletar === "boolean" ? { autocompletar: raw.autocompletar } : {}),
    inspector,
    // Registrada (del núcleo o de un dominio encendido); la que no se vea cae al pintarla.
    panel: esPestanaRegistrada(raw.panel) ? raw.panel : "inspector",
    ...(typeof raw.wbVista === "string" && (VISTAS as readonly string[]).includes(raw.wbVista)
      ? { wbVista: raw.wbVista as WbVista }
      : {}),
    huecos: huecosDeItems(itemsDeInspector(inspector)),
  };
}

/** El bloque `vista` de un payload de workspace que reproduce la pregunta de la vista. */
export function vistaAWorkspaceVista(p: VistaPaquete): NonNullable<WorkspacePayload["vista"]> {
  return {
    ...(p.eleccionId ? { eleccionId: p.eleccionId } : {}),
    nivel: p.nivel,
    lens: p.lens,
    dato: p.dato,
    drillPath: p.drillPath,
    expandidas: [],
    colapsadas: [],
    modoLibre: false,
    fuenteFronteras: p.fuenteFronteras,
    segundaOpinion: p.segundaOpinion ?? null,
    asOf: p.asOf,
    representacion: p.representacion,
    fronterasVisibles: p.fronterasVisibles,
    comparacion: p.comparacion,
    vuelta: p.vuelta,
    tier: p.tier,
    ...(p.autocompletar !== undefined ? { autocompletar: p.autocompletar } : {}),
  };
}

/** Lo que de un estado entra en una vista guardada. */
export interface EstadoParaVista {
  dato: DatoActivo;
  lens: Lens;
  nivel: Nivel;
  drillPath: DrillStep[];
  fuenteFronteras: string | null;
  segundaOpinion?: string | null;
  asOf: string | null;
  representacion: Representacion;
  comparacion: Comparison | null;
  eleccionId: string;
  vuelta: Vuelta;
  tier: Tier;
  fronterasVisibles: boolean;
  autocompletar: boolean;
  inspectorPresetId: string;
  inspectorPresetManual: boolean;
  inspectorItems: InspectorItem[];
  wbPanelTab: WbPanelTab;
  wbVista: WbVista;
}

/**
 * La selección del Inspector que se ESTÁ viendo: la guardada o, si nadie la fijó a mano
 * ni la editó, la del dominio de lo que se mira (las tres reglas de `presetSegunDominio`).
 * Es lo que hace `useInspectorVista`, sin React: una vista guardada tiene que recordar lo
 * que el usuario veía, no lo que quedó en el store.
 */
export function inspectorEfectivo(
  s: Pick<
    EstadoParaVista,
    "dato" | "lens" | "fuenteFronteras" | "inspectorPresetId" | "inspectorPresetManual" | "inspectorItems"
  >,
): InspectorDeVista {
  const { presetId, items } = seleccionEfectiva(s);
  return coincideConPreset(items, presetId) ? { presetId } : { items };
}

/**
 * «Guardar como vista»: el paquete de lo que se está mirando. La comparación contra una
 * simulación no cabe (la simulación no viaja en la vista) y se omite.
 */
export function paqueteDeEstado(
  s: EstadoParaVista,
  meta: { id: string; nombre: string; descripcion?: string },
): VistaPaquete {
  const inspector = inspectorEfectivo(s);
  const cmp = s.comparacion && !("versionId" in s.comparacion.b) ? comparacionAGuardar(s.comparacion) : null;
  return {
    id: meta.id,
    nombre: meta.nombre,
    descripcion: meta.descripcion ?? "",
    dato: s.dato,
    lens: s.lens,
    nivel: s.nivel,
    drillPath: s.drillPath,
    fuenteFronteras: s.fuenteFronteras,
    ...(s.segundaOpinion ? { segundaOpinion: s.segundaOpinion } : {}),
    asOf: s.asOf,
    representacion: s.representacion,
    comparacion: cmp,
    eleccionId: s.eleccionId,
    vuelta: s.vuelta,
    tier: s.tier,
    fronterasVisibles: s.fronterasVisibles,
    autocompletar: s.autocompletar,
    inspector,
    panel: s.wbPanelTab,
    wbVista: s.wbVista,
    huecos: huecosDeItems(itemsDeInspector(inspector)),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Reconciliar con el catálogo
// ─────────────────────────────────────────────────────────────────────────────

export interface Reconciliacion {
  paquete: VistaPaquete;
  /** Lo que se ha tenido que cambiar, dicho para quien abre la vista. Vacío = nada. */
  avisos: string[];
}

/**
 * Contrasta una vista con el catálogo de indicadores. El catálogo cuesta segundos en
 * frío, así que se aplica la vista tal cual y se reconcilia al llegar.
 *
 *  · indicador del mapa ausente ⇒ el mapa se queda sin dato (y se avisa);
 *  · expresión que el indicador ya no publica ⇒ la automática;
 *  · edición fijada (`sourceId`) o dataset que el indicador ya no tiene ⇒ la vigente;
 *  · campo del Inspector cuyo indicador ya no existe ⇒ se quita.
 */
export function reconciliarVista(
  p: VistaPaquete,
  catalogo: readonly IndicadorDisponible[],
  locale: Locale = "es",
): Reconciliacion {
  const avisos: string[] = [];
  const porCodigo = new Map(catalogo.map((i) => [i.codigo, i] as const));
  let dato = p.dato;

  const m = dato.metrica;
  if (m && m.kind === "indicador") {
    const ind = porCodigo.get(m.codigo);
    if (!ind) {
      avisos.push(t("nucleo.vistas.avisos.indicadorAusente", { codigo: m.codigo }, locale));
      dato = { ...DATO_INICIAL };
    } else {
      if (
        dato.dimensiones &&
        ind.expresiones.length > 0 &&
        !ind.expresiones.some((e) => expresionCasa(e.dimensiones, dato.dimensiones, ind.expresionDefecto))
      ) {
        avisos.push(t("nucleo.vistas.avisos.expresionAusente", { nombre: ind.nombre }, locale));
        dato = { ...dato, dimensiones: null };
      }
      const edicion = dato.vintage;
      if (edicion.modo === "fijado" && !ind.fuentes.some((f) => f.sourceId === edicion.sourceId)) {
        avisos.push(t("nucleo.vistas.avisos.edicionAusente", { nombre: ind.nombre }, locale));
        dato = { ...dato, vintage: { modo: "vigente" } };
      }
      const dataset = dato.dataset;
      if (dataset && !ind.fuentes.some((f) => f.dataset === dataset)) {
        avisos.push(t("nucleo.vistas.avisos.fuenteAusente", { nombre: ind.nombre }, locale));
        dato = { ...dato, dataset: null };
      }
      if (dato.fuentesExtra) {
        const vivas = dato.fuentesExtra.filter((f) =>
          ind.fuentes.some((x) => (f.sourceId ? x.sourceId === f.sourceId : x.dataset === f.dataset)),
        );
        if (vivas.length !== dato.fuentesExtra.length) {
          avisos.push(t("nucleo.vistas.avisos.fuenteExtraAusente", { nombre: ind.nombre }, locale));
          dato = { ...dato, fuentesExtra: vivas };
          if (vivas.length === 0) delete dato.fuentesExtra;
        }
      }
    }
  }

  let inspector = p.inspector;
  if ("items" in inspector) {
    const vivos = inspector.items.filter(
      (it) => it.tipo !== "campo" || it.metrica.kind !== "indicador" || porCodigo.has(it.metrica.codigo),
    );
    if (vivos.length !== inspector.items.length) {
      avisos.push(t("nucleo.vistas.avisos.camposAusentes", { count: inspector.items.length - vivos.length }, locale));
      inspector = { items: vivos };
    }
  }

  if (avisos.length === 0) return { paquete: p, avisos };
  return { paquete: { ...p, dato, inspector, huecos: huecosDeItems(itemsDeInspector(inspector)) }, avisos };
}

/** Las claves de los ítems del Inspector de una vista (para comparar tablas de campos). */
export const clavesDeVista = (p: VistaPaquete): string[] => itemsDeInspector(p.inspector).map(itemKey);

/** ¿Es un uuid? Distingue una vista guardada de un slug de fábrica en `?vista=`. */
export const esUuid = (s: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** Un id de hueco leído de fuera. Reexportado para quien solo trae este módulo. */
export { esHuecoId };
