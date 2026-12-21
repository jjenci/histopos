// ─────────────────────────────────────────────────────────────────────────────
// VARIAS FUENTES PARA UN MISMO DATO: lista por prioridad y combinación por territorio.
//
// El dato activo guarda su fuente PRIMARIA donde siempre (`dataset` + `vintage`) y las
// demás en `fuentesExtra`. Nadie fuera de aquí tendría que mirar esa partición: la
// lista se lee con `fuentesDe` y se escribe con `conFuentes`, que al mover una fuente
// a la cabeza la traslada a `dataset`/`vintage`. Con una sola fuente el dato es byte a
// byte el de antes (sin `fuentesExtra`), y así lo serializan la URL y el workspace.
//
// La combinación es pura: cada territorio toma la primera fuente que lo cubre, pero
// las observaciones van antes que las reconstrucciones. Un valor agregado desde los
// municipios de una fuente no debe ganarle a la observación directa de otra: sería
// cambiar un dato publicado por una estimación solo por el orden de la lista.
//
// No hay conversión de unidades: solo se combinan fuentes que publican la MISMA
// expresión (`dimensiones`) al nivel activo y en la misma unidad que la primaria. La
// unidad la decide la expresión, no el proveedor.
// ─────────────────────────────────────────────────────────────────────────────

import type { DatoActivo, FuenteElegida } from "@/lib/store/types";
import type { IndicadorCobertura, IndicadorDisponible, IndicadorFuente } from "@/lib/types";
import { expresionCasa } from "./ejeTiempo";
import { enRangos, type ResolucionFuente } from "./resolucionFuente";
import { esDerivadoTerritorial, type Procedencia } from "./procedencia";
import type { FlagsLicencia } from "./licencias";
import { celdaDe, claveDeRanura, type ValoresFila } from "./fila";
import { memoPorIdioma } from "./porIdioma";
import { t, type Locale } from "@/lib/i18n";
import {
  claveEfectiva,
  cumpleDefecto,
  hayDimensiones,
  partirClaveEfectiva,
  type Dimensiones,
} from "./claveIndicador";

export type { FuenteElegida };

/** Tope de fuentes por dato (primaria incluida): cada una es una petición más por periodo. */
export const MAX_FUENTES = 4;

/**
 * Marca de agregado cuyos miembros vienen de fuentes distintas (`agregar`). No es un
 * id de fuente válido: ninguno empieza por `*`.
 */
export const FUENTE_MIXTA = "*varias";

export function etiquetaFuenteMixta(locale: Locale = "es"): string {
  return t("nucleo.fuentes.mixta", undefined, locale);
}

/** Trama con la que el mapa marca los territorios de cada fuente no primaria. */
export type PatronFuente = "puntos" | "horizontal" | "cruz";

/**
 * Posición en la lista → trama. La primaria va lisa. (La diagonal a 45° de «reconstruido»
 * se retiró del mapa a petición del usuario: lo reconstruido se marca con «≈» fuera de él.)
 */
const PATRONES: readonly (PatronFuente | null)[] = [null, "puntos", "horizontal", "cruz"];

export function patronDe(posicion: number): PatronFuente | null {
  return PATRONES[posicion] ?? null;
}

/**
 * Trazo de cada fuente en una serie temporal con «una línea por fuente»: la primaria
 * continua y las demás discontinuas, distintas entre sí. El color sigue siendo el
 * sujeto, así que el trazo es lo único que dice la fuente (con el nombre en la leyenda).
 */
const TRAZOS: readonly (string | undefined)[] = [undefined, "6 3", "2 3", "8 3 2 3"];

export function trazoDe(posicion: number): string | undefined {
  return TRAZOS[posicion];
}

/** Id estable de una fuente de la lista: la edición si está fijada, si no el dataset. */
export function idFuente(f: FuenteElegida): string {
  return f.sourceId ?? f.dataset!;
}

