// `useProxyReasignacion`: qué se pide para aproximar lo que sale de la raíz. «España
// intacta»: sin piezas que salgan (o sin proxy declarado) no se pide NADA; con Cataluña
// fuera, exactamente dos peticiones a Eurostat (el nivel de la pieza y el país).

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aniosDelProxy, useProxyReasignacion, type EntradaProxyReasignacion } from "@/lib/query/useProxyReasignacion";
import { proxyParaReasignacion } from "@/lib/core/proxiesReasignacion";
import type { IndicadorDisponible } from "@/lib/types";

const DIMS = { normalizacion: "total", conversion: "ninguna", precios: "corrientes", moneda: "EUR" };
const CATALOGO = {
  indicadores: [{
    codigo: "pib", nombre: "PIB", unidad: null, variantes: [], fuentes: [],
    expresiones: [{ clave: "exp-eur", label: "", dimensiones: DIMS, unidad: "MEUR", niveles: [] }],
    cobertura: [
      { sourceId: "eurostat_dissemination", dataset: "x", estado: "vigente", nivel: "ccaa", variante: "", expresion: "exp-eur", rangos: [[2000, 2024]], orden: 0 },
      { sourceId: "otra", dataset: "y", estado: "vigente", nivel: "ccaa", variante: "", expresion: "exp-eur", rangos: [[2025, 2030]], orden: 1 },
    ],
  }] as unknown as IndicadorDisponible[],
  vocabulario: [],
};

let qc: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
const urls = () => vi.mocked(fetch).mock.calls.map(([u]) => String(u));

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const nivel = new URL(u, "http://x").searchParams.get("nivel");
    // Con `entidad=1`, cada fila con su entidad (como las sirve el servidor).
    const entidad = new URL(u, "http://x").searchParams.get("entidad") === "1";
    const items = nivel === "ccaa"
      ? [
          { clave: "09", valor: 213, ...(entidad ? { entidad_id: 283089 } : {}) },
          { clave: "13", valor: 221, ...(entidad ? { entidad_id: 283081 } : {}) },
        ]
      : [{ clave: "ESP", valor: 1122 }, { clave: "FRA", valor: 2318 }];
    return new Response(JSON.stringify({ items, licencia: null }), { status: 200 });
  }));
});
afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});

const BASE: EntradaProxyReasignacion = {
  // El país de origen por su clave del mapa (C3) y por su ISO-3, el que conocen los proxies.
  clave: "pib", periodo: "2026", piezas: [{ nivel: "ccaa", codigo: "09" }], origen: "id:281531", origenPais: "ESP",
  // El nivel del país de origen (el de la raíz) y el de los nombres (fase 3, C6b; IND-44): los dice
  // la jerarquía, no el hook.
  nivelOrigen: "pais", nivelNombres: "ccaa", activo: true,
  nombres: [{ codigo: "09", nombre: "Cataluña" }],
};
const usar = (e: Partial<EntradaProxyReasignacion>) => renderHook(() => useProxyReasignacion({ ...BASE, ...e }), { wrapper });

describe("useProxyReasignacion", () => {
  it.each([
    ["sin piezas que salgan", { piezas: [] }],
    ["con el autocompletado apagado o en el electoral", { activo: false }],
    ["con un intensivo", { clave: "pib#conversion=mercado,moneda=USD,normalizacion=per_capita,precios=corrientes" }],
    ["con un indicador sin proxy", { clave: "renta" }],
    ["con un origen que el proxy no cubre", { origen: "id:281571", origenPais: "FRA" }],
    ["sin año", { periodo: null }],
  ])("%s: null y ninguna petición", async (_n, e) => {
    qc.setQueryData(["indicadores", "catalogo"], CATALOGO);
    const { result } = usar(e);
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current).toBeNull();
    expect(urls()).toEqual([]);
  });

  it("Cataluña fuera en 2026: el proxy de 2024 (cercano:3), exactamente dos peticiones a Eurostat", async () => {
    qc.setQueryData(["indicadores", "catalogo"], CATALOGO);
    const { result } = usar({});
    await waitFor(() => expect(result.current).not.toBeNull());
    const pedidas = urls();
    expect(pedidas).toHaveLength(2);
    for (const u of pedidas) {
      const p = new URL(u, "http://x").searchParams;
      expect(p.get("fuente")).toBe("eurostat_dissemination");
      expect(p.get("periodo")).toBe("2024");
      expect(p.get("indicador")).toBe("pib");
      expect(JSON.parse(p.get("dim")!)).toEqual(DIMS);
      expect(p.has("completar")).toBe(false);
    }
    expect(pedidas.map((u) => new URL(u, "http://x").searchParams.get("nivel")).sort()).toEqual(["ccaa", "pais"]);
    const r = result.current!;
    // La cuota va al origen con su clave del mapa: con ella se nombran sus items.
    expect(r.cuotas.get("ccaa:09")).toEqual({ cuota: 0.18984, origen: "id:281531" });
    expect(r.proxy).toMatchObject({ rotulo: "PIB regional de 2024 (Eurostat)", anio: 2024, licencia: null });
    expect(r.credito).toMatchObject({ nivel: "ccaa", periodo: "2024", fuente: "eurostat_dissemination" });
    expect(r.nombreDe({ nivel: "ccaa", codigo: "09" })).toBe("Cataluña");
  });

  it("una comunidad por su clave (fase 3, C5a): el proxy de su nivel se pide por entidad y casa con ella", async () => {
    qc.setQueryData(["indicadores", "catalogo"], CATALOGO);
    const { result } = usar({ piezas: [{ nivel: "ccaa", codigo: "id:283089" }] });
    await waitFor(() => expect(result.current).not.toBeNull());
    const porNivel = new Map(urls().map((u) => {
      const p = new URL(u, "http://x").searchParams;
      return [p.get("nivel"), p.get("entidad")] as const;
    }));
    // La comunidad, por entidad; el país, por su ISO-3, como antes.
    expect(porNivel.get("ccaa")).toBe("1");
    expect(porNivel.get("pais")).toBeNull();
    expect(result.current!.cuotas.get("ccaa:id:283089")).toEqual({ cuota: 0.18984, origen: "id:281531" });
  });

  it("fuera de la tolerancia del proxy (2030 → a 6 años de 2024): ninguna petición de valores", async () => {
    qc.setQueryData(["indicadores", "catalogo"], CATALOGO);
    const { result } = usar({ periodo: "2030" });
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current).toBeNull();
    expect(urls()).toEqual([]);
  });
});

describe("aniosDelProxy", () => {
  const proxy = proxyParaReasignacion("pib")!;
  it("los años de la cobertura de ESA fuente, nivel y expresión", () => {
    const anios = aniosDelProxy(CATALOGO.indicadores, proxy, "ccaa", 2020);
    expect(Math.min(...anios)).toBe(2000);
    expect(Math.max(...anios)).toBe(2024);
  });
  it("sin catálogo o sin cobertura, el propio año", () => {
    expect(aniosDelProxy(undefined, proxy, "ccaa", 2020)).toEqual([2020]);
    expect(aniosDelProxy(CATALOGO.indicadores, proxy, "provincia", 2020)).toEqual([2020]);
  });
});
