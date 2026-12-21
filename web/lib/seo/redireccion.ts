// ─────────────────────────────────────────────────────────────────────────────
// La redirección permanente (308) de las formas no canónicas del urn de una ficha al urn
// canónico por código: `entidad:iso_3166_1_alpha2:ES` → `entidad:iso_3166_1_alpha3:ESP`.
// Sin ella, cada alias es una URL distinta con el mismo contenido (y solo el canonical las
// reúne). Pura: la página llama a `permanentRedirect` con lo que devuelve.
//
// Lo que NO redirige, a propósito:
//  - `entidad:id:N`: es la forma que usan los enlaces internos del workbench con su query
//    (`?anyo=…`), y un 308 hecho en la página lo perdería. Sigue siendo 200 con canonical.
//  - Sin urn canónico (la política no nombra la entidad), otros tipos de agente, urn
//    inválidos o inexistentes: siguen su camino (404 o la isla).
//  - La diferencia de codificación pura (`%3A` frente a `:`): Next entrega el parámetro ya
//    normalizado, así que no se puede distinguir desde la página y, si se intentara,
//    habría bucle. Se acepta cualquiera de las dos formas canónicas.
// ─────────────────────────────────────────────────────────────────────────────

import type { ResultadoFichaSeo } from "@/lib/agentes/seo";
import { LOCALE_DEFECTO, pathFicha, urnAPathCanonico } from "./sitio";

const FORMA_ID = /^entidad:id:\d+$/;

function decodificar(texto: string): string {
  try {
    return decodeURIComponent(texto);
  } catch {
    return texto;
  }
}

/** La ruta a la que redirigir con un 308, o `null` si la forma pedida ya es la canónica (o no se toca). */
export function urnRedireccion(
  parametro: string,
  resultado: ResultadoFichaSeo,
  locale: string = LOCALE_DEFECTO,
): string | null {
  if (resultado.tipo !== "entidad") return null;
  const canonico = resultado.ficha.urnCanonico;
  if (!canonico) return null;
  const pedido = decodificar(parametro).trim();
  if (FORMA_ID.test(pedido)) return null;
  // Formas aceptadas tal cual: con los `:` legibles y con todo codificado.
  if (parametro === urnAPathCanonico(canonico) || parametro === encodeURIComponent(canonico)) return null;
  if (pedido === canonico) return null;
  return pathFicha(canonico, locale);
}
