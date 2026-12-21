// ─────────────────────────────────────────────────────────────────────────────
// Núcleo puro de la pantalla de Procesos: de los datos de una fuente al color
// con el que se pinta. Sin React y sin fetch, al estilo de `lib/core/`, para que
// las reglas que deciden "esto está mal" sean testeables una a una.
//
// La regla que gobierna el módulo: **`series_filtradas` no es un fallo.** Una
// serie filtrada está bien clasificada y fuera de alcance a propósito (los
// agregados "World" o "Euro area" del FMI, los niveles que no queremos). Si se
// pintara en ámbar, el panel gritaría por 34 series que nadie quiere, y el día
// que grite de verdad nadie mirará.
// ─────────────────────────────────────────────────────────────────────────────

import { memoPorIdioma } from "@/lib/core/porIdioma";
import { t, type Locale } from "@/lib/i18n";
import { formatearFijo } from "@/lib/i18n/formato";
import type {
  EstadoJob,
  EstadoRun,
  FuenteEstado,
  Salud,
  Vigilancia,
} from "./tipos";

/** Cuántos días puede pasar una fuente sin capturar antes de ser sospechosa.
 *  Se usa el doble de su frecuencia declarada: un retraso de un ciclo puede ser
 *  el calendario del proveedor; dos ya es raro. */
const DIAS_POR_FRECUENCIA: Record<string, number> = {
  diaria: 1,
  diario: 1,
  semanal: 7,
  quincenal: 15,
  mensual: 31,
  trimestral: 92,
  semestral: 183,
  anual: 366,
};

export function diasDeFrecuencia(frecuencia: string | null): number | null {
  if (!frecuencia) return null;
  return DIAS_POR_FRECUENCIA[frecuencia.trim().toLowerCase()] ?? null;
}

/** ¿La última captura lleva más del doble de su frecuencia declarada?
 *  Devuelve `false` cuando no se puede saber (frecuencia irregular, o fuente que
 *  no se ha capturado nunca): la ignorancia no es una alarma.
 *
 *  Es el PLAN B: la frecuencia viene de un texto libre del catálogo. Si el
 *  calendario de vigilancia (migración 146) declara el periodo de la fuente, manda
 *  `retrasada` de la vista y esta regla se calla, para no contar dos veces lo mismo
 *  con dos criterios distintos. */
export function capturaCaducada(f: FuenteEstado, ahora: Date = new Date()): boolean {
  if (f.vigilancia?.periodo_dias != null) return false;
  const dias = diasDeFrecuencia(f.update_frequency);
  if (dias === null || !f.ultima_captura) return false;
  const transcurridos = (ahora.getTime() - new Date(f.ultima_captura).getTime()) / 86_400_000;
  return transcurridos > dias * 2;
}

/** La vigilancia de la fuente, solo si cuenta para su salud: hay calendario, la
 *  fuente está `active` y el calendario está activo (`vigilada`). Una fuente
 *  pausada o sin calendario no se juzga por lo que la vigilancia diga de ella. */
function vigilanciaVigente(f: FuenteEstado): Vigilancia | null {
  const v = f.vigilancia;
  return v && f.ingestion_status === "active" && v.vigilada ? v : null;
}

/**
 * Salud de una fuente, en orden de gravedad.
 *
 * `inactiva` no es un estado malo: es una fuente catalogada de la que todavía no
 * sabemos ingerir (17 de las 22 hoy). Mezclarla con el error haría que el panel
 * naciera en rojo y no significara nada.
 *
 * Una fuente `descartada` también es `inactiva`, y además se mira antes que nada:
 * ya se ha decidido que no da series, así que ninguna de las reglas de abajo
 * («sin capturas», «sin adaptador») tiene nada que reclamar sobre ella.
 */
