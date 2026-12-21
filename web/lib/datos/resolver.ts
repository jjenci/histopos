// ─────────────────────────────────────────────────────────────────────────────
// QUÉ SE SIRVE de una medida en un nivel del dato (generalización, fase 4, D2): qué edición, con qué
// variante, en qué frecuencia y qué periodos, año a año. Solo en el servidor. La receta es la del
// contrato (`lib/core/datos.ts`, `periodosDelEje`, y el informe de D1a):
//
//   1. EL ORDEN de las ediciones lo da la BD: `indicadores.orden_fuentes(indicador, nivel, expresión
//      completa, camino del ámbito)` (migración 175), una vez por (medida, nivel). La expresión
//      completa es la de la celda del catálogo que casa con la pedida (la regla de `condDimensiones`:
//      contención, ausencias y el defecto del indicador). Una edición FIJADA por quien pide (`fuente`)
//      va delante aunque `orden_fuentes` no la devuelva (retirada). Con `completar`, detrás van las
//      de los niveles de debajo (de donde se reconstruye), en su orden.
//   2. LA VARIANTE de cada edición: la pedida o la de defecto, como `varianteDefecto` de hoy (la
//      metadata «más total» de sus series en el nivel; a igualdad, la de más observaciones: `n_obs` del
//      catálogo, 177). LA FRECUENCIA: la pedida o la de la celda de la variante de la titular
//      (`catalogo_cobertura.frecuencia`). Desde ahí, solo las series de esa frecuencia.
//   3. LA COBERTURA de cada edición: los años de sus celdas del catálogo en el nivel (y debajo, con
//      `completar`), con su variante y la frecuencia. Una edición que solo publica en un ALIAS del
//      nivel (el INE de las series nacionales al pedir países) no cubre, salvo que `orden_fuentes` la
//      haga titular (una preferencia con ámbito): así un año que solo tiene el INE no pinta solo
//      España en el mapa del mundo, como hoy.
//   4. «LO ÚLTIMO» (corte o ventana sin `t`): `anioPorDefecto` (el último año de la titular).
//   5. LA EDICIÓN DE CADA AÑO: `elegirFuente`, como hoy (la preferida gana si cubre el año, aunque su
//      licencia no deje servirla: eso es un 451, no un cambio de proveedor a escondidas).
//   6. LOS PERIODOS: los de la edición elegida en ese año, de UNA frecuencia, por `periodosDelEje`.
//
// PERIODOS TIPADOS (D11a, ING-42): el año, el orden y el primer día de cada periodo salen de
// `catalogo_cobertura.fechas` (alineada con `periodos`) y su frecuencia de la de su celda; nada de
// aquí lee una etiqueta para decidir (`periodos.ts`), salvo la herencia `frecuenciaPorUltimoPeriodo`
// con año, que copia un `ORDER BY` de texto de la ruta vieja (está dicho donde se hace).
//
// El catálogo (`catalogo_cobertura` y los grupos de series de `fuente_serie`) se lee una vez por
// indicador y el orden una vez por (indicador, nivel, expresión, camino): `VIGENCIA_DATOS_MS`. Lo
// resuelto entero, por (medida, nivel, `completar`, camino, eje, regla), también. Nada de aquí nombra
// un indicador, un nivel ni una fuente.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { filasEnteras } from "@/lib/errorBd";
import { contiene, separarDimensiones } from "@/lib/core/claveIndicador";
import {
  anioPorDefecto,
  claveDePedida,
  type EjePedido,
  type MedidaEnNivel,
  type MedidaPedida,
  type MotivoSinCompletar,
} from "@/lib/core/datos";
import type { CoberturaFuente } from "@/lib/core/ejeTiempo";
import { combinarFlagsDe, type FlagsLicencia } from "@/lib/core/licencias";
import { expresionDefectoRegistrada } from "@/lib/core/metaDato";
import {
  aRangos,
  elegirFuente,
  ordenEfectivo,
  pideReferenciaEpoca,
  referenciaAServir,
  type FuenteCandidata,
  type ResolucionFuente,
  type SustitucionReferencia,
} from "@/lib/core/resolucionFuente";
import {
  compararFechas,
  esFrecuencia,
  tiempoDeAnio,
  type Frecuencia,
  type ReglaTiempo,
  type Tiempo,
} from "@/lib/core/tiempo";
import { monetiza } from "@/lib/datos/licencia";
import { ordenDeHoy } from "./herencia";
import { bloqueoDe, puedeReconstruir } from "./licencia";
import { memoria } from "./memoria";
import { claveTextos, ordenFuentes } from "./orden";
import type { Disponible } from "./proveedores";
import { celdasSanas, periodoTipado, periodosDelEjeTipado, periodosHastaTipado, type PeriodoTipado } from "./periodos";

type Textos = Record<string, string>;

// ─── El catálogo de un indicador ─────────────────────────────────────────────

/** Una celda de `indicadores.catalogo_cobertura`. */
export interface FilaCatalogo {
  metadata: Textos;
  dimensiones: Textos;
  nivel: string;
  sourceId: string;
  /** Sus periodos, como los ordena la vista (por año y etiqueta). */
  periodos: string[];
  /** Su frecuencia (177: la de sus series; `null` si la BD trae una que el contrato no conoce). */
  frecuencia: Frecuencia | null;
  /** El primer día de cada periodo, alineado con `periodos` (177, `fecha_de_periodo`), tal cual llega. */
  fechas: (string | null)[];
  /** Sus observaciones con valor (177). */
  nObs: number;
  /**
   * El puesto de su `metadata::text` entre las del indicador, en la colación de la BD: el desempate de
   * la variante por defecto de hoy (`ORDER BY count(*) DESC, fs.metadata::text ASC`).
   */
  ordenMetadata: number;
}

/** Las series de un indicador agrupadas por (edición, metadata, expresión, frecuencia). */
export interface GrupoSeries {
  sourceId: string;
  metadata: Textos;
  dimensiones: Textos;
  frecuencia: Frecuencia | null;
  nSeries: number;
  /** Las unidades de sus series (sin vacías). */
  unidades: string[];
  /** Los flags efectivos del grupo (`COALESCE(fs.x, rs.x)`, combinados como `FLAGS_AGREGADOS`). */
  flags: FlagsLicencia;
}

/** Una edición (`indicadores.dataset_version`) con lo que hace falta para nombrarla y elegirla. */
export interface EdicionInfo {
  sourceId: string;
  dataset: string;
  nombre: string | null;
  vintage: string | null;
  estado: FuenteCandidata["estado"];
  /** Solo la de un proveedor de dominio (`EdicionDisponible.atribucion`): el crédito de lo que sirve. */
  atribucion?: string | null;
}

export interface FichaIndicador {
  indicador: string;
  catalogo: FilaCatalogo[];
  grupos: GrupoSeries[];
  ediciones: ReadonlyMap<string, EdicionInfo>;
}

