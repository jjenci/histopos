// ─────────────────────────────────────────────────────────────────────────────
// «Resetear todo»: devuelve el workbench al estado de fábrica.
//
// No se recorre el store slice a slice: el mapa es un singleton y buena parte del
// estado (versiones, simulaciones, frontera, selección) no se persiste, así que lo
// fiable es borrar lo que el navegador guardó y recargar SIN parámetros de vista.
// Con la persistencia en pausa, ningún `set()` posterior al borrado lo reescribe
// antes de que la página se descargue.
//
// Se conservan dos cosas que no son trabajo del usuario sino preferencias de la
// casa: el tema (clave aparte, `datamaps-theme`) y haber cerrado la tarjeta de
// bienvenida. Los escenarios guardados viven en la BD y no se tocan.
// ─────────────────────────────────────────────────────────────────────────────

import { pausarPersistencia } from "./persistencia";
import { VERSION_LAYOUT } from "./migraciones";
import { CLAVE_URL_PROPIA } from "@/lib/vista/useVistaUrl";

const CLAVE_LAYOUT = "datamaps-layout";

/** Borra el estado guardado del workbench. Devuelve la URL a la que recargar. */
export function borrarEstadoGuardado(onboardingDismissed: boolean): string {
  pausarPersistencia();
  try {
    localStorage.removeItem(CLAVE_LAYOUT);
    if (onboardingDismissed) {
      localStorage.setItem(
        CLAVE_LAYOUT,
        JSON.stringify({ state: { onboardingDismissed: true }, version: VERSION_LAYOUT }),
      );
    }
  } catch {
    /* almacenamiento no disponible: la recarga sin parámetros ya limpia la sesión */
  }
  try {
    sessionStorage.removeItem(CLAVE_URL_PROPIA);
  } catch {
    /* almacenamiento no disponible */
  }
  return window.location.pathname;
}

export function resetearTodo(onboardingDismissed: boolean) {
  window.location.replace(borrarEstadoGuardado(onboardingDismissed));
}
