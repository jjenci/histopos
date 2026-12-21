// Parámetros de consulta que viajan como JSON (`variante`, `dim`).

/**
 * ¿Es un objeto plano cuyos valores son todos texto? Es la única forma válida de una
 * variante o de una expresión. `typeof === "object"` a secas dejaba pasar `[1]` o
 * `{"sexo":1}`, que luego no casan con ninguna serie: la ruta respondía 200 sin
 * filas a lo que era una petición mal formada.
 */
export function esObjetoDeTextos(v: unknown): v is Record<string, string> {
  return (
    typeof v === "object" && v !== null && !Array.isArray(v) &&
    Object.values(v).every((x) => typeof x === "string")
  );
}