/** ¿Es una `FuenteElegida` utilizable (al menos dataset o edición)? */
export function esFuenteValida(f: unknown): f is FuenteElegida {
  if (!f || typeof f !== "object") return false;
  const x = f as { dataset?: unknown; sourceId?: unknown };
  const ds = x.dataset === null || x.dataset === undefined || (typeof x.dataset === "string" && x.dataset !== "");
  const sid = x.sourceId === undefined || (typeof x.sourceId === "string" && x.sourceId !== "");
  return ds && sid && (typeof x.dataset === "string" || typeof x.sourceId === "string");
}

/** Forma canónica (sin claves vacías), para que dos iguales serialicen igual. */
function canonica(f: FuenteElegida): FuenteElegida {
  return { dataset: f.dataset ?? null, ...(f.sourceId ? { sourceId: f.sourceId } : {}) };
}

/** Valida, deduplica (por id, gana la primera) y recorta a `MAX_FUENTES`. */
export function normalizarFuentes(lista: readonly unknown[]): FuenteElegida[] {
  const out: FuenteElegida[] = [];
  const vistos = new Set<string>();
  for (const f of lista) {
    if (!esFuenteValida(f)) continue;
    const c = canonica(f);
    const id = idFuente(c);
    if (vistos.has(id)) continue;
    vistos.add(id);
    out.push(c);
    if (out.length === MAX_FUENTES) break;
  }
  return out;
}

/** La primaria del dato, o `null` si es automática (la resuelve el servidor). */
export function primariaDe(dato: Pick<DatoActivo, "dataset" | "vintage">): FuenteElegida | null {
  const sourceId = dato.vintage?.modo === "fijado" ? dato.vintage.sourceId : undefined;
  if (!dato.dataset && !sourceId) return null;
  return canonica({ dataset: dato.dataset, sourceId });
}

/**
 * La lista ordenada de fuentes del dato. Vacía = primaria automática y sin extras,
 * que es el caso de siempre. Unas extras sin primaria explícita no existen: el
 * saneado las descarta (se materializa la primaria al añadir la primera).
 */
export function fuentesDe(dato: Pick<DatoActivo, "dataset" | "vintage" | "fuentesExtra">): FuenteElegida[] {
  const primaria = primariaDe(dato);
  if (!primaria) return [];
  return normalizarFuentes([primaria, ...(dato.fuentesExtra ?? [])]);
}

/**
 * Las fuentes que se COMBINAN de verdad ahora mismo. Mientras se contrasta por fuente
 * (eje de comparación «fuente»), la A es la primaria SOLA: combinar en A la misma
 * fuente que se pone en B, o una tercera, haría que la diferencia no midiera nada.
 * Las extras se conservan en el dato y vuelven al quitar la comparación.
 */
export function fuentesActivas(
  dato: Pick<DatoActivo, "dataset" | "vintage" | "fuentesExtra">,
  comparacion: { eje: string } | null | undefined,
): FuenteElegida[] {
  const lista = fuentesDe(dato);
  return comparacion?.eje === "fuente" ? lista.slice(0, 1) : lista;
}

/** ¿Combina el dato más de una fuente? */
export function hayVariasFuentes(dato: Pick<DatoActivo, "dataset" | "vintage" | "fuentesExtra">): boolean {
  return fuentesDe(dato).length > 1;
}

/**
 * El dato con la lista `lista`: la primera pasa a `dataset`/`vintage` y el resto a
 * `fuentesExtra` (ausente si no queda ninguna). El periodo se conserva: reordenar no
 * es cambiar de dato, y las extras ya se piden con él.
 */
export function conFuentes(dato: DatoActivo, lista: readonly FuenteElegida[]): DatoActivo {
  const norm = normalizarFuentes(lista);
  const { fuentesExtra: _f, ...resto } = dato;
  void _f;
  if (norm.length === 0) return { ...resto, dataset: null, vintage: { modo: "vigente" } };
  const [p, ...extra] = norm;
  return {
    ...resto,
    dataset: p.dataset,
    vintage: p.sourceId ? { modo: "fijado", sourceId: p.sourceId } : { modo: "vigente" },
    ...(extra.length > 0 ? { fuentesExtra: extra } : {}),
  };
}

