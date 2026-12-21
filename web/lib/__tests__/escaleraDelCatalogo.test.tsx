import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fuentesDelTick } from "@/lib/core/ejeTiempo";
import { act, createElement, type ReactNode } from "react";
import { cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { IndicadorCobertura, IndicadorDisponible } from "@/lib/types";
import { JERARQUIA_FALLIDA, buildHierarchy } from "@/lib/core/hierarchy";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { consultaJerarquiaMundo } from "@/lib/query/territorio/nivelServido";
import { consultaCatalogo, consultaFicha, nivelesTerritorialesDe } from "@/lib/query/consultaCatalogo";
import { escaleraDeLaVista, useEscaleraDeLaVista } from "@/lib/query/useIndicadorData";
import { useAppStore } from "@/lib/store";
import { JERARQUIA_GRABADA, UBICACIONES_GRABADAS } from "./_jerarquia";

// D11a (fase 4): el catálogo declara los niveles territoriales (`nivelesTerritoriales`, en la respuesta
// entera y en la de una ficha) y la escalera de la cinta sale de ahí. Como la lista llega en la MISMA
// respuesta que la ficha, la cinta no tiene nunca una ficha sin escalera: un nivel ajeno a toda escalera
// (el de los asentamientos, desde el 4501 a. C.) no la alarga ni un instante, llegue o no la respuesta
// del mundo de `/api/ubicaciones`, que queda de reserva para un catálogo que no trae la lista.

const AJENO = "asentamiento";
const HIERARCHY = buildHierarchy(JERARQUIA_GRABADA);
const MUNDO = UBICACIONES_GRABADAS.mundo;
/** La escalera de hoy, la de la respuesta del mundo grabada. */
const DEL_MUNDO = escaleraDeLaVista(HIERARCHY, MUNDO)!;
/** Lo que declara el catálogo del PC (`getNivelesTerritoriales`): los mismos 14 niveles, en otro orden. */
const DEL_CATALOGO = ["pais", "mundo", "adm1", "adm2", "adm3", "adm4", "adm5", "ccaa", "provincia", "municipio", "seccion", "region", "subregion", "nacion"];

const fila = (extra: Partial<IndicadorCobertura>): IndicadorCobertura => ({
  sourceId: "s", dataset: "d", estado: "vigente", nivel: "pais", variante: "{}",
  expresion: "", rangos: [[2000, 2010]], orden: 0, ...extra,
});
const POBLACION: IndicadorDisponible = {
  codigo: "poblacion", nombre: "Población", unidad: null,
  variantes: [{ clave: "{}", label: "Total", metadata: {}, niveles: [] }],
  expresiones: [], fuentes: [],
  cobertura: [
    fila({ sourceId: "un_wpp_2024", dataset: "un_wpp", nivel: "pais", rangos: [[1950, 2100]], orden: 3 }),
    fila({ sourceId: "bea_regional", dataset: "bea_regional", nivel: "adm1", rangos: [[1929, 2025]] }),
    fila({ sourceId: "wikidata_asentamientos", dataset: "wikidata_asentamientos", nivel: AJENO, rangos: [[-4501, -4501], [1800, 2026]] }),
  ],
};

describe("escaleraDeLaVista con la lista del catálogo", () => {
  it("la lista del catálogo contiene la escalera de la respuesta del mundo grabada", () => {
    // La grabada (`fixtures/api/`) es anterior al nivel de las regiones; la de producción de hoy da
    // los mismos 14 niveles que el catálogo (comprobado contra :3010 en el informe del paso).
    const delCatalogo = escaleraDeLaVista(HIERARCHY, MUNDO, DEL_CATALOGO)!;
    expect(delCatalogo).toHaveLength(14);
    for (const n of DEL_MUNDO) expect(delCatalogo).toContain(n);
    expect(delCatalogo.filter((n) => !DEL_MUNDO.includes(n))).toEqual(["region"]);
  });
  it("es la lista del catálogo, ordenada y sin repetidos, sin mirar el mundo ni la jerarquía", () => {
    const lista = ["pais", "mundo", "pais", "ccaa"];
    for (const [h, m] of [[HIERARCHY, MUNDO], [HIERARCHY, null], [JERARQUIA_FALLIDA, null], [null, undefined], [buildHierarchy(undefined), null]] as const) {
      expect(escaleraDeLaVista(h, m, lista)).toEqual(["ccaa", "mundo", "pais"]);
    }
    // No deja entrar uno ajeno que traiga la jerarquía o el mundo: lo que manda es el catálogo.
    expect(escaleraDeLaVista(HIERARCHY, MUNDO, ["pais"])).toEqual(["pais"]);
  });
  it("sin lista (catálogo antiguo) o vacía, la reserva de antes: la respuesta del mundo", () => {
    for (const t of [undefined, null, []]) {
      expect(escaleraDeLaVista(HIERARCHY, MUNDO, t)).toEqual(DEL_MUNDO);
      expect(escaleraDeLaVista(HIERARCHY, null, t)).toBeNull();
    }
  });
  it("la lista de una respuesta: solo si es una lista de textos", () => {
    expect(nivelesTerritorialesDe(["a", "b"])).toEqual(["a", "b"]);
    for (const x of [undefined, null, "pais", [1], ["a", null], {}]) expect(nivelesTerritorialesDe(x)).toBeNull();
  });
});

// ─── El hook, con la caché del catálogo y la del mundo ──────────────────────────────────────────

vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: [POBLACION], vocabulario: {}, loading: false, completo: true }),
}));
// Sin marcas de dominios en la cinta (ni la lista de elecciones): solo la del dato.
const SIN_TIEMPO_DOMINIOS = { marcas: [], cursor: null };
vi.mock("@/lib/hooks/useTiempoDominios", () => ({ useTiempoDominios: () => SIN_TIEMPO_DOMINIOS }));
vi.mock("@/lib/dominios/electoral/useElecciones", () => ({
  useElecciones: () => ({ elecciones: [], todas: [], activa: null }),
}));
vi.mock("@/lib/query/useHistorico", () => ({ useHistorico: () => ({ activo: false, aniosNumeros: [] }) }));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({ resolucionActiva: null, periodoActivo: null, loading: false }),
}));

