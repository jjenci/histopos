import { describe, expect, it } from "vitest";
import {
  claveOverride,
  leerOverride,
  overridesDeUbicacion,
  partirClave,
  tieneOverride,
} from "@/lib/core/overrides";

// Una edición de indicador lleva periodo (`pib@2015`). La clave pelada (`pib`) es la
// forma histórica y vale para todos los periodos: los escenarios guardados antes de
// este cambio deben seguir leyéndose igual.

describe("claveOverride / partirClave", () => {
  it("con periodo lleva sufijo; sin él es el código a secas", () => {
    expect(claveOverride("pib", "2015")).toBe("pib@2015");
    expect(claveOverride("pib", null)).toBe("pib");
    expect(claveOverride("pib")).toBe("pib");
  });
  it("partirClave es la inversa y admite periodos con guión (mensuales)", () => {
    expect(partirClave("pib@2015")).toEqual({ cod: "pib", periodo: "2015" });
    expect(partirClave("ipc@2024-M12")).toEqual({ cod: "ipc", periodo: "2024-M12" });
    expect(partirClave("pib")).toEqual({ cod: "pib", periodo: null });
  });
});

describe("leerOverride", () => {
  const ov = { pib: 100, "pib@2015": 150, "pob@2016": 7 };
  it("la clave del periodo gana a la pelada", () => {
    expect(leerOverride(ov, "pib", "2015")).toBe(150);
  });
  it("otro periodo cae a la pelada (compatibilidad con escenarios antiguos)", () => {
    expect(leerOverride(ov, "pib", "2016")).toBe(100);
    expect(leerOverride(ov, "pib", null)).toBe(100);
  });
  it("una edición con periodo NO se aplica a otro periodo ni a periodo desconocido", () => {
    expect(leerOverride(ov, "pob", "2015")).toBeUndefined();
    expect(leerOverride(ov, "pob", null)).toBeUndefined();
    expect(leerOverride(ov, "pob", "2016")).toBe(7);
  });
  it("sin mapa de ubicación devuelve undefined", () => {
    expect(leerOverride(undefined, "pib", "2015")).toBeUndefined();
    expect(tieneOverride(undefined, "pib")).toBe(false);
  });
});

describe("overridesDeUbicacion", () => {
  const ov = { pib: 100, "pib@2015": 150, "pob@2016": 7, renta: 3 };
  it("resuelve cada indicador al periodo que se mira", () => {
    const p = (cod: string) => ({ pib: "2015", pob: "2016" })[cod] ?? null;
    expect(overridesDeUbicacion(ov, p)).toEqual({ pib: 150, pob: 7, renta: 3 });
  });
  it("sin periodo conocido solo valen las peladas", () => {
    expect(overridesDeUbicacion(ov)).toEqual({ pib: 100, renta: 3 });
  });
  it("la pelada no pisa a la del periodo aunque venga después en el objeto", () => {
    expect(overridesDeUbicacion({ "pib@2015": 150, pib: 100 }, () => "2015")).toEqual({ pib: 150 });
  });
  it("mapa vacío → objeto vacío", () => {
    expect(overridesDeUbicacion(undefined)).toEqual({});
  });
});
