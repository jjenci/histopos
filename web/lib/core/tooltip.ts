// ─────────────────────────────────────────────────────────────────────────────
// Ficha de hover del mapa: QUÉ se cuenta de una ubicación al pasar por encima.
//
// Núcleo puro (sin React ni MapLibre) por la misma razón que `frontera.ts` o
// `grupos.ts`: la decisión de qué información merece estar en la ficha —y en qué
// orden— es de producto, se prueba sola y no depende de dónde esté el ratón.
//
// Dos niveles de detalle, siguiendo el patrón de Victoria 3 (ver
// `useTooltipFijable`): la ficha nace COMPACTA y sigue al cursor; si el usuario
// se queda quieto sobre la ubicación, se FIJA y despliega el detalle. `filas` es
// lo compacto, `extra` lo que se añade al fijarse — así el componente no decide
// contenido, solo si concatena o no.
//
// El valor del DATO ACTIVO llega ya resuelto (`dato`): quien pinta el mapa es
// quien sabe qué métrica está pintando, con qué periodo y edición. Aquí no se
// vuelve a resolver nada, para que la ficha no pueda contar algo distinto de lo
// que muestra el color.
// ─────────────────────────────────────────────────────────────────────────────

import { esCodigoDeInterpretacion } from "@/lib/core/asOf";
import { celdasDeFila, ranuraDeClave, type Fila } from "@/lib/core/fila";
import type { MetricTipo } from "@/lib/core/metrics";
import { comparar, formatCompareResult, type CompareResult } from "@/lib/core/compare";
import type { Procedencia } from "@/lib/core/procedencia";
import { describirProcedencia, esAproximado, esReconstruido, esRepartido, rotuloProcedencia } from "@/lib/core/procedencia";
import { codigoOficial } from "@/lib/core/ambito";
import { esClaveEntidad } from "@/lib/core/clave";
import { codigoDeFila } from "@/lib/core/identidadUbicacion";
import { textoVigenciaHist } from "@/lib/core/historico";
import { partirClaveEfectiva } from "@/lib/core/claveIndicador";
import { esRanura, formatearNumero, type TrazaFormula } from "@/lib/core/formula";
import { t, type ClaveI18n, type Locale } from "@/lib/i18n";
import { etiquetaUnidad } from "@/lib/i18n/catalogo";
import { conPorcentaje, formatearNumero as formatearNumeroIntl, formatearPorcentaje } from "@/lib/i18n/formato";

/** Milisegundos de hover quieto sobre la MISMA ubicación antes de fijar la ficha. */
export const RETARDO_FIJADO_MS = 650;

/** Margen de gracia al salir de la ubicación con la ficha fijada (ir hacia ella). */
export const GRACIA_CIERRE_MS = 260;

/** Separación entre el cursor y la esquina de la ficha. */
export const SEPARACION_CURSOR = 14;

export interface FilaFicha {
  label: string;
  valor: string;
  /** Color de la muestra (partido/bloque/dato) a la izquierda de la fila. */
  color?: string;
  /** Segunda línea en pequeño (procedencia, desglose…). */
  nota?: string;
  /** Fila del dato que el mapa está pintando: se destaca. */
  destacada?: boolean;
  /** Valor largo (la operación de una fórmula): a lo ancho, partiendo líneas. */
  bloque?: boolean;
}

export interface ContenidoFicha {
  titulo: string;
  /** "Provincia · 08" — nivel y código oficial de la ubicación. */
  subtitulo: string;
  /** Lo que se ve siempre (ficha compacta). */
  filas: FilaFicha[];
  /** Lo que se añade cuando la ficha se fija. */
  extra: FilaFicha[];
  /** Aviso de que el dato no es observación propia de esta ubicación. */
  aviso?: string;
}

