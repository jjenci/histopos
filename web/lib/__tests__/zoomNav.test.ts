// La navegación por zoom genérica (generalización, fase 3, C11, plan § B.4): el plan de una vista sale
// de los niveles que sirve `/api/ubicaciones` bajo su país (`zoomMin` o, sin él, el lado del nivel:
// plan § B.3), con las respuestas REALES grabadas (`fixtures/api/`). «Toda España por provincias» con
// el IGN es lo de siempre: comunidades por debajo de 5, provincias, municipios desde 7,2, secciones por
// bbox desde 10 (antes, cuatro bandas con nombre de nivel escritas en `zoomNav.ts`).

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  MARGEN_ANCLA,
  anclarAlEncuadre,
  bandaPorZoom,
  bboxDeLaBanda,
  fronteraPorBanda,
  ladoMaxBbox,
  mismosCodigos,
  nivelDeBanda,
  nivelPorBbox,
  planZoom,
  rejillaBbox,
  unidadesVisibles,
  zoomDelNivel,
  type DatosNivelZoom,
  type PlanZoom,
} from "@/lib/core/zoomNav";
import { claveProfunda } from "@/lib/core/frontera";
import { TOPE_UNIDADES, ladoNivel, zoomDeLado } from "@/lib/core/resolucion";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";

const leer = (nombre: string): RespuestaUbicaciones =>
  JSON.parse(readFileSync(path.join(__dirname, "fixtures", "api", nombre), "utf8")) as RespuestaUbicaciones;

/** Los datos de zoom de cada nivel por su clave de nivel, de una respuesta de `/api/ubicaciones`. */
function datosDe(r: RespuestaUbicaciones, profundidadDe: Record<string, number>) {
  const porProfundidad = new Map(r.niveles.map((n) => [n.clave, n] as const));
  return (clave: string): DatosNivelZoom | null => {
    const p = profundidadDe[clave];
    return p === undefined ? null : (porProfundidad.get(String(p)) ?? null);
  };
}

// España con el IGN (la raíz grabada): comunidades 1 (sin zoom), provincias 2 (5), municipios 3 (7,2),
// secciones 4 (10, 36.446: por encima del tope).
const ESPANA = datosDe(leer("ubicaciones__ambito=id_281531.json"), { ccaa: 1, provincia: 2, municipio: 3, seccion: 4 });
const PROVINCIAS = planZoom({ nivel: "provincia", padre: "ccaa", hijas: "municipio", nietas: "seccion", datos: ESPANA })!;

// Francia con CGAZ (sin `zoom_min`: el zoom sale del lado de cada nivel).
const FRANCIA = datosDe(leer("ubicaciones__ambito=id_281571.json"), { "1": 1, "2": 2, "3": 3, "4": 4, "5": 5 });

describe("zoomNav/planZoom · España por provincias con el IGN (lo de siempre)", () => {
  it("los umbrales son los `zoom_min` sembrados y las secciones van por bbox", () => {
    expect(PROVINCIAS).toMatchObject({
      nivel: "provincia",
      padre: "ccaa",
      agrupar: 5,
      hijas: "municipio",
      desplegar: 7.2,
      nietas: "seccion",
      nietasDesde: 10,
      porBbox: "seccion",
    });
    expect(PROVINCIAS.desplegar).toBeCloseTo(7.2, 5);
    expect(PROVINCIAS.ladoBbox).toBeCloseTo(0.0334, 4);
  });

  it("cada zoom cae en la banda de siempre", () => {
    const nivelA = (z: number) => nivelDeBanda(PROVINCIAS, bandaPorZoom(z, PROVINCIAS));
    expect([3, 4.99].map(nivelA)).toEqual(["ccaa", "ccaa"]);
    expect([5, 6, 7.19].map(nivelA)).toEqual(["provincia", "provincia", "provincia"]);
    expect([7.2, 9.99].map(nivelA)).toEqual(["municipio", "municipio"]);
    expect([10, 14].map(nivelA)).toEqual(["seccion", "seccion"]);
  });
});

