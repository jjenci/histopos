// Las listas de la ficha «Ámbito» y de «Comparar» con otra ubicación, por la red (fase 3, C12a, ronda 1):
//  · las unidades del nivel de la vista salen del servidor, no de sus filas: con una comparación hecha, las
//    provincias de toda España se colapsan en sus comunidades (sus filas son agregados) y la elegida
//    desaparecía del desplegable (de 111 opciones a 59);
//  · el peldaño de los países, con la subregión heredada del sitio (nadie la eligió), lista los del mundo
//    entero con los de su subregión primero: una petición, la de los países del mundo.
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import type { Fila } from "@/lib/core/fila";
import type { HierarchyData } from "@/lib/types";

// La jerarquía de prueba, izada con el mock (`vi.mock` va antes que todo lo demás).
const { HDATA } = vi.hoisted(() => ({ HDATA: {
  niveles: [
    { key: "subregion", depth: -1, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones", profundidad: -1 },
    { key: "pais", depth: 0, entityType: "pais", labelSing: "País", labelPlur: "Países", profundidad: 0, padre: "subregion" },
    {
      key: "ccaa", depth: 1, entityType: "ccaa", labelSing: "Comunidad autónoma", labelPlur: "Comunidades autónomas", profundidad: 1,
      padre: "pais", soloRaiz: true,
    },
    { key: "provincia", depth: 2, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias", profundidad: 2, padre: "ccaa" },
    { key: "municipio", depth: 3, entityType: "municipio", labelSing: "Municipio", labelPlur: "Municipios", profundidad: 3, padre: "provincia" },
  ],
  edges: [
    { hijoCodigo: "id:9", hijoNivel: "ccaa", padreCodigo: "id:1", padreNivel: "pais" },
    { hijoCodigo: "id:1", hijoNivel: "pais", padreCodigo: "id:39", padreNivel: "subregion" },
    { hijoCodigo: "id:2", hijoNivel: "pais", padreCodigo: "id:39", padreNivel: "subregion" },
    { hijoCodigo: "id:3", hijoNivel: "pais", padreCodigo: "id:155", padreNivel: "subregion" },
  ],
  raiz: { codigo: "id:1", nombre: "España", nivel: "pais", nivelComoUnidad: "nacion" },
} as HierarchyData }));

vi.mock("@/lib/query/useHierarchy", async () => {
  const { buildHierarchy: build } = await import("@/lib/core/hierarchy");
  const { SIN_AFECTADOS: sin } = await import("@/lib/core/reasignacion");
  const h = build(HDATA);
  return { useHierarchy: () => ({ hierarchy: h, afectados: sin }) };
});

import { usePasosAmbito } from "@/lib/query/territorio/usePasosAmbito";

/** Lo que sirve `/api/ubicaciones` en la prueba, por su consulta. */
const UBICACIONES: Record<string, Array<{ clave: string; nombre: string; padre: string }>> = {
  // Los países del mundo (sin ámbito, nivel 0).
  "nivel=0": [
    { clave: "id:3", nombre: "Francia", padre: "id:155" },
    { clave: "id:2", nombre: "Italia", padre: "id:39" },
    { clave: "id:1", nombre: "España", padre: "id:39" },
  ],
  // Las provincias de España (bajo su país, nivel 2).
  "ambito=id:1&nivel=2": [
    { clave: "id:42", nombre: "Soria", padre: "id:9" },
    { clave: "id:8", nombre: "Burgos", padre: "id:9" },
  ],
  "ambito=id:1&nivel=1": [{ clave: "id:9", nombre: "Castilla y León", padre: "id:1" }],
  "nivel=-1": [
    { clave: "id:39", nombre: "Europa Meridional", padre: "" },
    { clave: "id:155", nombre: "Europa Occidental", padre: "" },
  ],
};

let qc: QueryClient;
let pedidas: string[];
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

beforeEach(() => {
  pedidas = [];
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: string) => {
      const u = new URL(entrada, "http://x");
      const consulta = decodeURIComponent(u.search.slice(1));
      pedidas.push(`${u.pathname}?${consulta}`);
      const ubicaciones = UBICACIONES[consulta];
      if (!ubicaciones) return new Response(JSON.stringify({ ambito: null, cartografia: null, niveles: [], ubicaciones: [] }), { status: 200 });
      return new Response(JSON.stringify({ ambito: null, cartografia: null, niveles: [], ubicaciones }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
  useAppStore.setState({ nivel: "provincia", drillPath: [], fuenteFronteras: null, asOf: null, virtuales: [] } as never);
});
afterEach(() => {
  vi.unstubAllGlobals();
  useAppStore.setState({ fuenteFronteras: null, asOf: null } as never);
});

/** Las filas de la vista con la comparación hecha: las provincias colapsadas en su comunidad (agregados). */
const COLAPSADAS = [{ clave: "AGG:ccaa:id:9", nombre: "Castilla y León" }] as unknown as Fila[];

describe("usePasosAmbito por la red", () => {
  it("las del nivel de la vista, del servidor aunque sus filas sean agregados (la comparación las colapsa)", async () => {
    const { result } = renderHook(
      () => usePasosAmbito({ conOpciones: true, itemsVista: COLAPSADAS, unidadesDeLaVista: true }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.unidadesVista.map((o) => o.nombre)).toEqual(["Burgos", "Soria"]));
    expect(pedidas).toContain("/api/ubicaciones?ambito=id:1&nivel=2");
  });

  it("sin pedirlas, las de sus filas (como antes)", () => {
    const { result } = renderHook(() => usePasosAmbito({ conOpciones: false, itemsVista: COLAPSADAS }), { wrapper });
    expect(result.current.unidadesVista).toEqual([]);
  });

  it("el peldaño de los países con la subregión heredada: los del mundo, los de su subregión primero, en una petición", async () => {
    const { result } = renderHook(() => usePasosAmbito({ conOpciones: true, itemsVista: [] }), { wrapper });
    await waitFor(() => expect(result.current.pasos.find((p) => p.nivel === "pais")?.opciones.length).toBe(3));
    const pais = result.current.pasos.find((p) => p.nivel === "pais")!;
    expect(pais.opciones.map((o) => o.nombre)).toEqual(["España", "Italia", "Francia"]);
    expect(pais.delPadre).toBe(2);
    expect(pedidas.filter((u) => u.includes("nivel=0"))).toEqual(["/api/ubicaciones?nivel=0"]);
    // No la lista de su subregión: con la del mundo basta (su nombre sí se pide, por su clave).
    expect(pedidas.some((u) => u.includes("ambito=id:39&nivel=0"))).toBe(false);
  });

  it("en el mapa de 1900 por provincias, las comunidades (rama de la raíz) en la cartografía de la raíz; los países, no", async () => {
    useAppStore.setState({ fuenteFronteras: "openhistoricalmap", asOf: "1900" } as never);
    const { result } = renderHook(() => usePasosAmbito({ conOpciones: true, itemsVista: [] }), { wrapper });
    await waitFor(() => expect(result.current.pasos.find((p) => p.nivel === "ccaa")?.opciones.map((o) => o.nombre)).toEqual(["Castilla y León"]));
    // Sin `cartografia`: la de la raíz, como se dibujan; la del mapa con fecha no lista niveles.
    expect(pedidas).toContain("/api/ubicaciones?ambito=id:1&nivel=1");
    expect(pedidas.some((u) => u.includes("nivel=0"))).toBe(false);
  });
});
