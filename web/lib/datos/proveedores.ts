// ─────────────────────────────────────────────────────────────────────────────
// LOS PROVEEDORES de `/api/datos` (generalización, fase 5, P1): de dónde sale el dato de una medida.
//
// `servirDatos` elige un proveedor POR MEDIDA. El de siempre es `PROVEEDOR_OBSERVACION`: las series de
// `indicadores.observacion`, con el código de la fase 4 tal cual (`resolver.ts`, `leer.ts` y la
// reconstrucción en SQL de `rollup.ts`). Un dominio aporta los suyos (`ProveedorDatos`) desde
// `lib/dominios/servidor.ts` (`proveedoresDeDatos`, junto a `LECTORES_CARTOGRAFIA`), y la ruta se los
// pasa a `servirDatos` (`OpcionesServir.proveedores`): el núcleo no importa dominios.
//
// Un proveedor de dominio dice qué sirve, qué tiene (sus ediciones y sus periodos con dato) y lee en
// lote. TODO LO DEMÁS ES DEL NÚCLEO Y ÚNICO, igual que para `observacion`: qué edición y qué periodos
// sirve cada eje (`resolverDisponible`, con `elegirFuente` y `periodosDelEje`), `regla=vigente`, la
// agregación hacia arriba (`reconstruirConProveedor`, `rollup.ts`, con la regla y el peso que da el
// proveedor y `cerrar`), `completar`, la licencia (el 451 de `licencia.ts`), el tope de celdas, la
// caché y la forma de la respuesta.
//
// Con su dominio apagado (`dominiosApagados()`), las medidas de un proveedor contestan como un
// indicador que no existe (404), sin llegar a su código.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { filasEnteras } from "@/lib/errorBd";
import type { Categoria } from "@/lib/core/categoria";
import type { ErrorPeticion, MedidaPedida, ValorDeEje } from "@/lib/core/datos";
import { esAutocompletable, indicadorAgg } from "@/lib/core/indicadores";
import type { FlagsLicencia } from "@/lib/core/licencias";
import type { IdDominio } from "@/lib/core/medida";
import { metaIndicador, type IndicadorAgg } from "@/lib/core/metaDato";
import type { Procedencia } from "@/lib/core/procedencia";
import { pesoDe } from "@/lib/core/rollup";
import type { FuenteCandidata } from "@/lib/core/resolucionFuente";
import type { Frecuencia } from "@/lib/core/tiempo";
import type { FiltroUbicaciones } from "./leer";
import { claveTextos } from "./orden";
import type { PlanLectura } from "./resolver";
import { cerrarFila, codigosDe, reconstruirConProveedor, type Peldano } from "./rollup";

type Textos = Record<string, string>;

// ─── La interfaz de un proveedor ─────────────────────────────────────────────

/** Una medida pedida a un proveedor: la pedida (con su desglose), su indicador y su expresión. */
export interface MedidaDeProveedor {
  pedida: MedidaPedida;
  indicador: string;
  dimensiones: Textos | undefined;
}

/** Lo que pregunta el núcleo para resolver una medida en un nivel (`ProveedorDatos.periodos`). */
export interface PreguntaPeriodos {
  medida: MedidaDeProveedor;
  /** El nivel del dato pedido y, con `completar`, los de debajo por los que se reconstruye, en orden. */
  niveles: readonly string[];
  /** De la raíz al ámbito: un proveedor puede ordenar sus ediciones por dónde se mira. */
  camino: readonly number[];
}

/** Un periodo con dato de una edición en un nivel: su etiqueta y su primer día (`AAAA-MM-DD`). */
export interface PeriodoDisponible {
  nivel: string;
  periodo: string;
  fecha: string;
}

/** Una edición de un proveedor para una medida: lo que la nombra, su licencia y sus periodos. */
export interface EdicionDisponible {
  /** La edición (`raw.raw_sources.source_id`): de ella salen la licencia, la atribución y la ficha. */
  sourceId: string;
  dataset: string;
  nombre?: string | null;
  vintage?: string | null;
  estado?: FuenteCandidata["estado"];
  /** La licencia efectiva de lo que sirve (la decide `licencia.ts`, como la de cualquier serie). */
  flags: FlagsLicencia;
  /**
   * El crédito que exige lo que sirve (`SerieServida.atribucion`), como el `fuente_serie.atribucion` de una
   * serie de indicador; sin él, `null`.
   */
  atribucion?: string | null;
  unidad?: string | null;
  /** Sus periodos con dato en los niveles preguntados (de UNA frecuencia, la de `Disponible`). */
  periodos: readonly PeriodoDisponible[];
}

