/**
 * Las dos piezas que tocan a las fuentes históricas desde otros módulos: la capa punteada de
 * `ElectionMap` y el bloque de la leyenda que decide qué rótulo de cobertura se enseña.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { Map as MapaLibre } from "maplibre-gl";

const STATE = {
  dato: { metrica: null },
  lens: { kind: "politico" },
  nivel: "pais",
  savedQueries: [],
  fuenteFronteras: "cliopatria" as string | null,
  leyendaMovilAbierta: false,
  setLeyendaMovilAbierta: vi.fn(),
};

// MapLibre no arranca en jsdom, y la capa se prueba con un mapa falso.
vi.mock("maplibre-gl", () => ({ default: {} }));
vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@/lib/query/useTerritoryData", () => ({ useTerritoryData: () => ({ items: [] }) }));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({ metrica: null, reqProcedencia: null, periodoDe: () => null }),
}));
vi.mock("@/lib/query/useIndicadores", () => ({ useIndicadores: () => ({ indicadores: [] }) }));
vi.mock("@/lib/hooks/useClasesDelDato", () => ({ useClasesDelDato: () => null }));
vi.mock("@/lib/query/useCreditos", () => ({ useCreditos: () => ({}) }));
vi.mock("@/lib/query/useHistorico", () => ({
  useHistorico: () => ({ activo: true, cobertura: { anio: 1500, pct: 62, km2: null, nLindes: 10, nSinFecha: 0 } }),
}));
vi.mock("@/lib/query/useFronterasHist", () => ({ useFronterasHist: () => ({ creditos: [{ sourceId: "cliopatria" }] }) }));
vi.mock("@/components/procedencia/CreditosFuentes", () => ({ CreditosFuentes: () => null }));
vi.mock("@/components/procedencia/LinajePopover", () => ({ BotonFuenteDato: () => null }));
vi.mock("@/components/map/LeyendaFuente", () => ({ LeyendaFuenteActiva: () => null }));
vi.mock("@/components/map/LeyendaGobierno", () => ({ default: () => null }));
vi.mock("@/components/map/LeyendaFronterasHist", () => ({ LeyendaFronterasHist: () => <div data-testid="bloque-hist" /> }));

import MapLegend, { ContenidoLeyenda } from "@/components/map/MapLegend";
import { syncSegundaOpinion } from "@/components/ElectionMap";
import { rotuloCobertura } from "@/lib/core/historico";
import { t } from "@/lib/i18n";

afterEach(cleanup);

describe("cobertura en la leyenda", () => {
  const COBERTURA = { anio: 1500, pct: 62, km2: null, nLindes: 10, nSinFecha: 0 };

  it("con una interpretación no cuenta la cobertura de OHM, que no es suya", () => {
    STATE.fuenteFronteras = "cliopatria";
    render(<ContenidoLeyenda />);
    expect(screen.getByTestId("leyenda-cobertura").textContent).not.toContain(rotuloCobertura(COBERTURA));
    expect(screen.getByTestId("bloque-hist")).toBeTruthy();
  });

  it("con OHM sigue como estaba", () => {
    STATE.fuenteFronteras = "openhistoricalmap";
    render(<ContenidoLeyenda />);
    expect(screen.getByTestId("leyenda-cobertura").textContent).toContain(rotuloCobertura(COBERTURA));
  });

  it("el mapa de un año es del dominio histórico, en beta: el rótulo lleva su etiqueta", () => {
    for (const fuente of ["openhistoricalmap", "cliopatria"]) {
      STATE.fuenteFronteras = fuente;
      render(<ContenidoLeyenda />);
      const etiqueta = within(screen.getByTestId("leyenda-cobertura")).getByText(t("dominios.etiquetaBeta.texto"));
      expect(etiqueta.getAttribute("title"), fuente).toBe(t("dominios.etiquetaBeta.ayuda"));
      cleanup();
    }
  });
});

describe("altura de la leyenda", () => {
  it("con una fuente con licencia propia tiene tope y se desplaza, para no tapar los chips de la columna derecha", () => {
    render(<MapLegend />);
    const caja = screen.getByTestId("leyenda");
    expect(caja.className).toContain("max-h-[max(calc(100%-26rem),12rem)]");
    expect(caja.className).toContain("overflow-y-auto");
    // Con `pointer-events-none` la rueda iría al mapa y lo que sobra quedaría inalcanzable.
    expect(caja.className).toContain("pointer-events-auto");
  });
});

/** Lo mínimo de MapLibre que usa la capa, y lo que se le pide. */
function mapaFalso(conCapasBase = true) {
  const capas = new Map<string, Record<string, unknown>>();
  const fuentes = new Map<string, { datos: unknown; setData: (d: unknown) => void }>();
  const mapa = {
    // Cualquier otra capa existe si las capas base están puestas: la guarda solo mira si hay mapa.
    getLayer: (id: string) => capas.get(id) ?? (conCapasBase && !id.startsWith("segunda") ? {} : undefined),
    getSource: (id: string) => fuentes.get(id),
    addSource: (id: string, s: { data: unknown }) => {
      const f = {
        datos: s.data,
        setData(d: unknown) {
          f.datos = d;
        },
      };
      fuentes.set(id, f);
    },
    addLayer: (l: { id: string }) => capas.set(l.id, l),
  };
  return { mapa: mapa as unknown as MapaLibre, capas, fuentes };
}

describe("la capa de la segunda opinión", () => {
  const fc: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

  it("es una línea punteada sin relleno, sobre sus propios datos", () => {
    const { mapa, capas, fuentes } = mapaFalso();
    syncSegundaOpinion(mapa, fc, "#123456");
    const capa = capas.get("segunda-opinion-line") as { type: string; paint: Record<string, unknown> };
    expect(capa.type).toBe("line");
    expect(capa.paint["line-dasharray"]).toBeTruthy();
    expect(capa.paint["line-color"]).toBe("#123456");
    expect(Object.keys(capa.paint).some((k) => k.startsWith("fill"))).toBe(false);
    expect(fuentes.get("segunda-opinion")?.datos).toBe(fc);
  });

  it("al quitarla se queda vacía, sin recrear nada", () => {
    const { mapa, capas, fuentes } = mapaFalso();
    syncSegundaOpinion(mapa, fc, "#123456");
    const capa = capas.get("segunda-opinion-line");
    syncSegundaOpinion(mapa, null, "#123456");
    expect(capas.get("segunda-opinion-line")).toBe(capa);
    expect((fuentes.get("segunda-opinion")?.datos as GeoJSON.FeatureCollection).features).toEqual([]);
  });

  it("sin las capas base aún no hace nada: las pone `apply()` al crearlas", () => {
    const { mapa, capas } = mapaFalso(false);
    syncSegundaOpinion(mapa, fc, "#123456");
    expect(capas.size).toBe(0);
  });
});