/**
 * Añade `f` al final de la lista. Si la primaria era automática, antes se materializa
 * con la que el servidor resolvió (`resuelta`): sin eso, «la primera» no tendría nombre
 * y el orden no significaría nada. Sin `resuelta` no se puede añadir todavía.
 */
export function anadirFuente(
  dato: DatoActivo,
  f: FuenteElegida,
  resuelta: FuenteElegida | null,
): DatoActivo {
  let lista = fuentesDe(dato);
  if (lista.length === 0) {
    if (!resuelta) return dato;
    lista = [resuelta];
  }
  if (lista.length >= MAX_FUENTES) return dato;
  return conFuentes(dato, [...lista, f]);
}

export function quitarFuente(dato: DatoActivo, id: string): DatoActivo {
  return conFuentes(dato, fuentesDe(dato).filter((f) => idFuente(f) !== id));
}

/** Sube (`-1`) o baja (`+1`) una fuente en la prioridad. */
export function moverFuente(dato: DatoActivo, id: string, delta: -1 | 1): DatoActivo {
  const lista = fuentesDe(dato);
  const i = lista.findIndex((f) => idFuente(f) === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= lista.length) return dato;
  const nueva = [...lista];
  [nueva[i], nueva[j]] = [nueva[j], nueva[i]];
  return conFuentes(dato, nueva);
}

/** Cambia la edición de una fuente de la lista (`null` = la vigente de su dataset). */
export function conEdicion(dato: DatoActivo, id: string, sourceId: string | null): DatoActivo {
  return conFuentes(
    dato,
    fuentesDe(dato).map((f) =>
      idFuente(f) === id ? canonica({ dataset: f.dataset, sourceId: sourceId ?? undefined }) : f,
    ),
  );
}

/** «Eurostat + INE». */
export function etiquetaFuentes(nombres: readonly string[]): string {
  return nombres.join(" + ");
}

/**
 * Las tramas del mapa: los territorios de cada fuente NO primaria, con el patrón de
 * su posición. Se decide con la fuente de la celda de cada item (la de la ranura `clave`); un
 * agregado de varias fuentes (`FUENTE_MIXTA`) o un valor editado no llevan trama.
 */
export function tramasDeItems(
  items: readonly (ValoresFila & { clave: string })[],
  clave: string,
  ids: readonly string[],
): { id: string; patron: PatronFuente; codigos: string[] }[] {
  const out: { id: string; patron: PatronFuente; codigos: string[] }[] = [];
  const enFila = claveDeRanura(clave);
  ids.forEach((id, posicion) => {
    const patron = patronDe(posicion);
    if (!patron) return;
    const codigos = items.filter((it) => celdaDe(it, enFila)?.fuente === id).map((it) => it.clave);
    if (codigos.length > 0) out.push({ id, patron, codigos });
  });
  return out;
}

/**
 * Para la ficha y el Inspector: de qué fuente sale el valor de un item y qué publican
 * las demás (en el orden de la lista, sin la que aportó). Vacío con una sola fuente.
 */
export function fuentesDeItem(
  item: ValoresFila,
  clave: string,
  nombres: readonly { id: string; nombre: string }[],
  locale: Locale = "es",
): { fuente?: string; alternativas?: { fuente: string; valor: number }[] } {
  if (nombres.length < 2) return {};
  const celda = celdaDe(item, claveDeRanura(clave));
  const id = celda?.fuente;
  const fuente =
    id === FUENTE_MIXTA ? etiquetaFuenteMixta(locale) : id ? (nombres.find((n) => n.id === id)?.nombre ?? id) : undefined;
  const porFuente = celda?.porFuente;
  const alternativas = porFuente
    ? nombres.filter((n) => n.id !== id && porFuente[n.id] != null).map((n) => ({ fuente: n.nombre, valor: porFuente[n.id] }))
    : [];
  return { ...(fuente ? { fuente } : {}), ...(alternativas.length > 0 ? { alternativas } : {}) };
}

