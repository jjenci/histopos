// @vitest-environment node
//
// La comprobación del entorno al arrancar (`lib/core/arranque.ts`): en producción, la
// web sin el rol `app_web` o sin token no arranca; sin `SITE_URL` solo avisa; en
// desarrollo no se queja de nada.

import { describe, expect, it } from "vitest";
import { arranqueEstricto, comprobarEntorno, usuarioDeDsn } from "@/lib/core/arranque";

const BIEN = {
  DATABASE_URL: "postgres://app_web:pw@db:5432/datamaps?sslmode=disable",
  DATAMAPS_ADMIN_TOKEN: "x".repeat(64),
  SITE_URL: "https://datamaps.example",
  DATAMAPS_TITULAR: "Alguien",
  DATAMAPS_CONTACTO: "contacto@datamaps.example",
};

describe("usuarioDeDsn", () => {
  it("lee el usuario de un DSN postgres, también codificado", () => {
    expect(usuarioDeDsn("postgres://app_web:pw@db:5432/datamaps")).toBe("app_web");
    expect(usuarioDeDsn("postgresql://a%40b:pw@db/x")).toBe("a@b");
    expect(usuarioDeDsn("postgres://db/x")).toBeNull();
    expect(usuarioDeDsn("mysql://u:p@h/x")).toBeNull();
    expect(usuarioDeDsn("no es una url")).toBeNull();
    expect(usuarioDeDsn(undefined)).toBeNull();
  });
});

describe("comprobarEntorno · producción", () => {
  it("con todo en su sitio no hay errores ni avisos", () => {
    expect(comprobarEntorno(BIEN, true)).toEqual({ errores: [], avisos: [] });
  });

  it("el DSN con el rol de la ingesta es un error que nombra a app_web", () => {
    const r = comprobarEntorno({ ...BIEN, DATABASE_URL: "postgres://datamaps:pw@db:5432/datamaps" }, true);
    expect(r.errores).toHaveLength(1);
    expect(r.errores[0]).toMatch(/«datamaps».*«app_web»/);
  });

  it("DATAMAPS_DB_ROL declara otro rol a propósito", () => {
    const r = comprobarEntorno({ ...BIEN, DATABASE_URL: "postgres://otro:pw@db/x", DATAMAPS_DB_ROL: "otro" }, true);
    expect(r.errores).toEqual([]);
  });

  it("sin DATABASE_URL ni token: dos errores", () => {
    const r = comprobarEntorno({ ...BIEN, DATABASE_URL: undefined, DATAMAPS_ADMIN_TOKEN: undefined }, true);
    expect(r.errores).toHaveLength(2);
    expect(r.errores.join("\n")).toMatch(/DATABASE_URL no está definida/);
    expect(r.errores.join("\n")).toMatch(/DATAMAPS_ADMIN_TOKEN/);
  });

  it("un token corto solo avisa", () => {
    const r = comprobarEntorno({ ...BIEN, DATAMAPS_ADMIN_TOKEN: "corto" }, true);
    expect(r.errores).toEqual([]);
    expect(r.avisos.join("\n")).toMatch(/32 caracteres/);
  });

  it("sin SITE_URL (o inválida) y sin datos legales: avisos, no errores", () => {
    const r = comprobarEntorno({ ...BIEN, SITE_URL: "ftp://x", DATAMAPS_TITULAR: " ", DATAMAPS_CONTACTO: undefined }, true);
    expect(r.errores).toEqual([]);
    expect(r.avisos).toHaveLength(3);
    expect(r.avisos[0]).toMatch(/SITE_URL/);
    expect(r.avisos.join("\n")).toMatch(/DATAMAPS_TITULAR/);
    expect(r.avisos.join("\n")).toMatch(/DATAMAPS_CONTACTO/);
  });
});

describe("comprobarEntorno · desarrollo", () => {
  it("no exige nada", () => {
    expect(comprobarEntorno({}, false)).toEqual({ errores: [], avisos: [] });
  });
});

describe("arranqueEstricto", () => {
  it("por defecto se para; solo `DATAMAPS_ARRANQUE=avisar` lo deja en avisos", () => {
    expect(arranqueEstricto({})).toBe(true);
    expect(arranqueEstricto({ DATAMAPS_ARRANQUE: "" })).toBe(true);
    expect(arranqueEstricto({ DATAMAPS_ARRANQUE: "off" })).toBe(true);
    expect(arranqueEstricto({ DATAMAPS_ARRANQUE: " avisar " })).toBe(false);
  });
});
