import { describe, expect, it } from "vitest";
import { createStore } from "zustand";
import { createViewSlice } from "../store/viewSlice";
import { createTiempoSlice } from "../store/tiempoSlice";
import { createContextoSlice } from "../store/contextoSlice";
import { sanearDato } from "../store/workspaceSchema";
import { DATO_INICIAL } from "../core/datoActivo";
import type { AppState } from "../store/types";

function makeStore() {
  return createStore<AppState>()((...a) => ({
    ...createViewSlice(...a),
    ...createTiempoSlice(...a),
    ...createContextoSlice(...a),
  }) as AppState);
}

describe("gestor de datos activos: cascadas de setDato", () => {
  it("arranca en el escenario electoral", () => {
    expect(makeStore().getState().dato).toEqual(DATO_INICIAL);
  });

  it("cambiar de indicador olvida la variante y conserva el año", () => {
    const s = makeStore();
    s.getState().setDato({
      metrica: { kind: "indicador", codigo: "poblacion" },
      variante: { Sexo: "Total" },
      periodo: "2024",
    });
    s.getState().setDato({ metrica: { kind: "indicador", codigo: "renta" } });
    expect(s.getState().dato.variante).toBeNull();
    // La línea temporal es una: quien miraba 2024 sigue en 2024 con el dato nuevo.
    expect(s.getState().dato.periodo).toBe("2024");
  });

  it("al cambiar de indicador se queda el año, no el mes del dato anterior", () => {
    const s = makeStore();
    s.getState().setDato({ metrica: { kind: "indicador", codigo: "ipc" }, periodo: "2024-M03" });
    s.getState().setDato({ metrica: { kind: "indicador", codigo: "renta" } });
    expect(s.getState().dato.periodo).toBe("2024");
  });

  it("de elecciones a un dato: se lleva el año donde estaba el cursor", () => {
    const s = makeStore();
    s.setState({ tiempo: { anio: 2016, instante: null }, anioEje: 2016 });
    s.getState().setDato({ metrica: { kind: "indicador", codigo: "paro" } });
    expect(s.getState().dato.periodo).toBe("2016");
  });

  it("de elecciones a un dato sin haber movido el cursor: el más reciente", () => {
    const s = makeStore();
    s.getState().setDato({ metrica: { kind: "indicador", codigo: "paro" } });
    expect(s.getState().dato.periodo).toBeNull();
  });

  it("sin año fijado, cambiar de indicador sigue en «el más reciente»", () => {
    const s = makeStore();
    s.getState().setDato({ metrica: { kind: "indicador", codigo: "poblacion" } });
    s.getState().setDato({ metrica: { kind: "indicador", codigo: "renta" } });
    expect(s.getState().dato.periodo).toBeNull();
  });

  it("cambiar de dataset olvida la edición fijada pero NO el año", () => {
    const s = makeStore();
    s.getState().setDato({
      metrica: { kind: "indicador", codigo: "poblacion" },
      dataset: "imf_weo",
      vintage: { modo: "fijado", sourceId: "imf_weo_2025_10" },
      periodo: "2019",
    });
    s.getState().setDato({ dataset: "ine_datos_abiertos" });
    expect(s.getState().dato.vintage).toEqual({ modo: "vigente" });
    // La fuente se adapta al año y no al revés: el dataset es una preferencia.
    expect(s.getState().dato.periodo).toBe("2019");
  });

  it("un patch que fija explícitamente variante o periodo gana a la cascada", () => {
    const s = makeStore();
    s.getState().setDato({ metrica: { kind: "indicador", codigo: "poblacion" }, periodo: "2024" });
    s.getState().setDato({ metrica: { kind: "indicador", codigo: "renta" }, periodo: "2021" });
    expect(s.getState().dato.periodo).toBe("2021");
  });

  it("volver al escenario conserva la configuración de fuente", () => {
    const s = makeStore();
    s.getState().setDato({
      metrica: { kind: "indicador", codigo: "poblacion" },
      dataset: "ine_datos_abiertos",
    });
    s.getState().setDato({ metrica: null });
    expect(s.getState().dato.metrica).toBeNull();
    expect(s.getState().dato.dataset).toBe("ine_datos_abiertos");
  });

  it("cambiar de indicador olvida también el dataset, la edición y las fuentes extra", () => {
    const s = makeStore();
    s.getState().setDato({
      metrica: { kind: "indicador", codigo: "poblacion" },
      dataset: "eurostat",
      vintage: { modo: "fijado", sourceId: "eurostat_2025" },
      fuentesExtra: [{ dataset: "ine" }],
    });
    expect(s.getState().dato.fuentesExtra).toEqual([{ dataset: "ine" }]);
    s.getState().setDato({ metrica: { kind: "indicador", codigo: "renta" } });
    expect(s.getState().dato.dataset).toBeNull();
    expect(s.getState().dato.vintage).toEqual({ modo: "vigente" });
    expect(s.getState().dato).not.toHaveProperty("fuentesExtra");
  });

  it("la lista de fuentes se mantiene canónica: sin repetir la primaria ni la clave vacía", () => {
    const s = makeStore();
    s.getState().setDato({
      metrica: { kind: "indicador", codigo: "poblacion" },
      dataset: "eurostat",
      fuentesExtra: [{ dataset: "ine" }],
    });
    // Elegir como primaria la que era extra la quita de las extras.
    s.getState().setDato({ dataset: "ine" });
    expect(s.getState().dato).not.toHaveProperty("fuentesExtra");
    // Extras sin primaria explícita no se guardan.
    s.getState().setDato({ dataset: null, fuentesExtra: [{ dataset: "eurostat" }] });
    expect(s.getState().dato).not.toHaveProperty("fuentesExtra");
  });

  it("cambiar de partido en la misma métrica no resetea nada", () => {
    const s = makeStore();
    s.getState().setDato({ metrica: { kind: "pct_votos", sigla: "PP" }, periodo: "2024" });
    s.getState().setDato({ metrica: { kind: "pct_votos", sigla: "PSOE" } });
    expect(s.getState().dato.periodo).toBe("2024");
  });
});