/** Dato activo ya resuelto por quien pinta el mapa. */
export interface DatoFicha {
  label: string;
  valor: number | string | null;
  tipo: MetricTipo;
  /** Color de la coropleta, para que la ficha y el mapa se lean como lo mismo. */
  color?: string;
  procedencia?: Procedencia;
  /**
   * Con varias fuentes: el nombre de la que aportó este valor («Eurostat», o «varias
   * fuentes» en un agregado). Ausente = una sola fuente; la ficha no la nombra.
   */
  fuente?: string;
  /**
   * Lo que publican las OTRAS fuentes de la lista para esta ubicación (solapes), con
   * la diferencia respecto al valor que pinta el mapa.
   */
  alternativas?: { fuente: string; valor: number }[];
  /**
   * El dato es una FÓRMULA: los valores con los que se llegó al resultado, la
   * operación y la fuente de cada operando (`trazaParaFicha`).
   */
  traza?: TrazaFicha;
}

/**
 * El valor del GRUPO que pinta la ubicación (sus miembros comparten el color del valor del grupo): la
 * segunda línea de la ficha, debajo del dato propio (fase 4, D6b).
 */
export interface GrupoFicha {
  /** El nombre del grupo. */
  label: string;
  valor: number | string | null;
  tipo: MetricTipo;
  /** La del agregado (reconstruido desde N de sus M miembros). */
  procedencia?: Procedencia;
}

/** La traza de una fórmula, ya en texto para la ficha. */
export interface TrazaFicha {
  /** «1.600.000 / 48.000 = 33,33». */
  texto: string;
  operandos: { etiqueta: string; valor: string; nota?: string }[];
  avisos: string[];
}

/** La traza completa (`trazarFormula`) en lo que cabe en una ficha de hover. */
export function trazaParaFicha(traza: TrazaFormula, locale: Locale = "es"): TrazaFicha {
  const avisos = [...traza.avisos];
  if (traza.bloqueada) avisos.push(t("nucleo.tooltip.licenciaBloqueada", undefined, locale));
  if (traza.copyleft) avisos.push(t("nucleo.tooltip.copyleft", undefined, locale));
  return {
    texto: traza.texto,
    operandos: traza.operandos.map((o) => ({
      etiqueta: o.etiqueta,
      valor: `${formatearNumero(o.valor, locale)}${o.unidad ? ` ${etiquetaUnidad(o.unidad, locale)}` : ""}`,
      nota: [
        o.fuente,
        o.periodo ? (o.fijo ? t("nucleo.tooltip.periodoFijo", { periodo: o.periodo }, locale) : o.periodo) : null,
        o.editado ? t("nucleo.tooltip.editado", undefined, locale) : null,
      ].filter(Boolean).join(" · ") || undefined,
    })),
    avisos,
  };
}

export interface OpcionesFicha {
  /** Etiqueta singular del nivel activo ("Provincia", "País"…). */
  nivelLabel: string;
  /** El dato que pinta el mapa como coropleta; `null` sin ella (sin dato, o una medida de lente). */
  dato?: DatoFicha | null;
  /** El grupo que pinta la ubicación, si la pinta uno: su valor va debajo del dato propio. */
  grupo?: GrupoFicha | null;
  /** Nombres legibles del catálogo de indicadores (código → nombre). */
  nombresIndicadores?: Record<string, string>;
  /**
   * Nombre de un indicador por su CLAVE EFECTIVA, con la expresión rotulada desde el
   * catálogo («PIB PPA per cápita»). `null` = no lo conoce y se cae a
   * `nombresIndicadores` con los valores crudos de la expresión.
   */
  rotularClave?: (clave: string) => string | null;
  /** El plural servido de un nivel para el texto de la procedencia (`etiquetaServidaDeNivel`, C9c). */
  etiquetaPlural?: (nivel: string) => string | null;
  /** Código del indicador que YA se muestra como dato activo (no se repite abajo). */
  codigoDatoActivo?: string;
  /**
   * Comparación activa (Bloque 3): el valor de ESTA ubicación en la coordenada B y la
   * Δ respecto a la A. La ficha enseña A, B y Δ juntas, que es donde la diferencia se
   * lee ubicación a ubicación; el rótulo de la barra solo da la del total.
   */
  comparacion?: ComparacionFicha | null;
  /**
   * Vigencia de la entidad histórica bajo el cursor (Bloque 4), o `null` fuera del
   * mapa histórico. Es la fila que convierte «Reino de Francia» en un dato fechado:
   * sin ella, dos lindes distintas de la misma entidad son indistinguibles.
   */
  vigencia?: VigenciaFicha | null;
  /**
   * Con la lente «Gobierno»: quién gobierna la ubicación en el año de la cinta. Es lo que
   * explica su color, así que va destacado arriba, como el dato activo.
   */
  gobierno?: GobiernoFicha | null;
  /**
   * Lo que aporta a la ficha el dominio de lo que se mira, para esta fila (`InterfazDominio.ficha`,
   * que recibe el `CtxFicha`): sus filas van tras las del núcleo, su detalle delante de los
   * indicadores. Sin dominio (sin dato, un indicador) o si la fila no trae nada suyo, nada: la
   * ficha no puede contar un resultado electoral bajo una coropleta de población.
   */
  aportacion?: AportacionFicha | null;
}

