import { describe, it, expect } from "vitest";
import { componerCreditos, CREDITO_BASEMAP } from "@/lib/core/linaje";
import { reqsCreditoExtra, unirFuentesEnUso } from "@/lib/query/useCreditos";
import type { FuenteDataset, Licencia } from "@/lib/types";

function licencia(p: Partial<Licencia> = {}): Licencia {
  return { texto: "CC BY 4.0", atribucion: null, requerida: true, flags: null, ...p };
}

function fuente(p: Partial<FuenteDataset> & { sourceId: string }): FuenteDataset {
  return {
    nombre: null,
    proveedor: null,
    urlOficial: null,
    estado: "active",
    licencia: licencia(),
    ...p,
  };
}

describe("componerCreditos", () => {
  it("acredita el basemap aunque no haya ninguna fuente en pantalla", () => {
    expect(componerCreditos({})).toEqual([CREDITO_BASEMAP]);
  });

  it("cita la geometría y después lo del dominio que se mira, en ese orden", () => {
    // Las líneas del dominio llegan escritas (`InterfazDominio.creditos`); el núcleo no sabe qué son.
    const out = componerCreditos({
      geom: fuente({ sourceId: "ign", proveedor: "IGN" }),
      dominio: ["Lo del dominio: X"],
    });
    expect(out).toEqual(["Geometrías: IGN", "Lo del dominio: X", CREDITO_BASEMAP]);
  });

  it("la geometría solo si su licencia lo exige", () => {
    const ign = fuente({ sourceId: "ign", proveedor: "IGN", licencia: licencia({ requerida: false }) });
    expect(componerCreditos({ geom: ign })).toEqual([CREDITO_BASEMAP]);
  });

  it("no repite una fuente ya citada por la geometría", () => {
    const ine = fuente({ sourceId: "ine", proveedor: "INE" });
    const out = componerCreditos({ geom: ine, fuentes: [ine] });
    expect(out).toEqual(["Geometrías: INE", CREDITO_BASEMAP]);
  });

  it("usa la atribución literal de la licencia cuando la fuente la trae", () => {
    const out = componerCreditos({
      fuentes: [
        fuente({
          sourceId: "wdi",
          proveedor: "Banco Mundial",
          licencia: licencia({ atribucion: "World Bank, WDI (CC BY 4.0)" }),
        }),
      ],
    });
    expect(out).toEqual(["World Bank, WDI (CC BY 4.0)", CREDITO_BASEMAP]);
  });
});

describe("componerCreditos · copyleft (Bloque 5)", () => {
  const SA = {
    redistribuible: true, derivable: true, comercial: true, copyleft: true,
    clasificacion: "evidencia" as const,
  };

  it("una fuente copyleft lleva la marca en su crédito", () => {
    const out = componerCreditos({
      fuentes: [
        fuente({
          sourceId: "vdem",
          proveedor: "V-Dem Institute",
          licencia: licencia({ texto: "CC BY-SA 4.0 con atribucion", flags: SA }),
        }),
      ],
    });
    expect(out).toEqual(["V-Dem Institute (CC BY-SA)", CREDITO_BASEMAP]);
  });

  it("si la atribución literal ya lleva la marca, no se repite", () => {
    const out = componerCreditos({
      fuentes: [
        fuente({
          sourceId: "vdem",
          licencia: licencia({ atribucion: "V-Dem v16 (CC BY-SA)", flags: SA }),
        }),
      ],
    });
    expect(out).toEqual(["V-Dem v16 (CC BY-SA)", CREDITO_BASEMAP]);
  });

  it("ODbL se marca como ODbL, y sin flags no se marca nada", () => {
    const odbl = fuente({
      sourceId: "osm",
      proveedor: "OSM",
      licencia: licencia({ texto: "ODbL 1.0", flags: SA }),
    });
    const sinFlags = fuente({ sourceId: "ign", proveedor: "IGN" });
    expect(componerCreditos({ fuentes: [odbl, sinFlags] })).toEqual([
      "OSM (ODbL)", "IGN", CREDITO_BASEMAP,
    ]);
  });
});

describe("créditos con varias fuentes", () => {
  const combinacion = {
    clave: "poblacion",
    fuentes: [
      { id: "eurostat", fuente: { dataset: "eurostat" }, posicion: 0, estado: "ok" as const, recuento: 49, licencia: null },
      { id: "ine", fuente: { dataset: "ine" }, posicion: 1, estado: "ok" as const, recuento: 3, licencia: null },
      { id: "wdi", fuente: { dataset: "wdi" }, posicion: 2, estado: "ok" as const, recuento: 0, licencia: null },
      { id: "weo_1", fuente: { dataset: null, sourceId: "weo_1" }, posicion: 3, estado: "ok" as const, recuento: 2, licencia: null },
    ],
  };
  const base = { indicador: "poblacion", nivel: "provincia", periodo: "2021", dataset: "eurostat" };

  it("se acredita cada fuente extra que APORTA, en huecos fijos", () => {
    expect(reqsCreditoExtra(base, combinacion)).toEqual([
      { indicador: "poblacion", nivel: "provincia", periodo: "2021", dataset: "ine" },
      { indicador: "poblacion", nivel: "provincia", periodo: "2021", fuente: "weo_1" },
      null,
    ]);
    // Sin combinación, los huecos van vacíos (las llamadas a hooks no cambian).
    expect(reqsCreditoExtra(base, null)).toEqual([null, null, null]);
  });

  it("se concatenan sin repetir, y componerCreditos no repite el crédito", () => {
    const enUso = (sourceId: string, proveedor: string) => ({
      ...fuente({ sourceId, proveedor }), nSeries: 1, unidad: null, periodo: "2021",
    });
    const unidas = unirFuentesEnUso([[enUso("eurostat", "Eurostat")], [enUso("ine", "INE"), enUso("eurostat", "Eurostat")], undefined]);
    expect(unidas.map((f) => f.sourceId)).toEqual(["eurostat", "ine"]);
    expect(componerCreditos({ fuentes: unidas })).toHaveLength(3);
  });
});
