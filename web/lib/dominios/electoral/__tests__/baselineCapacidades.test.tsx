/**
 * La base de la simulación se pide según las CAPACIDADES de la elección activa, no según el nivel de la
 * vista (ELL-104, fase 2, E17): con una elección que se simula (el Congreso) se pide, y con una que no (el
 * Bundestag) no, aunque la vista esté en provincias españolas (un enlace viejo). Mientras no se conoce la
 * fila de la elección activa, se pide, como siempre. Desde P7b (fase 5) la base son las filas de las
 * circunscripciones (la misma consulta que el mapa, `consultaResultadosPorClave` del nivel de la base de la
 * raíz), no `/api/simulador-baseline`: lo que se mira es si se piden resultados de la elección. El hook en
 * aislamiento, con la red doblada.
 */
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { useBaseSimulacion } from "@/lib/dominios/electoral/useSimulacion";
import type { Eleccion } from "@/lib/types";
import { instalarRedDoble, trasCalma } from "@/lib/__tests__/_redDoble";

const ES: Eleccion = {
  id: "generales-2023-07-23", tipo: "generales", fecha: "2023-07-23", denominacion: "Generales 2023",
  jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1, escanos_totales: 350, tiers: [1], pais_iso3: "ESP",
  sistema: "lista_pr", camara: "Congreso de los Diputados",
  // Con su regla de la BD (156): sin catálogo, una elección se simula si declara una regla que el motor
  // sabe aplicar (fase 5, P5).
  regla: { metodo: "dhondt", umbral_pct: 0.03, umbral_ambito: "circunscripcion", magnitud_origen: "fichero" },
};
const DE: Eleccion = {
  id: "de-bundestag-2025-02-23", tipo: "generales", fecha: "2025-02-23", denominacion: "Bundestag 2025",
  jurisdiccion_id: "DE-BT", pais: "DE", vueltas: 1, escanos_totales: 630, tiers: [1, 2], pais_iso3: "DEU",
  sistema: "mmp", camara: "Bundestag",
};

const INICIAL = useAppStore.getState();

afterEach(() => {
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
});

/** Lo que pide `useBaseSimulacion()` con este estado, de los resultados de la elección `e`. */
async function pedidas(estado: Partial<ReturnType<typeof useAppStore.getState>>, e: Eleccion): Promise<string[]> {
  useAppStore.setState(estado);
  const red = instalarRedDoble();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  const { unmount } = renderHook(() => useBaseSimulacion(), { wrapper });
  await trasCalma(qc);
  unmount();
  qc.clear();
  // Desde P11 el resultado solo va por `/api/datos` (con la fecha de la elección; la lista de elecciones,
  // del catálogo electoral que sirve el doble) y `/api/simulador-baseline` ya no existe.
  return red.pedidas().filter((u) => (u.startsWith("/api/datos") && u.includes(`t=${e.fecha}`)) || u.includes("simulador-baseline"));
}

describe("la base de la simulación, por capacidades de la elección", () => {
  it("una elección que se simula la pide (sus filas, no la ruta vieja), aunque la vista esté por circunscripciones", async () => {
    const p = await pedidas({ eleccionId: ES.id, eleccionActiva: ES, nivel: "circunscripcion" }, ES);
    expect(p.length).toBeGreaterThan(0);
    expect(p.filter((u) => u.includes("simulador-baseline"))).toEqual([]);
  });

  it("una que no se simula no la pide, aunque la vista esté en provincias", async () => {
    expect(await pedidas({ eleccionId: DE.id, eleccionActiva: DE, nivel: "provincia" }, DE)).toEqual([]);
  });

  it("sin conocer aún la fila de la activa, se pide (la de otra elección no cuenta)", async () => {
    expect((await pedidas({ eleccionId: ES.id, eleccionActiva: null, nivel: "provincia" }, ES)).length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
    expect((await pedidas({ eleccionId: ES.id, eleccionActiva: DE, nivel: "provincia" }, ES)).length).toBeGreaterThan(0);
  });
});
