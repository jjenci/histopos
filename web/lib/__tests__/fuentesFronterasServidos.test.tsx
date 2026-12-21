// El catálogo de fronteras con los niveles SERVIDOS (fase 3, C2b): un nivel servido elige entre las
// fuentes del nivel del que cuelga (los países), con la misma entrada de caché
// (`nivelDelCatalogo`), y lo que la cartografía sirve bajo los países se lee de la jerarquía
// (`divisionesServidas`): cuántos niveles y si hay alguno, no una lista escrita en el cliente.

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { useAppStore } from "@/lib/store";
import { divisionesServidas, nivelDelCatalogo, useFuentesFronteras } from "@/lib/query/useFuentesFronteras";
import type { HierarchyData } from "@/lib/types";
import { RESPUESTA_JERARQUIA } from "./_nivelesCargados";
import { jerarquiaConDivisiones, nivelServido } from "./_nivelesServidos";

/** El mundo con los cinco niveles de CGAZ bajo los países. */
const CGAZ = jerarquiaConDivisiones(RESPUESTA_JERARQUIA);
/** El mundo con el único que sirve Natural Earth. */
const NE = jerarquiaConDivisiones(RESPUESTA_JERARQUIA, [nivelServido(1)]);
/** El mundo sin niveles servidos (no han llegado, o la vista no los pide). */
const SIN = buildHierarchy(RESPUESTA_JERARQUIA);

describe("nivelDelCatalogo: el nivel cuyo catálogo vale", () => {
  it("un nivel servido sube hasta el primero que no lo es (los países), por hondo que esté", () => {
    for (const n of ["1", "2", "3", "4", "5"]) expect(nivelDelCatalogo(n, CGAZ), n).toBe("pais");
    expect(nivelDelCatalogo("1", NE)).toBe("pais");
  });

  it("uno que no es servido, él mismo; uno servido que la jerarquía no tiene, null (aún no se sabe)", () => {
    expect(nivelDelCatalogo("pais", CGAZ)).toBe("pais");
    expect(nivelDelCatalogo("provincia", CGAZ)).toBe("provincia");
    expect(nivelDelCatalogo("2", NE)).toBeNull();
    expect(nivelDelCatalogo("3", SIN)).toBeNull();
  });
});

describe("divisionesServidas: lo que la cartografía sirve bajo los países", () => {
  it("si hay alguno y la profundidad del más hondo", () => {
    expect(divisionesServidas(CGAZ)).toEqual({ hay: true, profundidad: 5 });
    expect(divisionesServidas(NE)).toEqual({ hay: true, profundidad: 1 });
  });

  it("sin ninguno, no se sabe (undefined): el menú no apaga nada por no saber", () => {
    expect(divisionesServidas(SIN)).toEqual({ hay: undefined, profundidad: undefined });
  });

  it("solo cuentan los de debajo del país (profundidad > 0), no las claves numéricas de arriba", () => {
    const data: HierarchyData = {
      niveles: [
        { key: "-1", depth: 0, entityType: "-1", labelSing: "Zona", labelPlur: "Zonas" },
        { key: "0", depth: 1, entityType: "0", labelSing: "País", labelPlur: "Países", padre: "-1" },
      ],
      edges: [],
    };
    expect(divisionesServidas(buildHierarchy(data))).toEqual({ hay: undefined, profundidad: undefined });
    const conUno: HierarchyData = {
      ...data,
      niveles: [...data.niveles, { key: "2", depth: 2, entityType: "2", labelSing: "D", labelPlur: "Ds", padre: "0" }],
    };
    expect(divisionesServidas(buildHierarchy(conUno))).toEqual({ hay: true, profundidad: 2 });
  });
});

describe("useFuentesFronteras con un nivel servido", () => {
  let qc: QueryClient;
  let pedidas: string[];
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const INICIAL = useAppStore.getState();

  beforeEach(() => {
    pedidas = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      pedidas.push(url);
      return new Response(JSON.stringify({ fuentes: [{ sourceId: "geoboundaries_cgaz" }, { sourceId: "natural_earth" }], porDefecto: "geoboundaries_cgaz" }));
    }));
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  afterEach(() => {
    qc.clear();
    vi.unstubAllGlobals();
    useAppStore.setState(INICIAL, true);
  });

  it("pide el catálogo de los países (la misma entrada de caché) y dice lo que hay debajo", async () => {
    useAppStore.setState({ nivel: "3", hierarchy: CGAZ, fuenteFronteras: null });
    const { result } = renderHook(() => useFuentesFronteras(), { wrapper });
    await waitFor(() => expect(result.current.listo).toBe(true));
    expect(pedidas).toEqual(["/api/geom/fuentes?nivel=pais"]);
    expect(qc.getQueryData(["geom", "fuentes", "pais"])).toBeDefined();
    expect(result.current).toMatchObject({ activa: "geoboundaries_cgaz", hayEleccion: true, hayDivisiones: true, profundidadDivisiones: 5 });
  });

  it("con un nivel servido que la jerarquía aún no tiene, no pide nada", async () => {
    useAppStore.setState({ nivel: "3", hierarchy: SIN, fuenteFronteras: null });
    const { result } = renderHook(() => useFuentesFronteras(), { wrapper });
    expect(result.current).toMatchObject({ listo: false, hayDivisiones: undefined, profundidadDivisiones: undefined });
    await new Promise((r) => setTimeout(r, 10));
    expect(pedidas).toEqual([]);
  });
});
