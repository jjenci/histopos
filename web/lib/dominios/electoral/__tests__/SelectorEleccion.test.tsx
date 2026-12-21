import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Eleccion } from "@/lib/types";

// El selector de elección de la ficha «Dato» con Senado, europeas y municipales (tarea
// 11): la primera lista agrupa por país, con el tipo dentro y España primero, y debajo
// va la regla de la elección activa. Es del dominio electoral (UI-62): lo pone en el hueco
// `fichaDato` mirando una elección (movido de `components/__tests__/`, fase 2, E14).

const regla = (metodo: string, umbral_pct: number | null, umbral_ambito: string | null, magnitud_origen: string) => ({
  metodo, umbral_pct, umbral_ambito, magnitud_origen,
});
const base = { vueltas: 1, tiers: [1], pais: "ES", pais_iso3: "ESP" };
const CD: Eleccion = {
  ...base, id: "generales-2019-11-10", tipo: "generales", fecha: "2019-11-10", denominacion: "Generales 10N 2019",
  jurisdiccion_id: "ES-CD", escanos_totales: 350, sistema: "lista_pr", camara: "Congreso de los Diputados",
  regla: regla("dhondt", 0.03, "circunscripcion", "fija"),
};
const SE: Eleccion = {
  ...base, id: "senado-2019-11-10", tipo: "senado", fecha: "2019-11-10", denominacion: "Senado 10N 2019",
  jurisdiccion_id: "ES-SE", escanos_totales: 208, sistema: "voto_limitado", camara: "Senado (eleccion directa)",
  regla: regla("voto_limitado", null, null, "fija"),
};
const EP: Eleccion = {
  ...base, id: "europeas-2019-05-26", tipo: "europeas", fecha: "2019-05-26", denominacion: "Europeas 26M 2019",
  jurisdiccion_id: "ES-EP", escanos_totales: 54, sistema: "lista_pr", camara: "Parlamento Europeo (circunscripcion Espana)",
  regla: regla("dhondt", null, null, "fichero"),
};
const MU: Eleccion = {
  ...base, id: "municipales-2019-05-26", tipo: "municipales", fecha: "2019-05-26", denominacion: "Municipales 26M 2019",
  jurisdiccion_id: "ES-MU", escanos_totales: null, sistema: "lista_pr", camara: "Ayuntamientos",
  regla: regla("dhondt", 0.05, "circunscripcion", "poblacion"),
};
const DE: Eleccion = {
  id: "de-bundestag-2025-02-23", tipo: "generales", fecha: "2025-02-23", denominacion: "Bundestag 2025",
  jurisdiccion_id: "DE-BT", pais: "DE", vueltas: 1, escanos_totales: 630, tiers: [1, 2], pais_iso3: "DEU",
  sistema: "mmp", camara: "Bundestag", regla: null,
};
const TODAS = [DE, CD, SE, EP, MU];

const elegirEleccion = vi.fn();
const STATE: Record<string, unknown> = {
  eleccionId: SE.id, elegirEleccion, vuelta: 1, tier: 1, setVuelta: vi.fn(), setTier: vi.fn(),
};
vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@/lib/dominios/electoral/useElecciones", () => ({
  useElecciones: () => ({ todas: TODAS, activa: TODAS.find((e) => e.id === STATE.eleccionId) ?? null }),
}));

import SelectorEleccion from "@/lib/dominios/electoral/ui/SelectorEleccion";
import { vaciarCatalogoElectoral } from "@/lib/dominios/electoral/catalogo";
import { registrarCatalogoDeLaBd } from "./_catalogoElectoral";

// El orden, los rótulos de cámara y el método salen del catálogo de la BD (fase 5, P5); en la app,
// `useElecciones` no da la lista hasta tenerlo.
beforeAll(() => registrarCatalogoDeLaBd({ ingles: false }));
afterAll(vaciarCatalogoElectoral);

afterEach(() => {
  cleanup();
  elegirEleccion.mockClear();
  STATE.eleccionId = SE.id;
});

describe("SelectorEleccion por país y tipo", () => {
  it("un <optgroup> España con los cuatro tipos en orden, y luego Alemania", () => {
    render(<SelectorEleccion />);
    const sel = screen.getByLabelText("País y tipo de elección") as HTMLSelectElement;
    const grupos = sel.querySelectorAll("optgroup");
    expect([...grupos].map((g) => g.label)).toEqual(["España", "Alemania"]);
    expect(within(grupos[0] as HTMLElement).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Congreso de los Diputados", "Senado", "Parlamento Europeo", "Elecciones municipales",
    ]);
    expect(sel.value).toBe("ES-SE");
  });

  it("debajo, la regla de la elección activa", () => {
    render(<SelectorEleccion />);
    expect(screen.getByLabelText("Regla de reparto").textContent).toBe("Voto limitado · 208 senadores electos");
    cleanup();
    STATE.eleccionId = MU.id;
    render(<SelectorEleccion />);
    expect(screen.getByLabelText("Regla de reparto").textContent).toBe(
      "D'Hondt · barrera 5 % por municipio · concejales por población",
    );
  });

  it("elegir un tipo elige su elección más reciente", () => {
    render(<SelectorEleccion />);
    fireEvent.change(screen.getByLabelText("País y tipo de elección"), { target: { value: "ES-EP" } });
    expect(elegirEleccion).toHaveBeenCalledWith(EP);
  });
});
