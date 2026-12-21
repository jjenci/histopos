/**
 * EL TIEMPO de la vista (generalización, fase 4, decisión 3): una sola coordenada para el dato, la
 * jerarquía, las fronteras y lo que un dominio quiera fechar (una elección).
 *
 *   `anio`      el año que se mira; `null` = lo último que haya de cada cosa.
 *   `instante`  un día dentro de ese año (`AAAA-MM-DD`), o `null` si basta el año.
 *
 * Con `instante`, el año es el suyo: `{anio: 2023, instante: "2024-06-01"}` no es un tiempo válido
 * (`esTiempoValido`), y lo que llega por la URL nunca lo es, porque el año sale de la fecha.
 *
 * ── Años ─────────────────────────────────────────────────────────────────────
 * Un año es un entero con signo de una a cuatro cifras, y el negativo es antes de Cristo tal
 * cual se rotula (`-44` es el 44 a. C.), sin año 0: la misma cuenta que `asOf` (`lib/core/asOf.ts`)
 * y que los datos (Maddison baja hasta el año 1 y al 730; los asentamientos, al −4501). En una
 * fecha el año va SIEMPRE con cuatro cifras y el signo delante (`0730-06-01`, `-0044-03-15`): así
 * la escribe la URL canónica y así la lee `fechaPostgres` del servidor. Para comparar fechas no se
 * compara texto (`-0044` < `-0500` en texto y no en el tiempo): `compararFechas`.
 *
 * ── URL ──────────────────────────────────────────────────────────────────────
 * `t=2024` (un año), `t=2024-06-01` (un día) y sin `t` (lo último). `escribirTiempo` da la forma
 * canónica y `leerTiempo` la deshace; leer acepta también años con ceros delante (`t=0730`).
 *
 * ── Periodos ─────────────────────────────────────────────────────────────────
 * Un periodo de una medida es una etiqueta con su frecuencia, y cubre un intervalo de días
 * (`intervaloDePeriodo`): `2024` el año, `2024-S1` un semestre, `2024-T2` un trimestre, `2024-M06`
 * un mes, y un día (`2024-06-03`) que es el día mismo o, en una serie semanal, el primero de su
 * semana. Qué periodo de una medida corresponde a un tiempo lo dice `periodoEnTiempo`, con la regla
 * pedida (`ReglaTiempo`). Se decide por la etiqueta y su frecuencia, nunca por la columna `fecha`
 * de la observación (hay trimestres fechados por su primer mes y otros por el último).
 *
 * Cómo se pide cada cosa, sin ambigüedad, con cualquier frecuencia:
 *   · lo último de cada medida: sin `t` (`TIEMPO_ULTIMO`);
 *   · el último periodo con dato de un año (el último mes de 2025 de una medida mensual, el año
 *     mismo de una anual): `t=2025`;
 *   · un periodo concreto (`2025-T2`): un día suyo, `t=2025-04-01`; `tiempoDePeriodo` da el que lo
 *     nombra (su primer día; el año, si es anual), y `periodoEnTiempo` lo devuelve tal cual.
 * Qué periodo se sirvió lo dice la respuesta (`MedidaEnNivel.periodoServido`, `lib/core/datos.ts`).
 *
 * El texto de las etiquetas lo lee SOLO `lib/core/etiquetaPeriodo.ts` (la gramática, D11b); aquí, el
 * intervalo que cubre cada forma.
 *
 * Puro: sin React, sin BD, sin nombres de nada; solo importa la gramática de las etiquetas.
 */
import { anioDeEtiquetaAnual, esEtiquetaDeDia, etiquetaSubanual } from "./etiquetaPeriodo";

/** La coordenada de tiempo de la vista. */
export interface Tiempo {
  /** El año; `null` = lo último de cada medida. */
  anio: number | null;
  /** Un día de `anio` (`AAAA-MM-DD`, año con signo y cuatro cifras), o `null`. */
  instante: string | null;
}

/** Sin año: lo último que haya. Es el tiempo de una URL sin `t`. */
export const TIEMPO_ULTIMO: Tiempo = Object.freeze({ anio: null, instante: null });

/** El año más lejano que cabe en cuatro cifras. */
export const ANIO_MAX_ABS = 9999;

/**
 * El día con que se pregunta por un año entero a lo que tiene fecha (jerarquía y fronteras): mitad
 * de año, porque un año es un intervalo y su primer día deja fuera lo que empezó ese año. Es la
 * convención de `asOf` (`DIA_DEL_ANIO`) y de `hist.cobertura_anual`; un test fija que coinciden.
 */
