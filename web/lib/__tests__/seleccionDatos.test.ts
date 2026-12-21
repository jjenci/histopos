import { describe, expect, it } from "vitest";
import { createStore } from "zustand";
import { createViewSlice } from "../store/viewSlice";
import { createTiempoSlice } from "../store/tiempoSlice";
import { createContextoSlice } from "../store/contextoSlice";
import { sanearDato } from "../store/workspaceSchema";
import { DATO_INICIAL } from "../core/datoActivo";
import { nuevaComparacion } from "../core/compare";
import type { Formula } from "../core/formula";
import type { AppState, DatoActivo, QueryMetric } from "../store/types";
import {
  MAX_DATOS_SELECCION,
  conPeriodoComun,
  encajarDato,
  quitarDeSeleccion,
  sanearSeleccion,
} from "../core/seleccionDatos";

function makeStore() {
  return createStore<AppState>()((...a) => ({
    ...createViewSlice(...a),
    ...createTiempoSlice(...a),
    ...createContextoSlice(...a),
  }) as AppState);
}

const ind = (codigo: string): QueryMetric => ({ kind: "indicador", codigo });
const dato = (codigo: string, extra: Partial<DatoActivo> = {}): DatoActivo => ({
  ...DATO_INICIAL,
  metrica: ind(codigo),
  ...extra,
});
const codigos = (s: ReturnType<typeof makeStore>) =>
  s.getState().datosSeleccion.map((d) => (d.metrica?.kind === "indicador" ? d.metrica.codigo : d.metrica?.kind));

/** El invariante: la entrada del mapa ES el dato. */
function invariante(s: ReturnType<typeof makeStore>) {
  const { dato: d, datosSeleccion, datoEnMapa } = s.getState();
  if (datoEnMapa === null) expect(d.metrica).toBeNull();
  else expect(datosSeleccion[datoEnMapa]).toEqual(d);
}

