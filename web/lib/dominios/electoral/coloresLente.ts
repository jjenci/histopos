/**
 * Los colores de las lentes electorales (fase 5, P6b: un solo camino de color en el mapa). Cada
 * lente electoral da aquí su {unidad → color} a partir de las filas que ya tiene el cliente, y el
 * mapa los pinta por el camino general (`coloresOverride`, el modo de colores propios), como pinta
 * los de un indicador, una consulta, unas clases o el Gobierno. Antes los calculaba el propio
 * envoltorio de MapLibre (`components/ElectionMap.tsx`) leyendo los resultados con forma electoral.
 *
 * - Ganador: el color del partido más votado de cada unidad (`ganador` de la fila, tal cual: el
 *   desempate entre empatados es el que traen las filas).
 * - Ganador con su ventaja: el mismo color, más o menos fundido con el fondo del mapa según la
 *   ventaja sobre el 2.º (normalizada al margen máximo de la vista).
 * - Podio: el color del partido en el puesto 1.º, 2.º o 3.º por votos.
 * - Participación: una medida numérica más, pintada con el mecanismo general de clases
 *   (`lib/core/clasesDato.ts`) y su clasificación por defecto (`CLASES_PARTICIPACION`): las cinco de
 *   siempre.
 *
 * El color de cada partido es el que traen sus filas (el de la BD, `v_partido`; ver P10a). Funciones
 * puras: las usan los descriptores de las lentes (`descriptoresLente.ts`) y sus leyendas
 * (`ui/Leyendas.tsx`), que así no pueden contar un color distinto del que pinta el mapa.
 */
import { colorDeClase, type ClaseDato } from "@/lib/core/clasesDato";
import type { Fila } from "@/lib/core/fila";
import { colorDePaso, interpolarRampa, pasosDeClases, RAMPA_SECUENCIAL } from "@/lib/map/rampas";
import { TOKENS_POR_DEFECTO } from "@/lib/map/tokensMapa";
import { resultadoDe, type BloqueElectoral } from "./tipos";

/** Un color por unidad, por su `clave` (lo que pinta el mapa con `coloresOverride`). */
export type ColorUnidad = { clave: string; color: string };

/** Las filas que traen el resultado electoral: las únicas que pinta una lente electoral. */
function resultados(filas: readonly Fila[]): Fila[] {
  return filas.filter((f) => resultadoDe(f) !== null);
}

/**
 * ¿La fila tiene un resultado que enseñe una lente electoral (un ganador o una participación)? Es lo
 * que decide si el valor de un grupo ya se está viendo en el mapa (y su relleno de identidad sobra).
 */
export function conResultado(f: Fila): boolean {
  const b = resultadoDe(f);
  return b !== null && (b.ganador != null || b.participacion != null);
}

// ─── Ganador ────────────────────────────────────────────────────────────────

/** El color del partido ganador de cada unidad con resultado y ganador, en el orden de las filas. */
export function coloresGanador(filas: readonly Fila[]): ColorUnidad[] {
  const out: ColorUnidad[] = [];
  for (const f of filas) {
    const g = resultadoDe(f)?.ganador;
    if (!g) continue;
    out.push({ clave: f.clave, color: g.color });
  }
  return out;
}

/** Los partidos que ganan alguna de las filas, con su color, en el orden en que aparecen (la leyenda). */
export function ganadoresDe(filas: readonly Fila[]): { sigla: string; color: string }[] {
  const vistos = new Map<string, string>();
  for (const f of filas) {
    const g = resultadoDe(f)?.ganador;
    if (g && !vistos.has(g.sigla)) vistos.set(g.sigla, g.color);
  }
  return [...vistos.entries()].map(([sigla, color]) => ({ sigla, color }));
}

// ─── Ganador con su ventaja ─────────────────────────────────────────────────

/** Suelo de la intensidad del ganador gradual: hasta el empate técnico se lee su partido. */
export const INTENSIDAD_MINIMA_GRADUAL = 0.2;

/**
 * El color de un ganador con intensidad `t` (0…1): su color mezclado, en OKLab, con el `fondo` del
 * mapa. `t` = 1 es el color pleno; menos, se acerca al fondo («poco» se funde con él, como en la
 * rampa secuencial, §4.2). La usa la leyenda para la misma muestra.
 */
export function colorGradual(color: string, t: number, fondo: string): string {
  return interpolarRampa([fondo, color], t);
}

