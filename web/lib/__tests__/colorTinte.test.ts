import { describe, it, expect } from "vitest";
import { bordeSoberano, deltaE, hexAHsl, hslAHex, tinteSoberano } from "@/lib/core/colorTinte";
import { PALETA_POLITICA } from "@/lib/core/paletaPolitica";

// El tinte ya no pinta las dependencias del mapa político (llevan un color de la familia
// del de su metrópoli, `colorDependencia`); lo usa lo heredado de la lente Gobierno. Los
// diez pasteles siguen siendo una buena muestra de colores con que probarlo.
const TINTES_POLITICOS = PALETA_POLITICA.map(tinteSoberano);
import { NO_DATA_GRIS } from "@/lib/colors";

describe("core/colorTinte", () => {
  it("HSL ida y vuelta conserva el color (±1 por canal)", () => {
    for (const hex of PALETA_POLITICA) {
      const v = hslAHex(hexAHsl(hex));
      for (const i of [1, 3, 5]) {
        expect(Math.abs(parseInt(v.slice(i, i + 2), 16) - parseInt(hex.slice(i, i + 2), 16))).toBeLessThanOrEqual(1);
      }
    }
  });
  it("el tinte es más claro y conserva el tono", () => {
    for (const hex of PALETA_POLITICA) {
      const [h, , l] = hexAHsl(hex);
      const [ht, , lt] = hexAHsl(tinteSoberano(hex));
      expect(lt).toBeGreaterThan(l);
      const dh = Math.min(Math.abs(h - ht), 360 - Math.abs(h - ht));
      expect(dh).toBeLessThanOrEqual(3); // el redondeo a 8 bits mueve el tono unos grados en los casi grises
    }
  });
  it("el borde es más oscuro que el soberano", () => {
    for (const hex of PALETA_POLITICA) expect(hexAHsl(bordeSoberano(hex))[2]).toBeLessThan(hexAHsl(hex)[2]);
  });
  it("el tinte de cada color se distingue (ΔE ≥ 10) de los demás colores y tintes", () => {
    for (let i = 0; i < PALETA_POLITICA.length; i++) {
      for (let j = 0; j < PALETA_POLITICA.length; j++) {
        if (i === j) continue;
        expect(deltaE(TINTES_POLITICOS[i], PALETA_POLITICA[j])).toBeGreaterThanOrEqual(10);
        expect(deltaE(TINTES_POLITICOS[i], TINTES_POLITICOS[j])).toBeGreaterThanOrEqual(10);
      }
    }
  });
  it("y del suyo propio (ΔE ≥ 8) y del gris de «sin datos» (ΔE ≥ 10)", () => {
    for (let i = 0; i < PALETA_POLITICA.length; i++) {
      expect(deltaE(TINTES_POLITICOS[i], PALETA_POLITICA[i])).toBeGreaterThanOrEqual(8);
      expect(deltaE(TINTES_POLITICOS[i], NO_DATA_GRIS)).toBeGreaterThanOrEqual(10);
    }
  });
});
