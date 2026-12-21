import { describe, it, expect, expectTypeOf } from "vitest";
import { t, DICCIONARIOS, type ClaveI18n } from "@/lib/i18n";
import { es } from "@/lib/i18n/es";
import { formatearNumero, formatearFecha } from "@/lib/i18n/formato";
import { textoAnio } from "@/lib/core/historico";

describe("t()", () => {
  it("interpola y deja visible el parámetro ausente", () => {
    expect(t("historico.rotuloLindes", { anio: 1700 })).toBe("Lindes de 1700");
    expect(t("historico.rotuloLindes")).toBe("Lindes de {anio}");
    expect(t("historico.rotuloLindes", {})).toBe("Lindes de {anio}");
  });

  it("elige _one / _other según count", () => {
    expect(t("historico.sinFecha", { count: 1 })).toBe("1 entidad sin fecha conocida no se muestra");
    expect(t("historico.sinFecha", { count: 105 })).toBe("105 entidades sin fecha conocida no se muestran");
  });

  it("cae a es con un locale desconocido y a la clave si no existe, sin lanzar", () => {
    expect(t("tiempo.anioAC", { anio: 44 }, "xx" as never)).toBe("44 a. C.");
    expect(t("no.existe" as ClaveI18n)).toBe("no.existe");
  });

  it("una clave inexistente falla en tsc", () => {
    // @ts-expect-error clave que no está en el diccionario
    const x: ClaveI18n = "no.existe";
    expect(x).toBe("no.existe");
    expectTypeOf<"onboarding.titulo">().toExtend<ClaveI18n>();
  });

  it("registra es y su diccionario no cambia sin querer", () => {
    expect(DICCIONARIOS.es).toBe(es);
    expect(es).toMatchSnapshot();
  });
});

describe("formato", () => {
  it("número con coma decimal en es", () => {
    expect(formatearNumero(58.3, { minimumFractionDigits: 1 })).toBe("58,3");
  });
  it("fecha en es", () => {
    expect(formatearFecha(new Date(Date.UTC(2020, 2, 5)), { timeZone: "UTC", day: "numeric", month: "long" })).toBe("5 de marzo");
  });
  it("año a. C. sale del diccionario", () => {
    expect(textoAnio(-44)).toBe("44 a. C.");
    expect(textoAnio(1700)).toBe("1700");
  });
});
