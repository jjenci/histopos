// @vitest-environment node
//
// La cartografía que aporta el módulo electoral (fase 3, C13): las circunscripciones de la elección
// activa en su tier, como un nivel bajo su país pedido por el camino general. Aquí, sin BD: el id de
// la cartografía y de qué países cuelga (`cartografia.ts`), el lector del servidor con `sql` doblado
// (`servidor/cartografia.ts`: qué nivel pide, la forma de lo que sirve, el ámbito y los fallos), el
// registro de lectores (`lib/dominios/servidor.ts`) y la delegación de `/api/geom`.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Eleccion } from "@/lib/types";
import type { EstadoCartografia } from "@/lib/dominios/tipos";

interface Consulta {
  texto: string;
  valores: unknown[];
}

const bd = vi.hoisted(() => ({
  consultas: [] as Consulta[],
  filas: [] as Record<string, unknown>[],
  eleccion: null as unknown,
}));

function aplanar(strings: readonly string[], valores: unknown[]): Consulta {
  let texto = strings[0];
  const out: unknown[] = [];
  valores.forEach((v, i) => {
    if (v && typeof v === "object" && "__fragmento" in v) {
      const sub = (v as { __fragmento: Consulta }).__fragmento;
      texto += sub.texto;
      out.push(...sub.valores);
    } else {
      texto += "?";
      out.push(v);
    }
    texto += strings[i + 1];
  });
  return { texto: texto.replace(/--.*$/gm, ""), valores: out };
}

vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray, ...valores: unknown[]) => {
    const c = aplanar(strings, valores);
    // Un fragmento (`sql` dentro de otra consulta) se reconoce por no ser una consulta completa.
    if (!/\bSELECT\b[\s\S]*\bFROM\b[\s\S]*geo\.entidad en\b/.test(c.texto)) {
      return { __fragmento: c, then: undefined };
    }
    bd.consultas.push(c);
    return Promise.resolve(bd.filas);
  };
  return { sql };
});

vi.mock("@/lib/queries", () => ({
  getEleccion: vi.fn(async () => bd.eleccion),
}));

const BT: Eleccion = {
  id: "de-bundestag-2025-02-23", tipo: "generales", fecha: "2025-02-23", denominacion: "Bundestag 2025",
  jurisdiccion_id: "DE-BT", pais: "DE", pais_iso3: "DEU", pais_clave: "id:281570", vueltas: 1, tiers: [1, 2],
};

beforeEach(() => {
  bd.consultas = [];
  bd.filas = [];
  bd.eleccion = BT;
});

const estado = (s: Partial<EstadoCartografia>): EstadoCartografia => s as EstadoCartografia;

describe("cartografia.ts: el id y los países de la cartografía electoral", () => {
  it("el id dice la elección y el tier, y se lee de vuelta; el de otro dominio no", async () => {
    const { idCartografiaElectoral, leerCartografiaElectoral } = await import("../cartografia");
    const id = idCartografiaElectoral(BT.id, 2);
    expect(id).toBe("electoral:de-bundestag-2025-02-23:2");
    expect(leerCartografiaElectoral(id)).toEqual({ eleccionId: BT.id, tier: 2 });
    expect(leerCartografiaElectoral("historico:x:1")).toBeNull();
    expect(leerCartografiaElectoral("geoboundaries_cgaz")).toBeNull();
    expect(leerCartografiaElectoral("electoral:x:3")).toBeNull();
    expect(leerCartografiaElectoral(null)).toBeNull();
  });

  it("cuelga del país de la elección de fuera; sin ella, del del drill solo en la vista por circunscripciones", async () => {
    const { ambitosCircunscripciones } = await import("../cartografia");
    expect(ambitosCircunscripciones(estado({ paisEleccion: ["DEU", "DE", "id:281570"], nivel: "provincia" }))).toEqual([
      "DEU", "DE", "id:281570",
    ]);
    // Un enlace en frío: la lista de elecciones aún no ha llegado.
    const drill = [{ nivel: "pais", codigo: "id:281570" }];
    expect(ambitosCircunscripciones(estado({ paisEleccion: null, nivel: "circunscripcion", drillPath: drill }))).toEqual([
      "id:281570",
    ]);
    // Una elección española (sin país de fuera) en cualquier otra vista: de ninguno.
    expect(ambitosCircunscripciones(estado({ paisEleccion: null, nivel: "provincia", drillPath: drill }))).toEqual([]);
    expect(ambitosCircunscripciones(estado({ paisEleccion: [], nivel: "circunscripcion", drillPath: [] }))).toEqual([]);
  });

  it("la cartografía de la coordenada: su elección y su tier; sin elección, ninguna", async () => {
    const { idCircunscripciones } = await import("../cartografia");
    expect(idCircunscripciones(estado({ eleccionId: BT.id, tier: 2 }))).toBe("electoral:de-bundestag-2025-02-23:2");
    expect(idCircunscripciones(estado({ eleccionId: BT.id }))).toBe("electoral:de-bundestag-2025-02-23:1");
    // La caché sin resolver es la elección por defecto (fase 5, P8a1): la de la por defecto en cuanto se
    // sabe (con el catálogo; desde P11 no hay otra lista); sin saberse, ninguna.
    expect(idCircunscripciones(estado({ eleccionId: "" }))).toBeNull();
    const { registrarCatalogoElectoral, vaciarCatalogoElectoral } = await import("../catalogo");
    const { catalogoDeElecciones } = await import("./_catalogoDeElecciones");
    const { default: entorno } = await import("@/lib/__tests__/fixtures/tiempoHoy/entorno.json");
    registrarCatalogoElectoral(catalogoDeElecciones(entorno.elecciones as unknown as Eleccion[]));
    try {
      expect(idCircunscripciones(estado({ eleccionId: "" }))).toBe("electoral:generales-2023-07-23:1");
    } finally {
      vaciarCatalogoElectoral();
    }
  });

  it("el módulo la registra con el nivel de siempre y sus dos niveles en la cartografía", async () => {
    const { dominioElectoral } = await import("..");
    expect(dominioElectoral.cartografia).toMatchObject({
      nivel: "circunscripcion",
      nivelUnidades: "2",
      nivelContenedoras: "1",
    });
  });
});

