// @vitest-environment node
//
// Un nivel servido por encima del tope (fase 3, C2b, ronda 1; plan § B.3-B.4 y C7): el servidor
// contesta 400 `demasiadas_unidades` con cuántas son y su tope, y `consultaGeomNivel` lo pide por
// padres —las unidades del primer nivel bajo el ámbito, de `/api/ubicaciones`— partiendo otra vez
// la rama que aún no quepa. Lo que no cabe ni así es un aviso (`NivelDemasiadoGrandeError`), no un
// error crudo. Los recuentos y el tope son los de la respuesta: el test no escribe ninguno del código.

import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claveGeom } from "@/lib/core/asOf";
import { VECES_TOPE_POR_PADRES } from "@/lib/core/resolucion";
import {
  NivelDemasiadoGrandeError,
  bboxDelNivelEnEncuadre,
  consultaGeomNivel,
  consultaGeomNivelEnEncuadre,
  consultaUbicaciones,
} from "@/lib/query/territorio/nivelServido";
import type { Cartografia } from "@/lib/query/territorio/red";
import type { GeoFeatureCollection } from "@/lib/types";

const TOPE = 20_000;
const C: Cartografia = { fuente: null, asOf: null };
const FRANCIA = { nivel: "pais", codigo: "FRA" };

const unidad = (id: number, profundidad: number, padre: string) => ({
  type: "Feature",
  id,
  properties: { clave: `id:${id}`, nombre: `U${id}`, codigo: String(id), esquema: "x", padre, nHijos: 0, profundidad },
  geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
});
const coleccion = (...features: unknown[]) => ({ type: "FeatureCollection", features });
const demasiadas = (n: number) => ({ estado: 400, cuerpo: { error: "demasiadas_unidades", n, tope: TOPE, nivel: "5" } });
const hijas = (...us: [number, number][]) => ({
  ambito: null,
  cartografia: { id: "geoboundaries_cgaz", conFecha: false },
  niveles: [],
  ubicaciones: us.map(([id, profundidad]) => ({ clave: `id:${id}`, nombre: `U${id}`, codigo: null, esquema: null, padre: null, nHijos: 1, profundidad })),
});

/** Lo que sirve el servidor doblado: ruta + ámbito + nivel → respuesta. */
let servidor: Record<string, { estado?: number; cuerpo: unknown }>;
let pedidas: string[];
/** Las peticiones de sueltas (`&fuera=`, C11b), aparte: sin respuesta escrita, una colección vacía. */
let sueltas: string[];
let enVuelo: number;
let maxEnVuelo: number;
let qc: QueryClient;

beforeEach(() => {
  pedidas = [];
  sueltas = [];
  enVuelo = 0;
  maxEnVuelo = 0;
  servidor = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = new URL(url, "http://x");
    const fuera = u.searchParams.get("fuera");
    const clave = `${u.pathname} ${u.searchParams.get("ambito")} ${u.searchParams.get("nivel") ?? ""}${fuera === null ? "" : ` fuera=${fuera}`}`.trim();
    if (fuera !== null) {
      sueltas.push(clave);
      const r = servidor[clave] ?? { cuerpo: coleccion() };
      return new Response(JSON.stringify(r.cuerpo), { status: r.estado ?? 200 });
    }
    pedidas.push(clave);
    enVuelo++;
    maxEnVuelo = Math.max(maxEnVuelo, enVuelo);
    await new Promise((r) => setTimeout(r, 1));
    enVuelo--;
    const r = servidor[clave];
    return r ? new Response(JSON.stringify(r.cuerpo), { status: r.estado ?? 200 }) : new Response("{}", { status: 404 });
  }));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});

const pedir = (nivel = "5", ref = FRANCIA) => qc.fetchQuery(consultaGeomNivel(nivel, ref, C));
const claves = (fc: GeoFeatureCollection) => fc.features.map((f) => f.properties.clave);

