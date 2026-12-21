// ─────────────────────────────────────────────────────────────────────────────
// Procedencia del dato: OBSERVADO vs RECONSTRUIDO de abajo a arriba.
//
// Cuando una ubicación no tiene dato propio de algo pero sus ubicaciones
// inferiores sí, el valor se agrega desde ellas ("autocompletado de abajo a
// arriba"). Ese valor es legítimo pero NO es una observación: hay que poder
// distinguirlo en pantalla y saber de dónde salió y con cuánta cobertura.
//
// Eje ORTOGONAL a `lib/core/origen.ts`. `Origen` (real|swing|edit|derivada)
// describe la manipulación de ESCENARIO; esto describe de qué NIVEL viene el
// dato. Un valor puede ser las dos cosas a la vez (un PIB reconstruido desde las
// provincias dentro de una simulación que lo edita), así que no se mezclan.
//
// Regla invariante en toda la cadena: **el dato directo gana**. Solo se
// reconstruye la ubicación que no tiene observación propia; así nunca se suma un
// padre con sus hijos (doble conteo).
// ─────────────────────────────────────────────────────────────────────────────

import { t, type ClaveI18n, type Locale } from "@/lib/i18n";
import { conPorcentaje, formatearFijo, formatearPorcentaje } from "@/lib/i18n/formato";

/** Detalle de un valor agregado desde las ubicaciones de un nivel inferior. */
export interface Reconstruido {
  /**
   * Nivel del que se agregó el valor ("provincia", "municipio"…), o `null` cuando los
   * miembros MEZCLAN niveles: un ámbito con una CCAA y dos municipios se reconstruye
   * igual, pero decir «desde 3 provincias» sería mentira. El texto cae entonces a
   * «ubicaciones», que es lo único cierto.
   */
  nivelOrigen: string | null;
  /** Ubicaciones hijas que aportaron dato. */
  nHijos: number;
  /** Ubicaciones hijas que existen (con dato o sin él). */
  nHijosTotal: number;
  /**
   * Σpeso(hijos con dato) / Σpeso(todos los hijos), cuando la agregación es una
   * media ponderada y se conoce el peso. Mide mejor la cobertura real que el
   * recuento: 2 de 5 provincias pueden ser el 80 % de la población.
   */
  coberturaPeso?: number;
}

/**
 * Un valor que NO se pudo componer porque la licencia de alguna de sus piezas no
 * permite obras derivadas (`derivable` no es `true`; Bloque 5). Es distinto de «no
 * hay dato»: el dato existe, y decirlo permite que Tabla, Inspector, grupos y
 * fusiones expliquen el hueco en vez de dejarlo mudo.
 */
export interface Bloqueado {
  motivo: "licencia";
  flag: "derivable";
  /** Serie o fuente que lo impide, si se conoce (código de fuente). */
  fuente?: string | null;
}

/**
 * Un valor REPARTIDO a las fronteras de la época (migración 143): la fuente publica
 * el dato por país ACTUAL y la ingesta lo reparte a cada polity histórica en
 * proporción a un peso (hoy el área solapada). No es una observación del agente de
 * la época, igual que un reconstruido no lo es de su nivel: comparte trama y regla
 * «lo observado gana». Sale de `indicadores.observacion_reparto`.
 */
export interface Repartido {
  /** Con qué se calcularon los pesos: área solapada, otra serie, pesos declarados o varios. */
  metodo: "area" | "proxy" | "manual" | "mixto";
  /** Fracción 0..1 del territorio de la polity cubierta por orígenes CON dato. */
  cobertura: number;
  /** Países actuales que aportan al valor. */
  nOrigenes: number;
  /**
   * Desglose por origen (opcional: no hace falta para pintar, sí para la ficha). `metodo`
   * es el de ESE origen (`area`, `proxy`, `manual`): con `mixto` dice cuál fue cuál.
   */
  origenes?: { entidadId: number; codigo: string; nombre?: string; peso: number; valor?: number; metodo?: string }[];
  /**
   * El proxy que intervino (`observacion_reparto.proxy`, migración 149): la serie en cuya
   * proporción se repartió en vez de por área. Ausente = ninguno (o una BD sin la 149).
   */
  proxy?: ProxyReparto;
}

