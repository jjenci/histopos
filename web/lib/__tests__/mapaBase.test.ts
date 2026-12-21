/**
 * El mapa base con geografía y lo humano a elección:
 *
 * - `lib/map/capasBase.ts`: a qué grupo va cada capa de Positron y cómo se encienden y
 *   apagan (fronteras, ciudades, carreteras), sin tocar la geografía ni las divisiones
 *   internas, que siguen apagadas siempre.
 * - `lib/map/geografiaBase.ts`: el relieve y las coberturas que se añaden, en su sitio de la
 *   pila y sin duplicarse; nada en el estilo de reserva.
 * - El estado: una selección para el presente y otra para la cartografía histórica.
 */
import { describe, expect, it } from "vitest";
import { createStore } from "zustand";
import type { Map as MapaMapLibre } from "maplibre-gl";
import {
  CAPAS_BASE_ACTUAL,
  CAPAS_BASE_GEOGRAFICO,
  aplicarCapasBase,
  capasBaseDe,
  grupoCapaBase,
  modoCapasBase,
  type CapasBase,
} from "@/lib/map/capasBase";
import {
  CAPAS_GEOGRAFIA,
  CAPA_PICOS,
  CAPA_RELIEVE_DEM,
  CAPA_RELIEVE_NE,
  CAPA_VEGETACION,
  FUENTE_DEM,
  FUENTE_NE,
  paintGeografia,
  pintarGeografiaBase,
  ponerGeografiaBase,
} from "@/lib/map/geografiaBase";
import { esCapaBase } from "@/lib/map/tinteBase";
import { TOKENS_POR_DEFECTO } from "@/lib/map/tokensMapa";
import { createViewSlice } from "@/lib/store/viewSlice";
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { capasBaseVigentes } from "@/lib/store/selectors";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import type { AppState } from "@/lib/store/types";

const CLARO = TOKENS_POR_DEFECTO.claro;
const OSCURO = TOKENS_POR_DEFECTO.oscuro;

interface Capa {
  id: string;
  type: string;
  source?: string;
  "source-layer"?: string;
  paint?: Record<string, unknown>;
  layout?: Record<string, unknown>;
}

/**
 * Las capas del Positron publicado (id, tipo, `source-layer`), copiadas de
 * `hyperknot/openfreemap-styles` (`styles/positron/style.json`, 2026-11), en su orden.
 */
const POSITRON: [string, string, string | null][] = [
  ["background", "background", null],
  ["park", "fill", "park"],
  ["water", "fill", "water"],
  ["landcover_ice_shelf", "fill", "landcover"],
  ["landcover_glacier", "fill", "landcover"],
  ["landuse_residential", "fill", "landuse"],
  ["landcover_wood", "fill", "landcover"],
  ["waterway", "line", "waterway"],
  ["building", "fill", "building"],
  ["tunnel_motorway_casing", "line", "transportation"],
  ["tunnel_motorway_inner", "line", "transportation"],
  ["aeroway-taxiway", "line", "aeroway"],
  ["aeroway-runway-casing", "line", "aeroway"],
  ["aeroway-area", "fill", "aeroway"],
  ["aeroway-runway", "line", "aeroway"],
  ["road_area_pier", "fill", "transportation"],
  ["road_pier", "line", "transportation"],
  ["highway_path", "line", "transportation"],
  ["highway_minor", "line", "transportation"],
  ["highway_major_casing", "line", "transportation"],
  ["highway_major_inner", "line", "transportation"],
  ["highway_major_subtle", "line", "transportation"],
  ["highway_motorway_casing", "line", "transportation"],
  ["highway_motorway_inner", "line", "transportation"],
  ["highway_motorway_subtle", "line", "transportation"],
  ["railway_transit", "line", "transportation"],
  ["railway_transit_dashline", "line", "transportation"],
  ["railway_service", "line", "transportation"],
  ["railway_service_dashline", "line", "transportation"],
  ["railway", "line", "transportation"],
  ["railway_dashline", "line", "transportation"],
  ["highway_motorway_bridge_casing", "line", "transportation"],
  ["highway_motorway_bridge_inner", "line", "transportation"],
  ["boundary_3", "line", "boundary"],
  ["boundary_2", "line", "boundary"],
  ["boundary_disputed", "line", "boundary"],
  ["waterway_line_label", "symbol", "waterway"],
  ["water_name_point_label", "symbol", "water_name"],
  ["water_name_line_label", "symbol", "water_name"],
  ["highway-name-path", "symbol", "transportation_name"],
  ["highway-name-minor", "symbol", "transportation_name"],
  ["highway-name-major", "symbol", "transportation_name"],
  ["highway-shield-non-us", "symbol", "transportation_name"],
  ["highway-shield-us-interstate", "symbol", "transportation_name"],
  ["road_shield_us", "symbol", "transportation_name"],
  ["airport", "symbol", "aerodrome_label"],
  ["label_other", "symbol", "place"],
  ["label_village", "symbol", "place"],
  ["label_town", "symbol", "place"],
  ["label_state", "symbol", "place"],
  ["label_city", "symbol", "place"],
  ["label_city_capital", "symbol", "place"],
  ["label_country_3", "symbol", "place"],
  ["label_country_2", "symbol", "place"],
  ["label_country_1", "symbol", "place"],
];

