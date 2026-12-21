// Las relaciones de país del Inspector (tarea 15): gobierno, última elección y
// pertenencias. La red (ficha histórica, lista de elecciones) está sustituida.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import SeccionGobierno from "@/lib/dominios/historico/ui/SeccionGobierno";
import SeccionPertenencias from "@/lib/dominios/historico/ui/SeccionPertenencias";
import SeccionUltimaEleccion from "@/lib/dominios/electoral/ui/SeccionUltimaEleccion";
import { useAppStore } from "@/lib/store";
import type { Eleccion } from "@/lib/types";

const ficha = vi.hoisted(() => ({
  valor: { ficha: null as unknown, cargando: false },
  pedido: [] as unknown[][],
}));
vi.mock("@/lib/dominios/historico/useFichaEntidad", () => ({
  useFichaEntidad: (...a: unknown[]) => {
    ficha.pedido.push(a);
    return ficha.valor;
  },
}));

const elecciones = vi.hoisted(() => ({ todas: [] as unknown[], isLoading: false }));
vi.mock("@/lib/dominios/electoral/useElecciones", () => ({
  useElecciones: () => ({ ...elecciones, elecciones: elecciones.todas, activa: null, jurisdiccion: "ES-CD" }),
}));

const m = (persona: string, rol: string, desde: string | null, hasta: string | null = null) => ({
  persona, rol, desde, hasta, precision: "day",
});

beforeEach(() => {
  ficha.valor = { ficha: null, cargando: false };
  ficha.pedido = [];
  elecciones.todas = [];
  elecciones.isLoading = false;
  useAppStore.setState({ asOf: null });
});
afterEach(cleanup);

describe("SeccionGobierno", () => {
  it("enseña quién gobierna hoy, con su cargo y desde cuándo", () => {
    ficha.valor = {
      cargando: false,
      ficha: {
        mandatos: [
          m("Mariano Rajoy", "head_of_government", "2011-12-21", "2018-06-01"),
          m("Pedro Sánchez", "head_of_government", "2018-06-02"),
          m("Felipe VI", "head_of_state", "2014-06-19"),
        ],
      },
    };
    render(<SeccionGobierno codigo="ESP" />);
    const t = screen.getByTestId("inspector-gobierno").textContent!;
    expect(t).toContain("Jefatura del Estado");
    expect(t).toContain("Felipe VI");
    expect(t).toContain("Pedro Sánchez");
    expect(t).not.toContain("Rajoy");
    expect(t).toContain("Wikidata");
    // Pide la ficha del país con la fecha de hoy (así trae también las alianzas vigentes).
    expect(ficha.pedido[0]).toEqual(["ESP", true, new Date().toISOString().slice(0, 10)]);
  });

  it("con el partido del gobernante (tarea 08): «Pedro Sánchez (PSOE, centroizquierda)»", () => {
    ficha.valor = {
      cargando: false,
      ficha: {
        mandatos: [
          {
            ...m("Pedro Sánchez", "head_of_government", "2018-06-02"),
            partido: {
              sigla: "PSOE", nombre: "Partido Socialista Obrero Español", posicion: "centroizquierda",
              posicionLabel: "Centroizquierda", editorial: false, fuente: "Wikidata",
            },
          },
          m("Felipe VI", "head_of_state", "2014-06-19"),
        ],
      },
    };
    render(<SeccionGobierno codigo="ESP" />);
    const t = screen.getByTestId("inspector-gobierno").textContent!;
    expect(t).toContain("Pedro Sánchez(PSOE, centroizquierda)");
    expect(t).toContain("partidos, P102");
  });

  it("con el año del mapa en 1900, gobierna quien gobernaba entonces", () => {
    useAppStore.setState({ asOf: "1900" });
    ficha.valor = {
      cargando: false,
      ficha: { mandatos: [m("Cánovas", "head_of_government", "1895-03-23", "1897-08-08"), m("Silvela", "head_of_government", "1899-03-04", "1901-10-23")] },
    };
    render(<SeccionGobierno codigo="ESP" />);
    expect(screen.getByTestId("inspector-gobierno").textContent).toContain("Silvela");
    expect(ficha.pedido[0][2]).toBe("1900");
  });

  it("dice «sin fecha de inicio» y enlaza el QID cuando la fuente no da el nombre", () => {
    ficha.valor = { cargando: false, ficha: { mandatos: [m("Q1058", "head_of_government", null)] } };
    render(<SeccionGobierno codigo="IND" />);
    const t = screen.getByTestId("inspector-gobierno");
    expect(t.textContent).toContain("sin fecha de inicio en la fuente");
    expect(screen.getByRole("link", { name: "Q1058" }).getAttribute("href")).toBe("https://www.wikidata.org/wiki/Q1058");
  });

  it("un país sin mandatos cargados lo dice en vez de inventar", () => {
    ficha.valor = { cargando: false, ficha: { mandatos: [] } };
    render(<SeccionGobierno codigo="JPN" />);
    expect(screen.getByTestId("inspector-gobierno-vacio")).toBeDefined();
  });

  it("sin ficha, cargando y fuera de un país", () => {
    render(<SeccionGobierno codigo="ESP" />);
    expect(screen.getByText(/Sin ficha política/)).toBeDefined();
    cleanup();
    ficha.valor = { ficha: null, cargando: true };
    render(<SeccionGobierno codigo="ESP" />);
    expect(screen.getByText("Cargando…")).toBeDefined();
    cleanup();
    render(<SeccionGobierno codigo="08" />);
    expect(screen.getByText(/solo se muestra para países/)).toBeDefined();
    // Fuera de un país no se pide nada a la red.
    expect(ficha.pedido.at(-1)).toEqual([null, false, expect.any(String)]);
  });
});

