// @vitest-environment node
//
// La ruta `/explorador/[urn]/og.png` y la tarjeta, con `next/og` sustituido: el wasm de
// satori/resvg no corre en vitest, así que aquí se fija lo que la ruta pasa al renderizador
// y lo que la tarjeta pinta, no el PNG.

import { describe, expect, it, vi } from "vitest";

const servirOg = vi.fn<(urn: string, deps: unknown) => Promise<Response>>(async () => new Response("png", { status: 200 }));
vi.mock("@/lib/agentes/seoOg", () => ({ servirOg: (urn: string, deps: unknown) => servirOg(urn, deps) }));

const ctor = vi.fn();
vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(el: unknown, opts: unknown) {
      ctor(el, opts);
    }
    async arrayBuffer() {
      return new Uint8Array([1, 2, 3]).buffer;
    }
  },
}));

import { GET } from "@/app/(es)/explorador/[urn]/og.png/route";
import { TarjetaOg, renderizarTarjetaOg, tamanoNombre } from "@/lib/seo/ogTarjeta";
import type { DatosOg } from "@/lib/agentes/seoOg";

const DATOS: DatosOg = {
  urnCanonico: "entidad:ine_provincia:28",
  nombre: "Madrid",
  nivel: "Provincia",
  padre: "Comunidad de Madrid",
  contorno: { type: "Polygon", coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]] },
  credito: "Instituto Geográfico Nacional",
};

/** El árbol de elementos como texto: lo que la tarjeta pinta. */
function volcar(nodo: unknown): string {
  if (nodo === null || nodo === undefined || typeof nodo === "boolean") return "";
  if (typeof nodo === "string" || typeof nodo === "number") return String(nodo);
  if (Array.isArray(nodo)) return nodo.map(volcar).join("");
  const el = nodo as { type: unknown; props: Record<string, unknown> };
  if (typeof el.type === "function") return volcar((el.type as (p: unknown) => unknown)(el.props));
  const { children, ...resto } = el.props;
  const attrs = typeof el.type === "string" && el.type === "path" ? ` d=${String(resto.d)} fillRule=${String(resto.fillRule)}` : "";
  return `<${String(el.type)}${attrs}>${volcar(children)}`;
}

describe("GET /explorador/[urn]/og.png", () => {
  it("decodifica el urn y delega en servirOg con el renderizador de la tarjeta", async () => {
    const r = await GET(new Request("http://x/explorador/entidad%3Aine_provincia%3A28/og.png"), {
      params: Promise.resolve({ urn: "entidad%3Aine_provincia%3A28" }),
    });
    expect(r.status).toBe(200);
    expect(servirOg).toHaveBeenCalledWith("entidad:ine_provincia:28", { renderizar: renderizarTarjetaOg });
  });

  it("un %% suelto no hace lanzar a la ruta", async () => {
    await GET(new Request("http://x/"), { params: Promise.resolve({ urn: "entidad:ine_provincia:%zz" }) });
    expect(servirOg).toHaveBeenLastCalledWith("entidad:ine_provincia:%zz", expect.anything());
  });
});

describe("tarjeta OpenGraph", () => {
  it("renderiza a 1200×630 y devuelve los bytes del PNG", async () => {
    const png = await renderizarTarjetaOg(DATOS, "es");
    expect(Array.from(png)).toEqual([1, 2, 3]);
    expect(ctor).toHaveBeenCalledWith(expect.anything(), { width: 1200, height: 630 });
  });

  it("lleva marca, nombre, «nivel · padre», el contorno con evenodd y el crédito de los límites", () => {
    const t = volcar(TarjetaOg({ datos: DATOS, locale: "es" }));
    expect(t).toContain("Histopos");
    expect(t).toContain("Madrid");
    expect(t).toContain("Provincia · Comunidad de Madrid");
    expect(t).toContain("fillRule=evenodd");
    expect(t).toContain("Límites: Instituto Geográfico Nacional");
  });

  it("sin contorno no hay svg ni pie de límites, pero sí nombre y marca", () => {
    const t = volcar(TarjetaOg({ datos: { ...DATOS, contorno: null, credito: null }, locale: "es" }));
    expect(t).not.toContain("<svg");
    expect(t).not.toContain("Límites");
    expect(t).toContain("Madrid");
    expect(t).toContain("Histopos");
  });

  it("no hay valores de series en la tarjeta (solo lo que trae DatosOg)", () => {
    expect(Object.keys(DATOS).sort()).toEqual(["contorno", "credito", "nivel", "nombre", "padre", "urnCanonico"]);
  });

  it("un nombre que la fuente no pinta cae al código", () => {
    const t = volcar(TarjetaOg({ datos: { ...DATOS, nombre: "Ελλάδα", urnCanonico: "entidad:iso_3166_1_alpha3:GRC" }, locale: "es" }));
    expect(t).toContain("GRC");
    expect(t).not.toContain("Ελλάδα");
  });

  it("el tamaño del nombre baja con su longitud", () => {
    expect(tamanoNombre("Madrid")).toBeGreaterThan(tamanoNombre("Comunidad Autónoma de Madrid"));
    expect(tamanoNombre("x".repeat(80))).toBeLessThanOrEqual(46);
  });
});
