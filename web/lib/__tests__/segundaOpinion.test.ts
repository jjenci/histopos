import { describe, expect, it } from "vitest";
import { createStore } from "zustand";
import { createViewSlice } from "../store/viewSlice";
import { createTiempoSlice } from "../store/tiempoSlice";
import { createContextoSlice } from "../store/contextoSlice";
import { SCHEMA_WORKSPACE, createWorkspaceSlice } from "../store/workspaceSlice";
import type { AppState } from "../store/types";
import { DATO_INICIAL } from "../core/datoActivo";
import { useAppStore } from "../store";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import { segundaOpinionValida } from "../core/vistaHistorica";
import { lenteParaFuente, vistaParaCartografia } from "../core/datoActivo";
import { dimensionesParaMapa } from "../core/referencia";
import { capasBaseVigentes } from "../store/selectors";
import { P, paramsAVista, vistaAParams, type EstadoVista } from "../vista/urlVista";
import { paqueteDeEstado, sanearVista, vistaAWorkspaceVista } from "../core/vistas";

function makeStore() {
  return createStore<AppState>()((...a) => ({
    ...createViewSlice(...a),
    ...createTiempoSlice(...a),
    ...createContextoSlice(...a),
    ...createWorkspaceSlice(...a),
  }) as AppState);
}

describe("segundaOpinionValida", () => {
  it("solo sobre un mapa histórico, de otra fuente histórica y distinta de la principal", () => {
    expect(segundaOpinionValida("cliopatria", FUENTE_FRONTERAS_HIST)).toBe("cliopatria");
    expect(segundaOpinionValida(FUENTE_FRONTERAS_HIST, "cliopatria")).toBe(FUENTE_FRONTERAS_HIST);
    expect(segundaOpinionValida("cshapes_2_0", "cliopatria")).toBe("cshapes_2_0");
    expect(segundaOpinionValida("cliopatria", "cliopatria")).toBeNull();
    expect(segundaOpinionValida("cliopatria", null)).toBeNull();
    expect(segundaOpinionValida("cliopatria", "geoboundaries_cgaz")).toBeNull();
    expect(segundaOpinionValida("geoboundaries_cgaz", "cliopatria")).toBeNull();
    expect(segundaOpinionValida("inventada", "cliopatria")).toBeNull();
    expect(segundaOpinionValida(null, "cliopatria")).toBeNull();
  });
});

describe("segunda opinión en el store", () => {
  it("se elige y se quita con el mapa histórico", () => {
    const s = makeStore();
    s.getState().setFuenteFronteras("cliopatria");
    s.getState().setSegundaOpinion(FUENTE_FRONTERAS_HIST);
    expect(s.getState().segundaOpinion).toBe(FUENTE_FRONTERAS_HIST);
    s.getState().setSegundaOpinion(null);
    expect(s.getState().segundaOpinion).toBeNull();
  });

  it("sobre un mapa moderno no existe", () => {
    const s = makeStore();
    s.getState().setSegundaOpinion("cliopatria");
    expect(s.getState().segundaOpinion).toBeNull();
  });

  it("se va al volver a una fuente moderna, y si pasa a ser la principal", () => {
    const s = makeStore();
    s.getState().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    s.getState().setSegundaOpinion("cliopatria");
    s.getState().setFuenteFronteras("cshapes_2_0");
    expect(s.getState().segundaOpinion).toBe("cliopatria");
    s.getState().setFuenteFronteras("cliopatria");
    expect(s.getState().segundaOpinion).toBeNull();
    s.getState().setSegundaOpinion(FUENTE_FRONTERAS_HIST);
    s.getState().setFuenteFronteras(null);
    expect(s.getState().segundaOpinion).toBeNull();
  });

  it("va en el escenario guardado, y uno sin ella o incoherente se abre sin ella", () => {
    useAppStore.getState().setFuenteFronteras("cliopatria");
    useAppStore.getState().setSegundaOpinion("cshapes_2_0");
    const paquete = useAppStore.getState().capturarWorkspace();
    expect(paquete.schema).toBe(SCHEMA_WORKSPACE);
    expect(paquete.vista?.segundaOpinion).toBe("cshapes_2_0");
    useAppStore.getState().setFuenteFronteras(null);

    const otro = useAppStore;
    otro.getState().aplicarWorkspace(paquete);
    expect(otro.getState().segundaOpinion).toBe("cshapes_2_0");

    otro.getState().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { fuenteFronteras: "cliopatria", asOf: "1500" } });
    expect(otro.getState().segundaOpinion).toBeNull();
    otro.getState().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { fuenteFronteras: null, segundaOpinion: "cliopatria" } } as never);
    expect(otro.getState().segundaOpinion).toBeNull();
  });

  it("va en una vista guardada", () => {
    const s = makeStore();
    s.getState().setFuenteFronteras("cliopatria");
    s.getState().setSegundaOpinion(FUENTE_FRONTERAS_HIST);
    const st = s.getState();
    const paquete = paqueteDeEstado(
      { ...st, inspectorItems: [], inspectorPresetId: null, inspectorPresetManual: false } as never,
      { id: "x", nombre: "x" } as never,
    );
    expect(paquete.segundaOpinion).toBe(FUENTE_FRONTERAS_HIST);
    expect(vistaAWorkspaceVista(paquete).segundaOpinion).toBe(FUENTE_FRONTERAS_HIST);
    const leida = sanearVista({ ...paquete });
    expect(leida?.segundaOpinion).toBe(FUENTE_FRONTERAS_HIST);
  });
});

