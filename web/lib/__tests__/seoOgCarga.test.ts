// @vitest-environment node
//
// Los datos de la imagen OpenGraph, sin BD: qué contorno se dibuja según la licencia de la
// frontera, quién entra (la política de indexado), y el memo y el semáforo del servicio.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { AgenteNoEncontradoError, TipoDesconocidoError } = vi.hoisted(() => ({
  AgenteNoEncontradoError: class extends Error {},
  TipoDesconocidoError: class extends Error {},
}));

type Fila = Record<string, unknown>;
const consultas: string[] = [];
const respuestas: { fronteras: Fila[]; geometria: Fila[]; base: Fila[]; codigos: Fila[]; niveles: Fila[] } = {
  fronteras: [],
  geometria: [],
  base: [],
  codigos: [],
  niveles: [],
};

function sqlMock(strings: TemplateStringsArray): Promise<Fila[]> {
  const q = strings.join("?");
  consultas.push(q);
  if (q.includes("LEFT JOIN raw.raw_sources")) return Promise.resolve(respuestas.fronteras);
  if (q.includes("ST_AsGeoJSON")) return Promise.resolve(respuestas.geometria);
  if (q.includes("tiene_serie")) return Promise.resolve(respuestas.base);
  if (q.includes("geo.entidad_codigo")) return Promise.resolve(respuestas.codigos);
  if (q.includes("etiqueta_nivel")) return Promise.resolve(respuestas.niveles);
  return Promise.resolve([]);
}

const monetiza = vi.fn(() => false);
type PadreDirecto = { padre_id: number; nombre: string; fuente_id: string };
const resolverUrn = vi.fn<(urn: string) => Promise<{ pk: number }>>(async () => ({ pk: 7 }));
const padreDe = vi.fn<(id: number, fuente: string | null, esquemas: readonly string[]) => Promise<PadreDirecto | null>>(async () => null);

vi.mock("@/lib/db", () => ({ sql: sqlMock }));
vi.mock("@/lib/licencias", () => ({ monetiza: () => monetiza() }));
vi.mock("@/lib/agentes/facetas", () => ({ padreDe: (...a: Parameters<typeof padreDe>) => padreDe(...a) }));
vi.mock("@/lib/agentes/registro", () => ({
  TIPO_ENTIDAD: "entidad",
  AgenteNoEncontradoError,
  TipoDesconocidoError,
  resolverUrn: (...a: Parameters<typeof resolverUrn>) => resolverUrn(...a),
}));

import {
  MAX_RENDERS,
  MemoLru,
  Semaforo,
  cargarDatosOg,
  contornoParaOg,
  contornoServible,
  imagenOg,
  reiniciarEstadoOg,
  servirOg,
} from "@/lib/agentes/seoOg";
import type { FlagsLicencia } from "@/lib/core/licencias";
import { registrarCatalogo, vaciarCatalogos } from "@/lib/i18n/catalogo";
import "@/lib/i18n/en/registro";

const GEO = { type: "MultiPolygon", coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 0]]]] };

function frontera(over: Fila = {}): Fila {
  return {
    id: 1,
    fuente_id: "ign",
    fuente_nombre: "IGN",
    proveedor: "Instituto Geográfico Nacional",
    url_oficial: "https://www.ign.es",
    licencia: "CC BY 4.0",
    atribucion_requerida: true,
    redistribuible: true,
    derivable: true,
    comercial: true,
    copyleft: false,
    licencia_clasificacion: "evidencia",
    ...over,
  };
}

const flags = (over: Partial<FlagsLicencia> = {}): FlagsLicencia => ({
  redistribuible: true,
  derivable: true,
  comercial: true,
  copyleft: false,
  clasificacion: "evidencia",
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  consultas.length = 0;
  reiniciarEstadoOg();
  monetiza.mockReturnValue(false);
  resolverUrn.mockResolvedValue({ pk: 7 });
  padreDe.mockResolvedValue(null);
  respuestas.fronteras = [frontera()];
  respuestas.geometria = [{ geometry: GEO }];
  respuestas.base = [{ nombre: "Madrid", tiene_serie: true, tiene_frontera: true }];
  respuestas.codigos = [{ esquema: "ine_provincia", codigo: "28" }];
  respuestas.niveles = [{ fuente_id: "ine", label_sing: "Provincia" }];
});

