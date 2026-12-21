// ─────────────────────────────────────────────────────────────────────────────
// Qué muestra el Inspector de la ubicación seleccionada — configurable.
//
// El Inspector deja de tener un layout fijo (el electoral) y pasa a renderizar una
// SELECCIÓN de elementos, que el usuario compone con «+ añadir» y quita con «×»:
//
//   · CAMPO     un valor escalar de la ubicación: cualquier `QueryMetric` sin
//               parámetros (participación, censo, votantes…) o un indicador
//               (`{kind:"indicador", codigo}`: población, PIB, renta…).
//   · RELACIÓN  una sección de lista o de detalle ligada a la ubicación. El núcleo trae
//               una, el desglose por ubicaciones inferiores; las demás las registra cada
//               dominio (`Dominio.seccionesInspector` sus ids, sin React, y
//               `InterfazDominio.seccionesInspector` sus componentes): los partidos y los
//               escaños, las mesas, el gobierno de un país…
//
// Las SELECCIONES PREDETERMINADAS del núcleo son configuración (fase 2, E20): viven en
// `lib/config/vistasSistema.json` (`seleccionesInspector`), junto a las vistas de sistema que las
// usan, y este módulo solo las lee y las valida. Las de cada dominio, en su dominio
// (`Dominio.presetsInspector`: «Elecciones» es del electoral). «Economía y demografía» (la marcada
// `defecto`) muestra el retrato socioeconómico de la ubicación. El usuario puede partir de una y
// editarla; su selección se persiste en el navegador (persist del store), no en BD.
// ─────────────────────────────────────────────────────────────────────────────

import CONFIG from "@/lib/config/vistasSistema.json";
import { metricDescriptors } from "@/lib/core/metrics";
import type { Lens, QueryMetric } from "@/lib/store/types";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { vistaParaCartografia } from "@/lib/core/datoActivo";
import { idDominioActivo } from "@/lib/core/dominioActivo";
import { catalogo } from "@/lib/core/medida";
import { destacadaPorId } from "@/lib/core/destacadas";
import { versionMetaDato } from "@/lib/core/metaDato";
import { memoPorIdioma } from "@/lib/core/porIdioma";
import { RELACIONES_NUCLEO } from "@/lib/core/seccionesInspector";
import { esClaveI18n, t, type ClaveI18n, type Locale } from "@/lib/i18n";

/**
 * Una sección del Inspector, por su id: la del núcleo (`RELACION_INFERIORES`) o una que
 * registra un dominio encendido (`esRelacionInspector`). Abierta: el núcleo no sabe qué
 * secciones aportan los dominios.
 */
export type InspectorRelacion = string;

export { RELACION_INFERIORES, RELACIONES_NUCLEO, type DescriptorRelacion } from "./seccionesInspector";

/** ¿Es `id` una sección que este build sabe pintar: la del núcleo o una de un dominio encendido? */
export function esRelacionInspector(id: unknown): id is InspectorRelacion {
  return (
    typeof id === "string" && (Object.hasOwn(RELACIONES_NUCLEO, id) || catalogo().seccionesInspector().includes(id))
  );
}

/**
 * Lo que una vista NO puede enseñar porque no hay fuente cargada. Un hueco es un ítem
 * del Inspector (`{tipo:"hueco", id}`) que se pinta como una fila «sin fuente» con su
 * motivo: la regla de la tarea 15 es que una vista nunca inventa un dato ni lo calla.
 * Catálogo cerrado en código.
 */
const IDS_HUECO = ["partido_gobernante", "regimen_politico", "religion", "lengua", "armamento", "efectivos"] as const;

export type HuecoId = (typeof IDS_HUECO)[number];

