/**
 * Tinte del color del soberano para las DEPENDENCIAS del mapa histórico (colonias,
 * protectorados…): el mismo tono, más claro, más un borde fino con el color del soberano
 * oscurecido. Sin rayado: el tinte dice «de quién» y el borde, que no es solo color
 * (va discontinuo), dice «no es la metrópoli».
 *
 * Aritmética en HSL (los hex de la paleta son pastel) y distancia ΔE76 en CIELAB para
 * poder comprobar en tests que el tinte no se confunde con ningún color de la paleta.
 */

type Hsl = [h: number, s: number, l: number]; // h en grados, s y l en 0..1

/** Cuánto se acerca la luminosidad al blanco (L' = L + (1 − L)·k). */
export const K_LUZ_TINTE = 0.38;
/** Factor de saturación del tinte. Los pasteles ya están poco saturados: bajarla más los
 *  acerca al gris «sin datos» y entre sí (ver el test de ΔE). */
export const K_SATURACION_TINTE = 1;
/** Borde: L × este factor y S × el siguiente (clamp a 1). */
const K_LUZ_BORDE = 0.55;
const K_SATURACION_BORDE = 1.1;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function hexARgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

export function hexAHsl(hex: string): Hsl {
  const [r, g, b] = hexARgb(hex).map((c) => c / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

export function hslAHex([h, s, l]: Hsl): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return (
    "#" +
    [r, g, b]
      .map((v) => Math.round((v + m) * 255).toString(16).padStart(2, "0"))
      .join("")
  );
}

/** Mismo tono, más claro: el relleno de una dependencia. */
export function tinteSoberano(hex: string): string {
  const [h, s, l] = hexAHsl(hex);
  return hslAHex([h, clamp01(s * K_SATURACION_TINTE), l + (1 - l) * K_LUZ_TINTE]);
}

/** El color del soberano, oscurecido: el borde fino de la dependencia. */
export function bordeSoberano(hex: string): string {
  const [h, s, l] = hexAHsl(hex);
  return hslAHex([h, clamp01(s * K_SATURACION_BORDE), l * K_LUZ_BORDE]);
}

export function hexALab(hex: string): [number, number, number] {
  const [r, g, b] = hexARgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** Distancia de color ΔE (CIE76). */
export function deltaE(a: string, b: string): number {
  const [l1, a1, b1] = hexALab(a);
  const [l2, a2, b2] = hexALab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}