export function saludFuente(f: FuenteEstado, ahora: Date = new Date()): Salud {
  if (f.ingestion_status === "descartada") return "inactiva";
  if (f.ingestion_status === "retired") return "inactiva";

  // Error: algo que estaba funcionando ha dejado de hacerlo, o publicaríamos sin
  // amparo legal.
  if (f.ingestion_status === "active" && !f.licencia_ok) return "error";
  if (f.ultimo_run_estado === "failed") return "error";
  if (f.ultimo_job_estado === "failed" || f.ultimo_job_estado === "timeout") return "error";
  const v = vigilanciaVigente(f);
  if (v?.estado_vigilancia === "error") return "error";

  // Atención: pide una decisión humana, pero nada está roto.
  if (f.sin_mapear > 0) return "atencion";
  if (f.ingestion_status === "paused") return "atencion";
  if (v?.estado_vigilancia === "revision") return "atencion";
  if (v?.estado_vigilancia === "vencida") return "atencion";
  if (v?.estado_vigilancia === "retrasada") return "atencion";
  if (capturaCaducada(f, ahora)) return "atencion";

  if (f.tiene_adaptador && f.series_catalogadas > 0) return "ok";
  return "inactiva";
}

/** Motivo legible de la salud, para el `title` de la fila. Mismo orden que
 *  `saludFuente`, y por eso viven pegadas: si divergen, el tooltip miente. */
export function motivoSalud(f: FuenteEstado, ahora: Date = new Date(), locale: Locale = "es"): string {
  if (f.ingestion_status === "descartada")
    return t("ingestaUi.motivo.descartada", { motivo: String(f.descarte_motivo) }, locale);
  if (f.ingestion_status === "retired") return t("ingestaUi.motivo.retirada", undefined, locale);
  if (f.ingestion_status === "active" && !f.licencia_ok)
    return t("ingestaUi.motivo.activaSinLicencia", undefined, locale);
  if (f.ultimo_run_estado === "failed") return t("ingestaUi.motivo.runFallo", undefined, locale);
  if (f.ultimo_job_estado === "failed") return t("ingestaUi.motivo.jobFallo", undefined, locale);
  if (f.ultimo_job_estado === "timeout") return t("ingestaUi.motivo.jobTiempo", undefined, locale);
  const v = vigilanciaVigente(f);
  if (v?.estado_vigilancia === "error") {
    const n = v.errores_consecutivos;
    const error = v.ultimo_error || undefined;
    if (n > 0) {
      return error
        ? t("ingestaUi.motivo.comprobacionSeguidasError", { count: n, error }, locale)
        : t("ingestaUi.motivo.comprobacionSeguidas", { count: n }, locale);
    }
    return error
      ? t("ingestaUi.motivo.comprobacionError", { error }, locale)
      : t("ingestaUi.motivo.comprobacion", undefined, locale);
  }
  if (f.sin_mapear > 0) return t("ingestaUi.motivo.sinMapear", { count: f.sin_mapear }, locale);
  if (f.ingestion_status === "paused") return t("ingestaUi.motivo.pausada", undefined, locale);
  if (v?.estado_vigilancia === "revision")
    return t(
      "ingestaUi.motivo.revision",
      { motivo: v.motivo_revision ?? t("ingestaUi.motivo.sinMotivo", undefined, locale) },
      locale,
    );
  if (v?.estado_vigilancia === "vencida")
    return (v.dias_vencida ?? 0) > 0
      ? t("ingestaUi.motivo.vencida", { dias: v.dias_vencida ?? 0 }, locale)
      : t("ingestaUi.motivo.vencidaHoy", undefined, locale);
  if (v?.estado_vigilancia === "retrasada")
    return t("ingestaUi.motivo.retrasada", { dias: v.retraso_dias ?? 0 }, locale);
  if (capturaCaducada(f, ahora))
    return t("ingestaUi.motivo.caducada", { frecuencia: String(f.update_frequency) }, locale);
  if (f.tiene_adaptador && f.series_catalogadas > 0) return t("ingestaUi.motivo.alDia", undefined, locale);
  if (!f.tiene_adaptador) return t("ingestaUi.motivo.sinAdaptador", undefined, locale);
  return t("ingestaUi.motivo.sinSeries", undefined, locale);
}

// ── Vigilancia: lo que dice la columna «Próxima» y el botón «Comprobar ahora» ─

