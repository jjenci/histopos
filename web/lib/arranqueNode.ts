// La comprobación del entorno al arrancar, solo en el runtime de Node (ver
// `instrumentation.ts`). Separada para que el compilador no la vea desde el bundle Edge.

import { arranqueEstricto, comprobarEntorno } from "@/lib/core/arranque";

export async function comprobarAlArrancar(): Promise<void> {
  const { errores, avisos } = comprobarEntorno(process.env, process.env.NODE_ENV === "production");
  for (const a of avisos) console.warn(`[arranque] ${a}`);
  if (errores.length === 0) return;
  for (const e of errores) console.error(`[arranque] ${e}`);
  if (!arranqueEstricto(process.env)) {
    console.warn("[arranque] DATAMAPS_ARRANQUE=avisar: la configuración de producción no es válida, pero se arranca igual");
    return;
  }
  // `throw` desde `register` lo registra Next pero no siempre detiene el servidor
  // standalone: salir explícitamente es lo único que garantiza que no se sirva nada.
  console.error("[arranque] la configuración de producción no es válida: el servidor no arranca");
  process.exit(1);
}
