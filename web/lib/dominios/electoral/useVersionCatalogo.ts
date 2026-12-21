"use client";

import { useSyncExternalStore } from "react";
import { suscribirCatalogoElectoral, versionCatalogoElectoral } from "./catalogo";

/**
 * La versión del catálogo electoral registrado (`catalogo.ts`): cambia cuando llega. Para lo que se
 * calcula con él sin pedirlo (las capacidades de los paneles; lo pide `useElecciones`), sin depender de
 * React Query (fase 5, P5).
 */
export function useVersionCatalogoElectoral(): number {
  return useSyncExternalStore(suscribirCatalogoElectoral, versionCatalogoElectoral, versionCatalogoElectoral);
}
