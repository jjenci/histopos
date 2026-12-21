// ─────────────────────────────────────────────────────────────────────────────
// LOS PERIODOS TIPADOS del servidor (generalización, fase 4, D11a; ING-42 en la app): un periodo del
// catálogo es su etiqueta, su FRECUENCIA (la de su celda, `catalogo_cobertura.frecuencia`, 177) y su
// PRIMER DÍA (`catalogo_cobertura.fechas`, `indicadores.fecha_de_periodo`). El año, el orden y qué
// periodo casa con un tiempo salen de esos dos datos, no de leer la etiqueta: son las reglas de
// `periodoEnTiempo`, `periodosHasta`, `periodosEnAnios` y `periodosDelEje` (`lib/core/tiempo.ts`,
// `lib/core/datos.ts`) con el intervalo calculado desde el primer día y la frecuencia.
//
// Desde D11b el cliente tampoco lee etiquetas para saber su año ni su orden: el catálogo le da el año de
// cada periodo (`IndicadorNivel.anios`) y la respuesta de `/api/datos`, el periodo tipado. Lo que queda de
// gramática de etiquetas vive en `lib/core/etiquetaPeriodo.ts`. Nada de aquí nombra un indicador, un
// nivel ni una fuente.
// ─────────────────────────────────────────────────────────────────────────────

import type { EjePedido } from "@/lib/core/datos";
import { anioDeFecha, compararFechas, esFrecuencia, normalizarFecha, type Frecuencia, type ReglaTiempo, type Tiempo } from "@/lib/core/tiempo";

/** Un periodo con su frecuencia, su año y su primer día (forma canónica, `AAAA-MM-DD` con signo). */
export interface PeriodoTipado {
  periodo: string;
  frecuencia: Frecuencia;
  anio: number;
  inicio: string;
}

/**
 * El periodo tipado de una etiqueta del catálogo con el primer día que trae la BD (`fechas[i]`, tal
 * como la escribe Postgres: `2024-04-01`, `4500-01-01 BC`). `null` si la BD no le da día (lo que
 * `fecha_de_periodo` no entiende): ese periodo no se sirve, como el que hoy no se dejaba leer.
 */
export function periodoTipado(periodo: string, frecuencia: Frecuencia, fecha: string | null | undefined): PeriodoTipado | null {
  const inicio = normalizarFecha(fecha);
  const anio = anioDeFecha(inicio);
  return inicio !== null && anio !== null ? { periodo, frecuencia, anio, inicio } : null;
}

// ─── Una celda sana ──────────────────────────────────────────────────────────

/** Lo que se mira de una celda de `catalogo_cobertura` para saber si se puede servir. */
export interface CeldaCruda {
  periodos: readonly unknown[] | null;
  fechas: readonly unknown[] | null;
  frecuencia: string | null;
}

/**
 * Por qué una celda del catálogo está TORCIDA, o `null` si está sana: su frecuencia es una del contrato y
 * trae un primer día por periodo (`fechas` alineada con `periodos`). Una torcida no se sirve: sin esto, una
 * `fechas` más corta emparejaría cada etiqueta con el día de otra y serviría algo torcido sin error.
 */
export function torceduraDeCelda(c: CeldaCruda): string | null {
  if (!esFrecuencia(c.frecuencia)) return `frecuencia ${c.frecuencia === null ? "nula" : `«${c.frecuencia}»`} desconocida`;
  const p = c.periodos?.length ?? 0;
  const f = c.fechas?.length ?? 0;
  return p === f ? null : `${p} periodos y ${f} fechas`;
}

/**
 * Las celdas sanas de un indicador; de cada torcida, un error claro en el registro y fuera (la celda queda
 * «sin serie»: lo que pida ese nivel, expresión y edición se resuelve como si no la hubiera).
 */
export function celdasSanas<C extends CeldaCruda & { nivel: string; source_id: string }>(indicador: string, celdas: readonly C[]): C[] {
  return celdas.filter((c) => {
    const torcedura = torceduraDeCelda(c);
    if (torcedura !== null) {
      console.error(`[datos] celda torcida en catalogo_cobertura (${indicador}, ${c.nivel}, ${c.source_id}): ${torcedura}; se trata como sin serie`);
    }
    return torcedura === null;
  });
}

// ─── El último día de un periodo ─────────────────────────────────────────────

/** Año (con signo, sin 0), mes y día. */
interface Dia {
  anio: number;
  mes: number;
  dia: number;
}

const leer = (fecha: string): Dia => {
  const m = /^(-?)(\d{4})-(\d{2})-(\d{2})$/.exec(fecha)!;
  return { anio: (m[1] ? -1 : 1) * Number(m[2]), mes: Number(m[3]), dia: Number(m[4]) };
};

const escribir = (d: Dia): string =>
  `${d.anio < 0 ? "-" : ""}${String(Math.abs(d.anio)).padStart(4, "0")}-${String(d.mes).padStart(2, "0")}-${String(d.dia).padStart(2, "0")}`;

