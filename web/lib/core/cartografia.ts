/**
 * EL CATÁLOGO DE CARTOGRAFÍAS POR CAPACIDADES (generalización, fase 6, H1): la única puerta del
 * cliente y del servidor a lo que se sabe de una cartografía. Nadie pregunta por un nombre: se
 * pregunta si tiene fecha (`conFecha`), qué dato admite (`dato`), qué año abre (`anioDefecto`), de
 * qué dominio es (`dominio`), si tiene interpretación propia (`interpretacion`)…
 *
 * Sustituye al registro de la fase 4 (`lib/core/cartografias.ts`, D9), que queda como envoltorio de
 * este módulo con sus nombres de siempre: hay UN registro, este.
 *
 * ── De dónde se llena ────────────────────────────────────────────────────────
 * Igual que el de la fase 4: el bloque de arranque (`/api/indicadores?meta=js`, que Next carga antes
 * de hidratar; `adoptarCartografiasGlobal`), `?meta=1` o el catálogo (`registrarMetaDato`), y en el
 * servidor `asegurarMetaDato`. Ese bloque solo trae, de cada cartografía CON FECHA y con lindes, `id`,
 * `interpretacion` y `esquemas`; lo demás se DERIVA de eso (`completar`), con lo que el comportamiento
 * es el de antes:
 *   · `conFecha`: `true` si no se dice (el bloque solo lista las que tienen fecha).
 *   · `dato`: sin fecha `actual`; con fecha y sin interpretación propia `epoca` (la cartografía del
 *     modelo: casa con datos por clave y con las series repartidas a la época); con interpretación
 *     propia `ninguno` (sus unidades no casan con ningún indicador).
 *   · `anioDefecto`: `ANIO_DEFECTO_CON_FECHA` con fecha; `null` sin ella.
 *   · `modoTemporal`: `intervalo` con fecha si no se dice; `null` sin ella.
 *   · `dominio`: el que la tiene por propia en el registro de dominios encendidos
 *     (`instalarDominioDeCartografia`, lo instala `lib/dominios/registro.ts`); `null` sin registro.
 *   · `nombre` = `id`, `orden` = su puesto × 10, `defecto` = `false`, `niveles` = `[]` (no se sabe),
 *     `contornoEfectivo` = `!conFecha`, `licencia` = `LICENCIA_DESCONOCIDA`.
 * Cuando el catálogo sirva la entrada entera (`/api/catalogo`, `geo.v_cartografia`, migración 187),
 * cada campo que traiga manda sobre su derivación; la forma de la entrada es la misma `Cartografia`.
 *
 * Una cartografía que no está en el registro (`cartografiaDe(id) === null`) es, como antes, una sin
 * fecha que dibuja hoy: todas las funciones de abajo aceptan `null` y lo tratan así.
 *
 * Puro: sin React ni BD. El hook es `useCartografias()` (`lib/query/useCartografias.ts`).
 */

import type { FlagsLicencia } from "./licencias";
import type { IdDominio } from "./medida";
import { fechaDeVista as fechaDeVistaConFecha, type Tiempo } from "./tiempo";

// ── El contrato ─────────────────────────────────────────────────────────────

/** Cómo vale cada linde en el tiempo: toda su vigencia, o solo en su año (la anterior más reciente). */
export type ModoTemporal = "intervalo" | "instantanea";

/**
 * Qué dato admite el mapa de la cartografía: `actual` (los datos de hoy, por clave), `epoca` (los
 * repartidos a las lindes de su época, eje `referencia=epoca`) o `ninguno` (sus unidades no casan con
 * ningún dato).
 */
export type DatoCartografia = "actual" | "epoca" | "ninguno";

/** Un nivel que sirve la cartografía (`geo.nivel_local` / `geo.ubicacion_nivel`). */
export interface NivelCartografia {
  profundidad: number;
  etiqueta: string;
  /** Cuántas unidades tiene; `null` si no se sabe. */
  nUnidades: number | null;
}

/**
 * La licencia efectiva de la fuente de la cartografía (`raw.v_licencia_efectiva`, ámbito `fuente`).
 * Los cuatro flags con la regla de `lib/core/licencias.ts`: `null` = no consta, y no consta cierra.
 */
