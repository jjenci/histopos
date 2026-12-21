// Si la jerarquía falla, el dato se sigue pidiendo (fase 3, C3, ronda 1): un nivel con nombre se
// pide tal cual, como antes de C3, en vez de esperar para siempre a una jerarquía que no llegará.
// Mientras la jerarquía viaja, no se pide (se pediría dos veces: sin y con la entidad). Desde C9b la
// jerarquía sale de `/api/ubicaciones`, y desde C9c un fallo pasajero (5xx, red) se reintenta antes de
// darla por caída: aquí cae con un 404, que no se reintenta.

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { nivelDelDato, useNivelDelDato } from "@/lib/query/useIndicadorData";

afterEach(() => vi.unstubAllGlobals());

function montar(respuesta: () => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(respuesta));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return renderHook(() => useNivelDelDato("pais"), { wrapper });
}

describe("el nivel del dato sin la jerarquía", () => {
  it("pura: esperando, nada; con la jerarquía caída, el nivel tal cual y sin entidad", () => {
    const vacia = buildHierarchy(undefined);
    expect(nivelDelDato("pais", vacia)).toEqual({ nivel: null, porEntidad: false });
    expect(nivelDelDato("pais", vacia, true)).toEqual({ nivel: "pais", porEntidad: false });
    expect(nivelDelDato("provincia", vacia, true)).toEqual({ nivel: "provincia", porEntidad: false });
  });

  it("con la jerarquía caída (un 404), el dato de los países se pide por su nivel", async () => {
    const { result } = montar(async () => new Response("{}", { status: 404 }));
    await waitFor(() => expect(result.current).toEqual({ nivel: "pais", porEntidad: false }));
  });

  it("mientras la jerarquía no contesta, no se pide", async () => {
    const { result } = montar(() => new Promise<Response>(() => {}));
    await new Promise((r) => setTimeout(r, 30));
    expect(result.current).toEqual({ nivel: null, porEntidad: false });
  });
});