/** Bisiesto en el gregoriano proléptico con numeración astronómica (la de Postgres y `lib/core/tiempo.ts`). */
function bisiesto(anio: number): boolean {
  const a = anio < 0 ? anio + 1 : anio;
  return a % 4 === 0 && (a % 100 !== 0 || a % 400 === 0);
}

const DIAS_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const diasDelMes = (anio: number, mes: number) => (mes === 2 && bisiesto(anio) ? 29 : DIAS_MES[mes - 1]!);

/** Los meses que dura un periodo de cada frecuencia de calendario. */
const MESES: Partial<Record<Frecuencia, number>> = { anual: 12, semestral: 6, trimestral: 3, mensual: 1 };

/**
 * El último día de un periodo desde su primer día y su frecuencia: el fin del mes que cierra el
 * semestre, el trimestre o el mes (el año: el 31 de diciembre); la semana, seis días después; el día,
 * él mismo. Es el `fin` de `intervaloDePeriodo` sin leer la etiqueta.
 */
export function finDePeriodo(inicio: string, frecuencia: Frecuencia): string {
  const d = leer(inicio);
  if (frecuencia === "diaria") return inicio;
  if (frecuencia === "semanal") {
    let { anio, mes, dia } = d;
    dia += 6;
    while (dia > diasDelMes(anio, mes)) {
      dia -= diasDelMes(anio, mes);
      mes += 1;
      if (mes > 12) {
        mes = 1;
        anio = anio === -1 ? 1 : anio + 1;
      }
    }
    return escribir({ anio, mes, dia });
  }
  const mesFin = Math.min(12, d.mes + (MESES[frecuencia] ?? 1) - 1);
  return escribir({ anio: d.anio, mes: mesFin, dia: diasDelMes(d.anio, mesFin) });
}

// ─── Qué periodos sirve un tiempo ────────────────────────────────────────────

/** `periodoEnTiempo` con los periodos tipados: el que casa con `t` según la regla (ver `ReglaTiempo`). */
export function periodoEnTiempoTipado<P extends PeriodoTipado>(periodos: readonly P[], t: Tiempo, regla: ReglaTiempo = "exacto"): P | null {
  const dia = t.instante !== null ? normalizarFecha(t.instante) : null;
  if (t.instante !== null && !dia) return null;
  let mejor: P | null = null;
  for (const p of periodos) {
    let vale: boolean;
    if (dia) {
      vale = compararFechas(p.inicio, dia) <= 0 && (regla === "vigente" || compararFechas(dia, finDePeriodo(p.inicio, p.frecuencia)) <= 0);
    } else if (t.anio === null) vale = true;
    else vale = regla === "vigente" ? p.anio <= t.anio : p.anio === t.anio;
    if (vale && (!mejor || compararFechas(p.inicio, mejor.inicio) >= 0)) mejor = p;
  }
  return mejor;
}

/** En orden cronológico (por su primer día; a igual día, en el orden en que llegan). */
function cronologico<P extends PeriodoTipado>(ps: readonly P[]): P[] {
  return ps.map((p, orden) => ({ p, orden }))
    .sort((a, b) => compararFechas(a.p.inicio, b.p.inicio) || a.orden - b.orden)
    .map((x) => x.p);
}

/** `periodosHasta` con los periodos tipados: los que no son posteriores a `t`, en orden cronológico. */
export function periodosHastaTipado<P extends PeriodoTipado>(periodos: readonly P[], t: Tiempo): P[] {
  const dia = t.instante !== null ? normalizarFecha(t.instante) : null;
  if (t.instante !== null && !dia) return [];
  return cronologico(periodos.filter((p) => (dia ? compararFechas(p.inicio, dia) <= 0 : t.anio === null || p.anio <= t.anio)));
}

/** `periodosEnAnios` con los periodos tipados: los que empiezan en `desde`..`hasta`, en orden cronológico. */
export function periodosEnAniosTipado<P extends PeriodoTipado>(periodos: readonly P[], desde: number, hasta: number): P[] {
  return cronologico(periodos.filter((p) => p.anio >= desde && p.anio <= hasta));
}

/**
 * `periodosDelEje` con los periodos tipados: el corte, la ventana o el rango (la regla del contrato,
 * `lib/core/datos.ts`). Con periodos de dos frecuencias LANZA, como aquella: es un fallo del llamante.
 */
export function periodosDelEjeTipado<P extends PeriodoTipado>(periodos: readonly P[], eje: EjePedido, regla: ReglaTiempo = "exacto"): P[] {
  const frecuencias = new Set(periodos.map((p) => p.frecuencia));
  if (frecuencias.size > 1) {
    throw new Error(`periodosDelEje: una medida en un nivel tiene UNA frecuencia, y llegan ${[...frecuencias].join(" y ")}`);
  }
  if (eje.tipo === "corte") {
    const p = periodoEnTiempoTipado(periodos, eje.tiempo, regla);
    return p ? [p] : [];
  }
  if (eje.tipo === "ventana") return eje.n >= 1 ? periodosHastaTipado(periodos, eje.hasta).slice(-eje.n) : [];
  return periodosEnAniosTipado(periodos, eje.desde, eje.hasta);
}
