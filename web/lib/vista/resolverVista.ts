// De un `?vista=` a un paquete (tarea 15): el slug de una vista de sistema (síncrono, sin
// red) o el uuid de una guardada (una petición a `/api/escenarios/:id`). Vive aparte de
// `useVistaUrl` para poder probarse sin React.

import { cargarEscenario } from "@/lib/query/useEscenarios";
import { esUuid, sanearVista, type OrigenVista, type VistaPaquete } from "@/lib/core/vistas";
import { vistaSistema } from "@/lib/core/vistasSistema";
import type { WorkspacePayload } from "@/lib/store/types";
import { esWorkspaceVigente } from "@/lib/store/workspaceSlice";
import { localeDelDocumento } from "@/lib/i18n";

export interface VistaResuelta {
  paquete: VistaPaquete;
  origen: OrigenVista;
}

/**
 * Lo que resuelve una vista guardada con una versión anterior de la aplicación (otro schema):
 * existe, pero no se abre ni se traduce, igual que un escenario (`aplicarWorkspace`).
 */
export const VISTA_ANTERIOR = "anterior";

/**
 * El paquete de una vista guardada a partir de la fila de escenario que la contiene; `null` si
 * no es una vista y `VISTA_ANTERIOR` si se guardó con otro schema.
 */
export function paqueteDeEscenario(esc: {
  id: string;
  nombre: string;
  payload: unknown;
}): VistaPaquete | typeof VISTA_ANTERIOR | null {
  const p = esc.payload as Partial<WorkspacePayload> | null;
  if (!p || typeof p !== "object" || !p.vistaGuardada || typeof p.vistaGuardada !== "object") return null;
  if (!esWorkspaceVigente(p)) return VISTA_ANTERIOR;
  // El id y el nombre son los de la fila (se pueden renombrar sin crear otra versión).
  return sanearVista({ ...p.vistaGuardada, id: esc.id, nombre: esc.nombre }, localeDelDocumento());
}

/**
 * `null` si la vista no existe (un slug desconocido, un uuid borrado o que no es una vista);
 * `VISTA_ANTERIOR` si es una guardada con una versión anterior de la aplicación.
 */
export async function resolverVista(id: string): Promise<VistaResuelta | typeof VISTA_ANTERIOR | null> {
  const defecto = vistaSistema(id, localeDelDocumento());
  if (defecto) return { paquete: defecto, origen: "defecto" };
  if (!esUuid(id)) return null;
  try {
    const esc = await cargarEscenario(id);
    const paquete = paqueteDeEscenario(esc);
    return paquete === VISTA_ANTERIOR ? paquete : paquete ? { paquete, origen: "guardada" } : null;
  } catch {
    return null;
  }
}
