/**
 * `lib/map/bordeContraste.ts`: la frontera de cada unidad se elige por contraste con su
 * relleno (§4.2, «la forma de cada unidad la garantiza el borde (≥ 3:1)»).
 */
import { describe, expect, it } from "vitest";
import { CONTRASTE_MINIMO_BORDE, bordePorContraste, contraste, contrasteBorde } from "@/lib/map/bordeContraste";
import { TOKENS_POR_DEFECTO } from "@/lib/map/tokensMapa";
import { PALETA_POLITICA, PALETA_POLITICA_OSCURA, colorEnTema } from "@/lib/core/paletaPolitica";
import { COLORES_PAIS } from "@/lib/core/coloresPais";
import { NO_DATA } from "@/lib/colors";
import { interpolarRampa } from "@/lib/map/rampas";

const CLARO = TOKENS_POR_DEFECTO.claro;
const OSCURO = TOKENS_POR_DEFECTO.oscuro;
/** Opacidad de la frontera en el mapa político (`BORDE_OPACIDAD_POLITICO` de ElectionMap). */
const POLITICO = 0.9;

/** El contraste que consigue la frontera elegida. */
function logrado(relleno: string, t: typeof CLARO, fija?: number): number {
  const eleccion = bordePorContraste(relleno, t, fija);
  return eleccion === "normal"
    ? contrasteBorde(relleno, t.borde, fija ?? t.bordeOpacidad)!
    : contrasteBorde(relleno, t.bordeInverso, fija ?? t.bordeInversoOpacidad)!;
}

describe("contraste WCAG", () => {
  it("da los extremos y compone la opacidad del borde sobre el relleno", () => {
    expect(contraste([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrasteBorde("#ffffff", "#000000", 0)).toBeCloseTo(1, 5);
    expect(contrasteBorde("#ffffff", "#000000", 1)).toBeCloseTo(21, 5);
    expect(contrasteBorde("#ffffff", "#000000", 0.5)!).toBeGreaterThan(3);
  });
});

describe("bordePorContraste", () => {
  it("en oscuro, los pasteles del mapa político llevan la frontera oscura (y pasan de 3:1)", () => {
    for (const pastel of PALETA_POLITICA) {
      expect(bordePorContraste(pastel, OSCURO), pastel).toBe("inverso");
      expect(bordePorContraste(pastel, OSCURO, POLITICO), pastel).toBe("inverso");
      expect(logrado(pastel, OSCURO), pastel).toBeGreaterThanOrEqual(CONTRASTE_MINIMO_BORDE);
    }
  });

  it("con la paleta política oscura (pasteles y atlas), en oscuro gana la frontera normal", () => {
    // La red de seguridad sigue ahí, pero el mapa político ya no la necesita en oscuro.
    const oscuros = [...PALETA_POLITICA_OSCURA, ...Object.values(COLORES_PAIS).map((c) => colorEnTema(c, "oscuro"))];
    for (const c of oscuros) {
      expect(bordePorContraste(c, OSCURO, POLITICO), c).toBe("normal");
      expect(logrado(c, OSCURO, POLITICO), c).toBeGreaterThanOrEqual(CONTRASTE_MINIMO_BORDE);
    }
  });

  it("en claro, los pasteles se quedan con la frontera normal (oscura)", () => {
    for (const pastel of PALETA_POLITICA) expect(bordePorContraste(pastel, CLARO, POLITICO), pastel).toBe("normal");
  });

  it("rampa secuencial: la frontera cambia de polaridad donde el relleno cruza la del fondo", () => {
    // Oscuro: «poco» es oscuro (frontera clara) y «mucho» es claro (frontera oscura).
    expect(bordePorContraste(OSCURO.seq[0], OSCURO)).toBe("normal");
    expect(bordePorContraste(OSCURO.seq[8], OSCURO)).toBe("inverso");
    // Claro: «poco» es claro (frontera oscura) y «mucho» es oscuro (frontera clara).
    expect(bordePorContraste(CLARO.seq[0], CLARO)).toBe("normal");
    expect(bordePorContraste(CLARO.seq[8], CLARO)).toBe("inverso");
    for (const [t, paso] of [[OSCURO, 0], [OSCURO, 8], [CLARO, 0], [CLARO, 8]] as const) {
      expect(logrado(t.seq[paso], t)).toBeGreaterThanOrEqual(CONTRASTE_MINIMO_BORDE);
    }
  });

  it("la rampa secuencial de cada tema: pide la frontera inversa donde se separa del fondo", () => {
    // Oscuro (de oscuro a claro): del paso 4 al 9 los rellenos ya son claros.
    expect(OSCURO.seq.map((c) => bordePorContraste(c, OSCURO))).toEqual([
      "normal", "normal", "normal", "inverso", "inverso", "inverso", "inverso", "inverso", "inverso",
    ]);
    // Claro (de claro a oscuro): del paso 6 al 9 los rellenos ya son oscuros.
    expect(CLARO.seq.map((c) => bordePorContraste(c, CLARO))).toEqual([
      "normal", "normal", "normal", "normal", "normal", "inverso", "inverso", "inverso", "inverso",
    ]);
    // Lo interpolado entre pasos sale en hex y la frontera lo entiende igual.
    const medio = interpolarRampa(OSCURO.seq, 0.9);
    expect(bordePorContraste(medio, OSCURO)).toBe("inverso");
  });

  it("la rampa blanco→teal de antes: en oscuro, frontera oscura en el extremo blanco", () => {
    expect(bordePorContraste("#ffffff", OSCURO)).toBe("inverso");
    expect(bordePorContraste("#ffffff", CLARO)).toBe("normal");
  });

  it("si ninguna llega a 3:1, la de más contraste; con empate técnico, la normal", () => {
    // Un teal medio: ni la clara ni la oscura llegan a 3:1 a sus opacidades.
    const medio = "#0d9488";
    const normal = contrasteBorde(medio, OSCURO.borde, OSCURO.bordeOpacidad)!;
    const inverso = contrasteBorde(medio, OSCURO.bordeInverso, OSCURO.bordeInversoOpacidad)!;
    expect(Math.max(normal, inverso)).toBeLessThan(CONTRASTE_MINIMO_BORDE);
    expect(bordePorContraste(medio, OSCURO)).toBe(inverso > normal ? "inverso" : "normal");
    // Rojo de partido en claro: las dos rondan 2,4 y no merece la pena cambiar de frontera.
    expect(bordePorContraste("#e30613", CLARO)).toBe("normal");
  });

  it("sin relleno o con un color que no entiende, la normal", () => {
    expect(bordePorContraste(NO_DATA, OSCURO)).toBe("normal");
    expect(bordePorContraste("var(--x)", OSCURO)).toBe("normal");
    expect(bordePorContraste("", CLARO)).toBe("normal");
  });
});
