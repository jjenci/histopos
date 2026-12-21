import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fuentesDelTick } from "@/lib/core/ejeTiempo";
import { createElement, type ReactNode } from "react";
import { cleanup, render, renderHook, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { IndicadorCobertura, IndicadorDisponible } from "@/lib/types";
import { JERARQUIA_FALLIDA, buildHierarchy, conNivelesServidos } from "@/lib/core/hierarchy";
import { nivelServido } from "./_nivelesServidos";
import { aniosComunes, type Formula, type OperandoDato } from "@/lib/core/formula";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { consultaJerarquiaMundo } from "@/lib/query/territorio/nivelServido";
import { escaleraDeLaVista } from "@/lib/query/useIndicadorData";
import { useAppStore } from "@/lib/store";
import { JERARQUIA_GRABADA, UBICACIONES_GRABADAS } from "./_jerarquia";

// D13a (fase 4): la cinta de un dato solo se alarga con los niveles de la escalera de la vista.
// El caso de mañana: la ficha de población gana un nivel que no es de ninguna escalera territorial
// (el de los asentamientos, con años desde el 4501 a. C.). Una vista cuyo nivel no publica población
// (los municipios de España) tomaba la reserva de TODOS los niveles de la ficha; ahora, solo la de los
// de su escalera. Se prueba en los tres llamantes de `coberturaDe`: la cinta (`useEjeTiempo`), el eje
// de una fórmula (`aniosComunes`) y el desplegable de años de un operando (`OperandoEditor`).

/** Un nivel que no sirve `/api/ubicaciones` en ninguna escalera (el de los puntos). */
const AJENO = "asentamiento";

const fila = (extra: Partial<IndicadorCobertura>): IndicadorCobertura => ({
  sourceId: "s", dataset: "d", estado: "vigente", nivel: "pais", variante: "{}",
  expresion: "", rangos: [[2000, 2010]], orden: 0, ...extra,
});

/** Población como la de producción (sus filas de la expresión total) más las del nivel ajeno. */
const POBLACION: IndicadorDisponible = {
  codigo: "poblacion", nombre: "Población", unidad: null,
  variantes: [{ clave: "{}", label: "Total", metadata: {}, niveles: [] }],
  expresiones: [], fuentes: [],
  cobertura: [
    fila({ sourceId: "un_wpp_2024", dataset: "un_wpp", nivel: "pais", rangos: [[1950, 2100]], orden: 3 }),
    fila({ sourceId: "bea_regional", dataset: "bea_regional", nivel: "adm1", rangos: [[1929, 2025]] }),
    fila({ sourceId: "eurostat", dataset: "eurostat", nivel: "provincia", rangos: [[2014, 2025]] }),
    fila({ sourceId: "wikidata_asentamientos", dataset: "wikidata_asentamientos", nivel: AJENO, rangos: [[-4501, -4501], [-3000, -3000], [1800, 2026]] }),
  ],
};
/** Un dato que solo publica el nivel ajeno: con él no hay reserva que valga. */
const SOLO_AJENO: IndicadorDisponible = {
  ...POBLACION, codigo: "solo_ajeno",
  cobertura: [fila({ sourceId: "w", dataset: "w", nivel: AJENO, rangos: [[-4501, 2026]] })],
};
/** El PIB solo por países: la reserva legítima de una vista de municipios. */
const PIB: IndicadorDisponible = {
  ...POBLACION, codigo: "pib",
  cobertura: [fila({ sourceId: "imf_weo", dataset: "imf_weo", nivel: "pais", rangos: [[1980, 2031]] })],
};
const FICHAS = [POBLACION, SOLO_AJENO, PIB];

const HIERARCHY = buildHierarchy(JERARQUIA_GRABADA);
const MUNDO = UBICACIONES_GRABADAS.mundo;
const ESCALERA = escaleraDeLaVista(HIERARCHY, MUNDO)!;
const op = (codigo: string): OperandoDato => ({ tipo: "dato", codigo });
const formula = (a: string, b: string): Formula => ({ id: "fx", nombre: "", raiz: { tipo: "op", op: "cociente", a: op(a), b: op(b) } });

describe("escaleraDeLaVista", () => {
  it("son los niveles del dato que sirve /api/ubicaciones, la raíz y el mundo como unidad; nunca uno ajeno", () => {
    // Los de España (la raíz grabada) y los del mundo, por su nivel del dato.
    for (const n of ["pais", "ccaa", "provincia", "municipio", "nacion", "mundo"]) expect(ESCALERA).toContain(n);
    for (const n of MUNDO.niveles) if (n.nivelDato) expect(ESCALERA).toContain(n.nivelDato);
    expect(ESCALERA).not.toContain(AJENO);
    // Ningún nivel por su profundidad: los servidos van por su nivel del dato.
    expect(ESCALERA.some((n) => /^-?\d+$/.test(n))).toBe(false);
    expect([...ESCALERA].sort()).toEqual(ESCALERA);
  });
  it("un nivel servido (su clave es su profundidad) entra por su nivel del dato", () => {
    const h = buildHierarchy(conNivelesServidos(JERARQUIA_GRABADA, [nivelServido(1, { nivelDato: "division_prueba" })]));
    const e = escaleraDeLaVista(h, MUNDO)!;
    expect(e).toContain("division_prueba");
    expect(e).not.toContain("1");
  });
  it("basta la respuesta del mundo: sin la jerarquía todavía, la misma escalera (la de la raíz sale de sus ámbitos propios)", () => {
    expect(escaleraDeLaVista(buildHierarchy(undefined), MUNDO)).toEqual(ESCALERA);
    expect(escaleraDeLaVista(null, MUNDO)).toEqual(ESCALERA);
  });
  it("no se sabe (null, nunca una lista a medias): sin el mundo, con la jerarquía fallida, o con un ámbito propio sin sus respuestas y sin jerarquía", () => {
    expect(escaleraDeLaVista(HIERARCHY, null)).toBeNull();
    expect(escaleraDeLaVista(HIERARCHY, undefined)).toBeNull();
    expect(escaleraDeLaVista(JERARQUIA_FALLIDA, MUNDO)).toBeNull();
    const sinRespuestas = { ...MUNDO, ambitosPropios: (MUNDO.ambitosPropios ?? []).map((a) => ({ ...a, respuestas: undefined })) };
    expect(sinRespuestas.ambitosPropios.length).toBeGreaterThan(0);
    expect(escaleraDeLaVista(buildHierarchy(undefined), sinRespuestas)).toBeNull();
    // Con la jerarquía ya cargada, su escalera de la raíz basta.
    expect(escaleraDeLaVista(HIERARCHY, sinRespuestas)).toEqual(ESCALERA);
  });
});

describe("aniosComunes (el eje de una fórmula)", () => {
  it("un operando sin dato al nivel no toma los años del nivel ajeno", () => {
    const anios = aniosComunes(formula("poblacion", "poblacion"), FICHAS, "municipio", ESCALERA);
    expect(anios[0]).toBe(1929);
    expect(anios.at(-1)).toBe(2100);
    expect(anios.some((a) => a < 1929)).toBe(false);
  });
  it("la reserva legítima sigue: un operando por países en una vista de municipios", () => {
    expect(aniosComunes(formula("pib", "poblacion"), FICHAS, "municipio", ESCALERA)).toEqual(
      Array.from({ length: 2031 - 1980 + 1 }, (_, k) => 1980 + k),
    );
  });
  it("un operando que solo publica el nivel ajeno deja la fórmula sin años", () => {
    expect(aniosComunes(formula("pib", "solo_ajeno"), FICHAS, "municipio", ESCALERA)).toEqual([]);
  });
});

// ─── Los dos llamantes montados, con la escalera de verdad (store + caché del mundo) ──────────────

let indicadores: IndicadorDisponible[] = FICHAS;
vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores, vocabulario: {}, loading: false, completo: true }),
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
vi.mock("@/components/panels/MetricPicker", () => ({ default: () => null }));