export const huecosInspector = memoPorIdioma((locale): Record<HuecoId, { label: string; motivo: string }> => ({
  partido_gobernante: {
    label: t("nucleo.inspector.hueco.partidoGobernante.label", undefined, locale),
    // Ya no es un hueco de ninguna vista por defecto: el partido se muestra en «Gobierno»
    // (tarea 08). La entrada se queda para que una vista guardada que lo lleve no se rompa.
    motivo: t("nucleo.inspector.hueco.partidoGobernante.motivo", undefined, locale),
  },
  regimen_politico: {
    label: t("nucleo.inspector.hueco.regimenPolitico.label", undefined, locale),
    motivo: t("nucleo.inspector.hueco.regimenPolitico.motivo", undefined, locale),
  },
  religion: {
    label: t("nucleo.inspector.hueco.religion.label", undefined, locale),
    motivo: t("nucleo.inspector.hueco.religion.motivo", undefined, locale),
  },
  lengua: {
    label: t("nucleo.inspector.hueco.lengua.label", undefined, locale),
    motivo: t("nucleo.inspector.hueco.lengua.motivo", undefined, locale),
  },
  armamento: {
    label: t("nucleo.inspector.hueco.armamento.label", undefined, locale),
    motivo: t("nucleo.inspector.hueco.armamento.motivo", undefined, locale),
  },
  efectivos: {
    label: t("nucleo.inspector.hueco.efectivos.label", undefined, locale),
    motivo: t("nucleo.inspector.hueco.efectivos.motivo", undefined, locale),
  },
}));

/** @deprecated usa huecosInspector(locale) */
export const HUECOS = huecosInspector("es");

export const esHuecoId = (x: unknown): x is HuecoId =>
  typeof x === "string" && (IDS_HUECO as readonly string[]).includes(x);

/** Un elemento de la vista del Inspector. */
export type InspectorItem =
  | { tipo: "campo"; metrica: QueryMetric }
  | { tipo: "relacion"; relacion: InspectorRelacion }
  | { tipo: "hueco"; id: HuecoId };

export interface InspectorPreset {
  id: string;
  label: string;
  descripcion: string;
  items: InspectorItem[];
  /**
   * La selección es la de una VISTA de sistema (`lib/core/vistasSistema.ts`). No sale como botón
   * en el selector del Inspector —las vistas se eligen en su menú de la cabecera— salvo
   * que sea la activa.
   */
  deVista?: boolean;
}

/**
 * Una selección predeterminada que registra un dominio (`Dominio.presetsInspector`): datos sin
 * React, con su rótulo por clave porque el registro se evalúa al importarse y aún no hay idioma.
 * El registro la pone en el catálogo (`CatalogoMedidas.presetsInspector`).
 */
export interface PresetInspectorDominio {
  id: string;
  claveLabel: ClaveI18n;
  claveDescripcion: ClaveI18n;
  items: readonly InspectorItem[];
}

const esObjeto = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);

/** Las selecciones del fichero de configuración, sin leer. */
const seleccionesCrudas = (config: unknown): unknown[] =>
  esObjeto(config) && Array.isArray(config.seleccionesInspector) ? config.seleccionesInspector : [];

/**
 * Un ítem de una selección del fichero. Además de los del Inspector, `{tipo: "destacada", id}`: una
 * expresión destacada del catálogo (`destacadas.ts`) por su id, como campo; si el catálogo no la
 * tiene, el campo no sale (es un dato, y el Inspector no se cae por él). Una sección se queda
 * aunque este build no la tenga: la de un dominio apagado la quita `inspectorPresets`, sin error.
 * Lo demás pasa por el saneado de lo persistido (`esInspectorItem`): lo que no vale se descarta con
 * un error en la consola.
 */
function leerItem(raw: unknown, preset: string): InspectorItem[] {
  if (esObjeto(raw) && raw.tipo === "destacada" && typeof raw.id === "string") {
    const d = destacadaPorId(raw.id);
    return d ? [{ tipo: "campo", metrica: { kind: "indicador", codigo: d.indicador, dimensiones: { ...d.dimensiones } } }] : [];
  }
  if (esObjeto(raw) && raw.tipo === "relacion" && typeof raw.relacion === "string" && raw.relacion) {
    return [{ tipo: "relacion", relacion: raw.relacion }];
  }
  // Una copia: el store no debe poder compartir objetos con el fichero importado.
  if (esInspectorItem(raw)) return [JSON.parse(JSON.stringify(raw)) as InspectorItem];
  console.error(`[vistasSistema] la selección «${preset}» descarta un ítem que no es del Inspector: ${JSON.stringify(raw)}`);
  return [];
}

