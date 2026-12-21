import { describe, it, expect } from "vitest";
import { parseBbox, roundBbox, bboxKey, sameBbox, leerBboxEstricto } from "@/lib/core/bbox";

describe("core/bbox", () => {
  it("parseBbox: 4 finitos válidos → tupla normalizada", () => {
    expect(parseBbox("-3.72,40.40,-3.68,40.43")).toEqual([-3.72, 40.4, -3.68, 40.43]);
    // Normaliza orden invertido.
    expect(parseBbox("-3.68,40.43,-3.72,40.40")).toEqual([-3.72, 40.4, -3.68, 40.43]);
  });
  it("parseBbox: entradas inválidas → undefined", () => {
    expect(parseBbox(undefined)).toBeUndefined();
    expect(parseBbox("")).toBeUndefined();
    expect(parseBbox("1,2,3")).toBeUndefined();
    expect(parseBbox("a,b,c,d")).toBeUndefined();
  });
  it("roundBbox: expande hacia fuera a la rejilla", () => {
    expect(roundBbox([-3.72, 40.41, -3.68, 40.43], 0.05)).toEqual([-3.75, 40.4, -3.65, 40.45]);
  });
  it("roundBbox estable: paneo pequeño dentro de la celda da el mismo bbox", () => {
    const a = roundBbox([-3.72, 40.41, -3.68, 40.43], 0.05);
    const b = roundBbox([-3.71, 40.42, -3.67, 40.44], 0.05);
    expect(sameBbox(a, b)).toBe(true);
  });
  it("sameBbox: compara tuplas y null", () => {
    expect(sameBbox([1, 2, 3, 4], [1, 2, 3, 4])).toBe(true);
    expect(sameBbox([1, 2, 3, 4], [1, 2, 3, 5])).toBe(false);
    expect(sameBbox(null, null)).toBe(true);
    expect(sameBbox([1, 2, 3, 4], null)).toBe(false);
  });
  it("bboxKey: clave estable a 4 decimales", () => {
    expect(bboxKey([-3.75, 40.4, -3.65, 40.45])).toBe("-3.7500,40.4000,-3.6500,40.4500");
  });
  it("leerBboxEstricto (camino general de /api/geom): ni normaliza ni acepta uno invertido, vacío o fuera del mundo", () => {
    expect(leerBboxEstricto(undefined)).toEqual({ ok: true, bbox: undefined });
    expect(leerBboxEstricto(null)).toEqual({ ok: true, bbox: undefined });
    expect(leerBboxEstricto("-3.8,40.35,-3.6,40.5")).toEqual({ ok: true, bbox: [-3.8, 40.35, -3.6, 40.5] });
    expect(leerBboxEstricto("-180,-90,180,90")).toEqual({ ok: true, bbox: [-180, -90, 180, 90] });
    for (const s of ["", "1,2,3", "1,2,3,4,5", "1,2,3,NaN", "a,b,c,d", "1,,3,4", "1,2,3,Infinity"]) {
      expect(leerBboxEstricto(s), s).toEqual({ ok: false, mensaje: expect.stringMatching(/cuatro números/) });
    }
    for (const s of ["10,10,-10,-10", "-3.6,40.35,-3.8,40.5", "-3.8,40.5,-3.6,40.35", "1,2,1,4", "1,2,3,2", "170,0,-170,10"]) {
      expect(leerBboxEstricto(s), s).toEqual({ ok: false, mensaje: expect.stringMatching(/invertido o vacío/) });
    }
    for (const s of ["-190,0,10,10", "0,-91,10,10", "0,0,181,10", "0,0,10,90.5"]) {
      expect(leerBboxEstricto(s), s).toEqual({ ok: false, mensaje: expect.stringMatching(/fuera del mundo/) });
    }
  });
});
