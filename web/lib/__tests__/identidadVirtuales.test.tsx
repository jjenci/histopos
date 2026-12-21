// IDENTIDAD DE LAS FILAS CON UNA UBICACIÓN VIRTUAL EN LA VISTA ELECTORAL (fase 4, D6c; regla «Refactores
// del punto único: identidad de los memos», 2026-11-25). D6c toca una línea de `useTerritoryData`: la
// virtual que, en el electoral, se queda con sus votos y toma de sus piezas solo los indicadores
// (`conDatoDeVirtuales` con `soloIndicadores`) decide si hay indicadores que tomar por las celdas del
// agregado (`tieneValores`) y los toma con `conIndicadoresDe`, en lugar de leer y copiar las columnas
// planas. Si no hay ninguno, la fila es la MISMA y la lista también: lo que cuelga de ella no se recalcula.
// Se cuentan los cambios de identidad de las filas de la vista y de la fila de la virtual, con los
// resultados grabados de 2023 (los del dorado electoral), al asentarse, al repintar, al seleccionar y
// deseleccionar y al cambiar el dato a un indicador y volver. Los números son los de la base de D6c
// (e9bf7b87), medidos con este mismo test en una copia de ese árbol.

import { readFileSync } from "node:fs";
import path from "node:path";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { useTerritoryDataDe, type CoordenadaVista } from "@/lib/query/useTerritoryData";
import { esResultado } from "@/lib/dominios/electoral/tipos";
import type { UbicacionReasignada, UbicacionVirtual } from "@/lib/types";
import { JERARQUIA_GRABADA, UBICACIONES_GRABADAS } from "./_jerarquia";
import { puenteResultados } from "@/lib/dominios/electoral/__tests__/_celdasDeResultados";

const DIR = path.join(__dirname, "fixtures");
const leer = (fichero: string) => JSON.parse(readFileSync(path.join(DIR, fichero), "utf8"));
const ELECCION = "generales-2023-07-23";
const RAIZ = JERARQUIA_GRABADA.raiz as { codigo: string };
const RESULTADOS = leer(`electoral/results__eleccion=${ELECCION}__nivel=provincia__entidad=1.json`);
const provincia = (ine: string): string => {
  const it = (RESULTADOS.items as { clave: string; entidad_id: number }[]).find((x) => x.clave === ine);
  if (!it) throw new Error(`sin provincia ${ine}`);
  return `id:${it.entidad_id}`;
};

/** La red: lo grabado; el resto, vacío (como en el dorado electoral). */
function responder(u: URL): unknown {
  const p = u.searchParams;
  const e = p.get("eleccion");
  if (u.pathname === "/api/results" && p.get("nivel") === "provincia" && e) {
    return leer(`electoral/results__eleccion=${e}__nivel=provincia__entidad=1.json`);
  }
  if (u.pathname === "/api/simulador-baseline" && e) return leer(`electoral/simulador-baseline__eleccion=${e}__entidad=1.json`);
  if (u.pathname === "/api/results") return { items: [] };
  if (u.pathname === "/api/ubicaciones" && !p.get("ambito") && p.get("nivel") === "0") return UBICACIONES_GRABADAS.mundo;
  if (u.pathname === "/api/ubicaciones" && !p.get("ambito") && p.get("nivel") === "-1") return UBICACIONES_GRABADAS.encima;
  if (u.pathname === "/api/ubicaciones" && p.get("ambito") === RAIZ.codigo && p.get("nivel") === "2") return UBICACIONES_GRABADAS.segundo;
  if (u.pathname === "/api/ubicaciones" && p.get("ambito") === RAIZ.codigo && !p.get("nivel")) return UBICACIONES_GRABADAS.raiz;
  if (u.pathname === "/api/ubicaciones") return { ambito: null, cartografia: null, niveles: [], ubicaciones: [] };
  // Las provincias, con su identidad (P11: el resultado por `/api/datos` nombra cada fila con la de la
  // geometría del nivel que el mapa ya pidió); la forma no hace falta para las cifras.
  if (u.pathname === "/api/geom" && p.get("ambito") === RAIZ.codigo && p.get("nivel") === "2") {
    return {
      type: "FeatureCollection",
      features: UBICACIONES_GRABADAS.segundo.ubicaciones.map((x, i) => ({
        type: "Feature", id: Number(x.clave.slice(3)), properties: x,
        geometry: { type: "Polygon", coordinates: [[[i, 0], [i + 1, 0], [i + 1, 1], [i, 1], [i, 0]]] },
      })),
    };
  }
  if (u.pathname === "/api/geom" || u.pathname === "/api/geom/efectiva") return { type: "FeatureCollection", features: [] };
  if (u.pathname === "/api/indicadores" && !p.get("indicador")) return { indicadores: [], vocabulario: [] };
  if (u.pathname === "/api/indicadores") return { items: [], periodo: null };
  return { items: [] };
}

