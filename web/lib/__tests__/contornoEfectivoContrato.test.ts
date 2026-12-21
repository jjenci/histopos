// El contrato puro de `/api/geom/efectiva` por clave y cartografía (`lib/core/contornoEfectivo.ts`,
// fase 3, S10; desde C10, la única forma): cómo se leen sus piezas, la marca de virtual y el tope.

import { describe, expect, it } from "vitest";
import { MAX_PIEZAS, esCodigoVirtual, leerClaves } from "@/lib/core/contornoEfectivo";

describe("leerClaves", () => {
  it("vacío o ausente: ninguna", () => {
    expect(leerClaves(undefined, "sin")).toEqual({ ok: true, claves: [] });
    expect(leerClaves("", "con")).toEqual({ ok: true, claves: [] });
  });

  it("las tres formas de clave, recortadas y sin duplicados, en su orden", () => {
    expect(leerClaves("id:5,ine_provincia:09, provincia:09 ,id:5,adm2:27600", "sin")).toEqual({
      ok: true,
      claves: ["id:5", "ine_provincia:09", "provincia:09", "adm2:27600"],
    });
  });

  it("una que no es clave, o una virtual, es un error que dice cuál y en qué parámetro", () => {
    const mala = leerClaves("id:5,Burgos", "con");
    expect(mala).toEqual({ ok: false, message: expect.stringMatching(/^con: «Burgos» no es una clave/) });
    expect(leerClaves("id:5,,id:6", "sin").ok).toBe(false);
    expect(leerClaves("id:x", "sin").ok).toBe(false);
    const virtual = leerClaves("VIR:leon", "sin");
    expect(virtual).toEqual({ ok: false, message: expect.stringMatching(/unidad virtual/) });
  });
});

describe("la marca de virtual y el tope", () => {
  it("VIR:<id> alfanumérico", () => {
    expect(esCodigoVirtual("VIR:ab12")).toBe(true);
    expect(esCodigoVirtual("VIR:a-b")).toBe(false);
    expect(esCodigoVirtual("vir:ab")).toBe(false);
    expect(esCodigoVirtual("id:5")).toBe(false);
  });

  it("el tope: 300 piezas (la URL se queda en ~5 KB)", () => {
    expect(MAX_PIEZAS).toBe(300);
  });
});
