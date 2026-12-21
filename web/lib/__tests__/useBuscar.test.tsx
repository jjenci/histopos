// Lo que encuentra el buscador universal (fase 3, C12c, `lib/query/useBuscar.ts`): las ubicaciones de
// `/api/ubicaciones?q=` (ya no `/api/buscar`) y los indicadores del catálogo del cliente, mezclados por
// el orden de siempre (código exacto, nombre que empieza por lo escrito; a igualdad, las ubicaciones y
// luego los indicadores por su nombre).
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { IndicadorDisponible } from "@/lib/types";
import {
  buscarIndicadores,
  mezclarResultados,
  ubicacionesHalladas,
  urlBusqueda,
  useBuscar,
  type UbicacionHallada,
} from "@/lib/query/useBuscar";

const indicador = (codigo: string, nombre: string, unidad: string | null = null) =>
  ({ codigo, nombre, unidad, variantes: [], expresiones: [], fuentes: [] }) as IndicadorDisponible;
const CATALOGO = [
  indicador("poblacion", "Población", "habitantes"),
  indicador("pib", "Producto interior bruto", "€"),
  indicador("paro_registrado", "Paro registrado"),
  indicador("pob_extranjera", "Población extranjera"),
];

const ub = (nombre: string, exacto = false, prefijo = false): UbicacionHallada => ({
  tipo: "ubicacion", clave: `id:${nombre.length}`, nombre, codigo: null, profundidad: 3, etiqueta: null, camino: [], exacto, prefijo,
});

describe("buscarIndicadores", () => {
  it("por su nombre sin acentos o por el comienzo de su código; el exacto y lo que empieza, antes", () => {
    expect(buscarIndicadores(CATALOGO, "POBLACIÓN", "es").map((i) => i.codigo)).toEqual(["poblacion", "pob_extranjera"]);
    expect(buscarIndicadores(CATALOGO, "pob", "es").map((i) => [i.codigo, i.prefijo])).toEqual([
      ["poblacion", true],
      ["pob_extranjera", true],
    ]);
    const [pib] = buscarIndicadores(CATALOGO, "pib", "es");
    expect(pib).toMatchObject({ codigo: "pib", exacto: true, prefijo: false, detalle: "€" });
    expect(buscarIndicadores(CATALOGO, "registr", "es").map((i) => [i.codigo, i.prefijo])).toEqual([["paro_registrado", false]]);
    expect(buscarIndicadores(CATALOGO, "zz", "es")).toEqual([]);
  });
});

describe("mezclarResultados", () => {
  it("por (código exacto, nombre que empieza); a igualdad, las ubicaciones en su orden y luego los indicadores", () => {
    const ubic = [ub("Población de Arroyo", false, true), ub("La Pobla de Claramunt", false, false)];
    const inds = buscarIndicadores(CATALOGO, "pobla", "es");
    expect(mezclarResultados(ubic, inds).map((r) => r.nombre)).toEqual([
      "Población de Arroyo",
      "Población",
      "Población extranjera",
      "La Pobla de Claramunt",
    ]);
    // El código exacto, antes que nada.
    expect(mezclarResultados([ub("Pibe", false, true)], buscarIndicadores(CATALOGO, "pib", "es")).map((r) => r.nombre)).toEqual([
      "Producto interior bruto",
      "Pibe",
    ]);
    // El tope.
    expect(mezclarResultados(Array.from({ length: 30 }, (_, i) => ub(`x${"y".repeat(i)}`)), [], 20)).toHaveLength(20);
  });
});

describe("la consulta", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("pregunta a /api/ubicaciones (en inglés, con lang) y nunca a /api/buscar", () => {
    expect(urlBusqueda("Ávila", "es")).toBe("/api/ubicaciones?q=%C3%81vila");
    expect(urlBusqueda("york", "en")).toBe("/api/ubicaciones?q=york&lang=en");
  });

  it("lo hallado de la respuesta, en su orden, con su camino, su etiqueta y sus marcas", () => {
    const camino = [{ clave: "id:281531", nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3", profundidad: 0 }];
    expect(
      ubicacionesHalladas({
        ubicaciones: [
          { clave: "id:283081", nombre: "Comunidad de Madrid", codigo: "13", esquema: "ine_ccaa", padre: "id:281531", nHijos: 1,
            profundidad: 1, camino, etiqueta: "Comunidad autónoma", exacto: false, prefijo: false },
        ],
      }),
    ).toEqual([
      { tipo: "ubicacion", clave: "id:283081", nombre: "Comunidad de Madrid", codigo: "13", profundidad: 1, etiqueta: "Comunidad autónoma",
        camino, exacto: false, prefijo: false },
    ]);
  });

  it("useBuscar: con menos de dos caracteres no pregunta; con más, las ubicaciones y los indicadores del catálogo", async () => {
    const pedidas: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      pedidas.push(url);
      const cuerpo = url.startsWith("/api/indicadores")
        ? { indicadores: CATALOGO, vocabulario: [] }
        : { ambito: null, cartografia: { id: "x", conFecha: false }, niveles: [], ubicaciones: [
            { clave: "id:1", nombre: "Población de Arroyo", codigo: "34131", esquema: "ine_municipio", padre: null, nHijos: 0,
              profundidad: 3, camino: [], etiqueta: "Municipio", exacto: false, prefijo: true },
          ] };
      return new Response(JSON.stringify(cuerpo), { status: 200 });
    }));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const envoltorio = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    const { result, rerender } = renderHook(({ q }) => useBuscar(q), { wrapper: envoltorio, initialProps: { q: "p" } });
    expect(result.current.data).toBeUndefined();
    expect(pedidas).toEqual([]);
    rerender({ q: "pobla" });
    await waitFor(() => expect(result.current.data?.map((r) => r.nombre)).toEqual(["Población de Arroyo", "Población", "Población extranjera"]));
    expect(pedidas).toContain("/api/ubicaciones?q=pobla");
    expect(pedidas.some((u) => u.startsWith("/api/buscar"))).toBe(false);
  });
});