// ── Combinación ──────────────────────────────────────────────────────────────

export interface EntradaFuente {
  id: string;
  valores: Map<string, number>;
  /** Solo los no observados (ausencia = observado), como en `agruparRespuestas`. */
  procedencia?: Map<string, Procedencia>;
  licencia?: FlagsLicencia | null;
}

export interface Combinado {
  valores: Map<string, number>;
  /** Solo los valores no observados, como la entrada. */
  procedencia: Map<string, Procedencia>;
  /** clave → id de la fuente que aportó el valor. */
  fuente: Map<string, string>;
  /** clave → id → valor, solo donde publican dos fuentes o más. */
  alternativas: Map<string, Record<string, number>>;
  /** id → territorios aportados (todas las fuentes de la entrada, también con 0). */
  recuento: Record<string, number>;
}

/**
 * Combina por territorio: primero las OBSERVACIONES en orden de prioridad, después
 * las RECONSTRUCCIONES en orden de prioridad. Una fuente bloqueada o vacía llega con
 * `valores` vacío y no aporta nada (su recuento queda a 0).
 */
export function combinarFuentes(entradas: readonly EntradaFuente[]): Combinado {
  const valores = new Map<string, number>();
  const procedencia = new Map<string, Procedencia>();
  const fuente = new Map<string, string>();
  const recuento: Record<string, number> = {};
  for (const e of entradas) recuento[e.id] ??= 0;

  for (const pasadaReconstruidos of [false, true]) {
    for (const e of entradas) {
      for (const [cod, v] of e.valores) {
        const p = e.procedencia?.get(cod);
        // Un repartido (143) tampoco es una observación de esta ubicación: va en la
        // segunda pasada con los reconstruidos, y lo observado de otra fuente gana.
        if (esDerivadoTerritorial(p) !== pasadaReconstruidos || fuente.has(cod)) continue;
        valores.set(cod, v);
        fuente.set(cod, e.id);
        if (p) procedencia.set(cod, p);
        recuento[e.id]++;
      }
    }
  }

  const porCodigo = new Map<string, Record<string, number>>();
  for (const e of entradas) {
    for (const [cod, v] of e.valores) {
      const r = porCodigo.get(cod) ?? {};
      if (!(e.id in r)) r[e.id] = v;
      porCodigo.set(cod, r);
    }
  }
  const alternativas = new Map<string, Record<string, number>>();
  for (const [cod, r] of porCodigo) if (Object.keys(r).length >= 2) alternativas.set(cod, r);

  return { valores, procedencia, fuente, alternativas, recuento };
}

/** Estado de una fuente de la lista, para su fila del Gestor. */
export type EstadoFuente = "ok" | "cargando" | "bloqueada" | "sin_dato" | "sin_recorte" | "error";

export const textosEstado = memoPorIdioma((locale): Record<EstadoFuente, string> => ({
  ok: "",
  cargando: t("nucleo.fuentes.estado.cargando", undefined, locale),
  bloqueada: t("nucleo.fuentes.estado.bloqueada", undefined, locale),
  sin_dato: t("nucleo.fuentes.estado.sinDato", undefined, locale),
  sin_recorte: t("nucleo.fuentes.estado.sinRecorte", undefined, locale),
  error: t("nucleo.fuentes.estado.error", undefined, locale),
}));

/**
 * Del resultado de su petición al estado de una fuente. `conVariante`: el dato pide
 * una variante explícita, que es propia de un proveedor (INE `{"Sexo":"Total"}`); si
 * la fuente vuelve vacía con ella, lo más probable es que no publique ese recorte.
 */
