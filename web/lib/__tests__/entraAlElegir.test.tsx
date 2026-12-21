// Elegir una unidad en un peldaño de la ficha «Ámbito»: se entra en ella o solo se selecciona (fase 3,
// C12a, con la regla de C12b). Se entra si `/api/ubicaciones` le da niveles con unidades (Gibraltar no
// tiene ninguno: se selecciona, ronda 1) y, en un mapa con fecha, si valen en ese año: en el de 1900,
// España se selecciona (el servidor le da las comunidades de hoy, del IGN y sin fecha), como el «ver …»
// del Inspector, con la misma petición.
import { cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";

const ESPANA = "id:281531";
/** Una entidad del mapa histórico con divisiones propias en 1900 (de OpenHistoricalMap, con fecha). */
const CON_DIVISIONES = "id:900001";
/** Una que el servidor no sabe responder. */
const SIN_RESPUESTA = "id:900002";
/** Un territorio sin divisiones: la jerarquía le da el nivel 1 del mundo, el servidor ninguno. */
const GIBRALTAR = "id:281532";

vi.mock("@/lib/query/useHierarchy", () => ({
  useHierarchy: () => ({
    hierarchy: {
      raiz: { codigo: ESPANA, nombre: "España", nivel: "pais" },
      childLevel: (nivel: string, codigo?: string | null) =>
        nivel !== "pais" ? null : codigo === ESPANA ? "ccaa" : codigo ? "1" : null,
      esDescendiente: () => false,
    },
  }),
}));

import { useEntraAlElegir } from "@/lib/query/territorio/usePasosAmbito";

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
      pedidas.push(`${u.pathname}${u.search}`);
      const ambito = u.searchParams.get("ambito");
      if (ambito === SIN_RESPUESTA) return new Response(JSON.stringify({ error: "no" }), { status: 404 });
      const cartografia =
        ambito === ESPANA || ambito === GIBRALTAR ? { id: "ign_es", conFecha: false } : { id: "openhistoricalmap", conFecha: true };
      const niveles = ambito === GIBRALTAR ? [] : [{ clave: "1", etiqueta: null, etiquetaPlural: null, nUnidades: 19, conFrontera: true }];
      return new Response(JSON.stringify({ ambito: { clave: ambito, nombre: "x" }, cartografia, niveles, ubicaciones: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
});
afterEach(() => {
  // Primero desmontar: cambiar el store con el hook montado lo volvería a pintar fuera de `act`.
  cleanup();
  vi.unstubAllGlobals();
  useAppStore.setState({ fuenteFronteras: null, asOf: null } as never);
});

const entra = () => renderHook(() => useEntraAlElegir(), { wrapper }).result.current;

describe("useEntraAlElegir", () => {
  it("sin fecha: se entra en lo que tiene niveles con unidades; un territorio sin divisiones se selecciona", async () => {
    useAppStore.setState({ fuenteFronteras: null, asOf: null } as never);
    expect(await entra()("pais", ESPANA)).toBe(true);
    expect(await entra()("pais", GIBRALTAR)).toBe(false);
    // Lo que no tiene nivel por debajo en la jerarquía no pregunta.
    expect(await entra()("ccaa", "id:281574")).toBe(false);
    // La misma petición que el Inspector de esa unidad (su cartografía: la de la raíz, o la del mapa).
    expect(pedidas).toEqual([
      `/api/ubicaciones?ambito=${encodeURIComponent(ESPANA)}`,
      `/api/ubicaciones?ambito=${encodeURIComponent(GIBRALTAR)}`,
    ]);
  });

  it("en el mapa de 1900: España se selecciona (sus niveles son los de hoy); una entidad con divisiones de ese año, se entra", async () => {
    useAppStore.setState({ fuenteFronteras: "openhistoricalmap", asOf: "1900" } as never);
    expect(await entra()("pais", ESPANA)).toBe(false);
    expect(await entra()("pais", CON_DIVISIONES)).toBe(true);
    // La misma petición que el Inspector: la unidad con la cartografía y el año del mapa.
    expect(pedidas).toEqual([
      `/api/ubicaciones?ambito=${encodeURIComponent(ESPANA)}&cartografia=openhistoricalmap&asOf=1900`,
      `/api/ubicaciones?ambito=${encodeURIComponent(CON_DIVISIONES)}&cartografia=openhistoricalmap&asOf=1900`,
    ]);
    // Lo que no tiene nivel por debajo no pregunta; lo que no responde, se selecciona.
    expect(await entra()("ccaa", "id:281574")).toBe(false);
    expect(await entra()("pais", SIN_RESPUESTA)).toBe(false);
    expect(pedidas).toHaveLength(3);
  });

  it("una fuente histórica sin un año válido no es una vista con fecha", async () => {
    useAppStore.setState({ fuenteFronteras: "openhistoricalmap", asOf: null } as never);
    expect(await entra()("pais", ESPANA)).toBe(true);
    // España, con la cartografía de la raíz (la suya), como su Inspector.
    expect(pedidas).toEqual([`/api/ubicaciones?ambito=${encodeURIComponent(ESPANA)}`]);
  });
});