import { useEjeTiempo } from "@/lib/query/useEjeTiempo";
import OperandoEditor from "@/components/panels/calculos/OperandoEditor";

let qc: QueryClient;
const envoltorio = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
  indicadores = FICHAS;
  useAppStore.setState({
    hierarchy: HIERARCHY,
    nivel: "municipio",
    dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "poblacion" } },
  });
});
afterEach(cleanup);

const cinta = () => renderHook(() => useEjeTiempo(), { wrapper: envoltorio }).result.current;
const conDatoEnLaCinta = (r: ReturnType<typeof cinta>) => r.eje.ticks.filter((t) => fuentesDelTick(t).length > 0).map((t) => t.anio);

describe("useEjeTiempo (la cinta)", () => {
  it("la cinta de un nivel sin dato propio no se alarga con el nivel ajeno", () => {
    const r = cinta();
    expect(r.cobertura.map((c) => c.dataset)).not.toContain("wikidata_asentamientos");
    expect(r.eje.anios[0]).toBe(1929);
    expect(conDatoEnLaCinta(r)[0]).toBe(1929);
  });
  it("la reserva legítima sigue: el PIB por países en los municipios", () => {
    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "pib" } } });
    const r = cinta();
    expect(r.cobertura.map((c) => c.dataset)).toEqual(["imf_weo"]);
    expect(conDatoEnLaCinta(r)).toEqual(Array.from({ length: 2031 - 1980 + 1 }, (_, k) => 1980 + k));
  });
  it("un dato que solo publica el nivel ajeno: la cinta no tiene años de él", () => {
    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "solo_ajeno" } } });
    const r = cinta();
    expect(r.cobertura).toEqual([]);
    expect(conDatoEnLaCinta(r)).toEqual([]);
  });
  it("una fórmula: su eje tampoco se alarga", () => {
    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "formula", formula: formula("poblacion", "poblacion") } } });
    const r = cinta();
    expect(conDatoEnLaCinta(r)[0]).toBe(1929);
  });
});