const memoriaFichas = memoria<FichaIndicador>(256);

/** El catálogo de un indicador: sus celdas, sus grupos de series y sus ediciones (con memoria). */
export function fichaIndicador(indicador: string): Promise<FichaIndicador> {
  return memoriaFichas.leer(indicador, async () => {
    const [catalogo, grupos, ediciones] = await Promise.all([
      // Columnas por su nombre, nunca `c.*`: la vista cambió de forma en la 177 y una sentencia
      // preparada con la forma vieja rompe la conexión.
      sql<{
        metadata: Textos; dimensiones: Textos; nivel: string; source_id: string; periodos: string[];
        frecuencia: string | null; fechas: (string | null)[] | null; n_obs: number | null; orden_metadata: number;
      }[]>`
        SELECT c.metadata, c.dimensiones, c.nivel, c.source_id, c.periodos, c.frecuencia,
               c.fechas::text[] AS fechas, c.n_obs::float8 AS n_obs,
               dense_rank() OVER (ORDER BY c.metadata::text)::int AS orden_metadata
          FROM indicadores.catalogo_cobertura c
         WHERE c.indicador = ${indicador}`,
      sql<({ source_id: string; metadata: Textos; dimensiones: Textos; frecuencia: string | null; n: number; unidades: string[] | null }
        & { redistribuible: boolean | null; derivable: boolean | null; comercial: boolean | null; copyleft: boolean | null; clasificacion: string | null })[]>`
        SELECT fs.source_id, fs.metadata, fs.dimensiones, fs.frecuencia, count(*)::int AS n,
               array_agg(DISTINCT btrim(fs.unidad)) FILTER (WHERE NULLIF(btrim(fs.unidad), '') IS NOT NULL) AS unidades,
               CASE WHEN bool_or(COALESCE(fs.redistribuible, rs.redistribuible) IS FALSE) THEN false
                    WHEN bool_or(COALESCE(fs.redistribuible, rs.redistribuible) IS NULL) THEN NULL
                    ELSE true END AS redistribuible,
               CASE WHEN bool_or(COALESCE(fs.derivable, rs.derivable) IS FALSE) THEN false
                    WHEN bool_or(COALESCE(fs.derivable, rs.derivable) IS NULL) THEN NULL
                    ELSE true END AS derivable,
               CASE WHEN bool_or(COALESCE(fs.comercial, rs.comercial) IS FALSE) THEN false
                    WHEN bool_or(COALESCE(fs.comercial, rs.comercial) IS NULL) THEN NULL
                    ELSE true END AS comercial,
               CASE WHEN bool_or(COALESCE(fs.copyleft, rs.copyleft) IS TRUE) THEN true
                    WHEN bool_or(COALESCE(fs.copyleft, rs.copyleft) IS NULL) THEN NULL
                    ELSE false END AS copyleft,
               min(rs.licencia_clasificacion) AS clasificacion
          FROM indicadores.fuente_serie fs
          LEFT JOIN raw.raw_sources rs ON rs.source_id = fs.source_id
         WHERE fs.indicador = ${indicador}
         GROUP BY fs.source_id, fs.metadata, fs.dimensiones, fs.frecuencia`,
      sql<{ source_id: string; dataset: string; nombre: string | null; vintage: string | null; estado: string | null }[]>`
        SELECT dv.source_id, dv.dataset, d.nombre, dv.vintage, dv.estado
          FROM indicadores.dataset_version dv
          JOIN indicadores.dataset d ON d.codigo = dv.dataset
         WHERE dv.source_id IN (SELECT fs.source_id FROM indicadores.fuente_serie fs WHERE fs.indicador = ${indicador})`,
    ]);
    return {
      indicador,
      catalogo: celdasSanas(indicador, filasEnteras(catalogo, "catálogo")).map((c) => ({
        metadata: c.metadata ?? {},
        dimensiones: c.dimensiones ?? {},
        nivel: c.nivel,
        sourceId: c.source_id,
        periodos: c.periodos ?? [],
        frecuencia: esFrecuencia(c.frecuencia) ? c.frecuencia : null,
        fechas: c.fechas ?? [],
        nObs: c.n_obs ?? 0,
        ordenMetadata: c.orden_metadata,
      })),
      grupos: filasEnteras(grupos, "grupos de series").map((g) => ({
        sourceId: g.source_id,
        metadata: g.metadata ?? {},
        dimensiones: g.dimensiones ?? {},
        frecuencia: esFrecuencia(g.frecuencia) ? g.frecuencia : null,
        nSeries: g.n,
        unidades: g.unidades ?? [],
        flags: {
          redistribuible: g.redistribuible,
          derivable: g.derivable,
          comercial: g.comercial,
          copyleft: g.copyleft,
          clasificacion: (g.clasificacion as FlagsLicencia["clasificacion"]) ?? null,
        },
      })),
      ediciones: new Map(filasEnteras(ediciones, "ediciones").map((e) => [e.source_id, {
        sourceId: e.source_id,
        dataset: e.dataset,
        nombre: e.nombre,
        vintage: e.vintage,
        estado: (e.estado as EdicionInfo["estado"]) ?? null,
      }])),
    };
  });
}

// ─── La expresión ────────────────────────────────────────────────────────────

/**
 * ¿Sirve esta expresión de una serie para la pedida? La regla de `condDimensiones` de hoy:
 * contención de lo pedido, los ejes cuya ausencia es un valor, y el defecto del indicador (de los
 * metadatos del dato) en los ejes que no se nombran.
 */
export function casaExpresion(indicador: string, deLaSerie: Textos, pedidas: Textos | undefined): boolean {
  const { contiene: cont, ausentes } = separarDimensiones(pedidas);
  if (!contiene(deLaSerie, cont)) return false;
  if (ausentes.some((eje) => eje in deLaSerie)) return false;
  const nombradas = pedidas ?? {};
  const defecto = expresionDefectoRegistrada(indicador) ?? {};
  return Object.entries(defecto).every(
    ([k, v]) => k in nombradas || (v === null ? !(k in deLaSerie) : deLaSerie[k] === v),
  );
}


// ─── La variante por defecto ─────────────────────────────────────────────────

/** Valores que señalan la variante agregada (copia de `queries.ts`, `DEFECTO_TOKENS`). */
const DEFECTO_TOKENS = ["total", "ambos sexos", "total habitantes", "personas", "dato base", "índice general", "índice"];

/** Cuánto se parece una variante al agregado «total» (`puntuacionTotal` de hoy). */
export function puntuacionTotal(md: Textos): number {
  const vals = Object.values(md);
  if (vals.length === 0) return 1;
  return vals.filter((v) => DEFECTO_TOKENS.includes(v.trim().toLowerCase())).length / vals.length;
}