export interface LicenciaFuente extends FlagsLicencia {
  /** SPDX o `LicenseRef-…`; `null` si no consta. */
  spdx: string | null;
  /** `comercial !== true`: lo que corta `DATAMAPS_PERMITIR_NO_COMERCIAL`. */
  noComercial: boolean;
  /** Cláusula CC `-SA-`; `null` si no consta. */
  shareAlike: boolean | null;
}

/** Lo que se afirma de una fuente sin clasificar: nada consta. */
export const LICENCIA_DESCONOCIDA: LicenciaFuente = Object.freeze({
  spdx: null,
  redistribuible: null,
  derivable: null,
  comercial: null,
  copyleft: null,
  clasificacion: null,
  noComercial: true,
  shareAlike: null,
});

/**
 * Lo mínimo que declara la BD de una cartografía con fecha (la forma del bloque de arranque de la
 * fase 4). `Cartografia` la amplía.
 */
export interface CartografiaConFecha {
  /** `geo.cartografia.id`. */
  id: string;
  /** Su interpretación propia en `hist.*`, o `null` si dibuja la interpretación por defecto o no tiene fecha. */
  interpretacion: string | null;
  /** Los esquemas de los códigos de sus unidades (`<esquema>:<código>`); vacío sin interpretación propia. */
  esquemas: readonly string[];
}

/** Una cartografía, por sus capacidades. */
export interface Cartografia extends CartografiaConFecha {
  nombre: string;
  /** Orden en las listas (`geo.cartografia.orden`). */
  orden: number;
  /** La que se dibuja si no se elige ninguna. */
  defecto: boolean;
  /** El dominio que la aporta (su etiqueta «beta», su apagado); `null` = núcleo. */
  dominio: IdDominio | null;
  /** «El mundo de un año»: el mapa lleva fecha (`asOf`), cinta y año por defecto. */
  conFecha: boolean;
  /** Con fecha, cómo valen sus lindes en el tiempo; `null` sin fecha. */
  modoTemporal: ModoTemporal | null;
  /** Con fecha, el año que abre al elegirla sin año; `null` sin fecha. */
  anioDefecto: number | null;
  dato: DatoCartografia;
  /** Sus niveles, de la raíz hacia abajo; vacío = no se sabe (pregunta a la jerarquía). */
  niveles: readonly NivelCartografia[];
  /** Hay contornos por entidad (`geo.entidad_frontera`): se puede pedir `/api/geom/efectiva`. */
  contornoEfectivo: boolean;
  licencia: LicenciaFuente;
}

/**
 * Lo que llega de la red o de un global y se registra: lo mínimo más cualquier campo de `Cartografia`
 * que venga declarado (lo que no venga se deriva; ver la cabecera). `dominio` ausente = lo decide el
 * registro de dominios; `dominio: null` declarado = núcleo.
 */
export type EntradaCartografia = CartografiaConFecha &
  Partial<Omit<Cartografia, keyof CartografiaConFecha>> & {
    /**
     * ¿La ofrece este servidor (su dominio encendido y la puerta de licencia abierta)? Ausente = sí.
     * Una no ofrecida sigue en el registro con sus capacidades (una `fr=` a ella decide lo de
     * siempre), pero no se lista: `cartografiasOfrecidas()`.
     */
    ofrecida?: boolean;
  };

/** Un año del eje de una cartografía con fecha (`geo.eje_cartografia`). */
export interface AnioEjeCartografia {
  anio: number;
  /** Lindes dibujables ese año, con la regla del mapa. */
  nUnidades: number;
  nSinFecha: number;
  /** Cobertura (% de la superficie de 2020); `null` si la cartografía no la mide. */
  pct: number | null;
}

/**
 * `GET /api/catalogo?tema=cartografias[&eje=<id>]`: las cartografías que ofrece el servidor, en su
 * orden, y el eje de años de una si se pide (vacío si no tiene o no está calculado).
 */
export interface RespuestaCartografias {
  cartografias: Cartografia[];
  eje?: AnioEjeCartografia[];
}