/** Lo que tiene un proveedor de una medida en unos niveles. */
export interface Disponible {
  frecuencia: Frecuencia;
  /** En su orden de preferencia: la primera con dato es la titular («lo último» es su último año). */
  ediciones: readonly EdicionDisponible[];
  /**
   * Con desglose: cuántas filas trae como mucho cada celda (los valores de los ejes abiertos), para
   * el tope de celdas. Sin él, una.
   */
  valoresPorCelda?: number;
}

/** Lo que se pide de un nivel fuera de la cartografía (`entidadesFueraDeCartografia`, P9). */
export interface PreguntaFueraDeCartografia {
  medida: MedidaDeProveedor;
  /** Los periodos de la medida ya resueltos en el nivel (los de sus planes). */
  periodos: readonly string[];
}

/** Una unidad de un nivel fuera de la cartografía, nombrada por su proveedor (P9). */
export interface UnidadFueraDeCartografia {
  entidad: number;
  /** Su código (sin él, el del esquema del nivel, si lo tiene). */
  codigo?: string | null;
  /** Su nombre (va en `ubicaciones[].nombre`). */
  nombre?: string | null;
}

/** Una lectura en lote: una medida, una edición, un nivel, unos periodos y unas ubicaciones. */
export interface LoteLectura {
  medida: MedidaDeProveedor;
  nivel: string;
  sourceId: string;
  frecuencia: Frecuencia;
  /** Las etiquetas pedidas (las de `PeriodoDisponible`), en orden cronológico. */
  periodos: readonly string[];
  /** Las entidades (`geo.entidad.id`, la canónica) de las que se quiere la cifra. */
  entidades: readonly number[];
  /**
   * (Fase 6, H6.) Con `regla=vigente`: el núcleo se quedará, de cada entidad, con su último periodo hasta
   * el tiempo (`periodos` trae todos los que valen); `posteriores`, cuántos de los últimos son ya
   * posteriores al tiempo (el margen). Un proveedor cuyo valor es un ESTADO en una fecha (quién gobierna)
   * puede leer solo el último periodo que no es posterior. Ausente = cada periodo cuenta.
   */
  vigente?: true;
  posteriores?: number;
  /** (H6.) El idioma de los textos pedido (`PeticionDatos.lang`); sin él, español. */
  lang?: "en";
}

/** Una celda leída. Con desglose, una por valor de los ejes abiertos (`dimensiones`, todos). */
export interface CeldaProveedor {
  entidad: number;
  periodo: string;
  /** La cifra. En una celda categórica (con `categoria`) no se lee: el valor es la categoría. */
  valor: number;
  dimensiones?: Textos;
  /**
   * (Fase 6, H6.) La categoría de una medida CATEGÓRICA: el núcleo arma con ellas el diccionario de la
   * serie (`SerieServida.categorias`) y pone en `filas.v` su índice.
   */
  categoria?: Categoria;
  /** (H6.) La procedencia de una celda que no es observada (la `heredado` de la unidad que la contiene). */
  procedencia?: Procedencia;
  /** (H6.) El detalle del dominio de la celda (`filas.d`): opaco para el núcleo. */
  detalle?: unknown;
}

/**
 * Un proveedor de dominio: las medidas que sirve un dominio desde sus propias tablas.
 *
 * Lo que garantiza el núcleo: solo se le pregunta por indicadores que dice servir y con su dominio
 * encendido; un desglose que no declara es un 400 antes de preguntarle; `leer` recibe siempre
 * entidades y periodos que existen (las del ámbito o `u=`, los de su `Disponible`), y lo que
 * devuelva fuera de ellos se ignora; el orden de la respuesta lo pone el núcleo.
 */