/** Una metadata de un nivel con sus observaciones (la suma de sus celdas) y su puesto como texto. */
export interface MetadataContada {
  metadata: Textos;
  n: number;
  orden: number;
}

/**
 * Las metadatas de las celdas que pasan `filtro`, cada una con la suma de sus `n_obs` (las de todas sus
 * expresiones): lo que hoy contaba `count(*)` sobre `observacion` agrupando por `fs.metadata`.
 */
export function metadatasContadas(ficha: FichaIndicador, filtro: (c: FilaCatalogo) => boolean): MetadataContada[] {
  const porClave = new Map<string, MetadataContada>();
  for (const c of ficha.catalogo) {
    if (!filtro(c)) continue;
    const k = claveTextos(c.metadata);
    const x = porClave.get(k);
    if (x) x.n += c.nObs;
    else porClave.set(k, { metadata: c.metadata, n: c.nObs, orden: c.ordenMetadata });
  }
  return [...porClave.values()];
}

/** El orden de hoy entre metadatas contadas: más observaciones antes y, a igualdad, menor `metadata::text`. */
export const porObservaciones = (a: MetadataContada, b: MetadataContada) => b.n - a.n || a.orden - b.orden;

/**
 * La variante por defecto de una edición en un nivel: la de `varianteDefecto` de hoy. Entre las
 * metadatas de sus celdas en el nivel (con cualquier expresión), la «más total»; a igualdad, la de
 * más observaciones (`n_obs` del catálogo) y luego la de menor texto (tres celdas del catálogo empatan
 * hoy). Sin consultas: hasta D11a los empates se contaban en `observacion`.
 */
export function varianteDefecto(ficha: FichaIndicador, nivel: string, sourceId: string): Textos | null {
  const todas = metadatasContadas(ficha, (c) => c.nivel === nivel && c.sourceId === sourceId);
  if (todas.length === 0) return null;
  const mejor = Math.max(...todas.map((m) => puntuacionTotal(m.metadata)));
  const empatadas = todas.filter((m) => puntuacionTotal(m.metadata) === mejor);
  return [...empatadas].sort(porObservaciones)[0]!.metadata;
}

// ─── Lo resuelto ─────────────────────────────────────────────────────────────

/** Una lectura de observaciones que hay que hacer: una edición, en un nivel, en unos periodos. */
export interface PlanLectura {
  sourceId: string;
  /** El nivel de las observaciones: el pedido, o el alias en el que publica la edición. */
  nivelObs: string;
  /** Contención sobre `fuente_serie.metadata` (la variante). */
  variante: Textos;
  /** La frecuencia servida: solo se leen series de esta frecuencia (`fuente_serie.frecuencia`, 176). */
  frecuencia: Frecuencia;
  /** Los periodos, en orden cronológico. Con `vigente`, todos los que valen: cada ubicación el suyo. */
  periodos: string[];
  /**
   * Con `vigente` y un `margen` pedido: cuántos de los ÚLTIMOS `periodos` son
   * posteriores al tiempo (dentro del margen). Cada ubicación se queda con su último periodo hasta el
   * tiempo y, solo si no tiene ninguno, con el primero de estos. Ausente o 0: ninguno.
   */
  posteriores?: number;
  /** El primer día de cada periodo, alineado con `periodos` (del catálogo); sin él, se lee la etiqueta. */
  fechas?: string[];
  /** Reconstruir de abajo arriba lo que no tiene dato propio (con la cadena de niveles de debajo). */
  completar: boolean;
  /** Los años de estos periodos (para la licencia por año). */
  anios: number[];
  /** La licencia combinada de las series de la edición que se sirven (la de lo reconstruido). */
  flags: FlagsLicencia | null;
  /** La unidad de esas series si todas coinciden (la de lo reconstruido). */
  unidad: string | null;
  /**
   * Herencia `datasetQueNoAplicaSinFiltro` (D3, solo el adaptador de `/api/indicadores`): sin filtro de
   * edición ni de frecuencia, una fila por código con la serie de menor id de cualquier edición (la
   * lectura de hoy sin fuente). `sourceId` va vacío.
   */
  todas?: true;
}

/** Lo resuelto de una medida en un nivel, antes de leer. */
export interface ResueltoEnNivel {
  nivel: string;
  /** El indicador vivo y la expresión pedida (con la del alias y la referencia ya resuelta): la del SQL. */
  indicador: string;
  dimensiones: Textos;
  /** La expresión COMPLETA servida (la de la celda del catálogo, con el defecto), si es una sola. */
  dimensionesServidas: Textos;
  referencia: SustitucionReferencia | null;
  frecuencia: Frecuencia | null;
  cobertura: CoberturaFuente[];
  resolucion: Record<number, ResolucionFuente>;
  /** Años negados por licencia, con el flag que los niega. */
  bloqueados: Record<number, string>;
  /** Cada año con dato: qué edición lo sirve (`null`: todas, `PlanLectura.todas`), su licencia y si está bloqueado (para el 451). */
  decididos: { anio: number; sourceId: string | null; flags: FlagsLicencia | null; bloqueo: string | null }[];
  /** ¿Hay alguna serie de la medida a este nivel (o debajo, con `completar`)? */
  haySerie: boolean;
  completado?: { hecho: true } | { hecho: false; motivo: MotivoSinCompletar };
  /** Con `regla=vigente`: cada ubicación su último periodo de `periodos`. */
  vigente: boolean;
  planes: PlanLectura[];
  /** El año servido de un corte (o el último servido). */
  anioServido: number | null;
  /** La etiqueta servida en un corte sin `vigente`. */
  periodoServido: string | null;
  /** Su primer día (del catálogo), si se sabe. */
  inicioServido?: string | null;
  /**
   * Solo de una medida desglosada de un proveedor: cuántas filas trae como mucho cada celda (los
   * valores de los ejes abiertos), para el tope. Ausente = una.
   */
  valoresPorCelda?: number;
}

