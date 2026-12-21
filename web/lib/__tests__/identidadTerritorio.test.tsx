// IDENTIDAD DE LO QUE ENTREGA EL PUNTO ÚNICO A LA VISTA (fase 4, D6b; regla «Refactores del punto único:
// identidad de los memos», 2026-11-25). D6b mete los miembros de otro nivel de los grupos en la petición
// del nivel de la vista (`u=`): lo que cuelga de `useTerritoryData` (sus filas, su geometría, las filas
// de la base) y del dato activo (el enriquecedor) no puede cambiar de referencia ni recalcularse más que
// antes al arrastrar el año, cambiar de dato, seleccionar y deseleccionar, y abrir y cerrar el Inspector.
// Se cuentan los cambios de identidad de esas salidas, con la red doblada (los datos de «mismo valor»),
// sin grupos y con un grupo con un miembro de otro nivel (el municipio de Madrid con Burgos). Los
// números son los de la base de D6b (3788d22e), medidos con este mismo test en una copia de ese árbol:
// sin grupo, el mismo recuento en todo; con el grupo, el mismo en las filas, la geometría y el
// enriquecedor, y el enriquecedor de los miembros de otro nivel (`enriquecerFuera`, que la base no
// tiene: allí cuenta 1) cambia exactamente cuando cambia el enriquecedor (cuando llega o cambia el dato).

import { act, cleanup, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { TerritoryDataProvider } from "@/lib/query/TerritoryDataProvider";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import InspectorPanel from "@/components/panels/InspectorPanel";
import type { SelectionGroup } from "@/lib/types";
import { instalarRedDoble, trasCalma } from "./_redDoble";
import { CLAVE_MUNICIPIO } from "./_paisesPorClave";
import { aplicar, claveProvincia, INICIAL, POBLACION_TOTAL, responderMismoValor } from "./_mismoValor";

vi.mock("@/lib/query/useCeldasDeUnidades", () => ({
  useCeldasDeUnidades: () => ({ porToken: new Map(), cargando: false, error: null }),
}));
vi.mock("@/lib/query/useFronterasHist", () => ({
  useFronterasHist: () => ({ principal: null, segunda: null, creditos: [], estado: "ok" }),
}));

const BURGOS = claveProvincia("09");
const GRUPO: SelectionGroup = {
  id: "g-id", label: "Burgos y Madrid ciudad", color: "#1f77b4",
  miembros: [{ nivel: "provincia", codigo: BURGOS }, { nivel: "municipio", codigo: CLAVE_MUNICIPIO["28079"] }],
};

type Cuenta = Record<"items" | "itemsBase" | "geom" | "filasNivel" | "enriquecer" | "enriquecerFuera", number>;

async function contar(grupos: SelectionGroup[]): Promise<Cuenta[]> {
  aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos });
  instalarRedDoble(responderMismoValor);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const cuenta: Cuenta = { items: 0, itemsBase: 0, geom: 0, filasNivel: 0, enriquecer: 0, enriquecerFuera: 0 };
  // Los valores de la última lectura, fuera de React: cada render cuenta los que han cambiado.
  const previos = new Map<keyof Cuenta, unknown>();
  const anotar = (k: keyof Cuenta, v: unknown) => {
    if (previos.has(k) && previos.get(k) === v) return;
    previos.set(k, v);
    cuenta[k]++;
  };
  /** Cuenta los cambios de identidad de las salidas de la vista en cada render. */
  function Contador() {
    const td = useTerritoryData();
    const activo = useDatoActivo();
    anotar("items", td.items);
    anotar("itemsBase", td.itemsBase);
    anotar("geom", td.geom);
    anotar("filasNivel", td.filasNivel);
    anotar("enriquecer", activo.enriquecer);
    // No existe antes de D6b: en la base cuenta una vez (`undefined`).
    anotar("enriquecerFuera", (activo as { enriquecerFuera?: unknown }).enriquecerFuera);
    return null;
  }
  const arbol = (inspector: boolean) => (
    <QueryClientProvider client={qc}>
      <TerritoryDataProvider>
        <Contador />
        {inspector ? <InspectorPanel /> : null}
      </TerritoryDataProvider>
    </QueryClientProvider>
  );
  const { rerender, unmount } = render(arbol(false));
  const fotos: Cuenta[] = [];
  const paso = async (f: () => void) => {
    act(f);
    await trasCalma(qc);
    fotos.push({ ...cuenta });
  };
  try {
    await trasCalma(qc);
    fotos.push({ ...cuenta });
    // Arrastrar el año, cambiar de dato y volver.
    await paso(() => useAppStore.getState().setDato({ periodo: "2022" }));
    await paso(() => useAppStore.getState().setDato({ periodo: "2023" }));
    await paso(() => useAppStore.getState().setDato({ metrica: { kind: "indicador", codigo: "pib" }, dimensiones: { conversion: "ninguna", moneda: "EUR", normalizacion: "per_capita", precios: "corrientes" } }));
    await paso(() => useAppStore.getState().setDato({ metrica: { kind: "indicador", codigo: "poblacion" }, dimensiones: { normalizacion: "total" } }));
    // Seleccionar y deseleccionar.
    await paso(() => useAppStore.getState().select(BURGOS));
    await paso(() => useAppStore.getState().select(null));
    // Abrir y cerrar el Inspector.
    await paso(() => rerender(arbol(true)));
    await paso(() => rerender(arbol(false)));
    // Un repintado sin cambios no recalcula nada.
    await paso(() => rerender(arbol(false)));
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
  cleanup();
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
});

describe("identidad de lo que entrega el punto único a la vista (D6b)", () => {
  it("sin grupos: cargar, arrastrar el año, cambiar de dato, seleccionar, abrir y cerrar el Inspector, repintar", async () => {
    expect(await contar([])).toMatchSnapshot();
  }, 120_000);

  it("con un grupo con un miembro de otro nivel: lo mismo", async () => {
    expect(await contar([GRUPO])).toMatchSnapshot();
  }, 120_000);
});
