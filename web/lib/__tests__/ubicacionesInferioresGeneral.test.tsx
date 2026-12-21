// Fase 3, C12b (NIV-45, NIV-65): las ubicaciones inferiores por el camino general. QUIÉNES son, de
// `/api/ubicaciones` de la enfocada (sus hijas en la BD, sin geometría), para cualquier país: Francia
// desde el mapa mundial se desglosa en sus regiones, con la etiqueta de su cartografía. Con un
// indicador no se pide `/api/geom` ni `/api/results`; mirando una elección, los resultados de las hijas
// que se piden por padre (los municipios de una provincia) son su dato. Con la jerarquía compuesta
// como en la app (el mundo con sus niveles servidos genéricos).

import { readFileSync } from "node:fs";
import path from "node:path";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUbicacionesInferiores } from "@/lib/query/useUbicacionesInferiores";
import { esResultado } from "@/lib/dominios/electoral/tipos";
import { CLAVE_MUNICIPIO, CLAVE_PAIS, CLAVE_PROVINCIA } from "./_paisesPorClave";
import { puenteResultados } from "@/lib/dominios/electoral/__tests__/_celdasDeResultados";
import { plana } from "@/lib/__tests__/_bloque";

const estado = vi.hoisted(() => ({ resultado: false }));
const pedidas: string[] = [];

const FRANCIA = CLAVE_PAIS.FRA;
const BURGOS = CLAVE_PROVINCIA["09"];
const ABAJAS = CLAVE_MUNICIPIO["09001"];
const BURGOS_M = CLAVE_MUNICIPIO["09059"];
const RAIZ_ES = CLAVE_PAIS.ESP;
const DE_ESPANA = JSON.parse(
  readFileSync(path.join(__dirname, "fixtures", "api", "ubicaciones__ambito=id_281531.json"), "utf8"),
);
const DE_FRANCIA = JSON.parse(
  readFileSync(path.join(__dirname, "fixtures", "api", "ubicaciones__ambito=id_281571.json"), "utf8"),
);
const muni = (clave: string, nombre: string, codigo: string) => ({
  clave, nombre, codigo, esquema: "ine_municipio", padre: BURGOS, nHijos: 1, profundidad: 3,
});
const DE_BURGOS = {
  ambito: { clave: BURGOS, nombre: "Burgos", codigo: "09", esquema: "ine_provincia", clase: "division", profundidad: 2, padre: null, bbox: null },
  cartografia: { id: "ign_es", conFecha: false },
  niveles: [{ clave: "3", etiqueta: "Municipio", etiquetaPlural: "Municipios", nUnidades: 2, conFrontera: true, nivelDato: "municipio" }],
  ubicaciones: [muni(ABAJAS, "Abajas", "09001"), muni(BURGOS_M, "Burgos", "09059")],
};
const voto = (sigla: string, votos: number) => ({ sigla, color: "#000", votos, pct: 0, escanos: 0 });
const resultadoDe = (clave: string, nombre: string, votos: number) => ({
  id: 1, clave: clave, nombre, escanos_circunscripcion: 0, partidos: [voto("A", votos)], ganador: voto("A", votos),
  participacion: { censo: votos * 2, votantes: votos, validos: votos, blancos: 0, nulos: 0, pct: 0.5 },
});

vi.stubGlobal("fetch", vi.fn(async (u: string) => {
  const url = new URL(u, "http://doble");
  pedidas.push(`${url.pathname}${decodeURIComponent(url.search)}`);
  const ambito = url.searchParams.get("ambito");
  if (url.pathname === "/api/ubicaciones" && ambito === FRANCIA) return new Response(JSON.stringify(DE_FRANCIA), { status: 200 });
  if (url.pathname === "/api/ubicaciones" && ambito === BURGOS) return new Response(JSON.stringify(DE_BURGOS), { status: 200 });
  // La raíz de la elección (su cartografía y sus niveles), grabada: el resultado la necesita para preguntar.
  if (url.pathname === "/api/ubicaciones" && ambito === RAIZ_ES && !url.searchParams.get("nivel")) {
    return new Response(JSON.stringify(DE_ESPANA), { status: 200 });
  }
  // El resultado, por `/api/datos` (fase 5, P11: sin `/api/results`; la lista de elecciones, del catálogo),
  // desde las filas de antes: con su entidad, la que re-clava el cliente.
  const puente = puenteResultados(url, () => ({
    items: [resultadoDe("09001", "Abajas", 10), resultadoDe("09059", "Burgos", 900)].map((it, i) => ({
      ...it, entidad_id: Number([ABAJAS, BURGOS_M][i].slice(3)),
    })),
  }));
  if (puente !== undefined) return new Response(JSON.stringify(puente), { status: 200 });
  return new Response(JSON.stringify({ items: [] }), { status: 200 });
}));

