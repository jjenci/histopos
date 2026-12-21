// ─────────────────────────────────────────────────────────────────────────────
// Solapamiento dentro de un ámbito: el guard del doble conteo.
//
// Con miembros de un solo nivel la suma de un ámbito nunca podía contar dos veces la
// misma población. Con miembros multinivel sí: un ámbito con Cataluña Y Barcelona
// suma Barcelona dos veces, y el resultado no tiene ninguna marca que lo delate — es
// un número plausible y equivocado. El riesgo estaba anotado en el diseño de la Fase 4
// («mezclar niveles → doble conteo») y es la razón por la que aquélla se quedó en un
// nivel por ámbito.
//
// La regla: GANA EL MÁS GRUESO. Si un miembro está contenido en otro, el contenido no
// suma — pero tampoco desaparece en silencio: se devuelve quién lo cubre para que la
// interfaz lo diga. Descartarlo sin avisar es la peor de las opciones, porque deja una
// cifra correcta con una lista que no la explica.
// ─────────────────────────────────────────────────────────────────────────────

import { esFusion } from "./ambito";
import type { Hierarchy } from "./hierarchy";
import type { Miembro } from "@/lib/types";

/** Un miembro que no suma porque otro del mismo ámbito ya lo contiene. */
export interface Cubierto {
  /** El miembro que queda fuera de la suma. */
  miembro: Miembro;
  /** El ancestro, también miembro del ámbito, que lo absorbe. */
  por: Miembro;
}

const clave = (m: Miembro) => `${m.nivel}:${m.codigo}`;

/**
 * Los miembros contenidos en otro miembro del mismo ámbito.
 *
 * Una fusión se trata como opaca: no cuelga de la jerarquía oficial (`parentOf` no la
 * resuelve) y sus propios miembros ya desaparecieron del mapa al fusionarse.
 */
export function cubiertos(miembros: readonly Miembro[], h: Hierarchy): Cubierto[] {
  if (miembros.length < 2) return [];

  const porClave = new Map(miembros.map((m) => [clave(m), m] as const));
  const out: Cubierto[] = [];

  for (const m of miembros) {
    if (esFusion(m.codigo)) continue;
    for (const a of h.ancestros(m.codigo, m.nivel)) {
      const cubridor = porClave.get(clave(a));
      // Un ámbito puede repetir el mismo par; no se cubre a sí mismo.
      if (cubridor && clave(cubridor) !== clave(m)) {
        out.push({ miembro: m, por: cubridor });
        break; // basta el ancestro más cercano que esté en el ámbito
      }
    }
  }
  return out;
}

/** Los miembros que SÍ suman: los de arriba y los que no cuelgan de ninguno. */
export function miembrosQueSuman(miembros: readonly Miembro[], h: Hierarchy): Miembro[] {
  const fuera = new Set(cubiertos(miembros, h).map((c) => clave(c.miembro)));
  return fuera.size === 0 ? [...miembros] : miembros.filter((m) => !fuera.has(clave(m)));
}
