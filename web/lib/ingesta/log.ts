// ─────────────────────────────────────────────────────────────────────────────
// Acumulador del log en vivo. Puro y sin React: recibe lo que devuelve la cola
// por cursor y mantiene la lista que se pinta.
//
// Existe aparte porque las tres formas de equivocarse aquí son silenciosas y
// desagradables: duplicar líneas al reintentar, perder líneas al retroceder el
// cursor, y crecer sin límite hasta que la pestaña se arrastra en una ingesta de
// dos horas. Las tres tienen test.
// ─────────────────────────────────────────────────────────────────────────────

export interface LineaLog {
  id: number;
  ts: string;
  stream: string;
  linea: string;
}

export interface EstadoLog {
  lineas: LineaLog[];
  cursor: number;
}

/** Tope de líneas en memoria. Se conserva la cola, que es la que interesa
 *  mirando un proceso en vivo; el log completo siempre está en `ops.job_log`. */
export const MAX_LINEAS = 2000;

export const LOG_VACIO: EstadoLog = { lineas: [], cursor: 0 };

export function acumular(
  prev: EstadoLog,
  nuevas: LineaLog[],
  max: number = MAX_LINEAS,
): EstadoLog {
  if (nuevas.length === 0) return prev;

  // El cursor solo avanza. Si una respuesta llega tarde y trae líneas ya vistas
  // (reintento, doble refresco), se descartan en vez de duplicarse.
  const frescas = nuevas.filter((l) => l.id > prev.cursor);
  if (frescas.length === 0) return prev;

  const lineas = [...prev.lineas, ...frescas];
  const cursor = Math.max(prev.cursor, ...frescas.map((l) => l.id));

  return {
    lineas: lineas.length > max ? lineas.slice(lineas.length - max) : lineas,
    cursor,
  };
}

/** Al cambiar de job hay que soltar el log anterior: sin esto, seleccionar otro
 *  job mezclaría dos salidas con cursores incompatibles. */
export function reiniciar(): EstadoLog {
  return LOG_VACIO;
}
