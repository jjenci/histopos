/**
 * Los metadatos del dato que la app necesita de forma SÍNCRONA: cómo se agrega cada medida
 * (regla por indicador, por valor de eje y por expresión), su tipo de magnitud, los alias de
 * los códigos retirados, la expresión por defecto y las expresiones destacadas.
 *
 * ── Por qué un registro y no una consulta ────────────────────────────────────
 * La fuente de verdad es el catálogo de la BD (`indicadores.indicador`, `dimension_valor`,
 * `regla_agregacion_expresion`, `indicador_alias`, `expresion_destacada`; migraciones
 * 161–163 de la ingesta). Pero quien lo usa corre síncrono y sin BD: `agregar()` del núcleo
 * de ámbito, `resolverAlias` al parsear la URL y al rehidratar un escenario. Así que, como el
 * catálogo traducido (`lib/i18n/catalogo.ts`), es un registro de módulo de solo lectura e
 * igual para todas las peticiones.
 *
 * Quién lo rellena:
 *   · servidor: `asegurarMetaDato()` (`lib/catalogo/metaDatoServidor.ts`), con vigencia;
 *   · navegador: el script de arranque `/api/indicadores?meta=js` deja el bloque en
 *     `globalThis.__DATAMAPS_META__` antes del bundle, y este módulo lo adopta al cargarse;
 *     el catálogo completo trae el mismo bloque y `useIndicadores` lo vuelve a registrar;
 *   · tests: `vitest.setup.ts` registra `lib/__tests__/fixtures/metaDato.json`.
 *
 * El bloque trae además las cartografías con fecha (`cartografias`, fase 4, D9): no son metadatos del
 * dato, pero también se necesitan síncronas y antes de leer la URL. Su registro y sus lectores viven
 * en `lib/core/cartografias.ts`.
 *
 * No hay copias en código: sin bloque (el script de arranque falló y el catálogo aún no ha
 * llegado, o la BD no contesta) los lectores dicen «sin dato» y quien los usa degrada sin
 * inventar: no agrega (`lib/core/indicadores.ts`), no traduce alias, no reconoce la expresión
 * por defecto, no ofrece atajos. En el navegador, `app/providers.tsx` vuelve a pedir el bloque.
 * Puro, sin React ni BD.
 */
import type { Dimensiones } from "./claveIndicador";
import { cartografiasConFechaDe, registrarCartografias, type CartografiaConFecha } from "./cartografias";

/** Tipo de magnitud de una medida: si se suma, se promedia o no se combina. */
export type Magnitud = "extensiva" | "intensiva" | "indice";

/** Regla de agregación tal como la guarda la BD (`agregacion`, migración 161). */
export type ModoAgregacion = "suma" | "media_ponderada" | "no_agregable";

/** Cómo combinar un indicador al agregar territorios. Es la forma que reciben los llamantes. */
export type IndicadorAgg =
  | { modo: "suma" }
  /**
   * `pesoDim` acota QUÉ EXPRESIÓN del peso sirve. Un «% del PIB» se pondera por
   * el PIB TOTAL, no por el PIB per cápita — y le da igual la moneda, porque un
   * peso en una media ponderada es invariante de escala: Σ(pct·pib)/Σpib no
   * cambia si se multiplica todo `pib` por una constante. Basta con que el peso
   * sea consistente DENTRO de una agregación, y lo es, porque todos sus
   * miembros vienen de un nivel y por tanto de una sola moneda.
   */
  | { modo: "media_ponderada"; peso: string; pesoDim?: Dimensiones }
  /** Magnitud que NO tiene sentido combinar (números índice): se omite del agregado. */
  | { modo: "no_agregable" };

/** La regla de lo que no se combina, y de todo lo que no tiene regla: nunca se suma por defecto. */
export const NO_AGREGABLE: IndicadorAgg = Object.freeze({ modo: "no_agregable" });

/**
 * Una regla de agregación de la BD. Los campos vacíos no viajan: sin `pesoDimensiones` es
 * `{}` y sin `pesoHereda` es `[]`.
 */
export type ReglaAgregacion = {
  agregacion: ModoAgregacion;
  /** El peso de la media ponderada (`peso_indicador`). Solo con `media_ponderada`. */
  pesoIndicador?: string;
  /** La expresión del peso (`peso_dimensiones`). */
  pesoDimensiones?: Dimensiones;
  /** Ejes de la expresión pedida que se copian a la del peso (`peso_hereda`). */
  pesoHereda?: readonly string[];
};