export interface ProveedorDatos {
  /** Para los mensajes y las claves internas (el id del dominio). */
  readonly id: string;
  /** ¿Es suyo el indicador? Sin `nivel`, lo reclama (aunque no tenga dato); con él, ¿tiene dato ahí? */
  sirve(indicador: string, nivel?: string): boolean;
  /** La regla de agregación de una medida suya: suma, media ponderada (con su peso) o no agregable. */
  regla(indicador: string, dimensiones: Textos | undefined): IndicadorAgg;
  /**
   * La medida por la que se pondera una media ponderada suya (la participación, por el censo), que se
   * lee con su propio `leer`, de la misma edición; `null` = sin peso (la media de las hojas).
   */
  peso(m: MedidaDeProveedor): MedidaDeProveedor | null;
  /** Los ejes por los que se puede abrir una medida suya (`MedidaPedida.desglose`). */
  desglosables(indicador: string): readonly string[];
  /** Sus ediciones y periodos con dato de una medida en unos niveles. */
  periodos(p: PreguntaPeriodos): Promise<Disponible>;
  /** Las celdas de un lote, a `emitir` (puede emitir según lee, por lotes). */
  leer(l: LoteLectura, emitir: (c: CeldaProveedor) => void): Promise<void>;
  /**
   * (Fase 5, P2.) Lo que lee antes de contestar a `sirve`, `regla`, `peso` y `desglosables`, que son
   * síncronos: sus medidas son DATO de la BD (el catálogo), no código. `servirDatos` lo espera antes de
   * elegir proveedor, solo si su dominio está encendido. Con su propia memoria. Opcional.
   */
  preparar?(): Promise<void>;
  /**
   * (Fase 5, P2.) Las entidades de un nivel suyo que NO está en la cartografía (sin profundidad en
   * `geo.ubicacion_nivel`: las mesas electorales) bajo la entidad del ámbito, de sus propias tablas.
   * `null` = ese nivel no se sirve bajo ese ámbito (400). Sin él, un nivel fuera de la cartografía
   * se lee como hasta ahora (el propio ámbito). Opcional.
   *
   * (P9.) `de`: la medida pedida (con sus ejes fijados) y sus periodos ya resueltos en el nivel, por si
   * las unidades dependen de ellos. Cada una, su entidad o, si el proveedor las nombra (ninguna otra
   * ruta lo hace: no tienen contorno ni están en `/api/ubicaciones`), su entidad con su código y su
   * nombre (`UnidadFueraDeCartografia`).
   */
  entidadesFueraDeCartografia?(
    nivel: string,
    ambito: number,
    de?: PreguntaFueraDeCartografia,
  ): Promise<readonly (number | UnidadFueraDeCartografia)[] | null>;
  /**
   * (P9.) Los niveles suyos que no están en el catálogo de niveles (`indicadores.nivel_esquema`) y que
   * sirve por `entidadesFueraDeCartografia`: con uno de ellos, la petición no es la de «un nivel que no
   * es del dato» (herencia `nivelSinDatoComoHoy`). Opcional.
   */
  readonly nivelesFueraDelCatalogo?: readonly string[];
  /**
   * (Fase 6, H7.) Sabe contestar por ENTIDAD una ubicación de `u=` que no tiene nivel del dato (una
   * entidad que solo es de una cartografía con fecha y hoy no tiene posición: el Protectorado de Kuwait
   * en OpenHistoricalMap). Si todas las medidas de la petición lo saben, esas ubicaciones se sirven en el
   * nivel `NIVEL_SIN_POSICION` (`contexto.ts`); si no, se omiten (sin celda). Nunca tumban la petición.
   */
  readonly sirveSinPosicion?: boolean;
  /**
   * (Fase 5, P6a1.) Lee de una vez varios lotes que solo se distinguen por la medida (el mismo nivel,
   * edición, frecuencia, periodos y entidades: los votos, los escaños y el censo de una elección en un
   * nivel), y emite cada celda con el índice de su lote. Lo usa el núcleo cuando una petición trae
   * varias medidas del mismo proveedor: así un proveedor lee su tabla una vez y no una por medida.
   * Sin él, un `leer` por lote. Opcional.
   */
  leerJuntas?(lotes: readonly LoteLectura[], emitir: (lote: number, c: CeldaProveedor) => void): Promise<void>;
  /**
   * (Fase 5, P6a1.) Lo que se sabe de unos valores de un eje abierto suyo (su rótulo, su nombre, su
   * color): va en `RespuestaDatos.valoresEje` cuando una medida suya se pide desglosada por ese eje.
   * Un valor que no conoce no está en el mapa. Opcional.
   */
  valoresDeEje?(eje: string, valores: readonly string[]): Promise<ReadonlyMap<string, ValorDeEje>>;
}

