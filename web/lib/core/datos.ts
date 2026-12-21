/**
 * EL CONTRATO DE `/api/datos` (generalización, fase 4, § 2 del plan): qué se pide, cómo viaja la
 * petición en la URL y qué se responde. Es la ruta general del dato: cualquier medida, en
 * cualquier ubicación y en cualquier tiempo, en una sola forma.
 *
 * ── La petición ──────────────────────────────────────────────────────────────
 * Unas medidas (de 1 a `MAX_MEDIDAS`), un ámbito (un token de ubicación, `lib/core/clave.ts`), la
 * cartografía, el nivel del dato y unas ubicaciones sueltas (hasta `MAX_UBICACIONES`, de otro nivel
 * o fuera del ámbito) y un eje de tiempo: un corte (`t`), una ventana de `n` periodos hasta un
 * tiempo, o un rango de años. La fuente y el dataset de una medida son una PREFERENCIA, nunca un
 * filtro: si no cubren el año se sirve la siguiente y se dice.
 *
 *   GET /api/datos?m=<json>&m=…&ambito=&cartografia=&nivel=&u=id:1,id:2
 *                 &t=2024|t=2024-06-01 [&n=60] | &desde=&hasta=
 *                 &completar=1&regla=vigente&procedencia=1
 *
 * La URL es CANÓNICA (`urlDatos`): la misma petición da siempre la misma cadena, sea cual sea el
 * orden de las medidas, de las claves de su JSON o de las ubicaciones, y sin los valores por
 * defecto. Es la clave de caché del cliente y del servidor. `leerPeticion` la deshace y valida:
 * `leerPeticion(urlDatos(p))` es `normalizarPeticion(p)`. Nada se arregla en silencio: un
 * parámetro que no es del contrato, uno repetido, una clave repetida o que no sobreviviría en el
 * JSON de `m=`, o un token o un nivel con ceros delante son un error, y `urlDatos` lanza con una
 * petición que no vale. Lo que se acepta y se normaliza es solo otra forma de LA MISMA petición
 * (otro orden, un valor por defecto escrito, `t=0730`, espacios alrededor de un token). La ruta
 * (D2) responde 400 con los errores de `leerPeticion`; no hay un esquema aparte.
 *
 * ── La respuesta ─────────────────────────────────────────────────────────────
 * Tablas pequeñas (periodos, ubicaciones, series, medidas) y las filas largas en columnas
 * paralelas (`s`, `u`, `p`, `v`: índices a esas tablas y el valor), con la procedencia solo de
 * las filas que no son observadas (`o`, por índice de fila). UNA fila por (medida, ubicación,
 * periodo): el servidor resuelve antes lo observado frente a lo reconstruido (gana lo observado).
 * `celdasDe` la vuelve celdas por medida, ubicación y periodo, que es lo que leen las vistas.
 *
 * El tiempo: una medida servida en un nivel tiene UNA frecuencia (`MedidaPedida.frecuencia` la
 * elige; `MedidaEnNivel.frecuencia` la dice); «lo último» es el último año de la edición titular
 * (`anioPorDefecto`); qué periodos sirve cada eje lo dice `periodosDelEje` (su JSDoc tiene la receta
 * completa), y lo servido, `periodos` (un periodo es su etiqueta Y su frecuencia) y
 * `MedidaEnNivel.periodoServido`. La procedencia
 * (`procedencia=1`): la de cada serie en `series[].procedencia`, la de cada observación en
 * `capturas` (`filas.k`) y las fuentes en `medidas[].fuentes`; `serieProcedenciaDe` y
 * `fuentesEnUsoDe` las devuelven en la forma que leen hoy el Linaje y la atribución.
 *
 * ── Límites del contrato ─────────────────────────────────────────────────────
 * Una celda tiene UN valor, el de la serie que la sirve. Los valores de varias fuentes en una misma
 * celda (`Celda.porFuente`, el solape del Inspector) no viajan: el cliente los compone pidiendo
 * varias medidas, una por fuente preferida, y juntándolas (`combinarFuentes`).
 *
 * Nada de aquí nombra un indicador, un nivel, una fuente ni un dominio. Puro: en ejecución solo
 * carga `clave.ts`, `cartografiaDominio.ts`, `parametroJson.ts` y `tiempo.ts`, que no cargan nada
 * (ni React, ni i18n, ni la BD); lo demás son tipos. Lo comprueba `datos.test.ts`.
 */
import type { FuenteDataset, FuenteEnUso, SerieDerivacion, SerieProcedencia } from "@/lib/types";
import { bboxKey, leerBboxEstricto, type BBox } from "./bbox";
import type { DiccionarioCategorias } from "./categoria";
import { esIdCartografia } from "./cartografiaDominio";
import { esClaveNivel, escribirClave, leerClave, RE_PROFUNDIDAD_NIVEL } from "./clave";
import type { CoberturaFuente } from "./ejeTiempo";
import type { Celda } from "./fila";
import type { FlagsLicencia } from "./licencias";
import type { ClaveMedida } from "./medida";
import { esObjetoDeTextos } from "./parametroJson";
import type { Procedencia } from "./procedencia";
import { ordenEfectivo, type ResolucionFuente, type SustitucionReferencia } from "./resolucionFuente";
import {
  ANIO_MAX_ABS,
  esFrecuencia,
  escribirTiempo,
  esTiempoValido,
  leerTiempo,
  periodoEnTiempo,
  periodosEnAnios,
  periodosHasta,
  tiempoDeInstante,
  type Frecuencia,
  type ReglaTiempo,
  type Tiempo,
} from "./tiempo";

export { FRECUENCIAS, esFrecuencia, type Frecuencia, type ReglaTiempo } from "./tiempo";

// ─── Vocabulario ─────────────────────────────────────────────────────────────

/** Una ubicación en cable: `id:N`, `<esquema>:<código>` o `<nivel>:<código>` (`lib/core/clave.ts`). */
export type TokenUbicacion = string;

// ─── La petición ─────────────────────────────────────────────────────────────

/** Una medida pedida: un indicador en una expresión, con lo que se prefiere. */
export interface MedidaPedida {
  /** Código del indicador (o un alias: lo traduce el servidor). */
  indicador: string;
  /** Expresión: eje → valor (`fuente_serie.dimensiones`). Sin ella, la expresión por defecto. */
  dimensiones?: Record<string, string>;
  /** Recorte de metadata cruda de la fuente (`fuente_serie.metadata`). Transitorio (sale con IND-57). */
  variante?: Record<string, string>;
  /** Edición preferida (`source_id`). PREFERENCIA, nunca filtro. */
  fuente?: string;
  /** Dataset preferido (`indicadores.dataset.codigo`). PREFERENCIA, nunca filtro. */
  dataset?: string;
  /**
   * La frecuencia de las series que se sirven. SELECTOR, no preferencia: una medida servida en un
   * nivel tiene UNA sola frecuencia (`MedidaEnNivel.frecuencia`), y un indicador puede publicar
   * varias en el mismo nivel con la misma fuente y expresión (un tipo de interés diario y otro
   * mensual). Sin ella, la de la variante por defecto, que resuelve el servidor como hoy.
   */
  frecuencia?: Frecuencia;
  /**
   * Los ejes por los que se ABRE la medida (fase 5, P1): una serie por valor de esos ejes en vez de
   * una cifra por celda (los votos, una serie por partido). Solo los ejes que el proveedor de la
   * medida declara desglosables (`ProveedorDatos.desglosables`, `lib/datos/proveedores.ts`); otro es
   * un 400. Un eje no se fija y se abre a la vez (`dimensiones` y `desglose` no comparten clave).
   * En la respuesta, cada serie dice sus valores (`SerieServida.dimensiones`) y sus celdas se leen
   * con `claveDeDesglose`. Sin ella (o vacía), la medida de siempre: su JSON y su clave no cambian.
   */
  desglose?: readonly string[];
}

/** Ejes que se pueden abrir a la vez en una medida. */
export const MAX_EJES_DESGLOSE = 4;

/**
 * Qué tiempo se pide. Los periodos de cada medida que sirve un eje los da `periodosDelEje`, sobre
 * los periodos con dato de la medida y con la `regla` de la petición (que solo cuenta en un corte).
 */
export type EjePedido =
  /** Un periodo por medida: el de `tiempo` (con `anio` nulo, el último de cada una). */
  | { tipo: "corte"; tiempo: Tiempo }
  /**
   * Los `n` últimos periodos de cada medida hasta `hasta` (incluido): los `n` últimos con dato de
   * la medida EN EL NIVEL PEDIDO (`nivel`), y las ubicaciones de `u=` se sirven en esos mismos
   * periodos, tengan los suyos o no (Series comparte un eje entre el nivel y el Mundo). Sin
   * `nivel`, los de las ubicaciones de `u=` juntas.
   */
  | { tipo: "ventana"; hasta: Tiempo; n: number }
  /** Todos los periodos de los años `desde`..`hasta`, ambos incluidos (sin año 0). */
  | { tipo: "rango"; desde: number; hasta: number };