/** Qué serie sirvió de proxy en un reparto (`observacion_reparto.proxy`, 149). */
export interface ProxyReparto {
  /** Clave del catálogo de la ingesta (`hist_reparto_proxies.csv`). */
  clave: string;
  /** Lo que enseña la ficha: «población de 2014 (Eurostat)». */
  rotulo: string;
  /** La regla del periodo del proxy tal como la declara el catálogo (`fijo:2014`, `cercano:3`). */
  periodo?: string;
  /** Fuente del proxy (`raw_sources.source_id`). */
  sourceId?: string;
  /**
   * Piezas del proxy sin dato que la ingesta estimó para poder repartir (Baleares y
   * Canarias en la población de Eurostat por provincia) y cómo (`densidad_media`).
   */
  imputacion?: { metodo: string; piezas: string[] };
}

const esTexto = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";

/**
 * `observacion_reparto.proxy` (jsonb) → `ProxyReparto`, tolerante: lo que no sea un
 * objeto con `clave` y `rotulo` no es un proxy que se pueda contar (`undefined`), y los
 * campos opcionales mal formados se ignoran en vez de inventarse. Una BD sin la 149 da
 * `null` y cae aquí igual.
 */
export function leerProxyReparto(json: unknown): ProxyReparto | undefined {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return undefined;
  const o = json as Record<string, unknown>;
  if (!esTexto(o.rotulo) || !esTexto(o.clave)) return undefined;
  const out: ProxyReparto = { clave: o.clave.trim(), rotulo: o.rotulo.trim() };
  if (esTexto(o.periodo)) out.periodo = o.periodo.trim();
  if (esTexto(o.source_id)) out.sourceId = o.source_id.trim();
  const imp = o.imputacion as Record<string, unknown> | null | undefined;
  if (typeof imp === "object" && imp !== null && Array.isArray(imp.piezas)) {
    const piezas = imp.piezas.filter(esTexto);
    if (piezas.length > 0) out.imputacion = { metodo: esTexto(imp.metodo) ? imp.metodo : "", piezas };
  }
  return out;
}

/** Una pieza del escenario cuyo dato se aproximó por proxy (`lib/core/aproximacion.ts`). */
export interface PiezaAproximada {
  /** La pieza movida (una comunidad, una provincia). */
  miembro: { nivel: string; codigo: string };
  nombre?: string;
  /** Fracción 0..1 del dato del ORIGEN que se le atribuye (su peso por el proxy). */
  cuota: number;
  /** −1 = sale de esta ubicación; +1 = entra en ella. */
  signo: 1 | -1;
  /** El país del que sale la pieza, cuyo dato se prorratea. */
  origen: { codigo: string; nombre?: string };
}

/**
 * Un valor APROXIMADO en el escenario: una pieza que cambia de país no tiene el
 * indicador a su nivel (el PIB del FMI solo es por país), y se le atribuye la parte del
 * dato de su país de origen que le toca por otra serie que sí lo tiene (el PIB regional
 * de Eurostat). Es el reparto por proxy de la migración 149 hecho en el cliente: no es
 * una observación ni de esta ubicación ni de ninguna, y lo dice. Existe solo en el
 * escenario; sin reasignaciones no aparece nunca.
 */
export interface Aproximado {
  /** La serie con que se prorrateó y el año que se usó. */
  proxy: { clave: string; rotulo: string; anio: number | null; sourceId: string };
  piezas: PiezaAproximada[];
}

/**
 * HEREDADO (fase 6, H5): la unidad no tiene valor propio y toma el de la unidad que la contiene
 * (la regla `heredar` de una medida categórica, `lib/core/agregacion.ts`). `de` es la clave de
 * esa unidad. No es una derivación territorial (no se suma ni se reparte nada): el mapa lo marca
 * con el tinte y el contorno discontinuo de `MarcaHeredados` (`lib/core/categoria.ts`).
 */
export interface Heredado {
  de: string;
}

export type Procedencia =
  | { tipo: "observado" }
  | ({ tipo: "reconstruido" } & Reconstruido)
  | ({ tipo: "repartido" } & Repartido)
  | ({ tipo: "aproximado" } & Aproximado)
  | ({ tipo: "bloqueado" } & Bloqueado)
  | ({ tipo: "heredado" } & Heredado);

/** Identidad estable para el caso común (no invalida memos). */
export const OBSERVADO: Procedencia = { tipo: "observado" };

export function reconstruido(r: Reconstruido): Procedencia {
  return { tipo: "reconstruido", ...r };
}