export const MES_DIA_DE_UN_ANIO = "07-01";

// ─── Años y fechas ───────────────────────────────────────────────────────────

/** ¿Es `x` un año que la coordenada admite? Entero, distinto de 0 y de cuatro cifras como mucho. */
export function esAnio(x: unknown): x is number {
  return typeof x === "number" && Number.isInteger(x) && x !== 0 && Math.abs(x) <= ANIO_MAX_ABS;
}

/** Un día leído: año (con signo, sin 0), mes y día. */
interface Dia {
  anio: number;
  mes: number;
  dia: number;
}

/**
 * ¿Es bisiesto el año? En el calendario gregoriano proléptico, contado en numeración astronómica
 * (el 1 a. C. es el año 0, bisiesto): la regla de la ISO 8601 y de Postgres con fechas `BC`.
 */
function bisiesto(anio: number): boolean {
  const a = anio < 0 ? anio + 1 : anio;
  return a % 4 === 0 && (a % 100 !== 0 || a % 400 === 0);
}

const DIAS_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function diasDelMes(anio: number, mes: number): number {
  return mes === 2 && bisiesto(anio) ? 29 : DIAS_MES[mes - 1]!;
}

/** Orden cronológico de dos días. */
function cmpDia(x: Dia, y: Dia): number {
  return x.anio - y.anio || x.mes - y.mes || x.dia - y.dia;
}

/** El día `n` días después (n ≥ 0), sin año 0. */
function sumarDias(d: Dia, n: number): Dia {
  let { anio, mes, dia } = d;
  dia += n;
  while (dia > diasDelMes(anio, mes)) {
    dia -= diasDelMes(anio, mes);
    mes += 1;
    if (mes > 12) {
      mes = 1;
      anio = anio === -1 ? 1 : anio + 1;
    }
  }
  return { anio, mes, dia };
}

/**
 * Lee una fecha: `AAAA-MM-DD` con signo opcional y de una a cuatro cifras de año, o la forma en
 * que Postgres escribe las de antes de Cristo (`0044-03-15 BC`). `null` si no es un día que exista.
 */
function leerDia(txt: string | null | undefined): Dia | null {
  const m = typeof txt === "string" ? /^(-?)(\d{1,4})-(\d{2})-(\d{2})( BC)?$/.exec(txt) : null;
  if (!m || (m[1] && m[5])) return null;
  const abs = Number(m[2]);
  const anio = m[1] || m[5] ? -abs : abs;
  const mes = Number(m[3]);
  const dia = Number(m[4]);
  if (!esAnio(anio) || mes < 1 || mes > 12 || dia < 1 || dia > diasDelMes(anio, mes)) return null;
  return { anio, mes, dia };
}

/** Un día en su forma canónica: año con signo y cuatro cifras. */
function escribirDia(d: Dia): string {
  const anio = `${d.anio < 0 ? "-" : ""}${String(Math.abs(d.anio)).padStart(4, "0")}`;
  return `${anio}-${String(d.mes).padStart(2, "0")}-${String(d.dia).padStart(2, "0")}`;
}

/** La fecha en forma canónica (`730-6-1` no; `0730-06-01` sí), o `null` si no es un día que exista. */
export function normalizarFecha(txt: string | null | undefined): string | null {
  const d = leerDia(txt);
  return d ? escribirDia(d) : null;
}

/** El año de una fecha (`-0044-03-15` → −44), o `null` si no es una fecha. */
export function anioDeFecha(txt: string | null | undefined): number | null {
  return leerDia(txt)?.anio ?? null;
}

/**
 * Orden cronológico de dos fechas (negativo, 0 o positivo), también antes de Cristo y con años de
 * menos de cuatro cifras. Una fecha que no se lee va antes que todas; dos que no se leen, empatan.
 */
export function compararFechas(a: string, b: string): number {
  const x = leerDia(a);
  const y = leerDia(b);
  if (!x || !y) return (x ? 1 : 0) - (y ? 1 : 0);
  return x.anio - y.anio || x.mes - y.mes || x.dia - y.dia;
}

// ─── La coordenada ───────────────────────────────────────────────────────────

/** El tiempo de un año entero. */
export function tiempoDeAnio(anio: number): Tiempo {
  return { anio, instante: null };
}