describe("selección de datos activos: store", () => {
  it("arranca vacía, con el escenario en el mapa", () => {
    const s = makeStore();
    expect(s.getState().datosSeleccion).toEqual([]);
    expect(s.getState().datoEnMapa).toBeNull();
  });

  it("añadir pone cada dato en el mapa y conserva los anteriores", () => {
    const s = makeStore();
    s.getState().anadirDatoSeleccion(ind("paro"));
    s.getState().anadirDatoSeleccion(ind("renta"));
    expect(codigos(s)).toEqual(["paro", "renta"]);
    expect(s.getState().datoEnMapa).toBe(1);
    expect(s.getState().dato.metrica).toEqual(ind("renta"));
    invariante(s);
  });

  it("cada dato recuerda su recorte al volver al mapa; el periodo es común", () => {
    const s = makeStore();
    s.getState().anadirDatoSeleccion(ind("paro"));
    s.getState().setDato({ variante: { Sexo: "Mujeres" }, dataset: "epa", periodo: "2020" });
    s.getState().anadirDatoSeleccion(ind("renta"));
    // La renta hereda el año de la línea temporal, no el recorte del paro.
    expect(s.getState().dato).toMatchObject({ variante: null, dataset: null, periodo: "2020" });
    s.getState().setDato({ periodo: "2022" });
    s.getState().mostrarDatoSeleccion(0);
    expect(s.getState().dato).toMatchObject({
      metrica: ind("paro"),
      variante: { Sexo: "Mujeres" },
      dataset: "epa",
      // El año lo manda la cinta: se movió a 2022 mirando la renta.
      periodo: "2022",
    });
    invariante(s);
  });

  it("setDato escribe en la entrada del mapa, también al cambiar de indicador", () => {
    const s = makeStore();
    s.getState().anadirDatoSeleccion(ind("paro"));
    s.getState().anadirDatoSeleccion(ind("renta"));
    s.getState().setDato({ metrica: ind("poblacion") });
    expect(codigos(s)).toEqual(["paro", "poblacion"]);
    invariante(s);
  });

  it("elegir en una entrada la cambia y la pone en el mapa", () => {
    const s = makeStore();
    s.getState().anadirDatoSeleccion(ind("paro"));
    s.getState().anadirDatoSeleccion(ind("renta"));
    s.getState().elegirDatoSeleccion(0, { metrica: ind("poblacion") });
    expect(codigos(s)).toEqual(["poblacion", "renta"]);
    expect(s.getState().datoEnMapa).toBe(0);
    expect(s.getState().dato.metrica).toEqual(ind("poblacion"));
    invariante(s);
  });

  it("elegir la misma métrica con otra expresión conserva el resto del recorte", () => {
    const s = makeStore();
    s.getState().anadirDatoSeleccion(ind("pib"));
    s.getState().setDato({ dataset: "weo" });
    s.getState().elegirDatoSeleccion(0, { metrica: ind("pib"), dimensiones: { normalizacion: "per_capita" } });
    expect(s.getState().dato).toMatchObject({ dataset: "weo", dimensiones: { normalizacion: "per_capita" } });
  });

  it("pasar al escenario conserva la selección; volver a un dato elegido lo recupera", () => {
    const s = makeStore();
    s.getState().anadirDatoSeleccion(ind("paro"));
    s.getState().setDato({ variante: { Sexo: "Hombres" } });
    s.getState().setDato({ metrica: null });
    expect(s.getState().datoEnMapa).toBeNull();
    expect(codigos(s)).toEqual(["paro"]);
    // Elegirlo otra vez desde el selector (o el buscador) no lo duplica ni lo resetea.
    s.getState().setDato({ metrica: ind("paro") });
    expect(codigos(s)).toEqual(["paro"]);
    expect(s.getState().dato.variante).toEqual({ Sexo: "Hombres" });
    invariante(s);
  });

  it("desde el escenario, un dato nuevo se añade", () => {
    const s = makeStore();
    s.getState().anadirDatoSeleccion(ind("paro"));
    s.getState().setDato({ metrica: null });
    s.getState().verDato(ind("renta"));
    expect(codigos(s)).toEqual(["paro", "renta"]);
    expect(s.getState().datoEnMapa).toBe(1);
    invariante(s);
  });

  it("quitar el del mapa pinta la vecina; quitar el último vuelve al escenario", () => {
    const s = makeStore();
    s.getState().anadirDatoSeleccion(ind("paro"));
    s.getState().anadirDatoSeleccion(ind("renta"));
    s.getState().quitarDatoSeleccion(1);
    expect(codigos(s)).toEqual(["paro"]);
    expect(s.getState().dato.metrica).toEqual(ind("paro"));
    invariante(s);
    s.getState().quitarDatoSeleccion(0);
    expect(s.getState().datosSeleccion).toEqual([]);
    expect(s.getState().datoEnMapa).toBeNull();
    expect(s.getState().dato.metrica).toBeNull();
  });

  it("quitar otro que no es el del mapa corre el índice sin cambiar el mapa", () => {
    const s = makeStore();
    s.getState().anadirDatoSeleccion(ind("paro"));
    s.getState().anadirDatoSeleccion(ind("renta"));
    s.getState().quitarDatoSeleccion(0);
    expect(s.getState().datoEnMapa).toBe(0);
    expect(s.getState().dato.metrica).toEqual(ind("renta"));
    invariante(s);
  });

  it("con la lista llena no se añade", () => {
    const s = makeStore();
    for (let i = 0; i < MAX_DATOS_SELECCION + 2; i++) s.getState().anadirDatoSeleccion(ind(`d${i}`));
    expect(s.getState().datosSeleccion).toHaveLength(MAX_DATOS_SELECCION);
    invariante(s);
  });
});