export function esReconstruido(p: Procedencia | null | undefined): p is { tipo: "reconstruido" } & Reconstruido {
  return p?.tipo === "reconstruido";
}

export function esRepartido(p: Procedencia | null | undefined): p is { tipo: "repartido" } & Repartido {
  return p?.tipo === "repartido";
}

export function esAproximado(p: Procedencia | null | undefined): p is { tipo: "aproximado" } & Aproximado {
  return p?.tipo === "aproximado";
}

export function aproximado(a: Aproximado): Procedencia {
  return { tipo: "aproximado", ...a };
}

export function heredado(de: string): Procedencia {
  return { tipo: "heredado", de };
}

export function esHeredado(p: Procedencia | null | undefined): p is { tipo: "heredado" } & Heredado {
  return p?.tipo === "heredado";
}

/**
 * ¿El valor es una derivación TERRITORIAL (agregado desde abajo, repartido desde
 * otras fronteras o aproximado en el escenario) y no una observación de esta
 * ubicación? Es lo que decide la trama del mapa, el «≈» de la tabla y la regla «lo
 * observado gana». El TEXTO de cada caso sale de `describirProcedencia` /
 * `rotuloProcedencia`, que sí los distinguen.
 */
export function esDerivadoTerritorial(
  p: Procedencia | null | undefined,
): p is
  | ({ tipo: "reconstruido" } & Reconstruido)
  | ({ tipo: "repartido" } & Repartido)
  | ({ tipo: "aproximado" } & Aproximado) {
  return esReconstruido(p) || esRepartido(p) || esAproximado(p);
}

export function bloqueado(b: Omit<Bloqueado, "motivo" | "flag"> = {}): Procedencia {
  return { tipo: "bloqueado", motivo: "licencia", flag: "derivable", ...b };
}

export function esBloqueado(p: Procedencia | null | undefined): p is { tipo: "bloqueado" } & Bloqueado {
  return p?.tipo === "bloqueado";
}

/** Texto único del hueco por licencia (Tabla, Inspector, fusión, grupo). */
export function bloqueadoLabel(locale: Locale = "es"): string {
  return t("nucleo.procedencia.bloqueadoLabel", undefined, locale);
}

export function describirBloqueo(p: Procedencia | null | undefined, locale: Locale = "es"): string | undefined {
  if (!esBloqueado(p)) return undefined;
  return p.fuente
    ? t("nucleo.procedencia.bloqueoFuente", { fuente: p.fuente }, locale)
    : t("nucleo.procedencia.bloqueo", undefined, locale);
}

/** Cobertura 0..1 del valor: la ponderada si se conoce, si no la de recuento. */
export function cobertura(p: Procedencia | null | undefined): number | null {
  if (esRepartido(p)) return p.cobertura;
  if (!esReconstruido(p)) return null;
  if (p.coberturaPeso != null) return p.coberturaPeso;
  return p.nHijosTotal > 0 ? p.nHijos / p.nHijosTotal : null;
}

/**
 * El plural de un nivel para el texto, tal como lo nombra la jerarquía (`etiquetaServidaDeNivel`, en
 * minúscula dentro de la frase): quien enseña el texto la tiene y lo pasa (fase 3, C9c, NIV-74). Sin
 * ella, o para un nivel que la jerarquía no nombra (la nación entera, las mesas electorales), la tabla
 * de abajo; y si tampoco, la clave.
 */
export type EtiquetaPluralDeNivel = (nivel: string) => string | null;

/** Plural del nivel para el texto (los niveles reales del catálogo `geo.nivel`): el respaldo. */
const NIVEL_PLURAL: Record<string, ClaveI18n> = {
  nacion: "nucleo.procedencia.niveles.naciones",
  nacional: "nucleo.procedencia.niveles.naciones",
  pais: "nucleo.procedencia.niveles.paises",
  ccaa: "nucleo.procedencia.niveles.ccaa",
  provincia: "nucleo.procedencia.niveles.provincias",
  municipio: "nucleo.procedencia.niveles.municipios",
  seccion: "nucleo.procedencia.niveles.secciones",
  mesa: "nucleo.procedencia.niveles.mesas",
};