/** Prepara los proveedores de los dominios encendidos (`ProveedorDatos.preparar`). */
export async function prepararProveedores(registro: readonly ProveedorRegistrado[]): Promise<void> {
  await Promise.all(registro.filter((r) => !r.apagado && r.proveedor.preparar).map((r) => r.proveedor.preparar!()));
}

/**
 * EL PROVEEDOR POR DEFECTO: las series de `indicadores.observacion`, con el código de hoy. No pasa por
 * `periodos` ni `leer`: `servir.ts` lo sirve por su camino de siempre (`resolverEnNivel` con la
 * herencia, `consultaLectura` y la reconstrucción en SQL de `consultaRollup`), que es lo que fija la
 * paridad de la fase 4. Su regla y su peso son los del catálogo (`indicadorAgg`, `pesoDe`).
 */
export const PROVEEDOR_OBSERVACION = Object.freeze({
  id: "observacion",
  propio: true as const,
  sirve: (indicador: string): boolean => !!metaIndicador(indicador),
  regla: (indicador: string, dimensiones: Textos | undefined): IndicadorAgg => indicadorAgg(indicador, dimensiones),
  desglosables: (): readonly string[] => [],
  /** El peso de la reconstrucción en SQL: el indicador y la expresión que dice la regla del catálogo. */
  peso: (indicador: string, dimensiones: Textos | undefined) => pesoDe(indicador, dimensiones),
});

/** El proveedor de una medida: el por defecto o uno de dominio. */
export type Proveedor = ProveedorDatos | typeof PROVEEDOR_OBSERVACION;

export function esDeDominio(p: Proveedor): p is ProveedorDatos {
  return !("propio" in p);
}

/** Un proveedor registrado por un dominio, con si su dominio está apagado en este build. */
export interface ProveedorRegistrado {
  dominio: IdDominio;
  proveedor: ProveedorDatos;
  apagado: boolean;
}

/** El indicador desconocido (404) de una medida de un dominio apagado. */
export class MedidaDeDominioApagado extends Error {
  constructor(readonly indicador: string, readonly dominio: IdDominio) {
    super(`indicador desconocido: ${indicador}`);
    this.name = "MedidaDeDominioApagado";
  }
}

/**
 * El proveedor de dominio que reclama un indicador (el primero, en el orden del registro), o `null`
 * si ninguno: entonces es de `observacion`. Lanza `MedidaDeDominioApagado` si lo reclama uno apagado.
 */
export function proveedorDeDominio(indicador: string, registro: readonly ProveedorRegistrado[]): ProveedorDatos | null {
  const r = registro.find((x) => x.proveedor.sirve(indicador));
  if (!r) return null;
  if (r.apagado) throw new MedidaDeDominioApagado(indicador, r.dominio);
  return r.proveedor;
}

/** ¿Se agrega de abajo arriba esta medida con la regla de su proveedor? */
export function autocompletable(p: Proveedor, indicador: string, dimensiones: Textos | undefined): boolean {
  return esDeDominio(p) ? p.regla(indicador, dimensiones).modo !== "no_agregable" : esAutocompletable(indicador, dimensiones);
}

/**
 * Los errores del desglose de las medidas de una petición (vacío = vale): un eje que su proveedor no
 * declara desglosable. `campo` es el de la URL canónica (`m[i]`).
 */
export function erroresDesglose(
  medidas: readonly { pedida: MedidaPedida; indicador: string; proveedor: Proveedor }[],
): ErrorPeticion[] {
  const out: ErrorPeticion[] = [];
  medidas.forEach((m, i) => {
    const pedidos = m.pedida.desglose ?? [];
    if (pedidos.length === 0) return;
    const admitidos = new Set(m.proveedor.desglosables(m.indicador));
    const malos = pedidos.filter((e) => !admitidos.has(e));
    if (malos.length > 0) {
      out.push({
        campo: `m[${i}]`,
        motivo: "incompatible",
        detalle: `desglose: ${m.indicador} no se abre por ${malos.join(", ")}`
          + (admitidos.size > 0 ? ` (admite: ${[...admitidos].sort().join(", ")})` : " (no admite desglose)"),
      });
    }
  });
  return out;
}

// ─── El camino general de una medida de dominio ──────────────────────────────