/** Lo que el catálogo dice de un indicador. Solo viaja lo que tiene valor. */
export type MetaIndicador = {
  magnitud?: Magnitud;
  regla?: ReglaAgregacion;
  /** `indicador.expresion_defecto`. `null` = el eje tiene que estar ausente. */
  expresionDefecto?: Readonly<Record<string, string | null>>;
  /** `indicador.orden_destacado` (163): los indicadores que se ofrecen primero. */
  ordenDestacado?: number;
};

/** Regla o magnitud que implica un valor de eje (`dimension_valor`, 161). */
export type MetaValorEje = {
  eje: string;
  valor: string;
  /** `dimension.orden` del eje: desempata entre dos ejes pedidos que declaren regla. */
  ordenEje: number;
  magnitud?: Magnitud;
  regla?: ReglaAgregacion;
};

/** Regla de un indicador en las expresiones que contienen `cuando` (`regla_agregacion_expresion`). */
export type ReglaExpresion = {
  indicador: string;
  cuando: Dimensiones;
  orden: number;
  regla: ReglaAgregacion;
};

/** Un código retirado y la expresión del código vivo a la que equivale (`indicador_alias`). */
export type AliasIndicador = { codigo: string; dimensiones: Dimensiones };

/** Una expresión destacada de un indicador, el atajo del selector (`expresion_destacada`, 163). */
export type ExpresionDestacada = {
  id: string;
  indicador: string;
  dimensiones: Dimensiones;
  rotulo: string;
  ayuda: string;
  orden: number;
};

/** El bloque `meta` que sirve `/api/indicadores`. */
export type MetaDato = {
  /** El bloque trae las reglas de agregación (BD en la 161 o posterior). Sin ellas no se agrega nada. */
  reglasEnBd: boolean;
  /** Por código. Solo los indicadores con algo que decir. */
  indicadores: Readonly<Record<string, MetaIndicador>>;
  ejes: readonly MetaValorEje[];
  expresiones: readonly ReglaExpresion[];
  alias: Readonly<Record<string, AliasIndicador>>;
  /** `null` = la BD no tiene la tabla (antes de la 163): no hay atajos. */
  destacadas: readonly ExpresionDestacada[] | null;
  /**
   * Las cartografías con fecha y con lindes (`lib/core/cartografias.ts`, fase 4, D9): viajan en este
   * bloque porque es lo que el navegador tiene antes de hidratar. Sin el campo (un bloque anterior a
   * D9, o uno escrito a mano en un test), el registro de cartografías no se toca.
   */
  cartografias?: readonly CartografiaConFecha[];
};

/** El registro sin nada: lo que hay antes de leer la BD, y la instantánea del servidor. */
export const META_VACIO: MetaDato = Object.freeze({
  reglasEnBd: false,
  indicadores: {},
  ejes: [],
  expresiones: [],
  alias: {},
  destacadas: null,
});

// ── Validación del bloque ───────────────────────────────────────────────────
// Llega de la red o de un global: se comprueba la forma y se descarta lo que no la tenga,
// pieza a pieza. Una entrada mal formada no tumba el resto.

/** Los tipos de magnitud, en el orden en que se ofrecen (los `CHECK` de la migración 161). */
export const MAGNITUDES_LISTA = ["extensiva", "intensiva", "indice"] as const satisfies readonly Magnitud[];
/** Las reglas de agregación, en el orden en que se ofrecen (los `CHECK` de la migración 161). */
export const MODOS_LISTA = ["suma", "media_ponderada", "no_agregable"] as const satisfies readonly ModoAgregacion[];

const MAGNITUDES: ReadonlySet<string> = new Set<Magnitud>(MAGNITUDES_LISTA);
const MODOS: ReadonlySet<string> = new Set<ModoAgregacion>(MODOS_LISTA);

const esObjeto = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const esTexto = (x: unknown): x is string => typeof x === "string" && x !== "";

function textos(x: unknown): Record<string, string> | null {
  if (!esObjeto(x)) return null;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(x)) {
    if (typeof v !== "string") return null;
    out[k] = v;
  }
  return out;
}

function magnitudDe(x: unknown): Magnitud | undefined {
  return typeof x === "string" && MAGNITUDES.has(x) ? (x as Magnitud) : undefined;
}

/**
 * Una regla bien formada o nada. Acepta los nombres de la BD (`peso_indicador`) y los del
 * bloque (`pesoIndicador`), para que el lector de servidor y el cliente compartan la
 * validación. Una media ponderada sin peso no es una regla: no se adivina.
 */