/** Una selección del fichero que vale como tal, antes de leer sus ítems. */
interface SeleccionValida {
  id: string;
  claveLabel: ClaveI18n;
  claveDescripcion: ClaveI18n;
  items: readonly unknown[];
  deVista: boolean;
  defecto: boolean;
}

/**
 * Las selecciones de un fichero que valen como tales, en su orden: con id, sin repetirlo, con sus
 * claves del diccionario y con lista de ítems. Las demás, a `descartar` con su motivo. Es la misma
 * criba para la tabla (`leerSeleccionesInspector`) y para la selección de partida (`PRESET_DEFECTO`).
 */
function seleccionesValidas(config: unknown, descartar: (id: string, motivo: string) => void): SeleccionValida[] {
  const out: SeleccionValida[] = [];
  for (const raw of seleccionesCrudas(config)) {
    if (!esObjeto(raw) || typeof raw.id !== "string" || !raw.id) {
      descartar("?", "no es un objeto con «id»");
      continue;
    }
    const id = raw.id;
    if (out.some((p) => p.id === id)) {
      descartar(id, "id repetido");
      continue;
    }
    if (!esClaveI18n(raw.claveLabel) || !esClaveI18n(raw.claveDescripcion)) {
      descartar(id, "«claveLabel» o «claveDescripcion» no son claves del diccionario");
      continue;
    }
    if (!Array.isArray(raw.items)) {
      descartar(id, "no trae «items»");
      continue;
    }
    out.push({
      id,
      claveLabel: raw.claveLabel,
      claveDescripcion: raw.claveDescripcion,
      items: raw.items,
      deVista: raw.deVista === true,
      defecto: raw.defecto === true,
    });
  }
  return out;
}

/**
 * Las selecciones de un fichero de configuración (`seleccionesInspector`), en su orden y con los
 * textos en `locale`. Una sin id, con un id repetido, sin claves del diccionario o sin lista de
 * ítems se descarta con un error en la consola. Pura salvo por ese aviso: la usan la tabla de este
 * módulo y los tests, con otro fichero.
 */
export function leerSeleccionesInspector(config: unknown, locale: Locale = "es"): InspectorPreset[] {
  const descartar = (id: string, motivo: string) =>
    console.error(`[vistasSistema] la selección del Inspector «${id}» se descarta: ${motivo}`);
  return seleccionesValidas(config, descartar).map((p) => ({
    id: p.id,
    label: t(p.claveLabel, undefined, locale),
    descripcion: t(p.claveDescripcion, undefined, locale),
    ...(p.deVista ? { deVista: true } : {}),
    items: p.items.flatMap((it) => leerItem(it, p.id)),
  }));
}

/**
 * La selección de partida de un fichero: la marcada `defecto` entre las que valen; si ninguna la
 * lleva, la primera que vale, con un aviso; sin ninguna, `""` (y `getPreset` cae a lo que haya).
 * Las que no valen ya las avisa la tabla al construirse: aquí se criban en silencio.
 */
export function presetDefectoDe(config: unknown): string {
  const validas = seleccionesValidas(config, () => {});
  const marcada = validas.find((p) => p.defecto);
  if (marcada) return marcada.id;
  console.error(
    validas.length > 0
      ? `[vistasSistema] ninguna selección válida del Inspector lleva la marca «defecto»: se toma la primera, «${validas[0].id}»`
      : "[vistasSistema] no hay ninguna selección válida del Inspector: no hay selección de partida",
  );
  return validas[0]?.id ?? "";
}

/**
 * La selección de quien no mira nada de un dominio (un indicador, sin dato) y la de partida del
 * store: la marcada `defecto` en el fichero, «Economía y demografía». Un dominio aporta la suya
 * cuando lo que se mira es suyo (`Dominio.presetInspector`).
 */
export const PRESET_DEFECTO: string = presetDefectoDe(CONFIG);