const positron = (): Capa[] =>
  POSITRON.map(([id, type, sl]) => ({
    id,
    type,
    ...(sl ? { source: "openmaptiles", "source-layer": sl } : {}),
    paint: {},
  }));

/** Capas propias de la app, que nada de esto debe tocar. */
const propias = (): Capa[] => [
  { id: "world-paises-line", type: "line", source: "world-paises", paint: {} },
  { id: "ambitos-fill", type: "fill", source: "ambitos", paint: {} },
  { id: "padres-line", type: "line", source: "padres", paint: {} },
];

/** Un MapLibre de pega: capas en orden, fuentes, `layout`/`paint` y cuenta de escrituras. */
class MapaFalso {
  capas: Capa[];
  fuentes: Record<string, unknown>;
  escrituras = 0;
  constructor(capas: Capa[], fuentes: Record<string, unknown> = { openmaptiles: {}, ne2_shaded: {} }) {
    this.capas = capas;
    this.fuentes = { ...fuentes };
  }
  getStyle() {
    return { layers: this.capas };
  }
  getLayer(id: string) {
    return this.capas.find((c) => c.id === id);
  }
  getSource(id: string) {
    return this.fuentes[id];
  }
  addSource(id: string, spec: unknown) {
    if (this.fuentes[id]) throw new Error(`fuente repetida: ${id}`);
    this.fuentes[id] = spec;
  }
  addLayer(capa: Capa, antes?: string) {
    if (this.getLayer(capa.id)) throw new Error(`capa repetida: ${capa.id}`);
    const i = antes ? this.capas.findIndex((c) => c.id === antes) : -1;
    const copia = { ...capa, paint: { ...(capa.paint ?? {}) } };
    if (i < 0) this.capas.push(copia);
    else this.capas.splice(i, 0, copia);
  }
  getLayoutProperty(id: string, prop: string) {
    return this.getLayer(id)?.layout?.[prop];
  }
  setLayoutProperty(id: string, prop: string, valor: unknown) {
    const capa = this.getLayer(id);
    if (!capa) throw new Error(`setLayoutProperty sin capa: ${id}`);
    capa.layout = { ...capa.layout, [prop]: valor };
    this.escrituras++;
  }
  getPaintProperty(id: string, prop: string) {
    return this.getLayer(id)?.paint?.[prop];
  }
  setPaintProperty(id: string, prop: string, valor: unknown) {
    const capa = this.getLayer(id);
    if (!capa) throw new Error(`setPaintProperty sin capa: ${id}`);
    capa.paint = { ...capa.paint, [prop]: valor };
    this.escrituras++;
  }
  visible(id: string) {
    return (this.getLayoutProperty(id, "visibility") ?? "visible") === "visible";
  }
  orden(id: string) {
    return this.capas.findIndex((c) => c.id === id);
  }
}

