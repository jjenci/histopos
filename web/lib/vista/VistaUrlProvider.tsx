"use client";

// El estado «estoy viendo un enlace ajeno» lo produce `useVistaUrl` en el shell y
// lo consume el chip de la cabecera. Va por contexto y NO por el store: es del
// arranque de esta pestaña, no de la vista, y la vista es lo único que el store
// debe saber serializar.

import { createContext, useContext } from "react";
import { useVistaUrl, type EstadoEnlace } from "./useVistaUrl";

interface Valor {
  enlace: EstadoEnlace;
  volverALoMio: () => void | Promise<void>;
}

const SIN_ENLACE: Valor = {
  enlace: { activo: false, cargando: false, error: null, conLoSuyo: true },
  volverALoMio: () => {},
};

const Ctx = createContext<Valor>(SIN_ENLACE);

export function VistaUrlProvider({ children }: { children: React.ReactNode }) {
  const valor = useVistaUrl();
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export const useEnlaceCompartido = () => useContext(Ctx);