export function estadoFuente(r: {
  cargando: boolean;
  status?: number | null;
  error?: boolean;
  n?: number;
  conVariante?: boolean;
}): EstadoFuente {
  if (r.status === 451) return "bloqueada";
  if (r.error) return "error";
  if (r.cargando || r.n === undefined) return "cargando";
  if (r.n === 0) return r.conVariante ? "sin_recorte" : "sin_dato";
  return "ok";
}

// ── Catálogo: qué fuentes se pueden combinar ─────────────────────────────────

/** Ediciones de un dataset, agrupadas: varios vintages NO son varios proveedores. */
export type DatasetFuente = {
  /** Código del dataset, o el `sourceId` de una edición sin catalogar. */
  codigo: string;
  nombre: string;
  /** La vigente primero. */
  ediciones: IndicadorFuente[];
  niveles: string[];
};

/**
 * UNA FUENTE NO SE OFRECE DONDE NO PUBLICA (fase 4, D14): de las de un indicador, las que se ofrecen
 * como fuente de una vista del mapa o de un operando de una fórmula, que son siempre territoriales.
 * Fuera las que solo publican en niveles que no son territoriales (ninguno de los suyos está en
 * `territoriales`, el `nivelesTerritoriales` que declara el catálogo: los puntos de los asentamientos):
 * elegidas, dejaban el mapa vacío sin aviso. Se queda siempre la que ya está elegida (`elegida`: su
 * dataset o su edición fijada), para que un enlace que la fije no pierda su valor en el selector. Sin la lista (aún no ha
 * llegado), todas, como antes. Pura.
 */
export function ofrecidasEnElMapa<T extends DatasetFuente>(
  datasets: readonly T[],
  territoriales: readonly string[] | null | undefined,
  elegida: { dataset?: string | null; sourceId?: string | null } = {},
): T[] {
  if (!territoriales || territoriales.length === 0) return [...datasets];
  const t = new Set(territoriales);
  const esElegida = (d: T) =>
    (!!elegida.dataset && d.codigo === elegida.dataset) || (!!elegida.sourceId && d.ediciones.some((e) => e.sourceId === elegida.sourceId));
  return datasets.filter((d) => esElegida(d) || d.niveles.length === 0 || d.niveles.some((n) => t.has(n)));
}

export function agruparPorDataset(fuentes: readonly IndicadorFuente[]): DatasetFuente[] {
  const out = new Map<string, DatasetFuente>();
  for (const f of fuentes) {
    // Una edición sin catalogar todavía se muestra por sí misma, para no ocultarla.
    const codigo = f.dataset ?? f.sourceId;
    const d = out.get(codigo) ?? {
      codigo,
      nombre: f.datasetNombre ?? f.nombre,
      ediciones: [],
      niveles: [],
    };
    d.ediciones.push(f);
    for (const n of f.niveles) if (!d.niveles.includes(n)) d.niveles.push(n);
    out.set(codigo, d);
  }
  for (const d of out.values()) {
    d.ediciones.sort((a, b) =>
      Number(b.vintageEstado === "vigente") - Number(a.vintageEstado === "vigente") ||
      (b.vintage ?? "").localeCompare(a.vintage ?? ""),
    );
  }
  return [...out.values()];
}

/** El dataset (grupo) y la edición del catálogo a los que apunta una fuente elegida. */
export function edicionDe(
  datasets: readonly DatasetFuente[],
  f: FuenteElegida,
): { dataset: DatasetFuente; edicion: IndicadorFuente } | null {
  const ds = f.sourceId
    ? datasets.find((d) => d.ediciones.some((e) => e.sourceId === f.sourceId))
    : datasets.find((d) => d.codigo === f.dataset);
  if (!ds) return null;
  const edicion = (f.sourceId && ds.ediciones.find((e) => e.sourceId === f.sourceId)) || ds.ediciones[0];
  return { dataset: ds, edicion };
}

