// El tema de la interfaz SIN el store: lo que pinta `<html class="dark">` y lo que guarda
// `localStorage['datamaps-theme']`. Lo comparten el store del workbench (`uiSlice`) y
// `AppNav`, que vive también en Explorador, Ingesta y Admin: ahí el store no se rehidrata
// (nace siempre en oscuro, ver `uiSlice.ts`) y meterlo solo para el tema arrastraría todo
// el workbench a esos bundles. La verdad es `<html>`: la pinta antes del primer paint el
// script antiparpadeo de `app/raiz.tsx`, y el mapa ya la observa (`MutationObserver`).

export type Tema = "dark" | "light";

export const CLAVE_TEMA = "datamaps-theme";

/** El tema guardado (cliente). Oscuro por defecto, como el servidor. */
export function leerTemaGuardado(): Tema {
  if (typeof window === "undefined") return "dark";
  try {
    return localStorage.getItem(CLAVE_TEMA) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

/** Aplica el tema a `<html>` y lo guarda. */
export function aplicarTema(tema: Tema): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", tema === "dark");
  try {
    localStorage.setItem(CLAVE_TEMA, tema);
  } catch {
    /* almacenamiento no disponible: el tema vive solo en memoria */
  }
}

/** El tema que se VE ahora mismo, leído de `<html>`. En el servidor, oscuro. */
export function temaDelDocumento(): Tema {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

/** Avisa cuando cambia la clase de `<html>` (para `useSyncExternalStore`). */
export function suscribirTema(alCambiar: () => void): () => void {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") return () => {};
  const observador = new MutationObserver(alCambiar);
  observador.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observador.disconnect();
}