describe("sanearDato · fuentes extra", () => {
  const base = {
    metrica: { kind: "indicador", codigo: "poblacion" },
    variante: null, dimensiones: null, periodo: null,
    dataset: "eurostat", vintage: { modo: "vigente" },
  };
  it("un dato sin fuentesExtra (schema 10) se lee igual, sin la clave", () => {
    const d = sanearDato(base);
    expect(d).toEqual(base);
    expect(d).not.toHaveProperty("fuentesExtra");
  });
  it("valida, deduplica contra la primaria y recorta al tope", () => {
    const d = sanearDato({
      ...base,
      fuentesExtra: [
        { dataset: "ine" }, "basura", { dataset: 3 }, { dataset: null }, { dataset: "eurostat" },
        { dataset: "ine" }, { dataset: "wdi" }, { dataset: null, sourceId: "weo_2025_10" }, { dataset: "otro" },
      ],
    });
    expect(d?.fuentesExtra).toEqual([{ dataset: "ine" }, { dataset: "wdi" }, { dataset: null, sourceId: "weo_2025_10" }]);
  });
  it("sin primaria explícita o con fuentesExtra que no es lista, se descartan", () => {
    expect(sanearDato({ ...base, dataset: null, fuentesExtra: [{ dataset: "ine" }] })).not.toHaveProperty("fuentesExtra");
    expect(sanearDato({ ...base, fuentesExtra: "ine" })).not.toHaveProperty("fuentesExtra");
  });
});

describe("sanearDato", () => {
  it("acepta un dato bien formado", () => {
    const d = { metrica: { kind: "indicador", codigo: "pib" }, variante: null, periodo: "2024", dataset: "imf_weo", vintage: { modo: "vigente" } };
    expect(sanearDato(d)).toEqual({ ...d, dimensiones: null });
  });

  it("descarta formas corruptas sin romper", () => {
    expect(sanearDato(null)).toBeNull();
    expect(sanearDato("x")).toBeNull();
    expect(sanearDato({})).toEqual(DATO_INICIAL);
    // Una edición fijada sin sourceId no es fijable: cae a la vigente.
    expect(sanearDato({ vintage: { modo: "fijado" } })?.vintage).toEqual({ modo: "vigente" });
    // Una métrica sin `kind` no es una métrica.
    expect(sanearDato({ metrica: { codigo: "pib" } })?.metrica).toBeNull();
  });
});