vi.mock("@/lib/query/useHierarchy", async () => {
  const { JERARQUIA_COMPUESTA } = await import("./_nivelesCargados");
  const { SIN_AFECTADOS } = await import("@/lib/core/reasignacion");
  return { useHierarchy: () => ({ hierarchy: JERARQUIA_COMPUESTA, base: JERARQUIA_COMPUESTA, afectados: SIN_AFECTADOS }) };
});
vi.mock("@/lib/query/territorio/useUnidadesDeLaRaiz", () => ({
  useUnidadesDeLaRaiz: () => ({ nivel: "ccaa", nombreDe: () => undefined }),
}));
vi.mock("@/lib/query/useTerritoryData", () => ({
  useTerritoryData: () => ({ filasNivel: () => [], extensiones: {} }),
}));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({
    metrica: null, loading: false,
    enriquecerPiezas: <T,>(xs: T[]) => xs, enriquecerOtro: <T,>(xs: T[]) => xs,
  }),
}));
vi.mock("@/lib/dominios/electoral/useResultadoActivo", () => ({ useResultadoActivo: () => estado.resultado }));
vi.mock("@/lib/dominios/electoral/useEscenarioEfectivo", () => ({
  useEscenarioEfectivo: () => ({ activeVersion: null, versionsById: new Map(), operacion: null }),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

beforeEach(() => {
  pedidas.length = 0;
  estado.resultado = false;
});

describe("ubicaciones inferiores por el camino general (fase 3, C12b)", () => {
  it("Francia desde el mapa mundial: sus regiones, de su `/api/ubicaciones`, con la etiqueta de su cartografía (NIV-45)", async () => {
    const { result } = renderHook(() => useUbicacionesInferiores({ nivel: "pais", codigo: FRANCIA }), { wrapper });
    await waitFor(() => expect(result.current.hijos.length).toBe(13));
    expect(result.current.nivelHijos).toBe("1");
    expect(result.current.etiquetaHijos).toBe("Regiones");
    expect(result.current.hijos.map((h) => h.nombre)).toContain("Île-de-France");
    // Sin geometría ni resultados: solo la enfocada en `/api/ubicaciones`.
    expect(pedidas.filter((u) => u.startsWith("/api/geom") || u.startsWith("/api/results"))).toEqual([]);
    expect(pedidas).toContain(`/api/ubicaciones?ambito=${FRANCIA}`);
  });

  it("los municipios de una provincia con un indicador: de `/api/ubicaciones`, sin `/api/geom` ni `/api/results` (NIV-65)", async () => {
    const { result } = renderHook(() => useUbicacionesInferiores({ nivel: "provincia", codigo: BURGOS }), { wrapper });
    await waitFor(() => expect(result.current.hijos.length).toBe(2));
    expect(result.current.nivelHijos).toBe("municipio");
    expect(result.current.hijos.map((h) => h.clave).sort()).toEqual([ABAJAS, BURGOS_M].sort());
    // Con su código para mostrar (el INE), como los de su geometría.
    expect(result.current.hijos.find((h) => h.clave === BURGOS_M)?.codigoMostrar).toEqual({ esquema: "ine_municipio", codigo: "09059" });
    expect(pedidas.filter((u) => u.startsWith("/api/geom") || u.startsWith("/api/results"))).toEqual([]);
  });

  it("mirando una elección: el resultado de cada municipio, de `/api/datos` de la provincia (el dato del dominio electoral)", async () => {
    estado.resultado = true;
    const { result } = renderHook(() => useUbicacionesInferiores({ nivel: "provincia", codigo: BURGOS }), { wrapper });
    await waitFor(() => expect(result.current.hijos.filter((h) => esResultado(h)).length).toBe(2));
    const burgos = result.current.hijos.find((h) => h.clave === BURGOS_M);
    expect(esResultado(burgos!) && plana(burgos!).partidos[0].votos).toBe(900);
    expect(pedidas.some((u) => u.startsWith("/api/datos") && u.includes("nivel=municipio"))).toBe(true);
    expect(pedidas.filter((u) => u.startsWith("/api/geom"))).toEqual([]);
  });

  it("una sección no tiene inferiores y no se pide nada", async () => {
    const { result } = renderHook(() => useUbicacionesInferiores({ nivel: "seccion", codigo: "id:298610" }), { wrapper });
    expect(result.current.nivelHijos).toBeNull();
    expect(result.current.hijos).toEqual([]);
    expect(pedidas).toEqual([]);
  });
});