describe("selección de datos activos: la comparación sobrevive al mismo dato", () => {
  const PIB_PC: Formula = {
    id: "f1", nombre: "",
    raiz: { tipo: "op", op: "cociente", a: { tipo: "dato", codigo: "pib" }, b: { tipo: "dato", codigo: "poblacion" } },
  };

  it("con una fórmula en el mapa, mover la cinta no borra la B de periodo", () => {
    const s = makeStore();
    s.getState().setDato({ metrica: { kind: "formula", formula: PIB_PC } });
    s.getState().setDato({ periodo: "2020" });
    s.getState().setComparacion(nuevaComparacion({ periodo: "2010" }, "delta"));
    s.getState().setDato({ periodo: "2021" });
    expect(s.getState().comparacion).not.toBeNull();
  });

  it("con un indicador, igual (control)", () => {
    const s = makeStore();
    s.getState().setDato({ metrica: ind("pib") });
    s.getState().setComparacion(nuevaComparacion({ periodo: "2010" }, "delta"));
    s.getState().setDato({ periodo: "2021" });
    expect(s.getState().comparacion).not.toBeNull();
  });

  it("pasar a otra fórmula sí la borra", () => {
    const s = makeStore();
    s.getState().setDato({ metrica: { kind: "formula", formula: PIB_PC } });
    s.getState().setComparacion(nuevaComparacion({ periodo: "2010" }, "delta"));
    s.getState().setDato({ metrica: { kind: "formula", formula: { ...PIB_PC, id: "f2" } } });
    expect(s.getState().comparacion).toBeNull();
  });
});

describe("selección de datos activos: funciones puras", () => {
  it("conPeriodoComun conserva un mes del año común y si no, pone el año", () => {
    expect(conPeriodoComun(dato("ipc", { periodo: "2024-M03" }), 2024).periodo).toBe("2024-M03");
    expect(conPeriodoComun(dato("ipc", { periodo: "2024-M03" }), 2020).periodo).toBe("2020");
    expect(conPeriodoComun(dato("ipc", { periodo: "2024" }), null).periodo).toBeNull();
  });

  it("encajarDato reconoce el dato por su métrica y su expresión", () => {
    const lista = [dato("pib"), dato("pib", { dimensiones: { normalizacion: "per_capita" } })];
    const r = encajarDato(lista, null, dato("pib", { dimensiones: { normalizacion: "per_capita" }, periodo: "2020" }));
    expect(r.datoEnMapa).toBe(1);
    expect(r.datosSeleccion[1].periodo).toBe("2020");
    expect(encajarDato(lista, null, dato("paro")).datoEnMapa).toBe(2);
    expect(encajarDato(lista, 0, DATO_INICIAL)).toEqual({ datosSeleccion: lista, datoEnMapa: null });
  });

  it("quitarDeSeleccion: índices", () => {
    const l = [dato("a"), dato("b"), dato("c")];
    expect(quitarDeSeleccion(l, 2, 2).datoEnMapa).toBe(1);
    expect(quitarDeSeleccion(l, 1, 1).datoEnMapa).toBe(1);
    expect(quitarDeSeleccion(l, 2, 0).datoEnMapa).toBe(1);
    expect(quitarDeSeleccion(l, null, 0).datoEnMapa).toBeNull();
  });

  it("sanearSeleccion descarta lo ilegible y encaja el dato, que manda", () => {
    const d = dato("renta", { periodo: "2021" });
    const r = sanearSeleccion([dato("paro"), { metrica: { kind: "raro" } }, dato("renta")], 0, d, sanearDato);
    expect(r.datosSeleccion.map((x) => (x.metrica as { codigo: string }).codigo)).toEqual(["paro", "renta"]);
    expect(r.datoEnMapa).toBe(1);
    expect(r.datosSeleccion[1]).toEqual(d);
    // Estado de antes de la selección: el dato es la única entrada.
    expect(sanearSeleccion(undefined, undefined, d, sanearDato)).toEqual({ datosSeleccion: [d], datoEnMapa: 0 });
    expect(sanearSeleccion("basura", 7, DATO_INICIAL, sanearDato)).toEqual({ datosSeleccion: [], datoEnMapa: null });
  });
});
