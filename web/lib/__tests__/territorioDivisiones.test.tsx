// La vista por divisiones del mundo a través del punto único (`useTerritoryDataDe`), que desde la
// fase 3 (C1) se pinta con el cargador genérico (`territorio/useCargadorNivel.ts`) y desde C2b son
// niveles SERVIDOS (claves «1», «2»… y unidades por su entidad, `id:N`): lo que llega al contrato
// `Vista` (geometría, filas, estado, capa de padres y la unidad del ámbito nombrada) con la
// jerarquía grabada de `/api/hierarchy`, los niveles del mundo y los ámbitos de `/api/ubicaciones`
// y la geometría sembrada en la caché con las claves del drill (ya como la escribe el cargador).
// Si el punto único pidiera otra cosa, la red (que falla) lo diría.

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { claveGeom } from "@/lib/core/asOf";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { consultaGeomPaises } from "@/lib/query/territorio/nivelServido";
import { useTerritoryDataDe, type CoordenadaVista } from "@/lib/query/useTerritoryData";
import { cambiosDeIdentidad } from "./_identidad";
import type { GeoFeatureCollection } from "@/lib/types";
import { RESPUESTA_JERARQUIA } from "./_nivelesCargados";
import { jerarquiaConDivisiones, sembrarUbicaciones } from "./_nivelesServidos";
import { leerAncestros } from "@/lib/core/frontera";
import { accionesMenuUbicacion } from "@/lib/core/menuUbicacion";
import { sembrarJerarquia } from "./_jerarquia";
import { usePlanZoom } from "@/lib/query/territorio/usePlanZoom";
import { ladoNivel, zoomDeLado } from "@/lib/core/resolucion";

type GeoFeature = GeoFeatureCollection["features"][number];

let x = 0;
const division = (codigo: string, nivelAdm: number, padre: string | null): GeoFeature =>
  ({
    type: "Feature",
    id: codigo,
    properties: { clave: codigo, nombre: `n-${codigo}`, profundidad: nivelAdm, padre: padre ?? "id:281571", n_hijos: 2 },
    geometry: { type: "Polygon", coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x++, 0]]] },
  }) as GeoFeature;

const PAISES: GeoFeatureCollection = {
  type: "FeatureCollection",
  features: [
    // Los países por su clave (fase 3, C3), con su ISO-3 para mostrarlo.
    { ...division("id:281571", 0, null), properties: { clave: "id:281571", nombre: "Francia", codigo: "FRA", esquema: "iso_3166_1_alpha3" } },
    { ...division("id:281551", 0, null), properties: { clave: "id:281551", nombre: "Portugal", codigo: "PRT", esquema: "iso_3166_1_alpha3" } },
  ],
} as GeoFeatureCollection;
const REGIONES = {
  type: "FeatureCollection",
  features: [division("id:493", 1, null), division("id:500", 1, null)],
} as GeoFeatureCollection;
const DEPARTAMENTOS_BRETANA = {
  type: "FeatureCollection",
  features: [division("id:27694", 2, "id:500"), division("id:27622", 2, "id:500")],
} as GeoFeatureCollection;

let qc: QueryClient;
let pedidas: string[];
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

beforeEach(() => {
  pedidas = [];
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    pedidas.push(url);
    return Promise.reject(new Error("sin red en el test"));
  }));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  sembrarJerarquia(qc);
  qc.setQueryData(consultaGeomPaises({ fuente: null, asOf: null }).queryKey, PAISES);
  qc.setQueryData(claveGeom(["geom", "1", "id:281571"], null, null), REGIONES);
  qc.setQueryData(claveGeom(["geom", "2", "id:500"], null, null), DEPARTAMENTOS_BRETANA);
  // Los niveles servidos del mundo (el contexto de la jerarquía con el store de aterrizaje) y los
  // ámbitos con su nombre (el del cargador).
  sembrarUbicaciones(qc);
  sembrarUbicaciones(qc, "id:281571", { ambito: { clave: "id:281571", nombre: "Francia" }, niveles: [], ubicaciones: [] });
  sembrarUbicaciones(qc, "id:500", { ambito: { clave: "id:500", nombre: "Bretagne" }, niveles: [], ubicaciones: [] });
  useAppStore.setState({ reasignaciones: [], virtuales: [], anioVigente: null, dato: DATO_INICIAL, fronterasSuperiores: true });
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});

const coord = (over: Partial<CoordenadaVista>): CoordenadaVista => ({
  eleccionId: "e-test", nivel: "1", drillPath: [{ nivel: "pais", codigo: "id:281571" }], expandidas: [], colapsadas: [],
  viewportBbox: null, modoLibre: false, fuenteFronteras: null, asOf: null, selectionGroups: [], autocompletar: true,
  fusiones: [], fusionesVisibles: true, vistaUrlPendiente: false, ...over,
});
const codigos = (fc: GeoFeatureCollection | null | undefined) => fc?.features.map((f) => f.properties.clave);

