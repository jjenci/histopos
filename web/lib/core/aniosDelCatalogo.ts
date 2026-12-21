// ─────────────────────────────────────────────────────────────────────────────
// EL AÑO DE CADA PERIODO DE UNA LISTA DEL CATÁLOGO (generalización, fase 4, D11b; ING-42 en la app). El
// catálogo lista los periodos de cada nivel como etiquetas (`variantes[].niveles[].periodos`,
// `expresiones[].niveles[].periodos`); su año lo da el servidor, del primer día de cada periodo
// (`catalogo_cobertura.fechas`), en `anios`, alineado con `periodos` y comprimido en TRAMOS:
//
//   `[desde, hasta, porAnio]`  los años `desde`..`hasta`, seguidos, con `porAnio` periodos cada uno.
//   `[null, null, n]`          `n` periodos sin año conocido (una celda que el servidor descartó).
//
// Una serie anual de 1990 a 2024 es `[[1990, 2024, 1]]`; una mensual completa de 2000 a 2023 y nueve
// meses de 2024, `[[2000, 2023, 12], [2024, 2024, 9]]`. Así el catálogo apenas crece y el cliente ordena
// y funde listas sin leer las etiquetas. Puro y compartido por servidor y cliente.
// ─────────────────────────────────────────────────────────────────────────────

/** Un tramo de años de una lista de periodos (ver arriba). */
export type TramoAnios = [number, number, number] | [null, null, number];

/** Los años de una lista de periodos (en su orden), en tramos. */
export function tramosDeAnios(anios: readonly (number | null)[]): TramoAnios[] {
  // Primero, cuántos seguidos tiene cada año; luego, años consecutivos con la misma cuenta, juntos.
  const corridas: [number | null, number][] = [];
  for (const a of anios) {
    const ultima = corridas[corridas.length - 1];
    if (ultima && ultima[0] === a) ultima[1] += 1;
    else corridas.push([a, 1]);
  }
  const tramos: TramoAnios[] = [];
  for (const [a, n] of corridas) {
    const t = tramos[tramos.length - 1];
    if (a !== null && t && t[0] !== null && t[1] !== null && t[1] + 1 === a && t[2] === n) t[1] = a;
    else tramos.push(a === null ? [null, null, n] : [a, a, n]);
  }
  return tramos;
}

/**
 * Los años de una lista de `largo` periodos desde sus tramos, o `null` si no los hay o no cuadran con
 * la lista (un servidor anterior, o algo torcido): entonces quien ordena cae a la reserva.
 */
export function aniosDeTramos(tramos: unknown, largo: number): (number | null)[] | null {
  if (!Array.isArray(tramos)) return null;
  const out: (number | null)[] = [];
  for (const t of tramos) {
    if (!Array.isArray(t) || t.length !== 3) return null;
    const [desde, hasta, n] = t as unknown[];
    if (!Number.isInteger(n) || (n as number) < 1) return null;
    if (desde === null && hasta === null) {
      for (let i = 0; i < (n as number); i++) out.push(null);
      continue;
    }
    if (!Number.isInteger(desde) || !Number.isInteger(hasta) || (hasta as number) < (desde as number)) return null;
    for (let a = desde as number; a <= (hasta as number); a++) for (let i = 0; i < (n as number); i++) out.push(a);
    if (out.length > largo) return null;
  }
  return out.length === largo ? out : null;
}
