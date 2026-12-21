import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

// La leyenda del mapa mirando una elección (fase 2, E15; antes, una rama por lente electoral en
// `MapLegend`, UI-66). Las piezas las registra el dominio electoral por `kind` de lente
// (`InterfazDominio.leyendas`) y la leyenda del núcleo las pinta sin saber de partidos. Se cortan
// los hooks de datos para montarla suelta, como en `components/__tests__/MapLegend.test.tsx`.

const PP = { sigla: "PP", color: "#1d4ed8", votos: 400, pct: 0.4, escanos: 3 };
const PSOE = { sigla: "PSOE", color: "#dc2626", votos: 320, pct: 0.32, escanos: 2 };
const fila = (codigo: string, ganador: typeof PP): ResultadoAmbito => (conBloque({
  id: Number(codigo), clave: codigo, nombre: codigo, ganador, partidos: [PP, PSOE], participacion: null,
}));
const ITEMS = [fila("01", PP), fila("02", PSOE), fila("03", PP)];

const STATE: Record<string, unknown> = {
  dato: { metrica: { kind: "resultado" } },
  lens: { kind: "ganador" },
  nivel: "provincia",
  savedQueries: [],
  fuenteFronteras: null,
};
vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@/lib/query/useTerritoryData", () => ({ useTerritoryData: () => ({ items: ITEMS }) }));
// Con el resultado electoral no hay coropleta: lo pinta la lente.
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
import { ganadoresDe } from "@/lib/dominios/electoral/coloresLente";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { conBloque } from "@/lib/__tests__/_bloque";

afterEach(() => {
  cleanup();
  STATE.lens = { kind: "ganador" };
});

const texto = () => document.body.textContent ?? "";

describe("leyenda del mapa mirando una elección", () => {
  it("ganador: los partidos que ganan alguna ubicación, una vez cada uno y en orden", () => {
    expect(ganadoresDe(ITEMS).map((g) => g.sigla)).toEqual(["PP", "PSOE"]);
    // Una fila sin bloque electoral no aporta ganador.
    expect(ganadoresDe([{ id: 9, clave: "09", nombre: "x" }])).toEqual([]);
    render(<ContenidoLeyenda conCreditos={false} />);
    expect(texto()).toContain("Partido ganador");
    expect(texto()).toContain("PP");
    expect(texto()).toContain("PSOE");
    expect(screen.queryByTestId("leyenda-politico")).toBeNull();
  });

  it("ganador con su ventaja: los mismos partidos y la nota de la intensidad", () => {
    STATE.lens = { kind: "ganador-gradual" };
    render(<ContenidoLeyenda conCreditos={false} />);
    expect(texto()).toContain("Ganador · ventaja sobre el 2º");
    expect(texto()).toContain("PSOE");
    expect(texto()).toContain("Apagado = victoria ajustada · intenso = victoria holgada");
  });

  it("participación: sus cinco clases con los cortes", () => {
    STATE.lens = { kind: "participacion" };
    render(<ContenidoLeyenda conCreditos={false} />);
    expect(screen.getByTestId("leyenda-participacion")).toBeTruthy();
    expect(texto()).not.toContain("Partido ganador");
  });

  it("podio: qué puesto pinta", () => {
    STATE.lens = { kind: "podio", rank: 2 };
    render(<ContenidoLeyenda conCreditos={false} />);
    expect(texto()).toContain("Color = partido en el puesto 2º de cada territorio");
  });
});