const ESCENARIOS: { id: string; reasignaciones: UbicacionReasignada[]; virtuales: UbicacionVirtual[]; nivel: string }[] = [
  {
    id: "León independiente, vista por comunidades",
    nivel: "ccaa",
    reasignaciones: [{ id: "r1", hijo: { nivel: "provincia", codigo: provincia("24") }, padre: { nivel: "ccaa", codigo: "VIR:leon" } }],
    virtuales: [{ id: "leon", nivel: "ccaa", label: "León", color: "#7a5195", padre: { nivel: "pais", codigo: RAIZ.codigo } }],
  },
  {
    id: "comunidad virtual de tres provincias, vista por provincias",
    nivel: "provincia",
    reasignaciones: ["09", "26", "42"].map((ine, i) => ({
      id: `e${i}`, hijo: { nivel: "provincia", codigo: provincia(ine) }, padre: { nivel: "ccaa", codigo: "VIR:ebro" },
    })),
    virtuales: [{ id: "ebro", nivel: "ccaa", label: "Alto Ebro", color: "#2f4b7c", padre: { nivel: "pais", codigo: RAIZ.codigo } }],
  },
  {
    id: "comunidad virtual de tres provincias, vista por comunidades",
    nivel: "ccaa",
    reasignaciones: ["09", "26", "42"].map((ine, i) => ({
      id: `e${i}`, hijo: { nivel: "provincia", codigo: provincia(ine) }, padre: { nivel: "ccaa", codigo: "VIR:ebro" },
    })),
    virtuales: [{ id: "ebro", nivel: "ccaa", label: "Alto Ebro", color: "#2f4b7c", padre: { nivel: "pais", codigo: RAIZ.codigo } }],
  },
];

/**
 * Los cambios de identidad de cada salida, acumulados, por paso: asentada, repintar, seleccionar,
 * deseleccionar, a un indicador, de vuelta al resultado, repintar (medidos en la base de D6c). Por
 * provincias, la virtual no es una fila (`virtual` cuenta el `null` de partida).
 */
const ESPERADO: Record<string, Record<"items" | "itemsBase" | "virtual", number>[]> = {
  "León independiente, vista por comunidades": [
    { items: 3, itemsBase: 3, virtual: 2 },
    { items: 3, itemsBase: 3, virtual: 2 },
    { items: 3, itemsBase: 3, virtual: 2 },
    { items: 3, itemsBase: 3, virtual: 2 },
    { items: 5, itemsBase: 5, virtual: 4 },
    { items: 6, itemsBase: 6, virtual: 5 },
    { items: 6, itemsBase: 6, virtual: 5 },
  ],
  "comunidad virtual de tres provincias, vista por provincias": [
    { items: 3, itemsBase: 3, virtual: 1 },
    { items: 3, itemsBase: 3, virtual: 1 },
    { items: 3, itemsBase: 3, virtual: 1 },
    { items: 3, itemsBase: 3, virtual: 1 },
    { items: 4, itemsBase: 4, virtual: 1 },
    { items: 5, itemsBase: 5, virtual: 1 },
    { items: 5, itemsBase: 5, virtual: 1 },
  ],
  "comunidad virtual de tres provincias, vista por comunidades": [
    { items: 3, itemsBase: 3, virtual: 2 },
    { items: 3, itemsBase: 3, virtual: 2 },
    { items: 3, itemsBase: 3, virtual: 2 },
    { items: 3, itemsBase: 3, virtual: 2 },
    { items: 5, itemsBase: 5, virtual: 4 },
    { items: 6, itemsBase: 6, virtual: 5 },
    { items: 6, itemsBase: 6, virtual: 5 },
  ],
};

