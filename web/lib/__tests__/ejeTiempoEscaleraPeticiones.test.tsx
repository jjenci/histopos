import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement, type ReactNode } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { IndicadorCobertura, IndicadorDisponible } from "@/lib/types";
import { buildHierarchy } from "@/lib/core/hierarchy";
import type { Formula } from "@/lib/core/formula";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { consultaJerarquiaMundo } from "@/lib/query/territorio/nivelServido";
import { useEscaleraDeLaVista } from "@/lib/query/useIndicadorData";
import { useAppStore } from "@/lib/store";
import { JERARQUIA_GRABADA, UBICACIONES_GRABADAS } from "./_jerarquia";

// D13a, ronda 1: el AÑO que cada llamante de `aniosComunes`/`periodoComunFormula` pide al servidor
// sale de la escalera de la vista (`useDatoActivo`: el periodo de la cinta y el de las fórmulas de
// `extra`; `useAmbitoSlice`: la Tabla; `useSerieDato`: los periodos de la Serie), y la identidad de
// `useEscaleraDeLaVista`.
//
// El caso: una fórmula A / B vista por municipios. A solo se publica por países (1980–2031). B, por
// provincias (1996–2021) y en un nivel ajeno a toda escalera con años posteriores (2000–2040). Con la
// escalera: años comunes 1996–2021, se pide 2021. Sin filtro (escalera desconocida): 2031. Con una
// escalera vacía: ningún año común.

const AJENO = "asentamiento";
const fila = (nivel: string, d: number, h: number): IndicadorCobertura => ({
  sourceId: `s_${nivel}`, dataset: `d_${nivel}`, estado: "vigente", nivel, variante: "{}", expresion: "", rangos: [[d, h]], orden: 0,
});
const ficha = (codigo: string, cobertura: IndicadorCobertura[]): IndicadorDisponible => ({
  codigo, nombre: codigo, unidad: null, variantes: [{ clave: "{}", label: "T", metadata: {}, niveles: [] }],
  expresiones: [], fuentes: [], cobertura,
});
const FICHAS = [ficha("a", [fila("pais", 1980, 2031)]), ficha("b", [fila("provincia", 1996, 2021), fila(AJENO, 2000, 2040)])];
const FX: Formula = {
  id: "fx", nombre: "", raiz: { tipo: "op", op: "cociente", a: { tipo: "dato", codigo: "a" }, b: { tipo: "dato", codigo: "b" } },
};
const MUNDO = UBICACIONES_GRABADAS.mundo;

// ─── Dobles: solo lo que no es del paso ──────────────────────────────────────────────────────────
const vacio = () => ({
  byCodigo: new Map(), procedenciaByCodigo: new Map(), licenciasByCodigo: new Map(), periodoByCodigo: new Map(),
  fuentesByCodigo: new Map(), fuenteResueltaByCodigo: new Map(), resolucionByCodigo: new Map(), combinacion: null, loading: false,
});
const pedidas: { reqs: Array<{ slot?: string; periodo?: string }> }[] = [];
vi.mock("@/lib/query/useDatoCombinado", async (orig) => ({
  ...((await orig()) as object),
  useDatoCombinado: (reqs: Array<{ slot?: string; periodo?: string }>) => {
    pedidas.push({ reqs });
    return vacio();
  },
}));
vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: FICHAS, vocabulario: {}, loading: false, completo: true }),
  useCatalogoSiHace: () => FICHAS,
}));
vi.mock("@/lib/query/useTerritoryData", () => ({ useTerritoryData: () => ({ itemsBase: [], loading: false }) }));
vi.mock("@/lib/query/useCrossEleccionData", () => ({ useCrossEleccionData: () => ({ ctx: {}, loading: false }) }));
vi.mock("@/lib/query/useSavedMetrics", () => ({ useSavedMetrics: () => ({ registry: {} }) }));
vi.mock("@/lib/query/useSujetos", () => ({ useSujetos: () => ({ ctx: {}, sujetos: [] }) }));
vi.mock("@/lib/query/useIndicadorData", async (orig) => ({
  ...((await orig()) as object),
  useIndicadorData: () => vacio(),
  // La ventana de la Serie (D7): no llega nunca (aquí solo cuenta qué periodos tiene).
  pedirVentana: () => new Promise(() => {}),
}));
vi.mock("@/lib/query/useFuentesExtra", async (orig) => ({
  ...((await orig()) as object),
  useFuentesExtra: () => ({ resultados: [], loading: false }),
}));

