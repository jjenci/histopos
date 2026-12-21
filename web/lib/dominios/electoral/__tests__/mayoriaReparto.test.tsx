/**
 * La mayoría del resumen de Reparto es la de la cámara que se reparte (UI-49): `floor(total/2)+1`
 * de sus escaños, no el «may. 176» del Congreso escrito en el texto. Con escaños editados en un
 * escenario u otra cámara, el rótulo mentía.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { mayoriaAbsoluta } from "../escanosPublicados";
import { en } from "@/lib/i18n/en";
import { es } from "@/lib/i18n/es";

/** Los escaños que reparte el simulador doblado: los de la cámara de cada prueba. */
const REPARTO = vi.hoisted(() => ({ totales: {} as Record<string, number> }));

const STATE: Record<string, unknown> = {
  activeVersionId: "real",
  eleccionId: "e",
  eleccionActiva: null,
  simVersions: [],
};
vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@/lib/dominios/electoral/useSimulacion", () => ({
  useBaseDeEdicion: () => ({
    isLoading: false,
    circunscripciones: [{ clave: "01", escanos: 1, votos_validos: 1, votos_por_partido: { A: 1 } }],
    partidos: [
      { sigla: "A", color: "#1f77b4" },
      { sigla: "B", color: "#d62728" },
    ],
  }),
}));
vi.mock("@/lib/dominios/electoral/motor/swing", () => ({
  simular: () => ({
    totales: REPARTO.totales,
    votosNacional: Object.fromEntries(Object.keys(REPARTO.totales).map((k) => [k, 1000])),
  }),
}));
vi.mock("@/components/procedencia/LinajePopover", () => ({ BotonFuenteElectoral: () => null }));

import RepartoPanel from "@/lib/dominios/electoral/ui/RepartoPanel";

afterEach(cleanup);

describe("Reparto: la mayoría de la cámara que se reparte", () => {
  it("con una cámara de 350, «may. 176»", () => {
    REPARTO.totales = { A: 180, B: 170 };
    render(<RepartoPanel />);
    expect(screen.getByText("350 esc. · may. 176")).toBeTruthy();
  });

  it("con una de 120, «may. 61»", () => {
    REPARTO.totales = { A: 70, B: 50 };
    render(<RepartoPanel />);
    expect(screen.getByText("120 esc. · may. 61")).toBeTruthy();
    expect(screen.queryByText(/may\. 176/)).toBeNull();
  });

  it("es floor(total/2)+1, también con un total impar", () => {
    expect([350, 120, 208, 21, 0].map(mayoriaAbsoluta)).toEqual([176, 61, 105, 11, 1]);
  });

  it("sin el literal 176 ni en el panel ni en los textos", () => {
    const fuente = fs.readFileSync(path.join(__dirname, "../ui/RepartoPanel.tsx"), "utf8");
    expect(fuente).not.toMatch(/\b176\b/);
    for (const d of [es, en]) {
      expect(d.paneles.reparto.resumen).not.toMatch(/176/);
      expect(d.paneles.reparto.resumen).toContain("{mayoria}");
    }
  });
});
