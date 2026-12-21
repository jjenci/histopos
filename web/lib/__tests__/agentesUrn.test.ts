import { describe, expect, it } from "vitest";
import { formatearUrn, parsearUrn, urnAPath } from "@/lib/agentes/urn";
import { codificarCursor, decodificarCursor } from "@/lib/agentes/cursor";
import { filtrosAParams, leerFiltros, rangoFechas } from "@/lib/agentes/filtros";

describe("urn", () => {
  it("parte tipo:esquema:codigo y deja los dos puntos sobrantes en el código", () => {
    expect(parsearUrn("entidad:iso_3166_1_alpha3:ESP")).toEqual({
      tipo: "entidad",
      esquema: "iso_3166_1_alpha3",
      codigo: "ESP",
    });
    // La relación de OHM se guarda con el número desnudo.
    expect(parsearUrn("entidad:ohm_relation:12")).toEqual({
      tipo: "entidad",
      esquema: "ohm_relation",
      codigo: "12",
    });
    expect(parsearUrn("objeto:clave:a:b:c")).toEqual({
      tipo: "objeto",
      esquema: "clave",
      codigo: "a:b:c",
    });
  });

  it("el urn canónico de una entidad por clave primaria", () => {
    expect(parsearUrn("entidad:id:282454")).toEqual({ tipo: "entidad", esquema: "id", codigo: "282454" });
    expect(parsearUrn(urnAPath("entidad:id:12"))).toEqual({ tipo: "entidad", esquema: "id", codigo: "12" });
  });

  it("rechaza lo que no es un urn", () => {
    for (const malo of ["", "entidad", "entidad:", "entidad::ESP", ":x:y", "Entidad:id:1", "entidad:id:a b", "entidad:1d:x"]) {
      expect(parsearUrn(malo), malo).toBeNull();
    }
    expect(parsearUrn("entidad:id:" + "x".repeat(201))).toBeNull();
  });

  it("ida y vuelta por la ruta", () => {
    const u = { tipo: "fuente", esquema: "source_id", codigo: "imf_weo_2026_04" };
    expect(parsearUrn(urnAPath(u))).toEqual(u);
    expect(formatearUrn(u)).toBe("fuente:source_id:imf_weo_2026_04");
  });
});

describe("cursor", () => {
  it("es opaco y reversible", () => {
    const c = { k: "Ávila", id: "42" };
    const s = codificarCursor(c);
    expect(s).not.toContain("Ávila");
    expect(decodificarCursor(s)).toEqual(c);
  });
  it("una basura no revienta: es null", () => {
    expect(decodificarCursor("no-es-base64-de-json")).toBeNull();
    expect(decodificarCursor(Buffer.from('{"k":1}').toString("base64url"))).toBeNull();
    expect(decodificarCursor(null)).toBeNull();
  });
});

describe("filtros", () => {
  it("un año suelto fija los dos extremos, y un intervalo al revés se endereza", () => {
    expect(leerFiltros(new URLSearchParams("anyo=1900"))).toMatchObject({ desde: 1900, hasta: 1900 });
    expect(leerFiltros(new URLSearchParams("desde=2020&hasta=1990"))).toMatchObject({ desde: 1990, hasta: 2020 });
    expect(leerFiltros({ desde: "abc" })).toMatchObject({ desde: null, hasta: null });
  });

  it("vuelve a la URL sin los vacíos y con `anyo` cuando los extremos coinciden", () => {
    const p = filtrosAParams({ desde: 1900, hasta: 1900, fuente: "natural_earth", q: null });
    expect(p.toString()).toBe("anyo=1900&fuente=natural_earth");
    expect(filtrosAParams({ desde: 1700, hasta: 2024 }).toString()).toBe("desde=1700&hasta=2024");
  });

  it("el intervalo de años es un daterange semiabierto, y entiende años negativos", () => {
    expect(rangoFechas({ desde: 1833, hasta: 1978 })).toEqual({ desde: "1833-01-01", hasta: "1979-01-01" });
    expect(rangoFechas({ desde: null, hasta: 6 })).toEqual({ desde: null, hasta: "0007-01-01" });
    expect(rangoFechas({ desde: -500, hasta: null })).toEqual({ desde: "0501-01-01 BC", hasta: null });
  });
});