describe("un nivel por encima del tope se pide por padres", () => {
  it("por las unidades del primer nivel bajo el ámbito; la rama que aún no cabe, un nivel más abajo", async () => {
    servidor = {
      "/api/geom pais:FRA 5": demasiadas(35_010),
      "/api/ubicaciones pais:FRA": { cuerpo: hijas([1, 1], [2, 1]) },
      "/api/geom id:1 5": { cuerpo: coleccion(unidad(11, 5, "id:101"), unidad(12, 5, "id:101")) },
      "/api/geom id:2 5": demasiadas(25_000),
      "/api/ubicaciones id:2": { cuerpo: hijas([21, 2], [22, 2]) },
      "/api/geom id:21 5": { cuerpo: coleccion(unidad(211, 5, "id:201")) },
      "/api/geom id:22 5": { cuerpo: coleccion(unidad(221, 5, "id:202"), unidad(222, 5, "id:202")) },
    };
    const fc = await pedir();
    expect(claves(fc)).toEqual(["id:11", "id:12", "id:211", "id:221", "id:222"]);
    // Las features son las de cada padre, con su padre de siempre (no el país).
    expect(fc.features.map((f) => f.properties.padre)).toEqual(["id:101", "id:101", "id:201", "id:202", "id:202"]);
    expect(pedidas).toEqual([
      "/api/geom pais:FRA 5",
      "/api/ubicaciones pais:FRA",
      "/api/geom id:1 5",
      "/api/geom id:2 5",
      "/api/ubicaciones id:2",
      "/api/geom id:21 5",
      "/api/geom id:22 5",
    ]);
    // Cada tanda en la caché de entrar en su padre: entrar luego en él no vuelve a pedir nada.
    expect(claves(qc.getQueryData<GeoFeatureCollection>(claveGeom(["geom", "5", "id:1"], null, null))!)).toEqual(["id:11", "id:12"]);
    expect(claves(qc.getQueryData<GeoFeatureCollection>(claveGeom(["geom", "5", "id:2"], null, null))!)).toEqual(["id:211", "id:221", "id:222"]);
    await qc.fetchQuery(consultaGeomNivel("5", { nivel: "1", codigo: "id:1" }, C));
    expect(pedidas).toHaveLength(7);
  });

  it("las que no cuelgan de ningún padre del reparto, aparte (`&fuera=`, C11b): las 177 comunas de Francia sin región", async () => {
    servidor = {
      // Con el tope de verdad no cabe en el test: el reparto lo dispara el 400, y faltan 2 de 4.
      "/api/geom pais:FRA 5": demasiadas(4),
      "/api/ubicaciones pais:FRA": { cuerpo: hijas([1, 1], [2, 1]) },
      "/api/geom id:1 5": { cuerpo: coleccion(unidad(11, 5, "id:101")) },
      "/api/geom id:2 5": { cuerpo: coleccion(unidad(21, 5, "id:201")) },
      // Cuelgan del país (o de un cantón sin región): las del nivel 5 fuera de las del nivel 1.
      "/api/geom pais:FRA 5 fuera=1": { cuerpo: coleccion(unidad(91, 5, "pais:FRA"), unidad(92, 5, "id:900")) },
    };
    const fc = await pedir();
    expect(claves(fc)).toEqual(["id:11", "id:21", "id:91", "id:92"]);
    expect(sueltas).toEqual(["/api/geom pais:FRA 5 fuera=1"]);
    // Si ni las sueltas caben (400 de la ruta), lo de los padres, sin ellas.
    qc.clear();
    sueltas = [];
    servidor["/api/geom pais:FRA 5 fuera=1"] = demasiadas(25_000);
    expect(claves(await pedir())).toEqual(["id:11", "id:21"]);
    expect(sueltas).toEqual(["/api/geom pais:FRA 5 fuera=1"]);
    // Si los padres las traen todas, no se pide nada más.
    qc.clear();
    sueltas = [];
    servidor["/api/geom pais:FRA 5"] = demasiadas(2);
    expect(claves(await pedir())).toEqual(["id:11", "id:21"]);
    expect(sueltas).toEqual([]);
  });

  it("las tandas van como mucho de cuatro en cuatro, y en el orden de los padres", async () => {
    const ids = Array.from({ length: 9 }, (_, i) => i + 1);
    servidor = { "/api/geom pais:FRA 5": demasiadas(30_000), "/api/ubicaciones pais:FRA": { cuerpo: hijas(...ids.map((id): [number, number] => [id, 1])) } };
    for (const id of ids) servidor[`/api/geom id:${id} 5`] = { cuerpo: coleccion(unidad(100 + id, 5, `id:${id}`)) };
    const fc = await pedir();
    expect(claves(fc)).toEqual(ids.map((id) => `id:${100 + id}`));
    expect(maxEnVuelo).toBe(4);
  });

  it("lo que cabe de una vez no pregunta por padres", async () => {
    servidor = { "/api/geom pais:FRA 5": { cuerpo: coleccion(unidad(11, 5, "id:1")) } };
    expect(claves(await pedir())).toEqual(["id:11"]);
    expect(pedidas).toEqual(["/api/geom pais:FRA 5"]);
  });

  it("la colección conserva la tolerancia con que la sirvió el servidor (la del contorno efectivo, C11b)", async () => {
    servidor = { "/api/geom pais:FRA 5": { cuerpo: { ...coleccion(unidad(11, 5, "id:1")), tolerancia: 0.0006 } } };
    expect((await pedir()).tolerancia).toBe(0.0006);
  });
});

