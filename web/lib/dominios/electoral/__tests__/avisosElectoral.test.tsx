import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { anunciarUbicaciones, useCanalUbicaciones } from "@/lib/map/modoUbicaciones";
import type { Dominio } from "@/lib/dominios/tipos";
import { manifiestoElectoral } from "@/lib/dominios/electoral/manifiesto";
import { desdeFilaPlana } from "@/lib/dominios/electoral/tipos";
import type { Fila } from "@/lib/core/fila";
import { marcasTiempoElectoral } from "@/lib/dominios/electoral/tiempo";

// Los avisos del lienzo mirando una elección (fase 2, E15; antes, ramas `dominio === "elecciones"`
// y un `switch` por lente en `AvisosVista`). El periodo lo nombra el dominio electoral, que lleva
// el cursor de la cinta (`Dominio.marcasTiempo`, su `rotulo`: la elección activa; fase 4, D10) y el valor de cada ubicación es el de la
// medida que pinta la lente (`DescriptorLente.valor`: el ganador, la participación). Los hooks se
// sustituyen por un estado que el test mueve a mano, como en `components/__tests__/AvisosVista`.

type Item = Record<string, unknown> & { clave: string };

let store: Record<string, unknown>;
let eje: Record<string, unknown>;
let territorio: { items: Item[]; loading: boolean };
let activo: Pick<Dominio, "id"> | null;

vi.mock("@/lib/store", () => ({
  useAppStore: Object.assign((sel: (s: Record<string, unknown>) => unknown) => sel(store), { getState: () => store }),
}));
vi.mock("@/lib/query/useIndicadores", () => ({ useIndicadores: () => ({ indicadores: [], loading: false }) }));
vi.mock("@/lib/query/useHierarchy", () => ({
  useHierarchy: () => ({
    hierarchy: {
      level: (n: string) => (n === "provincia" ? { labelPlur: "Provincias", labelSing: "Provincia" } : null),
      childLevel: () => null,
      parentOf: () => null,
    },
    isLoading: false,
  }),
}));
vi.mock("@/lib/query/useTerritoryData", () => ({ useTerritoryData: () => territorio }));
// Con el resultado electoral no hay coropleta: lo pinta la lente.
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({ metrica: null, enriquecer: (items: Item[]) => items }),
}));
vi.mock("@/lib/query/useEjeTiempo", () => ({ useEjeTiempo: () => eje }));
vi.mock("@/lib/hooks/useDominioActivo", () => ({ useDominioActivo: () => activo }));

import AvisosVista, { ESPERA_AVISO_MS } from "@/components/workbench/AvisosVista";

const ELECCIONES = [
  { id: "g2019", denominacion: "Generales noviembre 2019", fecha: "2019-11-10", jurisdiccion_id: "ES-CD", pais: "ES" },
  { id: "g2023", denominacion: "Generales 2023", fecha: "2023-07-23", jurisdiccion_id: "ES-CD", pais: "ES" },
];
/** El cursor del dominio electoral con esta lista y esta elección activa. */
const cursorCon = (eleccionId: string) => marcasTiempoElectoral({ respuesta: ELECCIONES, estado: eleccionId }).cursor;
const region = () => screen.getByRole("status");
const esperar = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const soria = { tipo: "ubicacion", codigo: "42", nombre: "Soria", props: null, indice: 3, total: 52, entrada: false } as const;

beforeEach(() => {
  vi.useFakeTimers();
  useCanalUbicaciones.setState({ anuncio: null, ordenTabla: null });
  store = { nivel: "provincia", lens: { kind: "ganador" }, vistaUrlPendiente: false };
  activo = { id: manifiestoElectoral.id };
  territorio = {
    items: [
      // Con su bloque electoral entero: el valor de la lente se lee del resultado.
      desdeFilaPlana({
        clave: "42", nombre: "Soria", ganador: { sigla: "PP" }, partidos: [],
        participacion: { censo: 70_000, votantes: 45_500, validos: 45_000, blancos: 400, nulos: 100, pct: 0.65 },
      } as unknown as Fila) as unknown as Item,
    ],
    loading: false,
  };
  eje = {
    anio: 2019,
    ejeDeDatos: false,
    resolucion: null,
    tick: undefined,
    datasets: { nombre: (d: string) => d },
    cursor: cursorCon("g2019"),
    cargando: false,
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("avisos del lienzo mirando una elección", () => {
  it("el periodo es la elección activa, por su denominación; sin ella, el año", () => {
    expect(cursorCon("g2023").rotulo(2023, "es")).toBe("Generales 2023");
    expect(cursorCon("otra").rotulo(2023, "es")).toBe("2023");
  });

  it("al cambiar de elección dice la elección; al cambiar de lente, la vista entera, sin contar cobertura", () => {
    const { rerender } = render(<AvisosVista />);
    esperar(ESPERA_AVISO_MS);

    eje = { ...eje, anio: 2023, cursor: cursorCon("g2023") };
    rerender(<AvisosVista />);
    esperar(ESPERA_AVISO_MS);
    expect(region().textContent).toBe("Generales 2023");

    store = { ...store, lens: { kind: "participacion" } };
    rerender(<AvisosVista />);
    esperar(ESPERA_AVISO_MS);
    expect(region().textContent).toBe("Ahora: Participación por provincias, Generales 2023");
  });

  it("el valor de una ubicación es el que pinta la lente: el ganador o la participación", () => {
    render(<AvisosVista />);
    act(() => anunciarUbicaciones(soria));
    expect(region().textContent).toBe("Soria, provincia. PP. Generales noviembre 2019. 3 de 52 en el orden actual");

    store = { ...store, lens: { kind: "participacion" } };
    cleanup();
    render(<AvisosVista />);
    act(() => anunciarUbicaciones({ ...soria, indice: 4 }));
    expect(region().textContent).toBe("Soria, provincia. 65,0 %. Generales noviembre 2019. 4 de 52 en el orden actual");
  });

  it("con el podio no dice valor (no lo declara su lente); una ubicación sin resultado, sin dato", () => {
    store = { ...store, lens: { kind: "podio", rank: 2 } };
    render(<AvisosVista />);
    act(() => anunciarUbicaciones(soria));
    expect(region().textContent).toBe("Soria, provincia. Generales noviembre 2019. 3 de 52 en el orden actual");

    store = { ...store, lens: { kind: "ganador" } };
    territorio = { items: [{ clave: "42", nombre: "Soria" }], loading: false };
    cleanup();
    render(<AvisosVista />);
    act(() => anunciarUbicaciones({ ...soria, indice: 5 }));
    expect(region().textContent).toBe("Soria, provincia. Sin dato. Generales noviembre 2019. 5 de 52 en el orden actual");
  });
});
