// ─────────────────────────────────────────────────────────────────────────────
// Lecturas que pueden faltar sin que la pantalla se caiga.
//
// La app y la ingesta viven en repos distintos y se despliegan por separado: la web
// puede estar arriba antes de que se aplique la migración que crea una vista. Para
// lo que es un EXTRA (la vigilancia, migración 146) eso no puede tumbar la
// pantalla entera; para el resto del esquema (`ops.job`…) sí sigue siendo un
// «faltan migraciones» (ver `esEsquemaPendiente` en `respuesta.ts`).
//
// Por eso esto es estrecho a propósito: traga SOLO «la relación X no existe» y
// solo si X es la vista pedida. Un `42P01` de otra tabla, un `42703` (columna que
// falta: un bug de la consulta), un `42501` (sin permiso) o un error sin código
// se relanzan tal cual.
// ─────────────────────────────────────────────────────────────────────────────

function codigo(e: unknown): string | undefined {
  return typeof e === "object" && e !== null && "code" in e
    ? String((e as { code: unknown }).code)
    : undefined;
}

/** ¿Es el «relation … does not exist» de esta vista y no de otra relación? */
export function faltaLaVista(e: unknown, vista: string): boolean {
  if (codigo(e) !== "42P01") return false;
  const mensaje = e instanceof Error ? e.message : "";
  // Postgres: `relation "ops.v_calendario" does not exist`. Se busca el nombre
  // como palabra entera para que `v_calendario_x` no cuente como `v_calendario`.
  const escapado = vista.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\w])${escapado}($|[^\\w])`).test(mensaje);
}

/**
 * Ejecuta `leer`; si falla porque la vista no existe, devuelve `vacio` y
 * `disponible: false`. Cualquier otro error se relanza.
 */
export async function conVistaOpcional<T>(
  leer: () => Promise<T>,
  vacio: T,
  vista: string,
): Promise<{ datos: T; disponible: boolean }> {
  try {
    return { datos: await leer(), disponible: true };
  } catch (e) {
    if (faltaLaVista(e, vista)) return { datos: vacio, disponible: false };
    throw e;
  }
}
