import { describe, it, expect } from "vitest";
import { createWorkbenchSlice } from "@/lib/store/workbenchSlice";
import {
  ANCHO_MAX_PANEL,
  ANCHO_MIN_PANEL,
  ANCHO_PANEL,
} from "@/components/workbench/disposicion";
import type { AppState } from "@/lib/store/types";

/**
 * El panel de datos de la derecha: su ancho, la vista del lienzo y qué pestaña se
 * enseña cuando alguien la pide o cuando se selecciona una ubicación.
 *
 * Del ancho lo interesante es el ACOTADO, porque el valor no llega solo del arrastre:
 * también del `localStorage`, donde puede venir de otra pantalla, de otra versión o
 * corrupto. Por eso el rango vive en el slice y no en quien arrastra.
 */
function makeStore() {
  let state = {} as AppState;
  const set = (partial: unknown) => {
    const next =
      typeof partial === "function"
        ? (partial as (s: AppState) => Partial<AppState>)(state)
        : partial;
    state = { ...state, ...(next as Partial<AppState>) };
  };
  const get = () => state;
  state = { ...createWorkbenchSlice(set as never, get as never, {} as never) } as AppState;
  return { get, set: (p: Partial<AppState>) => set(p) };
}

describe("setWbPanelAncho", () => {
  it("arranca en el ancho por defecto, en mapa + datos y en el Inspector", () => {
    const s = makeStore().get();
    expect(s.wbPanelAncho).toBe(ANCHO_PANEL);
    expect(s.wbVista).toBe("dividida");
    expect(s.wbPanelTab).toBe("inspector");
  });

  it("acota al rango y redondea", () => {
    const s = makeStore();
    s.get().setWbPanelAncho(10);
    expect(s.get().wbPanelAncho).toBe(ANCHO_MIN_PANEL);
    s.get().setWbPanelAncho(99999);
    expect(s.get().wbPanelAncho).toBe(ANCHO_MAX_PANEL);
    s.get().setWbPanelAncho(500.6);
    expect(s.get().wbPanelAncho).toBe(501);
  });
});

describe("setWbPanelTab", () => {
  it("pedir una pestaña desde «solo mapa» abre la vista dividida", () => {
    const s = makeStore();
    s.get().setWbVista("mapa");
    s.get().setWbPanelTab("inspector");
    expect(s.get().wbVista).toBe("dividida");
    expect(s.get().wbPanelTab).toBe("inspector");
  });

  it("desde «solo datos» no devuelve el mapa", () => {
    const s = makeStore();
    s.get().setWbVista("datos");
    s.get().setWbPanelTab("series");
    expect(s.get().wbVista).toBe("datos");
  });
});

describe("seguirSeleccion", () => {
  it("no saca al usuario de una pestaña de análisis (la tabla también selecciona)", () => {
    const s = makeStore();
    s.get().setWbPanelTab("tabla");
    s.get().seguirSeleccion();
    expect(s.get().wbPanelTab).toBe("tabla");
  });

  it("desde otra pestaña de la ubicación lleva al Inspector", () => {
    const s = makeStore();
    s.get().setWbPanelTab("reparto");
    s.get().seguirSeleccion();
    expect(s.get().wbPanelTab).toBe("inspector");
  });

  it("respeta «solo mapa»: no abre el panel", () => {
    const s = makeStore();
    s.get().setWbVista("mapa");
    s.get().seguirSeleccion();
    expect(s.get().wbVista).toBe("mapa");
  });
});

/**
 * El salto a un sitio de una sección (hoy, Grupos › Unidades del escenario): lo piden los
 * atajos del mapa y lo consume la sección. Un ancla que se queda colgada no puede
 * dispararse luego por sorpresa al abrir la sección desde el rail.
 */
describe("setWbSeccion con ancla", () => {
  it("abre la sección y deja pedido el salto hasta que la sección lo suelta", () => {
    const s = makeStore();
    expect(s.get().wbAncla).toBeNull();
    s.get().setWbSeccion("comparacion", "unidades");
    expect(s.get().wbSeccion).toBe("comparacion");
    expect(s.get().wbAncla).toBe("unidades");
    s.get().soltarWbAncla();
    expect(s.get().wbAncla).toBeNull();
    expect(s.get().wbSeccion).toBe("comparacion");
  });

  it("abrir una sección sin ancla, o desde el rail, anula la que quedase pendiente", () => {
    const s = makeStore();
    s.get().setWbSeccion("comparacion", "unidades");
    s.get().setWbSeccion("datos");
    expect(s.get().wbAncla).toBeNull();
    s.get().setWbSeccion("comparacion", "unidades");
    s.get().toggleWbSeccion("comparacion");
    expect(s.get().wbSeccion).toBeNull();
    expect(s.get().wbAncla).toBeNull();
  });
});