/** El tiempo de un día: su año y el día en forma canónica. `null` si no es un día que exista. */
export function tiempoDeInstante(fecha: string): Tiempo | null {
  const d = leerDia(fecha);
  return d ? { anio: d.anio, instante: escribirDia(d) } : null;
}

/**
 * ¿Es `t` una coordenada válida? Lo último (`anio` e `instante` nulos), un año, o un día en forma
 * canónica cuyo año es `anio`.
 */
export function esTiempoValido(t: Tiempo | null | undefined): t is Tiempo {
  if (!t || typeof t !== "object") return false;
  if (t.instante === null) return t.anio === null || esAnio(t.anio);
  return normalizarFecha(t.instante) === t.instante && anioDeFecha(t.instante) === t.anio;
}

/** ¿Son la misma coordenada? */
export function mismoTiempo(a: Tiempo, b: Tiempo): boolean {
  return a.anio === b.anio && a.instante === b.instante;
}

// ─── URL ─────────────────────────────────────────────────────────────────────

/**
 * El valor de `t=` de un tiempo: el día, si lo hay; si no, el año; `null` = lo último (sin `t`).
 * Es la forma canónica: un mismo tiempo se escribe siempre igual.
 */
export function escribirTiempo(t: Tiempo): string | null {
  if (t.instante !== null) return normalizarFecha(t.instante) ?? t.instante;
  return t.anio === null ? null : String(t.anio);
}

/**
 * Lee el valor de `t=`. Vacío o ausente = lo último (`TIEMPO_ULTIMO`); `null` = no es un tiempo
 * (`t=0`, `t=2024-13-01`, `t=hoy`): quien lee la URL decide si lo descarta o responde 400.
 */
export function leerTiempo(txt: string | null | undefined): Tiempo | null {
  if (txt === null || txt === undefined || txt === "") return TIEMPO_ULTIMO;
  if (/^-?\d{1,4}$/.test(txt)) {
    const anio = Number(txt);
    return esAnio(anio) ? tiempoDeAnio(anio) : null;
  }
  return /^-?\d{1,4}-\d{2}-\d{2}$/.test(txt) ? tiempoDeInstante(txt) : null;
}

// ─── Lo que se pregunta con el tiempo ────────────────────────────────────────

/**
 * La fecha con que se pide la jerarquía y las fronteras de una cartografía en el tiempo `t`
 * (el `asOf` de `/api/ubicaciones`, `/api/geom` y `/api/datos`).
 *
 * Solo una cartografía con fecha (`geo.cartografia.con_fecha`) la usa: con las demás es `null`, y
 * se piden «hoy», como dice su catálogo. Con fecha: el día de `t`, o la mitad de su año
 * (`MES_DIA_DE_UN_ANIO`). Sin año (lo último) también es `null`: la cartografía con fecha decide su
 * defecto, no esta función.
 */
export function fechaDeVista(t: Tiempo, conFecha: boolean): string | null {
  if (!conFecha) return null;
  if (t.instante !== null) return normalizarFecha(t.instante);
  if (t.anio === null || !esAnio(t.anio)) return null;
  return normalizarFecha(`${t.anio < 0 ? "-" : ""}${String(Math.abs(t.anio)).padStart(4, "0")}-${MES_DIA_DE_UN_ANIO}`);
}

/**
 * Lo que está EN VIGOR en el tiempo `t`: lo último fechado hasta entonces. Con día, lo de fecha
 * igual o anterior a ese día; con solo el año, lo de ese año o antes (en 2020 rigen las elecciones
 * de noviembre de 2019, y en todo 2019 también: el año entero mira su final); sin año, lo último de
 * todo. `null` si nada es anterior. Con dos fechas iguales, la que va después en `xs`.
 *
 * Generaliza `eleccionVigente` (`lib/core/ejeTiempo.ts`), que es esta función con solo el año; un
 * test lo comprueba sobre las elecciones reales y sobre casos generados. Lo de fecha ilegible no
 * rige nunca.
 */
export function vigenteEn<T extends { fecha: string }>(xs: readonly T[], t: Tiempo): T | null {
  const corte = t.instante !== null ? leerDia(t.instante) : null;
  if (t.instante !== null && !corte) return null;
  let mejor: T | null = null;
  let diaMejor: Dia | null = null;
  for (const x of xs) {
    const d = leerDia(x.fecha);
    if (!d) continue;
    const cabe = corte
      ? d.anio - corte.anio || d.mes - corte.mes || d.dia - corte.dia
      : t.anio === null ? 0 : d.anio - t.anio;
    if (cabe > 0) continue;
    if (!diaMejor || (d.anio - diaMejor.anio || d.mes - diaMejor.mes || d.dia - diaMejor.dia) >= 0) {
      mejor = x;
      diaMejor = d;
    }
  }
  return mejor;
}