/**
 * Lo que sabe de la ficha quien le aporta filas (`InterfazDominio.ficha`): el dato que pinta el
 * mapa y la comparación activa, ya resueltos por quien pinta, y el idioma.
 */
export interface CtxFicha {
  /** El dato que pinta el mapa como coropleta; `null` sin ella (sin dato, o una medida de lente). */
  dato: DatoFicha | null;
  /** La misma ubicación en la B de una comparación activa, o `null`. */
  comparacion: ComparacionFicha | null;
  locale: Locale;
}

/** Las filas que un dominio pone en la ficha de una fila suya. */
export interface AportacionFicha {
  /** Lo compacto, detrás del dato, la comparación y la vigencia. */
  filas: readonly FilaFicha[];
  /** El detalle al fijarse, delante de los indicadores de la fila. */
  extra: readonly FilaFicha[];
  /**
   * La procedencia de lo suyo (un resultado agregado desde sus inferiores): da el aviso de la
   * ficha si no lo da el dato activo.
   */
  procedencia?: Procedencia;
}

/** La fila «Gobierno» de la ficha, ya escrita por quien pinta el mapa. */
export interface GobiernoFicha {
  /** «José María Aznar (PP, derecha)», o «Sin datos». */
  texto: string;
  /** El color con que se pinta la ubicación. */
  color?: string;
  /** «Jefatura de Gobierno · desde 1996». */
  nota?: string;
}

/** La vigencia de una linde histórica, tal como la sirve `/api/geom` en properties. */
export interface VigenciaFicha {
  desde: string | null;
  hasta: string | null;
  /** `day` | `month` | `year` … Se dice, porque «1951» y «1951-03-04» no valen lo mismo. */
  precision?: string | null;
  /** El tipo de entidad (`hist.polity.polity_kind`: `state`, `colony`, `culture`…). */
  tipo?: string | null;
  /** Su rótulo en `hist.vocab`, si lo tiene; si no, `labelTipoEntidad` pone uno. */
  tipoEtiqueta?: string | null;
  /** Nombre del soberano si es una dependencia (colonia, protectorado…) cuyo soberano está
   *  en el mapa: la pista que no es solo color (el tinte y el borde del mapa político). */
  dependenciaDe?: string | null;
}

/**
 * Rótulos de reserva para los tipos de entidad que el vocabulario de la base aún no
 * nombra (la ingesta los añade con su migración; la web se despliega antes).
 */
