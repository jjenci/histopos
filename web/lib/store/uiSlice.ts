import type { StateCreator } from "zustand";
import type { AppState, UiSlice, Theme } from "./types";
// Leer y aplicar el tema viven en `lib/tema.ts`: los comparte `AppNav`, que no usa el store.
import { aplicarTema, leerTemaGuardado } from "@/lib/tema";

export const createUiSlice: StateCreator<AppState, [], [], UiSlice> = (set, get) => ({
  // SIEMPRE oscuro al crear el store: es lo que pinta el servidor, que no ve
  // localStorage. Si el store naciera con el tema guardado, el primer render del
  // cliente no casaría con el HTML del servidor (la etiqueta del botón de tema de
  // `WorkbenchHeader`), React abortaría la hidratación (#418) y, al re-renderizar la
  // raíz, reaplicaría `className="… dark"` de `app/raiz.tsx` sobre <html>: el tema
  // claro guardado se perdía al recargar. El tema real ya lo pinta antes del primer
  // paint el script de `layout.tsx`; el store lo recoge tras hidratar
  // (`sincronizarTema`, desde `onRehydrateStorage` en `./index.ts`).
  theme: "dark",
  sincronizarTema: () => {
    const t = leerTemaGuardado();
    if (t !== get().theme) set({ theme: t });
  },
  setTheme: (t) => {
    aplicarTema(t);
    set({ theme: t });
  },
  toggleTheme: () => {
    const next: Theme = get().theme === "dark" ? "light" : "dark";
    aplicarTema(next);
    set({ theme: next });
  },

  // Arranca CERRADA. Se abría sola en cada navegador nuevo y en cada navegador
  // que hubiera limpiado el almacenamiento: una tarjeta modal-ish tapando el mapa
  // es lo primero que veía alguien que ya sabe qué es la app. El botón «Ayuda /
  // cómo empezar» de la cabecera (`WorkbenchHeader`) es la puerta para traerla.
  //
  // OJO: `MapControls` cuelga las pistas de gesto («Alt + clic…») de esta misma
  // bandera, para no apilarlas sobre la tarjeta. Al invertir el valor por defecto
  // las pistas pasan a verse desde el primer render, que es justo lo que se quiere:
  // sustituyen a la bienvenida como onboarding no intrusivo.
  onboardingDismissed: true,
  dismissOnboarding: () => set({ onboardingDismissed: true }),
  showOnboarding: () => set({ onboardingDismissed: false }),

  // Nace plegada: la fila de la BottomBar ya dice qué dato pinta el mapa.
  leyendaMovilAbierta: false,
  setLeyendaMovilAbierta: (abierta) => set({ leyendaMovilAbierta: abierta }),
});
