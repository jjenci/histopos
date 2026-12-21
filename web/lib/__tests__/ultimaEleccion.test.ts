import { describe, expect, it } from "vitest";
import { esDelPais, ultimasEleccionesDePais } from "@/lib/core/ultimaEleccion";
import type { Eleccion } from "@/lib/types";

const e = (id: string, fecha: string, o: Partial<Eleccion> = {}): Eleccion => ({
  id, tipo: "generales", fecha, denominacion: id, jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1,
  pais_iso3: "ESP", ...o,
});

const TODAS: Eleccion[] = [
  e("es-2019", "2019-11-10"),
  e("es-2023", "2023-07-23"),
  e("es-2027", "2027-07-23"),
  e("de-2021", "2021-09-26", { jurisdiccion_id: "DE-BT", pais: "DE", pais_iso3: "DEU" }),
  e("de-2025", "2025-02-23", { jurisdiccion_id: "DE-BT", pais: "DE", pais_iso3: "DEU" }),
  e("fr-2022", "2022-06-19", { jurisdiccion_id: "FR-AN", pais: "FR", pais_iso3: "FRA", vueltas: 2 }),
];

describe("ultimasEleccionesDePais", () => {
  it("la más reciente ya celebrada del país", () => {
    expect(ultimasEleccionesDePais(TODAS, "DEU", "2026-10-26").map((x) => x.id)).toEqual(["de-2025"]);
  });

  it("excluye las que aún no han ocurrido", () => {
    expect(ultimasEleccionesDePais(TODAS, "ESP", "2026-10-26").map((x) => x.id)).toEqual(["es-2023"]);
    expect(ultimasEleccionesDePais(TODAS, "ESP", "2027-07-23").map((x) => x.id)).toEqual(["es-2027"]);
  });

  it("en una fecha del pasado, la última entonces", () => {
    expect(ultimasEleccionesDePais(TODAS, "DEU", "2022-01-01").map((x) => x.id)).toEqual(["de-2021"]);
    expect(ultimasEleccionesDePais(TODAS, "DEU", "2020-01-01")).toEqual([]);
    expect(ultimasEleccionesDePais(TODAS, "DEU", "0044-07-01 BC")).toEqual([]);
  });

  it("una por jurisdicción, la más reciente primero", () => {
    const dosCamaras = [
      ...TODAS,
      e("es-senado-2023", "2023-07-23", { jurisdiccion_id: "ES-SE" }),
      e("es-senado-2019", "2019-11-10", { jurisdiccion_id: "ES-SE" }),
    ];
    expect(ultimasEleccionesDePais(dosCamaras, "ESP", "2026-10-26").map((x) => x.id)).toEqual(["es-2023", "es-senado-2023"]);
  });

  it("un país sin elecciones cargadas, o un código que no es de país, da vacío", () => {
    expect(ultimasEleccionesDePais(TODAS, "CHN", "2026-10-26")).toEqual([]);
    expect(ultimasEleccionesDePais(TODAS, "08", "2026-10-26")).toEqual([]);
    expect(ultimasEleccionesDePais([], "ESP", "2026-10-26")).toEqual([]);
  });

  it("no depende del orden en que llega la lista ni de las mayúsculas del código", () => {
    const r = (xs: Eleccion[]) => ultimasEleccionesDePais(xs, "esp", "2026-10-26").map((x) => x.id);
    expect(r([...TODAS].reverse())).toEqual(r(TODAS));
  });
});

describe("esDelPais", () => {
  it("una general española anterior a la 117 no tiene país pero es de España", () => {
    const vieja = e("es-1996", "1996-03-03", { jurisdiccion_id: null, pais: null, pais_iso3: null });
    expect(esDelPais(vieja, "ESP")).toBe(true);
    expect(esDelPais(vieja, "FRA")).toBe(false);
  });
});
