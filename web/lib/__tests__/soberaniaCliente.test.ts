// La soberanía de hoy llega al mapa político por el camino del cliente (fase 6, H11, devolución).
//
// El servidor pone `soberano` y `relacion` en los territorios dependientes (`lib/territorios/soberania.ts`)
// y el cliente adapta la respuesta del camino general antes de dársela al mapa (`adaptarFeature` de
// `lib/query/territorio/nivelServido.ts`). Si la adaptación los pierde, Groenlandia sale por grafo y la
// leyenda del aterrizaje deja de decir «dependencia» (pasó en la tanda 3: la tabla de antes lo tapaba).
// Aquí, de la respuesta del servidor al `geom` del nivel de los países y de ahí a `coloreadoPolitico`.

import { afterEach, describe, expect, it, vi } from "vitest";
import { coloreadoPolitico } from "@/lib/core/coloreadoPolitico";
import { colorDependencia } from "@/lib/core/paletaPolitica";
import { COLORES_PAIS } from "@/lib/core/coloresPais";
import { consultaGeomMundo, consultaGeomPaises } from "@/lib/query/territorio/nivelServido";
import type { TemaMapa } from "@/lib/map/tokensMapa";

const cuadrado = (x: number, y: number, l: number) => ({
  type: "Polygon",
  coordinates: [
    [
      [x, y],
      [x + l, y],
      [x + l, y + l],
      [x, y + l],
      [x, y],
    ],
  ],
});

/** Una feature del camino general como la sirve `/api/geom` (`lib/territorios/geometria.ts`). */
const general = (id: number, codigo: string, x: number, l: number, extra: Record<string, unknown> = {}) => ({
  type: "Feature",
  id,
  properties: { clave: `id:${id}`, nombre: codigo, codigo, esquema: "iso_3166_1_alpha3", padre: "id:281380", nHijos: 0, profundidad: 0, ...extra },
  geometry: cuadrado(x, 0, l),
});

/** El aterrizaje: Dinamarca y Groenlandia (con su soberanía de hoy, de la 189). */
const RESPUESTA = {
  type: "FeatureCollection",
  cartografia: { id: "geoboundaries_cgaz", conFecha: false },
  nivel: "0",
  tolerancia: 0.05,
  features: [general(281554, "DNK", 0, 2), general(281471, "GRL", 10, 8, { soberano: "DNK", relacion: "dependencia" })],
};

afterEach(() => vi.unstubAllGlobals());

async function geomDelCliente(consulta: { queryFn: () => Promise<unknown> }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, status: 200, json: async () => RESPUESTA }) as Response),
  );
  return (await consulta.queryFn()) as Parameters<typeof coloreadoPolitico>[0];
}

describe("la soberanía de hoy por el camino del cliente (fase 6, H11)", () => {
  it("el `geom` de los países conserva `soberano` y `relacion` del territorio dependiente, y solo en él", async () => {
    const geom = await geomDelCliente(consultaGeomPaises({ fuente: null, asOf: null }));
    const [dnk, grl] = geom.features;
    expect(grl.properties).toMatchObject({ clave: "id:281471", codigo: "GRL", soberano: "DNK", relacion: "dependencia" });
    expect("soberano" in dnk.properties).toBe(false);
    expect("relacion" in dnk.properties).toBe(false);
  });

  it("y el mapa político pinta Groenlandia como dependencia de Dinamarca, en los dos temas", async () => {
    for (const tema of ["claro", "oscuro"] as TemaMapa[]) {
      const geom = await geomDelCliente(consultaGeomPaises({ fuente: null, asOf: null }));
      const r = coloreadoPolitico(geom, { tema });
      expect(r.dependencias).toEqual(["id:281471"]);
      const c = new Map(r.colores.map((x) => [x.clave, x.color]));
      expect(c.get("id:281471")).toBe(colorDependencia(c.get("id:281554") as string, [], tema));
      expect(r.conAtlas).toBe(2);
    }
    expect(COLORES_PAIS.GRL).toBeUndefined();
  });

  it("también en otra cartografía del mundo (Natural Earth)", async () => {
    const geom = await geomDelCliente(consultaGeomMundo(0, { fuente: "natural_earth", asOf: null }));
    expect(coloreadoPolitico(geom).dependencias).toEqual(["id:281471"]);
  });
});