function plural(nivel: string | null, locale: Locale, servida?: EtiquetaPluralDeNivel): string {
  // Sin nivel común (miembros de niveles distintos) sólo cabe el término genérico.
  if (nivel === null) return t("nucleo.procedencia.niveles.ubicaciones", undefined, locale);
  const suya = servida?.(nivel);
  if (suya) return suya.toLocaleLowerCase(locale);
  const clave = NIVEL_PLURAL[nivel];
  return clave ? t(clave, undefined, locale) : nivel;
}

/**
 * Texto legible de la procedencia — punto ÚNICO del que salen los tooltips de
 * Inspector, Tabla, mapa y grupo, para que todas las superficies digan lo mismo.
 */
export function describirProcedencia(
  p: Procedencia | null | undefined,
  locale: Locale = "es",
  etiquetaPlural?: EtiquetaPluralDeNivel,
): string | undefined {
  if (esBloqueado(p)) return describirBloqueo(p, locale);
  if (esRepartido(p)) return describirReparto(p, locale);
  if (esAproximado(p)) return describirAproximado(p, locale);
  if (!esReconstruido(p)) return undefined;
  const partes = [
    t(
      "nucleo.procedencia.reconstruido",
      { n: p.nHijos, total: p.nHijosTotal, niveles: plural(p.nivelOrigen, locale, etiquetaPlural) },
      locale,
    ),
  ];
  if (p.coberturaPeso != null) {
    const pct = conPorcentaje(formatearFijo(p.coberturaPeso * 100, 0, locale), locale);
    partes.push(t("nucleo.procedencia.coberturaPeso", { pct }, locale));
  }
  partes.push(t("nucleo.procedencia.sinNivelPropio", undefined, locale));
  return partes.join(" · ");
}

/** Arranque de la frase según cómo se calcularon los pesos. */
const REPARTO_POR_METODO: Record<Repartido["metodo"], ClaveI18n> = {
  area: "nucleo.procedencia.arranque.area",
  proxy: "nucleo.procedencia.arranque.proxy",
  manual: "nucleo.procedencia.arranque.manual",
  mixto: "nucleo.procedencia.arranque.mixto",
};

/**
 * «Repartido por área desde 2 países actuales (fronteras de hoy) · cubre el 97 % de
 * su territorio». Sin nombres: los orígenes pueden faltar en el payload y un nombre
 * inventado sería peor que un recuento.
 */
function describirReparto(p: Repartido, locale: Locale): string {
  const arranque =
    arranqueReparto(p, locale) ??
    t(REPARTO_POR_METODO[p.metodo] ?? "nucleo.procedencia.arranque.generico", undefined, locale);
  const base = t("nucleo.procedencia.desdeOrigenes", { arranque, count: p.nOrigenes }, locale);
  const imputadas = textoImputacion(p.proxy, locale);
  const partes = [imputadas ? t("nucleo.procedencia.conImputadas", { base, imputadas }, locale) : base];
  if (Number.isFinite(p.cobertura)) {
    const pct = conPorcentaje(String(Math.round(p.cobertura * 100)), locale);
    partes.push(t("nucleo.procedencia.cubre", { pct }, locale));
  }
  return partes.join(" · ");
}

/**
 * «Repartido por población de 2014 (Eurostat)» cuando se sabe el proxy (149). Con
 * `mixto`, unos orígenes fueron por el proxy y otros por área: se dicen los dos. Sin
 * proxy (o con otro método) `undefined`, y manda `REPARTO_POR_METODO`.
 */
export function arranqueReparto(p: Pick<Repartido, "metodo" | "proxy">, locale: Locale = "es"): string | undefined {
  if (!p.proxy) return undefined;
  if (p.metodo === "proxy") return t("nucleo.procedencia.arranque.porProxy", { proxy: p.proxy.rotulo }, locale);
  if (p.metodo === "mixto") return t("nucleo.procedencia.arranque.porProxyYArea", { proxy: p.proxy.rotulo }, locale);
  return undefined;
}

/**
 * «3 provincias estimadas por densidad media». Las piezas de la ingesta hoy solo son
 * provincias (`NIVELES_PIEZA`). Un método desconocido se dice sin el «por»: «estimadas».
 */
function textoImputacion(proxy: ProxyReparto | undefined, locale: Locale): string | undefined {
  const n = proxy?.imputacion?.piezas.length ?? 0;
  if (!proxy?.imputacion || n === 0) return undefined;
  return t(
    proxy.imputacion.metodo === "densidad_media"
      ? "nucleo.procedencia.imputadasDensidad"
      : "nucleo.procedencia.imputadas",
    { count: n },
    locale,
  );
}