/** Nombre legible de una fuente de la lista (el del dataset; el id si no está catalogada). */
export function nombreFuente(datasets: readonly DatasetFuente[], f: FuenteElegida): string {
  return edicionDe(datasets, f)?.dataset.nombre ?? idFuente(f);
}

/**
 * La fuente a la que el servidor resolvió una petición automática (`licencia.fuente`,
 * un `source_id`), traducida por el catálogo a una `FuenteElegida` de dataset.
 */
export function fuenteDeSourceId(
  fuentes: readonly IndicadorFuente[],
  sourceId: string | null | undefined,
): FuenteElegida | null {
  if (!sourceId) return null;
  const f = fuentes.find((x) => x.sourceId === sourceId);
  if (!f) return { dataset: null, sourceId };
  return f.dataset ? { dataset: f.dataset } : { dataset: null, sourceId };
}

/**
 * Qué expresiones del catálogo de una fuente valen como la ACTIVA. Con dimensiones
 * explícitas, la misma clave efectiva. Sin ellas el servidor sirve la expresión por
 * defecto del indicador, así que vale cualquiera que la cumpla.
 */
function casaExpresion(
  ficha: Pick<IndicadorDisponible, "codigo" | "expresionDefecto">,
  dimensiones: Dimensiones | null | undefined,
): (clave: string) => boolean {
  const objetivo = claveEfectiva(ficha.codigo, dimensiones);
  if (hayDimensiones(dimensiones) || !ficha.expresionDefecto) return (c) => c === objetivo;
  const defecto = ficha.expresionDefecto;
  return (c) => c === objetivo || cumpleDefecto(partirClaveEfectiva(c).dimensiones, defecto);
}

/**
 * La unidad con la que una edición publica la expresión activa, y la clave EFECTIVA de
 * esa expresión. `undefined` = el catálogo no la declara para esta edición (catálogo
 * anterior, o la edición no publica esa expresión). Solo dice la UNIDAD: si la edición
 * publica la expresión a un nivel y en qué años lo dice la cobertura.
 */
function unidadExpresion(
  ediciones: readonly IndicadorFuente[],
  casa: (clave: string) => boolean,
): { clave: string; unidad: string | null } | undefined {
  for (const e of ediciones) {
    const x = e.expresiones?.find((ex) => casa(ex.clave));
    if (x) return x;
  }
  return undefined;
}

/**
 * Las celdas de cobertura (migración 106) de la expresión activa a un nivel. La misma
 * regla de expresión que la línea temporal (`expresionCasa`): sin expresiones en la
 * ficha no hay nada que recortar. La variante NO filtra: es metadata cruda de cada
 * proveedor (INE `{Sexo: Total}`, Eurostat sin nada), y una fuente que no publica el
 * recorte pedido se dice en su fila («no publica este recorte»).
 */
function coberturaActiva(
  ficha: IndicadorDisponible,
  dimensiones: Dimensiones | null | undefined,
  nivel: string,
): IndicadorCobertura[] {
  const expresiones = new Set(
    ficha.expresiones
      .filter((e) => expresionCasa(e.dimensiones, dimensiones, ficha.expresionDefecto))
      .map((e) => e.clave),
  );
  return (ficha.cobertura ?? []).filter(
    (f) => f.nivel === nivel && (ficha.expresiones.length === 0 || expresiones.has(f.expresion)),
  );
}

/** ¿Es de este dataset (o de esta edición sin catalogar) una celda de cobertura? */
const deDataset = (d: DatasetFuente) => (c: IndicadorCobertura) =>
  c.dataset === d.codigo || d.ediciones.some((e) => e.sourceId === c.sourceId);

/**
 * Unidad de la expresión activa en la fuente `f` de la lista (`null` = sin declarar).
 * Es lo que rotula su fila en el Gestor.
 */
