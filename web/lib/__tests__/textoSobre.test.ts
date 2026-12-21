/**
 * `lib/ui/textoSobre.ts`: el texto encima de un color de partido o de bloque se elige por
 * contraste, `fg` o `surface-0` (§4.2, «Partidos», regla 1).
 */
import { describe, expect, it } from "vitest";
import { contraste } from "@/lib/map/bordeContraste";
import { TOKENS_POR_DEFECTO, rgbaDe } from "@/lib/map/tokensMapa";
import { COLOR_ABSTENCION, COLOR_CONTRA, COLOR_PACTO } from "@/lib/clasificacion";
import { CONTRASTE_MINIMO_TEXTO, textoSobre } from "@/lib/ui/textoSobre";

const TEMAS = [TOKENS_POR_DEFECTO.claro, TOKENS_POR_DEFECTO.oscuro];

const razon = (a: string, b: string) => {
  const [x, y] = [rgbaDe(a)!, rgbaDe(b)!];
  return contraste([x[0], x[1], x[2]], [y[0], y[1], y[2]]);
};

// Colores de partido reales y los tres bloques del pactómetro, que antes llevaban texto blanco
// fijo: sobre el gris de la abstención daba 2,5:1. Los de luminancia media (el rojo, el azul
// medio, el «en contra») no llegan a 4,5 con ningún texto: ahí se queda el de más contraste.
const EXTREMOS = ["#ffed00", "#6b2e68", "#5fb236", "#0b1f4a", "#000000", "#ffffff", COLOR_PACTO, COLOR_ABSTENCION];
const MEDIOS = ["#e30613", "#1d84ce", COLOR_CONTRA];

describe("textoSobre", () => {
  it("devuelve uno de los dos tokens, el de más contraste", () => {
    for (const t of TEMAS) {
      for (const fondo of [...EXTREMOS, ...MEDIOS]) {
        const elegido = textoSobre(fondo, t);
        const otro = elegido === t.fg ? t.surface0 : t.fg;
        expect([t.fg, t.surface0], fondo).toContain(elegido);
        expect(razon(elegido, fondo), `${t.tema} ${fondo}`).toBeGreaterThanOrEqual(razon(otro, fondo));
      }
    }
  });

  it("llega a 4,5:1 sobre los colores claros u oscuros, en los dos temas", () => {
    for (const t of TEMAS) {
      for (const fondo of EXTREMOS) {
        expect(razon(textoSobre(fondo, t), fondo), `${t.tema} ${fondo}`).toBeGreaterThanOrEqual(CONTRASTE_MINIMO_TEXTO);
      }
    }
  });

  it("texto oscuro sobre amarillo y claro sobre azul oscuro, sea cual sea el tema", () => {
    expect(textoSobre("#ffed00", TOKENS_POR_DEFECTO.claro)).toBe(TOKENS_POR_DEFECTO.claro.fg);
    expect(textoSobre("#ffed00", TOKENS_POR_DEFECTO.oscuro)).toBe(TOKENS_POR_DEFECTO.oscuro.surface0);
    expect(textoSobre("#0b1f4a", TOKENS_POR_DEFECTO.claro)).toBe(TOKENS_POR_DEFECTO.claro.surface0);
    expect(textoSobre("#0b1f4a", TOKENS_POR_DEFECTO.oscuro)).toBe(TOKENS_POR_DEFECTO.oscuro.fg);
  });

  it("un color que no se entiende cae a fg", () => {
    expect(textoSobre("var(--fg-subtle)", TOKENS_POR_DEFECTO.claro)).toBe(TOKENS_POR_DEFECTO.claro.fg);
    expect(textoSobre("", TOKENS_POR_DEFECTO.oscuro)).toBe(TOKENS_POR_DEFECTO.oscuro.fg);
  });
});