/**
 * «Aproximado en este escenario: Cataluña ≈ 19,0 % de España por PIB regional de 2020
 * (Eurostat)». El «≈» de la insignia y la tabla lo ponen ellas, como en el repartido.
 */
function describirAproximado(p: Aproximado, locale: Locale): string {
  const piezas = p.piezas.map((x) =>
    t(
      "nucleo.procedencia.piezaAproximada",
      {
        nombre: x.nombre ?? x.miembro.codigo,
        pct: formatearPorcentaje(x.cuota, locale),
        origen: x.origen.nombre ?? x.origen.codigo,
      },
      locale,
    ),
  );
  return t("nucleo.procedencia.aproximado", { piezas: piezas.join(", "), proxy: p.proxy.rotulo }, locale);
}

/** Etiquetas cortas para insignias: reconstruido, repartido a las fronteras de la época
 *  (migración 143) y aproximado por proxy en el escenario. */
export function etiquetasProcedencia(locale: Locale = "es"): { reconstruido: string; repartido: string; aproximado: string } {
  return {
    reconstruido: t("nucleo.procedencia.labelReconstruido", undefined, locale),
    repartido: t("nucleo.procedencia.labelRepartido", undefined, locale),
    aproximado: t("nucleo.procedencia.labelAproximado", undefined, locale),
  };
}

/** @deprecated usa etiquetasProcedencia(locale).reconstruido */
export const PROCEDENCIA_LABEL = etiquetasProcedencia("es").reconstruido;
/** @deprecated usa etiquetasProcedencia(locale).repartido */
export const PROCEDENCIA_LABEL_REPARTIDO = etiquetasProcedencia("es").repartido;
/** @deprecated usa etiquetasProcedencia(locale).aproximado */
export const PROCEDENCIA_LABEL_APROXIMADO = etiquetasProcedencia("es").aproximado;

/** Rótulo corto de una procedencia derivada («Reconstruido» / «Repartido» / «Aproximado»). */
export function rotuloProcedencia(p: Procedencia | null | undefined, locale: Locale = "es"): string | undefined {
  if (esRepartido(p)) return t("nucleo.procedencia.labelRepartido", undefined, locale);
  if (esAproximado(p)) return t("nucleo.procedencia.labelAproximado", undefined, locale);
  if (esReconstruido(p)) return t("nucleo.procedencia.labelReconstruido", undefined, locale);
  return undefined;
}

/**
 * Procedencia del agregado de varios miembros. Un agregado sintético (una CCAA
 * compuesta de provincias, un grupo de ubicaciones) SIEMPRE es reconstruido
 * respecto a su propio nivel.
 *
 * El `nivelOrigen` es el nivel de los miembros que se acaban de sumar, no el más
 * profundo de la cadena: es lo que literalmente se agregó, y cuadra con el
 * `nHijos de nHijosTotal` del mismo escalón. Si esos miembros venían a su vez
 * reconstruidos, el usuario lo ve al bajar a ese nivel. Misma convención que el
 * rollup en SQL (`getObservacionesCompletadas`), para que ambos caminos digan lo
 * mismo.
 *
 * `nHijosTotal` cae al número de miembros vistos cuando el llamante no sabe
 * cuántos existen (es entonces una cobertura del 100 % de lo conocido, que es lo
 * honesto: no se puede afirmar que falte nada).
 *
 * Miembros REPARTIDOS (migración 143): el agregado sigue siendo `reconstruido`. Ya
 * cuenta como derivado territorial (trama, «≈»), y lo que se hizo en este escalón
 * es sumar miembros, no repartir; el reparto de cada uno se ve al mirar ese miembro.
 * Su cobertura entra en `coberturaPeso` vía `cobertura()` en `agregar()`.
 */
export function combinarProcedencia(ctx: {
  nivelMiembros: string | null;
  nHijos: number;
  nHijosTotal: number;
  coberturaPeso?: number;
}): Procedencia {
  return reconstruido({
    nivelOrigen: ctx.nivelMiembros,
    nHijos: ctx.nHijos,
    nHijosTotal: Math.max(ctx.nHijosTotal, ctx.nHijos),
    ...(ctx.coberturaPeso != null ? { coberturaPeso: ctx.coberturaPeso } : {}),
  });
}