/** Lo que entra a resolver una medida en un nivel. */
export interface EntradaResolver {
  pedida: MedidaPedida;
  /** El indicador vivo (resuelto el alias) y la expresión pedida (con la del alias). */
  indicador: string;
  dimensiones: Textos | undefined;
  nivel: string;
  /** Los niveles con los que se compara la cobertura: los alias del nivel. */
  alias: readonly string[];
  /** `completar` efectivo: los niveles de debajo por los que se reconstruye (vacío = no se completa). */
  debajo: readonly string[];
  /** Por qué no se completa, si se pidió y no se puede (regla o escalera). */
  sinCompletar: MotivoSinCompletar | null;
  /** Se pidió `completar` (aunque no se pueda). */
  pideCompletar: boolean;
  camino: readonly number[];
  eje: EjePedido;
  regla: ReglaTiempo;
  /**
   * Solo estos periodos (por etiqueta), si se dan: los de la ventana del nivel pedido para las
   * ubicaciones de `u=` de otro nivel con la misma frecuencia (el contrato: se sirven en esos mismos
   * periodos). El eje que llega entonces es el rango de sus años.
   */
  soloPeriodos?: { frecuencia: Frecuencia; etiquetas: readonly string[] };
  /** Herencia `completarPorComodin` aplicada a este nivel (`completar` en una escalera de hoy). */
  comodin?: boolean;
  /** Herencia `frecuenciaPorUltimoPeriodo`. */
  frecuenciaUltima?: boolean;
  /** Herencia `resolucionComoHoy`. */
  resolucionHoy?: boolean;
  /**
   * El `margen` de la petición (solo con `regla=vigente`): los años después del tiempo en los
   * que vale el primer periodo de una ubicación sin ninguno hasta el tiempo. Ausente o 0: ninguno.
   */
  margenVigente?: number;
}

const memoriaResuelto = memoria<ResueltoEnNivel>(1024);

/** Lo resuelto de una medida en un nivel (con memoria: la clave es todo lo que lo decide). */
export function resolverEnNivel(e: EntradaResolver): Promise<ResueltoEnNivel> {
  const clave = JSON.stringify([
    claveDePedida(e.pedida), e.indicador, e.dimensiones ?? null, e.nivel, e.debajo, e.sinCompletar,
    e.pideCompletar, e.camino, e.eje, e.regla, e.soloPeriodos ?? null, e.comodin === true, e.frecuenciaUltima === true, e.resolucionHoy === true, monetiza(),
    e.regla === "vigente" ? (e.margenVigente ?? 0) : 0,
  ]);
  return memoriaResuelto.leer(clave, () => resolverSinMemoria(e));
}

/** Un periodo de una candidata: su etiqueta, su frecuencia, su año y su primer día (del catálogo). */
type Periodo = PeriodoTipado;

/** Lo que se sabe de una edición candidata en este nivel. */
interface Candidata {
  info: EdicionInfo;
  orden: number;
  /** El nivel de sus observaciones (el pedido, un alias o, con `completar`, uno de debajo). */
  niveles: string[];
  variante: Textos | null;
  /** Sus periodos por año y nivel, en la frecuencia servida. */
  porAnio: Map<number, Map<string, Periodo[]>>;
  flags: FlagsLicencia | null;
  unidades: Set<string>;
}

/** Los periodos de una celda con su primer día (`fechas`) y su frecuencia; fuera los que no tienen día. */
function periodosDeCelda(c: FilaCatalogo, frecuencia: Frecuencia): Periodo[] {
  const out: Periodo[] = [];
  c.periodos.forEach((p, i) => {
    const t = periodoTipado(p, frecuencia, c.fechas[i]);
    if (t) out.push(t);
  });
  return out;
}

