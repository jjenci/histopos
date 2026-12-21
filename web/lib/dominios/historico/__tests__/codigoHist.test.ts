import { describe, expect, it } from "vitest";
import {
  clasificarCodigoHist,
  codigoHistCanonico,
  esCodigoHistLegado,
} from "@/lib/dominios/historico/codigoHist";

const UUID = "5634d7c1-0000-4000-8000-000000000001";

describe("codigoHist: clasificar el código de una entidad histórica", () => {
  it("la clave de su entidad (`id:N`) es el canónico (fase 3, C3)", () => {
    expect(clasificarCodigoHist("id:282454")).toEqual({ esquema: "id", codigo: "282454", legado: false });
    expect(clasificarCodigoHist(" id:7 ")).toEqual({ esquema: "id", codigo: "7", legado: false });
    expect(esCodigoHistLegado("id:282454")).toBe(false);
    expect(clasificarCodigoHist("id:0")).toBeNull();
  });

  it("el ISO-3 y `entidad:id:N`, los canónicos de antes de C3, son legado: se reescriben", () => {
    expect(clasificarCodigoHist("ESP")).toEqual({ esquema: "iso_3166_1_alpha3", codigo: "ESP", legado: true });
    expect(clasificarCodigoHist(" yug ")).toEqual({ esquema: "iso_3166_1_alpha3", codigo: "YUG", legado: true });
    expect(clasificarCodigoHist("entidad:id:282454")).toEqual({ esquema: "id", codigo: "282454", legado: true });
    expect(esCodigoHistLegado("entidad:id:282454")).toBe(true);
    expect(esCodigoHistLegado("ESP")).toBe(true);
  });

  it("acepta el urn con cualquier esquema histórico y normaliza el código", () => {
    expect(clasificarCodigoHist("entidad:iso_3166_1_alpha3:esp")?.codigo).toBe("ESP");
    expect(clasificarCodigoHist("entidad:wikidata:q42")).toEqual({ esquema: "wikidata", codigo: "Q42", legado: false });
    expect(clasificarCodigoHist("entidad:ohm_relation:12")).toEqual({ esquema: "ohm_relation", codigo: "12", legado: false });
    expect(clasificarCodigoHist(`entidad:hist_polity:${UUID}`)?.esquema).toBe("hist_polity");
    expect(clasificarCodigoHist(`hist_polity:${UUID.toUpperCase()}`)).toEqual({
      esquema: "hist_polity",
      codigo: UUID,
      legado: false,
    });
  });

  it("un QID suelto es legado y se lee como wikidata", () => {
    expect(clasificarCodigoHist("Q12345")).toEqual({ esquema: "wikidata", codigo: "Q12345", legado: true });
    expect(clasificarCodigoHist("q7")).toEqual({ esquema: "wikidata", codigo: "Q7", legado: true });
    expect(esCodigoHistLegado("Q12345")).toBe(true);
  });

  it("un QID con la nota de OHM delante o en la grafía `wikidata:` de la ingesta, también", () => {
    for (const s of ["OHM/Q123", "wikidata:Q123", "wikidata:q123", "OHM/wikidata:Q123"]) {
      expect(clasificarCodigoHist(s), s).toEqual({ esquema: "wikidata", codigo: "Q123", legado: true });
    }
  });

  it("las cuatro grafías de una relación de OHM dan el mismo número desnudo", () => {
    for (const s of [
      "ohm:4567",
      "ohm:relation/4567",
      "ohm:relation:4567",
      "ohm_relation:4567",
      "OHM/ohm:4567",
      "OHM/ohm:relation/4567",
      "OHM/ohm:relation:4567",
      "OHM/ohm_relation:4567",
    ]) {
      expect(clasificarCodigoHist(s), s).toEqual({ esquema: "ohm_relation", codigo: "4567", legado: true });
    }
  });

  it("lo que no nombra a nadie es null", () => {
    for (const s of [
      "",
      "   ",
      null,
      undefined,
      "none exists",
      "OHM/none exists",
      "entidad:id:x",
      "entidad:id:0",
      "entidad:id:",
      "entidad:municipio:28079",
      "entidad:iso_3166_1_alpha3:ESPA",
      "Q0",
      "Q12a",
      "ohm:",
      "ohm:abc",
      "hist_polity:no-es-uuid",
      "ES",
      "CA:09",
      "AGG:pais:ESP",
      "wikidata:none exists",
      "wikidata:",
      "hist_territory:5634d7c1-0000-4000-8000-000000000001",
      "ADM:493",
    ]) {
      expect(clasificarCodigoHist(s), String(s)).toBeNull();
      expect(esCodigoHistLegado(s), String(s)).toBe(false);
    }
  });
});

describe("codigoHist: el código canónico", () => {
  it("la clave de la entidad antes que la polity (fase 3, C3: ya no el ISO-3)", () => {
    expect(codigoHistCanonico(282454, UUID)).toBe("id:282454");
    expect(codigoHistCanonico(282701, UUID)).toBe("id:282701");
    expect(codigoHistCanonico(null, UUID)).toBe(`hist_polity:${UUID}`);
  });

  it("el canónico se vuelve a clasificar como no legado (ida y vuelta)", () => {
    for (const c of [codigoHistCanonico(1, UUID), codigoHistCanonico(9, UUID), codigoHistCanonico(null, UUID)]) {
      const k = clasificarCodigoHist(c);
      expect(k, c).not.toBeNull();
      expect(k?.legado, c).toBe(false);
    }
  });

  it("el prefijo canónico no choca con los de agregado ni fusión", () => {
    const c = codigoHistCanonico(12, UUID);
    for (const p of ["CA:", "AGG:", "FUS:"]) expect(c.startsWith(p)).toBe(false);
  });
});