const formatosFecha = memoPorIdioma((locale) => ({
  corta: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "Europe/Madrid" }),
  conAnio: new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/Madrid",
  }),
  anio: new Intl.DateTimeFormat(locale, { year: "numeric", timeZone: "Europe/Madrid" }),
}));

/** "3 nov", y con año ("3 ene 2027") si no es el año de `ahora`: una fecha sin año a
 *  más de unos meses se lee como la del año en curso. Siempre en hora de Madrid. */
function fechaCorta(iso: string, ahora: Date, locale: Locale): string {
  const d = new Date(iso);
  const f = formatosFecha(locale);
  return f.anio.format(d) === f.anio.format(ahora) ? f.corta.format(d) : f.conAnio.format(d);
}

/**
 * Qué enseña la columna «Próxima»: cuándo toca comprobar la fuente.
 *
 * - futuro: «toca el 3 nov»; dentro de la gracia (ya tocaba, aún no está vencida): «toca ya»
 * - vencida: «vencida hace N d» (0 días: «vencida hoy»)
 * - manual: la fecha a secas, con un title que dice que nadie la comprueba
 * - sin calendario, pausada o sin fecha: «—»
 */
export function textoProxima(
  v: Vigilancia | null,
  ahora: Date = new Date(),
  locale: Locale = "es",
): { texto: string; title?: string } {
  if (!v || v.estado_vigilancia === "sin_calendario" || v.estado_vigilancia === "pausada")
    return { texto: "—" };
  if (!v.proxima_comprobacion) return { texto: "—" };
  if (v.metodo === "manual")
    return {
      texto: fechaCorta(v.proxima_comprobacion, ahora, locale),
      title: t("ingestaUi.proxima.manual", undefined, locale),
    };
  if (v.vencida) {
    const dias = v.dias_vencida ?? 0;
    return {
      texto: dias > 0
        ? t("ingestaUi.proxima.vencida", { dias }, locale)
        : t("ingestaUi.proxima.vencidaHoy", undefined, locale),
    };
  }
  if (new Date(v.proxima_comprobacion).getTime() > ahora.getTime())
    return { texto: t("ingestaUi.proxima.toca", { fecha: fechaCorta(v.proxima_comprobacion, ahora, locale) }, locale) };
  return { texto: t("ingestaUi.proxima.tocaYa", undefined, locale) };
}

/** Columna «Retraso»: días sobre el periodo en que publica la fuente. */
export function textoRetraso(v: Vigilancia | null, locale: Locale = "es"): string {
  const r = v?.retraso_dias;
  if (r == null) return "—";
  return r > 0 ? `+${r} d` : t("ingestaUi.proxima.faltan", { dias: -r }, locale);
}

/** Por qué «Comprobar ahora» no se puede usar, o `null` si se puede. Es el
 *  `title` del botón deshabilitado, y por eso vive aquí junto a la regla. */
export function motivoNoComprobar(f: FuenteEstado, disponible: boolean, locale: Locale = "es"): string | null {
  if (!disponible) return t("ingestaUi.comprobar.noDisponible", undefined, locale);
  const v = f.vigilancia;
  if (!v || v.estado_vigilancia === "sin_calendario") return t("ingestaUi.comprobar.sinCalendario", undefined, locale);
  if (!v.vigilada) return t("ingestaUi.comprobar.enPausa", undefined, locale);
  if (v.metodo === "manual") return t("ingestaUi.proxima.manual", undefined, locale);
  if (f.comprobando !== null) return t("ingestaUi.comprobar.enCurso", undefined, locale);
  if (!f.tiene_adaptador) return t("ingestaUi.comprobar.sinAdaptador", undefined, locale);
  return null;
}

export function puedeComprobar(f: FuenteEstado, disponible: boolean): boolean {
  return motivoNoComprobar(f, disponible) === null;
}

const CLASE_SALUD: Record<Salud, string> = {
  ok: "text-success",
  atencion: "text-warning",
  error: "text-danger",
  inactiva: "text-fg-subtle",
};

export function claseSalud(s: Salud): string {
  return CLASE_SALUD[s];
}