/**
 * Cada unidad con el color de su partido ganador con intensidad proporcional a la **ventaja del
 * ganador sobre el 2.º** (en puntos de % de voto válido), normalizada al margen máximo de la vista.
 * Victoria holgada → color pleno; victoria ajustada → cerca de `fondo`, el gris de contexto del mapa
 * (`--map-fuera`, que en oscuro es oscuro: antes se mezclaba con blanco y en oscuro las victorias
 * ajustadas salían como pasteles brillantes). Con un suelo (t ≥ 0,2) para que el ganador siga siendo
 * legible incluso en empates técnicos.
 */
export function coloresGanadorGradual(
  filas: readonly Fila[],
  fondo: string = TOKENS_POR_DEFECTO.claro.fuera,
): ColorUnidad[] {
  const items = resultados(filas);
  const margenDe = (it: BloqueElectoral): number | null => {
    if (!it.ganador) return null;
    const ord = [...it.partidos].sort((a, b) => b.pct - a.pct);
    if (ord.length === 0) return null;
    return Math.max(0, ord[0].pct - (ord[1]?.pct ?? 0));
  };

  let max = 0;
  for (const f of items) {
    const m = margenDe(resultadoDe(f)!);
    if (m != null && m > max) max = m;
  }
  if (max === 0) max = 1;

  const out: ColorUnidad[] = [];
  for (const f of items) {
    const it = resultadoDe(f)!;
    const m = margenDe(it);
    if (m == null || !it.ganador) continue;
    const t = INTENSIDAD_MINIMA_GRADUAL + (1 - INTENSIDAD_MINIMA_GRADUAL) * (m / max);
    out.push({ clave: f.clave, color: colorGradual(it.ganador.color, t, fondo) });
  }
  return out;
}

// ─── Podio ──────────────────────────────────────────────────────────────────

/** El color del partido en el puesto `rank` (1.º, 2.º o 3.º) por votos de cada unidad. */
export function coloresPodio(filas: readonly Fila[], rank: 1 | 2 | 3): ColorUnidad[] {
  const out: ColorUnidad[] = [];
  for (const f of filas) {
    const r = resultadoDe(f);
    if (!r) continue;
    // Ordena defensivamente por votos antes de elegir (estable: los empatados, como vienen).
    const p = [...r.partidos].sort((a, b) => b.votos - a.votos)[rank - 1];
    if (!p) continue;
    out.push({ clave: f.clave, color: p.color });
  }
  return out;
}

// ─── Participación ──────────────────────────────────────────────────────────

/**
 * Cortes de la participación (0…1) de su clasificación por defecto: por debajo del primero, la
 * primera clase; un valor igual a un corte va a la clase de ARRIBA (60 % exacto es «60–65»).
 * Calibrados para unas generales españolas (ELL-66, UI-67): pasar a la leyenda general es la
 * decisión D-4 del dueño, no tomada.
 */
export const CORTES_PARTICIPACION = [0.6, 0.65, 0.7, 0.75] as const;

/**
 * El mayor número de coma flotante por debajo de `x` (> 0). Las clases generales (`ClaseDato.hasta`)
 * tienen el límite superior INCLUSIVO y los cortes de la participación lo excluyen: con este límite,
 * `v <= anterior(corte)` es exactamente `v < corte` para cualquier número.
 */
function anterior(x: number): number {
  const f = new Float64Array([x]);
  const b = new BigInt64Array(f.buffer);
  b[0] -= BigInt(1);
  return f[0];
}

/**
 * La clasificación por defecto de la participación: cinco clases (menos del 60 %, 60–65, 65–70,
 * 70–75 y 75 % o más) en los pasos {2,4,5,6,8} de la rampa secuencial del tema (`pasosDeClases(5)`),
 * los de siempre. La lente de participación la pinta con `coloresPorClase` (`lib/core/lens.ts`).
 */
export const CLASES_PARTICIPACION: readonly ClaseDato[] = (() => {
  const n = CORTES_PARTICIPACION.length + 1;
  const pasos = pasosDeClases(n);
  return pasos.map((paso, i) => ({
    id: `participacion-${i + 1}`,
    label: String(i + 1),
    color: colorDePaso(paso, RAMPA_SECUENCIAL.claro),
    paso,
    hasta: i < CORTES_PARTICIPACION.length ? anterior(CORTES_PARTICIPACION[i]) : null,
  }));
})();

/**
 * Los colores de las cinco clases de participación en la rampa `pasos` (los `--seq-*` vigentes), los
 * mismos con que las pinta `coloresPorClase` (`colorDeClase`). Los lee su leyenda.
 */
export function coloresParticipacion(pasos: readonly string[] = RAMPA_SECUENCIAL.claro): string[] {
  return CLASES_PARTICIPACION.map((c) => colorDeClase(c, pasos));
}