const TIPOS_ENTIDAD: Record<string, ClaveI18n> = {
  state: "nucleo.tooltip.tipoEntidad.estado",
  colony: "nucleo.tooltip.tipoEntidad.colonia",
  protectorate: "nucleo.tooltip.tipoEntidad.protectorado",
  confederation: "nucleo.tooltip.tipoEntidad.confederacion",
  league: "nucleo.tooltip.tipoEntidad.liga",
  military_alliance: "nucleo.tooltip.tipoEntidad.alianzaMilitar",
  international_organization: "nucleo.tooltip.tipoEntidad.organizacion",
  principality: "nucleo.tooltip.tipoEntidad.principado",
  culture: "nucleo.tooltip.tipoEntidad.cultura",
  occupation: "nucleo.tooltip.tipoEntidad.ocupacion",
  dataset_unit: "fronterasHist.unidad.tipoDataset",
  reservation: "nucleo.tooltip.tipoEntidad.reserva",
  condominium: "nucleo.tooltip.tipoEntidad.condominio",
  disputed_territory: "nucleo.tooltip.tipoEntidad.disputado",
};

/**
 * El tipo de una entidad histórica dicho con palabras, o `null` si no merece fila: un
 * Estado es lo que se da por supuesto en un mapa de países. Manda el rótulo del
 * vocabulario; sin él, el de reserva; sin ninguno, la clave legible.
 */
export function labelTipoEntidad(
  tipo: string | null | undefined,
  etiqueta?: string | null,
  locale: Locale = "es",
): string | null {
  if (!tipo || tipo === "state") return null;
  // Lo pone la 160 y `meta.traduccion` no lo tiene: la etiqueta de la BD saldría en castellano en /en.
  if (tipo === "dataset_unit") return t(TIPOS_ENTIDAD[tipo], undefined, locale);
  if (etiqueta && etiqueta.trim()) return etiqueta.trim();
  const reserva = TIPOS_ENTIDAD[tipo];
  if (reserva) return t(reserva, undefined, locale);
  const legible = tipo.replace(/_/g, " ");
  return legible.charAt(0).toUpperCase() + legible.slice(1);
}

/**
 * ¿Es un código interno del mapa histórico (`hist_polity:…`, `hist_territory:…`, el urn de antes de
 * C3, `entidad:id:N`, o el de una unidad de otra fuente: `cliopatria:Roman Empire`)? No es un
 * código que nadie reconozca: la ficha no lo enseña. La clave de una entidad (`id:N`) tampoco: se
 * enseña su código para mostrar si lo hay (`OpcionesFicha.codigoMostrar`).
 */
export function esCodigoHistInterno(codigo: string): boolean {
  return /^(entidad|hist_polity|hist_territory):/.test(codigo) || esCodigoDeInterpretacion(codigo);
}

/** Lo que la ficha necesita saber de la B para una ubicación. */
export interface ComparacionFicha {
  etiquetaB: string;
  valorB: number | string | null;
  delta: CompareResult | null;
  tipo: MetricTipo;
}

/** Formato de un valor de métrica, con las mismas convenciones que la Tabla. */
export function formatearValor(tipo: MetricTipo, v: number | string | null, locale: Locale = "es"): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return v;
  if (!Number.isFinite(v)) return "—";
  if (tipo === "porcentaje") return formatearPorcentaje(v, locale);
  if (tipo === "entero") return formatearNumeroIntl(Math.round(v), undefined, locale);
  return formatearNumeroIntl(v, { maximumFractionDigits: 2 }, locale);
}

/**
 * Lo que otra fuente publica para la misma ubicación, frente al valor que se ve: «47,4
 * (+1,1 %)». La Δ es relativa (las fuentes miden lo mismo; importa cuánto difieren en
 * proporción), salvo en los porcentajes, donde va en puntos como en la comparación.
 */
export function textoAlternativa(
  tipo: MetricTipo,
  valor: number,
  referencia: number | string | null,
  locale: Locale = "es",
): string {
  const txt = formatearValor(tipo, valor, locale);
  if (typeof referencia !== "number" || !Number.isFinite(referencia)) return txt;
  const r = comparar(valor, referencia, tipo);
  if (r.diff === null) return txt;
  if (r.diff === 0) return t("nucleo.tooltip.igual", { valor: txt }, locale);
  if (tipo === "porcentaje" || referencia === 0) return `${txt} (${formatCompareResult(r, tipo, undefined, locale)})`;
  const rel = (r.diff / Math.abs(referencia)) * 100;
  const signo = rel > 0 ? "+" : "−";
  const cifra = formatearNumeroIntl(Math.abs(rel), { maximumFractionDigits: 1, minimumFractionDigits: 1 }, locale);
  return `${txt} (${conPorcentaje(`${signo}${cifra}`, locale)})`;
}

