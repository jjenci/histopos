// IDENTIDAD DE LO QUE ENTREGA EL PUNTO ÚNICO (fase 4, D6a; regla «Refactores del punto único: identidad de
// los memos», 2026-11-25). D6a cambia el transporte de `useIndicadorData` (`/api/datos` y su conversión a
// la forma de siempre): lo que cuelga de su salida (el enriquecedor del mapa, el del Inspector, los mapas
// de la Tabla) no puede recalcularse más veces que antes. Aquí se cuentan los cambios de identidad de esas
// salidas al cargar una vista, arrastrar el año, cambiar de dato, conmutar el autocompletado y repintar
// sin cambios, con la red doblada (las respuestas no vacías, como el dorado de URLs). Los números son los
// de la base de D6a (d7c68292, por `/api/indicadores`), medidos con este mismo test en una copia de ese
// árbol: el mismo recuento con el transporte nuevo.

import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRef, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import type { QueryMetric } from "@/lib/store/types";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { useIndicadorData } from "@/lib/query/useIndicadorData";
import type { IndicadorReq } from "@/lib/query/evaluateQuery";
import { instalarRedDoble, responder, trasCalma } from "./_redDoble";
import { CASOS, INICIAL, aplicarCaso } from "./_casosPuntoUnico";

/** El doble con el dato NO vacío: una fila por pregunta (la entidad 1), su periodo y su resolución. */
function conDato(url: string): { status: number; cuerpo: unknown } | null {
  const u = new URL(url, "http://doble");
  if (u.pathname !== "/api/indicadores" || !u.searchParams.has("indicador") || u.searchParams.get("catalogo") === "1") return responder(url);
  const periodo = u.searchParams.get("periodo") ?? "2021";
  const anio = Number(/^-?\d+/.exec(periodo)?.[0] ?? 2021);
  const fuente = { sourceId: "doble", dataset: "doble", nombre: "Doble", vintage: null, servible: true };
  return {
    status: 200,
    cuerpo: {
      items: [{ clave: "id:1", ...(u.searchParams.get("entidad") === "1" ? { entidad_id: 1 } : {}), valor: anio }],
      periodo,
      licencia: { fuente: "doble", redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" },
      ...(u.searchParams.has("periodo")
        ? { resolucion: { anio, usada: fuente, preferida: fuente, explicita: false, sustitucion: null, alternativas: [], sinDato: false } }
        : {}),
    },
  };
}

const CAMPOS: QueryMetric[] = [{ kind: "indicador", codigo: "poblacion", dimensiones: { normalizacion: "total" } }];
const TABLA: IndicadorReq[] = [{ codigo: "pib", dimensiones: { conversion: "mercado", moneda: "USD", normalizacion: "per_capita", precios: "corrientes" } }];

interface Cuenta {
  mapa: number;
  inspector: number;
  tablaValores: number;
  tablaPeriodos: number;
  datoActivoPeriodos: number;
  renders: number;
}

async function contar(pasos: Array<() => void>): Promise<Cuenta[]> {
  const doble = instalarRedDoble(conDato);
  void doble;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const cuenta: Cuenta = { mapa: 0, inspector: 0, tablaValores: 0, tablaPeriodos: 0, datoActivoPeriodos: 0, renders: 0 };
  const { unmount, rerender } = renderHook(
    () => {
      useTerritoryData();
      const mapa = useDatoActivo();
      const inspector = useDatoActivo({ extra: CAMPOS, relacionados: true });
      const reqs = useRef(TABLA).current;
      const tabla = useIndicadorData(reqs);
      cuenta.renders++;
      // Los memos que cuelgan de la salida se recalculan cuando cambia su identidad: se cuentan esos cambios.
      const previos = useRef<Partial<Record<keyof Cuenta, unknown>>>({});
      const contarSi = (k: Exclude<keyof Cuenta, "renders">, v: unknown) => {
        if (k in previos.current && previos.current[k] === v) return;
        previos.current[k] = v;
        cuenta[k]++;
      };
      contarSi("mapa", mapa.enriquecer);
      contarSi("inspector", inspector.enriquecer);
      contarSi("tablaValores", tabla.byCodigo);
      contarSi("tablaPeriodos", tabla.periodoByCodigo);
      contarSi("datoActivoPeriodos", mapa.periodoByCodigo);
    },
    { wrapper },
  );
  const fotos: Cuenta[] = [];
  try {
    await trasCalma(qc);
    fotos.push({ ...cuenta });
    for (const paso of pasos) {
      act(paso);
      await trasCalma(qc);
      fotos.push({ ...cuenta });
    }
    // Un repintado sin cambios no recalcula nada.
    rerender();
    await trasCalma(qc);
    fotos.push({ ...cuenta });
    return fotos;
  } finally {
    unmount();
    qc.clear();
  }
}

beforeEach(() => {
  useAppStore.setState(INICIAL, true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
});

/** Solo los recálculos de los memos, sin los renders (que dependen de la red y del orden de llegada). */
const memos = (fotos: Cuenta[]) => fotos.map(({ renders: _r, ...m }) => { void _r; return m; });

describe("identidad de la salida del punto único (D6a: igual que por la ruta vieja)", () => {
  it("comunidades: cargar, arrastrar el año, cambiar de dato, conmutar el autocompletado, repintar", async () => {
    const caso = CASOS.find((c) => c.id.startsWith("ccaa") && c.indicador?.codigo === "pib")!;
    aplicarCaso(caso);
    const fotos = await contar([
      () => useAppStore.getState().setDato({ periodo: "2020" }),
      () => useAppStore.getState().setDato({ periodo: "2021" }),
      () => useAppStore.getState().setDato({ periodo: "2020" }),
      () => useAppStore.getState().setDato({ metrica: { kind: "indicador", codigo: "poblacion" }, dimensiones: { normalizacion: "total" } }),
      () => useAppStore.setState({ autocompletar: !useAppStore.getState().autocompletar }),
      () => useAppStore.setState({ autocompletar: !useAppStore.getState().autocompletar }),
    ]);
    expect(memos(fotos)).toMatchSnapshot();
  }, 60_000);

  it("el mundo por países: cargar, arrastrar el año, cambiar de dato, repintar", async () => {
    const caso = CASOS.find((c) => c.id.startsWith("pais") && c.indicador?.codigo === "poblacion" && !c.fuenteFronteras)!;
    aplicarCaso(caso);
    const fotos = await contar([
      () => useAppStore.getState().setDato({ periodo: "2019" }),
      () => useAppStore.getState().setDato({ periodo: "2020" }),
      () => useAppStore.getState().setDato({ metrica: { kind: "indicador", codigo: "pib" }, dimensiones: { conversion: "mercado", moneda: "USD", normalizacion: "per_capita", precios: "corrientes" } }),
    ]);
    expect(memos(fotos)).toMatchSnapshot();
  }, 60_000);
});
