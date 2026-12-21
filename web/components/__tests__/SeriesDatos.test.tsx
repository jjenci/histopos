import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import type { Sujeto } from "@/lib/core/sujeto";

// Las Series del dominio de datos con «Una línea por fuente»: el conmutador solo existe
// con varias fuentes; encendido, el gráfico lleva una línea por sujeto y fuente (el
// trazo es la fuente), la tabla y el CSV cuentan lo mismo, y con más de tres sujetos
// se dice cuántos quedan fuera.

const exportCSV = vi.fn();
const ubic = (codigo: string): Sujeto => ({ tipo: "ubicacion", codigo });
const SUJETOS = ["28", "08", "41", "46"].map(ubic);
const ITEMS = [
  ["28", "Madrid"], ["08", "Barcelona"], ["41", "Sevilla"], ["46", "Valencia"],
].map(([clave, nombre]) => conBloque({ id: 1, clave, nombre, ganador: null, partidos: [], participacion: null } as unknown as ResultadoPlano) as ResultadoAmbito);

let NOMBRES: { id: string; fuente: { dataset: string }; nombre: string }[] = [];
let PEDIDO_POR_FUENTE = false;

const STATE = {
  dato: { metrica: { kind: "indicador", codigo: "poblacion" }, periodo: "2021", variante: null, dimensiones: null },
  setDato: vi.fn(),
  nivel: "provincia",
};

vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
// Los créditos de las fuentes históricas que se estén dibujando; vacío = el fichero de siempre.
let CREDITOS_FRONTERAS: unknown[] = [];
vi.mock("@/lib/query/useFronterasHist", () => ({ useFronterasHist: () => ({ creditos: CREDITOS_FRONTERAS }) }));
vi.mock("@/lib/query/useSujetos", () => ({
  useSujetos: () => ({
    ctx: { grupos: [], fusiones: [], hierarchy: null, nivel: "provincia", nombreAmbito: "España" },
    sujetos: SUJETOS.slice(0, 1),
  }),
}));
vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({
    indicadores: [{
      codigo: "poblacion", nombre: "Población", unidad: null, expresiones: [], fuentes: [],
      variantes: [{ clave: "{}", label: "Total", metadata: {}, niveles: [{ nivel: "provincia", periodos: ["2020", "2021"] }] }],
    }],
    vocabulario: [],
    loading: false,
  }),
}));
vi.mock("@/lib/query/useTerritoryData", () => ({ useTerritoryData: () => ({ itemsBase: ITEMS }) }));
vi.mock("@/lib/query/useEdicionCampo", () => ({
  useEdicionCampo: () => ({ editar: vi.fn(), bloqueoDe: () => undefined, origenDe: () => "real", etiquetaMotivo: String }),
}));
vi.mock("@/lib/query/useFuentesNombradas", () => ({ useFuentesNombradas: () => NOMBRES }));
vi.mock("@/components/charts/useAltoGrafico", () => ({ useAltoGrafico: (a: number) => a }));
vi.mock("@/components/charts/export", () => ({ exportCSV: (...a: unknown[]) => exportCSV(...a), exportSvgPng: vi.fn() }));
// El gráfico real necesita medir el DOM: aquí basta ver qué líneas recibe.
vi.mock("@/components/charts/LineChart", () => ({
  ALTO_GRAFICO: 260,
  default: ({ series }: { series: { label: string; color: string; dash?: string }[] }) => (
    <ul aria-label="líneas">
      {series.map((s) => (
        <li key={s.label} data-dash={s.dash ?? ""} data-color={s.color}>{s.label}</li>
      ))}
    </ul>
  ),
}));
vi.mock("@/lib/query/useSerieDato", () => ({
  useSerieDato: (visibles: Sujeto[], _ctx: unknown, opts: { porFuente?: boolean }) => {
    PEDIDO_POR_FUENTE = !!opts.porFuente;
    const clave = (s: Sujeto) => `u:${(s as { codigo: string }).codigo}`;
    const series = new Map(visibles.map((s) => [clave(s), [10, 11]]));
    return {
      metrica: { kind: "indicador", codigo: "poblacion" },
      periodosTodos: ["2020", "2021"],
      periodos: ["2020", "2021"],
      series,
      periodoActivoIdx: 1,
      itemPor: () => null,
      itemsDe: () => [],
      loading: false,
      porFuente: opts.porFuente
        ? [
            { id: "eurostat", posicion: 0, series: new Map(visibles.map((s) => [clave(s), [10, 11]])) },
            { id: "ine", posicion: 1, series: new Map(visibles.map((s) => [clave(s), [9, 12]])) },
          ]
        : null,
    };
  },
}));
import SeriesDatos from "@/components/panels/series/SeriesDatos";
import { creditosDeFronteras } from "@/lib/dominios/historico/atribucionFronteras";
import { ATRIBUCION_CSHAPES, CSHAPES } from "@/lib/__tests__/fixturesFronterasHist";
import { TOKENS_POR_DEFECTO } from "@/lib/map/tokensMapa";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

