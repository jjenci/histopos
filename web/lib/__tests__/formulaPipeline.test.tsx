// De extremo a extremo (informe 16, punto 8): una FÓRMULA con una edición del
// escenario en uno de sus operandos, por los mismos hooks que alimentan el mapa
// (`useDatoActivo().enriquecer` + `getMetricValue`), la Tabla (`useAmbitoSlice`) y
// las Series (`useSerieDato`). Las tres tienen que dar el valor ya editado: el orden
// observado → ediciones → fórmula queda fijado por construcción, y aquí se comprueba.

import { respuestaDatosDe, respuestaDeRango, urlViejaDeDatos } from "./_redDoble";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { useAmbitoSlice } from "@/lib/query/useSlice";
import { useSerieDato } from "@/lib/query/useSerieDato";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { TerritoryDataContext, type TerritoryData } from "@/lib/query/useTerritoryData";
import type { QueryMetric, VersionEscenario } from "@/lib/store/types";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import type { Formula } from "@/lib/core/formula";
import type { IndicadorDisponible } from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { conBloque } from "@/lib/__tests__/_bloque";

const PIB_PC: Formula = {
  id: "fxp",
  nombre: "PIB por habitante",
  raiz: {
    tipo: "op", op: "cociente",
    a: { tipo: "dato", codigo: "pib" },
    b: { tipo: "dato", codigo: "poblacion" },
  },
};
const METRICA: QueryMetric = { kind: "formula", formula: PIB_PC };

// Lo que publica la «API»: PIB y población de dos países (España id:1, Francia id:2) en 2020 y 2021.
const VALORES: Record<string, Record<string, Record<string, number>>> = {
  pib: { "2020": { "id:1": 1000, "id:2": 2000 }, "2021": { "id:1": 1100, "id:2": 2200 } },
  poblacion: { "2020": { "id:1": 10, "id:2": 20 }, "2021": { "id:1": 10, "id:2": 20 } },
};

const ficha = (codigo: string, nombre: string): IndicadorDisponible => ({
  codigo, nombre, unidad: codigo === "pib" ? "M US$" : "personas",
  variantes: [{ clave: "", label: "Total", metadata: {}, niveles: [{ nivel: "pais", periodos: ["2020", "2021"] }] }],
  expresiones: [], fuentes: [],
  cobertura: [{ sourceId: `src_${codigo}`, dataset: codigo, estado: "vigente", nivel: "pais", variante: "", expresion: "", rangos: [[2020, 2021]], orden: 0 }],
});
const CATALOGO = { indicadores: [ficha("pib", "PIB"), ficha("poblacion", "Población")], vocabulario: [] };

function responder(url: string): unknown {
  const u = new URL(url, "http://x");
  if (u.pathname === "/api/indicadores" && u.searchParams.get("indicador")) {
    const cod = u.searchParams.get("indicador")!;
    const periodo = u.searchParams.get("periodo") ?? "2021";
    const datos = VALORES[cod]?.[periodo] ?? {};
    return {
      // Los países se nombran por su entidad (`id:N`) y, con `entidad=1`, cada fila la lleva, como la API.
      items: Object.entries(datos).map(([clave, valor]) => ({
        clave, ...(u.searchParams.get("entidad") === "1" ? { entidad_id: Number(clave.slice(3)) } : {}), valor,
      })),
      periodo,
      licencia: null,
    };
  }
  if (u.pathname === "/api/indicadores") return CATALOGO;
  // La jerarquía, de `/api/ubicaciones` (fase 3, C9b): el mundo con el nivel de los países, sin más.
  if (u.pathname === "/api/ubicaciones") return u.searchParams.get("nivel") === "0" ? MUNDO : SIN_UBICACIONES;
  if (u.pathname === "/api/saved-views") return [];
  return {};
}

const SIN_UBICACIONES = { ambito: null, cartografia: { id: "cgaz", conFecha: false }, niveles: [], ubicaciones: [] };
const MUNDO = {
  ...SIN_UBICACIONES,
  niveles: [{ clave: "0", etiqueta: "País", etiquetaPlural: "Países", nUnidades: 2, conFrontera: true, nivelDato: "pais" }],
};

const item = (codigo: string): ResultadoAmbito => (conBloque({
  id: 1, clave: codigo, nombre: codigo, ganador: null, partidos: [], participacion: null,
  escanos_circunscripcion: 0,
}));
const ITEMS = [item("id:1"), item("id:2")];

