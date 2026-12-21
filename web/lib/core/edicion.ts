// ─────────────────────────────────────────────────────────────────────────────
// Lo que el solver de relaciones necesita saber de una ubicación para editarla:
// los valores observados de todos los campos del catálogo (con ellos calibra cada
// identidad y encadena unas con otras) y qué campos no pueden ser operandos porque su
// serie no permite obras derivadas (Bloque 5). Vivía inline en `InspectorPanel`; ahora
// lo comparten Inspector, Tabla y rejilla temporal para que editar desde cualquiera
// de los tres pase por el mismo solver con los mismos argumentos.
//
// Si un campo de dominio no se edita en una ubicación (con una elección, las cifras de un
// agregado) lo decide su dominio (`Dominio.bloqueoEdicion`, `lib/dominios/edicion.ts`).
// ─────────────────────────────────────────────────────────────────────────────

import { puedeDerivar } from "./licencias";
import { camposDelCatalogo, claveIndicador, metricaDeClave, type CampoKey } from "./relaciones";
import { celdasDeFila, ranuraDeClave, valorDe, type Fila } from "./fila";

export interface ArgumentosEdicion {
  valores: Record<CampoKey, number>;
  noDerivables: Set<CampoKey>;
}

export function argumentosDeEdicion(item: Fila): ArgumentosEdicion {
  const valores: Record<CampoKey, number> = {};
  for (const k of camposDelCatalogo()) {
    const metrica = metricaDeClave(k);
    if (!metrica) continue;
    const v = valorDe(item, metrica);
    if (typeof v === "number" && Number.isFinite(v)) valores[k] = v;
  }
  const noDerivables = new Set<CampoKey>();
  for (const [clave, celda] of celdasDeFila(item)) {
    const ranura = ranuraDeClave(clave);
    if (celda.licencia && ranura !== null && !puedeDerivar(celda.licencia)) noDerivables.add(claveIndicador(ranura));
  }
  return { valores, noDerivables };
}