const como = (m: MapaFalso) => m as unknown as MapaMapLibre;
const visibles = (m: MapaFalso) => m.capas.filter((c) => m.visible(c.id)).map((c) => c.id);

describe("grupoCapaBase: cada capa de Positron en su grupo", () => {
  const grupo = (id: string) => {
    const c = positron().find((x) => x.id === id)!;
    return grupoCapaBase(c);
  };

  it("geografía: fondo, agua, ríos, coberturas naturales y sus rótulos", () => {
    for (const id of [
      "background",
      "water",
      "waterway",
      "landcover_ice_shelf",
      "landcover_glacier",
      "landcover_wood",
      "waterway_line_label",
      "water_name_point_label",
      "water_name_line_label",
    ]) {
      expect(grupo(id), id).toBe("geografia");
    }
  });

  it("fronteras: límites de país y nombres de países y regiones", () => {
    for (const id of ["boundary_2", "boundary_disputed", "label_state", "label_country_1", "label_country_2", "label_country_3"]) {
      expect(grupo(id), id).toBe("fronteras");
    }
  });

  it("ciudades: nombres de núcleos, usos urbanos, edificios, parques y aeropuertos", () => {
    for (const id of [
      "label_city",
      "label_city_capital",
      "label_town",
      "label_village",
      "label_other",
      "landuse_residential",
      "building",
      "park",
      "aeroway-runway",
      "aeroway-area",
      "airport",
    ]) {
      expect(grupo(id), id).toBe("ciudades");
    }
  });

  it("carreteras: carreteras, vías férreas, nombres y escudos", () => {
    for (const id of ["highway_minor", "highway_motorway_inner", "railway", "tunnel_motorway_casing", "highway-name-major", "highway-shield-non-us"]) {
      expect(grupo(id), id).toBe("carreteras");
    }
  });

  it("toda capa de Positron cae en algún grupo conocido", () => {
    for (const c of positron()) {
      expect(["geografia", "fronteras", "ciudades", "carreteras"]).toContain(grupoCapaBase(c));
    }
  });
});

describe("aplicarCapasBase", () => {
  it("«Actual» deja Positron como viene", () => {
    const m = new MapaFalso([...positron(), ...propias()]);
    aplicarCapasBase(como(m), CAPAS_BASE_ACTUAL);
    expect(m.escrituras).toBe(0);
  });

  it("«Solo geográfico» apaga todo lo humano y nada más", () => {
    const m = new MapaFalso([...positron(), ...propias()]);
    aplicarCapasBase(como(m), CAPAS_BASE_GEOGRAFICO);
    const quedan = visibles(m);
    for (const c of positron()) {
      const esGeo = grupoCapaBase(c) === "geografia";
      // `boundary_3` no la toca nadie aquí: la apaga `ocultarFronterasBase` siempre.
      if (c.id === "boundary_3") continue;
      expect(quedan.includes(c.id), c.id).toBe(esGeo);
    }
    for (const c of propias()) expect(m.visible(c.id), c.id).toBe(true);
  });

  it("cada grupo por separado", () => {
    const m = new MapaFalso(positron());
    aplicarCapasBase(como(m), { fronteras: false, ciudades: true, carreteras: true });
    expect(m.visible("boundary_2")).toBe(false);
    expect(m.visible("label_country_1")).toBe(false);
    expect(m.visible("label_city")).toBe(true);
    expect(m.visible("highway_minor")).toBe(true);
    aplicarCapasBase(como(m), { fronteras: true, ciudades: false, carreteras: true });
    expect(m.visible("boundary_2")).toBe(true);
    expect(m.visible("label_city")).toBe(false);
    expect(m.visible("highway_minor")).toBe(true);
  });

  it("nunca reenciende las divisiones administrativas internas", () => {
    const m = new MapaFalso(positron());
    m.setLayoutProperty("boundary_3", "visibility", "none");
    aplicarCapasBase(como(m), CAPAS_BASE_GEOGRAFICO);
    aplicarCapasBase(como(m), CAPAS_BASE_ACTUAL);
    expect(m.visible("boundary_3")).toBe(false);
  });

  it("es idempotente: la segunda vez no escribe nada", () => {
    const m = new MapaFalso(positron());
    aplicarCapasBase(como(m), CAPAS_BASE_GEOGRAFICO);
    const antes = m.escrituras;
    aplicarCapasBase(como(m), CAPAS_BASE_GEOGRAFICO);
    expect(m.escrituras).toBe(antes);
  });

  it("no toca la geografía que añade la app (prefijo `base-`)", () => {
    const m = new MapaFalso(positron());
    ponerGeografiaBase(como(m), CLARO);
    aplicarCapasBase(como(m), CAPAS_BASE_GEOGRAFICO);
    for (const id of CAPAS_GEOGRAFIA) expect(m.visible(id), id).toBe(true);
  });
});

