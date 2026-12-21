// Un 5xx no se toma por «no existe» (fase 7, R10). Con la BD cargada, las rutas contestan 503 con
// Retry-After (`lib/errorBd.ts`); las consultas que lo daban por respuesta enseñaban «no hay agente»
// o se quedaban sin opciones, como si la ubicación o el nivel no tuvieran nada. Ahora reintentan lo
// pasajero (`reintentarSiTransitorio`) y solo un 4xx es «no existe».

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { errorHttp, esRespuestaDefinitiva, reintentarSiTransitorio } from "@/lib/query/errorHttp";
import { consultaUnidadesDeNivel } from "@/lib/query/territorio/unidadesDeNivel";
import { useFuentesEntidad } from "@/lib/query/useFuentesEntidad";
import { t } from "@/lib/i18n";

const parametros = vi.hoisted(() => ({ qs: "nivel=municipio&codigo=28079" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(parametros.qs),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/explorador/ir",
}));

let qc: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

/** Un `fetch` que contesta `estados` en orden (el último se repite) y cuenta las llamadas. */
function fetchQueContesta(estados: number[], cuerpo: unknown) {
  let n = 0;
  const f = vi.fn(async () => {
    const status = estados[Math.min(n++, estados.length - 1)];
    return new Response(status === 200 ? JSON.stringify(cuerpo) : "{}", { status });
  });
  vi.stubGlobal("fetch", f);
  return f;
}

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  qc.clear();
});

describe("un 5xx no es «no existe» (R10)", () => {
  it("solo un 4xx es una respuesta definitiva; un 5xx y la red, no", () => {
    expect(esRespuestaDefinitiva(errorHttp(404))).toBe(true);
    expect(esRespuestaDefinitiva(errorHttp(413))).toBe(true);
    expect(esRespuestaDefinitiva(errorHttp(503))).toBe(false);
    expect(esRespuestaDefinitiva(new TypeError("Failed to fetch"))).toBe(false);
    expect(reintentarSiTransitorio(0, errorHttp(413))).toBe(false);
    expect(reintentarSiTransitorio(0, errorHttp(503))).toBe(true);
  });

  it("las unidades de un nivel: un 503 pasajero se reintenta y las opciones llegan", async () => {
    const f = fetchQueContesta([503, 200], { ubicaciones: [{ clave: "28079", nombre: "Madrid" }] });
    const { result } = renderHook(() => useQuery(consultaUnidadesDeNivel(null, 2, null, "es")), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(f).toHaveBeenCalledTimes(2);
    expect(result.current.data?.ubicaciones).toHaveLength(1);
  });

  it("las unidades de un nivel: un 413 (no cabe) no se reintenta", async () => {
    const f = fetchQueContesta([413], {});
    const { result } = renderHook(() => useQuery(consultaUnidadesDeNivel(null, 5, null, "es")), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("lo que dice cada fuente de una entidad: un 503 pasajero no acaba en «no se ha podido cargar»", async () => {
    const f = fetchQueContesta([503, 200], { fuentes: [{ interpretacion: "cliopatria" }] });
    const { result } = renderHook(() => useFuentesEntidad(7, "1500"), { wrapper });
    await waitFor(() => expect(result.current.fuentes).toHaveLength(1));
    expect(result.current.error).toBe(false);
    expect(f).toHaveBeenCalledTimes(2);
  });

  describe("el puente /explorador/ir", () => {
    async function pintar() {
      const { default: IrPage } = await import("@/app/(es)/explorador/ir/page");
      render(<IrPage />, { wrapper });
    }

    it("un 503 que no se pasa no dice «no hay agente», sino que no se ha podido buscar", async () => {
      const f = fetchQueContesta([503], {});
      await pintar();
      expect(await screen.findByText(t("explorar.ir.fallo"))).toBeTruthy();
      expect(screen.queryByText(t("explorar.ir.sinAgente"))).toBeNull();
      expect(f.mock.calls.length).toBeGreaterThan(1);
    });

    it("un 404 sí es «no hay agente», sin reintentos", async () => {
      const f = fetchQueContesta([404], {});
      await pintar();
      expect(await screen.findByText(t("explorar.ir.sinAgente"))).toBeTruthy();
      expect(f).toHaveBeenCalledTimes(1);
    });
  });
});