describe("zoomNav/planZoom · sin zoom en el catálogo, el del lado del nivel (plan § B.3)", () => {
  it("Francia por regiones: no se agrupa (el padre es el ámbito) y se baja por departamentos y distritos", () => {
    const plan = planZoom({ nivel: "1", padre: null, hijas: "2", nietas: "3", datos: FRANCIA })!;
    const lado = (p: number) => ladoNivel(FRANCIA(String(p))!.areaKm2, FRANCIA(String(p))!.nUnidades)!;
    expect(plan.agrupar).toBeNull();
    expect(plan.padre).toBeNull();
    expect(plan.desplegar).toBeCloseTo(zoomDeLado(lado(2)), 6);
    expect(plan.nietasDesde).toBeCloseTo(zoomDeLado(lado(3)), 6);
    // 96 departamentos y 320 distritos: caben en el tope, se despliegan por padres.
    expect(plan.porBbox).toBeNull();
    expect(plan.ladoBbox).toBeNull();
    // Unos 5,6 y 6,4: más hondo, más zoom.
    expect(plan.desplegar!).toBeGreaterThan(5);
    expect(plan.nietasDesde!).toBeGreaterThan(plan.desplegar!);
  });

  it("Francia por cantones: las comunas pasan del tope y van por bbox, sin nietas", () => {
    const plan = planZoom({ nivel: "4", padre: null, hijas: "5", nietas: null, datos: FRANCIA })!;
    expect(FRANCIA("5")!.nUnidades).toBeGreaterThan(TOPE_UNIDADES);
    expect(plan.porBbox).toBe("5");
    expect(plan.nietas).toBeNull();
    expect(plan.nietasDesde).toBeNull();
  });

  it("zoomDelNivel: el del catálogo manda; sin él, el del lado; sin área, ninguno", () => {
    expect(zoomDelNivel({ zoomMin: 7.2, areaKm2: 1, nUnidades: 1 })).toBe(7.2);
    expect(zoomDelNivel({ zoomMin: null, areaKm2: 549526, nUnidades: 13 })).toBeCloseTo(zoomDeLado(ladoNivel(549526, 13)!), 9);
    expect(zoomDelNivel({ zoomMin: null, areaKm2: null, nUnidades: 13 })).toBeNull();
    expect(zoomDelNivel(null)).toBeNull();
  });
});

describe("zoomNav/planZoom · casos límite", () => {
  it("sin padre que agrupar ni hijas que desplegar, no hay plan", () => {
    expect(planZoom({ nivel: "seccion", padre: null, hijas: null, nietas: null, datos: ESPANA })).toBeNull();
    // Hijas sin ningún zoom conocido: tampoco.
    expect(planZoom({ nivel: "x", padre: null, hijas: "y", nietas: null, datos: () => null })).toBeNull();
  });

  it("España por comunidades: no se agrupa en el país y las nietas (municipios) caben en el tope", () => {
    const plan = planZoom({ nivel: "ccaa", padre: null, hijas: "provincia", nietas: "municipio", datos: ESPANA })!;
    expect(plan).toMatchObject({ agrupar: null, desplegar: 5, nietasDesde: 7.2, porBbox: null });
  });

  it("España por municipios: las secciones (las hijas) pasan del tope y van por bbox desde 10", () => {
    const plan = planZoom({ nivel: "municipio", padre: null, hijas: "seccion", nietas: null, datos: ESPANA })!;
    expect(plan).toMatchObject({ agrupar: null, desplegar: 10, porBbox: "seccion", nietas: null });
    expect(bandaPorZoom(10, plan)).toBe(1);
  });

  it("los umbrales no retroceden: un nivel más hondo con menos zoom se enseña con el de encima", () => {
    const datos = (c: string): DatosNivelZoom | null =>
      ({ a: { zoomMin: 6, areaKm2: null, nUnidades: 10 }, b: { zoomMin: 5, areaKm2: null, nUnidades: 10 } })[c] ?? null;
    const plan = planZoom({ nivel: "a", padre: "p", hijas: "b", nietas: null, datos })!;
    expect(plan.agrupar).toBe(6);
    expect(plan.desplegar).toBe(6);
  });

  it("nivelPorBbox: las hijas si pasan del tope; si no, las nietas; si no, ninguno", () => {
    const n = (m: Record<string, number>) => (c: string) => m[c] ?? null;
    expect(nivelPorBbox("h", "n", n({ h: TOPE_UNIDADES + 1, n: 5 }))).toBe("h");
    expect(nivelPorBbox("h", "n", n({ h: TOPE_UNIDADES, n: TOPE_UNIDADES + 1 }))).toBe("n");
    expect(nivelPorBbox("h", "n", n({ h: 5, n: 5 }))).toBeNull();
    expect(nivelPorBbox(null, "n", n({ n: TOPE_UNIDADES + 1 }))).toBeNull();
  });
});

