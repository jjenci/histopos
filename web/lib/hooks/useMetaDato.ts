"use client";

import { useSyncExternalStore } from "react";
import { suscribirMetaDato, versionMetaDato } from "@/lib/core/metaDato";

/** En servidor y al hidratar, el registro vacío: así el HTML no depende de lo que haya leído el proceso. */
const versionServidor = () => 0;

/**
 * La versión del registro de metadatos del dato (`lib/core/metaDato.ts`), para que un componente
 * que los lea al pintar se repinte cuando llegan (el script de arranque o el catálogo completo).
 */
export function useVersionMetaDato(): number {
  return useSyncExternalStore(suscribirMetaDato, versionMetaDato, versionServidor);
}
