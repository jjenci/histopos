import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import type { ResolucionFuente } from "@/lib/core/resolucionFuente";
import { construirEje, type CoberturaFuente } from "@/lib/core/ejeTiempo";

// `LeyendaFuente` es presentacional, pero su módulo también exporta las versiones
// conectadas al store; se corta esa dependencia para montarla suelta.
vi.mock("@/lib/query/useEjeTiempo", () => ({ useEjeTiempo: () => ({}) }));
vi.mock("@/lib/store", () => ({ useAppStore: () => null }));

import { LeyendaFuente, type EjeParaLeyenda } from "@/components/map/LeyendaFuente";

afterEach(cleanup);

// La leyenda del mapa dice de qué fuente sale el dato del año que se mira.

const COBERTURA: CoberturaFuente[] = [
  { sourceId: "fm_v", dataset: "imf_fm", estado: "vigente", rangos: [[1990, 2026]], orden: 0 },
  { sourceId: "weo_v", dataset: "imf_weo", estado: "vigente", rangos: [[1980, 2026]], orden: 1 },
  { sourceId: "fpp_v", dataset: "imf_fpp", estado: "vigente", rangos: [[1900, 2020]], orden: 2 },
];
const NOMBRES: Record<string, string> = {
  imf_fm: "Fiscal Monitor", imf_weo: "World Economic Outlook", imf_fpp: "Fiscal Policy Panel",
};
const f = (dataset: string, servible = true) => ({
  sourceId: `${dataset}_v`, dataset, nombre: NOMBRES[dataset], vintage: null, servible,
});

const irAAnio = vi.fn();

function eje(anio: number, resolucion: ResolucionFuente | null, periodoServido: string | null = null): EjeParaLeyenda {
  const construido = construirEje({
    cobertura: COBERTURA, aniosHist: [], historicoActivo: false,
    anioActual: 2026, anioCursor: anio,
  });
  return {
    eje: construido,
    anio,
    tick: construido.ticks.find((t) => t.anio === anio),
    irAAnio,
    datasets: {
      codigos: Object.keys(NOMBRES),
      nombre: (d: string) => NOMBRES[d] ?? d,
      color: (d: string) => `color-${d}`,
    },
    resolucion,
    periodoServido,
    ejeDeDatos: true,
    historicoActivo: false,
  };
}

