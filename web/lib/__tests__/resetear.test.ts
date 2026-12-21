import { beforeEach, describe, expect, it } from "vitest";
import { VERSION_LAYOUT } from "@/lib/store/migraciones";
import { useAppStore } from "@/lib/store";
import { reanudarPersistencia } from "@/lib/store/persistencia";
import { borrarEstadoGuardado } from "@/lib/store/resetear";

/**
 * «Resetear todo»: borra lo que el navegador guardó del workbench y no deja que
 * nada lo vuelva a escribir antes de recargar. El tema y la tarjeta de bienvenida
 * cerrada sobreviven.
 */

const CLAVE = "datamaps-layout";
const FUSION = { id: "f1", label: "Fusión 1", color: "#0ea5e9", nivel: "provincia", codigos: ["08", "17"] };

function leido() {
  const crudo = localStorage.getItem(CLAVE);
  return crudo === null ? null : (JSON.parse(crudo) as { state: Record<string, unknown>; version: number });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem(
    CLAVE,
    JSON.stringify({
      version: VERSION_LAYOUT,
      state: { fusiones: [FUSION], wbPanelAncho: 600, onboardingDismissed: true },
    }),
  );
  localStorage.setItem("datamaps-theme", "dark");
  sessionStorage.setItem("datamaps-url-propia", "nivel=ccaa");
});

describe("borrarEstadoGuardado", () => {
  it("deja solo la tarjeta de bienvenida cerrada y conserva el tema", () => {
    const destino = borrarEstadoGuardado(true);
    expect(leido()).toEqual({ state: { onboardingDismissed: true }, version: VERSION_LAYOUT });
    expect(localStorage.getItem("datamaps-theme")).toBe("dark");
    expect(sessionStorage.getItem("datamaps-url-propia")).toBeNull();
    expect(destino).toBe(window.location.pathname);
  });

  it("sin la tarjeta cerrada, no queda nada guardado", () => {
    borrarEstadoGuardado(false);
    expect(leido()).toBeNull();
  });

  it("un set() posterior no reescribe lo borrado antes de recargar", async () => {
    await Promise.resolve(useAppStore.persist.rehydrate());
    reanudarPersistencia();
    expect(useAppStore.getState().fusiones).toHaveLength(1);

    borrarEstadoGuardado(true);
    useAppStore.setState({ wbPanelAncho: 700 });
    expect(leido()?.state).toEqual({ onboardingDismissed: true });
  });
});