describe("si ya se sabe que no cabe, ni se pide entero (C8, ronda 1)", () => {
  /** Las `/api/ubicaciones` del ámbito con el recuento del nivel 5, como las deja la jerarquía en la caché. */
  const conRecuento = (n: number) => ({
    ...hijas([1, 1], [2, 1]),
    niveles: [{ clave: "5", etiqueta: null, etiquetaPlural: null, nUnidades: n, conFrontera: true, areaKm2: null, zoomMin: null, nivelDato: null }],
  });
  const enCache = (n: number) => qc.setQueryData(consultaUbicaciones("pais:FRA", null, "es").queryKey, conRecuento(n));

  it("las ubicaciones del ámbito, ya en la caché, dicen más que el tope: por padres sin el 400 de ida y vuelta", async () => {
    enCache(35_010);
    servidor = {
      "/api/geom id:1 5": { cuerpo: coleccion(unidad(11, 5, "id:1")) },
      "/api/geom id:2 5": { cuerpo: coleccion(unidad(21, 5, "id:2")) },
    };
    expect(claves(await pedir())).toEqual(["id:11", "id:21"]);
    expect(pedidas).toEqual(["/api/geom id:1 5", "/api/geom id:2 5"]);
  });

  it("si dicen que cabe, o aún no están, se pide entero y decide el servidor", async () => {
    enCache(TOPE);
    servidor = { "/api/geom pais:FRA 5": { cuerpo: coleccion(unidad(11, 5, "id:1")) } };
    await pedir();
    expect(pedidas).toEqual(["/api/geom pais:FRA 5"]);
  });

  it(`más de ${VECES_TOPE_POR_PADRES} veces el tope, el aviso sin pedir nada`, async () => {
    enCache(TOPE * VECES_TOPE_POR_PADRES + 1);
    await expect(pedir()).rejects.toBeInstanceOf(NivelDemasiadoGrandeError);
    expect(pedidas).toEqual([]);
  });
});

describe("la cartografía viaja en cada petición por padres (pendiente N5 de C2b, cerrado en C7)", () => {
  it("las ubicaciones del ámbito y cada tanda se piden en la cartografía del mapa, y se guardan con ella", async () => {
    const OTRA: Cartografia = { fuente: "geoboundaries_cgaz", asOf: null };
    const conCartografia: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const u = new URL(url, "http://x");
      const fuera = u.searchParams.get("fuera");
      const clave = `${u.pathname} ${u.searchParams.get("ambito")} ${u.searchParams.get("nivel") ?? ""}${fuera === null ? "" : ` fuera=${fuera}`}`.trim();
      pedidas.push(clave);
      conCartografia.push(u.searchParams.get("cartografia") ?? "(de defecto)");
      const r = servidor[clave];
      return r ? new Response(JSON.stringify(r.cuerpo), { status: r.estado ?? 200 }) : new Response("{}", { status: 404 });
    }));
    servidor = {
      "/api/geom pais:FRA 5": demasiadas(35_010),
      "/api/ubicaciones pais:FRA": { cuerpo: hijas([1, 1], [2, 1]) },
      "/api/geom id:1 5": { cuerpo: coleccion(unidad(11, 5, "id:1")) },
      "/api/geom id:2 5": { cuerpo: coleccion(unidad(21, 5, "id:2")) },
      "/api/geom pais:FRA 5 fuera=1": { cuerpo: coleccion() },
    };
    const fc = await qc.fetchQuery(consultaGeomNivel("5", FRANCIA, OTRA));
    expect(claves(fc)).toEqual(["id:11", "id:21"]);
    expect(pedidas).toEqual([
      "/api/geom pais:FRA 5", "/api/ubicaciones pais:FRA", "/api/geom id:1 5", "/api/geom id:2 5", "/api/geom pais:FRA 5 fuera=1",
    ]);
    // Todas en la del mapa: ni las ubicaciones del ámbito ni una tanda (ni las sueltas) caen en la de defecto.
    expect(conCartografia).toEqual(Array(5).fill("geoboundaries_cgaz"));
    // Cada tanda, en la caché de entrar en su padre EN ESA cartografía (no en la de defecto).
    expect(claves(qc.getQueryData<GeoFeatureCollection>(claveGeom(["geom", "5", "id:1"], OTRA.fuente, null))!)).toEqual(["id:11"]);
    expect(qc.getQueryData(claveGeom(["geom", "5", "id:1"], null, null))).toBeUndefined();
  });
});