/**
 * El año que abre una cartografía con fecha que no declara el suyo: 1900 y no «hoy» (con fecha, «hoy»
 * enseñaría casi el mismo mapa que uno sin fecha). La migración 187 lo pone como dato
 * (`geo.cartografia.anio_defecto`).
 */
export const ANIO_DEFECTO_CON_FECHA = 1900;

// ── Validación (lo que llega de la red) ─────────────────────────────────────

const RE_ID = /^[a-z0-9_]+$/;
const RE_ESQUEMA = /^[a-z][a-z0-9_]*$/;
const RE_DOMINIO = /^[a-z][a-z0-9_]{0,31}$/;
const MODOS: readonly ModoTemporal[] = ["intervalo", "instantanea"];
const DATOS: readonly DatoCartografia[] = ["actual", "epoca", "ninguno"];

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const triestado = (x: unknown): boolean | null => (typeof x === "boolean" ? x : null);
const enteroDe = (x: unknown): number | undefined => (typeof x === "number" && Number.isInteger(x) ? x : undefined);

function licenciaDe(x: unknown): LicenciaFuente | undefined {
  if (!esObjeto(x)) return undefined;
  const comercial = triestado(x.comercial);
  const clas = x.clasificacion;
  return {
    spdx: typeof x.spdx === "string" && x.spdx !== "" ? x.spdx : null,
    redistribuible: triestado(x.redistribuible),
    derivable: triestado(x.derivable),
    comercial,
    copyleft: triestado(x.copyleft),
    clasificacion: clas === "evidencia" || clas === "inferida" || clas === "manual" ? clas : null,
    noComercial: comercial !== true,
    shareAlike: triestado(x.shareAlike),
  };
}

function nivelesDe(x: unknown): NivelCartografia[] | undefined {
  if (!Array.isArray(x)) return undefined;
  const out: NivelCartografia[] = [];
  for (const n of x) {
    if (!esObjeto(n)) continue;
    const profundidad = enteroDe(n.profundidad);
    if (profundidad === undefined || profundidad < 0 || typeof n.etiqueta !== "string") continue;
    const nUnidades = enteroDe(n.nUnidades);
    out.push({ profundidad, etiqueta: n.etiqueta, nUnidades: nUnidades !== undefined && nUnidades >= 0 ? nUnidades : null });
  }
  return out.sort((a, b) => a.profundidad - b.profundidad);
}

/**
 * Una entrada bien formada o nada. Conserva SOLO los campos que vengan (y sean válidos): una entrada
 * del bloque de la fase 4 sale con su forma mínima, tal cual.
 */
export function leerCartografia(x: unknown): EntradaCartografia | undefined {
  if (!esObjeto(x)) return undefined;
  if (typeof x.id !== "string" || !RE_ID.test(x.id)) return undefined;
  const interpretacion = typeof x.interpretacion === "string" && RE_ID.test(x.interpretacion) ? x.interpretacion : null;
  const esquemas = Array.isArray(x.esquemas)
    ? x.esquemas.filter((e): e is string => typeof e === "string" && RE_ESQUEMA.test(e))
    : [];
  const e: EntradaCartografia = { id: x.id, interpretacion, esquemas: interpretacion === null ? [] : esquemas };
  if (typeof x.nombre === "string" && x.nombre.trim() !== "") e.nombre = x.nombre;
  const orden = enteroDe(x.orden);
  if (orden !== undefined) e.orden = orden;
  if (typeof x.defecto === "boolean") e.defecto = x.defecto;
  if ("dominio" in x && (x.dominio === null || (typeof x.dominio === "string" && RE_DOMINIO.test(x.dominio)))) {
    e.dominio = x.dominio;
  }
  if (typeof x.conFecha === "boolean") e.conFecha = x.conFecha;
  if (MODOS.includes(x.modoTemporal as ModoTemporal)) e.modoTemporal = x.modoTemporal as ModoTemporal;
  const anio = enteroDe(x.anioDefecto);
  if (anio !== undefined && anio !== 0) e.anioDefecto = anio;
  if (DATOS.includes(x.dato as DatoCartografia)) e.dato = x.dato as DatoCartografia;
  const niveles = nivelesDe(x.niveles);
  if (niveles) e.niveles = niveles;
  if (typeof x.contornoEfectivo === "boolean") e.contornoEfectivo = x.contornoEfectivo;
  const licencia = licenciaDe(x.licencia);
  if (licencia) e.licencia = licencia;
  if (typeof x.ofrecida === "boolean") e.ofrecida = x.ofrecida;
  return e;
}