describe("LeyendaFuente", () => {
  it("dice cuando las fronteras de la época no existen y se sirven las actuales (143)", () => {
    render(
      <LeyendaFuente
        eje={eje(2015, {
          anio: 2015, usada: f("imf_fm"), preferida: f("imf_fm"), explicita: false,
          sustitucion: null, alternativas: [], sinDato: false,
          referencia: { pedida: "epoca", servida: "actual" },
        })}
        preferida={false}
        onElegir={vi.fn()}
      />,
    );
    expect(screen.getByTestId("aviso-referencia").textContent).toBe(
      "Fronteras de la época no disponibles: se muestran las actuales",
    );
  });

  it("nombra la fuente en uso y ofrece las demás que tienen ese año", () => {
    const onElegir = vi.fn();
    render(
      <LeyendaFuente
        eje={eje(2015, {
          anio: 2015, usada: f("imf_fm"), preferida: f("imf_fm"), explicita: false,
          sustitucion: null, alternativas: [f("imf_weo"), f("imf_fpp")], sinDato: false,
        })}
        preferida={false}
        onElegir={onElegir}
      />,
    );
    expect(screen.getByTestId("leyenda-fuente").dataset.estado).toBe("normal");
    expect(screen.getByText("Fiscal Monitor")).toBeTruthy();
    expect(screen.getByText("También en 2015:")).toBeTruthy();
    expect(screen.queryByTestId("aviso-sustitucion")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "World Economic Outlook" }));
    expect(onElegir).toHaveBeenCalledWith("imf_weo");
    // Sin fuente elegida a mano no hay nada que soltar.
    expect(screen.queryByText("Volver a la fuente automática")).toBeNull();
  });

  it("avisa cuando sustituye a la fuente que el usuario eligió, y por qué", () => {
    const onElegir = vi.fn();
    render(
      <LeyendaFuente
        eje={eje(1985, {
          anio: 1985, usada: f("imf_weo"), preferida: f("imf_fm"), explicita: true,
          sustitucion: { de: f("imf_fm"), motivo: "no_cubre_anio" },
          alternativas: [f("imf_fpp")], sinDato: false,
        })}
        preferida
        onElegir={onElegir}
      />,
    );
    expect(screen.getByTestId("leyenda-fuente").dataset.estado).toBe("sustituida");
    expect(screen.getByTestId("aviso-sustitucion").textContent).toBe(
      "Sustituye a Fiscal Monitor: no cubre 1985",
    );
    fireEvent.click(screen.getByText("Volver a la fuente automática"));
    expect(onElegir).toHaveBeenCalledWith(null);
  });

  it("en automático el relevo se cuenta sin alarma", () => {
    render(
      <LeyendaFuente
        eje={eje(1950, {
          anio: 1950, usada: f("imf_fpp"), preferida: f("imf_fm"), explicita: false,
          sustitucion: { de: f("imf_fm"), motivo: "no_cubre_anio" }, alternativas: [], sinDato: false,
        })}
        preferida={false}
        onElegir={vi.fn()}
      />,
    );
    expect(screen.getByTestId("leyenda-fuente").dataset.estado).toBe("relevo");
    expect(screen.getByTestId("aviso-sustitucion").textContent).toBe(
      "En lugar de Fiscal Monitor: no cubre 1950",
    );
  });

  it("distingue «no publica a este nivel» de «no cubre el año»", () => {
    render(
      <LeyendaFuente
        eje={eje(2015, {
          anio: 2015, usada: f("imf_fm"), preferida: f("imf_weo"), explicita: true,
          sustitucion: { de: f("imf_weo"), motivo: "no_cubre_nivel" }, alternativas: [], sinDato: false,
        })}
        preferida
        onElegir={vi.fn()}
      />,
    );
    expect(screen.getByTestId("aviso-sustitucion").textContent).toBe(
      "Sustituye a World Economic Outlook: no publica a este nivel",
    );
  });

  it("una alternativa cerrada por licencia se enseña pero no se puede elegir", () => {
    const onElegir = vi.fn();
    render(
      <LeyendaFuente
        eje={eje(2015, {
          anio: 2015, usada: f("imf_fm"), preferida: f("imf_fm"), explicita: false,
          sustitucion: null, alternativas: [f("imf_weo", false)], sinDato: false,
        })}
        preferida={false}
        onElegir={onElegir}
      />,
    );
    const boton = screen.getByRole("button", { name: "World Economic Outlook" });
    expect(boton).toHaveProperty("disabled", true);
    fireEvent.click(boton);
    expect(onElegir).not.toHaveBeenCalled();
  });

  it("sin dato: lo dice del año pedido y lleva al más cercano que sí lo tiene", () => {
    render(
      <LeyendaFuente
        eje={eje(1850, {
          anio: 1850, usada: null, preferida: f("imf_fm"), explicita: false,
          sustitucion: null, alternativas: [], sinDato: true,
        })}
        preferida={false}
        onElegir={vi.fn()}
      />,
    );
    expect(screen.getByTestId("leyenda-fuente").dataset.estado).toBe("sin-dato");
    expect(screen.getByText("Sin dato para 1850")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "1900 ›" }));
    expect(irAAnio).toHaveBeenCalledWith(1900);
  });

  it("nombra el periodo servido cuando no es el año a secas", () => {
    const res: ResolucionFuente = {
      anio: 2015, usada: f("imf_fm"), preferida: f("imf_fm"), explicita: false,
      sustitucion: null, alternativas: [], sinDato: false,
    };
    const { unmount } = render(<LeyendaFuente eje={eje(2015, res, "2015-M12")} preferida={false} onElegir={vi.fn()} />);
    expect(screen.getByText("· 12/15")).toBeTruthy();
    unmount();
    render(<LeyendaFuente eje={eje(2015, res, "2015")} preferida={false} onElegir={vi.fn()} />);
    expect(screen.queryByText(/·/)).toBeNull();
  });

  it("sin respuesta del servidor todavía, usa la previsión del catálogo", () => {
    render(<LeyendaFuente eje={eje(1985, null)} preferida={false} onElegir={vi.fn()} />);
    // En 1985 el Fiscal Monitor aún no llega: la primera que cubre es el WEO.
    expect(screen.getByText("World Economic Outlook")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fiscal Policy Panel" })).toBeTruthy();
  });
});
