// @vitest-environment node
// Fase 3, C14b: las features del camino general y las de una cartografía con fecha (OpenHistoricalMap,
// una interpretación) nombran las dos su clave `clave`. `consultaGeomMundo` adapta solo la forma general
// (la que trae `nHijos`) a la del cliente y deja las con fecha como llegan; antes las distinguía el
// nombre de la clave (el de antes = con fecha), y con un solo nombre las con fecha se adaptarían (y
// perderían sus propiedades) o la general se quedaría sin adaptar.
import { afterEach, describe, expect, it, vi } from "vitest";
import { consultaGeomMundo } from "@/lib/query/territorio/nivelServido";

const GENERAL = {
  type: "Feature",
  id: 281571,
  geometry: null,
  properties: { clave: "id:281571", nombre: "Francia", codigo: "FRA", esquema: "iso_3166_1_alpha3", padre: "id:281387", nHijos: 13, profundidad: 0 },
};
const CON_FECHA = {
  type: "Feature",
  id: 282508,
  geometry: null,
  properties: { clave: "id:282508", codigo: "FRA", esquema: "iso_3166_1_alpha3", codigo_iso: "FRA", iso_a3: "FRA", entidad_id: 282508, nombre: "Francia", tipo: "state" },
};
const INTERPRETACION = {
  type: "Feature",
  id: "cliopatria:Kingdom of France",
  geometry: null,
  properties: { clave: "cliopatria:Kingdom of France", nombre: "Kingdom of France", entidad_id: 282508, fuente: "cliopatria" },
};

afterEach(() => vi.unstubAllGlobals());

describe("consultaGeomMundo: la forma general se adapta; la de una cartografía con fecha, no (C14b)", () => {
  it("cada feature por su forma, no por el nombre de su clave", async () => {
    const pedidas: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        pedidas.push(url);
        return new Response(JSON.stringify({ type: "FeatureCollection", features: [GENERAL, CON_FECHA, INTERPRETACION] }), { status: 200 });
      }),
    );
    const fc = await consultaGeomMundo(0, { fuente: null, asOf: null }).queryFn();
    expect(pedidas).toHaveLength(1);
    // La general, como la lee el cliente (`adaptarFeature`): su clave de id, sus hijas y su entidad.
    expect(fc.features[0]).toEqual({
      type: "Feature",
      id: "id:281571",
      geometry: null,
      properties: {
        clave: "id:281571",
        nombre: "Francia",
        padre: "id:281387",
        profundidad: 0,
        n_hijos: 13,
        entidad_id: 281571,
        codigo: "FRA",
        esquema: "iso_3166_1_alpha3",
      },
    });
    // Las con fecha, tal cual: con todas sus propiedades y la clave del mapa que traen.
    expect(fc.features[1]).toEqual(CON_FECHA);
    expect(fc.features[2]).toEqual(INTERPRETACION);
  });
});