/** Nombre legible de un indicador: el del catálogo si se conoce, si no su código. */
function labelIndicador(clave: string, nombres?: Record<string, string>): string {
  // `item.indicadores` va por clave EFECTIVA: el nombre es el del código, y la
  // expresión se nombra aparte para no confundir la densidad con la población.
  const { codigo, dimensiones } = partirClaveEfectiva(clave);
  const nombre = nombres?.[codigo] ?? codigo.charAt(0).toUpperCase() + codigo.slice(1).replace(/_/g, " ");
  const expr = dimensiones ? Object.values(dimensiones).join(" · ").replace(/_/g, " ") : "";
  return expr ? `${nombre} (${expr})` : nombre;
}

/** «1697-09-20 → 1714-09-07», con «?» donde la fuente no sabe. */
export function textoVigencia(v: VigenciaFicha, locale: Locale = "es"): string {
  const desde = v.desde ?? "?";
  const hasta = v.hasta ?? "?";
  if (desde === "?" && hasta === "?") return t("nucleo.comun.sinFechaConocida", undefined, locale);
  return `${desde} → ${hasta}`;
}

/** El vocabulario de precisión de `hist.*`. */
const PRECISIONES: Record<string, ClaveI18n> = {
  day: "nucleo.tooltip.precision.dia",
  month: "nucleo.tooltip.precision.mes",
  year: "nucleo.tooltip.precision.anio",
  decade: "nucleo.tooltip.precision.decada",
  century: "nucleo.tooltip.precision.siglo",
  unknown: "nucleo.tooltip.precision.desconocida",
};

export function labelPrecision(p: string, locale: Locale = "es"): string {
  const clave = PRECISIONES[p];
  return clave ? t(clave, undefined, locale) : p;
}

/**
 * Construye la ficha de una ubicación. Devuelve siempre algo que enseñar: aunque
 * no haya ni dato activo ni nada de un dominio, el nombre y el nivel ya son
 * información (el mapa por sí solo no dice cómo se llama lo que hay debajo).
 *
 * Compone las secciones del núcleo —dato activo, comparación, vigencia e indicadores— con lo que
 * aporta el dominio de lo que se mira (`opts.aportacion`): el núcleo no sabe de ningún dominio.
 */