describe("zoomNav/anclarAlEncuadre", () => {
  it("con el encuadre dentro de la banda de la vista, el mismo plan (España por provincias a 1440 px)", () => {
    expect(anclarAlEncuadre(PROVINCIAS, 5.81)).toBe(PROVINCIAS);
    expect(anclarAlEncuadre(PROVINCIAS, null)).toBe(PROVINCIAS);
  });

  it("un encuadre ya en la banda de las hijas corre los umbrales de despliegue hasta medio zoom por encima", () => {
    const plan = anclarAlEncuadre(PROVINCIAS, 7.85);
    expect(plan.desplegar).toBeCloseTo(7.85 + MARGEN_ANCLA, 9);
    expect(plan.nietasDesde).toBeCloseTo(10 + (7.85 + MARGEN_ANCLA - 7.2), 9);
    expect(plan.agrupar).toBe(5);
    expect(bandaPorZoom(7.85, plan)).toBe(0);
    expect(bandaPorZoom(7.85 + 1, plan)).toBe(1);
  });

  it("el de agrupar no se corre: con el mapa pequeño (encuadre por debajo de 5) se agrupa al primer movimiento, como siempre", () => {
    expect(anclarAlEncuadre(PROVINCIAS, 4.7)).toBe(PROVINCIAS);
    expect(bandaPorZoom(4.7, anclarAlEncuadre(PROVINCIAS, 4.7))).toBe(-1);
  });
});

/** Un plan de prueba: provincias (p) → municipios (m) → secciones (s). */
const plan = (porBbox: string | null, extra: Partial<PlanZoom> = {}): PlanZoom => ({
  nivel: "p", padre: "c", agrupar: 5, hijas: "m", desplegar: 7, nietas: porBbox === "m" ? null : "s", nietasDesde: porBbox === "m" ? null : 10,
  porBbox, ladoBbox: porBbox ? 0.0334 : null, ...extra,
});

describe("zoomNav/fronteraPorBanda", () => {
  const visibles = { base: ["id:28", "id:8", "id:28"], hijas: ["id:28079", "id:8019"] };

  it("−1 agrupa todas las unidades del padre; 0 deja la frontera vacía", () => {
    expect(fronteraPorBanda(-1, plan("s"), visibles, ["id:9", "id:1"])).toEqual({ expandidas: [], colapsadas: ["id:1", "id:9"] });
    expect(fronteraPorBanda(0, plan("s"), visibles, ["id:1"])).toEqual({ expandidas: [], colapsadas: [] });
  });

  it("1 despliega solo las unidades visibles de la vista, sin repetir", () => {
    expect(fronteraPorBanda(1, plan("s"), visibles, ["id:1"])).toEqual({ expandidas: ["id:28", "id:8"], colapsadas: [] });
  });

  it("2 con las nietas por bbox mantiene la base desplegada (las nietas las pone la capa del encuadre)", () => {
    expect(fronteraPorBanda(2, plan("s"), visibles, ["id:1"])).toEqual({ expandidas: ["id:28", "id:8"], colapsadas: [] });
  });

  it("2 con las nietas por padres despliega además las hijas visibles (clave profunda)", () => {
    expect(fronteraPorBanda(2, plan(null), visibles, [])).toEqual({
      expandidas: [claveProfunda("m", "id:28079"), claveProfunda("m", "id:8019"), "id:28", "id:8"].sort(),
      colapsadas: [],
    });
  });

  it("con las hijas por bbox no se despliega nada por padres", () => {
    expect(fronteraPorBanda(1, plan("m"), visibles, [])).toEqual({ expandidas: [], colapsadas: [] });
  });
});

describe("zoomNav/unidadesVisibles", () => {
  const claveDe = (c: string) => ({ "09": "id:283101" })[c] ?? null;

  it("de cada cadena, la unidad de la vista (su último eslabón) y las hijas del plan", () => {
    const v = unidadesVisibles(
      [
        [{ nivel: null, codigo: "id:1" }],
        [{ nivel: "m", codigo: "id:11" }, { nivel: "p", codigo: "id:2" }],
        [{ nivel: "s", codigo: "id:111" }, { nivel: "m", codigo: "id:12" }, { nivel: "p", codigo: "id:2" }],
        [{ nivel: "m", codigo: "id:13" }, { nivel: null, codigo: "09" }],
      ],
      "m",
      claveDe,
      new Set(),
    );
    expect(v.base.sort()).toEqual(["id:1", "id:2", "id:283101"]);
    expect(v.hijas.sort()).toEqual(["id:11", "id:12", "id:13"]);
  });

  it("una virtual solo si es de la vista; los agregados y las fusiones no son unidades de la vista", () => {
    const v = unidadesVisibles(
      [[{ nivel: null, codigo: "VIR:p" }], [{ nivel: null, codigo: "VIR:m" }], [{ nivel: null, codigo: "AGG:c:id:1" }], [{ nivel: null, codigo: "FUS:x" }]],
      null,
      claveDe,
      new Set(["VIR:p"]),
    );
    expect(v).toEqual({ base: ["VIR:p"], hijas: [] });
  });
});