/** Dónde se lee una medida en un grupo de `servir.ts`: el nivel pedido en el ámbito, o las de `u=`. */
export interface DondeLeer {
  nivel: string;
  /** El esquema de los códigos del nivel (`indicadores.nivel_esquema`). */
  esquema: string | null;
  cartografia: string;
  profundidad: number | null;
  /** La lectura sin reconstruir. */
  filtro: FiltroUbicaciones;
  /** La reconstrucción. */
  filtroRollup: FiltroUbicaciones;
  /** Solo estas entidades en la salida (las de `u=`), o todas. */
  salida: readonly number[] | null;
  /** Las de un nivel fuera de la cartografía, del proveedor (`entidadesFueraDeCartografia`), si las hay. */
  entidades?: readonly number[];
  canonicas: boolean;
  escalera: readonly Peldano[];
}

/** Una fila servida por un proveedor, ya cerrada, en el orden en que va a la respuesta. */
export interface FilaDeProveedor {
  entidad: number;
  codigo: string | null;
  periodo: string;
  valor: number;
  dimensiones?: Textos;
  /** La de una fila reconstruida (o heredada); `null` = observada. */
  procedencia: Procedencia | null;
  /** (H6.) La categoría de una celda categórica y el detalle del dominio, tal como los dio el proveedor. */
  categoria?: Categoria;
  detalle?: unknown;
}

/** Las entidades canónicas de un nivel en un filtro (las de una lectura sin reconstruir). */
export async function entidadesEn(d: Pick<DondeLeer, "cartografia" | "profundidad" | "filtro">): Promise<number[]> {
  const f = d.filtro;
  if (f.tipo === "entidades") return [...f.entidades];
  const extra = f.tipo === "anclas" ? f.entidades : [];
  const profundidad = f.tipo === "anclas" ? (f.profundidad ?? d.profundidad) : d.profundidad;
  if (profundidad === null || profundidad === undefined) return [...new Set(extra)];
  const dentro = f.tipo === "todo"
    ? sql``
    : f.porPais
      ? sql`AND u.pais_id = ANY(${f.anclas as number[]}::bigint[])`
      : sql`AND u.camino && ${f.anclas as number[]}::bigint[]`;
  const filas = filasEnteras(
    await sql<{ entidad: number }[]>`
      SELECT DISTINCT coalesce(e.canonica_id, u.entidad_id)::float8 AS entidad
        FROM geo.ubicacion_nivel u
        LEFT JOIN geo.entidad e ON e.id = u.entidad_id
       WHERE u.cartografia_id = ${d.cartografia} AND u.profundidad = ${profundidad}::int
         AND u.vigencia @> current_date ${dentro}`,
    "entidades del nivel",
  );
  return [...new Set([...filas.map((x) => Number(x.entidad)), ...extra])];
}

/** Las entidades de un grupo que se leen sin reconstruir: las de `u=`, las de fuera de la cartografía o las del nivel. */
export async function entidadesDondeLeer(d: Pick<DondeLeer, "salida" | "entidades" | "cartografia" | "profundidad" | "filtro">): Promise<number[]> {
  return d.salida ? [...d.salida] : d.entidades ? [...d.entidades] : entidadesEn(d);
}

/** Una celda con algo que servir: una cifra finita o, en una medida categórica, su categoría. */
const valeLaCelda = (c: CeldaProveedor): boolean => (c.categoria ? true : Number.isFinite(c.valor));

/** Lee un lote entero (lo que el proveedor emita), solo de las entidades y los periodos pedidos. */
async function leerLote(p: ProveedorDatos, l: LoteLectura): Promise<CeldaProveedor[]> {
  if (l.entidades.length === 0 || l.periodos.length === 0) return [];
  const entidades = new Set(l.entidades);
  const periodos = new Set(l.periodos);
  const out: CeldaProveedor[] = [];
  await p.leer(l, (c) => {
    if (entidades.has(c.entidad) && periodos.has(c.periodo) && valeLaCelda(c)) out.push(c);
  });
  return out;
}

/**
 * Lee unos lotes que solo se distinguen por la medida: con `leerJuntas`, de una vez (y con el mismo
 * filtro de entidades y periodos que `leerLote`); sin él, uno a uno.
 */
