// Validación de los argumentos de un job contra el catálogo (`ops.comando.params`).
//
// Puro, sin BD: lo prueba un test y lo usa `encolarJob`. No es la barrera de
// seguridad —esa es la lista blanca del worker—, pero el catálogo ya dice qué
// parámetros tiene cada comando y de qué tipo, y encolar algo que no los cumple
// solo sirve para que falle dos segundos después y lejos de quien lo pidió.

import type { ParamCatalogo } from "./queries/jobs";

export type ArgsJob = Record<string, string | number | boolean>;

/**
 * Los argumentos ya normalizados (textos recortados), o el motivo por el que no
 * valen. `fuentes` son las que tienen adaptador (`enum_fuente`).
 */
export function validarArgs(
  params: readonly ParamCatalogo[],
  args: Readonly<Record<string, unknown>>,
  fuentes: readonly string[],
): { ok: true; args: ArgsJob } | { ok: false; motivo: string } {
  const porNombre = new Map(params.map((p) => [p.nombre, p]));
  const sobra = Object.keys(args).find((k) => !porNombre.has(k));
  if (sobra !== undefined) return { ok: false, motivo: `El comando no tiene el parámetro "${sobra}"` };

  const out: ArgsJob = {};
  for (const p of params) {
    const crudo = args[p.nombre];
    const v = typeof crudo === "string" ? crudo.trim() : crudo;
    if (v === undefined || v === null || v === "") {
      if (p.requerido) return { ok: false, motivo: `Falta el parámetro "${p.nombre}"` };
      continue;
    }
    switch (p.tipo) {
      case "int":
        if (typeof v !== "number" || !Number.isInteger(v)) {
          return { ok: false, motivo: `"${p.nombre}" tiene que ser un número entero` };
        }
        break;
      case "bool":
        if (typeof v !== "boolean") return { ok: false, motivo: `"${p.nombre}" tiene que ser sí o no` };
        break;
      case "enum_fuente":
        if (typeof v !== "string" || !fuentes.includes(v)) {
          return { ok: false, motivo: `"${String(v)}" no es una fuente con adaptador` };
        }
        break;
      default:
        if (typeof v !== "string") return { ok: false, motivo: `"${p.nombre}" tiene que ser texto` };
        if (p.opciones && p.opciones.length > 0 && !p.opciones.includes(v)) {
          return { ok: false, motivo: `"${v}" no es una opción de "${p.nombre}"` };
        }
    }
    out[p.nombre] = v as string | number | boolean;
  }
  return { ok: true, args: out };
}