// ─── Los tres modos (ronda 1): con el mundo, sin él (aún no llega) y con él fallido ─────────────
// Sin la escalera entera la reserva es la de siempre: todos los niveles de la ficha (el ajeno
// incluido: modo degradado). Con ella, solo los de la escalera.
const TODOS = ["bea_regional", "eurostat", "un_wpp", "wikidata_asentamientos"];
const SIN_AJENO = ["bea_regional", "eurostat", "un_wpp"];
const MODOS: Array<[string, () => Promise<void> | void, string[], number]> = [
  ["con el mundo", () => {}, SIN_AJENO, 1929],
  ["sin el mundo (aún no llega)", () => qc.removeQueries({ queryKey: consultaJerarquiaMundo("es").queryKey }), TODOS, -4501],
  ["con el mundo fallido", async () => {
    qc.removeQueries({ queryKey: consultaJerarquiaMundo("es").queryKey });
    await qc.prefetchQuery({ queryKey: consultaJerarquiaMundo("es").queryKey, queryFn: () => Promise.reject(new Error("503")), retry: false });
  }, TODOS, -4501],
  ["con la jerarquía fallida", () => { useAppStore.setState({ hierarchy: JERARQUIA_FALLIDA }); }, TODOS, -4501],
  ["con el mundo y la jerarquía aún sin cargar", () => { useAppStore.setState({ hierarchy: buildHierarchy(undefined) }); }, SIN_AJENO, 1929],
];
describe.each(MODOS)("tres modos: %s", (_n, preparar, fuentes, primero) => {
  beforeEach(async () => {
    await preparar();
  });
  it("la cinta", () => {
    const r = cinta();
    expect(r.cobertura.map((c) => c.dataset).sort()).toEqual(fuentes);
    expect(conDatoEnLaCinta(r)[0]).toBe(primero);
  });
  it("el eje de una fórmula", () => {
    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "formula", formula: formula("poblacion", "poblacion") } } });
    expect(conDatoEnLaCinta(cinta())[0]).toBe(primero);
  });
  it("el desplegable de años de un operando", () => {
    render(createElement(QueryClientProvider, { client: qc },
      createElement(OperandoEditor, {
        etiqueta: "A", operando: op("poblacion"), onChange: () => {}, indicadores: FICHAS, nivel: "municipio", unidad: null,
      })));
    const sel = screen.getByRole("combobox", { name: /periodo/i }) as HTMLSelectElement;
    const a = [...sel.options].map((o) => o.value).filter(Boolean).map(Number);
    expect(Math.min(...a)).toBe(primero);
  });
});

describe("OperandoEditor (el desplegable de años)", () => {
  const anios = (codigo: string) => {
    render(createElement(QueryClientProvider, { client: qc },
      createElement(OperandoEditor, {
        etiqueta: "A", operando: op(codigo), onChange: () => {}, indicadores: FICHAS, nivel: "municipio", unidad: null,
      })));
    const sel = screen.getByRole("combobox", { name: /periodo/i }) as HTMLSelectElement;
    return [...sel.options].map((o) => o.value).filter(Boolean).map(Number);
  };
  it("no ofrece los años del nivel ajeno", () => {
    const a = anios("poblacion");
    expect(Math.min(...a)).toBe(1929);
    expect(Math.max(...a)).toBe(2100);
  });
  it("la reserva legítima sigue: el PIB por países", () => {
    const a = anios("pib");
    expect(Math.min(...a)).toBe(1980);
    expect(a).toHaveLength(2031 - 1980 + 1);
  });
  it("un dato que solo publica el nivel ajeno no ofrece ningún año", () => {
    expect(anios("solo_ajeno")).toEqual([]);
  });
});
