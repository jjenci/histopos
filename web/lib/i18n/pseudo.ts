/**
 * Pseudo-locale de comprobación: cada texto de `en`, envuelto en `⟦…⟧`. Se activa al compilar con
 * `NEXT_PUBLIC_I18N_PSEUDO=1` y lo usa `e2e/en.test.mjs`: en una pantalla bajo `/en`, un texto de
 * la interfaz sin corchetes es una cadena cableada o un `locale` olvidado. Las dos cosas se
 * verían en español sin dar ningún error.
 */
import type { Diccionario } from ".";

function envolver<T>(nodo: T): T {
  if (typeof nodo === "string") return `⟦${nodo}⟧` as T;
  return Object.fromEntries(Object.entries(nodo as object).map(([k, v]) => [k, envolver(v)])) as T;
}

export function pseudolocalizar(diccionario: Diccionario): Diccionario {
  return envolver(diccionario);
}
