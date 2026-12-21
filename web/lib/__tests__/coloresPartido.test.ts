// El color de un partido (fase 5, P10a): la parte general (`core/coloresPartido`) y la del módulo
// electoral (`servidor/colores`), con `elections.v_partido` doblada. Las jurisdicciones y siglas de
// aquí son datos de prueba: el código no tiene ninguna.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PALETA_DETERMINISTA,
  colorDeterminista,
  colorServido,
} from "@/lib/core/coloresPartido";
import { NO_DATA_GRIS } from "@/lib/colors";
import type { ColorPartidoBd } from "@/lib/dominios/electoral/servidor/sql";

const RELLENO = "#888888";

// `v_partido` doblada: J-BD pinta el color de la BD tal cual; J-CUR, el propio, el curado o ninguno.
const filas: ColorPartidoBd[] = [
  { jurisdiccion: "J-BD", partido: 1, sigla: "A", color_bd: "#1e4b8f", color: "#1e4b8f" },
  { jurisdiccion: "J-BD", partido: 2, sigla: "G", color_bd: RELLENO, color: RELLENO },
  { jurisdiccion: "J-CUR", partido: 2, sigla: "G", color_bd: RELLENO, color: null },
  { jurisdiccion: "J-CUR", partido: 3, sigla: "C", color_bd: RELLENO, color: "#151518" },
  { jurisdiccion: "J-CUR", partido: 4, sigla: "D", color_bd: RELLENO, color: null },
  { jurisdiccion: "J-CUR", partido: 5, sigla: "P", color_bd: "#123456", color: "#123456" },
  { jurisdiccion: "J-SOLO", partido: 6, sigla: "S", color_bd: RELLENO, color: null },
  // Un relleno corto: la vista lo da sin los espacios del `character(7)`; las filas, con ellos.
  { jurisdiccion: "J-CUR", partido: 7, sigla: "E", color_bd: "#888", color: null },
];
const leerColoresPartido = vi.fn(async (j?: string) => filas.filter((f) => !j || f.jurisdiccion === j));
vi.mock("@/lib/dominios/electoral/servidor/sql", () => ({
  leerColoresPartido: (j?: string) => leerColoresPartido(j),
}));

import { olvidarDatos } from "@/lib/datos/memoria";
import { coloresPorPartido } from "@/lib/dominios/electoral/servidor/colores";

beforeEach(() => {
  olvidarDatos();
  leerColoresPartido.mockClear();
});

describe("core/coloresPartido", () => {
  it("es determinista: la misma sigla de la misma jurisdicción, el mismo color siempre", () => {
    expect(colorDeterminista("J-1", "XYZ")).toBe(colorDeterminista("J-1", "XYZ"));
    expect(PALETA_DETERMINISTA).toContain(colorDeterminista("J-1", "XYZ"));
    // La sigla vive dentro de su jurisdicción: no tiene por qué coincidir en otra.
    const enOtra = ["J-2", "J-3", "J-4", "J-5"].map((j) => colorDeterminista(j, "XYZ"));
    expect(new Set([colorDeterminista("J-1", "XYZ"), ...enOtra]).size).toBeGreaterThan(1);
  });

  it("la paleta determinista no tiene grises: ni el relleno ni el de «sin datos»", () => {
    for (const c of PALETA_DETERMINISTA) {
      expect(c.toLowerCase()).not.toBe(RELLENO);
      expect(c.toLowerCase()).not.toBe(NO_DATA_GRIS.toLowerCase());
    }
  });

  it("colorServido: el de la BD si lo hay; si no, el determinista", () => {
    expect(colorServido({ jurisdiccion: "J", sigla: "X", color: "#abcdef" })).toBe("#abcdef");
    expect(colorServido({ jurisdiccion: "J", sigla: "X", color: RELLENO })).toBe(RELLENO);
    expect(colorServido({ jurisdiccion: "J", sigla: "X", color: null })).toBe(colorDeterminista("J", "X"));
  });

});

describe("electoral/servidor/colores", () => {
  it("por partido (valores del eje): el de su primera jurisdicción; null si es el de la BD", async () => {
    const m = await coloresPorPartido();
    expect(m.get(1)).toBeNull();
    expect(m.get(2)).toBeNull(); // primero J-BD (el orden lo da la consulta): el gris tal cual
    expect(m.get(3)).toBe("#151518");
    expect(m.get(5)).toBeNull();
    expect(m.get(6)).toBe(colorDeterminista("J-SOLO", "S"));
    expect(m.has(99)).toBe(false);
  });
});
