// ─────────────────────────────────────────────────────────────────────────────
// El almacén de `datamaps-layout`, con una llave: cuándo se puede ESCRIBIR.
//
// `persist` escribe el estado entero en cada `set()`, haya rehidratado o no. Con
// `skipHydration`, cualquier `set()` anterior a `rehydrate()` —y los hay: los
// efectos de los hijos corren antes que el del shell— guardaba los valores de
// fábrica ENCIMA de lo que el usuario tenía, y la rehidratación leía eso. Lo mismo
// al abrir un enlace ajeno: la «suspensión» de las fusiones propias las borraba.
//
// Por eso se arranca en pausa. Quien decide la vista al arrancar (`useVistaUrl`)
// reanuda cuando lo que hay en memoria es de verdad lo del usuario, y vuelve a
// pausar mientras se mira un enlace compartido.
// ─────────────────────────────────────────────────────────────────────────────

import type { StateStorage } from "zustand/middleware";

let escribe = false;

export function pausarPersistencia() {
  escribe = false;
}

export function reanudarPersistencia() {
  escribe = true;
}

export const almacenLayout: StateStorage = {
  getItem: (clave) => localStorage.getItem(clave),
  setItem: (clave, valor) => {
    if (escribe) localStorage.setItem(clave, valor);
  },
  removeItem: (clave) => localStorage.removeItem(clave),
};
