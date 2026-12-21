/**
 * Lo que el mapa histórico tiene que DECIR, calculado aparte de quien lo pinta.
 *
 * Son funciones puras porque son justo las que un test puede sujetar sin montar un
 * navegador: el dominio de años de la cinta y el texto del rótulo de cobertura. Lo que
 * queda en los componentes es colocar píxeles.
 */

import { t, type ClaveI18n, type Locale } from "@/lib/i18n";
import { formatearFijo } from "@/lib/i18n/formato";

/** Lo que se puede decir del mapa histórico de un año sin dibujarlo. */
export interface CoberturaHist {
  anio: number;
  /** % de la tierra firme de hoy con linde ese año; `null` si la matview no está poblada. */
  pct: number | null;
  km2: number | null;
  nLindes: number | null;
  /** Lindes sin fecha conocida, que NO se dibujan. Lo que el rótulo tiene que confesar. */
  nSinFecha: number | null;
}

/** Un año del eje histórico con lo que se sabe de él. */
export interface AnioHist {
  anio: number;
  pct: number;
  nLindes: number;
  nSinFecha: number;
}

/**
 * Eje de reserva cuando `hist.cobertura_anual` está creada y sin poblar.
 *
 * Poblarla son ~35 min de `ST_Union`, así que la migración la deja vacía y la llena el
 * cargador. Entre una cosa y otra, el eje de años llegaría vacío y la cinta
 * desaparecería: con la fuente histórica elegida y sin cinta, el mapa se queda clavado
 * en un año y no hay forma de moverlo. Este eje sintético mantiene la navegación
 * mientras el rótulo dice, con esas palabras, que la cobertura no está calculada.
 */
export const EJE_HIST_RESERVA: readonly number[] = [
  // 3000 a. C. … 100 a. C., siglo a siglo: el mismo tramo que la ingesta añade a la
  // matview. Sin año 0, que no existe ni en `make_date` ni en `asOf`.
  ...Array.from({ length: 30 }, (_, i) => -3000 + i * 100),
  ...Array.from({ length: 15 }, (_, i) => 100 + i * 100), // 100 … 1500, siglo a siglo
  ...Array.from({ length: 53 }, (_, i) => 1510 + i * 10), // 1510 … 2030, década a década
];

/**
 * El eje de las interpretaciones: el de reserva, más lo que llegan por debajo del 3000 a. C.
 * Cliopatria empieza en el 3401 a. C. e Historical Basemaps tiene una foto del 4000 a. C., y sin
 * esto ese tramo solo se alcanzaba escribiendo la URL: el año tecleado se ajustaba sin avisar.
 * Aparte, porque ni OHM ni los asentamientos tienen nada ahí que enseñar.
 */
export const EJE_INTERPRETACIONES: readonly number[] = [
  ...Array.from({ length: 10 }, (_, i) => -4000 + i * 100),
  ...EJE_HIST_RESERVA,
];

/**
 * El año del eje más cercano a uno pedido, o `null` si el eje está vacío.
 *
 * Empata hacia el MENOR: entre 1700 y 1710 para un 1705, dice 1700. Da igual cuál se
 * elija mientras sea siempre el mismo; que sea estable es lo que impide que arrastrar la
 * cinta adelante y atrás acabe en un sitio distinto del de partida.
 */
export function anioMasCercano(anios: readonly number[], pedido: number): number | null {
  if (anios.length === 0) return null;
  return anios.reduce((mejor, y) =>
    Math.abs(y - pedido) < Math.abs(mejor - pedido) ? y : mejor,
  );
}

/**
 * El texto que va junto al mapa histórico.
 *
 * Dice TRES cosas y ninguna es decorativa:
 *  · el año que se está viendo, porque el mapa no lo lleva escrito;
 *  · cuánto del mundo tiene linde ese año, porque el resto está en blanco y sin este
 *    número el blanco parece «no había nada» en vez de «no lo sabemos»;
 *  · cuántas entidades quedan fuera por no tener fecha, porque se excluyen a propósito
 *    y esconder una exclusión es peor que hacerla.
 *
 * Con la matview sin poblar dice «cobertura no calculada», que es feo y cierto. Cero
 * sería mentira.
 */
export function rotuloCobertura(c: CoberturaHist | null | undefined, locale: Locale = "es"): string {
  if (!c) return t("historico.rotuloSinDatos", undefined, locale);
  const partes = [t("historico.rotuloLindes", { anio: textoAnio(c.anio, locale) }, locale)];
  partes.push(
    c.pct === null
      ? t("historico.coberturaNoCalculada", undefined, locale)
      : t("historico.coberturaPct", { pct: formatearPct(c.pct, locale) }, locale),
  );
  if (c.nSinFecha) {
    partes.push(t("historico.sinFecha", { count: c.nSinFecha }, locale));
  }
  return partes.join(" · ");
}