// ─── Periodos ────────────────────────────────────────────────────────────────

/**
 * Las frecuencias de un periodo, de la más larga a la más corta. Son del contrato: la BD las tiene
 * como `fuente_serie.periodicidad` y tendrá su tabla (`indicadores.frecuencia`, migración 176) con
 * los mismos valores.
 */
export const FRECUENCIAS = ["anual", "semestral", "trimestral", "mensual", "semanal", "diaria"] as const;
export type Frecuencia = (typeof FRECUENCIAS)[number];

/** ¿Es `x` una frecuencia del contrato? */
export function esFrecuencia(x: unknown): x is Frecuencia {
  return typeof x === "string" && (FRECUENCIAS as readonly string[]).includes(x);
}

/**
 * Cómo casa un tiempo con los periodos de una medida (`periodoEnTiempo`):
 *   · `exacto` (por defecto): el periodo de ese tiempo y ningún otro. Con un día, el periodo que
 *     CONTIENE ese día; con solo el año, el último periodo con dato de ese año (con una medida
 *     anual, el año mismo; con una trimestral, su último trimestre con dato). Si no lo hay, nada.
 *   · `vigente`: el último periodo con dato que no sea posterior al tiempo, aunque sea de antes
 *     (lo que rige: la última población publicada de un asentamiento). Con un día, el último que
 *     empieza ese día o antes; con solo el año, el último de ese año o de antes.
 * Sin año (lo último), las dos dan el último periodo con dato.
 */
export type ReglaTiempo = "exacto" | "vigente";

/** Los días que cubre un periodo, los dos incluidos, en forma canónica (`AAAA-MM-DD`). */
export interface IntervaloPeriodo {
  inicio: string;
  fin: string;
}

const MESES_DE: Readonly<Record<string, number>> = { semestral: 6, trimestral: 3, mensual: 1 };

function intervaloDias(periodo: string, frecuencia: Frecuencia): { inicio: Dia; fin: Dia } | null {
  if (frecuencia === "anual") {
    const anio = anioDeEtiquetaAnual(periodo) ?? NaN;
    return esAnio(anio) ? { inicio: { anio, mes: 1, dia: 1 }, fin: { anio, mes: 12, dia: 31 } } : null;
  }
  if (frecuencia === "diaria" || frecuencia === "semanal") {
    if (!esEtiquetaDeDia(periodo)) return null;
    const d = leerDia(periodo);
    if (!d) return null;
    return { inicio: d, fin: frecuencia === "diaria" ? d : sumarDias(d, 6) };
  }
  const e = etiquetaSubanual(periodo);
  if (!e || e.frecuencia !== frecuencia) return null;
  const { anio, n } = e;
  const meses = MESES_DE[e.frecuencia]!;
  if (!esAnio(anio) || n < 1 || n > 12 / meses || e.cifras !== (e.frecuencia === "mensual" ? 2 : 1)) return null;
  const mesInicio = (n - 1) * meses + 1;
  const mesFin = mesInicio + meses - 1;
  return { inicio: { anio, mes: mesInicio, dia: 1 }, fin: { anio, mes: mesFin, dia: diasDelMes(anio, mesFin) } };
}

/**
 * Los días que cubre un periodo de una frecuencia, o `null` si la etiqueta no es de esa frecuencia.
 * Etiquetas: `AAAA` (anual, de una a cuatro cifras y con signo), `AAAA-S1`..`S2`, `AAAA-T1`..`T4`,
 * `AAAA-M01`..`M12`, y `AAAA-MM-DD` (diaria: ese día; semanal: los siete días que empiezan en él,
 * que pueden acabar en el año siguiente). El año de un periodo es el de su inicio.
 */
export function intervaloDePeriodo(periodo: string, frecuencia: Frecuencia): IntervaloPeriodo | null {
  const i = intervaloDias(periodo, frecuencia);
  return i ? { inicio: escribirDia(i.inicio), fin: escribirDia(i.fin) } : null;
}

