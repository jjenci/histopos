import { describe, expect, it } from "vitest";
import { createStore } from "zustand";
import { createViewSlice } from "../store/viewSlice";
import { createTiempoSlice } from "../store/tiempoSlice";
import { createContextoSlice } from "../store/contextoSlice";
import type { AppState, QueryMetric } from "../store/types";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";

// La línea temporal es UNA para el mapa electoral, el de datos y el histórico: al
// pasar de uno a otro, el que entra se pone en el año que enseña la cinta.

function makeStore() {
  return createStore<AppState>()((...a) => ({
    ...createViewSlice(...a),
    ...createTiempoSlice(...a),
    ...createContextoSlice(...a),
  }) as AppState);
}

const ind = (codigo: string): QueryMetric => ({ kind: "indicador", codigo });

describe("una sola línea temporal: store", () => {
  it("de lo electoral a un indicador, el dato hereda el año de la cinta sin haberla tocado", () => {
    const s = makeStore();
    s.getState().setTiempo({ tipo: "visto", anio: 2016 });
    s.getState().setDato({ metrica: ind("paro") });
    expect(s.getState().dato.periodo).toBe("2016");
    expect(s.getState().anioPendiente).toBeNull();
  });

  it("de un indicador a lo electoral (el resultado), deja apuntado el año para elegir la elección", () => {
    const s = makeStore();
    s.getState().setDato({ metrica: ind("paro") });
    s.getState().setTiempo({ tipo: "visto", anio: 2010 });
    s.getState().setDato({ metrica: { kind: "resultado" } });
    expect(s.getState().anioPendiente).toBe(2010);
  });

  it("de sin dato al resultado, también: la elección es la del año de la cinta", () => {
    const s = makeStore();
    s.getState().setTiempo({ tipo: "visto", anio: 2015 });
    s.getState().setDato({ metrica: { kind: "resultado" } });
    expect(s.getState().anioPendiente).toBe(2015);
  });

  it("de un indicador a sin dato no apunta nada: no hay elección que elegir", () => {
    const s = makeStore();
    s.getState().setDato({ metrica: ind("paro") });
    s.getState().setTiempo({ tipo: "visto", anio: 2010 });
    s.getState().setDato({ metrica: null });
    expect(s.getState().anioPendiente).toBeNull();
  });

  it("quitar el último dato de la selección deja el mapa sin dato, sin apuntar ningún año", () => {
    const s = makeStore();
    s.getState().setDato({ metrica: ind("paro") });
    s.getState().setTiempo({ tipo: "visto", anio: 2011 });
    s.getState().quitarDatoSeleccion(0);
    expect(s.getState().dato.metrica).toBeNull();
    expect(s.getState().anioPendiente).toBeNull();
  });

  it("cambiar de indicador no apunta nada: el periodo ya lleva el año", () => {
    const s = makeStore();
    s.getState().setDato({ metrica: ind("paro"), periodo: "2012" });
    s.getState().setTiempo({ tipo: "visto", anio: 2012 });
    s.getState().setDato({ metrica: ind("pib") });
    expect(s.getState().dato.periodo).toBe("2012");
    expect(s.getState().anioPendiente).toBeNull();
  });

  it("la fuente histórica se abre en el año de la cinta, no en 1900", () => {
    const s = makeStore();
    s.getState().setTiempo({ tipo: "visto", anio: 1980 });
    s.getState().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    expect(s.getState().asOf).toBe("1980");
  });

  it("ni en el año que tenía de otra vez: manda la cinta", () => {
    const s = makeStore();
    s.setState({ asOf: "1700" });
    s.getState().setTiempo({ tipo: "visto", anio: 2015 });
    s.getState().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    expect(s.getState().asOf).toBe("2015");
  });

  it("sin año de la cinta todavía, la histórica cae en el de defecto para poder dibujar", () => {
    const s = makeStore();
    s.getState().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    expect(s.getState().asOf).toBe("1900");
  });

  it("volver a una fuente moderna apunta el año para el dato o la elección", () => {
    const s = makeStore();
    s.getState().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    s.getState().setTiempo({ tipo: "visto", anio: 1850 });
    s.getState().setFuenteFronteras("geoboundaries_cgaz");
    expect(s.getState().anioPendiente).toBe(1850);
  });

  it("entre dos fuentes modernas no cambia nada del tiempo", () => {
    const s = makeStore();
    s.getState().setTiempo({ tipo: "visto", anio: 2001 });
    s.getState().setFuenteFronteras("naturalearth");
    expect(s.getState().asOf).toBeNull();
    expect(s.getState().anioPendiente).toBeNull();
  });

  it("los puntos se abren en el año de la cinta y al dejarlos se apunta", () => {
    const s = makeStore();
    s.getState().setTiempo({ tipo: "visto", anio: 1990 });
    s.getState().setRepresentacion("puntos");
    expect(s.getState().asOf).toBe("1990");
    s.getState().setTiempo({ tipo: "visto", anio: 1995 });
    s.getState().setRepresentacion("areas");
    expect(s.getState().anioPendiente).toBe(1995);
  });

  it("de puntos a la histórica el mapa ya tenía año: no se toca", () => {
    const s = makeStore();
    s.getState().setTiempo({ tipo: "visto", anio: 1990 });
    s.getState().setRepresentacion("puntos");
    s.getState().setTiempo({ tipo: "visto", anio: 1960 });
    s.getState().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    expect(s.getState().asOf).toBe("1990");
    expect(s.getState().anioPendiente).toBeNull();
  });

  it("un enlace o un escenario (setState) no apuntan nada: traen su propio año", () => {
    const s = makeStore();
    s.getState().setDato({ metrica: ind("paro") });
    s.getState().setTiempo({ tipo: "visto", anio: 2010 });
    s.setState({ dato: { ...s.getState().dato, metrica: null }, fuenteFronteras: FUENTE_FRONTERAS_HIST, asOf: "1700" });
    expect(s.getState().anioPendiente).toBeNull();
    expect(s.getState().asOf).toBe("1700");
  });
});
