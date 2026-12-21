import { describe, it, expect } from "vitest";
import { createViewSlice } from "@/lib/store/viewSlice";
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { createContextoSlice } from "@/lib/store/contextoSlice";
import { nuevaComparacion } from "@/lib/core/compare";
import { bDeEleccion } from "@/lib/dominios/electoral/comparacion";
import { buildHierarchy } from "@/lib/core/hierarchy";
import type { AppState } from "@/lib/store/types";
import type { HierarchyData } from "@/lib/types";

// Jerarquía de producción (4 niveles): nación raíz, luego ccaa/provincia/municipio.
const DATA: HierarchyData = {
  niveles: [
    { key: "nacion", depth: 0, entityType: "nacion", labelSing: "España", labelPlur: "España" },
    { key: "ccaa", depth: 1, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 2, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 3, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
  ],
  edges: [],
};

/** Monta el viewSlice sobre un store mínimo en memoria para ejercer sus acciones. */
function makeView() {
  let state = {} as AppState;
  const set = (partial: unknown) => {
    const next = typeof partial === "function" ? (partial as (s: AppState) => Partial<AppState>)(state) : partial;
    state = { ...state, ...(next as Partial<AppState>) };
  };
  const slice = createViewSlice(set as never, (() => state) as never, {} as never);
  const tiempo = createTiempoSlice(set as never, (() => state) as never, {} as never);
  const contexto = createContextoSlice(set as never, (() => state) as never, {} as never);
  // `setEleccionId` filtra las simulaciones locales: el arnés las siembra vacías.
  state = { ...state, ...slice, ...tiempo, ...contexto, simVersions: [] } as AppState;
  state.setHierarchy(buildHierarchy(DATA));
  return { get: () => state, set: (p: Partial<AppState>) => set(p) };
}

describe("viewSlice/verNivel", () => {
  it("desde España (sin ancestros) salta a cualquier nivel sin ancestros", () => {
    const v = makeView();
    v.get().verNivel("municipio");
    expect(v.get().nivel).toBe("municipio");
    expect(v.get().drillPath).toEqual([]);

    v.get().verNivel("ccaa");
    expect(v.get().nivel).toBe("ccaa");
    expect(v.get().drillPath).toEqual([]);
  });

  it("dentro de una provincia, ver provincias conserva la CCAA y descarta la provincia", () => {
    const v = makeView();
    v.set({ nivel: "municipio", drillPath: [
      { nivel: "ccaa", codigo: "09" },
      { nivel: "provincia", codigo: "08" },
    ] });
    v.get().verNivel("provincia");
    expect(v.get().nivel).toBe("provincia");
    // El ámbito se mantiene en la CCAA (ancestro por encima del nivel objetivo).
    expect(v.get().drillPath).toEqual([{ nivel: "ccaa", codigo: "09" }]);
  });

  it("subir a un nivel por encima del ámbito recorta los ancestros afectados", () => {
    const v = makeView();
    v.set({ nivel: "municipio", drillPath: [
      { nivel: "ccaa", codigo: "09" },
      { nivel: "provincia", codigo: "08" },
    ] });
    v.get().verNivel("ccaa");
    expect(v.get().nivel).toBe("ccaa");
    expect(v.get().drillPath).toEqual([]);
  });

  it("suelta el hover y el encuadre al cambiar de nivel", () => {
    // El bbox del viewport SÍ se tira: el mapa reemite el suyo al reencuadrar, y uno
    // rancio recalcularía el nivel de detalle contra la vista anterior.
    const v = makeView();
    v.set({ hoveredCodigo: "17", viewportBbox: [0, 0, 1, 1] });
    v.get().verNivel("municipio");
    expect(v.get().hoveredCodigo).toBeNull();
    expect(v.get().viewportBbox).toBeNull();
  });
});

// ── La selección deja de tirarse al navegar ───────────────────────────────────
//
// Era la consecuencia visible de que los códigos no llevaran su nivel: como la CCAA
// "09" (Cataluña) y la provincia "09" (Burgos) se llaman igual, la única forma segura
// de no confundirlas era empezar limpio en cada vista. Ahora la selección lleva su
// nivel dentro y lo único que cambia al navegar es el código con el que se dibuja.

describe("viewSlice: la selección sobrevive a la navegación", () => {
  it("entrar en una provincia y volver deja la provincia seleccionada", () => {
    const v = makeView();
    v.set({ nivel: "provincia", seleccion: { nivel: "provincia", codigo: "08" }, selectedCodigo: "08" });

    v.get().drillDown("08");
    expect(v.get().nivel).toBe("municipio");
    // Sigue seleccionada, pero aquí no se dibuja: lo que se ve son sus municipios.
    expect(v.get().seleccion).toEqual({ nivel: "provincia", codigo: "08" });
    expect(v.get().selectedCodigo).toBeNull();

    v.get().drillUp();
    expect(v.get().nivel).toBe("provincia");
    expect(v.get().selectedCodigo).toBe("08");
  });

  it("una ubicación de un nivel MÁS FINO no se dibuja arriba, pero no se pierde", () => {
    const v = makeView();
    v.set({ nivel: "municipio", seleccion: { nivel: "municipio", codigo: "08019" }, selectedCodigo: "08019" });
    v.get().verNivel("provincia");
    expect(v.get().selectedCodigo).toBeNull();
    v.get().verNivel("municipio");
    expect(v.get().selectedCodigo).toBe("08019");
  });

  it("una CCAA seleccionada se dibuja entre provincias SÓLO si la frontera la colapsa", () => {
    // El nombre del agregado (`AGG:ccaa:09`) existe únicamente cuando la frontera de detalle
    // ha colapsado esa CCAA; desplegada, lo que hay en pantalla son sus provincias.
    const v = makeView();
    v.set({
      nivel: "ccaa",
      seleccion: { nivel: "ccaa", codigo: "09" },
      selectedCodigo: "09",
      fronteraPorNivel: { provincia: { expandidas: [], colapsadas: ["09"] } },
    });
    v.get().verNivel("provincia");
    expect(v.get().colapsadas).toEqual(["09"]);
    expect(v.get().selectedCodigo).toBe("AGG:ccaa:09");

    v.get().setFrontera([], []);
    // Sin colapsar, no hay feature que resaltar; la selección sigue ahí igualmente.
    v.get().verNivel("ccaa");
    v.get().verNivel("provincia");
    expect(v.get().selectedCodigo).toBeNull();
    expect(v.get().seleccion).toEqual({ nivel: "ccaa", codigo: "09" });
  });

  it("cambiar de elección SÍ suelta la selección: es otro contexto", () => {
    const v = makeView();
    v.set({ nivel: "provincia", seleccion: { nivel: "provincia", codigo: "08" }, selectedCodigo: "08", simVersions: [] });
    v.get().setTiempo({ tipo: "eleccion", id: "otra" });
    expect(v.get().seleccion).toBeNull();
    expect(v.get().selectedCodigo).toBeNull();
  });

  it("cambiar de elección olvida también la frontera guardada de cada nivel", () => {
    const v = makeView();
    v.set({ nivel: "ccaa", expandidas: [], colapsadas: [], fronteraPorNivel: { provincia: { expandidas: ["28"], colapsadas: [] } } });
    v.get().setTiempo({ tipo: "eleccion", id: "generales-2019-11-10" });
    v.get().verNivel("provincia");
    expect(v.get().expandidas).toEqual([]);
  });
});

// ── La frontera de detalle se guarda con su nivel ─────────────────────────────

describe("viewSlice: la frontera de detalle por nivel", () => {
  it("volver a un nivel recupera la frontera que se hizo en él", () => {
    const v = makeView();
    v.set({ nivel: "provincia", expandidas: ["08"], colapsadas: [] });

    v.get().verNivel("ccaa");
    expect(v.get().expandidas).toEqual([]); // en CCAA esa frontera no significa nada

    v.get().verNivel("provincia");
    expect(v.get().expandidas).toEqual(["08"]);
  });

  it("la frontera de un nivel NO se aplica en otro (los códigos colisionan)", () => {
    const v = makeView();
    v.set({ nivel: "provincia", expandidas: ["08"], colapsadas: ["09"] });
    v.get().verNivel("ccaa");
    v.get().setFrontera(["16"], []);
    expect(v.get().expandidas).toEqual(["16"]);

    v.get().verNivel("provincia");
    expect(v.get().expandidas).toEqual(["08"]);
    expect(v.get().colapsadas).toEqual(["09"]);
  });
});

describe("viewSlice: qué le pasa a la comparación al navegar", () => {
  it("un solo eje activo: fijar otro sustituye al anterior", () => {
    const v = makeView();
    v.get().setComparacion(nuevaComparacion({ periodo: "2015" }));
    v.get().setComparacion(nuevaComparacion({ versionId: "sim-1" }));
    expect(v.get().comparacion?.eje).toBe("escenario");
    v.get().quitarComparacion();
    expect(v.get().comparacion).toBeNull();
  });

  it("cambiar de elección quita la B de escenario (la simulación se borra con ella)", () => {
    const v = makeView();
    v.get().setComparacion(nuevaComparacion({ versionId: "sim-1" }));
    v.get().setTiempo({ tipo: "eleccion", id: "generales-2019-11-10" });
    expect(v.get().comparacion).toBeNull();
  });

  it("cambiar de elección quita la B temporal igual a la nueva A y conserva una distinta", () => {
    const v = makeView();
    v.get().setComparacion(nuevaComparacion(bDeEleccion({ eleccionId: "generales-2019-11-10" })));
    v.get().setTiempo({ tipo: "eleccion", id: "generales-2016-06-26" });
    expect(v.get().comparacion?.b).toEqual(bDeEleccion({ eleccionId: "generales-2019-11-10" }));
    v.get().setTiempo({ tipo: "eleccion", id: "generales-2019-11-10" });
    expect(v.get().comparacion).toBeNull();
  });

  it("cambiar de indicador quita la B de periodo; el mismo indicador la conserva", () => {
    const v = makeView();
    v.get().setDato({ metrica: { kind: "indicador", codigo: "pib" }, periodo: "2020" });
    v.get().setComparacion(nuevaComparacion({ periodo: "2015" }));
    v.get().setDato({ periodo: "2021" });
    expect(v.get().comparacion?.b).toEqual({ periodo: "2015" });
    v.get().setDato({ metrica: { kind: "indicador", codigo: "poblacion" } });
    expect(v.get().comparacion).toBeNull();
  });

  it("pasar a un indicador quita la B de elección; el ámbito sobrevive a todo", () => {
    const v = makeView();
    v.get().setComparacion(nuevaComparacion(bDeEleccion({ eleccionId: "generales-2019-11-10" })));
    v.get().setDato({ metrica: { kind: "indicador", codigo: "pib" } });
    expect(v.get().comparacion).toBeNull();

    v.get().setComparacion(nuevaComparacion({ ambito: { nivel: "ccaa", codigo: "09" } }));
    v.get().setDato({ metrica: null });
    v.get().setTiempo({ tipo: "eleccion", id: "generales-2016-06-26" });
    v.get().verNivel("municipio");
    expect(v.get().comparacion?.b).toEqual({ ambito: { nivel: "ccaa", codigo: "09" } });
  });
});