/**
 * El periodo de `periodos` (los que tienen dato de una medida, en cualquier orden) que corresponde
 * al tiempo `t` con la `regla` (ver `ReglaTiempo`). Lo usa el servidor por medida y nivel con
 * `exacto`, y por medida y ubicación con `vigente`. Las etiquetas que no son de su frecuencia no
 * cuentan. Entre dos que empiezan el mismo día, el que va después en `periodos`.
 */
export function periodoEnTiempo<P extends { periodo: string; frecuencia: Frecuencia }>(
  periodos: readonly P[],
  t: Tiempo,
  regla: ReglaTiempo = "exacto",
): P | null {
  const dia = t.instante !== null ? leerDia(t.instante) : null;
  if (t.instante !== null && !dia) return null;
  let mejor: P | null = null;
  let inicioMejor: Dia | null = null;
  for (const p of periodos) {
    const i = intervaloDias(p.periodo, p.frecuencia);
    if (!i) continue;
    let vale: boolean;
    if (dia) vale = regla === "vigente" ? cmpDia(i.inicio, dia) <= 0 : cmpDia(i.inicio, dia) <= 0 && cmpDia(dia, i.fin) <= 0;
    else if (t.anio === null) vale = true;
    else vale = regla === "vigente" ? i.inicio.anio <= t.anio : i.inicio.anio === t.anio;
    if (vale && (!inicioMejor || cmpDia(i.inicio, inicioMejor) >= 0)) {
      mejor = p;
      inicioMejor = i.inicio;
    }
  }
  return mejor;
}

/**
 * El tiempo que pide EXACTAMENTE este periodo (con la regla `exacto`): el año, si es anual; si no,
 * su primer día. `periodoEnTiempo(ps, tiempoDePeriodo(p))` es `p` cuando los periodos de `ps` no se
 * solapan (los de una misma frecuencia no lo hacen). `null` si la etiqueta no es de su frecuencia.
 */
export function tiempoDePeriodo(periodo: string, frecuencia: Frecuencia): Tiempo | null {
  const i = intervaloDias(periodo, frecuencia);
  if (!i) return null;
  return frecuencia === "anual" ? tiempoDeAnio(i.inicio.anio) : { anio: i.inicio.anio, instante: escribirDia(i.inicio) };
}

/**
 * Los periodos de `periodos` que NO son posteriores al tiempo `t`, en orden cronológico (por su
 * inicio; a igual inicio, en el orden de `periodos`): con un día, los que empiezan ese día o antes;
 * con solo el año, los que empiezan ese año o antes; sin año, todos. Es el «hasta, incluido» de una
 * ventana (el último es el de `periodoEnTiempo` con la regla `vigente`). Las etiquetas que no son de
 * su frecuencia no cuentan; con un día que no existe, ninguno.
 */
export function periodosHasta<P extends { periodo: string; frecuencia: Frecuencia }>(
  periodos: readonly P[],
  t: Tiempo,
): P[] {
  const dia = t.instante !== null ? leerDia(t.instante) : null;
  if (t.instante !== null && !dia) return [];
  const out: { p: P; inicio: Dia; orden: number }[] = [];
  periodos.forEach((p, orden) => {
    const i = intervaloDias(p.periodo, p.frecuencia);
    if (!i) return;
    const vale = dia ? cmpDia(i.inicio, dia) <= 0 : t.anio === null || i.inicio.anio <= t.anio;
    if (vale) out.push({ p, inicio: i.inicio, orden });
  });
  return out.sort((a, b) => cmpDia(a.inicio, b.inicio) || a.orden - b.orden).map((x) => x.p);
}

/**
 * Los periodos de `periodos` que empiezan en los años `desde`..`hasta`, ambos incluidos, en orden
 * cronológico (el eje `rango`). Las etiquetas que no son de su frecuencia no cuentan.
 */
export function periodosEnAnios<P extends { periodo: string; frecuencia: Frecuencia }>(
  periodos: readonly P[],
  desde: number,
  hasta: number,
): P[] {
  const out: { p: P; inicio: Dia; orden: number }[] = [];
  periodos.forEach((p, orden) => {
    const i = intervaloDias(p.periodo, p.frecuencia);
    if (i && i.inicio.anio >= desde && i.inicio.anio <= hasta) out.push({ p, inicio: i.inicio, orden });
  });
  return out.sort((a, b) => cmpDia(a.inicio, b.inicio) || a.orden - b.orden).map((x) => x.p);
}
