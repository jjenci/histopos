// @vitest-environment node
//
// Los datos del titular salen del entorno (`lib/core/legal.ts`): lo que falta se ve como
// pendiente y se nombra, los defectos solo donde tienen sentido, nada se inventa.

import { describe, expect, it } from "vitest";
import { PENDIENTE, esCorreo, valoresLegalesDeEnv } from "@/lib/core/legal";
import { NOMBRE_PRODUCTO, PAGINAS_LEGALES, RUTAS_LEGALES } from "@/lib/core/identidad";
import { VARIABLES_LEGALES } from "@/lib/core/arranque";

describe("valoresLegalesDeEnv", () => {
  it("con todo, no falta nada", () => {
    const v = valoresLegalesDeEnv({
      DATAMAPS_TITULAR: "Alguien",
      DATAMAPS_NIF: "00000000T",
      DATAMAPS_DOMICILIO: "Calle X",
      DATAMAPS_CONTACTO: "a@b.c",
    });
    expect(v.faltan).toEqual([]);
    expect(v.titular).toBe("Alguien");
    expect(v.jurisdiccion).toMatch(/España/);
    expect(v.proxyOCdn).toMatch(/Cloudflare/);
  });

  it("lo que falta se marca como pendiente y se lista por su variable", () => {
    const v = valoresLegalesDeEnv({ DATAMAPS_TITULAR: " " });
    expect(v.titular).toBe(PENDIENTE);
    expect(v.nif).toBe(PENDIENTE);
    expect(v.contacto).toBe(PENDIENTE);
    expect(v.faltan).toEqual(["DATAMAPS_TITULAR", "DATAMAPS_NIF", "DATAMAPS_DOMICILIO", "DATAMAPS_CONTACTO"]);
  });

  it("las variables que avisa el arranque están entre las que leen las páginas", () => {
    const v = valoresLegalesDeEnv({});
    for (const variable of VARIABLES_LEGALES) expect(v.faltan).toContain(variable);
  });

  it("esCorreo", () => {
    expect(esCorreo("contacto@x.es")).toBe(true);
    expect(esCorreo("Calle Mayor 1")).toBe(false);
  });
});

describe("identidad", () => {
  it("las rutas legales son cinco, únicas y absolutas", () => {
    expect(RUTAS_LEGALES).toHaveLength(5);
    expect(new Set(RUTAS_LEGALES).size).toBe(5);
    for (const r of RUTAS_LEGALES) expect(r).toMatch(/^\/[a-z-]+$/);
    expect(PAGINAS_LEGALES.map((p) => p.clave)).toContain("licencias");
    expect(NOMBRE_PRODUCTO).toBeTruthy();
  });
});
