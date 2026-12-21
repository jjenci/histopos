// El nombre de una ubicación por su clave, en un solo sitio (fase 3, C12a, NIV-64): del índice que es
// la caché de `/api/ubicaciones`, pidiendo las que se pidan y las que se pregunten sin nombre.
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";

vi.mock("@/lib/query/useHierarchy", () => ({
  useHierarchy: () => ({ hierarchy: { raiz: { codigo: "id:281531", nombre: "España", nivel: "pais" } } }),
}));

import { indiceDeNombres, useNombresDeUbicaciones } from "@/lib/query/territorio/nombresUbicacion";

const OCCIDENTAL = { nivel: "subregion", codigo: "id:281390" };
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
      pedidas.push(`${u.pathname}?${u.searchParams.get("ambito")}`);
      const ambito = u.searchParams.get("ambito");
      const nombre = ambito === OCCIDENTAL.codigo ? "Europa Occidental" : null;
      if (!nombre) return new Response("{}", { status: 404 });
      return new Response(JSON.stringify({ ambito: { clave: ambito, nombre }, cartografia: null, niveles: [], ubicaciones: [] }), {
        status: 200,
      });
    }),
  );
  useAppStore.setState({ virtuales: [{ id: "v1", nivel: "ccaa", label: "Mi comunidad", padre: null }] as never });
});
afterEach(() => {
  vi.unstubAllGlobals();
  useAppStore.setState({ virtuales: [] });
});

describe("territorio/nombresUbicacion", () => {
  it("el índice: lo que la caché de /api/ubicaciones tiene, en el idioma de la página", () => {
    qc.setQueryData(["ubicaciones", "id:1", null, "es"], { ambito: { clave: "id:1", nombre: "Uno" }, ubicaciones: [{ clave: "id:2", nombre: "Dos" }] });
    qc.setQueryData(["ubicaciones", "id:1", null, "en"], { ambito: { clave: "id:1", nombre: "One" }, ubicaciones: [] });
    // Sin idioma en su clave (en español): solo para lo que no tenga otro nombre.
    qc.setQueryData(["ubicaciones", "id:3", "nivel", 2, null], { ambito: null, ubicaciones: [{ clave: "id:3", nombre: "Tres" }, { clave: "id:1", nombre: "Uno (es)" }] });
    const en = indiceDeNombres(qc, "en");
    expect(en.get("id:1")).toBe("One");
    expect(en.get("id:2")).toBeUndefined();
    expect(en.get("id:3")).toBe("Tres");
    expect(indiceDeNombres(qc, "es").get("id:2")).toBe("Dos");
  });

  it("una que se pregunta sin nombre se pide, y al llegar se nombra; una virtual, por su rótulo; la raíz, la suya", async () => {
    // Como lo usa quien pinta: pregunta al pintar.
    const { result } = renderHook(
      () => {
        const nombreDe = useNombresDeUbicaciones([]);
        return { nombreDe, occidental: nombreDe(OCCIDENTAL), virtual: nombreDe({ nivel: "ccaa", codigo: "VIR:v1" }) };
      },
      { wrapper },
    );
    await waitFor(() => expect(result.current.occidental).toBe("Europa Occidental"));
    expect(pedidas).toEqual(["/api/ubicaciones?id:281390"]);
    expect(result.current.virtual).toBe("Mi comunidad");
    expect(result.current.nombreDe({ nivel: "pais", codigo: "id:281531" })).toBe("España");
    // Una del escenario no se pregunta al servidor.
    expect(pedidas.some((p) => p.includes("VIR"))).toBe(false);
  });

  it("las que se piden de antemano llegan sin preguntarlas; lo que la vista ya sabe, de `extra`", async () => {
    const extra = new Map([["id:9", "Nueve"]]);
    const { result } = renderHook(() => useNombresDeUbicaciones([OCCIDENTAL], extra), { wrapper });
    await waitFor(() => expect(result.current(OCCIDENTAL)).toBe("Europa Occidental"));
    expect(result.current({ nivel: "municipio", codigo: "id:9" })).toBe("Nueve");
  });

  it("lo que falta mientras la vista carga se pide en calma, y no si ya llegó con lo que cargaba", async () => {
    // Una carga en curso (las filas de la vista) que trae el nombre de Europa Occidental.
    let soltar!: () => void;
    const carga = qc.fetchQuery({
      queryKey: ["ubicaciones", "id:281370", null, "es"],
      queryFn: () =>
        new Promise((r) => {
          soltar = () => r({ ambito: { clave: "id:281370", nombre: "Europa" }, ubicaciones: [{ clave: OCCIDENTAL.codigo, nombre: "Europa Occidental" }] });
        }),
    });
    const { result } = renderHook(
      () => {
        const nombreDe = useNombresDeUbicaciones([]);
        return { occidental: nombreDe(OCCIDENTAL), otra: nombreDe({ nivel: "subregion", codigo: "id:281391" }) };
      },
      { wrapper },
    );
    expect(result.current.occidental).toBeNull();
    await act(() => new Promise((r) => setTimeout(r, 50)));
    // Mientras carga, no se pide nada.
    expect(pedidas).toEqual([]);
    await act(async () => {
      soltar();
      await carga;
    });
    await waitFor(() => expect(result.current.occidental).toBe("Europa Occidental"));
    // En calma se pide solo la que sigue sin nombre.
    await waitFor(() => expect(pedidas).toEqual(["/api/ubicaciones?id:281391"]));
  });
});
