import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { Eleccion, VotosPartido } from "@/lib/types";
import type { EscanosPublicados } from "../escanosPublicados";

// Los paneles electorales con una elección de FUERA (tarea 12): sin regla de reparto
// modelada, Reparto enseña los escaños publicados con su cobertura, Pactos solo con la
// cámara entera, y Editar y la simulación se apagan con el motivo ESCRITO.

const DE: Eleccion = {
  id: "de-bundestag-2025-02-23", tipo: "generales", fecha: "2025-02-23", denominacion: "Bundestag 2025",
  jurisdiccion_id: "DE-BT", pais: "DE", vueltas: 1, escanos_totales: 630, tiers: [1, 2], pais_iso3: "DEU",
  sistema: "mmp", camara: "Bundestag",
};
const STATE: Record<string, unknown> = { eleccionActiva: DE };
const ESCANOS: { valor: EscanosPublicados } = {
  valor: {
    porPartido: [{ sigla: "CDU", color: "#151518", escanos: 200 }, { sigla: "AfD", color: "#009EE0", escanos: 76 }],
    total: 276, esperados: 630, completo: false,
  },
};

vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
const LISTAS: { valor: ResultadoAmbito[][] | null } = { valor: null };

vi.mock("@/lib/query/useEscanosPublicados", () => ({
  useEscanosPublicados: (e: Eleccion | null) =>
    e ? { escanos: ESCANOS.valor, listas: LISTAS.valor, loading: false } : { escanos: null, listas: null, loading: false },
}));
vi.mock("@/components/procedencia/LinajePopover", () => ({ BotonFuenteElectoral: () => null }));
// Si algún panel intentara la ruta española, fallaría aquí (no hay red ni provider).
vi.mock("@/lib/dominios/electoral/useSimulacion", () => ({
  useBaseDeEdicion: () => {
    throw new Error("con una elección de fuera no se pide la base de la simulación");
  },
}));

import RepartoPanel from "@/lib/dominios/electoral/ui/RepartoPanel";
import PactosPanel from "@/lib/dominios/electoral/ui/PactosPanel";
import EditorPanel from "@/lib/dominios/electoral/ui/EditorPanel";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { vaciarCatalogoElectoral } from "@/lib/dominios/electoral/catalogo";
import { registrarCatalogoDeLaBd } from "./_catalogoElectoral";
import { conBloque } from "@/lib/__tests__/_bloque";

// El sistema de cada jurisdicción se dice con el vocabulario de la BD (fase 5, P5).
beforeAll(() => registrarCatalogoDeLaBd({ ingles: false }));
afterAll(vaciarCatalogoElectoral);

afterEach(() => {
  cleanup();
  STATE.eleccionActiva = DE;
  STATE.selectedCodigo = null;
  LISTAS.valor = null;
});

// Senado, europeas y municipales de España (tarea 11), con su regla de la 156.
const SE: Eleccion = {
  id: "senado-2019-11-10", tipo: "senado", fecha: "2019-11-10", denominacion: "Senado 10N 2019",
  jurisdiccion_id: "ES-SE", pais: "ES", vueltas: 1, escanos_totales: 208, tiers: [1], pais_iso3: "ESP",
  sistema: "voto_limitado", camara: "Senado (eleccion directa)",
  regla: { metodo: "voto_limitado", umbral_pct: null, umbral_ambito: null, magnitud_origen: "fija" },
};
const EP: Eleccion = {
  ...SE, id: "europeas-2019-05-26", tipo: "europeas", fecha: "2019-05-26", denominacion: "Europeas 26M 2019",
  jurisdiccion_id: "ES-EP", escanos_totales: 54, sistema: "lista_pr", camara: "Parlamento Europeo",
  regla: { metodo: "dhondt", umbral_pct: null, umbral_ambito: null, magnitud_origen: "fichero" },
};
const MU: Eleccion = {
  ...SE, id: "municipales-2019-05-26", tipo: "municipales", fecha: "2019-05-26", denominacion: "Municipales 26M 2019",
  jurisdiccion_id: "ES-MU", escanos_totales: null, sistema: "lista_pr", camara: "Ayuntamientos",
  regla: { metodo: "dhondt", umbral_pct: 0.05, umbral_ambito: "circunscripcion", magnitud_origen: "poblacion" },
};
const vp = (sigla: string, escanos: number): VotosPartido => ({ sigla, color: "#123456", votos: 1000, pct: 0.1, escanos });
const ayto = (codigo: string, nombre: string, magnitud: number, partidos: VotosPartido[]): ResultadoAmbito => (conBloque({
  id: Number(codigo), clave: codigo, nombre, partidos, ganador: partidos[0] ?? null, participacion: null,
  escanos_circunscripcion: magnitud,
}));