export function unidadDeFuente(
  ficha: IndicadorDisponible | undefined,
  dimensiones: Dimensiones | null | undefined,
  _nivel: string,
  f: FuenteElegida,
): string | null {
  if (!ficha) return null;
  const x = edicionDe(agruparPorDataset(ficha.fuentes), f);
  if (!x) return null;
  return unidadExpresion([x.edicion, ...x.dataset.ediciones], casaExpresion(ficha, dimensiones))?.unidad ?? x.edicion.unidad;
}

/**
 * ¿Misma unidad? Dos declaradas, iguales. Una sin declarar no bloquea si la otra
 * tampoco la declara o si las dos publican la MISMA expresión (mismas dimensiones ⇒
 * misma unidad por construcción): si no, en datos reales todo saldría «no combinable».
 * `mismaExpresion`: la cobertura ya confirmó que la candidata publica la expresión
 * activa (la misma que la primaria), aunque el catálogo no le declare unidad.
 */
function mismaUnidad(
  a: { clave: string; unidad: string | null } | undefined,
  b: { clave: string; unidad: string | null } | undefined,
  mismaExpresion: boolean,
): boolean {
  const ua = a?.unidad ?? null;
  const ub = b?.unidad ?? null;
  if (ua !== null && ub !== null) return ua === ub;
  if (ua === null && ub === null) return true;
  return mismaExpresion || (!!a && !!b && a.clave === b.clave);
}

export interface OpcionFuente {
  fuente: FuenteElegida;
  nombre: string;
  niveles: string[];
  /** Unidad de la expresión activa en esta fuente (`null` = sin declarar). */
  unidad: string | null;
  licencia: FlagsLicencia | null;
  /** Presente = no se puede añadir, y por qué. */
  motivo?: string;
}

/**
 * Las fuentes del indicador candidatas a sumarse a la lista, con el motivo de las que
 * no. Combinable = publica la expresión activa al nivel activo, tiene dato en el año
 * que se mira (`anio`, si se sabe) y en la unidad de la primaria. Nivel, expresión y
 * años los dice la cobertura del catálogo; sin ella (BD anterior a la 106) se cae a
 * los niveles de cada edición. `primaria` es la elegida o, si es automática, la que
 * resolvió el servidor; `null` todavía no se sabe y no se puede comparar la unidad.
 */
export function fuentesCombinables(
  ficha: IndicadorDisponible | undefined,
  dimensiones: Dimensiones | null | undefined,
  nivel: string,
  primaria: FuenteElegida | null,
  elegidas: readonly FuenteElegida[] = [],
  anio: number | null = null,
  locale: Locale = "es",
): OpcionFuente[] {
  if (!ficha) return [];
  const datasets = agruparPorDataset(ficha.fuentes);
  const casa = casaExpresion(ficha, dimensiones);
  const conCobertura = (ficha.cobertura?.length ?? 0) > 0;
  const celdas = conCobertura ? coberturaActiva(ficha, dimensiones, nivel) : [];
  const p = primaria ? edicionDe(datasets, primaria) : null;
  const unidadPrimaria = p ? unidadExpresion([p.edicion, ...p.dataset.ediciones], casa) : undefined;
  const ids = new Set(elegidas.map(idFuente));
  const llena = Math.max(elegidas.length, primaria ? 1 : 0) >= MAX_FUENTES;

  const out: OpcionFuente[] = [];
  for (const d of datasets) {
    if (p && d.codigo === p.dataset.codigo) continue;
    const e = d.ediciones[0];
    const fuente: FuenteElegida = e.dataset ? { dataset: e.dataset } : { dataset: null, sourceId: e.sourceId };
    const unidad = unidadExpresion(d.ediciones, casa);
    const suyas = celdas.filter(deDataset(d));
    let motivo: string | undefined;
    if (d.ediciones.some((x) => ids.has(x.sourceId)) || ids.has(d.codigo)) motivo = t("nucleo.fuentes.motivo.yaEnLista", undefined, locale);
    else if (llena) motivo = t("nucleo.fuentes.motivo.maximo", { max: MAX_FUENTES }, locale);
    else if (conCobertura ? !(ficha.cobertura ?? []).some((c) => c.nivel === nivel && deDataset(d)(c)) : !d.niveles.includes(nivel))
      motivo = t("nucleo.fuentes.motivo.noCubreNivel", { nivel }, locale);
    else if (conCobertura && suyas.length === 0) motivo = t("nucleo.fuentes.motivo.noPublicaExpresion", undefined, locale);
    else if (conCobertura && anio !== null && !suyas.some((c) => enRangos(c.rangos, anio))) motivo = t("nucleo.fuentes.motivo.sinDatoEn", { anio }, locale);
    else if (!p) motivo = t("nucleo.fuentes.motivo.esperando", undefined, locale);
    else if (!mismaUnidad(unidadPrimaria, unidad, conCobertura)) {
      const sinDeclarar = t("nucleo.fuentes.motivo.unidadSinDeclarar", undefined, locale);
      motivo = t(
        "nucleo.fuentes.motivo.otraUnidad",
        { unidad: unidad?.unidad ?? sinDeclarar, primaria: unidadPrimaria?.unidad ?? sinDeclarar },
        locale,
      );
    }
    out.push({
      fuente,
      nombre: d.nombre,
      niveles: d.niveles,
      unidad: unidad?.unidad ?? e.unidad,
      licencia: e.licencia,
      ...(motivo ? { motivo } : {}),
    });
  }
  return out;
}