import { useEjeTiempo } from "@/lib/query/useEjeTiempo";

let qc: QueryClient;
const envoltorio = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
const respuesta = (territoriales: string[] | null) => ({ indicadores: [POBLACION], vocabulario: [], nivelesTerritoriales: territoriales });

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useAppStore.setState({
    hierarchy: HIERARCHY,
    nivel: "municipio",
    dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "poblacion" } },
  });
});
afterEach(cleanup);

const cinta = () => renderHook(() => useEjeTiempo(), { wrapper: envoltorio }).result.current;
const primero = (r: ReturnType<typeof cinta>) => r.eje.ticks.filter((t) => fuentesDelTick(t).length > 0)[0]?.anio;

// Sin la respuesta del mundo (aún no llega), con ella fallida y con la jerarquía fallida: con la lista
// del catálogo (entero o ficha) la cinta es la buena en todos; sin ella, la reserva de antes (larga).
const MODOS: Array<[string, () => Promise<void> | void]> = [
  ["con el mundo", () => { qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO); }],
  ["sin el mundo (aún no llega)", () => {}],
  ["con el mundo fallido", async () => {
    await qc.prefetchQuery({ queryKey: consultaJerarquiaMundo("es").queryKey, queryFn: () => Promise.reject(new Error("503")), retry: false });
  }],
  ["con la jerarquía fallida", () => { useAppStore.setState({ hierarchy: JERARQUIA_FALLIDA }); }],
];
describe.each(MODOS)("useEscaleraDeLaVista y la cinta: %s", (nombre, preparar) => {
  beforeEach(async () => {
    await preparar();
  });
  it("con el catálogo entero: su lista, y la cinta no se alarga con el nivel ajeno", () => {
    qc.setQueryData(consultaCatalogo.queryKey, respuesta(DEL_CATALOGO));
    const { result } = renderHook(() => useEscaleraDeLaVista(), { wrapper: envoltorio });
    expect(result.current).toEqual([...DEL_CATALOGO].sort());
    expect(primero(cinta())).toBe(1929);
  });
  it("con solo la ficha suelta del indicador del mapa: su lista", () => {
    qc.setQueryData(consultaFicha("poblacion").queryKey, respuesta(DEL_CATALOGO));
    const { result } = renderHook(() => useEscaleraDeLaVista(), { wrapper: envoltorio });
    expect(result.current).toEqual([...DEL_CATALOGO].sort());
    expect(primero(cinta())).toBe(1929);
  });
  it("con un catálogo que no trae la lista: la reserva de antes (la del mundo, o ninguna)", () => {
    qc.setQueryData(consultaCatalogo.queryKey, respuesta(null));
    const { result } = renderHook(() => useEscaleraDeLaVista(), { wrapper: envoltorio });
    expect(result.current).toEqual(nombre === "con el mundo" ? DEL_MUNDO : null);
    expect(primero(cinta())).toBe(nombre === "con el mundo" ? 1929 : -4501);
  });
});

describe("useEscaleraDeLaVista: el catálogo entero manda sobre la ficha, y la lista no cambia de identidad", () => {
  it("con las dos, la del catálogo entero", () => {
    qc.setQueryData(consultaFicha("poblacion").queryKey, respuesta(["pais"]));
    qc.setQueryData(consultaCatalogo.queryKey, respuesta(["ccaa", "mundo"]));
    const { result } = renderHook(() => useEscaleraDeLaVista(), { wrapper: envoltorio });
    expect(result.current).toEqual(["ccaa", "mundo"]);
  });
  it("la misma lista mientras no cambia su contenido (aunque llegue otra respuesta igual o la ficha)", () => {
    qc.setQueryData(consultaFicha("poblacion").queryKey, respuesta(DEL_CATALOGO));
    const { result, rerender } = renderHook(() => useEscaleraDeLaVista(), { wrapper: envoltorio });
    const antes = result.current;
    act(() => {
      qc.setQueryData(consultaCatalogo.queryKey, respuesta([...DEL_CATALOGO].reverse()));
      qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
    });
    rerender();
    expect(result.current).toBe(antes);
    act(() => { qc.setQueryData(consultaCatalogo.queryKey, respuesta(["mundo"])); });
    rerender();
    expect(result.current).toEqual(["mundo"]);
  });
  it("no pide nada: solo lee la caché", () => {
    const pedido = vi.spyOn(globalThis, "fetch");
    renderHook(() => useEscaleraDeLaVista(), { wrapper: envoltorio });
    expect(pedido).not.toHaveBeenCalled();
    pedido.mockRestore();
  });
});