describe("servidor/cartografia.ts: el lector", () => {
  const pedir = async (over: Record<string, unknown> = {}) => {
    const { leerCartografiaCircunscripciones } = await import("../servidor/cartografia");
    return leerCartografiaCircunscripciones({
      cartografia: `electoral:${BT.id}:1`, ambito: "id:281570", padre: null, fecha: null, nivel: 2, bbox: null, locale: "es",
      ...over,
    });
  };

  it("el ámbito tiene que ser el país de la elección: por su clave o por su ISO-3/ISO-2", async () => {
    const { ambitoEsElPaisDe } = await import("../servidor/cartografia");
    expect(ambitoEsElPaisDe(null, BT)).toBe(true);
    expect(ambitoEsElPaisDe("id:281570", BT)).toBe(true);
    expect(ambitoEsElPaisDe("pais:DEU", BT)).toBe(true);
    expect(ambitoEsElPaisDe("iso_3166_1_alpha3:deu", BT)).toBe(true);
    expect(ambitoEsElPaisDe("iso_3166_1_alpha2:DE", BT)).toBe(true);
    expect(ambitoEsElPaisDe("id:281571", BT)).toBe(false);
    expect(ambitoEsElPaisDe("pais:FRA", BT)).toBe(false);
    expect(ambitoEsElPaisDe("no es un token", BT)).toBe(false);
  });

  it("las unidades de la vista: las del tier que no contienen a otra del mismo, con la que las contiene de padre", async () => {
    bd.filas = [
      { entidad_id: 10, clave: "001", nombre: "Flensburg", padre: "01", n_hijos: 0, geojson: '{"type":"Point","coordinates":[0,0]}' },
      { entidad_id: 11, clave: "002", nombre: "Nordfriesland", padre: null, n_hijos: 0, geojson: '{"type":"Point","coordinates":[1,0]}' },
    ];
    const r = await pedir();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const fc = JSON.parse(r.fc);
    expect(fc).toMatchObject({ cartografia: { id: `electoral:${BT.id}:1`, conFecha: false }, nivel: "2", tolerancia: 0.002 });
    expect(fc.features[0]).toEqual({
      type: "Feature",
      id: 10,
      properties: { clave: "001", nombre: "Flensburg", codigo: null, esquema: null, padre: "01", nHijos: 0, profundidad: null },
      geometry: { type: "Point", coordinates: [0, 0] },
    });
    expect(fc.features[1].properties.padre).toBeNull();
    const [c] = bd.consultas;
    // El tier, la elección y la tolerancia van como parámetros; las que agrupan, fuera.
    expect(c.valores).toContain(1);
    expect(c.valores).toContain(BT.id);
    expect(c.valores).toContain(0.002);
    expect(c.texto).toMatch(/NOT EXISTS/);
    expect(c.texto).toMatch(/ORDER BY c\.tier DESC/);
    expect(c.texto).not.toMatch(/GROUP BY padre_id/);
  });

  it("el nivel de las contenedoras: las que contienen a alguna, con cuántas", async () => {
    await pedir({ nivel: 1 });
    expect(bd.consultas[0]!.texto).toMatch(/GROUP BY padre_id, padre_esquema/);
  });

  it("sin nivel, el de las unidades", async () => {
    const r = await pedir({ nivel: null });
    expect(r.ok && JSON.parse(r.fc).nivel).toBe("2");
  });

  it("unas municipales, a la tolerancia de los municipios de toda España", async () => {
    bd.eleccion = { ...BT, jurisdiccion_id: "ES-MU", pais_clave: "id:281531", pais_iso3: "ESP", pais: "ES" };
    await pedir({ ambito: "id:281531" });
    expect(bd.consultas[0]!.valores).toContain(0.01);
  });

  it("fallos: elección que no existe (404), otro país, otro nivel, padre, bbox o fecha (400)", async () => {
    bd.eleccion = null;
    expect(await pedir()).toMatchObject({ ok: false, estado: 404 });
    bd.eleccion = BT;
    expect(await pedir({ ambito: "id:281571" })).toMatchObject({ ok: false, estado: 400 });
    expect(await pedir({ nivel: 3 })).toMatchObject({ ok: false, estado: 400 });
    expect(await pedir({ padre: "id:1" })).toMatchObject({ ok: false, estado: 400 });
    expect(await pedir({ bbox: [0, 0, 1, 1] })).toMatchObject({ ok: false, estado: 400 });
    expect(await pedir({ fecha: "2025-01-01" })).toMatchObject({ ok: false, estado: 400 });
    expect(await pedir({ cartografia: "electoral:x" })).toMatchObject({ ok: false, estado: 400 });
    expect(bd.consultas).toEqual([]);
  });
});