/**
 * La unidad de cada expresión de una fuente a partir de sus filas `(dimensiones,
 * unidades)`, con la clave EFECTIVA del cliente: así la cadena que compara
 * `fuentesCombinables` es exactamente la que el cliente calcula. Dos filas pueden caer
 * en la misma clave (`{}` y la expresión por defecto): se funden.
 */
export function expresionesDeFilas(
  codigo: string,
  filas: readonly { dimensiones: Record<string, string> | null; unidades: string[] | null }[],
): NonNullable<IndicadorFuente["expresiones"]> {
  const porClave = new Map<string, Set<string>>();
  for (const f of filas) {
    const clave = claveEfectiva(codigo, f.dimensiones);
    const x = porClave.get(clave) ?? new Set<string>();
    for (const u of f.unidades ?? []) x.add(u);
    porClave.set(clave, x);
  }
  return [...porClave].map(([clave, unidades]) => ({
    clave,
    // Solo se afirma la unidad si es una: decir una de varias sería escoger.
    unidad: unidades.size === 1 ? [...unidades][0] : null,
  }));
}

/**
 * ¿Sirvió el servidor OTRA fuente en lugar de la pedida (`resolucion`, ver
 * `lib/core/resolucionFuente.ts`)? Otra edición del MISMO dataset sigue siendo esa
 * fuente (la idea de `ordenEfectivo`); otro dataset es una sustitución. Para la
 * primaria se acepta y se dice; para una extra, la B de una comparación o una línea
 * por fuente, NO: atribuir esos valores a la fuente pedida sería mentir.
 */
export function sustituidaPorOtra(res: ResolucionFuente | null | undefined): boolean {
  return !!res?.usada && !!res.preferida && res.usada.dataset !== res.preferida.dataset;
}

/** Por qué una fuente no aporta en el año pedido, dicho para su fila o su barra. */
export function motivoSinDato(res: ResolucionFuente | null | undefined, locale: Locale = "es"): string | undefined {
  if (!res) return undefined;
  if (res.sustitucion?.motivo === "no_cubre_nivel") return t("nucleo.fuentes.motivo.noPublicaNivel", undefined, locale);
  if (res.sustitucion?.motivo === "no_disponible") return t("nucleo.fuentes.motivo.yaNoPublica", undefined, locale);
  return t("nucleo.fuentes.motivo.noCubreAnio", { anio: res.anio }, locale);
}
