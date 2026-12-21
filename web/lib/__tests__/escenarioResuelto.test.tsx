// Las otras dos piezas del punto único (fase 3, C1): `useEscenarioResuelto` (lo que el escenario
// activo le hace a una vista, igual para cualquier nivel) y `useCeldas` (las medidas que se
// miran). Lo que hacen por dentro (piezas movidas, contornos servidos, reasignaciones aplicadas)
// lo cubren `useMovidos.test.tsx` y `contornoEfectivo.test.ts` a través del punto único; aquí, lo
// que cada pieza decide por sí misma.

import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import type { VersionEscenario } from "@/lib/core/escenario";
import { SIN_MOVIDOS } from "@/lib/query/useMovidos";
import { useEscenarioResuelto, type OpcionesEscenario, type OperacionEscenario } from "@/lib/query/territorio/useEscenarioResuelto";
import { useCeldas } from "@/lib/query/territorio/useCeldas";
import type { HierarchyData, UbicacionFusionada } from "@/lib/types";
import { sembrarJerarquia } from "./_jerarquia";

// Un país con su escalera (la raíz, fase 3, C9b: la jerarquía sale de `/api/ubicaciones`).
const RAW: HierarchyData = {
  niveles: [
    { key: "pais", depth: 0, entityType: "pais", labelSing: "País", labelPlur: "Países" },
    { key: "1", depth: 1, entityType: "1", labelSing: "Región", labelPlur: "Regiones" },
    { key: "2", depth: 2, entityType: "2", labelSing: "Comarca", labelPlur: "Comarcas" },
  ],
  edges: [
    { hijoCodigo: "A", hijoNivel: "1", padreCodigo: "P", padreNivel: "pais" },
    { hijoCodigo: "B1", hijoNivel: "2", padreCodigo: "A", padreNivel: "1" },
  ],
  raiz: { codigo: "P", nombre: "País", nivel: "pais" },
};

const VERSION = { id: "v1", label: "Una versión" } as VersionEscenario;
const FUSION: UbicacionFusionada = { id: "f1", label: "Juntas", color: "#000", nivel: "2", codigos: ["B1", "B2"] };

let qc: QueryClient;
let pedidas: string[];
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

beforeEach(() => {
  pedidas = [];
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    pedidas.push(url);
    return Promise.reject(new Error("sin red en el test"));
  }));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useAppStore.setState({ reasignaciones: [], virtuales: [], anioVigente: null, dato: DATO_INICIAL });
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});

/** La operación que registra el dominio (la simulación electoral, fase 5, P7b): aquí, una que marca las filas. */
const OPERACION: OperacionEscenario = { sobreFilas: (filas) => filas.map((f) => ({ ...f, operada: true })) };

function opciones(o: Partial<OpcionesEscenario> = {}): OpcionesEscenario {
  return {
    eleccionId: "e-test",
    cartografia: { fuente: null, asOf: null },
    pendiente: false,
    conResultados: false,
    ediciones: { activeVersion: VERSION, versionsById: new Map([["v1", VERSION]]), operacion: OPERACION },
    fusiones: [FUSION],
    fusionesVisibles: true,
    ...o,
  };
}

describe("useEscenarioResuelto", () => {
  it("sin escenario: nada movido, nada servido, ninguna reasignación, y no pide piezas ni contornos", () => {
    sembrarJerarquia(qc, RAW);
    const { result } = renderHook(() => useEscenarioResuelto(opciones()), { wrapper });
    expect(result.current.movidos).toBe(SIN_MOVIDOS);
    expect(result.current.servidas.size).toBe(0);
    expect(result.current.reasignacionesAplicadas).toEqual([]);
    expect(result.current.reasignacionesPendientes.size).toBe(0);
    expect(result.current.hierarchy.parentLevel("2")).toBe("1");
    expect(result.current.esperando).toBe(false);
    expect(pedidas.filter((u) => /^\/api\/(geom|results)/.test(u))).toEqual([]);
  });

  it("las ediciones son las que resuelve el dominio, salvo mientras el arranque no ha aplicado la vista", () => {
    sembrarJerarquia(qc, RAW);
    const listo = renderHook(() => useEscenarioResuelto(opciones()), { wrapper });
    expect(listo.result.current.activeVersion).toBe(VERSION);
    expect(listo.result.current.versionsById.get("v1")).toBe(VERSION);
    // La operación del dominio llega a todos los lectores por aquí, tal cual la registró.
    expect(listo.result.current.operacion).toBe(OPERACION);
    const pendiente = renderHook(() => useEscenarioResuelto(opciones({ pendiente: true })), { wrapper });
    expect(pendiente.result.current.activeVersion).toBeNull();
    expect(pendiente.result.current.operacion).toBeNull();
    expect(pendiente.result.current.esperando).toBe(true);
  });

  it("espera mientras la jerarquía no ha llegado", async () => {
    const { result } = renderHook(() => useEscenarioResuelto(opciones()), { wrapper });
    expect(result.current.esperando).toBe(true);
    act(() => {
      sembrarJerarquia(qc, RAW);
    });
    await waitFor(() => expect(result.current.esperando).toBe(false));
  });

  it("las fusiones solo si se ven; sin ninguna, la misma lista vacía", () => {
    sembrarJerarquia(qc, RAW);
    const vistas = renderHook(() => useEscenarioResuelto(opciones()), { wrapper });
    expect(vistas.result.current.fusiones).toEqual([FUSION]);
    const ocultas = renderHook(() => useEscenarioResuelto(opciones({ fusionesVisibles: false })), { wrapper });
    const ninguna = renderHook(() => useEscenarioResuelto(opciones({ fusiones: [] })), { wrapper });
    expect(ocultas.result.current.fusiones).toEqual([]);
    expect(ninguna.result.current.fusiones).toBe(ocultas.result.current.fusiones);
  });

  it("el resultado es estable entre renders si nada cambia", () => {
    sembrarJerarquia(qc, RAW);
    const o = opciones();
    const { result, rerender } = renderHook(() => useEscenarioResuelto(o), { wrapper });
    const antes = result.current;
    rerender();
    expect(result.current).toBe(antes);
  });
});

describe("useCeldas", () => {
  it("las medidas de la vista: la del dato, con su expresión, estables por contenido", () => {
    const pib = { kind: "indicador", codigo: "pib" } as const;
    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: pib, dimensiones: { normalizacion: "per_capita" } } });
    const { result, rerender } = renderHook(() => useCeldas({ fuente: null }), { wrapper });
    const antes = result.current.medidas;
    expect(antes.map((m) => m.medida)).toEqual([{ ...pib, dimensiones: { normalizacion: "per_capita" } }]);
    act(() => {
      useAppStore.setState({ dato: { ...useAppStore.getState().dato, metrica: { ...pib } } });
    });
    rerender();
    expect(result.current.medidas).toBe(antes);
  });

  it("sin dato, ninguna; una medida que la cartografía no admite, tampoco", () => {
    const sinDato = renderHook(() => useCeldas({ fuente: null }), { wrapper });
    expect(sinDato.result.current.medidas).toEqual([]);
    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "resultado" } } });
    const hoy = renderHook(() => useCeldas({ fuente: null }), { wrapper });
    expect(hoy.result.current.medidas.map((m) => m.clave)).toHaveLength(1);
    const historica = renderHook(() => useCeldas({ fuente: "openhistoricalmap" }), { wrapper });
    expect(historica.result.current.medidas).toEqual([]);
  });
});