export function construirFicha(item: Fila, opts: OpcionesFicha, locale: Locale = "es"): ContenidoFicha {
  const { nivelLabel, dato, nombresIndicadores, rotularClave, aportacion } = opts;
  const filas: FilaFicha[] = [];
  const extra: FilaFicha[] = [];

  // El código agregado (`AGG:ccaa:…`) se muestra como el oficial: el prefijo es
  // fontanería del mapa, y que el valor sea un agregado ya lo dice el aviso.
  // Un código interno del mapa histórico (`entidad:id:282454`) no dice nada a nadie.
  // Una unidad nombrada por su clave (`id:N`, también la de un agregado: una subregión agrupada,
  // `AGG:subregion:id:N`, fase 3, C4), con su código para mostrar si lo hay (el ISO-3 de un país, el
  // M49 de una subregión): la clave no dice nada a nadie y no se enseña nunca.
  const porClave = esClaveEntidad(codigoOficial(item.clave).trim());
  const mostrar = porClave ? (codigoDeFila(item, null)?.codigo ?? null) : null;
  const subtitulo = porClave
    ? mostrar ? `${nivelLabel} · ${mostrar}` : nivelLabel
    : esCodigoHistInterno(item.clave)
      ? nivelLabel
      : `${nivelLabel} · ${codigoOficial(item.clave)}`;

  // 1. El dato activo primero: es lo que el usuario ha elegido mirar y lo que
  //    explica el color del territorio.
  if (dato) {
    // La nota dice de qué fuente sale (con varias) y si es reconstruido o repartido
    // (el detalle del reparto va en el aviso, que sale de `describirProcedencia`).
    const notas = [
      dato.fuente,
      esReconstruido(dato.procedencia)
        ? t(
            dato.fuente ? "nucleo.tooltip.reconstruidoDesdeMin" : "nucleo.tooltip.reconstruidoDesde",
            { n: dato.procedencia.nHijos, total: dato.procedencia.nHijosTotal },
            locale,
          )
        : esRepartido(dato.procedencia) || esAproximado(dato.procedencia)
          ? (dato.fuente
              ? rotuloProcedencia(dato.procedencia, locale)?.toLowerCase()
              : rotuloProcedencia(dato.procedencia, locale))
          : undefined,
    ].filter(Boolean);
    filas.push({
      label: dato.label,
      valor: formatearValor(dato.tipo, dato.valor, locale),
      color: dato.color,
      destacada: true,
      nota: notas.length > 0 ? notas.join(" · ") : undefined,
    });
    // El valor del grupo que la pinta: el que explica su color.
    if (opts.grupo) {
      const g = opts.grupo;
      filas.push({
        label: t("nucleo.tooltip.enGrupo", { grupo: g.label }, locale),
        valor: formatearValor(g.tipo, g.valor, locale),
        nota: esReconstruido(g.procedencia)
          ? t("nucleo.tooltip.reconstruidoDesdeMin", { n: g.procedencia.nHijos, total: g.procedencia.nHijosTotal }, locale)
          : undefined,
      });
    }
    // Los solapes: la misma ubicación según las otras fuentes de la lista.
    for (const alt of dato.alternativas ?? []) {
      filas.push({ label: alt.fuente, valor: textoAlternativa(dato.tipo, alt.valor, dato.valor, locale) });
    }
    // Una fórmula: la operación con sus valores y, debajo, cada operando con su fuente.
    if (dato.traza) {
      filas.push({ label: t("nucleo.tooltip.calculo", undefined, locale), valor: dato.traza.texto, bloque: true });
      for (const o of dato.traza.operandos) filas.push({ label: o.etiqueta, valor: o.valor, nota: o.nota });
    }
  }

  // 1a. Con la lente «Gobierno», quién gobierna: es lo que explica el color.
  if (opts.gobierno) {
    filas.push({
      label: t("nucleo.tooltip.gobierno", undefined, locale),
      valor: opts.gobierno.texto,
      color: opts.gobierno.color,
      destacada: true,
      nota: opts.gobierno.nota,
    });
  }

  // 1b. La misma ubicación en la B, y la Δ: justo debajo del dato que explica el color.
  const cmp = opts.comparacion;
  if (cmp && dato) {
    filas.push({
      label: t("nucleo.tooltip.enB", { etiqueta: cmp.etiquetaB }, locale),
      valor: formatearValor(cmp.tipo, cmp.valorB, locale),
      nota: cmp.delta ? `Δ ${formatCompareResult(cmp.delta, cmp.tipo, undefined, locale)}` : undefined,
    });
  }

  // 1c. La vigencia, en el mapa histórico. Va arriba y no en el detalle porque con la
  //     fuente histórica es lo que distingue una linde de otra de la MISMA entidad:
  //     Francia aparece 18 veces en OHM y sin la fecha son dieciocho Francias iguales.
  if (opts.vigencia) {
    filas.push({
      label: t("nucleo.tooltip.vigencia", undefined, locale),
      // Con la precisión de la linde y el fin leído como exclusivo (`textoVigenciaHist`).
      valor: textoVigenciaHist(opts.vigencia, locale),
      nota: opts.vigencia.precision
        ? t("nucleo.tooltip.precisionNota", { precision: labelPrecision(opts.vigencia.precision, locale) }, locale)
        : undefined,
    });
    // El tipo, si no es un Estado: una cultura arqueológica o una ocupación militar se
    // dibujan igual que un país, y sin esta fila parecerían uno.
    const tipo = labelTipoEntidad(opts.vigencia.tipo, opts.vigencia.tipoEtiqueta, locale);
    if (tipo) filas.push({ label: t("nucleo.tooltip.tipo", undefined, locale), valor: tipo });
    if (opts.vigencia.dependenciaDe) {
      filas.push({ label: t("nucleo.tooltip.dependenciaDe", undefined, locale), valor: opts.vigencia.dependenciaDe });
    }
  }

  // 2. Lo del dominio de lo que se mira, el resumen de lo suyo en la ubicación (el electoral:
  //    ganador y participación, lo que pinta el mapa con el resultado).
  if (aportacion) filas.push(...aportacion.filas);

  // 3. Detalle al fijarse: lo del dominio (el electoral: el reparto de la ubicación) y el resto
  //    de datos que ya viajan en el item (no se pide nada nuevo a la red por pasar el ratón).
  if (aportacion) extra.push(...aportacion.extra);

  // Otros indicadores ya enriquecidos en el item (el activo ya va arriba, y los
  // de PESO que carga el resolvedor también son datos legítimos que enseñar).
  // Las celdas con valor, en su orden.
  for (const [clave, celda] of celdasDeFila(item)) {
    const cod = ranuraDeClave(clave);
    if (celda.v === null || cod === null) continue;
    // Las ranuras de una fórmula se enseñan en su traza, no como datos sueltos.
    if (cod === opts.codigoDatoActivo || esRanura(cod)) continue;
    extra.push({
      label: rotularClave?.(cod) ?? labelIndicador(cod, nombresIndicadores),
      valor: formatearValor("numero", celda.v, locale),
      nota: rotuloProcedencia(celda.origen, locale)?.toLowerCase(),
    });
  }

  // 4. Aviso de procedencia: prima la del dato activo (es lo que se está mirando);
  //    si no, la de lo que aporta el dominio (un resultado agregado: CCAA, nación, grupo).
  const avisoProc =
    describirProcedencia(dato?.procedencia, locale, opts.etiquetaPlural) ??
    describirProcedencia(aportacion?.procedencia, locale, opts.etiquetaPlural);
  // Los de la fórmula (unidades, periodos distintos, licencia) van con el de procedencia.
  const avisos = [avisoProc, ...(dato?.traza?.avisos ?? [])].filter((a): a is string => !!a);
  const aviso = avisos.length > 0 ? avisos.join(" ") : undefined;

  return { titulo: item.nombre, subtitulo, filas, extra, aviso };
}