async function resolverSinMemoria(e: EntradaResolver): Promise<ResueltoEnNivel> {
  const ficha = await fichaIndicador(e.indicador);
  const completar = e.debajo.length > 0;
  const nivelesCob = [e.nivel, ...e.debajo];
  const pedidaVar = e.pedida.variante;

  // La referencia de la época es una preferencia: sin ninguna serie así, las fronteras actuales.
  let dims = e.dimensiones;
  let referencia: SustitucionReferencia | null = null;
  if (pideReferenciaEpoca(dims)) {
    const hay = ficha.catalogo.some((c) =>
      nivelesCob.includes(c.nivel) && casaExpresion(e.indicador, c.dimensiones, dims)
      && (!pedidaVar || contiene(c.metadata, pedidaVar)));
    const r = referenciaAServir(dims, hay);
    dims = r.dimensiones;
    referencia = r.referencia;
  }

  // Las celdas de la expresión (el orden no mira la variante) y, de ellas, las de la variante pedida.
  const celdasExpresion = ficha.catalogo.filter((c) => casaExpresion(e.indicador, c.dimensiones, dims));
  const celdas = pedidaVar ? celdasExpresion.filter((c) => contiene(c.metadata, pedidaVar)) : celdasExpresion;
  const enNivel = (c: FilaCatalogo, niveles: readonly string[]) => niveles.includes(c.nivel);

  // 1. El orden: el de la BD en el nivel (con sus alias) y, con `completar`, en los de debajo.
  //    `titular`: la que la BD pone la primera en el nivel pedido.
  const orden: { sourceId: string; titular: boolean }[] = [];
  const vistos = new Set<string>();
  const pasos: { nivel: string; niveles: string[] }[] = e.comodin ? [] : [
    { nivel: e.nivel, niveles: [e.nivel, ...e.alias] },
    ...e.debajo.map((n) => ({ nivel: n, niveles: [n] })),
  ];
  // Herencia `completarPorComodin`: el orden de hoy con `completar` (solo la preferencia comodín).
  if (e.comodin) {
    for (const sourceId of await ordenDeHoy(e.indicador, dims, e.pedida.fuente ?? null, null)) {
      vistos.add(sourceId);
      orden.push({ sourceId, titular: false });
    }
  }
  for (const paso of pasos) {
    const expresiones = new Map<string, Textos>();
    for (const c of celdasExpresion) if (enNivel(c, paso.niveles)) expresiones.set(claveTextos(c.dimensiones), c.dimensiones);
    for (const k of [...expresiones.keys()].sort()) {
      for (const f of await ordenFuentes(e.indicador, paso.nivel, expresiones.get(k)!, e.camino)) {
        if (vistos.has(f.sourceId)) continue;
        vistos.add(f.sourceId);
        orden.push({ sourceId: f.sourceId, titular: paso.nivel === e.nivel && f.orden === 0 });
      }
    }
  }
  // La edición fijada por quien pide va delante aunque la BD no la ordene (retirada): la pidieron.
  const fijada = e.pedida.fuente;
  if (fijada && !vistos.has(fijada) && ficha.ediciones.has(fijada) && celdasExpresion.some((c) => c.sourceId === fijada)) {
    orden.unshift({ sourceId: fijada, titular: false });
    vistos.add(fijada);
  }

  // 2. Cada candidata: sus niveles, su variante y (más abajo) sus periodos.
  const candidatas: Candidata[] = [];
  for (const o of orden) {
    const info = ficha.ediciones.get(o.sourceId);
    if (!info) continue;
    const propios = nivelesCob.filter((n) => celdas.some((c) => c.sourceId === o.sourceId && c.nivel === n));
    // Una edición que solo publica en un alias cubre solo si la BD la hace titular (preferencia con ámbito).
    const enAlias = e.alias.filter((n) => celdas.some((c) => c.sourceId === o.sourceId && c.nivel === n));
    const niveles = propios.length > 0 ? propios : o.titular ? enAlias : [];
    const nivelVariante = niveles[0] ?? null;
    const variante = pedidaVar ?? (nivelVariante ? varianteDefecto(ficha, nivelVariante, o.sourceId) : null);
    candidatas.push({ info, orden: candidatas.length, niveles, variante, porAnio: new Map(), flags: null, unidades: new Set() });
  }

  // La frecuencia: la pedida o la de la celda de la variante de la titular (la primera con dato).
  let frecuencia: Frecuencia | null = e.pedida.frecuencia ?? null;
  if (!frecuencia) {
    const titular = candidatas.find((c) => c.niveles.length > 0 && c.variante !== null);
    if (titular) {
      const suyas = celdas.filter((c) => c.sourceId === titular.info.sourceId && c.nivel === titular.niveles[0]
        && contiene(c.metadata, titular.variante!));
      const exacta = suyas.find((c) => claveTextos(c.metadata) === claveTextos(titular.variante!)) ?? suyas[0];
      frecuencia = exacta ? exacta.frecuencia : null;
      // Herencia `frecuenciaPorUltimoPeriodo`: sin año, la de la celda con el periodo más reciente.
      const sinAnio = (e.eje.tipo === "corte" && e.eje.tiempo.anio === null) || (e.eje.tipo === "ventana" && e.eje.hasta.anio === null);
      if (e.frecuenciaUltima && sinAnio) {
        let mejor: { inicio: string; f: Frecuencia } | null = null;
        for (const c of suyas) {
          const f = c.frecuencia;
          if (!f) continue;
          for (const { inicio } of periodosDeCelda(c, f)) {
            if (!mejor || compararFechas(inicio, mejor.inicio) > 0) mejor = { inicio, f };
          }
        }
        if (mejor) frecuencia = mejor.f;
      }
    }
    // Herencia `frecuenciaPorUltimoPeriodo`, con año (un corte con `t=AAAA`): la de la etiqueta de ese
    // año que elige hoy `etiquetaDeAnio` (`ORDER BY (p = pedida) DESC, p DESC`: la del año tal cual si
    // la hay, y si no la MAYOR como texto) en la primera edición (con la preferencia de quien pide)
    // que tiene algún periodo ese año, en su primer nivel con dato. Una ventana o un rango siguen con
    // la de la variante titular: hoy cada año es una petición y no cabe más de una frecuencia. El año de
    // cada periodo sale de su primer día; la comparación de etiquetas como TEXTO es la de la ruta vieja
    // y se queda con la herencia (por fecha, la diaria `1985-12-31` ganaría a la mensual `1985-M12`).
    const anioCorte = e.eje.tipo === "corte" && e.eje.tiempo.instante === null ? e.eje.tiempo.anio : null;
    if (e.frecuenciaUltima && anioCorte !== null) {
      const tal = String(anioCorte);
      const pref = { sourceId: e.pedida.fuente ?? null, dataset: e.pedida.dataset ?? null };
      const enOrden = ordenEfectivo(candidatas.map((c) => ({ sourceId: c.info.sourceId, dataset: c.info.dataset, c })), pref).orden;
      buscar: for (const { c: cand } of enOrden) {
        if (cand.variante === null) continue;
        for (const n of cand.niveles) {
          let mayor: { periodo: string; f: Frecuencia } | null = null;
          let exacta = false;
          for (const c of celdas) {
            if (c.sourceId !== cand.info.sourceId || c.nivel !== n || !contiene(c.metadata, cand.variante)) continue;
            const f = c.frecuencia;
            if (!f) continue;
            for (const { periodo: per, anio } of periodosDeCelda(c, f)) {
              if (exacta || anio !== anioCorte) continue;
              if (per === tal) {
                mayor = { periodo: per, f };
                exacta = true;
              } else if (!mayor || per > mayor.periodo) {
                mayor = { periodo: per, f };
              }
            }
          }
          if (mayor) {
            frecuencia = mayor.f;
            break buscar;
          }
        }
      }
    }
  }

  // 3. La cobertura de cada candidata en esa frecuencia, por año y nivel.
  for (const cand of candidatas) {
    if (!frecuencia || cand.variante === null) continue;
    const grupos: FlagsLicencia[] = [];
    for (const c of celdas) {
      if (c.sourceId !== cand.info.sourceId || !cand.niveles.includes(c.nivel) || !contiene(c.metadata, cand.variante)) continue;
      if (c.frecuencia !== frecuencia) continue;
      for (const per of periodosDeCelda(c, frecuencia)) {
        let porNivel = cand.porAnio.get(per.anio);
        if (!porNivel) cand.porAnio.set(per.anio, (porNivel = new Map()));
        let lista = porNivel.get(c.nivel);
        if (!lista) porNivel.set(c.nivel, (lista = []));
        if (!lista.some((x) => x.periodo === per.periodo)) lista.push(per);
      }
    }
    // Su licencia: la de sus series de esa variante, expresión y frecuencia.
    for (const g of ficha.grupos) {
      if (g.sourceId !== cand.info.sourceId || g.frecuencia !== frecuencia || !contiene(g.metadata, cand.variante)) continue;
      if (!casaExpresion(e.indicador, g.dimensiones, dims)) continue;
      grupos.push(g.flags);
      for (const u of g.unidades) cand.unidades.add(u);
    }
    cand.flags = combinarFlagsDe(grupos);
  }

  const preferencia = { sourceId: e.pedida.fuente ?? null, dataset: e.pedida.dataset ?? null };
  // Herencia `resolucionComoHoy`: la resolución entre TODAS las ediciones con esa expresión, en el
  // orden de hoy; las que no publican en el nivel no cubren nada. (Con el comodín ya lo es.)
  const listaHoy = e.resolucionHoy && !e.comodin
    ? await ordenDeHoy(e.indicador, dims, e.pedida.fuente ?? null, e.nivel)
    : [];
  const flagsDeEdicion = (sourceId: string) => combinarFlagsDe(ficha.grupos
    .filter((g) => g.sourceId === sourceId && casaExpresion(e.indicador, g.dimensiones, dims))
    .map((g) => g.flags));
  const candidataDe = (sourceId: string | undefined) => candidatas.find((c) => c.info.sourceId === sourceId);
  const fuentesDelAnio = listaHoy.length === 0 ? undefined : (deCandidata: (c: Candidata) => FuenteCandidata) =>
    listaHoy.flatMap((sourceId): FuenteCandidata[] => {
      const c = candidataDe(sourceId);
      if (c) return [deCandidata(c)];
      const info = ficha.ediciones.get(sourceId);
      if (!info) return [];
      return [{
        sourceId, dataset: info.dataset, nombre: info.nombre, vintage: info.vintage, estado: info.estado,
        servible: bloqueoDe(flagsDeEdicion(sourceId)) === null, cubreNivel: false, cubreAnio: false,
      }];
    });
  // Herencia `completarPorComodin`: la fuente de hoy es la primera del orden (con la preferencia de
  // quien pide) que tiene ALGÚN dato con esa expresión, en cualquier nivel; si no publica en la
  // escalera, nada.
  const ultimoHoy = !e.comodin ? undefined : (): number | null => {
    const conDato = new Set(celdasExpresion.map((c) => c.sourceId));
    const fuente = ordenEfectivo(candidatas.map((c) => ({ sourceId: c.info.sourceId, dataset: c.info.dataset, c })), preferencia)
      .orden.find((x) => conDato.has(x.sourceId));
    if (!fuente) return null;
    const rangos = rangosPrimerNivel(fuente.c);
    return rangos.length > 0 ? Math.max(...rangos.map(([, h]) => h)) : null;
  };

  const decidido = decidirEje({
    candidatas,
    frecuencia,
    eje: e.eje,
    regla: e.regla,
    ...(e.margenVigente !== undefined ? { margenVigente: e.margenVigente } : {}),
    ...(e.soloPeriodos ? { soloPeriodos: e.soloPeriodos } : {}),
    preferencia,
    nivel: e.nivel,
    alias: e.alias,
    completar,
    pideCompletar: e.pideCompletar,
    sinCompletar: e.sinCompletar,
    referencia,
    hayCandidatas: candidatas.length > 0 || listaHoy.length > 0,
    ...(fuentesDelAnio ? { fuentesDelAnio } : {}),
    ...(ultimoHoy ? { ultimoHoy } : {}),
  });

  const completas = new Map<string, Textos>();
  for (const c of celdasExpresion) {
    if (c.nivel === e.nivel || e.alias.includes(c.nivel)) completas.set(claveTextos(c.dimensiones), c.dimensiones);
  }
  return {
    nivel: e.nivel,
    indicador: e.indicador,
    dimensiones: dims ?? {},
    dimensionesServidas: completas.size === 1 ? [...completas.values()][0]! : (dims ?? {}),
    referencia,
    ...decidido,
  };
}