export interface PeticionDatos {
  /** De 1 a `MAX_MEDIDAS`. El orden no importa: la URL canónica las ordena. */
  medidas: readonly MedidaPedida[];
  ambito: TokenUbicacion;
  /** Id de la cartografía (`geo.cartografia.id` o la de un dominio). */
  cartografia: string;
  /** El nivel del dato (`nivelDato` de `/api/ubicaciones`). */
  nivel?: string;
  /**
   * Ubicaciones sueltas, además de las del nivel, hasta `MAX_UBICACIONES`. Pueden ser de otro nivel
   * y pueden quedar FUERA del ámbito (el Mundo en la vista de España): no se filtran por él. Cada
   * una se resuelve en su propio nivel del dato, con el mismo tiempo, `completar` y `regla`.
   */
  ubicaciones?: readonly TokenUbicacion[];
  /**
   * Solo las ubicaciones del nivel cuyo contorno toca este encuadre `[oeste, sur, este, norte]` (grados;
   * oeste < este, sur < norte): la capa del encuadre del mapa, las secciones de la pantalla (fase 5,
   * P6a4). Son las mismas que sirve `/api/geom` con el mismo `bbox` (la misma regla y los mismos topes:
   * un bbox donde caben más unidades típicas del nivel que el tope es un 400 `demasiadas_unidades`). Va
   * con `nivel`, sin `u=` ni `completar`. En la URL, con cuatro decimales (`bboxKey`).
   */
  bbox?: BBox;
  eje: EjePedido;
  /** Reconstruir de abajo arriba las ubicaciones sin dato propio. Por defecto, no. */
  completar?: boolean;
  /** Por defecto, `exacto` (ver `ReglaTiempo`). */
  regla?: ReglaTiempo;
  /**
   * Solo con `regla=vigente`: a una ubicación sin ningún periodo hasta el tiempo se le sirve su PRIMERO
   * si llega como mucho `margen` años después (la fila lleva su periodo). Entero de 1 a
   * `MAX_MARGEN_VIGENTE`. Sin él, `vigente` es estricto: nada posterior al tiempo. Hoy lo pide solo el
   * mapa de puntos (la población de un asentamiento, `MARGEN_POBLACION_POSTERIOR`).
   */
  margen?: number;
  /** Adjuntar la procedencia (fuentes, series y capturas). Por defecto, no. */
  procedencia?: boolean;
  /**
   * (Fase 6, H6.) El idioma de los TEXTOS QUE DA EL DATO (los nombres de un proveedor de dominio: quién
   * gobierna en inglés). Solo `en`; sin él, español (`lang=es` o cualquier otro valor se lee como sin él,
   * y la URL canónica no lo lleva: la clave de caché de siempre). Un proveedor que no tiene textos lo ignora.
   */
  lang?: "en";
}

/** La ruta. */
export const RUTA_DATOS = "/api/datos";
/** Medidas por petición. */
export const MAX_MEDIDAS = 12;
/** Ubicaciones sueltas (`u=`) por petición. */
export const MAX_UBICACIONES = 200;
/** El mayor `margen` de `regla=vigente`, en años. */
export const MAX_MARGEN_VIGENTE = 100;
/**
 * Celdas estimadas (medidas × ubicaciones × periodos) por respuesta. Por encima, 400
 * `demasiadas_celdas`. Es también el máximo de `n` en una ventana: más no se serviría nunca.
 */
export const TOPE_CELDAS = 1_000_000;

/** Los parámetros del contrato. Cualquier otro es un error (los de `/api/indicadores` también). */
export const PARAMETROS_DATOS: ReadonlySet<string> = new Set([
  "m", "ambito", "cartografia", "nivel", "u", "bbox", "t", "n", "desde", "hasta", "completar", "regla", "margen", "procedencia",
  "lang",
]);

/** Lo que mide una medida pedida en JSON, como mucho (evita cuerpos enormes en la URL). */
const MAX_TEXTO_MEDIDA = 2000;
/** Un código (indicador, edición, dataset). */
const RE_CODIGO = /^[A-Za-z0-9_.-]{1,64}$/;
/** Una clave o un valor de una expresión o una variante. */
const MAX_TEXTO_EJE = 200;
const CAMPOS_MEDIDA: ReadonlySet<string> = new Set(["indicador", "dimensiones", "variante", "fuente", "dataset", "frecuencia", "desglose"]);
/** Claves que un objeto de JavaScript no guarda como propias al asignarlas: se perderían. */
const CLAVES_PROHIBIDAS: ReadonlySet<string> = new Set(["__proto__"]);

/** Por qué no vale una petición. `campo` es el parámetro de la URL (con su índice si se repite). */
export type MotivoError = "falta" | "forma" | "repetido" | "limite" | "incompatible" | "desconocido";
export interface ErrorPeticion {
  campo: string;
  motivo: MotivoError;
  detalle?: string;
}

/** Lo que sale de leer una URL: la petición normalizada, o por qué no vale. */
export type LecturaPeticion =
  | { ok: true; peticion: PeticionDatos }
  | { ok: false; errores: ErrorPeticion[] };

/** El 400 de una petición que pasaría del tope (lo decide el servidor con el catálogo). */
export interface ErrorDemasiadasCeldas {
  error: "demasiadas_celdas";
  maximo: number;
  estimadas: number;
}

// ─── Forma canónica ──────────────────────────────────────────────────────────