describe("lib/dominios/servidor.ts y /api/geom", () => {
  it("el lector de una cartografía de dominio; null las del catálogo; undefined la de uno apagado o sin lector", async () => {
    const { lectorDeCartografia } = await import("@/lib/dominios/servidor");
    const { leerCartografiaCircunscripciones } = await import("../servidor/cartografia");
    expect(lectorDeCartografia(`electoral:${BT.id}:1`, new Set())).toBe(leerCartografiaCircunscripciones);
    expect(lectorDeCartografia("geoboundaries_cgaz", new Set())).toBeNull();
    expect(lectorDeCartografia(null, new Set())).toBeNull();
    expect(lectorDeCartografia(`electoral:${BT.id}:1`, new Set(["electoral"]))).toBeUndefined();
    expect(lectorDeCartografia("historico:algo", new Set())).toBeUndefined();
  });

  it("/api/geom por el camino general delega la cartografía electoral en su lector, con la misma forma", async () => {
    bd.filas = [{ entidad_id: 10, clave: "001", nombre: "Flensburg", padre: null, n_hijos: 0, geojson: '{"type":"Point","coordinates":[0,0]}' }];
    const { GET } = await import("@/app/api/geom/route");
    const url = `http://x/api/geom?ambito=id%3A281570&nivel=2&cartografia=${encodeURIComponent(`electoral:${BT.id}:1`)}`;
    const r = await GET(new NextRequest(url));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("public, max-age=3600, s-maxage=86400");
    const fc = await r.json();
    expect(fc.features.map((f: { properties: { clave: string } }) => f.properties.clave)).toEqual(["001"]);
    // Una colección vacía (una elección sin circunscripciones) no se guarda en caché.
    bd.filas = [];
    const vacia = await GET(new NextRequest(url));
    expect(vacia.status).toBe(200);
    expect(vacia.headers.get("cache-control")).toBe("no-store");
  });

  it("/api/geom: una cartografía de un dominio sin lector es un 400; una mal escrita, también", async () => {
    const { GET } = await import("@/app/api/geom/route");
    const r = await GET(new NextRequest("http://x/api/geom?ambito=id%3A281570&nivel=2&cartografia=historico%3Aalgo"));
    expect(r.status).toBe(400);
    const mal = await GET(new NextRequest("http://x/api/geom?ambito=id%3A281570&nivel=2&cartografia=Electoral%3A%2F%2Fx"));
    expect(mal.status).toBe(400);
  });
});