export function reglaDe(x: unknown): ReglaAgregacion | undefined {
  if (!esObjeto(x)) return undefined;
  const agregacion = x.agregacion;
  if (typeof agregacion !== "string" || !MODOS.has(agregacion)) return undefined;
  if (agregacion !== "media_ponderada") return { agregacion: agregacion as ModoAgregacion };
  const peso = x.pesoIndicador ?? x.peso_indicador;
  if (!esTexto(peso)) return undefined;
  const dims = textos(x.pesoDimensiones ?? x.peso_dimensiones) ?? {};
  const heredaCrudo = x.pesoHereda ?? x.peso_hereda;
  const hereda = Array.isArray(heredaCrudo) ? heredaCrudo.filter(esTexto) : [];
  return {
    agregacion: "media_ponderada",
    pesoIndicador: peso,
    ...(Object.keys(dims).length ? { pesoDimensiones: dims } : {}),
    ...(hereda.length ? { pesoHereda: hereda } : {}),
  };
}

function expresionDefectoValida(x: unknown): Record<string, string | null> | undefined {
  if (!esObjeto(x)) return undefined;
  const out: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(x)) {
    if (typeof v !== "string" && v !== null) return undefined;
    out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

function metaIndicadorDe(x: unknown): MetaIndicador | undefined {
  if (!esObjeto(x)) return undefined;
  const magnitud = magnitudDe(x.magnitud);
  const regla = reglaDe(x.regla);
  const expresionDefecto = expresionDefectoValida(x.expresionDefecto);
  const orden = x.ordenDestacado;
  const m: MetaIndicador = {
    ...(magnitud ? { magnitud } : {}),
    ...(regla ? { regla } : {}),
    ...(expresionDefecto ? { expresionDefecto } : {}),
    ...(Number.isInteger(orden) ? { ordenDestacado: orden as number } : {}),
  };
  return Object.keys(m).length ? m : undefined;
}

function lista<T>(x: unknown, de: (e: unknown) => T | undefined): T[] {
  if (!Array.isArray(x)) return [];
  const out: T[] = [];
  for (const e of x) {
    const v = de(e);
    if (v !== undefined) out.push(v);
  }
  return out;
}

function valorEjeDe(x: unknown): MetaValorEje | undefined {
  if (!esObjeto(x) || !esTexto(x.eje) || !esTexto(x.valor)) return undefined;
  const magnitud = magnitudDe(x.magnitud);
  const regla = reglaDe(x.regla);
  if (!magnitud && !regla) return undefined;
  return {
    eje: x.eje,
    valor: x.valor,
    ordenEje: typeof x.ordenEje === "number" ? x.ordenEje : 0,
    ...(magnitud ? { magnitud } : {}),
    ...(regla ? { regla } : {}),
  };
}

function reglaExpresionDe(x: unknown): ReglaExpresion | undefined {
  if (!esObjeto(x) || !esTexto(x.indicador)) return undefined;
  const cuando = textos(x.cuando);
  const regla = reglaDe(x.regla);
  // Un `cuando` vacío casaría con todo: sería una regla por indicador disfrazada.
  if (!cuando || !Object.keys(cuando).length || !regla) return undefined;
  return { indicador: x.indicador, cuando, orden: typeof x.orden === "number" ? x.orden : 0, regla };
}

function destacadaDe(x: unknown): ExpresionDestacada | undefined {
  if (!esObjeto(x) || !esTexto(x.id) || !esTexto(x.indicador)) return undefined;
  const dimensiones = textos(x.dimensiones);
  if (!dimensiones || !Object.keys(dimensiones).length) return undefined;
  return {
    id: x.id,
    indicador: x.indicador,
    dimensiones,
    rotulo: typeof x.rotulo === "string" ? x.rotulo : "",
    ayuda: typeof x.ayuda === "string" ? x.ayuda : "",
    orden: typeof x.orden === "number" ? x.orden : 0,
  };
}

/**
 * El bloque `meta` validado, o `null` si no lo es (no es un objeto, o le falta `indicadores`).
 * Las entradas sueltas mal formadas se descartan.
 */
export function metaDatoDe(x: unknown): MetaDato | null {
  if (!esObjeto(x) || !esObjeto(x.indicadores)) return null;
  const indicadores: Record<string, MetaIndicador> = {};
  for (const [codigo, v] of Object.entries(x.indicadores)) {
    const m = metaIndicadorDe(v);
    if (m) indicadores[codigo] = m;
  }
  const alias: Record<string, AliasIndicador> = {};
  if (esObjeto(x.alias)) {
    for (const [viejo, v] of Object.entries(x.alias)) {
      const dims = esObjeto(v) ? textos(v.dimensiones) : null;
      if (esObjeto(v) && esTexto(v.codigo) && dims) alias[viejo] = { codigo: v.codigo, dimensiones: dims };
    }
  }
  const cartografias = cartografiasConFechaDe(x.cartografias);
  return {
    // Primero: es lo pequeño y lo que se lee antes (y así el principio del script de arranque, que es lo
    // que guarda la red de paridad de un cuerpo que no es JSON, dice que la lleva).
    ...(cartografias !== null ? { cartografias } : {}),
    reglasEnBd: x.reglasEnBd === true,
    indicadores,
    ejes: lista(x.ejes, valorEjeDe),
    expresiones: lista(x.expresiones, reglaExpresionDe),
    alias,
    destacadas: Array.isArray(x.destacadas) ? lista(x.destacadas, destacadaDe) : null,
  };
}

// ── El registro ─────────────────────────────────────────────────────────────

let actual: MetaDato = META_VACIO;
let registrado = false;
let serializado = "";
let version = 0;
let porExpresion = new Map<string, readonly ReglaExpresion[]>();
let porValorEje = new Map<string, MetaValorEje>();
const oyentes = new Set<() => void>();

const claveValorEje = (eje: string, valor: string) => `${eje}\u0000${valor}`;

/**
 * Pone el bloque a disposición de los lectores y avisa a quien esté pintando. El mismo bloque
 * dos veces (el script de arranque y luego el catálogo completo) no cuenta como cambio.
 */
export function registrarMetaDato(meta: MetaDato): void {
  // Antes de mirar si el bloque es el mismo: la lista de cartografías tiene su propio registro, que
  // puede faltar con el mismo bloque (un script de arranque de antes de D9, de la caché).
  if (meta.cartografias !== undefined) registrarCartografias(meta.cartografias);
  const s = JSON.stringify(meta);
  if (registrado && s === serializado) return;
  actual = meta;
  registrado = true;
  serializado = s;
  const expr = new Map<string, ReglaExpresion[]>();
  for (const r of meta.expresiones) {
    const l = expr.get(r.indicador) ?? [];
    l.push(r);
    expr.set(r.indicador, l);
  }
  for (const l of expr.values()) l.sort((a, b) => a.orden - b.orden);
  porExpresion = expr;
  porValorEje = new Map(meta.ejes.map((e) => [claveValorEje(e.eje, e.valor), e]));
  version += 1;
  oyentes.forEach((o) => o());
}

/** ¿Se ha registrado algún bloque? Sin él, todo lector devuelve «sin dato». */
export function metaDatoRegistrado(): boolean {
  return registrado;
}

/** Para `useSyncExternalStore`: el bloque puede llegar después del primer pintado. */
export function suscribirMetaDato(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}
export const versionMetaDato = () => version;

/** El bloque registrado (o `META_VACIO`). Es lo que sirve `/api/indicadores?meta=1`. */
export function metaDatoActual(): MetaDato {
  return actual;
}

/** Vacía el registro. Solo para tests. */
export function vaciarMetaDato(): void {
  actual = META_VACIO;
  registrado = false;
  serializado = "";
  porExpresion = new Map();
  porValorEje = new Map();
  version += 1;
  oyentes.forEach((o) => o());
}

// ── Lectores ────────────────────────────────────────────────────────────────
// `hasOwn` y no el índice a secas: el código llega de una URL o de un payload, y
// `constructor` o `toString` casarían con lo que el objeto hereda del prototipo.

/** ¿La BD tiene las columnas de la regla? Falso con el registro vacío. */
export function reglasEnBd(): boolean {
  return actual.reglasEnBd;
}

export function metaIndicador(codigo: string): MetaIndicador | undefined {
  return Object.hasOwn(actual.indicadores, codigo) ? actual.indicadores[codigo] : undefined;
}

/** La regla del indicador en la BD, sin mirar ejes ni expresiones. */
export function reglaIndicador(codigo: string): ReglaAgregacion | undefined {
  return metaIndicador(codigo)?.regla;
}

/** El tipo de magnitud del indicador en la BD, sin mirar ejes. */
export function magnitudIndicador(codigo: string): Magnitud | undefined {
  return metaIndicador(codigo)?.magnitud;
}

/** Lo que implica un valor de eje (`normalizacion=per_capita`, `moneda=LCU`…), si implica algo. */
export function metaValorEje(eje: string, valor: string): MetaValorEje | undefined {
  return porValorEje.get(claveValorEje(eje, valor));
}

/** Las reglas por expresión del indicador, por `orden`. */
export function reglasPorExpresion(codigo: string): readonly ReglaExpresion[] {
  return porExpresion.get(codigo) ?? [];
}

/** El alias registrado de un código retirado. */
export function aliasRegistrado(codigo: string): AliasIndicador | undefined {
  return Object.hasOwn(actual.alias, codigo) ? actual.alias[codigo] : undefined;
}

/**
 * Traduce un código retirado (`indicadores.indicador_alias`: la unificación del PIB en la 088
 * y la 137, los códigos planos del WDI en la 098, la población histórica en la 138) a (código
 * vivo, expresión). Identidad si no es alias.
 *
 * Ningún código se renombra: viajan en escenarios guardados y en enlaces compartidos que no se
 * pueden enumerar, así que se TRADUCEN, para siempre. Una migración que retire un código no
 * toca la app.
 *
 * NUNCA pisa unas dimensiones explícitas: si quien llama ya sabe qué expresión quiere, manda
 * él. Solo rellena el hueco que dejó el código viejo.
 */
export function resolverAlias(
  codigo: string,
  dims?: Dimensiones | null,
): { codigo: string; dimensiones: Dimensiones | null } {
  const a = aliasRegistrado(codigo);
  if (!a) return { codigo, dimensiones: dims ?? null };
  return { codigo: a.codigo, dimensiones: dims && Object.keys(dims).length ? dims : a.dimensiones };
}

/** ¿Este código es uno de los retirados? */
export function esAlias(codigo: string): boolean {
  return aliasRegistrado(codigo) !== undefined;
}

/** La expresión por defecto registrada de un indicador (`null` en un eje = ausente). */
export function expresionDefectoRegistrada(
  codigo: string,
): Readonly<Record<string, string | null>> | undefined {
  return metaIndicador(codigo)?.expresionDefecto;
}

/** Las expresiones destacadas, o `null` si la BD aún no las tiene (antes de la 163). */
export function destacadasRegistradas(): readonly ExpresionDestacada[] | null {
  return actual.destacadas;
}

/** Puesto del indicador entre los que se ofrecen primero, o `null` si no es de ellos. */
export function ordenDestacado(codigo: string): number | null {
  return metaIndicador(codigo)?.ordenDestacado ?? null;
}

/**
 * La regla de la BD en la forma que reciben los llamantes (`{modo, peso, pesoDim?}`), para la
 * expresión pedida `dims`: los ejes de `pesoHereda` presentes en ella se copian a la expresión
 * del peso (un % del PIB trimestral se pondera por el PIB del mismo trimestre). Sin expresión
 * del peso no hay `pesoDim`.
 */
export function aIndicadorAgg(regla: ReglaAgregacion, dims?: Dimensiones | null): IndicadorAgg {
  if (regla.agregacion === "suma") return { modo: "suma" };
  // Una media ponderada sin peso no llega aquí (`reglaDe` la descarta); si llegara, nunca suma.
  if (regla.agregacion !== "media_ponderada" || !regla.pesoIndicador) return NO_AGREGABLE;
  const pesoDim: Record<string, string> = { ...(regla.pesoDimensiones ?? {}) };
  for (const eje of regla.pesoHereda ?? []) {
    const v = dims?.[eje];
    if (v !== undefined) pesoDim[eje] = v;
  }
  return Object.keys(pesoDim).length
    ? { modo: "media_ponderada", peso: regla.pesoIndicador, pesoDim }
    : { modo: "media_ponderada", peso: regla.pesoIndicador };
}

// ── Arranque en el navegador ────────────────────────────────────────────────

declare global {
  // Lo deja el script de arranque `/api/indicadores?meta=js` antes de que cargue el bundle.
  var __DATAMAPS_META__: unknown;
}

/**
 * Adopta el bloque que dejó el script de arranque, si lo hay y está bien formado. Se llama al
 * cargar el módulo; si el script falló o no ha llegado, el registro sigue vacío (nada se
 * agrega) hasta que llegue el bloque por `?meta=1` o con el catálogo.
 */
export function adoptarMetaGlobal(): boolean {
  const meta = metaDatoDe(globalThis.__DATAMAPS_META__);
  if (!meta) return false;
  registrarMetaDato(meta);
  return true;
}

adoptarMetaGlobal();
