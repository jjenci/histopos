import { describe, expect, it } from "vitest";
import { NO_DATA, NO_DATA_GRIS, coloresMatchExpression, oscurecer } from "../colors";

// Los colores de las lentes electorales (ganador, ventaja, participación, podio) salieron de aquí al
// módulo electoral en la fase 5 (P6b): sus pruebas, en `dominios/electoral/__tests__/coloresLente.test.ts`.

describe("oscurecer", () => {
  it("t = 0 deja el color igual y t = 1 lo lleva a negro", () => {
    expect(oscurecer("#3b82f6", 0)).toBe("#3b82f6");
    expect(oscurecer("#3b82f6", 1)).toBe("#000000");
  });

  it("un valor intermedio baja cada canal proporcionalmente", () => {
    expect(oscurecer("#ff8000", 0.5)).toBe("#804000");
  });

  it("un hex mal formado se devuelve tal cual", () => {
    expect(oscurecer("rebeccapurple", 0.3)).toBe("rebeccapurple");
    expect(oscurecer("#fff", 0.3)).toBe("#fff");
  });
});

describe("match sin ningún par", () => {
  // `["match", entrada, resto]` no es válida en MapLibre ("Expected at least 4
  // arguments"): la capa de relleno se rechazaba en silencio y las divisiones del
  // mundo, sin dato electoral, se quedaban sin hover, clic ni menú.
  it("sin pares devuelve el color de sin datos a secas", () => {
    expect(coloresMatchExpression([])).toBe(NO_DATA);
  });

  it("con al menos un par sigue siendo una match cerrada con el resto", () => {
    const e = coloresMatchExpression([{ clave: "28", color: "#123456" }]) as unknown[];
    expect(e.slice(0, 2)).toEqual(["match", ["get", "clave"]]);
    expect(e.slice(2)).toEqual(["28", "#123456", NO_DATA]);
  });
});

describe("«sin dato» es sin relleno (§4.2.4)", () => {
  it("el resto de las match es transparente, no el gris de antes", () => {
    // Un gris claro se leía como el 0 de una rampa divergente; la forma de la unidad la da
    // ahora su borde discontinuo (`ambitos-sin-dato-line`).
    expect(NO_DATA).toBe("rgba(0,0,0,0)");
    expect(NO_DATA_GRIS).toBe("#e5e7eb");
    const e = coloresMatchExpression([{ clave: "28", color: "#123456" }]) as unknown[];
    expect(e[e.length - 1]).toBe("rgba(0,0,0,0)");
  });

  it("quien llama puede cerrar con otro resto (la consulta: «no cumple»)", () => {
    const e = coloresMatchExpression([{ clave: "28", color: "#123456" }], "#dde2e8") as unknown[];
    expect(e.slice(2)).toEqual(["28", "#123456", "#dde2e8"]);
    expect(coloresMatchExpression([], "#dde2e8")).toBe("#dde2e8");
  });
});