describe("SeccionPertenencias", () => {
  it("lista las alianzas y organizaciones del país", () => {
    ficha.valor = {
      cargando: false,
      ficha: { alianzas: [
        { tipo: "member_of", codigo: null, nombre: "OTAN", etiqueta: "es miembro de" },
        { tipo: "member_of", codigo: null, nombre: "Unión Europea", etiqueta: "es miembro de" },
      ] },
    };
    render(<SeccionPertenencias codigo="ESP" />);
    const t = screen.getByTestId("inspector-pertenencias").textContent!;
    expect(t).toContain("OTAN");
    expect(t).toContain("Unión Europea");
  });

  it("un país sin ninguna lo dice (la cobertura es la de la fuente)", () => {
    ficha.valor = { cargando: false, ficha: { alianzas: [] } };
    render(<SeccionPertenencias codigo="NLD" />);
    expect(screen.getByTestId("inspector-pertenencias-vacia")).toBeDefined();
  });
});

describe("SeccionUltimaEleccion", () => {
  const ES: Eleccion = {
    id: "generales-2023-07-23", tipo: "generales", fecha: "2023-07-23", denominacion: "Generales 23J 2023",
    jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1, escanos_totales: 350, tiers: [1], pais_iso3: "ESP",
    sistema: "lista_pr", camara: "Congreso de los Diputados",
  };
  const DE: Eleccion = {
    ...ES, id: "de-2025", fecha: "2025-02-23", denominacion: "Bundestag 2025", jurisdiccion_id: "DE-BT", pais: "DE",
    pais_iso3: "DEU", sistema: "mmp", camara: "Bundestag", escanos_totales: 630, tiers: [1, 2],
  };

  it("la última elección del país, con su cámara, su sistema y sus escaños", () => {
    elecciones.todas = [ES, { ...ES, id: "generales-2019-11-10", fecha: "2019-11-10" }];
    render(<SeccionUltimaEleccion codigo="ESP" />);
    const t = screen.getByTestId("inspector-ultima-eleccion").textContent!;
    expect(t).toContain("Generales 23J 2023");
    expect(t).toContain("Congreso de los Diputados");
    expect(t).toContain("350 escaños");
    expect(t).not.toContain("2019");
  });

  it("«Ver en el mapa» elige la elección y pasa a su resultado, con la lente del ganador", () => {
    elecciones.todas = [DE];
    const elegirEleccion = vi.fn();
    const verNivel = vi.fn();
    useAppStore.setState({
      elegirEleccion, verNivel, dato: { metrica: { kind: "indicador", codigo: "poblacion" } } as never, lens: { kind: "politico" },
    });
    render(<SeccionUltimaEleccion codigo="DEU" />);
    fireEvent.click(screen.getByRole("button", { name: /Ver en el mapa/ }));
    expect(elegirEleccion).toHaveBeenCalledWith(DE);
    expect(useAppStore.getState().dato.metrica).toEqual({ kind: "resultado" });
    expect(useAppStore.getState().lens).toEqual({ kind: "ganador" });
    // Una elección de fuera se mira en sus circunscripciones, no en las provincias.
    expect(verNivel).not.toHaveBeenCalled();
  });

  it("un país sin elecciones cargadas lo dice", () => {
    elecciones.todas = [ES];
    render(<SeccionUltimaEleccion codigo="CHN" />);
    expect(screen.getByTestId("inspector-eleccion-vacia")).toBeDefined();
  });
});