/** La lista validada, o `null` si no es una lista. Las entradas mal formadas y los repetidos se descartan. */
export function leerCartografias(x: unknown): EntradaCartografia[] | null {
  if (!Array.isArray(x)) return null;
  const out: EntradaCartografia[] = [];
  for (const e of x) {
    const c = leerCartografia(e);
    if (c && !out.some((o) => o.id === c.id)) out.push(c);
  }
  return out;
}

// ── Derivación (lo que la entrada no declara) ───────────────────────────────

/** La entrada completa: lo declarado manda; lo demás, derivado como antes (ver la cabecera). */
function completar(e: EntradaCartografia, puesto: number, dominio: IdDominio | null): Cartografia {
  const conFecha = e.conFecha ?? true;
  const derivado: DatoCartografia = !conFecha ? "actual" : e.interpretacion === null ? "epoca" : "ninguno";
  return Object.freeze({
    id: e.id,
    interpretacion: e.interpretacion,
    esquemas: Object.freeze([...e.esquemas]),
    nombre: e.nombre ?? e.id,
    orden: e.orden ?? (puesto + 1) * 10,
    defecto: e.defecto ?? false,
    dominio: e.dominio !== undefined ? e.dominio : dominio,
    conFecha,
    modoTemporal: conFecha ? (e.modoTemporal ?? "intervalo") : null,
    anioDefecto: conFecha ? (e.anioDefecto ?? ANIO_DEFECTO_CON_FECHA) : null,
    // Sin fecha no hay dato de época (CHECK de la 187).
    dato: e.dato !== undefined && (conFecha || e.dato !== "epoca") ? e.dato : derivado,
    niveles: Object.freeze([...(e.niveles ?? [])]),
    contornoEfectivo: e.contornoEfectivo ?? !conFecha,
    licencia: e.licencia ?? LICENCIA_DESCONOCIDA,
  });
}

/**
 * Una entrada completada sin el registro (lo que sirve el servidor en `/api/catalogo`): lo declarado
 * manda, lo demás se deriva; `dominio` ausente vale `null`. `puesto` es su lugar en la lista.
 */
export function completarCartografia(e: EntradaCartografia, puesto: number): Cartografia {
  return completar(e, puesto, e.dominio ?? null);
}

// ── El registro ─────────────────────────────────────────────────────────────

let entradas: readonly EntradaCartografia[] = [];
let entradaPorId = new Map<string, EntradaCartografia>();
let registrado = false;
let completas: readonly Cartografia[] | null = null;
let ofrecidas: readonly Cartografia[] = [];
let completaPorId = new Map<string, Cartografia>();
let resolviendo = false;
let dominioDe: ((id: string) => IdDominio | null) | null = null;
const oyentes = new Set<() => void>();

function cambiado(): void {
  completas = null;
  for (const f of [...oyentes]) f();
}

/**
 * Pone la lista a disposición de los lectores (la sustituye entera), en el orden en que llega (el
 * servidor la manda por `geo.cartografia.orden`). Acepta entradas mínimas o completas.
 */
export function registrarCartografias(nueva: readonly EntradaCartografia[]): void {
  entradas = Object.freeze([...nueva]);
  entradaPorId = new Map(entradas.map((c) => [c.id, c]));
  registrado = true;
  cambiado();
}

/** ¿Se ha registrado alguna lista? Sin ella, ninguna cartografía tiene fecha. */
export function cartografiasRegistradas(): boolean {
  return registrado;
}

/** Vacía el registro. Solo para tests. */
export function vaciarCartografias(): void {
  entradas = [];
  entradaPorId = new Map();
  registrado = false;
  cambiado();
}