// ─── Colocación de la ficha ───────────────────────────────────────────────────

export interface Punto {
  x: number;
  y: number;
}

export interface Caja {
  w: number;
  h: number;
}

/**
 * Coloca la ficha junto al cursor sin salirse del contenedor: por defecto abajo-
 * derecha, y vuelca al lado contrario cuando no cabe (el gesto natural del ratón
 * en la esquina de un mapa). Pura: el componente solo aplica `left`/`top`.
 */
export function posicionFicha(
  cursor: Punto,
  ficha: Caja,
  contenedor: Caja,
  separacion = SEPARACION_CURSOR,
): Punto {
  const margen = 8;
  let x = cursor.x + separacion;
  if (x + ficha.w + margen > contenedor.w) {
    // Vuelca a la izquierda del cursor; si tampoco cabe, se pega al margen.
    x = Math.max(margen, cursor.x - separacion - ficha.w);
  }
  let y = cursor.y + separacion;
  if (y + ficha.h + margen > contenedor.h) {
    y = Math.max(margen, cursor.y - separacion - ficha.h);
  }
  // Nunca por fuera del contenedor aunque la ficha sea más grande que él.
  x = Math.max(margen, Math.min(x, Math.max(margen, contenedor.w - ficha.w - margen)));
  y = Math.max(margen, Math.min(y, Math.max(margen, contenedor.h - ficha.h - margen)));
  return { x, y };
}