describe("`fr2` en la URL", () => {
  const base = (): EstadoVista => ({
    eleccionId: "generales-2023-07-23",
    nivel: "pais",
    lens: { kind: "politico" },
    dato: DATO_INICIAL,
    autocompletar: true,
    drillPath: [],
    expandidas: [],
    colapsadas: [],
    modoLibre: false,
    fuenteFronteras: "cliopatria",
    segundaOpinion: FUENTE_FRONTERAS_HIST,
    asOf: "1500",
    representacion: "areas",
    fronterasVisibles: true,
    comparacion: null,
    selectedCodigo: null,
  });

  it("ida y vuelta", () => {
    const params = vistaAParams(base());
    expect(params.get(P.segundaOpinion)).toBe(FUENTE_FRONTERAS_HIST);
    expect(params.get("fr2")).toBe(FUENTE_FRONTERAS_HIST);
    const leida = paramsAVista(new URLSearchParams(params.toString()));
    expect(leida.vista.fuenteFronteras).toBe("cliopatria");
    expect(leida.vista.segundaOpinion).toBe(FUENTE_FRONTERAS_HIST);
    expect(leida.vista.asOf).toBe("1500");
  });

  it("ausente, ninguna; y quien no la diga escribe el enlace de siempre", () => {
    expect(paramsAVista(new URLSearchParams("n=pais&fr=cliopatria&as=1500")).vista.segundaOpinion).toBeNull();
    const { segundaOpinion: _fuera, ...sin } = base();
    void _fuera;
    expect(vistaAParams(sin).has(P.segundaOpinion)).toBe(false);
  });

  it("no se escribe ni se lee si no vale para esas fronteras", () => {
    expect(vistaAParams({ ...base(), fuenteFronteras: null }).has(P.segundaOpinion)).toBe(false);
    expect(vistaAParams({ ...base(), segundaOpinion: "cliopatria" }).has(P.segundaOpinion)).toBe(false);
    const leer = (qs: string) => paramsAVista(new URLSearchParams(qs)).vista.segundaOpinion;
    expect(leer("n=pais&fr2=cliopatria")).toBeNull();
    expect(leer("n=pais&fr=geoboundaries_cgaz&fr2=cliopatria")).toBeNull();
    expect(leer("n=pais&fr=cliopatria&fr2=cliopatria")).toBeNull();
    expect(leer("n=pais&fr=cliopatria&as=1500&fr2=cgaz")).toBeNull();
  });
});

describe("una interpretación es un mapa de un año, pero no es OHM", () => {
  const POB = { kind: "indicador", codigo: "poblacion" } as const;

  it("al elegirla se pone año, como con OHM: sin él la API da 400", () => {
    const s = makeStore();
    s.getState().setFuenteFronteras("cliopatria");
    expect(s.getState().asOf).toBe("1900");
  });

  it("con ella no hay lentes electorales ni dominio electoral", () => {
    expect(lenteParaFuente({ kind: "ganador" }, "cshapes_2_0")).toEqual({ kind: "politico" });
    // El resultado electoral no vale sobre ella: la vista cae a sin dato.
    expect(vistaParaCartografia({ kind: "resultado" }, { kind: "ganador" }, "historical_basemaps")).toEqual({
      metrica: null,
      lens: { kind: "politico" },
    });
  });

  it("el mapa base es el de la cartografía histórica", () => {
    const s = makeStore();
    s.getState().setFuenteFronteras("cliopatria");
    expect(capasBaseVigentes(s.getState())).toBe(s.getState().mapaBaseHist);
    s.getState().setCapasBase({ ciudades: true });
    expect(s.getState().mapaBaseHist.ciudades).toBe(true);
  });

  it("NO pide las series repartidas a la época: esas son de las lindes de OHM", () => {
    expect(dimensionesParaMapa(null, "cliopatria", POB)).toBeNull();
    expect(dimensionesParaMapa({ referencia: "epoca" }, "cliopatria", POB)).toBeNull();
    expect(dimensionesParaMapa(null, FUENTE_FRONTERAS_HIST, POB)).toEqual({ referencia: "epoca" });
  });
});
