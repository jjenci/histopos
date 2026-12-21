// Los hooks de la sección Escenarios y del menú de vistas escriben el `tipo` de la fila
// (`analysis.escenario.tipo`, migración 165; generalización fase 2, E19): un escenario creado
// desde la sección es `escenario` y una vista guardada es `vista`. Si el cliente mandara el que
// no es, la fila caería en la otra lista (`GET /api/escenarios?tipo=`).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEscenarios } from "@/lib/query/useEscenarios";
import { useVistasGuardadas } from "@/lib/query/useVistasGuardadas";
import { vistaSistema } from "@/lib/core/vistasSistema";
import { SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";

type Llamada = { url: string; init?: RequestInit };
let llamadas: Llamada[] = [];

beforeEach(() => {
  llamadas = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      llamadas.push({ url, init });
      const cuerpo = init?.method === "POST" ? { id: "e1", nombre: "x", version_actual: 1 } : [];
      return { ok: true, status: 200, json: async () => cuerpo } as Response;
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function envoltorio() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Envoltorio({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };
}

/** El cuerpo del único POST a `/api/escenarios`. */
function cuerpoDelAlta(): Record<string, unknown> {
  const altas = llamadas.filter((l) => l.url === "/api/escenarios" && l.init?.method === "POST");
  expect(altas).toHaveLength(1);
  return JSON.parse(altas[0].init!.body as string);
}

describe("useEscenarios.create", () => {
  it("crea la fila con tipo escenario, y el nombre, la descripción y el payload tal cual", async () => {
    const { result } = renderHook(() => useEscenarios(), { wrapper: envoltorio() });
    const payload = { schema: SCHEMA_WORKSPACE, vista: { nivel: "ccaa" } };
    await act(async () => {
      await result.current.create.mutateAsync({ nombre: "Base 2023", descripcion: "notas", payload });
    });
    expect(cuerpoDelAlta()).toEqual({ nombre: "Base 2023", descripcion: "notas", payload, tipo: "escenario" });
  });

  it("la lista que pide es la de escenarios", async () => {
    renderHook(() => useEscenarios(), { wrapper: envoltorio() });
    await waitFor(() => expect(llamadas.map((l) => l.url)).toContain("/api/escenarios?tipo=escenario"));
  });
});

describe("useVistasGuardadas.guardar", () => {
  it("crea la fila con tipo vista, sin descripción, y el payload de la vista con el schema actual", async () => {
    const { result } = renderHook(() => useVistasGuardadas(), { wrapper: envoltorio() });
    await act(async () => {
      await result.current.guardar.mutateAsync({ nombre: "Mi mapa", paquete: vistaSistema("economica")! });
    });
    const cuerpo = cuerpoDelAlta();
    expect(cuerpo).toMatchObject({
      nombre: "Mi mapa",
      tipo: "vista",
      payload: { schema: SCHEMA_WORKSPACE, vistaGuardada: { nombre: "Mi mapa" } },
    });
    expect(cuerpo).not.toHaveProperty("descripcion");
  });

  it("la lista que pide es la de vistas", async () => {
    renderHook(() => useVistasGuardadas(), { wrapper: envoltorio() });
    await waitFor(() => expect(llamadas.map((l) => l.url)).toContain("/api/escenarios?tipo=vista"));
  });
});
