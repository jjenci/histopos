import { describe, expect, it } from "vitest";
import { aSerializable, volcarJson } from "@/lib/core/volcadoJson";

describe("core/volcadoJson — lo que cabe en un <pre> de depuración", () => {
  it("convierte Map y Set en objeto y array", () => {
    const m = new Map<string, unknown>([["a", 1], ["b", new Set([1, 2])]]);
    expect(aSerializable(m)).toEqual({ a: 1, b: [1, 2] });
  });

  it("omite funciones y undefined en objetos, y los deja como null en arrays", () => {
    expect(aSerializable({ f: () => 1, u: undefined, x: 2 })).toEqual({ x: 2 });
    expect(aSerializable([() => 1, undefined, 2])).toEqual([null, null, 2]);
  });

  it("corta los ciclos sin desbordar la pila", () => {
    const a: Record<string, unknown> = { nombre: "a" };
    a.yo = a;
    expect(aSerializable(a)).toEqual({ nombre: "a", yo: "[circular]" });
  });

  it("un mismo objeto repetido sin ciclo NO es circular", () => {
    const hoja = { v: 1 };
    expect(aSerializable({ x: hoja, y: hoja })).toEqual({ x: { v: 1 }, y: { v: 1 } });
  });

  it("recorta arrays largos y dice cuántos quedan", () => {
    const r = aSerializable(Array.from({ length: 5 }, (_, i) => i), { maxArray: 3 });
    expect(r).toEqual([0, 1, 2, "… +2 más"]);
  });

  it("resume una FeatureCollection y omite las geometrías por clave", () => {
    const fc = {
      type: "FeatureCollection",
      features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [] }, properties: { n: 1 } }],
    };
    expect(aSerializable(fc)).toEqual({ type: "FeatureCollection", features: 1 });
    expect(aSerializable(fc.features[0])).toEqual({ type: "Feature", properties: { n: 1 } });
    expect(aSerializable({ geom: { type: "Point", coordinates: [0, 0] }, id: 3 })).toEqual({
      geom: { type: "Point", omitida: true },
      id: 3,
    });
    // Una colección bajo `geom` se cuenta igual: el conteo dice más que «omitida».
    expect(aSerializable({ geom: fc })).toEqual({ geom: { type: "FeatureCollection", features: 1 } });
  });

  it("Error y Date salen legibles; más profundidad que la permitida se abrevia", () => {
    expect(aSerializable(new Error("boom"))).toEqual({ name: "Error", message: "boom" });
    expect(aSerializable(new Date("2020-01-02T00:00:00Z"))).toBe("2020-01-02T00:00:00.000Z");
    expect(aSerializable({ a: { b: { c: 1 } } }, { maxProfundidad: 1 })).toEqual({ a: { b: "[…]" } });
  });

  it("volcarJson produce JSON parseable con sangría", () => {
    const txt = volcarJson({ m: new Map([["k", 1]]), f: () => 0 });
    expect(JSON.parse(txt)).toEqual({ m: { k: 1 } });
    expect(txt).toContain("\n  ");
    expect(volcarJson(undefined)).toBe("null");
  });
});