describe("contornoServible: la licencia del contorno", () => {
  it("sin flags (fuente de world.source) se cierra", () => {
    expect(contornoServible(null, false)).toBe(false);
  });
  it("redistribuible distinto de true se cierra; true abre", () => {
    expect(contornoServible(flags({ redistribuible: false }), false)).toBe(false);
    expect(contornoServible(flags({ redistribuible: null }), false)).toBe(false);
    expect(contornoServible(flags(), false)).toBe(true);
  });
  it("monetizando, comercial distinto de true se cierra", () => {
    expect(contornoServible(flags({ comercial: false }), true)).toBe(false);
    expect(contornoServible(flags({ comercial: null }), true)).toBe(false);
    expect(contornoServible(flags({ comercial: true }), true)).toBe(true);
    expect(contornoServible(flags({ comercial: false }), false)).toBe(true);
  });
});

describe("contornoParaOg", () => {
  it("fuente sin fila en raw_sources (flags ausentes): sin contorno y sin pedir la geometría", async () => {
    respuestas.fronteras = [frontera({ licencia: null, redistribuible: null, derivable: null, comercial: null, copyleft: null, licencia_clasificacion: null })];
    expect(await contornoParaOg(7)).toBeNull();
    expect(consultas.some((q) => q.includes("ST_AsGeoJSON"))).toBe(false);
  });

  it("redistribuible=false: sin contorno", async () => {
    respuestas.fronteras = [frontera({ redistribuible: false })];
    expect(await contornoParaOg(7)).toBeNull();
  });

  it("redistribuible=true: contorno con el crédito de la BD", async () => {
    const c = await contornoParaOg(7);
    expect(c?.geometry).toEqual(GEO);
    expect(c?.credito).toBe("Instituto Geográfico Nacional · IGN");
  });

  it("con DATAMAPS_MONETIZA=1 y comercial=false: sin contorno", async () => {
    respuestas.fronteras = [frontera({ comercial: false })];
    expect(await contornoParaOg(7, true)).toBeNull();
    expect(await contornoParaOg(7, false)).not.toBeNull();
  });

  it("de varias fronteras elige la primera cuya licencia deja pasar", async () => {
    respuestas.fronteras = [frontera({ id: 1, fuente_id: "mundo", licencia: null, redistribuible: null }), frontera({ id: 2, fuente_id: "ign" })];
    const c = await contornoParaOg(7);
    expect(c).not.toBeNull();
    const geom = consultas.find((q) => q.includes("ST_AsGeoJSON"));
    expect(geom).toBeDefined();
  });

  it("una fuente que no exige atribución se cita por su nombre", async () => {
    respuestas.fronteras = [frontera({ atribucion_requerida: false })];
    expect((await contornoParaOg(7))?.credito).toBe("IGN");
  });
});

describe("cargarDatosOg en inglés", () => {
  afterEach(vaciarCatalogos);

  it("país, nivel y padre traducidos", async () => {
    registrarCatalogo("en", {
      iso_3166_1_alpha3: { nombre: { ESP: "Spain", FRA: "France" } },
      // La etiqueta curada del nivel, por su texto (ámbito `nivel_local`, fase 3, C12a).
      nivel_local: { etiqueta: { País: "Country" } },
    });
    respuestas.base = [{ nombre: "España", tiene_serie: true, tiene_frontera: true }];
    respuestas.codigos = [{ esquema: "iso_3166_1_alpha3", codigo: "ESP" }];
    respuestas.niveles = [{ fuente_id: "x", label_sing: "País" }];
    padreDe.mockResolvedValue({ padre_id: 3, nombre: "Francia", fuente_id: "x" });
    const d = await cargarDatosOg("entidad:iso_3166_1_alpha3:ESP", "en");
    expect(d).toMatchObject({ nombre: "Spain", nivel: "Country" });
    // El mock contesta `geo.entidad_codigo` con ESP: el padre se pidió por su ISO-3 y la respuesta manda.
    expect(d?.padre).toBe("Spain");
  });

  it("en español no se pregunta por el código del padre", async () => {
    padreDe.mockResolvedValue({ padre_id: 3, nombre: "Comunidad de Madrid", fuente_id: "ine" });
    await cargarDatosOg("entidad:ine_provincia:28");
    expect(consultas.filter((q) => q.includes("geo.entidad_codigo"))).toHaveLength(1);
  });

  it("los mensajes de la ruta salen en su idioma", async () => {
    const r = await servirOg("entidad:ine_seccion:1", { cargar: async () => null, renderizar: async () => new Uint8Array(), locale: "en" });
    expect(await r.text()).toBe("There is no image for this page");
  });
});