import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { useAmbitoSlice } from "@/lib/query/useSlice";
import { useSerieDato } from "@/lib/query/useSerieDato";

let qc: QueryClient;
const envoltorio = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
const conFormula = { ...DATO_INICIAL, metrica: { kind: "formula" as const, formula: FX } };

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
  pedidas.length = 0;
  useAppStore.setState({ hierarchy: buildHierarchy(JERARQUIA_GRABADA), nivel: "municipio", dato: conFormula });
});
afterEach(cleanup);

const periodosDeRanuras = () =>
  [...new Set(pedidas.flatMap((p) => p.reqs.filter((r) => r.slot).map((r) => r.periodo ?? "—")))];

describe("el año que se pide al servidor sale de la escalera de la vista", () => {
  it("useDatoActivo: el periodo de la cinta de una fórmula", () => {
    const { result } = renderHook(() => useDatoActivo(), { wrapper: envoltorio });
    expect(result.current.periodoActivo).toBe("2021");
    expect(periodosDeRanuras()).toEqual(["2021"]);
  });

  it("useDatoActivo: una fórmula de `extra` sin periodo (completarPeriodosFormula)", () => {
    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "a" } } });
    renderHook(() => useDatoActivo({ extra: [{ kind: "formula", formula: FX }] }), { wrapper: envoltorio });
    expect(periodosDeRanuras()).toEqual(["2021"]);
  });

  it("useAmbitoSlice: la columna fórmula de la Tabla", () => {
    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "a" } } });
    const metricas = [{ kind: "formula" as const, formula: FX }];
    renderHook(() => useAmbitoSlice(metricas), { wrapper: envoltorio });
    expect(periodosDeRanuras()).toEqual(["2021"]);
  });

  it("useSerieDato: los periodos de la Serie de una fórmula", () => {
    const { result } = renderHook(() => useSerieDato([], {} as never, { ventana: null }), { wrapper: envoltorio });
    const ultimos = result.current.periodos;
    expect(ultimos[0]).toBe("1996");
    expect(ultimos.at(-1)).toBe("2021");
  });

  it("sin la respuesta del mundo, la de siempre (sin filtro): se pide 2031", () => {
    qc.removeQueries({ queryKey: consultaJerarquiaMundo("es").queryKey });
    const { result } = renderHook(() => useDatoActivo(), { wrapper: envoltorio });
    expect(result.current.periodoActivo).toBe("2031");
  });
});

describe("useEscaleraDeLaVista: identidad", () => {
  it("la misma referencia salvo cuando cambia lo que se sabe", async () => {
    qc.removeQueries({ queryKey: consultaJerarquiaMundo("es").queryKey });
    const vistas: (readonly string[] | null)[] = [];
    const { result } = renderHook(() => {
      const e = useEscaleraDeLaVista();
      vistas.push(e);
      return e;
    }, { wrapper: envoltorio });
    // Sin mundo: no se sabe.
    expect(result.current).toBeNull();
    // Llega el mundo: la escalera entera.
    await act(async () => {
      qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
      await new Promise((r) => setTimeout(r, 20));
    });
    const r1 = result.current;
    expect(r1).not.toBeNull();
    expect(r1).toContain("adm1");
    // Jerarquía nueva con los mismos peldaños: la misma referencia.
    act(() => useAppStore.setState({ hierarchy: buildHierarchy(JERARQUIA_GRABADA) }));
    expect(result.current).toBe(r1);
    // Otro cambio del store: la misma.
    act(() => useAppStore.setState({ anioEje: 1999 }));
    expect(result.current).toBe(r1);
    // El mismo mundo en otro objeto: la misma.
    await act(async () => {
      qc.setQueryData(consultaJerarquiaMundo("es").queryKey, JSON.parse(JSON.stringify(MUNDO)));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(result.current).toBe(r1);
    expect(new Set(vistas.filter((v) => v !== null)).size).toBe(1);
  });
});