/**
 * Selecciones predeterminadas del núcleo, las del fichero. Las de los dominios van delante
 * (`inspectorPresets`). Por idioma y por versión de los metadatos del dato: una destacada puede
 * llegar después.
 *
 * Las de las vistas nombran secciones de dominios (`gobierno`, `ultima_eleccion`,
 * `pertenencias`) por su id: son configuración. Con el dominio apagado, su sección no está y la
 * selección sale sin ella.
 */
const presetsNucleo = memoPorIdioma((locale): InspectorPreset[] => leerSeleccionesInspector(CONFIG, locale), versionMetaDato);

/**
 * Las selecciones predeterminadas de este build: las de los dominios encendidos, en el orden del
 * registro, y después las del núcleo. Sin las secciones que no están (las de un dominio apagado).
 */
export function inspectorPresets(locale: Locale = "es"): InspectorPreset[] {
  const deDominios = catalogo()
    .presetsInspector()
    .map(
      (p): InspectorPreset => ({
        id: p.id,
        label: t(p.claveLabel, undefined, locale),
        descripcion: t(p.claveDescripcion, undefined, locale),
        items: [...p.items],
      }),
    );
  return [...deDominios, ...presetsNucleo(locale)].map((p) => ({
    ...p,
    items: p.items.filter((it) => it.tipo !== "relacion" || esRelacionInspector(it.relacion)),
  }));
}

/**
 * Qué selección predeterminada rige ahora mismo. Tres reglas, en este orden:
 *
 *   1. Si el usuario eligió un preset a mano, manda él y no se le vuelve a mover.
 *   2. Si la selección está EDITADA (añadió o quitó campos), manda ella: cambiar de
 *      dato no puede tirar el trabajo de nadie.
 *   3. Si no, la selección sigue a lo que se mira: la del dominio activo
 *      (`presetDominio`, su `Dominio.presetInspector`) o, si no aporta ninguna, la del núcleo.
 *      El Inspector enseñaba escaños, partidos y mesas —con su «Sin resultado electoral en
 *      esta ubicación»— mientras el mapa pintaba el PIB, porque el preset solo cambiaba a mano.
 */
export function presetSegunDominio(opts: {
  presetDominio: string | null | undefined;
  presetGuardado: string;
  manual: boolean;
  esPreset: boolean;
}): string {
  const { presetDominio, presetGuardado, manual, esPreset } = opts;
  if (manual || !esPreset) return presetGuardado;
  return presetDominio ?? PRESET_DEFECTO;
}

/** Lo que decide qué selección se ve: lo que se mira y lo guardado en el store. */
export interface EstadoSeleccionInspector {
  dato: { metrica: QueryMetric | null };
  lens: Lens;
  fuenteFronteras: string | null;
  inspectorPresetId: string;
  inspectorPresetManual: boolean;
  inspectorItems: InspectorItem[];
}

/**
 * La selección que aporta el dominio de lo que se mira (`Dominio.presetInspector`, en el
 * catálogo), sobre la cartografía de la vista como el dominio activo (`useDominioActivo`):
 * mirando una elección, «Elecciones». `null` si no se mira nada de un dominio que aporte una.
 */
export function presetDelDominioActivo(s: Pick<EstadoSeleccionInspector, "dato" | "lens" | "fuenteFronteras">): string | null {
  const vista = vistaParaCartografia(s.dato.metrica, s.lens, s.fuenteFronteras);
  return catalogo().presetInspector(idDominioActivo(vista.metrica, vista.lens));
}

/**
 * La selección que se ESTÁ viendo (las tres reglas de `presetSegunDominio`): su preset, sus items
 * y si son los del preset tal cual. Sin React: la usan el Inspector (`useInspectorVista`), las
 * ediciones del store (que parten de lo que se ve, no de lo guardado) y «Guardar como vista».
 */