const SIM: VersionEscenario = {
  id: "sim-f", label: "PIB editado", ambito: "local", base: { kind: "real" }, ops: {},
  // España: PIB de 2020 editado a 1500 (el dato publicado es 1000).
  indicadores: { "id:1": { "pib@2020": 1500 } }, fijados: [], derivados: {},
};

function wrapper({ children }: { children: ReactNode }) {
  const valor = {
    items: ITEMS, itemsBase: ITEMS, filasNivel: () => [], paisItems: [], partidos: [], loading: false,
  } as unknown as TerritoryData;
  return (
    <QueryClientProvider client={cliente}>
      <TerritoryDataContext.Provider value={valor}>{children}</TerritoryDataContext.Provider>
    </QueryClientProvider>
  );
}

let cliente: QueryClient;
const inicial = useAppStore.getState();

beforeEach(() => {
  cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // El punto único pide `/api/datos` (D6a): el puente de `_redDoble.ts` lo sirve desde el doble de la ruta vieja.
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    // La ventana de la Serie (D7): un rango de años con sus medidas, del mismo doble, año a año.
    const rango = respuestaDeRango(url, (v) => ({ status: 200, cuerpo: responder(v) }));
    if (rango) return { ok: true, status: 200, json: async () => rango };
    const vieja = urlViejaDeDatos(url);
    return { ok: true, status: 200, json: async () => (vieja ? respuestaDatosDe(url, responder(vieja) as never) : responder(url)) };
  }));
  useAppStore.setState({
    ...inicial,
    nivel: "pais",
    autocompletar: false,
    dato: { ...DATO_INICIAL, metrica: METRICA, periodo: "2020" },
    datosSeleccion: [{ ...DATO_INICIAL, metrica: METRICA, periodo: "2020" }],
    datoEnMapa: 0,
    formulas: [PIB_PC],
    simVersions: [SIM],
    activeVersionId: SIM.id,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  useAppStore.setState(inicial, true);
});

describe("una fórmula con una edición del escenario, por los tres caminos", () => {
  it("mapa: el enriquecedor del dato activo aplica la edición antes de la fórmula", async () => {
    const { result } = renderHook(() => useDatoActivo(), { wrapper });
    await waitFor(() => {
      const [esp] = result.current.enriquecer([item("id:1")]);
      expect(getMetricValue(esp, METRICA)).toBe(150);
    });
    const [, fra] = result.current.enriquecer(ITEMS);
    expect(getMetricValue(fra, METRICA)).toBe(100);
  });

  it("Tabla: la columna de la fórmula y la fila del total (Σ PIB / Σ población)", async () => {
    const metricas = [METRICA];
    const { result } = renderHook(() => useAmbitoSlice(metricas, { conSujetos: true }), { wrapper });
    await waitFor(() => {
      const fila = result.current.rows.find((r) => r.clave === "id:1");
      expect(fila?.valores[0]).toBe(150);
    });
    expect(result.current.rows.find((r) => r.clave === "id:2")?.valores[0]).toBe(100);
    // El total recompone: (1500 + 2000) / (10 + 20), no 150 + 100.
    const total = result.current.filasSujetos.find((f) => f.sujeto?.tipo === "ambito");
    expect(total).toBeDefined();
    expect(total!.valores[0]).toBeCloseTo(3500 / 30);
  });

  it("Series: el periodo editado lleva la edición y el otro no", async () => {
    // La ventana de la serie acaba en el periodo que se mira: la cinta en 2021.
    useAppStore.setState({
      dato: { ...DATO_INICIAL, metrica: METRICA, periodo: "2021" },
      datosSeleccion: [{ ...DATO_INICIAL, metrica: METRICA, periodo: "2021" }],
    });
    const sujetos = [{ tipo: "ubicacion" as const, codigo: "id:1" }];
    const ctx = { grupos: [], fusiones: [], hierarchy: null, nivel: "pais" } as never;
    const { result } = renderHook(() => useSerieDato(sujetos, ctx, { ventana: null }), { wrapper });
    await waitFor(() => {
      expect(result.current.periodos).toEqual(["2020", "2021"]);
      expect(result.current.series.get("u:id:1") ?? [...result.current.series.values()][0]).toEqual([150, 110]);
    });
  });
});