/** Orden de texto por unidades de código: el mismo en cualquier máquina e idioma. */
function porTexto(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Un objeto de textos con las claves ordenadas (como propiedades propias), o `undefined` si está vacío. */
function textosOrdenados(o: Readonly<Record<string, string>> | undefined): Record<string, string> | undefined {
  if (!o) return undefined;
  const pares = Object.entries(o).sort(([a], [b]) => porTexto(a, b));
  return pares.length > 0 ? Object.fromEntries(pares) : undefined;
}

/**
 * La medida en su forma canónica: sin campos vacíos y con las claves de sus objetos ordenadas.
 * Los campos van siempre en el mismo orden (indicador, dimensiones, variante, fuente, dataset,
 * frecuencia, desglose); los ejes del desglose, ordenados (vacío = sin desglose).
 */
export function normalizarMedida(m: MedidaPedida): MedidaPedida {
  const dimensiones = textosOrdenados(m.dimensiones);
  const variante = textosOrdenados(m.variante);
  const desglose = Array.isArray(m.desglose) && m.desglose.length > 0 ? [...m.desglose].sort(porTexto) : undefined;
  return {
    indicador: m.indicador,
    ...(dimensiones ? { dimensiones } : {}),
    ...(variante ? { variante } : {}),
    ...(m.fuente ? { fuente: m.fuente } : {}),
    ...(m.dataset ? { dataset: m.dataset } : {}),
    ...(m.frecuencia ? { frecuencia: m.frecuencia } : {}),
    ...(desglose ? { desglose } : {}),
  };
}

/** La medida como viaja en `m=`: el JSON de su forma canónica. */
export function textoMedida(m: MedidaPedida): string {
  return JSON.stringify(normalizarMedida(m));
}

/** El tiempo en su forma canónica (el año sale del día, si lo hay). */
function normalizarTiempo(t: Tiempo): Tiempo {
  if (!t || typeof t !== "object") return t;
  if (t.instante === null) return { anio: t.anio, instante: null };
  return tiempoDeInstante(t.instante) ?? { anio: t.anio, instante: t.instante };
}

function normalizarEje(e: EjePedido): EjePedido {
  if (!e || typeof e !== "object") return e;
  if (e.tipo === "corte") return { tipo: "corte", tiempo: normalizarTiempo(e.tiempo) };
  if (e.tipo === "ventana") return { tipo: "ventana", hasta: normalizarTiempo(e.hasta), n: e.n };
  if (e.tipo === "rango") return { tipo: "rango", desde: e.desde, hasta: e.hasta };
  return e;
}

/** El token tal como lo lee la gramática (recortado), o el texto tal cual si no es un token. */
function normalizarToken(u: string): string {
  return (typeof u === "string" && leerClave(u)?.clave) || u;
}

/** ¿Cuatro números finitos? */
function esCuaternaFinita(b: unknown): b is BBox {
  return Array.isArray(b) && b.length === 4 && b.every((x) => typeof x === "number" && Number.isFinite(x));
}

/** El bbox con los cuatro decimales de la URL (`bboxKey`); uno que no son cuatro números, tal cual. */
function normalizarBbox(b: BBox): BBox {
  return esCuaternaFinita(b) ? (bboxKey(b).split(",").map(Number) as BBox) : b;
}

/** Por qué no vale el `bbox` de una petición (vacío = vale). */
function erroresBbox(p: PeticionDatos, n: PeticionDatos): ErrorPeticion[] {
  if (p.bbox === undefined) return [];
  const out: ErrorPeticion[] = [];
  const b = n.bbox;
  if (!esCuaternaFinita(b)) out.push({ campo: "bbox", motivo: "forma", detalle: "cuatro números: oeste,sur,este,norte" });
  else {
    const leido = leerBboxEstricto(bboxKey(b));
    if (!leido.ok) out.push({ campo: "bbox", motivo: "forma", detalle: leido.mensaje });
  }
  if (n.nivel === undefined) out.push({ campo: "bbox", motivo: "incompatible", detalle: "bbox va con nivel" });
  if (n.ubicaciones) out.push({ campo: "bbox", motivo: "incompatible", detalle: "bbox sin u" });
  if (n.completar) out.push({ campo: "bbox", motivo: "incompatible", detalle: "bbox sin completar" });
  return out;
}

/**
 * La petición en su forma canónica: medidas canónicas, ordenadas y sin repetir; ubicaciones
 * recortadas, ordenadas y sin repetir; el tiempo con el año de su día; y sin los valores por
 * defecto (`completar` y `procedencia` falsos, `regla` exacta, ninguna ubicación aparte).
 * Idempotente. No valida: eso es `validarPeticion` (y `urlDatos`, que no escribe una petición que
 * no vale).
 */
export function normalizarPeticion(p: PeticionDatos): PeticionDatos {
  const medidas = new Map<string, MedidaPedida>();
  for (const m of p.medidas) {
    const n = normalizarMedida(m);
    medidas.set(JSON.stringify(n), n);
  }
  const ubicaciones = [...new Set((p.ubicaciones ?? []).map(normalizarToken))].sort(porTexto);
  return {
    medidas: [...medidas.keys()].sort(porTexto).map((k) => medidas.get(k)!),
    ambito: normalizarToken(p.ambito),
    cartografia: p.cartografia,
    ...(p.nivel !== undefined ? { nivel: p.nivel } : {}),
    ...(ubicaciones.length > 0 ? { ubicaciones } : {}),
    ...(p.bbox !== undefined ? { bbox: normalizarBbox(p.bbox) } : {}),
    eje: normalizarEje(p.eje),
    ...(p.completar ? { completar: true } : {}),
    ...(p.regla && p.regla !== "exacto" ? { regla: p.regla } : {}),
    ...(p.margen !== undefined ? { margen: p.margen } : {}),
    ...(p.procedencia ? { procedencia: true } : {}),
    ...(p.lang === "en" ? { lang: "en" as const } : {}),
  };
}

/**
 * «Lo último» de una medida en un nivel (un corte o una ventana sin `t`): el último año con dato de
 * la edición TITULAR, la primera del orden que tiene algún dato en el nivel, con la preferencia de
 * la medida (`fuente`, `dataset`) por delante (`ordenEfectivo`, la misma de `elegirFuente`). No es
 * el último año de cualquier edición: la población por países se sirve hoy hasta el último año del
 * FMI (2031), no hasta el de la ONU (2100). `null` si ninguna edición tiene dato.
 *
 * Es lo que se ve hoy (`periodoDefecto` sobre la fuente de `resolverFuente`). Que «lo último» pase
 * a ser «lo último observado» es una decisión abierta del dueño (plan, revisión § 6.2).
 */
export function anioPorDefecto(
  cobertura: readonly Pick<CoberturaFuente, "sourceId" | "dataset" | "rangos">[],
  preferencia: { sourceId?: string | null; dataset?: string | null } = {},
): number | null {
  const titular = ordenEfectivo(cobertura, preferencia).orden.find((c) => c.rangos.length > 0);
  return titular ? Math.max(...titular.rangos.map(([, hasta]) => hasta)) : null;
}

/**
 * Los periodos que sirve un eje de entre `periodos`, en orden cronológico:
 *   · corte: el de `periodoEnTiempo(periodos, tiempo, regla)`, o ninguno;
 *   · ventana: los `n` últimos que no son posteriores a `hasta` (`periodosHasta`): el periodo que
 *     contiene el día de `hasta` entra, y uno sin dato no cuenta (`regla=vigente` solo va con un corte);
 *   · rango: los que empiezan en los años `desde`..`hasta` (`periodosEnAnios`).
 * Es la regla día → periodo y año → periodo del contrato para todas las frecuencias; la respuesta
 * dice lo elegido (`periodos`, `MedidaEnNivel.periodoServido`).
 *
 * QUÉ PERIODOS RECIBE (la receta del servidor, por medida y nivel; con `regla=vigente`, por ubicación):
 *   1. UNA frecuencia: la pedida (`MedidaPedida.frecuencia`) o la de la variante por defecto. Con
 *      periodos de dos frecuencias LANZA: es un fallo del llamante, no algo que se resuelva por el
 *      orden de llegada (un día de julio está en `2024-07-01` y en `2024-M07`).
 *   2. Sin `t`, el año es `anioPorDefecto(cobertura, preferencia)`: «lo último» es el último año de
 *      la edición titular, y el corte pide ese año (`tiempoDeAnio`).
 *   3. Para cada año del eje, la edición la elige `elegirFuente` (por año, como hoy), y aquí entran
 *      los periodos con dato DE ESA EDICIÓN en ese año, no los de todas: así `t=2025` de una medida
 *      mensual da el último mes de 2025 de la edición que sirve 2025.
 */
export function periodosDelEje<P extends { periodo: string; frecuencia: Frecuencia }>(
  periodos: readonly P[],
  eje: EjePedido,
  regla: ReglaTiempo = "exacto",
): P[] {
  const frecuencias = new Set(periodos.map((p) => p.frecuencia));
  if (frecuencias.size > 1) {
    throw new Error(`periodosDelEje: una medida en un nivel tiene UNA frecuencia, y llegan ${[...frecuencias].join(" y ")}`);
  }
  if (eje.tipo === "corte") {
    const p = periodoEnTiempo(periodos, eje.tiempo, regla);
    return p ? [p] : [];
  }
  if (eje.tipo === "ventana") return eje.n >= 1 ? periodosHasta(periodos, eje.hasta).slice(-eje.n) : [];
  return periodosEnAnios(periodos, eje.desde, eje.hasta);
}

// ─── Validación ──────────────────────────────────────────────────────────────

/** ¿Se puede escribir en una URL? Un sustituto UTF-16 suelto no: `encodeURIComponent` lanza. */
function textoBienFormado(s: string): boolean {
  try {
    encodeURIComponent(s);
    return true;
  } catch {
    return false;
  }
}

function erroresMedida(m: unknown, campo: string): ErrorPeticion[] {
  if (typeof m !== "object" || m === null || Array.isArray(m)) return [{ campo, motivo: "forma" }];
  const r = m as Record<string, unknown>;
  const out: ErrorPeticion[] = [];
  for (const k of Object.keys(r)) {
    if (!CAMPOS_MEDIDA.has(k)) out.push({ campo, motivo: "forma", detalle: `campo desconocido: ${k}` });
  }
  if (typeof r.indicador !== "string" || !RE_CODIGO.test(r.indicador)) {
    out.push({ campo, motivo: r.indicador === undefined ? "falta" : "forma", detalle: "indicador" });
  }
  for (const k of ["dimensiones", "variante"] as const) {
    const o = r[k];
    if (o === undefined) continue;
    const textos = esObjetoDeTextos(o)
      && Object.entries(o).every(([a, b]) =>
        a.length > 0 && a.length <= MAX_TEXTO_EJE && b.length <= MAX_TEXTO_EJE
        && !CLAVES_PROHIBIDAS.has(a) && textoBienFormado(a) && textoBienFormado(b));
    if (!textos) out.push({ campo, motivo: "forma", detalle: k });
  }
  for (const k of ["fuente", "dataset"] as const) {
    const v = r[k];
    if (v !== undefined && (typeof v !== "string" || !RE_CODIGO.test(v))) out.push({ campo, motivo: "forma", detalle: k });
  }
  if (r.frecuencia !== undefined && !esFrecuencia(r.frecuencia)) out.push({ campo, motivo: "forma", detalle: "frecuencia" });
  if (r.desglose !== undefined) out.push(...erroresDesglose(r.desglose, r.dimensiones, campo));
  return out;
}

/**
 * La forma del desglose de una medida: una lista de ejes (códigos), sin repetir, hasta
 * `MAX_EJES_DESGLOSE`, y ninguno fijado a la vez en `dimensiones`. Qué ejes admite cada medida lo
 * dice su proveedor, en el servidor.
 */
function erroresDesglose(d: unknown, dimensiones: unknown, campo: string): ErrorPeticion[] {
  if (!Array.isArray(d) || !d.every((x) => typeof x === "string" && RE_CODIGO.test(x))) {
    return [{ campo, motivo: "forma", detalle: "desglose" }];
  }
  const out: ErrorPeticion[] = [];
  if (new Set(d).size !== d.length) out.push({ campo, motivo: "repetido", detalle: "desglose" });
  if (d.length > MAX_EJES_DESGLOSE) out.push({ campo, motivo: "limite", detalle: `desglose: máximo ${MAX_EJES_DESGLOSE} ejes` });
  const fijados = esObjetoDeTextos(dimensiones) ? d.filter((x) => Object.hasOwn(dimensiones, x)) : [];
  if (fijados.length > 0) {
    out.push({ campo, motivo: "incompatible", detalle: `desglose: ${fijados.join(", ")} fijado también en dimensiones` });
  }
  return out;
}

function erroresTiempo(t: Tiempo, campo: string): ErrorPeticion[] {
  return esTiempoValido(t) ? [] : [{ campo, motivo: "forma" }];
}

/**
 * ¿Es un token de ubicación en su única forma? La de la gramática (`leerClave`, que solo recorta los
 * bordes) y, si es un id, sin ceros delante: `id:01` y `id:1` serían dos URLs de la misma entidad.
 */
function esTokenCanonico(u: unknown): boolean {
  const c = typeof u === "string" ? leerClave(u) : null;
  return !!c && (!("id" in c) || c.clave === escribirClave({ id: c.id }));
}

/** ¿Es una clave de nivel en su única forma? Una profundidad sin ceros delante ni `-0`. */
function esNivelCanonico(x: unknown): boolean {
  return esClaveNivel(x) && (!RE_PROFUNDIDAD_NIVEL.test(x) || String(Number(x)) === x);
}

function esEntero(x: unknown): x is number {
  return typeof x === "number" && Number.isInteger(x);
}

/**
 * Por qué no vale una petición (vacío = vale). Las medidas y las ubicaciones se cuentan sin
 * repetidas, como las sirve la URL canónica; el tiempo se mira tal cual (un día cuyo año no es
 * `anio` no vale, aunque la forma canónica lo arreglaría).
 */
export function validarPeticion(p: PeticionDatos): ErrorPeticion[] {
  const out: ErrorPeticion[] = [];
  const crudas: readonly unknown[] = Array.isArray(p.medidas) ? p.medidas : [];
  crudas.forEach((m, i) => out.push(...erroresMedida(m, `m[${i}]`)));
  const validas = out.length === 0 ? (crudas as MedidaPedida[]) : [];
  const crudasU: readonly unknown[] = Array.isArray(p.ubicaciones) ? p.ubicaciones : [];
  const n = normalizarPeticion({
    ...p,
    medidas: validas,
    ubicaciones: crudasU.filter((u): u is string => typeof u === "string"),
  });
  if (crudas.length === 0) out.push({ campo: "m", motivo: "falta" });
  if (n.medidas.length > MAX_MEDIDAS) out.push({ campo: "m", motivo: "limite", detalle: `máximo ${MAX_MEDIDAS}` });
  if (!esTokenCanonico(n.ambito)) out.push({ campo: "ambito", motivo: "forma" });
  if (typeof n.cartografia !== "string" || !esIdCartografia(n.cartografia)) {
    out.push({ campo: "cartografia", motivo: "forma" });
  }
  if (n.nivel !== undefined && !esNivelCanonico(n.nivel)) out.push({ campo: "nivel", motivo: "forma" });
  if (crudasU.some((u) => typeof u !== "string")) out.push({ campo: "u", motivo: "forma" });
  const us = n.ubicaciones ?? [];
  if (us.length > MAX_UBICACIONES) {
    out.push({ campo: "u", motivo: "limite", detalle: `máximo ${MAX_UBICACIONES}` });
  }
  // El índice es el de la lista pedida (el de la URL), no el de la forma canónica.
  crudasU.forEach((u, i) => {
    if (typeof u === "string" && !esTokenCanonico(u)) out.push({ campo: `u[${i}]`, motivo: "forma" });
  });
  out.push(...erroresBbox(p, n));
  const e = p.eje;
  if (!e || typeof e !== "object") out.push({ campo: "eje", motivo: "falta" });
  else if (e.tipo === "corte") out.push(...erroresTiempo(e.tiempo, "t"));
  else if (e.tipo === "ventana") {
    out.push(...erroresTiempo(e.hasta, "t"));
    if (!esEntero(e.n) || e.n < 1 || e.n > TOPE_CELDAS) out.push({ campo: "n", motivo: "forma" });
  } else if (e.tipo === "rango") {
    for (const k of ["desde", "hasta"] as const) {
      const a = e[k];
      // Sin año 0, como la coordenada de tiempo.
      if (!esEntero(a) || a === 0 || Math.abs(a) > ANIO_MAX_ABS) out.push({ campo: k, motivo: "forma" });
    }
    if (esEntero(e.desde) && esEntero(e.hasta) && e.desde > e.hasta) {
      out.push({ campo: "desde", motivo: "incompatible", detalle: "desde > hasta" });
    }
  } else {
    out.push({ campo: "eje", motivo: "forma" });
  }
  if (p.regla !== undefined && p.regla !== "exacto" && p.regla !== "vigente") out.push({ campo: "regla", motivo: "forma" });
  // `vigente` solo elige periodo en un corte: con una ventana o un rango daría otra URL para lo mismo.
  if (p.regla === "vigente" && e && typeof e === "object" && e.tipo !== "corte") {
    out.push({ campo: "regla", motivo: "incompatible", detalle: "vigente solo con un corte" });
  }
  if (p.margen !== undefined) {
    if (!esEntero(p.margen) || p.margen < 1 || p.margen > MAX_MARGEN_VIGENTE) {
      out.push({ campo: "margen", motivo: "forma", detalle: `entero de 1 a ${MAX_MARGEN_VIGENTE}` });
    } else if (p.regla !== "vigente") {
      out.push({ campo: "margen", motivo: "incompatible", detalle: "margen solo con regla=vigente" });
    }
  }
  for (const k of ["completar", "procedencia"] as const) {
    if (p[k] !== undefined && typeof p[k] !== "boolean") out.push({ campo: k, motivo: "forma" });
  }
  return out;
}

// ─── URL ─────────────────────────────────────────────────────────────────────

/** Escapa un valor de la URL dejando legibles `:` y `,` (válidos en la query y en los tokens). */
function escapar(v: string): string {
  return encodeURIComponent(v).replace(/%3A/g, ":").replace(/%2C/g, ",");
}

/** Una petición que no vale no tiene URL: `urlDatos` lanza esto, con los errores. */
export class PeticionDatosInvalida extends Error {
  constructor(readonly errores: readonly ErrorPeticion[]) {
    super(`petición de datos inválida: ${errores.map((e) => `${e.campo}:${e.motivo}`).join(", ")}`);
    this.name = "PeticionDatosInvalida";
  }
}

/**
 * La URL canónica de una petición: la ruta y sus parámetros en un orden fijo (`m`…, `ambito`,
 * `cartografia`, `nivel`, `u`, `bbox`, `t`, `n`, `desde`, `hasta`, `completar`, `regla`, `margen`, `procedencia`),
 * sin los que valen lo de defecto. La misma petición da siempre la misma cadena: es la clave de
 * caché (`["datos", urlDatos(p)]`). Lanza `PeticionDatosInvalida` si la petición no vale: escribirla
 * podría dar la URL de OTRA petición válida (`u=["id:1,id:2"]` se leería como dos).
 */
export function urlDatos(p: PeticionDatos): string {
  const errores = validarPeticion(p);
  if (errores.length > 0) throw new PeticionDatosInvalida(errores);
  const n = normalizarPeticion(p);
  const partes: string[] = n.medidas.map((m) => `m=${escapar(JSON.stringify(m))}`);
  partes.push(`ambito=${escapar(n.ambito)}`, `cartografia=${escapar(n.cartografia)}`);
  if (n.nivel !== undefined) partes.push(`nivel=${escapar(n.nivel)}`);
  if (n.ubicaciones) partes.push(`u=${n.ubicaciones.map(escapar).join(",")}`);
  if (n.bbox) partes.push(`bbox=${bboxKey(n.bbox)}`);
  const e = n.eje;
  if (e.tipo === "rango") {
    partes.push(`desde=${e.desde}`, `hasta=${e.hasta}`);
  } else {
    const t = escribirTiempo(e.tipo === "corte" ? e.tiempo : e.hasta);
    if (t !== null) partes.push(`t=${escapar(t)}`);
    if (e.tipo === "ventana") partes.push(`n=${e.n}`);
  }
  if (n.completar) partes.push("completar=1");
  if (n.regla) partes.push(`regla=${n.regla}`);
  if (n.margen !== undefined) partes.push(`margen=${n.margen}`);
  if (n.procedencia) partes.push("procedencia=1");
  if (n.lang === "en") partes.push("lang=en");
  return `${RUTA_DATOS}?${partes.join("&")}`;
}

/** Cuántas claves de objeto hay escritas en un texto JSON válido (un texto seguido de `:`). */
function clavesEnTexto(txt: string): number {
  let n = 0;
  for (let i = 0; i < txt.length; i++) {
    if (txt[i] !== '"') continue;
    for (i++; txt[i] !== '"'; i++) if (txt[i] === "\\") i++;
    let j = i + 1;
    while (j < txt.length && " \t\r\n".includes(txt[j]!)) j++;
    if (txt[j] === ":") n++;
  }
  return n;
}

/** Cuántas claves tienen los objetos de un valor JSON, a cualquier profundidad. */
function clavesEnValor(v: unknown): number {
  if (typeof v !== "object" || v === null) return 0;
  const hijos = Array.isArray(v) ? v : Object.values(v);
  return (Array.isArray(v) ? 0 : hijos.length) + hijos.reduce<number>((a, h) => a + clavesEnValor(h), 0);
}

/** Un parámetro que puede venir una vez como mucho. */
function uno(q: URLSearchParams, nombre: string, errores: ErrorPeticion[]): string | undefined {
  const vs = q.getAll(nombre);
  if (vs.length > 1) errores.push({ campo: nombre, motivo: "repetido" });
  return vs[0];
}

function entero(txt: string | undefined, campo: string, errores: ErrorPeticion[]): number | undefined {
  if (txt === undefined) return undefined;
  if (!/^-?\d{1,7}$/.test(txt)) {
    errores.push({ campo, motivo: "forma" });
    return undefined;
  }
  return Number(txt);
}

function bandera(txt: string | undefined, campo: string, errores: ErrorPeticion[]): boolean {
  if (txt === undefined || txt === "0") return false;
  if (txt === "1") return true;
  errores.push({ campo, motivo: "forma" });
  return false;
}

/**
 * Lee y valida una petición de su URL (la query, con o sin la ruta delante, o sus parámetros ya
 * leídos). Devuelve la petición NORMALIZADA, o todos los errores. Un parámetro que no es del
 * contrato es un error (`desconocido`): un `periodo=` o un `dim=` de la ruta vieja no pueden
 * convertirse en silencio en «lo último de la expresión por defecto». Los del contrato repetidos
 * también (`m` es el único que se repite).
 */
export function leerPeticion(entrada: URLSearchParams | string): LecturaPeticion {
  let q: URLSearchParams;
  if (typeof entrada === "string") {
    // Solo una ruta (`/api/datos?…`) o una URL (`https://…?…`) llevan algo delante de la query; en
    // otro texto todo es query, y un `?` dentro de un valor no se come lo que va antes.
    const conRuta = entrada.startsWith("/") || /^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(entrada);
    const i = conRuta ? entrada.indexOf("?") : entrada.startsWith("?") ? 0 : -1;
    q = new URLSearchParams(i >= 0 ? entrada.slice(i + 1) : conRuta ? "" : entrada);
  } else {
    q = entrada;
  }
  const errores: ErrorPeticion[] = [];
  for (const k of new Set(q.keys())) {
    if (!PARAMETROS_DATOS.has(k)) errores.push({ campo: k, motivo: "desconocido" });
  }

  const medidas: MedidaPedida[] = [];
  const textos = q.getAll("m");
  if (textos.length === 0) errores.push({ campo: "m", motivo: "falta" });
  textos.forEach((txt, i) => {
    const campo = `m[${i}]`;
    if (txt.length > MAX_TEXTO_MEDIDA) return void errores.push({ campo, motivo: "limite" });
    let raw: unknown;
    try {
      raw = JSON.parse(txt);
    } catch {
      return void errores.push({ campo, motivo: "forma", detalle: "JSON" });
    }
    // `{"indicador":"a","indicador":"b"}` se lee como `b` sin avisar: dos claves iguales son un error.
    if (clavesEnTexto(txt) !== clavesEnValor(raw)) return void errores.push({ campo, motivo: "forma", detalle: "clave repetida" });
    const malos = erroresMedida(raw, campo);
    if (malos.length > 0) return void errores.push(...malos);
    medidas.push(raw as MedidaPedida);
  });

  const ambito = uno(q, "ambito", errores);
  if (ambito === undefined || ambito === "") errores.push({ campo: "ambito", motivo: "falta" });
  const cartografia = uno(q, "cartografia", errores);
  if (cartografia === undefined || cartografia === "") errores.push({ campo: "cartografia", motivo: "falta" });
  const nivel = uno(q, "nivel", errores);
  const u = uno(q, "u", errores);
  const ubicaciones = u ? u.split(",") : [];
  const bboxTxt = uno(q, "bbox", errores);
  const bboxLeido = leerBboxEstricto(bboxTxt);
  if (!bboxLeido.ok) errores.push({ campo: "bbox", motivo: "forma", detalle: bboxLeido.mensaje });

  const t = uno(q, "t", errores);
  const nTxt = uno(q, "n", errores);
  const desdeTxt = uno(q, "desde", errores);
  const hastaTxt = uno(q, "hasta", errores);
  let eje: EjePedido | null = null;
  if (desdeTxt !== undefined || hastaTxt !== undefined) {
    if (t !== undefined || nTxt !== undefined) {
      errores.push({ campo: "desde", motivo: "incompatible", detalle: "rango con t o n" });
    }
    const desde = entero(desdeTxt, "desde", errores);
    const hasta = entero(hastaTxt, "hasta", errores);
    if (desdeTxt === undefined) errores.push({ campo: "desde", motivo: "falta" });
    if (hastaTxt === undefined) errores.push({ campo: "hasta", motivo: "falta" });
    if (desde !== undefined && hasta !== undefined) eje = { tipo: "rango", desde, hasta };
  } else {
    const tiempo = leerTiempo(t);
    if (!tiempo) errores.push({ campo: "t", motivo: "forma" });
    const n = entero(nTxt, "n", errores);
    if (tiempo) eje = nTxt === undefined ? { tipo: "corte", tiempo } : n !== undefined ? { tipo: "ventana", hasta: tiempo, n } : null;
  }

  const completar = bandera(uno(q, "completar", errores), "completar", errores);
  const procedencia = bandera(uno(q, "procedencia", errores), "procedencia", errores);
  const margenTxt = uno(q, "margen", errores);
  const margen = margenTxt !== undefined ? entero(margenTxt, "margen", errores) : undefined;
  const reglaTxt = uno(q, "regla", errores);
  const langTxt = uno(q, "lang", errores);
  if (reglaTxt !== undefined && reglaTxt !== "exacto" && reglaTxt !== "vigente") {
    errores.push({ campo: "regla", motivo: "forma" });
  }

  if (errores.length > 0 || !eje || !ambito || !cartografia) return { ok: false, errores };
  const p: PeticionDatos = {
    medidas,
    ambito,
    cartografia,
    ...(nivel !== undefined ? { nivel } : {}),
    ubicaciones,
    ...(bboxLeido.ok && bboxLeido.bbox ? { bbox: bboxLeido.bbox } : {}),
    eje,
    completar,
    procedencia,
    ...(reglaTxt === "vigente" ? { regla: "vigente" as const } : {}),
    ...(margen !== undefined ? { margen } : {}),
    ...(langTxt === "en" ? { lang: "en" as const } : {}),
  };
  const invalida = validarPeticion(p);
  return invalida.length > 0 ? { ok: false, errores: invalida } : { ok: true, peticion: normalizarPeticion(p) };
}

// ─── La respuesta ────────────────────────────────────────────────────────────

/** Versión de la forma de la respuesta. */
export const VERSION_DATOS = 1;

/**
 * Un periodo servido: su etiqueta (la de la fuente: `2024`, `2024-T2`, `2024-M06`, `2024-06-03`),
 * su fecha (el primer día de su intervalo, `intervaloDePeriodo`, en forma canónica), su año y su
 * frecuencia. Su identidad es (etiqueta, frecuencia): una serie diaria y una semanal comparten
 * etiquetas (`2014-06-30`), y dos medidas de la misma respuesta pueden traer las dos.
 */
export interface PeriodoServido {
  periodo: string;
  fecha: string;
  anio: number;
  frecuencia: Frecuencia;
}

/** Una ubicación servida: su token, su entidad, su código en el esquema de su nivel y su nivel. */
export interface UbicacionServida {
  /**
   * El token con el que se sirve. AUSENTE = `id:<entidad>` (la de las ubicaciones del nivel, que es la
   * inmensa mayoría y se deduce de `entidad`); viaja solo si es otro (un token `esquema:código` o
   * `nivel:código` pedido en `u=`). Se lee SIEMPRE con `claveDeUbicacion`, nunca a pelo.
   */
  clave?: TokenUbicacion;
  entidad: number;
  codigo: string;
  nivel: string;
  /**
   * Su nombre: solo el de una unidad de un nivel fuera de la cartografía que su proveedor nombra
   * (fase 5, P9: ninguna otra ruta la nombra). Las demás se nombran por `/api/ubicaciones` o la geometría.
   */
  nombre?: string;
}

/** El token de una ubicación servida: el suyo si viaja; si no, `id:<entidad>`. */
export function claveDeUbicacion(u: Pick<UbicacionServida, "clave" | "entidad">): TokenUbicacion {
  return u.clave ?? escribirClave({ id: u.entidad });
}

/**
 * Lo que solo viaja con `procedencia=1` de una serie: lo que el Linaje cuenta de ella
 * (`SerieProcedencia`, `lib/types.ts`), salvo lo que es de cada observación (`CapturaServida`).
 */
export interface ProcedenciaSerie {
  /** Nombre de la serie tal y como la publica la fuente (`fuente_serie.nombre`). */
  serieNombre: string | null;
  /** Identificador de la serie en el proveedor (la tabla del INE…). */
  serieExterna: string | null;
  /** Metadata no territorial que distingue la serie; `null` si no tiene. */
  variante: Record<string, string> | null;
  /** Cómo se obtuvo: la publica la fuente, la derivamos, o la repartimos a fronteras de la época. */
  calculo: "observado" | "derivado" | "repartido";
  /** Solo con `calculo: "derivado"`. */
  derivacion: SerieDerivacion | null;
  /** URL de la serie concreta en el proveedor. */
  url: string | null;
}

/**
 * UNA SERIE SERVIDA es una fila de `indicadores.fuente_serie` (su `id` es `serie`) que aporta
 * filas a la respuesta para una medida: una medida puede tener varias (el INE publica la población
 * como una serie por provincia; dos ediciones, si cada una sirve un año). Su edición es `sourceId`
 * (`raw.raw_sources`) y su dataset, `dataset`. Dos medidas no comparten una entrada de `series`.
 *
 * Las filas RECONSTRUIDAS de abajo arriba (`completar=1`) no salen de una serie sino de las de las
 * ubicaciones de abajo: van a una entrada con `serie: null` por edición, cuya licencia es la
 * combinada (la más restrictiva) de esas series y cuya unidad es la suya si todas coinciden. Una
 * entrada así no tiene ficha de serie (`serieProcedenciaDe` da `null`), como hoy.
 *
 * AGRUPADAS POR EDICIÓN sin `procedencia=1` (ronda 1 de D2): entonces hay UNA entrada por (medida,
 * `sourceId`, `dataset`, `vintage`, `unidad`, `licencia`, `atribucion`), con `serie: null` y
 * `nombre: null`, y todas las filas de esa edición apuntan a ella (el INE publica la renta como una
 * serie por municipio: 8.059 entradas iguales salvo el id eran el 81 % del mapa municipal). Con
 * `procedencia=1`, una por `fuente_serie`, como arriba. `serie: null` NO dice que la fila sea
 * reconstruida: eso lo dice su procedencia (`filas.o`), que es lo que lee `celdasDe`.
 */
export interface SerieServida {
  /** Índice en `medidas`. */
  medida: number;
  /** `fuente_serie.id`; `null` = el agregado de las series de abajo de esta edición. */
  serie: number | null;
  /** La edición (`source_id`). */
  sourceId: string;
  dataset: string;
  /** Nombre legible del dataset. */
  nombre: string | null;
  vintage: string | null;
  /** Unidad de ESTA serie (`fuente_serie.unidad`). */
  unidad: string | null;
  /** Licencia efectiva de la serie (flags de la serie, o de su fuente). */
  licencia: FlagsLicencia;
  atribucion: string | null;
  /** Solo con `procedencia=1`. */
  procedencia?: ProcedenciaSerie;
  /**
   * Solo en una medida desglosada (`MedidaPedida.desglose`): el valor de cada eje abierto en las filas
   * de esta serie (`{partido: "X"}`). Una entrada por (edición, valores), también agrupada por
   * edición. Sus celdas van en `claveDeDesglose(medida.clave, dimensiones)`.
   */
  dimensiones?: Readonly<Record<string, string>>;
  /**
   * Solo en una serie de una medida CATEGÓRICA (fase 6, H5): su diccionario, en orden. Sus filas
   * llevan en `filas.v` el ÍNDICE de la categoría en esta lista, y `celdasDe` entrega cada celda
   * con el valor de la categoría (`Celda.v`) y la categoría misma (`Celda.categoria`). Una fila
   * heredada de la unidad que la contiene lleva en `filas.o` la procedencia `heredado` con la clave
   * de esa unidad (`de`). Sin categorías no viaja: la respuesta de siempre no cambia.
   */
  categorias?: DiccionarioCategorias;
}

/**
 * De qué captura del raw lake sale una observación y qué tipo de dato declara (`Definitivo`,
 * `Provisional`…). Es de cada observación, no de la serie: viaja en una tabla aparte y cada fila
 * la señala (`filas.k`). Solo con `procedencia=1`.
 */
export interface CapturaServida {
  snapshotId: string | null;
  fetchedAt: string | null;
  tipoDato: string | null;
}

/** Las filas largas, en columnas paralelas: la fila `i` es (`s[i]`, `u[i]`, `p[i]`, `v[i]`). */
export interface FilasDatos {
  /** Índice en `series`. */
  s: number[];
  /**
   * Índice en `ubicaciones`. AUSENTE = la fila `i` es la ubicación `i` (tantas filas como
   * ubicaciones, en su orden: un mapa de una medida en un periodo); con varias medidas o varios
   * periodos, viaja. Se lee SIEMPRE con `ubicacionDeFila`.
   */
  u?: number[];
  /** Índice en `periodos`. */
  p: number[];
  /** El valor: un número finito; en una serie categórica, el índice en su `categorias`. */
  v: number[];
  /** Procedencia de las filas que no son observadas, por índice de fila. Ausente = observada. */
  o?: Readonly<Record<number, Procedencia>>;
  /** Solo con `procedencia=1`: índice en `capturas` de cada fila (paralela); −1 = sin captura. */
  k?: number[];
  /**
   * (Fase 6, H6.) El DETALLE DEL DOMINIO de las filas que lo traen, por índice de fila: lo que el
   * proveedor de una medida de dominio sabe de la celda y el núcleo no lee (quién gobierna: el cargo,
   * la persona, el partido, desde cuándo, la fuente). Opaco para el núcleo; ausente = ninguna lo trae.
   */
  d?: Readonly<Record<number, unknown>>;
}

/**
 * Cómo salió una medida en un nivel:
 *   · `ok`: hay al menos una fila;
 *   · `sin_dato`: hay series de la medida a ese nivel, pero ninguna en el tiempo pedido;
 *   · `sin_serie_en_nivel`: ninguna serie la publica a ese nivel (ni, con `completar`, por debajo);
 *   · `bloqueada`: lo que habría que servir lo niega la licencia (`bloqueados` dice qué años).
 */
export type EstadoMedida = "ok" | "sin_dato" | "sin_serie_en_nivel" | "bloqueada";

/** Por qué no se completó de abajo arriba un nivel que lo pidió (`completar=1`). */
export type MotivoSinCompletar =
  /** La regla de la medida no la deja agregar (un índice). */
  | "no_agregable"
  /** La licencia de las series de abajo no deja hacer obras derivadas: se sirve lo observado. */
  | "licencia"
  /** El nivel no está en ninguna escalera del dato: no hay de dónde reconstruir. */
  | "sin_escalera";

/** Lo que se resolvió de una medida en un nivel del dato (el pedido o el de una ubicación de `u=`). */
export interface MedidaEnNivel {
  estado: EstadoMedida;
  /**
   * La frecuencia servida en este nivel: UNA (la pedida o la de la variante por defecto). Todas las
   * filas de la medida en ubicaciones de este nivel son de periodos de esta frecuencia. `null` si
   * no hay serie.
   */
  frecuencia: Frecuencia | null;
  /** El año servido (el del corte, o el último con dato si se pidió lo último); `null` sin dato. */
  anioServido: number | null;
  /**
   * La etiqueta del periodo servido en un corte (`2024`, `2024-T2`, `2025-M11`), el que eligió
   * `periodosDelEje`: con `t=2025`, el último periodo con dato de 2025 (el mes, el trimestre); con
   * `t=2025-06-15`, el que contiene ese día. Las ediciones del escenario van atadas a ella. `null`
   * sin dato, en una ventana o un rango, y con `regla=vigente` si cada ubicación tiene el suyo.
   */
  periodoServido: string | null;
  /** Qué fuente sirve cada año servido (`elegirFuente`, `lib/core/resolucionFuente.ts`). */
  resolucion: Readonly<Record<number, ResolucionFuente>>;
  /** Qué años tiene cada edición, en orden, con la preferencia ya aplicada. */
  cobertura: readonly CoberturaFuente[];
  /** Se pidieron las fronteras de la época y se sirven las actuales. */
  referencia?: SustitucionReferencia;
  /** Años negados por licencia, con el flag que los niega. */
  bloqueados?: Readonly<Record<number, string>>;
  /** Solo si se pidió `completar=1`: si se completó, y si no, por qué. */
  completado?: { hecho: true } | { hecho: false; motivo: MotivoSinCompletar };
  /**
   * HERENCIA (fase 4, D6a; `lib/datos/herencia.ts`): lo que declaraba `/api/indicadores` de esta
   * medida en este nivel y la respuesta del contrato no dice. Solo en un corte y mientras su
   * interruptor siga encendido; lo lee `aRespuestaIndicadores` (`lib/core/respuestaIndicadores.ts`).
   * Se va con la herencia.
   */
  hoy?: DeclaradoHoy;
}

/** Lo que declaraba hoy `/api/indicadores` de una medida en un nivel (ver `MedidaEnNivel.hoy`). */
export interface DeclaradoHoy {
  /**
   * Herencia `licenciaComoHoy`: la licencia que declaraba la respuesta, la de TODAS las series del
   * indicador en la edición servida (sin filas, en la que hoy la habría servido; sin edición, la de la
   * clasificación más cerrada, sin fuente). `null` = no se declaraba ninguna; ausente = el interruptor
   * está apagado (la de la serie servida).
   */
  licencia?: (FlagsLicencia & { fuente: string | null }) | null;
  /** Herencia `datasetQueNoAplicaSinFiltro`: el periodo que se ecoaba sin año, hubiera filas o no. */
  periodo?: string | null;
}

/** Una medida servida: la pedida, su identidad y lo que se resolvió en cada nivel. */
export interface MedidaServida {
  /** Identidad de la medida en la respuesta (`claveDePedida(pedida)`): por ella se leen sus celdas. */
  clave: ClaveMedida;
  pedida: MedidaPedida;
  /** El indicador servido: el pedido, o el vivo si se pidió un alias. */
  indicador: string;
  /** La expresión servida (la pedida, con el defecto y la referencia ya resueltos). */
  dimensiones: Record<string, string>;
  /** El de sus niveles juntos: `estadoDeMedida(porNivel)`. */
  estado: EstadoMedida;
  /** Por nivel del dato: el pedido y el de cada ubicación de `u=` de otro nivel. */
  porNivel: Readonly<Record<string, MedidaEnNivel>>;
  /** Solo con `procedencia=1`: las fuentes de las series servidas, con su licencia. */
  fuentes?: readonly FuenteDataset[];
}

/**
 * La respuesta de `/api/datos`. `series` va agrupada por edición salvo con `procedencia=1` (ver
 * `SerieServida`): lo observado y lo reconstruido se distinguen por `filas.o`, no por su serie. Lo
 * que se deduce no viaja: la clave `id:<entidad>` de una ubicación (`claveDeUbicacion`) ni el índice
 * de ubicación cuando la fila i es la ubicación i (`ubicacionDeFila`).
 */
export interface RespuestaDatos {
  v: typeof VERSION_DATOS;
  periodos: readonly PeriodoServido[];
  ubicaciones: readonly UbicacionServida[];
  series: readonly SerieServida[];
  medidas: readonly MedidaServida[];
  /** Solo con `procedencia=1`: las capturas que señalan `filas.k`. */
  capturas?: readonly CapturaServida[];
  /**
   * Solo si alguna medida va desglosada (`MedidaPedida.desglose`) y su proveedor los da: lo que se sabe
   * de cada valor de un eje abierto que aparece en `series[].dimensiones` (fase 5, P6a1), por eje y
   * valor. Sin desglose no viaja: la respuesta de siempre no cambia.
   */
  valoresEje?: Readonly<Record<string, Readonly<Record<string, ValorDeEje>>>>;
  filas: FilasDatos;
}

/**
 * Lo que se sabe de UN VALOR de un eje abierto (fase 5, P6a1): el partido `12` es «PSOE», se llama
 * «Partido Socialista Obrero Español» y se pinta de rojo. Lo da el proveedor de la medida
 * (`ProveedorDatos.valoresDeEje`), del dato, no de una lista escrita.
 */
export interface ValorDeEje {
  /** El rótulo corto (la sigla de un partido). */
  etiqueta: string;
  /** El nombre largo, si lo tiene. */
  nombre: string | null;
  /** El color con que se pinta (`#RRGGBB`), si lo tiene. */
  color: string | null;
}

/** El índice en `ubicaciones` de la fila `i`: `filas.u[i]`, o `i` si `u` no viaja (ver `FilasDatos.u`). */
export function ubicacionDeFila(filas: Pick<FilasDatos, "u">, i: number): number {
  return filas.u ? filas.u[i]! : i;
}

/** Del estado más útil al menos: el de una medida es el primero que tenga alguno de sus niveles. */
const PRIORIDAD_ESTADO: readonly EstadoMedida[] = ["ok", "bloqueada", "sin_dato", "sin_serie_en_nivel"];

/**
 * El estado de una medida desde el de sus niveles: `ok` si alguno lo es; si no, `bloqueada` si
 * alguno lo está; si no, `sin_dato` si alguno tiene serie; si no (o sin niveles),
 * `sin_serie_en_nivel`.
 */
export function estadoDeMedida(porNivel: Readonly<Record<string, Pick<MedidaEnNivel, "estado">>>): EstadoMedida {
  const estados = new Set(Object.values(porNivel).map((n) => n.estado));
  return PRIORIDAD_ESTADO.find((e) => estados.has(e)) ?? "sin_serie_en_nivel";
}

// ─── Identidad de una medida pedida ──────────────────────────────────────────

/** Separadores de `claveMedida` y de las ranuras (`lib/core/textoMedida.ts`, `lib/core/formula.ts`). */
const PREFIJO_CLAVE_INDICADOR = "ind:";
const SEP_EXPRESION = "#";
const SEP_PAR = ",";
const SEP_EJE = "=";
const SEP_RANURA_PEDIDA = "~";

/**
 * Escapa en un trozo de la clave los caracteres que la separan (`%`, `#`, `,`, `=`, `~`). Un código
 * normal no lleva ninguno y queda igual.
 */
function escaparTrozo(s: string): string {
  return s.replace(/[%#,=~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
}

/**
 * La identidad de una medida pedida, la que lleva `MedidaServida.clave`:
 *
 *   ind:<indicador>[#<eje>=<valor>,…][~src:<fuente>][~ds:<dataset>][~f:<frecuencia>][~d:<eje>,…][~v<variante en JSON>]
 *
 * con los ejes ordenados y sus claves y valores escapados (`escaparTrozo`). Es INYECTIVA por
 * construcción: dos pedidas distintas en forma canónica (`normalizarMedida`) tienen claves
 * distintas, porque cada trozo está escapado o es un código sin separadores, y la variante, el único
 * texto libre sin escapar, va la última y entera en JSON.
 *
 * Es la de `claveMedida` del cliente (`ind:<clave efectiva>`) cuando no hay preferencias y los
 * valores son códigos normales, con una diferencia: no consulta el registro de metadatos, así que
 * NO pliega la expresión por defecto a la clave pelada (`pib` con su expresión por defecto nombrada
 * da `ind:pib#…`, no `ind:pib`). Si la plegara, dos pedidas distintas compartirían clave y la clave
 * dependería de que el registro hubiera llegado. Quien lee celdas lo hace con `claveDePedida` de lo
 * que pidió, no con `claveMedida`.
 */
export function claveDePedida(m: MedidaPedida): ClaveMedida {
  const n = normalizarMedida(m);
  const dims = n.dimensiones
    ? `${SEP_EXPRESION}${Object.entries(n.dimensiones).map(([k, v]) => `${escaparTrozo(k)}${SEP_EJE}${escaparTrozo(v)}`).join(SEP_PAR)}`
    : "";
  const ranura = [
    ...(n.fuente ? [`src:${escaparTrozo(n.fuente)}`] : []),
    ...(n.dataset ? [`ds:${escaparTrozo(n.dataset)}`] : []),
    ...(n.frecuencia ? [`f:${escaparTrozo(n.frecuencia)}`] : []),
    ...(n.desglose ? [`d:${n.desglose.map(escaparTrozo).join(SEP_PAR)}`] : []),
    ...(n.variante ? [`v${JSON.stringify(n.variante)}`] : []),
  ].map((r) => `${SEP_RANURA_PEDIDA}${r}`).join("");
  return `${PREFIJO_CLAVE_INDICADOR}${escaparTrozo(n.indicador)}${dims}${ranura}`;
}

/** Separa la clave de una medida desglosada de los valores de una de sus series. */
const SEP_DESGLOSE = "@";

/** Escapa un trozo de los valores de un desglose: los separadores de la clave y el `@`. */
function escaparTrozoDesglose(s: string): string {
  return escaparTrozo(s).replace(/@/g, "%40");
}

/**
 * La identidad de las celdas de UNA serie de una medida desglosada (`MedidaPedida.desglose`): la
 * clave de la medida (`claveDePedida`, que lleva `~d:`) seguida de `@` y los valores de los ejes
 * abiertos, ordenados y escapados (`<eje>=<valor>,…`). `celdasDe` pone ahí las celdas de cada serie
 * con `dimensiones`. Inyectiva: los valores no llevan `@` sin escapar, así que el último `@` separa,
 * y ninguna clave de una medida sin desglose lleva `~d:`.
 */
export function claveDeDesglose(clave: ClaveMedida, valores: Readonly<Record<string, string>>): ClaveMedida {
  const pares = Object.entries(valores)
    .sort(([a], [b]) => porTexto(a, b))
    .map(([k, v]) => `${escaparTrozoDesglose(k)}${SEP_EJE}${escaparTrozoDesglose(v)}`);
  return `${clave}${SEP_DESGLOSE}${pares.join(SEP_PAR)}`;
}

// ─── Celdas ──────────────────────────────────────────────────────────────────

/** La procedencia de una fila que no dice otra cosa (`OBSERVADO` de `lib/core/procedencia.ts`). */
const OBSERVADA: Procedencia = Object.freeze({ tipo: "observado" }) as Procedencia;

/**
 * Una celda de la respuesta: la del núcleo (`Celda`) con la serie que la sirvió (índice en
 * `series`) y, con `procedencia=1`, su captura. `licencia` va SIEMPRE (la de la serie), también
 * cuando es permisiva: quien decide pregunta a `esPermisiva`/`puedeDerivar`.
 */
export interface CeldaDatos extends Celda {
  /** En la respuesta, siempre: la de la fila de la serie, u observada. */
  origen: Procedencia;
  serie: number;
  captura?: CapturaServida;
}

/** Las celdas de una respuesta: medida → ubicación → periodo. */
export type CeldasDatos = Map<ClaveMedida, Map<TokenUbicacion, Map<string, CeldaDatos>>>;

function malFormada(motivo: string): never {
  throw new Error(`respuesta de datos mal formada: ${motivo}`);
}

/**
 * Las celdas de una respuesta, por clave de medida, token de ubicación y etiqueta de periodo (las de
 * una medida desglosada, por `claveDeDesglose` de cada serie; su propia clave queda vacía). La
 * etiqueta basta dentro de (medida, ubicación): una ubicación es de un nivel y una medida tiene UNA
 * frecuencia por nivel, y eso se comprueba aquí (dos frecuencias de una medida en un nivel lanzan).
 * Toda medida servida tiene su entrada, aunque no traiga filas (sin dato, bloqueada). Cada celda
 * lleva la edición que la sirvió (`fuente`), la licencia de su serie y su procedencia (observada si
 * la fila no dice otra cosa).
 *
 * Lanza si la respuesta no cumple el contrato: columnas que no son paralelas, una fila que apunta
 * fuera de sus tablas, un valor que no es un número finito, dos filas en la misma celda, dos
 * medidas con la misma clave, tablas con entradas repetidas (un periodo es su etiqueta Y su
 * frecuencia) o una medida con dos frecuencias en un nivel. Leerla a medias daría un mapa con
 * huecos (o con una cifra elegida al azar) que parecen datos.
 */
export function celdasDe(r: RespuestaDatos): CeldasDatos {
  const out: CeldasDatos = new Map();
  const porMedida = r.medidas.map((m) => {
    if (out.has(m.clave)) malFormada(`dos medidas con la clave ${m.clave}`);
    const nuevo = new Map<TokenUbicacion, Map<string, CeldaDatos>>();
    out.set(m.clave, nuevo);
    return nuevo;
  });
  if (new Set(r.ubicaciones.map(claveDeUbicacion)).size !== r.ubicaciones.length) malFormada("ubicaciones repetidas");
  if (new Set(r.periodos.map((p) => `${p.frecuencia} ${p.periodo}`)).size !== r.periodos.length) malFormada("periodos repetidos");
  const { s, u, p, v, o, k } = r.filas;
  if ((u && u.length !== s.length) || p.length !== s.length || v.length !== s.length || (k && k.length !== s.length)) {
    malFormada("las columnas de las filas no son paralelas");
  }
  // Sin `u`, la fila i es la ubicación i: tantas filas como ubicaciones.
  if (!u && s.length !== r.ubicaciones.length) malFormada("sin `u`, tantas filas como ubicaciones");
  const claves = r.ubicaciones.map(claveDeUbicacion);
  // Una procedencia que no es de ninguna fila diría de una celda algo que no es.
  for (const i of Object.keys(o ?? {})) {
    if (!/^(0|[1-9]\d*)$/.test(i) || Number(i) >= s.length) malFormada(`procedencia de una fila que no está (${i})`);
  }
  // Lo de cada serie, una vez: a qué medida va y qué lleva cada celda suya. La de una medida
  // desglosada, a la clave de sus valores (`claveDeDesglose`).
  const deSerie = r.series.map((se, i) => {
    let celdas = porMedida[se.medida];
    if (!celdas) malFormada(`la serie ${i} es de una medida que no está`);
    if (se.dimensiones) {
      const m = r.medidas[se.medida]!;
      if (!m.pedida.desglose?.length) malFormada(`la serie ${i} trae dimensiones y su medida no se desglosa`);
      const clave = claveDeDesglose(m.clave, se.dimensiones);
      const ya = out.get(clave);
      if (ya) celdas = ya;
      else out.set(clave, (celdas = new Map()));
    }
    return { medida: se.medida, celdas, fuente: se.sourceId, licencia: se.licencia, categorias: se.categorias };
  });
  // La frecuencia de cada (medida, nivel), la de su primera fila.
  const frecuenciaEn = new Map<string, Frecuencia>();
  for (let i = 0; i < s.length; i++) {
    const se = deSerie[s[i]!];
    const iu = u ? u[i]! : i;
    const ub = r.ubicaciones[iu];
    const per = r.periodos[p[i]!];
    if (!se || !ub || !per) malFormada(`la fila ${i} apunta fuera de sus tablas`);
    const valor = v[i];
    if (typeof valor !== "number" || !Number.isFinite(valor)) malFormada(`la fila ${i} no trae un número finito`);
    // En una serie categórica el valor es el índice de su categoría: uno que no está sería una
    // categoría inventada.
    const categoria = se.categorias ? se.categorias[valor] : undefined;
    if (se.categorias && (!Number.isInteger(valor) || !categoria)) malFormada(`la fila ${i} no apunta a una categoría de su serie`);
    const captura = k ? (k[i] === -1 ? undefined : r.capturas?.[k[i]!]) : undefined;
    if (k && k[i] !== -1 && !captura) malFormada(`la fila ${i} apunta a una captura que no está`);
    const enNivel = `${se.medida} ${ub.nivel}`;
    const f = frecuenciaEn.get(enNivel);
    if (f === undefined) frecuenciaEn.set(enNivel, per.frecuencia);
    else if (f !== per.frecuencia) malFormada(`la medida ${se.medida} trae dos frecuencias en el nivel ${ub.nivel} (fila ${i})`);
    const clave = claves[iu]!;
    let porPeriodo = se.celdas.get(clave);
    if (!porPeriodo) se.celdas.set(clave, (porPeriodo = new Map()));
    if (porPeriodo.has(per.periodo)) malFormada(`dos filas en la misma celda (fila ${i})`);
    porPeriodo.set(per.periodo, {
      v: categoria ? categoria.valor : valor,
      ...(categoria ? { categoria } : {}),
      origen: o?.[i] ?? OBSERVADA,
      fuente: se.fuente,
      licencia: se.licencia,
      serie: s[i]!,
      ...(captura ? { captura } : {}),
    });
  }
  return out;
}

/**
 * La procedencia de una celda en la forma que lee hoy el Linaje (`SerieProcedencia`, la de
 * `/api/procedencia?kind=indicador`), desde una respuesta pedida con `procedencia=1`. `null` si la
 * respuesta no la trae (sin `procedencia=1`) o la fuente de la serie no está en `fuentes`.
 */
export function serieProcedenciaDe(
  r: RespuestaDatos,
  celda: CeldaDatos,
  ubicacion: TokenUbicacion,
  periodo: string,
): SerieProcedencia | null {
  const se = r.series[celda.serie];
  const proc = se?.procedencia;
  const m = se ? r.medidas[se.medida] : undefined;
  const fuente = m?.fuentes?.find((f) => f.sourceId === se!.sourceId);
  if (!se || se.serie === null || !proc || !m || !fuente) return null;
  const c = celda.captura;
  return {
    serieId: se.serie,
    indicador: m.indicador,
    serieNombre: proc.serieNombre,
    serieExterna: proc.serieExterna,
    variante: proc.variante,
    unidad: se.unidad,
    nivel: r.ubicaciones.find((u) => claveDeUbicacion(u) === ubicacion)?.nivel ?? "",
    periodo,
    tipoDato: c?.tipoDato ?? null,
    calculo: proc.calculo,
    derivacion: proc.derivacion,
    url: proc.url,
    fuente,
    captura: c && (c.snapshotId || c.fetchedAt) ? { snapshotId: c.snapshotId, fetchedAt: c.fetchedAt } : null,
  };
}

/**
 * Las fuentes que sirven una medida en un nivel, en la forma que lee hoy la atribución del Linaje
 * (`FuenteEnUso`, la de `/api/procedencia?kind=fuentes`), desde una respuesta pedida con
 * `procedencia=1`: cada edición de `fuentes` con alguna fila en una ubicación de ese nivel, por
 * `sourceId`; `nSeries`, cuántas entradas de `series` de esa edición aportan esas filas (el agregado
 * de abajo cuenta como una); `unidad`, la de esas series si todas las que la dicen coinciden; y
 * `periodo`, el servido en el nivel (`periodoServido`). Vacío sin `procedencia=1`.
 */
export function fuentesEnUsoDe(r: RespuestaDatos, clave: ClaveMedida, nivel: string): FuenteEnUso[] {
  const im = r.medidas.findIndex((m) => m.clave === clave);
  const m = r.medidas[im];
  if (!m?.fuentes) return [];
  const usadas = new Set<number>();
  for (let i = 0; i < r.filas.s.length; i++) {
    const is = r.filas.s[i]!;
    if (r.series[is]?.medida === im && r.ubicaciones[ubicacionDeFila(r.filas, i)]?.nivel === nivel) usadas.add(is);
  }
  const porEdicion = new Map<string, SerieServida[]>();
  for (const is of usadas) {
    const se = r.series[is]!;
    const lista = porEdicion.get(se.sourceId);
    if (lista) lista.push(se);
    else porEdicion.set(se.sourceId, [se]);
  }
  const periodo = m.porNivel[nivel]?.periodoServido ?? null;
  return m.fuentes
    .filter((f) => porEdicion.has(f.sourceId))
    .sort((a, b) => porTexto(a.sourceId, b.sourceId))
    .map((f) => {
      const ses = porEdicion.get(f.sourceId)!;
      const unidades = new Set(ses.map((se) => se.unidad?.trim()).filter((x): x is string => !!x));
      return { ...f, nSeries: ses.length, unidad: unidades.size === 1 ? [...unidades][0]! : null, periodo };
    });
}