beforeEach(() => {
  NOMBRES = [];
  PEDIDO_POR_FUENTE = false;
  CREDITOS_FRONTERAS = [];
  exportCSV.mockClear();
});
afterEach(cleanup);

const lineas = () => within(screen.getByLabelText("líneas")).getAllByRole("listitem");
const anadir = (codigo: string) =>
  fireEvent.change(screen.getByLabelText("Añadir ubicación"), { target: { value: codigo } });

describe("SeriesDatos · CSV con una fuente histórica", () => {
  it("abre con su atribución: las columnas son los nombres de esa fuente", () => {
    CREDITOS_FRONTERAS = creditosDeFronteras(CSHAPES, null);
    render(<SeriesDatos />);
    fireEvent.click(screen.getByText("CSV"));
    const filas = exportCSV.mock.lastCall?.[2] as unknown[][];
    expect(filas[0]).toEqual([`# ${ATRIBUCION_CSHAPES}`]);
  });
});

describe("SeriesDatos · una línea por fuente", () => {
  it("con una sola fuente no hay conmutador y no se piden series por fuente", () => {
    render(<SeriesDatos />);
    expect(screen.queryByLabelText("Una línea por fuente")).toBeNull();
    expect(PEDIDO_POR_FUENTE).toBe(false);
    expect(lineas().map((l) => l.textContent)).toEqual(["Madrid"]);
  });

  it("encendido: una línea por fuente, la primaria continua y la otra discontinua; tabla y CSV igual", () => {
    NOMBRES = [
      { id: "eurostat", fuente: { dataset: "eurostat" }, nombre: "Eurostat" },
      { id: "ine", fuente: { dataset: "ine" }, nombre: "INE" },
    ];
    render(<SeriesDatos />);
    fireEvent.click(screen.getByLabelText("Una línea por fuente"));
    expect(PEDIDO_POR_FUENTE).toBe(true);
    expect(lineas().map((l) => [l.textContent, l.getAttribute("data-dash")])).toEqual([
      ["Madrid · Eurostat", ""],
      ["Madrid · INE", "6 3"],
    ]);
    // La tabla cuenta lo mismo que el gráfico, y esas filas no se editan.
    const tabla = screen.getByRole("table");
    expect(within(tabla).getByText("Madrid · INE")).toBeTruthy();
    expect(within(tabla).queryByLabelText(/^Editar/)).toBeNull();
    fireEvent.click(screen.getByText("CSV"));
    expect(exportCSV).toHaveBeenCalledWith(
      "series.csv",
      ["periodo", "Madrid · Eurostat", "Madrid · INE"],
      [["2020", 10, 9], ["2021", 11, 12]],
    );
  });

  it("con más de tres sujetos se dibujan tres y se dice cuántos quedan fuera", () => {
    NOMBRES = [
      { id: "eurostat", fuente: { dataset: "eurostat" }, nombre: "Eurostat" },
      { id: "ine", fuente: { dataset: "ine" }, nombre: "INE" },
    ];
    render(<SeriesDatos />);
    for (const c of ["08", "41", "46"]) anadir(c);
    fireEvent.click(screen.getByLabelText("Una línea por fuente"));
    expect(lineas()).toHaveLength(6);
    expect(screen.getByRole("note").textContent).toMatch(/3 primeros sujetos[\s\S]*1 fuera/);
  });
});

describe("SeriesDatos · paleta categórica (§4.2)", () => {
  it("cada sujeto, su --cat en orden fijo; ocultar uno no recolorea a los demás", () => {
    const cat = TOKENS_POR_DEFECTO.claro.cat;
    render(<SeriesDatos />);
    for (const c of ["08", "41"]) anadir(c);
    const colores = () => lineas().map((l) => [l.textContent, l.getAttribute("data-color")]);
    expect(colores()).toEqual([["Madrid", cat[0]], ["Barcelona", cat[1]], ["Sevilla", cat[2]]]);
    fireEvent.click(screen.getByRole("button", { name: "Barcelona" }));
    expect(colores()).toEqual([["Madrid", cat[0]], ["Sevilla", cat[2]]]);
  });
});