/** Los años de una candidata en su PRIMER nivel con dato (el pedido si publica ahí), en rangos. */
function rangosPrimerNivel(c: Candidata): [number, number][] {
  return aRangos([...c.porAnio.entries()].filter(([, porNivel]) => porNivel.has(c.niveles[0] ?? "")).map(([a]) => a).sort((a, b) => a - b));
}

/** Lo que decide `decidirEje`: las candidatas ya con su cobertura, y el eje, la regla y la preferencia. */
interface EntradaEje {
  candidatas: Candidata[];
  frecuencia: Frecuencia | null;
  eje: EjePedido;
  regla: ReglaTiempo;
  margenVigente?: number;
  soloPeriodos?: { frecuencia: Frecuencia; etiquetas: readonly string[] };
  preferencia: { sourceId: string | null; dataset: string | null };
  nivel: string;
  alias: readonly string[];
  /** `completar` efectivo (hay niveles de debajo por los que reconstruir). */
  completar: boolean;
  pideCompletar: boolean;
  sinCompletar: MotivoSinCompletar | null;
  referencia: SustitucionReferencia | null;
  /** Hay ediciones a las que preguntar por un año pedido aunque ninguna lo cubra. */
  hayCandidatas: boolean;
  /** Herencia `resolucionComoHoy`: las fuentes entre las que elige cada año; sin ella, las candidatas. */
  fuentesDelAnio?: (deCandidata: (c: Candidata) => FuenteCandidata) => FuenteCandidata[];
  /** Herencia `completarPorComodin`: «lo último»; sin ella, `anioPorDefecto`. */
  ultimoHoy?: () => number | null;
}

/** Lo que sale de `decidirEje`: todo lo resuelto salvo la expresión. */
type Decidido = Omit<ResueltoEnNivel, "nivel" | "indicador" | "dimensiones" | "dimensionesServidas" | "referencia">;

/**
 * Pasos 4–6 de la receta, para cualquier catálogo (el de `catalogo_cobertura` o el que da un
 * proveedor de dominio, `resolverDisponible`): «lo último», la edición de cada año (`elegirFuente`),
 * los periodos del eje (`periodosDelEje`), la licencia de cada año y los planes de lectura.
 */