describe("cargarDatosOg", () => {
  it("una entidad de la política: nombre, nivel, padre y contorno", async () => {
    padreDe.mockResolvedValue({ padre_id: 3, nombre: "Comunidad de Madrid", fuente_id: "ine" });
    const d = await cargarDatosOg("entidad:ine_provincia:28");
    expect(d).toMatchObject({
      urnCanonico: "entidad:ine_provincia:28",
      nombre: "Madrid",
      nivel: "Provincia",
      padre: "Comunidad de Madrid",
      credito: "Instituto Geográfico Nacional · IGN",
    });
    expect(d?.contorno).toEqual(GEO);
  });

  it("licencia cerrada: la imagen sale igual, sin contorno ni crédito", async () => {
    respuestas.fronteras = [frontera({ redistribuible: null })];
    const d = await cargarDatosOg("entidad:ine_provincia:28");
    expect(d).toMatchObject({ nombre: "Madrid", contorno: null, credito: null });
  });

  it("un fallo al sacar el contorno no tumba la imagen", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    respuestas.geometria = [];
    const d = await cargarDatosOg("entidad:ine_provincia:28");
    expect(d?.contorno).toBeNull();
    err.mockRestore();
  });

  it("fuera de la política (una sección censal): null", async () => {
    respuestas.codigos = [{ esquema: "ine_seccion", codigo: "2807901001" }];
    expect(await cargarDatosOg("entidad:ine_seccion:2807901001")).toBeNull();
  });

  it("un municipio sin series no entra (exigeSerie)", async () => {
    respuestas.codigos = [{ esquema: "ine_municipio", codigo: "28079" }];
    respuestas.base = [{ nombre: "Madrid", tiene_serie: false, tiene_frontera: true }];
    expect(await cargarDatosOg("entidad:ine_municipio:28079")).toBeNull();
  });

  it("urn inválido, de otro tipo o inexistente: null", async () => {
    expect(await cargarDatosOg("esto no es un urn")).toBeNull();
    expect(await cargarDatosOg("raw_source:source_id:imf")).toBeNull();
    expect(resolverUrn).not.toHaveBeenCalled();
    resolverUrn.mockRejectedValue(new AgenteNoEncontradoError("no hay"));
    expect(await cargarDatosOg("entidad:ine_provincia:99")).toBeNull();
  });

  it("un fallo de la BD no se disfraza de 404", async () => {
    resolverUrn.mockRejectedValue(new Error("conexión perdida"));
    await expect(cargarDatosOg("entidad:ine_provincia:28")).rejects.toThrow("conexión perdida");
  });
});

describe("MemoLru y Semaforo", () => {
  it("el LRU expulsa al menos usado y respeta la caducidad", () => {
    const m = new MemoLru<number>(2, 1000);
    m.set("a", 1, 0);
    m.set("b", 2, 0);
    expect(m.get("a", 10)).toBe(1); // `a` pasa a ser el más reciente
    m.set("c", 3, 20);
    expect(m.get("b", 30)).toBeUndefined();
    expect(m.get("a", 30)).toBe(1);
    expect(m.get("a", 5000)).toBeUndefined();
    expect(m.size).toBe(1);
  });

  it("el semáforo no deja pasar más que sus plazas y se libera", () => {
    const s = new Semaforo(2);
    expect([s.intentar(), s.intentar(), s.intentar()]).toEqual([true, true, false]);
    s.liberar();
    expect(s.intentar()).toBe(true);
  });
});