/** Color de un run. `running` va en acento (en vuelo), no en verde. */
export function claseRun(status: EstadoRun): string {
  switch (status) {
    case "published":
      return "text-success";
    case "failed":
      return "text-danger";
    case "rejected":
      return "text-danger";
    case "running":
      return "text-accent";
    case "proposed":
    case "validated":
      return "text-warning";
  }
}

export function claseJob(estado: EstadoJob): string {
  switch (estado) {
    case "succeeded":
      return "text-success";
    case "failed":
    case "timeout":
      return "text-danger";
    case "cancelled":
      return "text-warning";
    case "queued":
    case "claimed":
    case "running":
      return "text-accent";
  }
}

export function jobVivo(estado: EstadoJob): boolean {
  return estado === "queued" || estado === "claimed" || estado === "running";
}

/** Color de fondo de una celda de la tira de 30 días. El peor estado del día
 *  manda: un solo fallo entre veinte runs sigue siendo un día con un fallo. */
export function claseDia(d: { publicados: number; fallidos: number }): string {
  if (d.fallidos > 0) return "bg-danger";
  if (d.publicados > 0) return "bg-success";
  return "bg-surface-2";
}

// ── Formato ───────────────────────────────────────────────────────────────────

/** 1234567 → "1,2 M". Los contadores de observaciones llegan a millones y en una
 *  tabla de 22 filas los dígitos completos no dejan leer nada. */
export function compacto(n: number, locale: Locale = "es"): string {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) < 1000) return String(n);
  if (Math.abs(n) < 1_000_000) {
    const miles = n / 1000;
    return t("ingestaUi.formato.miles", { n: formatearFijo(miles, miles < 10 ? 1 : 0, locale) }, locale);
  }
  const millones = n / 1_000_000;
  return t("ingestaUi.formato.millones", { n: formatearFijo(millones, millones < 10 ? 1 : 0, locale) }, locale);
}

const UNIDADES: [number, Intl.RelativeTimeFormatUnit][] = [
  [60, "second"],
  [3600, "minute"],
  [86_400, "hour"],
  [2_592_000, "day"],
  [31_536_000, "month"],
  [Infinity, "year"],
];

const DIVISOR: Record<string, number> = {
  second: 1,
  minute: 60,
  hour: 3600,
  day: 86_400,
  month: 2_592_000,
  year: 31_536_000,
};

const formatoRelativo = memoPorIdioma((locale) => new Intl.RelativeTimeFormat(locale, { numeric: "auto" }));

/** "hace 3 h". Devuelve "nunca" en vez de una fecha vacía: en esta pantalla
 *  "nunca capturado" es información, no un hueco. */
export function hace(iso: string | null, ahora: Date = new Date(), locale: Locale = "es"): string {
  if (!iso) return t("ingestaUi.formato.nunca", undefined, locale);
  const segundos = (new Date(iso).getTime() - ahora.getTime()) / 1000;
  const abs = Math.abs(segundos);
  const unidad = UNIDADES.find(([limite]) => abs < limite)?.[1] ?? "year";
  const valor = Math.round(segundos / DIVISOR[unidad]);
  return formatoRelativo(locale).format(valor, unidad);
}

/** Los símbolos (`s`, `min`, `h`) son los mismos en todos los idiomas. */
export function duracion(desde: string | null, hasta: string | null): string {
  if (!desde) return "—";
  const fin = hasta ? new Date(hasta).getTime() : Date.now();
  const s = Math.max(0, Math.round((fin - new Date(desde).getTime()) / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${s % 60} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** Los cinco contadores que el pipeline deja en `normalization_runs.validations`.
 *  Se lee defensivamente: los runs anteriores a esta versión no los tienen. */
export function contadores(validations: Record<string, unknown> | null): {
  total: number;
  publicadas: number;
  no_mapeadas: number;
  filtradas: number;
  observaciones: number;
} {
  const n = (k: string) => {
    const v = validations?.[k];
    return typeof v === "number" ? v : 0;
  };
  return {
    total: n("series_total"),
    publicadas: n("series_publicadas"),
    no_mapeadas: n("series_no_mapeadas"),
    filtradas: n("series_filtradas"),
    observaciones: n("observaciones"),
  };
}