/**
 * Quién decide el dominio de una cartografía que no lo declara: lo instala el registro de dominios
 * (`lib/dominios/registro.ts`) con `REGISTRO.dominioDeCartografia`. El núcleo no nombra dominios.
 */
export function instalarDominioDeCartografia(f: ((id: string) => IdDominio | null) | null): void {
  dominioDe = f;
  cambiado();
}

/** Avisa a `f` cada vez que cambia el registro. Devuelve con qué darse de baja. */
export function suscribirCartografias(f: () => void): () => void {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
}

function resueltas(): readonly Cartografia[] {
  if (completas) return completas;
  // Si quien decide el dominio pregunta por una cartografía mientras se resuelven, ve el dominio
  // declarado (o `null`): sin vueltas infinitas.
  if (resolviendo) return entradas.map((e, i) => completar(e, i, null));
  resolviendo = true;
  try {
    const lista = entradas.map((e, i) => completar(e, i, e.dominio === undefined && dominioDe ? dominioDe(e.id) : null));
    completas = Object.freeze(lista);
    completaPorId = new Map(lista.map((c) => [c.id, c]));
    ofrecidas = Object.freeze(lista.filter((_, i) => entradas[i]?.ofrecida !== false));
    return completas;
  } finally {
    resolviendo = false;
  }
}

// ── Lectores ────────────────────────────────────────────────────────────────

/** La cartografía `id`, o `null` si el catálogo no la tiene (= sin fecha, la de hoy). */
export function cartografiaDe(id: string | null | undefined): Cartografia | null {
  const e = typeof id === "string" ? entradaPorId.get(id) : undefined;
  if (e === undefined) return null;
  if (resolviendo) return completar(e, entradas.indexOf(e), e.dominio ?? null);
  resueltas();
  return completaPorId.get(e.id) ?? null;
}

/** Todas las del catálogo, en su orden. Referencia estable mientras el registro no cambie. */
export function cartografias(): readonly Cartografia[] {
  return resueltas();
}

/**
 * Las que ofrece el servidor (las que se listan para elegir), en su orden. Referencia estable
 * mientras el registro no cambie. Las demás del registro existen (su dominio está apagado o su
 * licencia no se sirve aquí) pero no se ofrecen.
 */
export function cartografiasOfrecidas(): readonly Cartografia[] {
  resueltas();
  return ofrecidas;
}

/** ¿El servidor ofrece la cartografía `id`? `null` si el catálogo no la tiene. */
export function ofrecidaDe(id: string | null | undefined): boolean | null {
  const e = entradaDe(id);
  return e === undefined ? null : e.ofrecida !== false;
}

/** La que se dibuja si no se elige ninguna; `null` si el catálogo no la marca (la de defecto del servidor). */
export function cartografiaPorDefecto(): Cartografia | null {
  return resueltas().find((c) => c.defecto) ?? null;
}

// Las capacidades por id leen la entrada declarada, no la resuelta: no dependen del dominio y así
// quien decide el dominio puede preguntarlas.
const entradaDe = (id: string | null | undefined) => (typeof id === "string" ? entradaPorId.get(id) : undefined);
const conFechaDe = (e: EntradaCartografia | undefined) => e !== undefined && (e.conFecha ?? true);

/** ¿La cartografía `id` es «el mundo de un año»? Una desconocida (o `null`, la de defecto), no. */
export function tieneFecha(id: string | null | undefined): boolean {
  return conFechaDe(entradaDe(id));
}

/** ¿Tiene interpretación propia en `hist.*`? Sus unidades son solo suyas (códigos `<esquema>:…`). */
export function tieneInterpretacion(c: Cartografia | null | undefined): boolean {
  return !!c && c.interpretacion !== null;
}

/** El año que abre la cartografía al elegirla sin año; `null` sin fecha. */
export function anioDefectoDe(c: Cartografia | null | undefined): number | null {
  return c?.conFecha ? c.anioDefecto : null;
}

/**
 * La fecha con que se piden la jerarquía y las fronteras de la cartografía `c` en el tiempo `t`
 * (`lib/core/tiempo.ts`, `fechaDeVista`): `null` sin fecha o sin año.
 */