describe("lo que no cabe ni por padres es un aviso, no un error crudo", () => {
  it(`más de ${VECES_TOPE_POR_PADRES} veces el tope del servidor (la India, nivel 5): aviso sin pedir nada más`, async () => {
    servidor = { "/api/geom pais:IND 5": demasiadas(649_707) };
    const e = await pedir("5", { nivel: "pais", codigo: "IND" }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(NivelDemasiadoGrandeError);
    expect(e).toMatchObject({ n: 649_707, tope: TOPE });
    expect((e as Error).message).toBe("Este nivel tiene 649.707 unidades: demasiadas para dibujarlas a la vez.");
    expect(pedidas).toEqual(["/api/geom pais:IND 5"]);
  });

  it("justo en el presupuesto se pide por padres; uno más, aviso", async () => {
    servidor = {
      "/api/geom pais:FRA 5": demasiadas(TOPE * VECES_TOPE_POR_PADRES),
      "/api/ubicaciones pais:FRA": { cuerpo: hijas([1, 1]) },
      "/api/geom id:1 5": { cuerpo: coleccion(unidad(11, 5, "id:1")) },
    };
    expect(claves(await pedir())).toEqual(["id:11"]);
    qc.clear();
    servidor["/api/geom pais:FRA 5"] = demasiadas(TOPE * VECES_TOPE_POR_PADRES + 1);
    await expect(pedir()).rejects.toBeInstanceOf(NivelDemasiadoGrandeError);
  });

  it("un nivel que ya es el primero bajo el ámbito no tiene padres por los que partirse", async () => {
    servidor = { "/api/geom pais:FRA 1": demasiadas(25_000), "/api/ubicaciones pais:FRA": { cuerpo: hijas([1, 1], [2, 1]) } };
    await expect(pedir("1")).rejects.toBeInstanceOf(NivelDemasiadoGrandeError);
    expect(pedidas).toEqual(["/api/geom pais:FRA 1", "/api/ubicaciones pais:FRA"]);
  });

  it("otro 400 (o uno sin la cuenta) sigue siendo el error de siempre", async () => {
    servidor = { "/api/geom pais:FRA 5": { estado: 400, cuerpo: { error: "demasiada_geometria", puntos: 1, tope: 2 } } };
    const e = await pedir().catch((x: unknown) => x);
    expect(e).not.toBeInstanceOf(NivelDemasiadoGrandeError);
    expect((e as Error).message).toMatch(/^HTTP 400 en \/api\/geom\?ambito=pais%3AFRA&nivel=5/);
    servidor = { "/api/geom pais:FRA 5": { estado: 400, cuerpo: { error: "demasiadas_unidades", tope: TOPE } } };
    qc.clear();
    expect(await pedir().catch((x: unknown) => x)).not.toBeInstanceOf(NivelDemasiadoGrandeError);
    expect(pedidas.filter((p) => p.startsWith("/api/ubicaciones"))).toEqual([]);
  });
});

describe("lo que no cabe ni por padres, por el bbox del encuadre (C11b)", () => {
  // La India, nivel 5: 649.707 aldeas en 3,28 M km² (lado ~0,02°: rejilla de 0,05° y bbox de ~2°).
  const INDIA_5 = { areaKm2: 3_287_000, nUnidades: 649_707 };

  it("el encuadre recortado a lo que se sirve de una vez y redondeado a la rejilla del nivel", () => {
    const b = bboxDelNivelEnEncuadre([70, 15, 80, 25], INDIA_5.areaKm2, INDIA_5.nUnidades)!;
    expect(b[2] - b[0]).toBeLessThanOrEqual(2.2);
    expect(b[3] - b[1]).toBeLessThanOrEqual(2.2);
    for (const x of b) expect(Math.abs(x / 0.05 - Math.round(x / 0.05))).toBeLessThan(1e-9);
    // Alrededor del centro del encuadre.
    expect((b[0] + b[2]) / 2).toBeCloseTo(75, 0);
    expect((b[1] + b[3]) / 2).toBeCloseTo(20, 0);
    expect(bboxDelNivelEnEncuadre([70, 15, 80, 25], null, 10)).toBeNull();
  });

  it("la consulta es la del bbox (su caché y su URL); sin encuadre o sin nivel, ninguna", () => {
    const q = consultaGeomNivelEnEncuadre(5, { nivel: "pais", codigo: "id:281559" }, C, [77, 28, 78, 29], INDIA_5)!;
    expect(q.queryKey).toContain("bbox");
    expect(consultaGeomNivelEnEncuadre(5, { nivel: "pais", codigo: "id:281559" }, C, null, INDIA_5)).toBeNull();
    expect(consultaGeomNivelEnEncuadre(5, { nivel: "pais", codigo: "id:281559" }, C, [77, 28, 78, 29], null)).toBeNull();
  });
});
