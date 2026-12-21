// @vitest-environment node
import { describe, expect, it } from "vitest";
import { contornoASvgPath, textoRenderizable, type GeometriaContorno } from "@/lib/seo/contorno";

const CAJA = { ancho: 500, alto: 400, margen: 20 };

function cuadrado(x0: number, y0: number, lado: number): number[][] {
  return [
    [x0, y0],
    [x0 + lado, y0],
    [x0 + lado, y0 + lado],
    [x0, y0 + lado],
    [x0, y0],
  ];
}

function numeros(d: string): number[] {
  return (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
}

function extremos(d: string) {
  const n = numeros(d);
  const xs = n.filter((_, i) => i % 2 === 0);
  const ys = n.filter((_, i) => i % 2 === 1);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

describe("contornoASvgPath", () => {
  it("cabe en la caja respetando el margen", () => {
    const c = contornoASvgPath({ type: "Polygon", coordinates: [cuadrado(0, 0, 10)] }, CAJA);
    expect(c).not.toBeNull();
    const e = extremos(c!.d);
    expect(e.minX).toBeGreaterThanOrEqual(CAJA.margen);
    expect(e.maxX).toBeLessThanOrEqual(CAJA.ancho - CAJA.margen);
    expect(e.minY).toBeGreaterThanOrEqual(CAJA.margen);
    expect(e.maxY).toBeLessThanOrEqual(CAJA.alto - CAJA.margen);
  });

  it("mantiene la proporción (corregida por el coseno de la latitud) y centra", () => {
    // 20° de ancho × 10° de alto a latitud 60: en pantalla 20·cos60 = 10 → cuadrado.
    const g: GeometriaContorno = {
      type: "Polygon",
      coordinates: [[[0, 55], [20, 55], [20, 65], [0, 65], [0, 55]]],
    };
    const e = extremos(contornoASvgPath(g, CAJA)!.d);
    const w = e.maxX - e.minX;
    const h = e.maxY - e.minY;
    expect(w / h).toBeGreaterThan(0.97);
    expect(w / h).toBeLessThan(1.03);
    expect((e.minX + e.maxX) / 2).toBeCloseTo(CAJA.ancho / 2, 0);
    expect((e.minY + e.maxY) / 2).toBeCloseTo(CAJA.alto / 2, 0);
  });

  it("invierte el eje y: el norte queda arriba", () => {
    const g: GeometriaContorno = { type: "Polygon", coordinates: [[[0, 0], [10, 0], [5, 10], [0, 0]]] };
    const n = numeros(contornoASvgPath(g, CAJA)!.d);
    // Vértices: (0,0) → (10,0) → (5,10). El tercero, al norte, tiene la y menor.
    const [, y0, , y1, , y2] = n;
    expect(y1).toBe(y0);
    expect(y2).toBeLessThan(y0);
  });

  it("los huecos son anillos aparte del mismo path (se pintan con evenodd)", () => {
    const g: GeometriaContorno = {
      type: "Polygon",
      coordinates: [cuadrado(0, 0, 10), cuadrado(3, 3, 3).reverse()],
    };
    const c = contornoASvgPath(g, CAJA)!;
    expect(c.d.match(/M/g)).toHaveLength(2);
    expect(c.d.match(/Z/g)).toHaveLength(2);
  });

  it("los huecos diminutos (rendijas de la cartografía) no se dibujan; los grandes sí", () => {
    const g: GeometriaContorno = {
      type: "Polygon",
      coordinates: [cuadrado(0, 0, 10), cuadrado(1, 1, 0.1).reverse(), cuadrado(4, 4, 3).reverse()],
    };
    expect(contornoASvgPath(g, CAJA)!.d.match(/M/g)).toHaveLength(2);
  });

  it("las islas pequeñas lejanas no estiran el encuadre y se omiten", () => {
    const g: GeometriaContorno = {
      type: "MultiPolygon",
      coordinates: [[cuadrado(0, 40, 10)], [cuadrado(-30, 10, 1)]],
    };
    const c = contornoASvgPath(g, CAJA)!;
    expect(c.d.match(/M/g)).toHaveLength(1);
    const e = extremos(c.d);
    expect(e.maxY - e.minY).toBeGreaterThan(300);
  });

  it("las islas pequeñas dentro del encuadre se dibujan; las de fuera, no", () => {
    const g: GeometriaContorno = {
      type: "MultiPolygon",
      coordinates: [[cuadrado(0, 40, 10)], [cuadrado(11, 41, 0.5)], [cuadrado(3, 43, 0.4)]],
    };
    // La de (11, 41) tiene el centro en x = 11,25 > 10 (fuera); la de (3, 43), dentro.
    expect(contornoASvgPath(g, CAJA)!.d.match(/M/g)).toHaveLength(2);
  });

  it("antimeridiano: los dos lados del 180° se dibujan juntos", () => {
    const g: GeometriaContorno = {
      type: "MultiPolygon",
      coordinates: [[cuadrado(177, -19, 3)], [cuadrado(-180, -18, 2)]],
    };
    const c = contornoASvgPath(g, CAJA)!;
    const e = extremos(c.d);
    // Sin corregir, el dibujo abarcaría 360° y cada isla sería un punto.
    expect(e.maxX - e.minX).toBeGreaterThan(300);
    expect(c.d.match(/M/g)).toHaveLength(2);
  });

  it("geometría vacía, punto o coordenadas rotas → null", () => {
    expect(contornoASvgPath(null, CAJA)).toBeNull();
    expect(contornoASvgPath({ type: "Point", coordinates: [1, 2] }, CAJA)).toBeNull();
    expect(contornoASvgPath({ type: "MultiPolygon", coordinates: [] }, CAJA)).toBeNull();
    expect(contornoASvgPath({ type: "Polygon", coordinates: [[[0, 0], [Number.NaN, 1], [2, 2]]] }, CAJA)).toBeNull();
    expect(contornoASvgPath({ type: "Polygon", coordinates: [[[0, 0], [0, 0], [0, 0], [0, 0]]] }, CAJA)).toBeNull();
    expect(contornoASvgPath({ type: "Polygon", coordinates: [cuadrado(0, 0, 1)] }, { ancho: 30, alto: 30, margen: 20 })).toBeNull();
  });

  it("las coordenadas salen con un decimal como mucho", () => {
    const c = contornoASvgPath({ type: "Polygon", coordinates: [cuadrado(0.123456, 40.654321, 3.3333)] }, CAJA)!;
    for (const n of c.d.match(/\d+\.\d+/g) ?? []) expect(n.split(".")[1].length).toBeLessThanOrEqual(1);
    expect(c.d).not.toContain("undefined");
    expect(c.d).not.toContain("NaN");
  });
});

describe("textoRenderizable", () => {
  it("deja pasar las tildes, la ñ y la puntuación habitual", () => {
    expect(textoRenderizable("España")).toBe("España");
    expect(textoRenderizable("Bosnia y Herzegovina – Žepče · Köln")).toBe("Bosnia y Herzegovina – Žepče · Köln");
  });

  it("quita lo que la fuente no pinta, y el paréntesis que se queda vacío", () => {
    expect(textoRenderizable("Alemania federal (Γερμανία)")).toBe("Alemania federal");
    expect(textoRenderizable("Tokio 東京")).toBe("Tokio");
  });

  it("si casi nada es pintable o queda vacío, cae a la alternativa", () => {
    expect(textoRenderizable("Ελλάδα", "GRC")).toBe("GRC");
    expect(textoRenderizable("مصر", "EGY")).toBe("EGY");
    expect(textoRenderizable("   ", "XYZ")).toBe("XYZ");
    expect(textoRenderizable("")).toBe("");
  });

  it("normaliza y limpia espacios y controles", () => {
    expect(textoRenderizable("España\n  del   Sur")).toBe("España del Sur");
  });
});