describe("paneles electorales con una elección de fuera", () => {
  it("Reparto: los escaños publicados, «276 de 630» y el motivo", () => {
    render(<RepartoPanel />);
    expect(screen.getByLabelText("Cobertura de los escaños publicados").textContent).toBe(
      "276 de 630: la fuente cargada solo trae los mandatos directos",
    );
    expect(screen.getByText(/Sin regla de reparto modelada para sistema mixto proporcional/)).toBeTruthy();
    // En la lista visible; el hemiciclo repite el desglose en su tabla para lectores de pantalla.
    const visible = { ignore: "script, style, table.sr-only *" };
    expect(screen.getByText("CDU", visible)).toBeTruthy();
    expect(screen.getByText("200", visible)).toBeTruthy();
    expect(screen.getByRole("table", { name: "Escaños por partido" }).textContent).toContain("CDU200");
  });

  it("Pactos: apagado con su porqué si lo publicado no es la cámara entera", () => {
    render(<PactosPanel />);
    expect(screen.getByRole("note", { name: "Pactos" }).textContent).toMatch(
      /Sin la cámara entera no hay mayoría que calcular \(276 de 630/,
    );
  });

  it("Pactos: en solo lectura, con la mayoría absoluta, si la cámara está entera", () => {
    ESCANOS.valor = {
      porPartido: [{ sigla: "RN", color: "#0D378A", escanos: 300 }, { sigla: "ENS", color: "#FFC107", escanos: 277 }],
      total: 577, esperados: 577, completo: true,
    };
    render(<PactosPanel />);
    expect(screen.getByText("Mayoría absoluta: 289 de 577")).toBeTruthy();
    expect(screen.getByText("mayoría sola")).toBeTruthy();
  });

  it("Editar: apagado, con el motivo", () => {
    render(<EditorPanel />);
    expect(screen.getByRole("note", { name: "Editar" }).textContent).toMatch(/Sin regla de reparto modelada/);
  });
});

describe("paneles con Senado, europeas y municipales (tarea 11)", () => {
  it("Senado: hemiciclo de 208 con el motivo del voto limitado, y Pactos apagado con el suyo", () => {
    STATE.eleccionActiva = SE;
    ESCANOS.valor = {
      porPartido: [{ sigla: "PSOE", color: "#E30613", escanos: 93 }, { sigla: "PP", color: "#1D84CE", escanos: 84 },
        { sigla: "ERC", color: "#FFB232", escanos: 31 }],
      total: 208, esperados: 208, completo: true,
    };
    render(<RepartoPanel />);
    expect(screen.getByLabelText("Cobertura de los escaños publicados").textContent).toBe("208 de 208");
    expect(screen.getByText(/Voto limitado: cada elector vota hasta 3, 2 o 1 candidatos/)).toBeTruthy();
    cleanup();
    render(<PactosPanel />);
    expect(screen.getByRole("note", { name: "Pactos" }).textContent).toMatch(
      /senadores que designan los parlamentos autonómicos/,
    );
    expect(screen.queryByText(/Mayoría absoluta/)).toBeNull();
  });

  it("europeas: la delegación de 54, sin Pactos", () => {
    STATE.eleccionActiva = EP;
    ESCANOS.valor = {
      porPartido: [{ sigla: "PSOE", color: "#E30613", escanos: 20 }, { sigla: "PP", color: "#1D84CE", escanos: 12 },
        { sigla: "Cs", color: "#EB6109", escanos: 22 }],
      total: 54, esperados: 54, completo: true,
    };
    render(<RepartoPanel />);
    expect(screen.getByLabelText("Cobertura de los escaños publicados").textContent).toBe("54 de 54");
    cleanup();
    render(<PactosPanel />);
    expect(screen.getByRole("note", { name: "Pactos" }).textContent).toMatch(/no es una cámara/);
  });

  it("municipales: sin municipio elegido, el resumen de España y la indicación", () => {
    STATE.eleccionActiva = MU;
    ESCANOS.valor = {
      porPartido: [{ sigla: "PSOE", color: "#E30613", escanos: 22329 }, { sigla: "PP", color: "#1D84CE", escanos: 20325 }],
      total: 42654, esperados: null, completo: false,
    };
    LISTAS.valor = [[ayto("28079", "Madrid", 57, [vp("PP", 15), vp("MÁS MADRID", 19)])]];
    render(<RepartoPanel />);
    expect(screen.getByRole("status").textContent).toMatch(/Elige un municipio/);
    expect(screen.getByLabelText("Concejales en toda España").textContent).toBe("42.654 concejales en toda España");
    expect(screen.queryByText(/Pleno de/)).toBeNull();
    cleanup();
    render(<PactosPanel />);
    expect(screen.getByRole("note", { name: "Pactos" }).textContent).toMatch(/Elige un municipio/);
  });

  it("municipales: con un municipio elegido, su pleno de 21 y la mayoría sobre su magnitud", () => {
    STATE.eleccionActiva = MU;
    STATE.selectedCodigo = "09059";
    LISTAS.valor = [[
      ayto("28079", "Madrid", 57, [vp("PP", 15)]),
      ayto("09059", "Burgos", 27, [vp("PP", 8), vp("PSOE", 7), vp("Cs", 3), vp("Vox", 2), vp("PODEMOS", 1)]),
    ]];
    render(<RepartoPanel />);
    expect(screen.getByText("Pleno de Burgos")).toBeTruthy();
    // 21 de 27: el doble deja seis concejales sin asignar, que es lo que se dice.
    expect(screen.getByLabelText("Cobertura del pleno").textContent).toMatch(/^21 de 27 concejales: .*vacantes/);
    cleanup();
    LISTAS.valor = [[ayto("09059", "Burgos", 21, [vp("PP", 8), vp("PSOE", 7), vp("Cs", 3), vp("Vox", 2), vp("PODEMOS", 1)])]];
    render(<RepartoPanel />);
    expect(screen.getByLabelText("Cobertura del pleno").textContent).toBe("21 de 21 concejales");
    cleanup();
    render(<PactosPanel />);
    expect(screen.getByText("Mayoría absoluta: 11 de 21")).toBeTruthy();
  });
});