describe("la vista por divisiones, por el cargador genérico", () => {
  it("las regiones de Francia: geometría, filas de identidad, ámbito nombrado y el país como padre", async () => {
    const { result } = renderHook(() => useTerritoryDataDe(coord({})), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(codigos(result.current.geom)).toEqual(["id:493", "id:500"]);
    expect(result.current.items.map((it) => [it.clave, it.nombre])).toEqual([
      ["id:493", "n-id:493"],
      ["id:500", "n-id:500"],
    ]);
    expect(result.current.ambitoDivision).toEqual({ codigo: "id:281571", nombre: "Francia" });
    expect(codigos(result.current.padresGeom)).toEqual(["id:281571"]);
    expect(result.current.error).toBeNull();
    // Nada de lo de las divisiones (ni su geometría ni sus niveles) se pide: estaba en la caché, como
    // la raíz (España), que desde C9b es parte de la jerarquía (sembrada con ella). Ni las filas de sus
    // provincias ni su geometría: desde C6b (NIV-49, NIV-69) las divisiones de otro país no tienen a
    // España por ubicación por defecto en el Inspector, y nada de la vista se compone de ellas (en C6a
    // se pedían para esa España por defecto).
    expect(pedidas.filter((u) => u.includes("ambito=") || u.startsWith("/api/ubicaciones"))).toEqual([]);
  });

  it("con Bretaña desplegada: sus departamentos en su lugar, marcados como hijos", async () => {
    const { result } = renderHook(() => useTerritoryDataDe(coord({ expandidas: ["id:500"] })), { wrapper });
    await waitFor(() => expect(codigos(result.current.geom)).toEqual(["id:493", "id:27694", "id:27622"]));
    expect(result.current.items.map((it) => it.clave)).toEqual(["id:493", "id:27694", "id:27622"]);
    const hija = result.current.geom!.features.find((f) => f.properties.clave === "id:27694")!;
    expect(hija.properties).toMatchObject({ nivel_hijo: "2", desplegado_de: "id:500" });
  });

  it("los departamentos de Bretaña: sin capa de padres (el ámbito no es un país) y la región nombrada", async () => {
    const { result } = renderHook(
      () => useTerritoryDataDe(coord({ nivel: "2", drillPath: [{ nivel: "pais", codigo: "id:281571" }, { nivel: "1", codigo: "id:500" }] })),
      { wrapper },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(codigos(result.current.geom)).toEqual(["id:27694", "id:27622"]);
    expect(result.current.ambitoDivision).toEqual({ codigo: "id:500", nombre: "Bretagne" });
    expect(result.current.padresGeom).toBeNull();
  });

  it("desde el mundo, Francia desplegada en sus regiones (las hijas las sirve el cargador)", async () => {
    const { result } = renderHook(
      () => useTerritoryDataDe(coord({ nivel: "pais", drillPath: [], expandidas: ["id:281571"] })),
      { wrapper },
    );
    await waitFor(() => expect(codigos(result.current.geom)).toEqual(["id:281551", "id:493", "id:500"]));
    expect(result.current.ambitoDivision).toBeNull();
  });

  it("desde el mundo hasta el nivel 2 (Francia → Bretaña): el departamento sabe su cadena y se puede independizar", async () => {
    const { result } = renderHook(
      () => useTerritoryDataDe(coord({ nivel: "pais", drillPath: [], expandidas: ["id:281571", "1:id:500"] })),
      { wrapper },
    );
    await waitFor(() => expect(codigos(result.current.geom)).toEqual(["id:281551", "id:493", "id:27694", "id:27622"]));
    const dpto = result.current.geom!.features.find((f) => f.properties.clave === "id:27694")!;
    expect(dpto.properties).toMatchObject({ nivel_hijo: "2", desplegado_de: "1:id:500" });
    expect(leerAncestros(dpto.properties)).toEqual([
      { nivel: "1", codigo: "id:500" },
      { nivel: "pais", codigo: "id:281571" },
    ]);
    // Lo que ve el menú, con las propiedades como las da MapLibre (la cadena ya es texto): sin
    // camino de drill, «Independizar» sabe de quién cuelga la región (antes, `pais_iso3`).
    const hierarchy = jerarquiaConDivisiones(RESPUESTA_JERARQUIA);
    const independizar = accionesMenuUbicacion({
      codigo: "id:27694", props: { ...dpto.properties }, nivel: "pais", hierarchy, gestoDetallePosible: true,
      expandidas: ["id:281571", "1:id:500"], enGrupoActivo: false, topeGruposAlcanzado: false, drillPath: [],
    }).find((a) => a.id === "independizar")!;
    expect(independizar).toMatchObject({ deshabilitada: false, motivo: undefined });
  });

  it("en un país que pierde una región, sus departamentos pierden los de ella: los cae su padre (k−1)", async () => {
    // Bretaña se va a Portugal. Los departamentos de Francia se piden enteros y de la respuesta se
    // caen los que cuelgan de Bretaña: lo sabe el `padre` de cada uno (la región), no su país.
    useAppStore.setState({
      reasignaciones: [{
        id: "r-bre", hijo: { nivel: "1", codigo: "id:500" }, padre: { nivel: "pais", codigo: "id:281551" },
        origen: { nivel: "pais", codigo: "id:281571" },
      }],
    });
    qc.setQueryData(claveGeom(["geom", "2", "id:281571"], null, null), {
      type: "FeatureCollection",
      features: [division("id:27675", 2, "id:493"), division("id:27694", 2, "id:500")],
    } as GeoFeatureCollection);
    const { result } = renderHook(() => useTerritoryDataDe(coord({ nivel: "2" })), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(codigos(result.current.geom)).toEqual(["id:27675"]);
    expect(result.current.items.map((it) => it.clave)).toEqual(["id:27675"]);
  });

  it("un país se nombra por su clave en el drill y en el mapa: el padre es su contorno, también el de España (C3)", async () => {
    qc.setQueryData(consultaGeomPaises({ fuente: null, asOf: null }).queryKey, {
      ...PAISES,
      features: [
        ...PAISES.features,
        { ...division("id:281531", 0, null), properties: { clave: "id:281531", nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3" } },
      ],
    } as GeoFeatureCollection);
    qc.setQueryData(claveGeom(["geom", "1", "id:281531"], null, null), {
      type: "FeatureCollection",
      features: [division("id:9001", 1, "id:281531")],
    } as GeoFeatureCollection);
    sembrarUbicaciones(qc, "id:281531", { ambito: { clave: "id:281531", nombre: "España" }, niveles: [], ubicaciones: [] });
    const { result } = renderHook(() => useTerritoryDataDe(coord({ drillPath: [{ nivel: "pais", codigo: "id:281531" }] })), { wrapper });
    await waitFor(() => expect(codigos(result.current.geom)).toEqual(["id:9001"]));
    expect(codigos(result.current.padresGeom)).toEqual(["id:281531"]);
  });

  it("un fallo de la geometría de las divisiones es el error de la vista", async () => {
    qc.removeQueries({ queryKey: claveGeom(["geom", "1", "id:281571"], null, null) });
    const { result } = renderHook(() => useTerritoryDataDe(coord({})), { wrapper });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    // Con el error ya no se espera nada: la vista no se queda «cargando» (pendiente de C2b, cerrado en
    // C7; el lienzo enseña el error o el aviso antes que la espera).
    expect(result.current.loading).toBe(false);
    expect(pedidas.map(decodeURIComponent)).toContain("/api/geom?ambito=id:281571&nivel=1");
  });
});

describe("la identidad de lo que se pinta al cambiar de dato (fase 3, C9d, ronda 1)", () => {
  // Otro indicador, el resultado electoral y vuelta, con la vista ya cargada: el mapa vuelve a subir la
  // colección entera cada vez que `geom` o `padresGeom` cambian de identidad, y la geometría no depende del dato.
  it("las divisiones de otro país (con el país encima)", async () => {
    // El camino de drill estable, como el del store (el de `coord` es nuevo en cada render).
    const drillPath = [{ nivel: "pais", codigo: "id:281571" }];
    const r = await cambiosDeIdentidad(() => useTerritoryDataDe(coord({ drillPath })), { wrapper, qc });
    expect(r.vista.geom?.features.length).toBeGreaterThan(0);
    expect(r.vista.padresGeom).not.toBeNull();
    expect({ geom: r.geom, padres: r.padres }).toEqual({ geom: 0, padres: 0 });
  }, 20_000);
});

describe("la navegación por zoom de un nivel que no cabe ni por padres (fase 3, C9g)", () => {
  const conNivel = (nUnidades: number) =>
    sembrarUbicaciones(qc, "id:281571", {
      ambito: { clave: "id:281571", nombre: "Francia" },
      niveles: [
        { clave: "1", etiqueta: null, etiquetaPlural: null, nUnidades, conFrontera: true, areaKm2: 500_000, zoomMin: null, nivelDato: null },
      ],
      ubicaciones: [],
    } as never);
  const plan = () => {
    useAppStore.setState({ nivel: "1", drillPath: [{ nivel: "pais", codigo: "id:281571" }], fuenteFronteras: null });
    return renderHook(() => usePlanZoom(), { wrapper });
  };

  it("más de dos veces el tope bajo su ámbito: el plan es la vista misma por bbox, desde el zoom del nivel", async () => {
    conNivel(50_000);
    const { result } = plan();
    await waitFor(() => expect(result.current?.porBbox).toBe("1"));
    expect(result.current).toMatchObject({ nivel: "1", padre: null, agrupar: null, hijas: null, nietas: null });
    expect(result.current!.desplegar).toBeCloseTo(zoomDeLado(ladoNivel(500_000, 50_000)!), 6);
  });

  it("si cabe por padres (o de una vez), ningún plan: el nivel no tiene padre que agrupar ni hijas", async () => {
    conNivel(30_000);
    const { result } = plan();
    await new Promise((r) => setTimeout(r, 50));
    expect(result.current).toBeNull();
  });
});