export function seleccionEfectiva(s: EstadoSeleccionInspector): {
  presetId: string;
  items: InspectorItem[];
  esPreset: boolean;
} {
  const esPreset = coincideConPreset(s.inspectorItems, s.inspectorPresetId);
  const presetId = presetSegunDominio({
    presetDominio: presetDelDominioActivo(s),
    presetGuardado: s.inspectorPresetId,
    manual: s.inspectorPresetManual,
    esPreset,
  });
  return { presetId, esPreset, items: presetId === s.inspectorPresetId ? s.inspectorItems : itemsDePreset(presetId) };
}

/**
 * La selección con este id; si no está, la de partida; si tampoco (un fichero de configuración
 * roto), la primera que haya y, sin ninguna, una vacía: el Inspector se queda sin campos, pero
 * la app arranca.
 */
export function getPreset(id: string, locale: Locale = "es"): InspectorPreset {
  const presets = inspectorPresets(locale);
  return (
    presets.find((p) => p.id === id) ??
    presets.find((p) => p.id === PRESET_DEFECTO) ??
    presets[0] ?? { id: PRESET_DEFECTO, label: "", descripcion: "", items: [] }
  );
}

/** Items de una selección predeterminada (copia: el preset es inmutable). */
export function itemsDePreset(id: string): InspectorItem[] {
  return getPreset(id).items.map((it) => ({ ...it }));
}

/** Identidad de un item (para no duplicar al añadir y como key de React). */
export function itemKey(item: InspectorItem): string {
  if (item.tipo === "relacion") return `rel:${item.relacion}`;
  if (item.tipo === "hueco") return `hueco:${item.id}`;
  const m = item.metrica;
  const extra =
    m.kind === "indicador"
      ? `:${claveEfectiva(m.codigo, m.dimensiones)}:${JSON.stringify(m.variante ?? {})}:${m.periodo ?? ""}:${m.fuente ?? ""}`
      : "";
  return `campo:${m.kind}${extra}`;
}

export function mismoItem(a: InspectorItem, b: InspectorItem): boolean {
  return itemKey(a) === itemKey(b);
}

/** Métricas de los campos de una selección (lo que hay que resolver/cargar). */
export function metricasDeItems(items: InspectorItem[]): QueryMetric[] {
  return items.flatMap((it) => (it.tipo === "campo" ? [it.metrica] : []));
}

/** ¿La selección coincide con la de un preset (mismo orden y elementos)? */
export function coincideConPreset(items: InspectorItem[], presetId: string): boolean {
  const base = getPreset(presetId).items;
  return base.length === items.length && base.every((it, i) => mismoItem(it, items[i]));
}

// ── Validación de lo que llega del almacenamiento persistido ─────────────────

function esQueryMetric(v: unknown): v is QueryMetric {
  if (!v || typeof v !== "object") return false;
  const kind = (v as { kind?: unknown }).kind;
  const descriptores = metricDescriptors();
  if (typeof kind !== "string" || !(kind in descriptores)) return false;
  // Solo se admiten campos SIN parámetros y el indicador (que trae `codigo`): son los
  // que el selector del Inspector puede producir. Cualquier otra cosa se descarta.
  if (kind === "indicador") return typeof (v as { codigo?: unknown }).codigo === "string";
  return descriptores[kind as QueryMetric["kind"]].param === "none";
}

/** Type-guard de un item venido de localStorage (formato antiguo/corrupto → fuera). */
export function esInspectorItem(v: unknown): v is InspectorItem {
  if (!v || typeof v !== "object") return false;
  const tipo = (v as { tipo?: unknown }).tipo;
  if (tipo === "relacion") {
    return esRelacionInspector((v as { relacion?: unknown }).relacion);
  }
  if (tipo === "campo") return esQueryMetric((v as { metrica?: unknown }).metrica);
  if (tipo === "hueco") return esHuecoId((v as { id?: unknown }).id);
  return false;
}

/** Saneado de una selección persistida: filtra items inválidos y duplicados. */
export function sanearItems(v: unknown): InspectorItem[] | null {
  if (!Array.isArray(v)) return null;
  const vistos = new Set<string>();
  const out: InspectorItem[] = [];
  for (const it of v) {
    if (!esInspectorItem(it)) continue;
    const k = itemKey(it);
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push(it);
  }
  return out;
}