describe("imagenOg", () => {
  const png = new Uint8Array([137, 80, 78, 71]);
  const datos = { urnCanonico: "entidad:ine_provincia:28", nombre: "Madrid", nivel: null, padre: null, contorno: null, credito: null };

  it("el segundo pedido sale del memo sin renderizar otra vez", async () => {
    const renderizar = vi.fn(async () => png);
    const cargar = vi.fn(async () => datos);
    const a = await imagenOg("entidad:ine_provincia:28", { cargar, renderizar });
    const b = await imagenOg("entidad:ine_provincia:28", { cargar, renderizar });
    expect(a).toMatchObject({ tipo: "ok", memo: false });
    expect(b).toMatchObject({ tipo: "ok", memo: true });
    expect(renderizar).toHaveBeenCalledTimes(1);
    expect(cargar).toHaveBeenCalledTimes(1);
  });

  it("los pedidos simultáneos de la misma ficha comparten un render", async () => {
    let suelta!: () => void;
    const renderizar = vi.fn(() => new Promise<Uint8Array>((r) => (suelta = () => r(png))));
    const cargar = vi.fn(async () => datos);
    const p = [1, 2, 3].map(() => imagenOg("entidad:ine_provincia:28", { cargar, renderizar }));
    await vi.waitFor(() => expect(renderizar).toHaveBeenCalled());
    suelta();
    const r = await Promise.all(p);
    expect(r.every((x) => x.tipo === "ok")).toBe(true);
    expect(renderizar).toHaveBeenCalledTimes(1);
  });

  it(`con ${MAX_RENDERS} renders en curso, el siguiente de otra ficha recibe «ocupado»`, async () => {
    const sueltas: (() => void)[] = [];
    const renderizar = vi.fn(() => new Promise<Uint8Array>((r) => sueltas.push(() => r(png))));
    const cargar = vi.fn(async () => datos);
    const enCurso = Array.from({ length: MAX_RENDERS }, (_, i) => imagenOg(`entidad:ine_provincia:${i}`, { cargar, renderizar }));
    await vi.waitFor(() => expect(renderizar).toHaveBeenCalledTimes(MAX_RENDERS));
    expect(await imagenOg("entidad:ine_provincia:99", { cargar, renderizar })).toEqual({ tipo: "ocupado" });
    sueltas.forEach((s) => s());
    await Promise.all(enCurso);
    // Libre otra vez.
    const otra = imagenOg("entidad:ine_provincia:98", { cargar, renderizar });
    await vi.waitFor(() => expect(renderizar).toHaveBeenCalledTimes(MAX_RENDERS + 1));
    sueltas[sueltas.length - 1]();
    expect((await otra).tipo).toBe("ok");
  });

  it("lo que no existe da no_encontrada, no se memoiza y libera la plaza", async () => {
    const renderizar = vi.fn(async () => png);
    const cargar = vi.fn(async () => null);
    for (let i = 0; i < MAX_RENDERS + 2; i++) {
      expect(await imagenOg("entidad:ine_provincia:0", { cargar, renderizar })).toEqual({ tipo: "no_encontrada" });
    }
    expect(renderizar).not.toHaveBeenCalled();
    expect(cargar).toHaveBeenCalledTimes(MAX_RENDERS + 2);
  });

  it("un error al cargar libera la plaza", async () => {
    const renderizar = vi.fn(async () => png);
    const cargar = vi.fn().mockRejectedValue(new Error("boom"));
    for (let i = 0; i < MAX_RENDERS + 1; i++) {
      await expect(imagenOg("entidad:ine_provincia:0", { cargar, renderizar })).rejects.toThrow("boom");
    }
  });
});

describe("servirOg", () => {
  const png = new Uint8Array([137, 80, 78, 71]);
  const datos = { urnCanonico: "entidad:ine_provincia:28", nombre: "Madrid", nivel: null, padre: null, contorno: null, credito: null };

  it("200 con image/png y la caché larga", async () => {
    const r = await servirOg("entidad:ine_provincia:28", { cargar: async () => datos, renderizar: async () => png });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(r.headers.get("cache-control")).toBe("public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
    expect(r.headers.get("content-length")).toBe("4");
    expect(r.headers.get("x-og-cache")).toBe("MISS");
    expect(r.headers.get("x-og-contorno")).toBe("no");
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(png);
  });

  it("la cabecera dice si la imagen lleva contorno", async () => {
    const r = await servirOg("entidad:ine_provincia:28", {
      cargar: async () => ({ ...datos, contorno: { type: "Polygon", coordinates: [] } }),
      renderizar: async () => png,
    });
    expect(r.headers.get("x-og-contorno")).toBe("si");
  });

  it("404 con caché corta cuando la ficha no tiene imagen", async () => {
    const r = await servirOg("entidad:ine_seccion:1", { cargar: async () => null, renderizar: async () => png });
    expect(r.status).toBe(404);
    expect(r.headers.get("cache-control")).toContain("max-age=300");
  });

  it("503 con Retry-After cuando no caben más renders", async () => {
    const sueltas: (() => void)[] = [];
    const renderizar = () => new Promise<Uint8Array>((r) => sueltas.push(() => r(png)));
    const deps = { cargar: async () => datos, renderizar };
    const enCurso = Array.from({ length: MAX_RENDERS }, (_, i) => servirOg(`entidad:ine_provincia:${i}`, deps));
    await vi.waitFor(() => expect(sueltas).toHaveLength(MAX_RENDERS));
    const r = await servirOg("entidad:ine_provincia:77", deps);
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("5");
    expect(r.headers.get("cache-control")).toBe("no-store");
    sueltas.forEach((s) => s());
    await Promise.all(enCurso);
  });

  it("un error inesperado es un 500 sin caché", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await servirOg("entidad:ine_provincia:28", { cargar: async () => { throw new Error("x"); }, renderizar: async () => png });
    expect(r.status).toBe(500);
    expect(r.headers.get("cache-control")).toBe("no-store");
    err.mockRestore();
  });
});
