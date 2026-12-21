import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { catalogo, instalarCatalogo, type CatalogoMedidas, type DescriptorLente, type Lens } from "@/lib/core/medida";
import { construirFicha } from "@/lib/core/tooltip";
import type { Fila } from "@/lib/core/fila";
import type { Dominio, InterfazDominio } from "@/lib/dominios/tipos";

// Un dominio que no existe en la app registra una lente, la pieza de su leyenda y una fila de la
// ficha de hover (fase 2, E15). Mirando lo suyo, la leyenda del mapa pinta su pieza y la ficha
// cuenta su fila, sin una línea de `MapLegend` ni de `construirFicha` que lo nombre: todo sale
// del registro (catálogo e interfaz). Lo único doblado es lo que pide datos y el store.

const S = vi.hoisted(() => {
  const lente = {
    kind: "sintetica",
    dominio: "sintetico",
    codifica: null,
    claveRotulo: "nucleo.lens.politico.label",
    opciones: [{ kind: "sintetica" }],
    aTexto: () => "sintetica",
    deTexto: () => ({ kind: "sintetica" }),
    validar: () => ({ kind: "sintetica" }),
    modoMapa: () => ({ kind: "politico" }),
    admiteCartografia: () => true,
  } as unknown as DescriptorLente;
  const dominio = {
    id: "sintetico",
    claveNombre: "dominios.historico.nombre",
    estado: "estable",
    rutasApi: [],
    lentes: [lente],
  } as unknown as Dominio;
  const interfaz: InterfazDominio = {
    id: "sintetico",
    ficha: (fila: Fila) => {
      const sintetico = columnas(fila).indicadores?.sintetico;
      return sintetico != null ? { filas: [{ label: "Sintética", valor: String(sintetico) }], extra: [] } : null;
    },
    leyendas: {
      sintetica: ({ lente: l, filas }: { lente: Lens; filas: readonly Fila[] }) => (
        <div data-testid="leyenda-sintetica">{`${l.kind} · ${filas.length} ubicaciones`}</div>
      ),
    },
  };
  return { lente, dominio, interfaz, catalogo: null as CatalogoMedidas | null };
});

vi.mock("@/lib/dominios/interfaz", async () => {
  const real = await vi.importActual<typeof import("@/lib/dominios/interfaz")>("@/lib/dominios/interfaz");
  const { crearRegistro, TODOS } = await vi.importActual<typeof import("@/lib/dominios/registro")>("@/lib/dominios/registro");
  const registro = crearRegistro([...TODOS, S.dominio], new Set());
  S.catalogo = registro.catalogo;
  return {
    ...real,
    INTERFAZ: real.crearInterfaz(registro, [...TODOS.map((d) => d.id), "sintetico"], [...real.INTERFACES, S.interfaz]),
  };
});
vi.mock("@/lib/hooks/useDominioActivo", () => ({ useDominioActivo: () => S.dominio }));

const STATE = {
  dato: { metrica: null },
  lens: { kind: "sintetica" },
  nivel: "provincia",
  savedQueries: [],
  fuenteFronteras: null,
};
const ITEMS: Fila[] = [
  conColumnas({ id: 1, clave: "08", nombre: "Barcelona", indicadores: { sintetico: 7 } }),
  conColumnas({ id: 2, clave: "28", nombre: "Madrid", indicadores: { sintetico: 9 } }),
];
vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@/lib/query/useTerritoryData", () => ({ useTerritoryData: () => ({ items: ITEMS }) }));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({ metrica: null, reqProcedencia: null, periodoDe: () => null }),
}));
vi.mock("@/lib/query/useIndicadores", () => ({ useIndicadores: () => ({ indicadores: [] }) }));
vi.mock("@/lib/hooks/useClasesDelDato", () => ({ useClasesDelDato: () => null }));
vi.mock("@/lib/query/useCreditos", () => ({ useCreditos: () => ({}) }));
vi.mock("@/lib/query/useHistorico", () => ({ useHistorico: () => ({ activo: false, cobertura: null }) }));
vi.mock("@/lib/query/useFronterasHist", () => ({ useFronterasHist: () => ({ creditos: [] }) }));
vi.mock("@/components/procedencia/CreditosFuentes", () => ({ CreditosFuentes: () => null }));
vi.mock("@/components/procedencia/LinajePopover", () => ({ BotonFuenteDato: () => null }));
vi.mock("@/components/map/LeyendaFuente", () => ({ LeyendaFuenteActiva: () => null }));

import { ContenidoLeyenda } from "@/components/map/MapLegend";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";

// El catálogo del build con el dominio sintético: la leyenda casa la lente con el dato con él.
let antes: CatalogoMedidas;
beforeAll(() => {
  antes = catalogo();
  instalarCatalogo(S.catalogo!);
});
afterAll(() => instalarCatalogo(antes));
afterEach(cleanup);

describe("un dominio sintético en el lienzo", () => {
  it("la leyenda pinta la pieza que registra para su lente, con las filas del mapa", () => {
    render(<ContenidoLeyenda />);
    expect(screen.getByTestId("leyenda-sintetica").textContent).toBe("sintetica · 2 ubicaciones");
    // Ni la del mapa político ni ninguna electoral.
    expect(screen.queryByTestId("leyenda-politico")).toBeNull();
    expect(screen.queryByTestId("leyenda-participacion")).toBeNull();
  });

  it("la ficha de hover compone la fila que aporta, tras las del núcleo", () => {
    const [barcelona] = ITEMS;
    const dato = { label: "Población", valor: 5_700_000, tipo: "entero" as const };
    const ficha = construirFicha(barcelona, {
      nivelLabel: "Provincia",
      dato,
      aportacion: INTERFAZ.ficha("sintetico", barcelona, { dato, comparacion: null, locale: "es" }),
    });
    expect(ficha.filas.map((f) => [f.label, f.valor])).toEqual([
      ["Población", "5.700.000"],
      ["Sintética", "7"],
    ]);
    // Mirando otro dominio (o ninguno), su fila no sale.
    expect(INTERFAZ.ficha(null, barcelona, { dato, comparacion: null, locale: "es" })).toBeNull();
    expect(INTERFAZ.ficha("electoral", barcelona, { dato, comparacion: null, locale: "es" })).toBeNull();
  });
});
