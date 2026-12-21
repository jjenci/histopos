// Fase 3, C6b: las ubicaciones inferiores de la raíz (sus comunidades) se componen de las filas de la
// base que conoce la vista (`filasNivel` de su nivel, las provincias) por la jerarquía, sin la capa
// provincial del dato que antes se pedía siempre; y las de una comunidad son esas mismas filas. Con la
// jerarquía cargada como en la app y un resultado electoral sintético por provincia.

import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { useUbicacionesInferiores } from "@/lib/query/useUbicacionesInferiores";
import { esResultado, type ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { CLAVE_COMUNIDAD, CLAVE_PAIS, CLAVE_PROVINCIA } from "./_paisesPorClave";
import { plana } from "@/lib/__tests__/_bloque";

const pedidas: string[] = [];
vi.stubGlobal("fetch", vi.fn(async (u: string) => {
  pedidas.push(u);
  return new Response(JSON.stringify({ items: [] }), { status: 200 });
}));

const CYL = CLAVE_COMUNIDAD["07"];
const RIOJA = CLAVE_COMUNIDAD["17"];
const voto = (sigla: string, votos: number, escanos: number) => ({ sigla, color: "#000", votos, pct: 0, escanos });
const prov = (ine: keyof typeof CLAVE_PROVINCIA, nombre: string, a: number, b: number, ea: number, eb: number): ResultadoAmbito =>
  conBloque({
    id: 1, clave: CLAVE_PROVINCIA[ine], nombre, escanos_circunscripcion: ea + eb,
    partidos: [voto("A", a, ea), voto("B", b, eb)], ganador: voto(a >= b ? "A" : "B", Math.max(a, b), Math.max(ea, eb)),
    participacion: { censo: (a + b) * 2, votantes: a + b, validos: a + b, blancos: 0, nulos: 0, pct: 0.5 },
  } as unknown as ResultadoPlano) as ResultadoAmbito;
// Burgos y León (Castilla y León) y La Rioja.
const BASE = [prov("09", "Burgos", 100, 50, 3, 1), prov("24", "León", 80, 70, 2, 2), prov("26", "La Rioja", 40, 60, 1, 3)];

vi.mock("@/lib/query/useHierarchy", async () => {
  const { JERARQUIA_COMPUESTA } = await import("./_nivelesCargados");
  const { SIN_AFECTADOS } = await import("@/lib/core/reasignacion");
  return { useHierarchy: () => ({ hierarchy: JERARQUIA_COMPUESTA, base: JERARQUIA_COMPUESTA, afectados: SIN_AFECTADOS }) };
});
vi.mock("@/lib/query/territorio/useUnidadesDeLaRaiz", () => ({
  useUnidadesDeLaRaiz: () => ({
    nivel: "ccaa",
    nombreDe: (c: string) => (c === CYL ? "Castilla y León" : c === RIOJA ? "La Rioja" : undefined),
  }),
}));
vi.mock("@/lib/query/useTerritoryData", () => ({
  useTerritoryData: () => ({ filasNivel: (n: string) => (n === "provincia" ? BASE : []), extensiones: {} }),
}));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({
    metrica: null, loading: false,
    enriquecerPiezas: <T,>(xs: T[]) => xs, enriquecerOtro: <T,>(xs: T[]) => xs,
  }),
}));
vi.mock("@/lib/dominios/electoral/useResultadoActivo", () => ({ useResultadoActivo: () => true }));
vi.mock("@/lib/dominios/electoral/useEscenarioEfectivo", () => ({
  useEscenarioEfectivo: () => ({ activeVersion: null, versionsById: new Map(), operacion: null }),
}));

const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
const votos = (f: unknown, sigla: string) => (esResultado(f as never) ? plana((f as ResultadoAmbito)).partidos.find((p) => p.sigla === sigla)?.votos : undefined);

describe("ubicaciones inferiores sobre las filas de la base (fase 3, C6b)", () => {
  it("las comunidades de la raíz (por su clave, C9a) se componen de sus provincias por la jerarquía, sin pedir nada", async () => {
    const { result } = renderHook(() => useUbicacionesInferiores({ nivel: "pais", codigo: CLAVE_PAIS.ESP }), { wrapper });
    await waitFor(() => expect(result.current.hijos.length).toBeGreaterThan(0));
    expect(result.current.nivelHijos).toBe("ccaa");
    const porNombre = new Map(result.current.hijos.map((h) => [h.nombre, h]));
    expect([...porNombre.keys()].sort()).toEqual(["Castilla y León", "La Rioja"]);
    expect(votos(porNombre.get("Castilla y León"), "A")).toBe(180);
    expect(votos(porNombre.get("Castilla y León"), "B")).toBe(120);
    expect(votos(porNombre.get("La Rioja"), "B")).toBe(60);
    expect(pedidas.filter((u) => u.includes("/api/results") || u.includes("nivel=provincia"))).toEqual([]);
  });

  it("las provincias de una comunidad son las filas de la base que cuelgan de ella", async () => {
    const { result } = renderHook(() => useUbicacionesInferiores({ nivel: "ccaa", codigo: CYL }), { wrapper });
    await waitFor(() => expect(result.current.hijos.length).toBeGreaterThan(0));
    expect(result.current.nivelHijos).toBe("provincia");
    expect(result.current.hijos.map((h) => h.nombre).sort()).toEqual(["Burgos", "León"]);
  });
});