beforeAll(() => {
  vi.stubGlobal("fetch", vi.fn(async (entrada: string) => {
    const url = new URL(entrada, "http://x");
    url.searchParams.delete("gv");
    // Desde P11 el resultado va por `/api/datos` (y la lista de elecciones sale del catálogo): el puente
    // las sirve desde lo grabado de la ruta vieja.
    return new Response(JSON.stringify(puenteResultados(url, responder) ?? responder(url)), { status: 200 });
  }));
});
afterAll(() => {
  vi.unstubAllGlobals();
  useAppStore.setState({ dato: DATO_INICIAL, reasignaciones: [], virtuales: [], fusiones: [], simVersions: [], activeVersionId: "real" });
});

describe("identidad de las filas con una virtual en la vista electoral (D6c)", () => {
  for (const esc of ESCENARIOS) {
    it(esc.id, async () => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
      useAppStore.setState({
        eleccionId: ELECCION, nivel: esc.nivel, drillPath: [], autocompletar: true, anioVigente: null, vistaUrlPendiente: false,
        dato: { ...DATO_INICIAL, metrica: { kind: "resultado" } }, reasignaciones: esc.reasignaciones, virtuales: esc.virtuales,
        fusiones: [], fusionesVisibles: true, simVersions: [], activeVersionId: "real", selectedCodigo: null,
      });
      const coord = (): CoordenadaVista => ({
        eleccionId: ELECCION, nivel: esc.nivel, drillPath: [], expandidas: [], colapsadas: [], viewportBbox: null,
        modoLibre: false, fuenteFronteras: null, asOf: null, selectionGroups: [], autocompletar: true, fusiones: [],
        fusionesVisibles: true, vistaUrlPendiente: false,
      });
      const cuenta = { items: 0, itemsBase: 0, virtual: 0 };
      const previos = new Map<string, unknown>();
      const anotar = (k: keyof typeof cuenta, v: unknown) => {
        if (previos.has(k) && previos.get(k) === v) return;
        previos.set(k, v);
        cuenta[k]++;
      };
      const { result, rerender, unmount } = renderHook(() => {
        const td = useTerritoryDataDe(coord());
        anotar("items", td.items);
        anotar("itemsBase", td.itemsBase);
        anotar("virtual", td.items.find((f) => f.clave.includes("VIR:")) ?? null);
        return td;
      }, { wrapper });
      const calma = async () => {
        await waitFor(() => expect(qc.isFetching()).toBe(0));
        await new Promise((r) => setTimeout(r, 30));
        await waitFor(() => expect(qc.isFetching()).toBe(0));
      };
      const fotos: (typeof cuenta)[] = [];
      const paso = async (f: () => void) => {
        act(f);
        await calma();
        fotos.push({ ...cuenta });
      };
      try {
        await waitFor(() => expect(result.current.items.some(esResultado)).toBe(true));
        await calma();
        fotos.push({ ...cuenta });
        // La virtual está en la vista (por comunidades) o sus piezas (por provincias).
        expect(result.current.items.length).toBeGreaterThan(0);
        await paso(() => rerender());
        await paso(() => useAppStore.getState().select(result.current.items[0]!.clave));
        await paso(() => useAppStore.getState().select(null));
        await paso(() => useAppStore.getState().setDato({ metrica: { kind: "indicador", codigo: "poblacion" }, dimensiones: { normalizacion: "total" } }));
        await paso(() => useAppStore.getState().setDato({ metrica: { kind: "resultado" }, dimensiones: null }));
        await paso(() => rerender());
      } finally {
        unmount();
        qc.clear();
      }
      if (process.env.D6C_MEDIR) {
        // eslint-disable-next-line no-console
        console.log(`IDENTIDAD ${esc.id} ${JSON.stringify(fotos)}`);
        return;
      }
      expect(fotos).toEqual(ESPERADO[esc.id]);
    }, 120_000);
  }
});