/** «1700», «44 a. C.» — los años negativos de OHM son pocos pero existen. */
export function textoAnio(anio: number, locale: Locale = "es"): string {
  return anio < 0 ? t("tiempo.anioAC", { anio: Math.abs(anio) }, locale) : String(anio);
}

/** Una fecha histórica leída: año con signo (sin año 0: `-44` es el 44 a. C.), mes, día. */
interface FechaHist {
  anio: number;
  mes: number;
  dia: number;
}

/** `1959-12-31`, `0044-03-15 BC` (como las sirve Postgres) o `-0044-03-15` (la URL). */
const RE_FECHA_HIST = /^(-?)(\d{1,7})-(\d{2})-(\d{2})( BC)?$/;

function leerFechaHist(fecha: string): FechaHist | null {
  const m = RE_FECHA_HIST.exec(fecha.trim());
  if (!m) return null;
  const n = Number(m[2]);
  if (n === 0) return null;
  const mes = Number(m[3]);
  const dia = Number(m[4]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  return { anio: m[1] || m[5] ? -n : n, mes, dia };
}

/**
 * El día anterior, en el calendario gregoriano proléptico de Postgres. El año pasa a
 * numeración astronómica para la cuenta (1 a. C. = 0) y vuelve: del 1 de enero del
 * año 1 se pasa al 31 de diciembre del 1 a. C.
 */
function diaAnterior(f: FechaHist): FechaHist {
  const astro = f.anio > 0 ? f.anio : f.anio + 1;
  const d = new Date(Date.UTC(2000, 0, 1));
  d.setUTCFullYear(astro, f.mes - 1, f.dia - 1);
  const a = d.getUTCFullYear();
  return { anio: a > 0 ? a : a - 1, mes: d.getUTCMonth() + 1, dia: d.getUTCDate() };
}

// Del diccionario y no de `Intl`: su abreviatura de septiembre en español es «sept» y aquí se
// escribe «sep».
const MESES: readonly ClaveI18n[] = [
  "nucleo.historico.mes.ene",
  "nucleo.historico.mes.feb",
  "nucleo.historico.mes.mar",
  "nucleo.historico.mes.abr",
  "nucleo.historico.mes.may",
  "nucleo.historico.mes.jun",
  "nucleo.historico.mes.jul",
  "nucleo.historico.mes.ago",
  "nucleo.historico.mes.sep",
  "nucleo.historico.mes.oct",
  "nucleo.historico.mes.nov",
  "nucleo.historico.mes.dic",
];

/**
 * Un extremo de la vigencia de una entidad o una linde histórica, dicho con la
 * precisión que la fuente afirma: `1959` (año, década, siglo), `dic 1959` (mes),
 * `1959-12-31` (día; antes de Cristo, `15 mar 44 a. C.`).
 *
 * El FIN se lee como límite EXCLUSIVO, que es lo que es en el modelo (`hist.rango`,
 * `[inicio, fin)`): se enseña el día anterior, o el año/mes de ese día anterior. Con
 * la precisión de año o mes eso da lo mismo con las dos convenciones que conviven —el
 * fin como último día (`1959-12-31`, la carga vieja) o como primer día fuera
 * (`1960-01-01`, la de la ingesta nueva)—: las dos se leen «1959». Con precisión de
 * día OHM ya escribía el fin como el primer día de la versión siguiente, así que el
 * día anterior es el último en que la linde valía.
 *
 * Lo que no se sabe leer, o una precisión desconocida, sale tal cual: peor de leer,
 * pero no miente.
 */
export function textoFechaHist(
  fecha: string,
  precision: string | null | undefined,
  extremo: "inicio" | "fin",
  locale: Locale = "es",
): string {
  const leida = leerFechaHist(fecha);
  if (!leida || !precision || precision === "unknown") return fecha;
  const f = extremo === "fin" ? diaAnterior(leida) : leida;
  const mes = () => t(MESES[f.mes - 1], undefined, locale);
  switch (precision) {
    case "year":
    case "decade":
    case "century":
      return textoAnio(f.anio, locale);
    case "month":
      return `${mes()} ${textoAnio(f.anio, locale)}`;
    case "day":
      return f.anio > 0
        ? `${String(f.anio).padStart(4, "0")}-${String(f.mes).padStart(2, "0")}-${String(f.dia).padStart(2, "0")}`
        : t("nucleo.historico.diaMesAnio", { dia: f.dia, mes: mes(), anio: textoAnio(f.anio, locale) }, locale);
    default:
      return fecha;
  }
}

/** «1697 → 1714», con «?» donde la fuente no sabe; cada extremo por `textoFechaHist`. */
export function textoVigenciaHist(
  v: {
    desde: string | null;
    hasta: string | null;
    precision?: string | null;
  },
  locale: Locale = "es",
): string {
  if (!v.desde && !v.hasta) return t("nucleo.comun.sinFechaConocida", undefined, locale);
  const desde = v.desde ? textoFechaHist(v.desde, v.precision, "inicio", locale) : "?";
  const hasta = v.hasta ? textoFechaHist(v.hasta, v.precision, "fin", locale) : "?";
  return `${desde} → ${hasta}`;
}

/** Un extremo de `daterange` tal como lo escribe Postgres: `1898-12-31`, `0044-03-15 BC`. */
const RE_FECHA_PG = /^(\d{1,7})-(\d{2})-(\d{2})( BC)?$/;
const RE_RANGO_PG = /^([[(])("?)([^,"]*)\2,("?)([^,"]*)\4([\])])$/;