describe("modoCapasBase y capasBaseDe", () => {
  it("resume la selección", () => {
    expect(modoCapasBase(CAPAS_BASE_ACTUAL)).toBe("actual");
    expect(modoCapasBase(CAPAS_BASE_GEOGRAFICO)).toBe("geografico");
    expect(modoCapasBase({ fronteras: true, ciudades: false, carreteras: false })).toBe("personalizado");
  });

  it("normaliza lo guardado: lo que falta o no es booleano toma el defecto", () => {
    expect(capasBaseDe(undefined, CAPAS_BASE_ACTUAL)).toEqual(CAPAS_BASE_ACTUAL);
    expect(capasBaseDe("roto", CAPAS_BASE_GEOGRAFICO)).toEqual(CAPAS_BASE_GEOGRAFICO);
    expect(capasBaseDe({ fronteras: false, ciudades: "no" }, CAPAS_BASE_ACTUAL)).toEqual({
      fronteras: false,
      ciudades: true,
      carreteras: true,
    });
  });
});

describe("ponerGeografiaBase", () => {
  it("añade relieve, coberturas y picos en su sitio de la pila", () => {
    const m = new MapaFalso([...positron()]);
    ponerGeografiaBase(como(m), CLARO);
    for (const id of CAPAS_GEOGRAFIA) expect(m.getLayer(id), id).toBeDefined();
    expect(m.getSource(FUENTE_DEM)).toBeDefined();
    // Relieve de Natural Earth y coberturas: sobre el fondo y bajo el agua.
    expect(m.orden(CAPA_RELIEVE_NE)).toBeGreaterThan(m.orden("background"));
    expect(m.orden(CAPA_RELIEVE_NE)).toBeLessThan(m.orden("water"));
    expect(m.orden(CAPA_VEGETACION)).toBeLessThan(m.orden("water"));
    // Hillshade: sobre el agua y bajo los ríos (y por tanto bajo carreteras y rótulos).
    expect(m.orden(CAPA_RELIEVE_DEM)).toBeGreaterThan(m.orden("water"));
    expect(m.orden(CAPA_RELIEVE_DEM)).toBeLessThan(m.orden("waterway"));
    // Picos: bajo los rótulos de lugar.
    expect(m.orden(CAPA_PICOS)).toBeLessThan(m.orden("label_other"));
  });

  it("usa la fuente de Natural Earth que ya trae Positron, y si no la añade", () => {
    const conFuente = new MapaFalso(positron());
    const original = conFuente.getSource(FUENTE_NE);
    ponerGeografiaBase(como(conFuente), CLARO);
    expect(conFuente.getSource(FUENTE_NE)).toBe(original);

    const sinFuente = new MapaFalso(positron(), { openmaptiles: {} });
    ponerGeografiaBase(como(sinFuente), CLARO);
    expect(sinFuente.getSource(FUENTE_NE)).toMatchObject({ type: "raster" });
  });

  it("es idempotente: dos llamadas no duplican nada", () => {
    const m = new MapaFalso(positron());
    ponerGeografiaBase(como(m), CLARO);
    const n = m.capas.length;
    expect(() => ponerGeografiaBase(como(m), CLARO)).not.toThrow();
    expect(m.capas.length).toBe(n);
  });

  it("en el estilo de reserva (sin `openmaptiles`) no hace nada", () => {
    const m = new MapaFalso([{ id: "fondo-reserva", type: "background", paint: {} }], {});
    ponerGeografiaBase(como(m), CLARO);
    expect(m.capas.map((c) => c.id)).toEqual(["fondo-reserva"]);
    expect(m.fuentes).toEqual({});
  });

  it("el tinte del tema no las toca: son de la app", () => {
    const m = new MapaFalso(positron());
    ponerGeografiaBase(como(m), CLARO);
    for (const id of CAPAS_GEOGRAFIA) expect(esCapaBase(m.getLayer(id) as never), id).toBe(false);
  });
});