export function fechaDeVista(t: Tiempo, c: Cartografia | null | undefined): string | null {
  return fechaDeVistaConFecha(t, c?.conFecha === true);
}

/**
 * El valor del eje `referencia` que pide un dato pintado sobre `c`: `epoca` si su dato es el de
 * época (las series repartidas a sus lindes); `null` si es el actual, ninguno o no hay cartografía.
 * Sustituye a la pregunta por la cartografía del modelo de `lib/core/referencia.ts`.
 */
export function referenciaDe(c: Cartografia | null | undefined): string | null {
  return c?.dato === "epoca" ? c.dato : null;
}

/**
 * ¿Vale `b` como segunda opinión sobre `a` (la que se pinta)? Las dos con fecha (se piden con el
 * mismo `asOf`) y distintas.
 */
export function segundaOpinionValida(a: Cartografia | null | undefined, b: Cartografia | null | undefined): boolean {
  return !!a && !!b && a.id !== b.id && a.conFecha && b.conFecha;
}

const prefijos = (c: CartografiaConFecha) => c.esquemas.map((e) => `${e}:`);

/** ¿Es el código de una unidad de una interpretación propia? No es un código que reconozca nadie. */
export function esCodigoDeInterpretacion(codigo: string): boolean {
  return entradas.some((c) => conFechaDe(c) && c.interpretacion !== null && prefijos(c).some((p) => codigo.startsWith(p)));
}

/**
 * ¿Una ubicación seleccionada con este código puede estar en el mapa de la cartografía `id`? Los
 * códigos de una interpretación propia son solo suyos; entre las demás sí viajan.
 */
export function codigoCabeEnCartografia(codigo: string, id: string | null | undefined): boolean {
  const e = cartografiaConFecha(id);
  if (e !== null && e.interpretacion !== null) return prefijos(e).some((p) => codigo.startsWith(p));
  return !esCodigoDeInterpretacion(codigo);
}

// ── Los lectores de la fase 4 (los envuelve `lib/core/cartografias.ts`) ─────

/** Lo declarado de la cartografía `id` si tiene fecha, o `null`. */
export function cartografiaConFecha(id: string | null | undefined): CartografiaConFecha | null {
  const e = entradaDe(id);
  return e !== undefined && conFechaDe(e) ? e : null;
}

/** Las cartografías con fecha registradas, en su orden. */
export function cartografiasConFecha(): readonly CartografiaConFecha[] {
  return entradas.filter(conFechaDe);
}

/** ¿Con fecha y con interpretación propia? */
export function tieneInterpretacionPropia(id: string | null | undefined): id is string {
  return (cartografiaConFecha(id)?.interpretacion ?? null) !== null;
}

/** ¿Con fecha y dibuja la interpretación por defecto de `hist.*` (la cartografía del modelo)? */
export function esCartografiaDelModelo(id: string | null | undefined): boolean {
  const c = cartografiaConFecha(id);
  return c !== null && c.interpretacion === null;
}

/** La primera cartografía del modelo por orden, o `null`. */
export function cartografiaDelModelo(): string | null {
  return cartografiasConFecha().find((c) => c.interpretacion === null)?.id ?? null;
}

/** Las cartografías con fecha y con interpretación propia, en su orden. */
export function cartografiasConInterpretacion(): readonly CartografiaConFecha[] {
  return cartografiasConFecha().filter((c) => c.interpretacion !== null);
}

// ── Arranque en el navegador ────────────────────────────────────────────────

/**
 * Adopta la lista del bloque que dejó el script de arranque (`globalThis.__DATAMAPS_META__`, ver
 * `lib/core/metaDato.ts`), si la trae. Se llama al cargar el módulo, antes de que nadie lea la URL.
 */
export function adoptarCartografiasGlobal(): boolean {
  const bloque = (globalThis as { __DATAMAPS_META__?: unknown }).__DATAMAPS_META__;
  if (!esObjeto(bloque)) return false;
  const l = leerCartografias(bloque.cartografias);
  if (l === null) return false;
  registrarCartografias(l);
  return true;
}

adoptarCartografiasGlobal();