/**
 * El año de un extremo, con el día que de verdad incluye. Postgres guarda los rangos
 * semiabiertos, `[1607-01-01,1899-01-01)`: el último día incluido es el 31 de diciembre
 * de 1898, y escribir «1899» sería alargar la vigencia un año entero. Igual con un
 * inicio abierto en un 31 de diciembre. No hay año 0: un paso desde el 1 cae en el 1 a. C.
 * `null` es un extremo abierto; `undefined`, uno que no se sabe leer.
 */
function anioDeExtremo(fecha: string, excluido: boolean, esFin: boolean): number | null | undefined {
  if (fecha === "" || fecha === "infinity" || fecha === "-infinity") return null;
  const m = RE_FECHA_PG.exec(fecha);
  if (!m) return undefined;
  let anio = m[4] ? -Number(m[1]) : Number(m[1]);
  const borde = esFin ? m[2] === "01" && m[3] === "01" : m[2] === "12" && m[3] === "31";
  if (excluido && borde) {
    anio += esFin ? -1 : 1;
    if (anio === 0) anio = esFin ? -1 : 1;
  }
  return anio;
}

/**
 * Un `daterange` de Postgres como años legibles: `[1607-01-01,1898-12-31)` → «1607 – 1898»,
 * `[1982-05-30,)` → «desde 1982», `["0044-03-15 BC","0014-08-19")` → «44 a. C. – 14».
 *
 * Lo crudo no se tira: lo que no se sabe leer (o un extremo con un formato inesperado)
 * sale tal cual, que es peor de leer pero no miente. Sin extremos y vacío son «—»: en
 * una tabla de vigencias, «sin límite conocido» y «sin tramo» no tienen años que dar.
 */
export function textoRangoAnios(rango: string, locale: Locale = "es"): string {
  const limpio = rango.trim();
  if (limpio === "empty") return "—";
  const m = RE_RANGO_PG.exec(limpio);
  if (!m) return rango;
  const [, abre, , ini, , fin, cierra] = m;
  const desde = anioDeExtremo(ini, abre === "(", false);
  const hasta = anioDeExtremo(fin, cierra === ")", true);
  if (desde === undefined || hasta === undefined) return rango;
  if (desde === null && hasta === null) return "—";
  if (hasta === null) return t("nucleo.comun.desde", { anio: textoAnio(desde as number, locale) }, locale);
  if (desde === null) return t("nucleo.comun.hasta", { anio: textoAnio(hasta, locale) }, locale);
  if (desde === hasta) return textoAnio(desde, locale);
  return `${textoAnio(desde, locale)} – ${textoAnio(hasta, locale)}`;
}

/** Un porcentaje con un decimal, sin el `.0` cuando es redondo. */
export function formatearPct(pct: number, locale: Locale = "es"): string {
  return Number.isInteger(pct) ? String(pct) : formatearFijo(pct, 1, locale);
}

/**
 * ¿Esta ubicación no existía en el año que se está viendo, o simplemente no hay dato?
 *
 * La diferencia no es cosmética: con la fuente histórica, una ubicación que no está
 * entre las features del año NO EXISTÍA entonces —no es que falte su cifra—, y decir
 * «sin dato» de un país que aún no se había fundado es afirmar algo falso. Una que sí
 * está y no tiene valor es, esa sí, un hueco de dato.
 *
 * Solo se pronuncia con la fuente histórica: con CGAZ una ausencia es una ausencia.
 */
export function motivoDeAusencia(
  historicoActivo: boolean,
  estaEnElMapa: boolean,
): "no_existia" | "sin_dato" {
  return historicoActivo && !estaEnElMapa ? "no_existia" : "sin_dato";
}
