/**
 * Expresiones de las capas de grupo del mapa. Todos los grupos se dibujan con DOS capas
 * (relleno y borde), no dos por grupo: con cientos de grupos, una capa por grupo hundía
 * MapLibre. El color y la opacidad de cada código salen de un `match`.
 */

/** Lo mínimo de un grupo que hace falta para dibujarlo. */
export interface GrupoParaCapa {
  id: string;
  color: string;
  codigos: string[];
}

export function groupFilter(codigos: string[]): unknown[] {
  return codigos.length > 0
    ? ["in", ["get", "clave"], ["literal", codigos]]
    : ["==", ["get", "clave"], "__none__"];
}

/** Opacidad del relleno de identidad de un grupo (0 = lo pinta ya su propio valor). */
export function opacidadRelleno(porValor: boolean) {
  return porValor ? 0 : 0.42;
}

/**
 * Pinta de cada código: el color y la opacidad de su grupo. Un código en varios grupos
 * se queda con el ÚLTIMO, que es el que antes quedaba encima al apilar una capa por grupo.
 */
export function expresionesGrupos(groups: GrupoParaCapa[], porValor: ReadonlySet<string>) {
  const pinta = new Map<string, { color: string; opacidad: number }>();
  for (const g of groups) {
    const opacidad = opacidadRelleno(porValor.has(g.id));
    for (const c of g.codigos) pinta.set(c, { color: g.color, opacidad });
  }
  const codigos = [...pinta.keys()];
  if (codigos.length === 0) {
    return { filter: groupFilter([]), color: "#000000" as unknown, opacidad: 0 as unknown };
  }
  const color: unknown[] = ["match", ["get", "clave"]];
  const opacidad: unknown[] = ["match", ["get", "clave"]];
  for (const [c, p] of pinta) {
    color.push(c, p.color);
    opacidad.push(c, p.opacidad);
  }
  color.push("#000000");
  opacidad.push(0);
  return { filter: groupFilter(codigos), color: color as unknown, opacidad: opacidad as unknown };
}