describe("zoomNav/bboxDeLaBanda", () => {
  const madrid: [number, number, number, number] = [-4.36, 40.13, -3.04, 40.7];

  it("solo en la banda que carga por bbox: la de las nietas o, si van por bbox, la de las hijas", () => {
    expect(bboxDeLaBanda(1, plan("s"), madrid)).toBeNull();
    expect(bboxDeLaBanda(2, plan("s"), madrid)).toEqual([-4.4, 40.1, -3, 40.7]);
    expect(bboxDeLaBanda(1, plan("m"), madrid)).toEqual([-4.4, 40.1, -3, 40.7]);
    expect(bboxDeLaBanda(2, plan(null), madrid)).toBeNull();
  });

  it("las secciones de España van a la rejilla de 0,05 de siempre; el mapa inclinado se recorta", () => {
    expect(rejillaBbox(PROVINCIAS.ladoBbox!)).toBe(0.05);
    expect(rejillaBbox(0.0708)).toBe(0.1);
    expect(rejillaBbox(50)).toBe(10);
    const lado = ladoMaxBbox(PROVINCIAS.ladoBbox!);
    // En el recorte caben como mucho la mitad de las unidades del tope (el servidor rechaza más).
    expect((lado / PROVINCIAS.ladoBbox!) ** 2).toBeCloseTo(TOPE_UNIDADES / 2, 6);
    const b = bboxDeLaBanda(2, PROVINCIAS, [-8, 39, 0.5, 46])!;
    expect(b[2] - b[0]).toBeLessThanOrEqual(lado + 0.1);
    expect(b[3] - b[1]).toBeLessThanOrEqual(lado + 0.1);
  });
});

describe("zoomNav/mismosCodigos", () => {
  it("compara conjuntos ordenados por igualdad", () => {
    expect(mismosCodigos(["08", "28"], ["08", "28"])).toBe(true);
    expect(mismosCodigos(["08"], ["08", "28"])).toBe(false);
    expect(mismosCodigos([], [])).toBe(true);
  });
});

describe("zoomNav/planZoom · un nivel que no cabe ni por padres, por el encuadre (fase 3, C9g)", () => {
  // Las aldeas de la India (nivel 5 de geoBoundaries), como las sirve `/api/ubicaciones` de la India en
  // el PC: 649.707 en 2.648.752 km², sin `zoom_min`.
  const ALDEAS: DatosNivelZoom = { zoomMin: null, areaKm2: 2_648_752.8, nUnidades: 649_707 };
  const datos = (n: string) => (n === "5" ? ALDEAS : null);
  const vista = planZoom({ nivel: "5", padre: null, hijas: null, nietas: null, datos, porEncuadre: true })!;

  it("el plan es solo la vista por bbox, desde el zoom del nivel (el de su lado), sin agrupar ni desplegar", () => {
    const lado = ladoNivel(ALDEAS.areaKm2, ALDEAS.nUnidades)!;
    expect(vista).toEqual({
      nivel: "5", padre: null, agrupar: null, hijas: null, desplegar: zoomDeLado(lado), nietas: null, nietasDesde: null,
      porBbox: "5", ladoBbox: lado,
    });
    expect(vista.desplegar).toBeCloseTo(10.8, 1);
    // Sin él, el mismo nivel no tiene nada que hacer (ni padre ni hijas): sin plan, como siempre.
    expect(planZoom({ nivel: "5", padre: null, hijas: null, nietas: null, datos })).toBeNull();
    // Sin área ni recuento no se sabe desde qué zoom: sin plan (queda el aviso).
    expect(planZoom({ nivel: "5", padre: null, hijas: null, nietas: null, datos: () => null, porEncuadre: true })).toBeNull();
  });

  it("por debajo de su zoom, ningún bbox (el aviso); desde él, la pantalla recortada al lado máximo y a la rejilla del nivel", () => {
    const pantalla: [number, number, number, number] = [80.13, 26.21, 81.27, 26.92];
    expect(bandaPorZoom(vista.desplegar! - 0.01, vista)).toBe(0);
    expect(bboxDeLaBanda(0, vista, pantalla)).toBeNull();
    expect(bandaPorZoom(vista.desplegar!, vista)).toBe(1);
    expect(rejillaBbox(vista.ladoBbox!)).toBe(0.02);
    expect(bboxDeLaBanda(1, vista, pantalla)).toEqual([80.12, 26.2, 81.28, 26.92]);
    // Una pantalla mayor que el lado máximo (1,8°) se recorta alrededor de su centro.
    const b = bboxDeLaBanda(1, vista, [75, 20, 85, 30])!;
    expect(b[2] - b[0]).toBeLessThanOrEqual(ladoMaxBbox(vista.ladoBbox!) + 0.04);
    expect((b[0] + b[2]) / 2).toBeCloseTo(80, 1);
    // No despliega nada por padres: no hay hijas.
    expect(fronteraPorBanda(1, vista, { base: ["id:1"], hijas: [] }, [])).toEqual({ expandidas: [], colapsadas: [] });
  });
});