function decidirEje(x: EntradaEje): Decidido {
  const { candidatas, frecuencia, preferencia, referencia } = x;
  const cobertura: CoberturaFuente[] = candidatas.map((c, i) => ({
    sourceId: c.info.sourceId,
    dataset: c.info.dataset,
    estado: c.info.estado,
    rangos: aRangos([...c.porAnio.keys()].sort((a, b) => a - b)),
    orden: i,
  }));
  const hayCobertura = candidatas.some((c) => c.porAnio.size > 0);
  const servible = (c: Candidata) => bloqueoDe(c.flags) === null;

  const candidataDe = (sourceId: string | undefined) => candidatas.find((c) => c.info.sourceId === sourceId);
  const resolverAnio = (anio: number): ResolucionFuente => {
    const deCandidata = (c: Candidata): FuenteCandidata => ({
      sourceId: c.info.sourceId,
      dataset: c.info.dataset,
      nombre: c.info.nombre,
      vintage: c.info.vintage,
      estado: c.info.estado,
      servible: servible(c),
      cubreNivel: c.porAnio.size > 0,
      cubreAnio: c.porAnio.has(anio),
    });
    const fuentes: FuenteCandidata[] = x.fuentesDelAnio ? x.fuentesDelAnio(deCandidata) : candidatas.map(deCandidata);
    const r = elegirFuente(fuentes, { ...preferencia, anio });
    return referencia ? { ...r, referencia } : r;
  };
  /** Los periodos de una edición en un año: los del primer nivel suyo que los tiene (el pedido antes). */
  const periodosEn = (c: Candidata, anio: number): { nivel: string; periodos: Periodo[] } | null => {
    const porNivel = c.porAnio.get(anio);
    if (!porNivel) return null;
    for (const n of c.niveles) {
      const ps = porNivel.get(n);
      if (ps && ps.length > 0) return { nivel: n, periodos: ps };
    }
    return null;
  };

  const resolucion: Record<number, ResolucionFuente> = {};
  const bloqueados: Record<number, string> = {};
  const decididos: ResueltoEnNivel["decididos"] = [];
  /** Los periodos servidos, por (edición, nivel de las observaciones). */
  const servidos = new Map<string, { cand: Candidata; nivel: string; periodos: Periodo[] }>();
  const servir = (anio: number, elegir: (ps: Periodo[]) => Periodo[]) => {
    const r = resolucion[anio] ?? (resolucion[anio] = resolverAnio(anio));
    const cand = candidataDe(r.usada?.sourceId);
    if (!cand) return [];
    const ps = periodosEn(cand, anio);
    if (!ps) return [];
    const elegidos = elegir(ps.periodos);
    if (elegidos.length === 0) return [];
    const bloqueo = bloqueoDe(cand.flags);
    decididos.push({ anio, sourceId: cand.info.sourceId, flags: cand.flags, bloqueo });
    if (bloqueo !== null) {
      bloqueados[anio] = bloqueo;
      return elegidos;
    }
    const k = `${cand.info.sourceId} ${ps.nivel}`;
    const s = servidos.get(k) ?? { cand, nivel: ps.nivel, periodos: [] };
    s.periodos.push(...elegidos);
    servidos.set(k, s);
    return elegidos;
  };

  // 4–6. Los años del eje, su edición y sus periodos.
  const eje = x.eje;
  let periodoServido: string | null = null;
  let inicioServido: string | null = null;
  let anioServido: number | null = null;
  const vigente = eje.tipo === "corte" && x.regla === "vigente";
  const margen = vigente ? Math.max(0, x.margenVigente ?? 0) : 0;
  /** El tiempo de un corte con `vigente` (para saber qué periodos del plan son posteriores). */
  let tiempoVigente: Tiempo | null = null;
  // Un año pedido se resuelve aunque nadie lo cubra: la respuesta dice que no hay dato y quién falta.
  if (eje.tipo === "corte" && eje.tiempo.anio !== null && x.hayCandidatas) {
    resolucion[eje.tiempo.anio] = resolverAnio(eje.tiempo.anio);
  }
  if (hayCobertura && frecuencia) {
    // «Lo último» con `completar` es el de la edición en el PRIMER nivel suyo con dato, de arriba
    // abajo (como `varianteYPeriodo` de hoy): el nivel pedido si publica ahí, y si no el más cercano
    // por debajo. Sin `completar` es el mismo nivel. La cobertura que se sirve sigue siendo la de todos.
    const ultimo = (): number | null => x.ultimoHoy
      ? x.ultimoHoy()
      : anioPorDefecto(candidatas.map((c) => ({ sourceId: c.info.sourceId, dataset: c.info.dataset, rangos: rangosPrimerNivel(c) })), preferencia);
    if (eje.tipo === "corte") {
      const tiempo: Tiempo | null = eje.tiempo.anio !== null ? eje.tiempo : (() => {
        const a = ultimo();
        return a === null ? null : tiempoDeAnio(a);
      })();
      if (tiempo && tiempo.anio !== null) {
        if (vigente) {
          // Cada ubicación su último periodo hasta el tiempo, de la edición del año más reciente con dato
          // que no pase del tiempo (el contrato: «aunque sea de antes»; un año sin ninguna edición no deja
          // sin nada a quien tiene una cifra anterior). Con el margen (herencia), si nadie tiene nada hasta
          // el tiempo, la del primer año con dato dentro del margen; y en los dos casos, también los
          // periodos de esa edición dentro del margen, para quien no tenga ninguno hasta el tiempo.
          const anios = new Set(candidatas.flatMap((c) => [...c.porAnio.keys()]));
          const anioEdicion = anioDeLaEdicionVigente(anios, tiempo.anio, margen);
          tiempoVigente = tiempo;
          const elegidos = anioEdicion === null ? [] : servir(anioEdicion, () => {
            const cand = candidataDe(resolucion[anioEdicion]?.usada?.sourceId)!;
            const todos: Periodo[] = [];
            for (const [anio, porNivel] of cand.porAnio) {
              if (anio > tiempo.anio! + margen) continue;
              const ps = porNivel.get(cand.niveles.find((n) => porNivel.has(n)) ?? "");
              if (ps) todos.push(...ps);
            }
            const hasta = periodosHastaTipado(todos, tiempo);
            if (margen === 0) return hasta;
            const dentro = new Set(hasta.map((p) => p.periodo));
            const despues = todos.filter((p) => !dentro.has(p.periodo)).sort((a, b) => compararFechas(a.inicio, b.inicio));
            return [...hasta, ...despues];
          });
          anioServido = elegidos.length > 0 ? tiempo.anio : null;
        } else {
          const elegidos = servir(tiempo.anio, (ps) => periodosDelEjeTipado(ps, { tipo: "corte", tiempo }, "exacto"));
          if (elegidos.length > 0) {
            anioServido = tiempo.anio;
            periodoServido = elegidos[0]!.periodo;
            inicioServido = elegidos[0]!.inicio;
          }
        }
      }
    } else if (eje.tipo === "ventana") {
      const hasta: Tiempo | null = eje.hasta.anio !== null ? eje.hasta : (() => {
        const a = ultimo();
        return a === null ? null : tiempoDeAnio(a);
      })();
      if (hasta && hasta.anio !== null) {
        const minimo = Math.min(...candidatas.flatMap((c) => [...c.porAnio.keys()]));
        let faltan = eje.n;
        for (let anio = hasta.anio; anio >= minimo && faltan > 0; anio--) {
          if (anio === 0) continue;
          const elegidos = servir(anio, (ps) => periodosHastaTipado(ps, hasta).slice(-faltan));
          if (elegidos.length > 0 && anioServido === null) anioServido = anio;
          faltan -= elegidos.length;
        }
      }
    } else {
      const anios = new Set<number>();
      for (const c of candidatas) for (const a of c.porAnio.keys()) if (a >= eje.desde && a <= eje.hasta) anios.add(a);
      for (const anio of [...anios].sort((a, b) => b - a)) {
        // Sin periodos en el nivel pedido no hay eje que compartir: nada.
        const solo = x.soloPeriodos && (x.soloPeriodos.etiquetas.length === 0 || frecuencia === x.soloPeriodos.frecuencia)
          ? new Set(x.soloPeriodos.etiquetas)
          : null;
        const elegidos = servir(anio, (ps) => periodosDelEjeTipado(ps, eje, "exacto").filter((x) => !solo || solo.has(x.periodo)));
        if (elegidos.length > 0 && anioServido === null) anioServido = anio;
      }
    }
  }

  // Con `completar`, se reconstruye si la licencia de la edición deja hacer obras derivadas.
  const planes: PlanLectura[] = [];
  for (const s of servidos.values()) {
    const reconstruir = x.completar && puedeReconstruir(s.cand.flags);
    const orden = [...new Map(s.periodos.map((p) => [p.periodo, p])).values()];
    // En orden cronológico (por su primer día), como los da `periodosDelEje`.
    orden.sort((a, b) => compararFechas(a.inicio, b.inicio));
    // Con el margen, los posteriores al tiempo son los últimos (el orden es cronológico).
    const posteriores = tiempoVigente && margen > 0 ? orden.length - periodosHastaTipado(orden, tiempoVigente).length : 0;
    planes.push({
      sourceId: s.cand.info.sourceId,
      // Lo que no se reconstruye se lee en el nivel pedido (o en el alias en el que publica la
      // edición), nunca en uno de debajo: sin reconstrucción, una provincia no es una comunidad.
      nivelObs: reconstruir || !(s.nivel === x.nivel || x.alias.includes(s.nivel)) ? x.nivel : s.nivel,
      variante: s.cand.variante!,
      frecuencia: frecuencia!,
      periodos: orden.map((p) => p.periodo),
      fechas: orden.map((p) => p.inicio),
      completar: reconstruir,
      ...(posteriores > 0 ? { posteriores } : {}),
      anios: [...new Set(orden.map((p) => p.anio))],
      flags: s.cand.flags,
      unidad: s.cand.unidades.size === 1 ? [...s.cand.unidades][0]! : null,
    });
  }
  let completado: ResueltoEnNivel["completado"];
  if (x.pideCompletar) {
    completado = x.sinCompletar
      ? { hecho: false, motivo: x.sinCompletar }
      : x.completar && planes.some((p) => !p.completar) ? { hecho: false, motivo: "licencia" } : { hecho: true };
  }

  return {
    frecuencia: hayCobertura ? frecuencia : null,
    cobertura,
    resolucion,
    bloqueados,
    decididos,
    haySerie: hayCobertura,
    ...(completado ? { completado } : {}),
    vigente,
    planes,
    anioServido,
    periodoServido,
    inicioServido,
  };
}

