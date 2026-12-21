import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createStore } from "zustand";
import { createViewSlice } from "../store/viewSlice";
import { createTiempoSlice } from "../store/tiempoSlice";
import { createContextoSlice } from "../store/contextoSlice";
import { SCHEMA_WORKSPACE, createWorkspaceSlice } from "../store/workspaceSlice";
import type { AppState } from "../store/types";
import { cartografiasConFecha, registrarCartografias, type EntradaCartografia } from "@/lib/core/cartografia";
import { paramsAVista } from "../vista/urlVista";

// La incidencia 51: con fronteras históricas la lente no es electoral. Desde la fase 2 (E5)
// la URL sin `l=` lleva la lente del dato (el ganador solo con `d=resultado`), y el store quita
// lo que la cartografía no admite: el resultado electoral cae a sin dato.
//
// Fase 6 (H3a): el store pregunta por la capacidad de la cartografía (`conFecha`), no por su nombre:
// el test registra cartografías inventadas en vez de usar las de la foto. Una sin fecha registrada
// (como la servirá el catálogo) se comporta como una que el catálogo no tiene.

/** Con fecha, sin interpretación propia. */
const CON_FECHA = "atlas_modelo";
/** Sin fecha, registrada; y otra fuera del catálogo. */
const HOY = "mapa_hoy";
const FUERA = "mapa_fuera";
const SINTETICAS: EntradaCartografia[] = [
  { id: CON_FECHA, interpretacion: null, esquemas: [] },
  { id: HOY, interpretacion: null, esquemas: [], conFecha: false, dato: "actual" },
];

let antes: readonly EntradaCartografia[] = [];
beforeAll(() => {
  antes = cartografiasConFecha();
});
beforeEach(() => {
  registrarCartografias(SINTETICAS);
});
afterAll(() => {
  registrarCartografias(antes);
});

function makeStore() {
  return createStore<AppState>()((...a) => ({
    ...createViewSlice(...a),
    ...createTiempoSlice(...a),
    ...createContextoSlice(...a),
    ...createWorkspaceSlice(...a),
  }) as AppState);
}

const workspace = (vista: Record<string, unknown>) =>
  ({ schema: SCHEMA_WORKSPACE, vista }) as never;

describe("lente con fronteras históricas: store", () => {
  it("un escenario con lente ganador y fronteras históricas carga como politico", () => {
    const s = makeStore();
    s.getState().aplicarWorkspace(
      workspace({ lens: { kind: "ganador" }, fuenteFronteras: CON_FECHA, asOf: "1500" }),
    );
    expect(s.getState().lens).toEqual({ kind: "politico" });
    expect(s.getState().fuenteFronteras).toBe(CON_FECHA);
  });

  it("?d=resultado&fr=<con fecha>&as=1500 (sin l=) acaba sin dato y en politico", () => {
    const s = makeStore();
    const { vista } = paramsAVista(new URLSearchParams(`d=resultado&fr=${CON_FECHA}&as=1500`));
    expect(vista.lens).toEqual({ kind: "ganador" }); // el parser da la lente del dato
    s.getState().aplicarWorkspace(workspace(vista as never));
    expect(s.getState().fuenteFronteras).toBe(CON_FECHA);
    expect(s.getState().dato.metrica).toBeNull();
    expect(s.getState().lens).toEqual({ kind: "politico" });
  });

  it("una URL sin fronteras históricas, con d=resultado y sin l=, sigue en ganador", () => {
    const s = makeStore();
    const { vista } = paramsAVista(new URLSearchParams("d=resultado"));
    s.getState().aplicarWorkspace(workspace(vista as never));
    expect(s.getState().dato.metrica).toEqual({ kind: "resultado" });
    expect(s.getState().lens).toEqual({ kind: "ganador" });
  });

  it("una URL sin d= ni l= es sin dato, con el mapa político", () => {
    const s = makeStore();
    const { vista } = paramsAVista(new URLSearchParams(""));
    s.getState().aplicarWorkspace(workspace(vista as never));
    expect(s.getState().dato.metrica).toBeNull();
    expect(s.getState().lens).toEqual({ kind: "politico" });
  });

  it("elegir las fronteras históricas en el selector apaga la lente electoral y el resultado", () => {
    const s = makeStore();
    s.getState().setLens({ kind: "ganador" });
    expect(s.getState().dato.metrica).toEqual({ kind: "resultado" });
    s.getState().setFuenteFronteras(CON_FECHA);
    expect(s.getState().lens).toEqual({ kind: "politico" });
    expect(s.getState().dato.metrica).toBeNull();
  });

  it.each([null, HOY, FUERA])("volver a unas fronteras sin fecha (%s) no resucita el ganador", (f) => {
    const s = makeStore();
    s.getState().setLens({ kind: "ganador" });
    s.getState().setFuenteFronteras(CON_FECHA);
    s.getState().setFuenteFronteras(f);
    expect(s.getState().lens).toEqual({ kind: "politico" });
  });

  it("cambiar entre fuentes modernas no toca la lente", () => {
    const s = makeStore();
    s.getState().setLens({ kind: "ganador-gradual" });
    for (const f of [HOY, FUERA, null]) {
      s.getState().setFuenteFronteras(f);
      expect(s.getState().lens).toEqual({ kind: "ganador-gradual" });
    }
  });
});