async function leerLotes(p: ProveedorDatos, lotes: readonly LoteLectura[]): Promise<CeldaProveedor[][]> {
  const l0 = lotes[0];
  if (!l0) return [];
  if (lotes.length === 1 || !p.leerJuntas) return Promise.all(lotes.map((l) => leerLote(p, l)));
  const out: CeldaProveedor[][] = lotes.map(() => []);
  if (l0.entidades.length === 0 || l0.periodos.length === 0) return out;
  const entidades = new Set(l0.entidades);
  const periodos = new Set(l0.periodos);
  await p.leerJuntas(lotes, (i, c) => {
    if (out[i] && entidades.has(c.entidad) && periodos.has(c.periodo) && valeLaCelda(c)) out[i].push(c);
  });
  return out;
}

/**
 * El lote de un plan de una medida en un nivel y unas entidades (el de `filasDeProveedor`). Con
 * `vigente` (una lectura sin reconstruir con `regla=vigente`), lo dice y cuántos periodos son posteriores;
 * con `lang`, el idioma de los textos.
 */
export function loteDe(
  medida: MedidaDeProveedor,
  plan: PlanLectura,
  nivel: string,
  entidades: readonly number[],
  o: { vigente?: boolean; lang?: "en" } = {},
): LoteLectura {
  return {
    medida, nivel, sourceId: plan.sourceId, frecuencia: plan.frecuencia, periodos: plan.periodos, entidades,
    ...(o.vigente ? { vigente: true as const, ...(plan.posteriores ? { posteriores: plan.posteriores } : {}) } : {}),
    ...(o.lang === "en" ? { lang: "en" as const } : {}),
  };
}

/**
 * LA LECTURA CONJUNTA de una petición (fase 5, P6a1): las medidas de un mismo proveedor que se leen en
 * el mismo nivel, edición, frecuencia, periodos y entidades (la MISMA lista: la de su grupo) se anotan
 * antes de leer ninguna y se leen juntas (`ProveedorDatos.leerJuntas`) la primera vez que se pide una.
 * Vale para cualquier proveedor; uno sin `leerJuntas` lee cada lote por su lado, como antes. Vive lo
 * que una petición.
 */
export class LecturaConjunta {
  private readonly grupos = new Map<string, { proveedor: ProveedorDatos; lotes: LoteLectura[]; leidas: Promise<CeldaProveedor[][]> | null }>();
  private readonly listas = new WeakMap<readonly number[], number>();

  /** Anota un lote y devuelve con qué leer sus celdas. */
  anotar(p: ProveedorDatos, l: LoteLectura): () => Promise<CeldaProveedor[]> {
    let lista = this.listas.get(l.entidades);
    if (lista === undefined) this.listas.set(l.entidades, (lista = nListas++));
    const k = JSON.stringify([p.id, l.nivel, l.sourceId, l.frecuencia, l.periodos, lista]);
    let g = this.grupos.get(k);
    // Un grupo ya leído no admite más lotes: el nuevo empieza otro.
    if (!g || g.leidas !== null || g.proveedor !== p) {
      g = { proveedor: p, lotes: [], leidas: null };
      this.grupos.set(k, g);
    }
    const grupo = g;
    const i = grupo.lotes.push(l) - 1;
    return async () => {
      grupo.leidas ??= leerLotes(grupo.proveedor, grupo.lotes);
      return (await grupo.leidas)[i] ?? [];
    };
  }
}

/** Un número por lista de entidades (las listas se comparan por identidad, no por contenido). */
let nListas = 1;

/** La clave de los valores de un desglose (vacía sin desglose). */
const claveValores = (d: Textos | undefined): string => (d ? claveTextos(d) : "");

/**
 * Las filas de un plan de una medida de dominio en un grupo, cerradas y en su orden: sin
 * reconstruir, por entidad, periodo y valores del desglose (con `regla=vigente`, cada entidad y valores
 * su último periodo hasta el tiempo o, con el margen, el primero de los posteriores); reconstruidas,
 * las de `reconstruirConProveedor` (lo observado y luego lo reconstruido, por código).
 */