/** Lo que entra a resolver una medida de un proveedor de dominio en un nivel (sin herencia: no hay un «hoy»). */
export interface EntradaDisponible {
  pedida: MedidaPedida;
  indicador: string;
  dimensiones: Textos | undefined;
  nivel: string;
  debajo: readonly string[];
  sinCompletar: MotivoSinCompletar | null;
  pideCompletar: boolean;
  eje: EjePedido;
  regla: ReglaTiempo;
  margenVigente?: number;
  soloPeriodos?: { frecuencia: Frecuencia; etiquetas: readonly string[] };
}

/**
 * Lo resuelto de una medida de un proveedor de dominio (`lib/datos/proveedores.ts`) desde lo que dice
 * que tiene (`Disponible`): las mismas reglas que la de `indicadores.observacion` (pasos 4–6,
 * `decidirEje`), con sus ediciones en el orden que da el proveedor, sin variantes (una edición es
 * una serie) y sin la herencia, que es de lo que se servía hoy. Pura.
 */
export function resolverDisponible(e: EntradaDisponible, d: Disponible): ResueltoEnNivel {
  const niveles = [e.nivel, ...e.debajo];
  // La frecuencia es la del proveedor; pedir otra es no tener serie.
  const frecuencia = !e.pedida.frecuencia || e.pedida.frecuencia === d.frecuencia ? d.frecuencia : null;
  const vistas = new Set<string>();
  const candidatas: Candidata[] = [];
  for (const ed of d.ediciones) {
    if (vistas.has(ed.sourceId)) continue;
    vistas.add(ed.sourceId);
    const porAnio = new Map<number, Map<string, Periodo[]>>();
    if (frecuencia) {
      for (const p of ed.periodos) {
        if (!niveles.includes(p.nivel)) continue;
        const t = periodoTipado(p.periodo, frecuencia, p.fecha);
        if (!t) continue;
        let porNivel = porAnio.get(t.anio);
        if (!porNivel) porAnio.set(t.anio, (porNivel = new Map()));
        let lista = porNivel.get(p.nivel);
        if (!lista) porNivel.set(p.nivel, (lista = []));
        if (!lista.some((x) => x.periodo === t.periodo)) lista.push(t);
      }
    }
    candidatas.push({
      info: { sourceId: ed.sourceId, dataset: ed.dataset, nombre: ed.nombre ?? null, vintage: ed.vintage ?? null, estado: ed.estado ?? null },
      orden: candidatas.length,
      niveles: niveles.filter((n) => ed.periodos.some((p) => p.nivel === n)),
      // Una edición de un proveedor no tiene variantes: `{}` es «la suya».
      variante: {},
      porAnio,
      flags: ed.flags,
      unidades: new Set(ed.unidad ? [ed.unidad] : []),
    });
  }
  const decidido = decidirEje({
    candidatas,
    frecuencia,
    eje: e.eje,
    regla: e.regla,
    ...(e.margenVigente !== undefined ? { margenVigente: e.margenVigente } : {}),
    ...(e.soloPeriodos ? { soloPeriodos: e.soloPeriodos } : {}),
    preferencia: { sourceId: e.pedida.fuente ?? null, dataset: e.pedida.dataset ?? null },
    nivel: e.nivel,
    alias: [],
    completar: e.debajo.length > 0,
    pideCompletar: e.pideCompletar,
    sinCompletar: e.sinCompletar,
    referencia: null,
    hayCandidatas: candidatas.length > 0,
  });
  const dims = e.dimensiones ?? {};
  return {
    nivel: e.nivel,
    indicador: e.indicador,
    dimensiones: dims,
    dimensionesServidas: dims,
    referencia: null,
    ...decidido,
    ...(d.valoresPorCelda !== undefined && d.valoresPorCelda > 1 ? { valoresPorCelda: d.valoresPorCelda } : {}),
  };
}

/**
 * El año cuya edición sirve un corte con `regla=vigente` en `t`, entre los años con dato de alguna
 * edición: el más reciente que no pase de `t`; si no hay ninguno, el primero dentro de los `margen` años
 * siguientes (el `margen` de la petición); si tampoco, ninguno. Pura.
 */
export function anioDeLaEdicionVigente(anios: Iterable<number>, t: number, margen = 0): number | null {
  let antes: number | null = null;
  let despues: number | null = null;
  for (const a of anios) {
    if (a <= t) {
      if (antes === null || a > antes) antes = a;
    } else if (a <= t + margen && (despues === null || a < despues)) {
      despues = a;
    }
  }
  return antes ?? despues;
}

/** La parte de `MedidaEnNivel` que sale de lo resuelto (el estado lo pone quien lee). */
export function medidaEnNivelDe(r: ResueltoEnNivel, conFilas: boolean): MedidaEnNivel {
  const algunoBloqueado = Object.keys(r.bloqueados).length > 0;
  const estado: MedidaEnNivel["estado"] = conFilas
    ? "ok"
    : algunoBloqueado ? "bloqueada" : r.haySerie ? "sin_dato" : "sin_serie_en_nivel";
  return {
    estado,
    frecuencia: r.frecuencia,
    anioServido: conFilas || algunoBloqueado ? r.anioServido : null,
    periodoServido: conFilas ? r.periodoServido : null,
    resolucion: r.resolucion,
    cobertura: r.cobertura,
    ...(r.referencia ? { referencia: r.referencia } : {}),
    ...(algunoBloqueado ? { bloqueados: r.bloqueados } : {}),
    ...(r.completado ? { completado: r.completado } : {}),
  };
}