describe("pintarGeografiaBase: el tema", () => {
  it("repinta con los tokens del tema e ida y vuelta deja el claro", () => {
    const m = new MapaFalso(positron());
    ponerGeografiaBase(como(m), CLARO);
    expect(m.getPaintProperty(CAPA_VEGETACION, "fill-color")).toBe(CLARO.vegetacion);
    pintarGeografiaBase(como(m), OSCURO);
    expect(m.getPaintProperty(CAPA_VEGETACION, "fill-color")).toBe(OSCURO.vegetacion);
    expect(m.getPaintProperty(CAPA_RELIEVE_NE, "raster-saturation")).toBe(-1);
    pintarGeografiaBase(como(m), CLARO);
    for (const [id, paint] of Object.entries(paintGeografia(CLARO))) {
      for (const [prop, valor] of Object.entries(paint)) expect(m.getPaintProperty(id, prop), `${id} ${prop}`).toEqual(valor);
    }
  });

  it("es idempotente", () => {
    const m = new MapaFalso(positron());
    ponerGeografiaBase(como(m), OSCURO);
    const antes = m.escrituras;
    pintarGeografiaBase(como(m), OSCURO);
    expect(m.escrituras).toBe(antes);
  });

  it("el hillshade lleva el alfa en el color", () => {
    const p = paintGeografia(CLARO)[CAPA_RELIEVE_DEM];
    expect(p["hillshade-shadow-color"]).toMatch(/^rgba\(/);
    expect(p["hillshade-highlight-color"]).toMatch(/^rgba\(/);
  });
});

describe("el estado: una selección para hoy y otra para la cartografía histórica", () => {
  const makeStore = () => createStore<AppState>()((...a) => ({ ...createViewSlice(...a), ...createTiempoSlice(...a) }) as AppState);
  const vigentes = (s: ReturnType<typeof makeStore>): CapasBase => capasBaseVigentes(s.getState());

  it("hoy arranca en «actual»; la histórica, en «solo geográfico»", () => {
    const s = makeStore();
    expect(vigentes(s)).toEqual(CAPAS_BASE_ACTUAL);
    s.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST });
    expect(vigentes(s)).toEqual(CAPAS_BASE_GEOGRAFICO);
  });

  it("cada cartografía recuerda la suya", () => {
    const s = makeStore();
    s.getState().setCapasBase({ carreteras: false });
    s.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST });
    expect(vigentes(s)).toEqual(CAPAS_BASE_GEOGRAFICO);
    s.getState().setCapasBase({ fronteras: true });
    expect(vigentes(s)).toEqual({ fronteras: true, ciudades: false, carreteras: false });
    s.setState({ fuenteFronteras: null });
    expect(vigentes(s)).toEqual({ fronteras: true, ciudades: true, carreteras: false });
  });

  it("el selector devuelve el objeto guardado (estable entre renders)", () => {
    const s = makeStore();
    expect(vigentes(s)).toBe(vigentes(s));
  });
});