export async function filasDeProveedor(x: {
  proveedor: ProveedorDatos;
  medida: MedidaDeProveedor;
  plan: PlanLectura;
  donde: DondeLeer;
  vigente: boolean;
  /**
   * (P6a1.) Lo que ya sabe la petición: las entidades del grupo (`entidadesDondeLeer`), las celdas del
   * lote sin reconstruir (anotado en una `LecturaConjunta`) y los códigos de las entidades del grupo.
   * Sin ellos, se leen aquí.
   */
  entidades?: readonly number[];
  leidas?: () => Promise<CeldaProveedor[]>;
  codigos?: () => Promise<ReadonlyMap<number, string>>;
  /** (H6.) El idioma de los textos (`PeticionDatos.lang`). */
  lang?: "en";
}): Promise<FilaDeProveedor[]> {
  const { proveedor: p, medida, plan, donde } = x;
  const lote = (nivel: string, entidades: readonly number[], m: MedidaDeProveedor = medida) => leerLote(p, loteDe(m, plan, nivel, entidades, { lang: x.lang }));
  const regla = p.regla(medida.indicador, medida.dimensiones);
  const entidades = x.entidades ? [...x.entidades] : await entidadesDondeLeer(donde);

  if (plan.completar && donde.profundidad !== null) {
    const pesoM = regla.modo === "media_ponderada" ? p.peso(medida) : null;
    const filas = await reconstruirConProveedor({
      nivel: { nivel: donde.nivel, profundidad: donde.profundidad, esquema: donde.esquema },
      escalera: donde.escalera,
      conDato: new Set(donde.escalera.map((e) => e.nivel).filter((n) => p.sirve(medida.indicador, n))),
      cartografia: donde.cartografia,
      canonicas: donde.canonicas,
      filtro: donde.filtroRollup,
      salida: donde.salida,
      entidadesNivel: entidades,
      leer: (nivel, ents) => lote(nivel, ents),
      leerPeso: pesoM ? (nivel, ents) => lote(nivel, ents, pesoM) : null,
    });
    const out: FilaDeProveedor[] = [];
    for (const f of filas) {
      const cerrada = cerrarFila(f.fila, regla);
      if (!cerrada) continue;
      out.push({
        entidad: f.fila[0], codigo: f.fila[2], periodo: f.fila[1], valor: cerrada.valor,
        ...(f.dimensiones ? { dimensiones: f.dimensiones } : {}),
        procedencia: cerrada.procedencia,
      });
    }
    return out;
  }

  const celdas = x.leidas ? await x.leidas() : await leerLote(p, loteDe(medida, plan, plan.nivelObs, entidades, { vigente: x.vigente, lang: x.lang }));
  const pos = new Map(plan.periodos.map((per, i) => [per, i]));
  let elegidas = celdas;
  if (x.vigente) {
    // Cada (entidad, valores) su último periodo hasta el tiempo y, si no tiene ninguno, el primero de
    // los posteriores (los `posteriores` últimos del plan): la regla de `consultaLectura`.
    const hasta = plan.periodos.length - (plan.posteriores ?? 0);
    const mejor = new Map<string, CeldaProveedor>();
    for (const c of celdas) {
      const k = `${c.entidad} ${claveValores(c.dimensiones)}`;
      const y = mejor.get(k);
      const pc = pos.get(c.periodo)!;
      if (!y) {
        mejor.set(k, c);
        continue;
      }
      const py = pos.get(y.periodo)!;
      const cDespues = pc >= hasta;
      const yDespues = py >= hasta;
      if (cDespues !== yDespues ? !cDespues : cDespues ? pc < py : pc > py) mejor.set(k, c);
    }
    elegidas = [...mejor.values()];
  } else {
    // Una celda por (entidad, periodo, valores): la primera que emite el proveedor.
    const vistas = new Set<string>();
    elegidas = celdas.filter((c) => {
      const k = `${c.entidad} ${c.periodo} ${claveValores(c.dimensiones)}`;
      if (vistas.has(k)) return false;
      vistas.add(k);
      return true;
    });
  }
  const codigos = x.codigos ? await x.codigos() : await codigosDe([...new Set(elegidas.map((c) => c.entidad))], donde.esquema);
  return elegidas
    .map((c): FilaDeProveedor => ({
      entidad: c.entidad, codigo: codigos.get(c.entidad) ?? null, periodo: c.periodo, valor: c.valor,
      ...(c.dimensiones ? { dimensiones: c.dimensiones } : {}),
      procedencia: c.procedencia ?? null,
      ...(c.categoria ? { categoria: c.categoria } : {}),
      ...(c.detalle !== undefined ? { detalle: c.detalle } : {}),
    }))
    .sort((a, b) => a.entidad - b.entidad || pos.get(a.periodo)! - pos.get(b.periodo)!
      || (claveValores(a.dimensiones) < claveValores(b.dimensiones) ? -1 : claveValores(a.dimensiones) > claveValores(b.dimensiones) ? 1 : 0));
}
