import { afterEach, describe, expect, it } from "vitest";
import fixture from "./fixtures/metaDato.json";
import { creditoDeSerie, creditosUnicos, type SerieCitable } from "@/lib/seo/credito";
import { elegirDestacados, indicadoresPreferidos } from "@/lib/seo/destacados";
import { metaDatoDe, registrarMetaDato, type MetaDato } from "@/lib/core/metaDato";
import { elegirNivel } from "@/lib/seo/nivel";

const SERIE: SerieCitable = {
  source_id: "ine_x",
  fuente_nombre: "Instituto Nacional de Estadística",
  licencia: "CC BY 4.0",
  atribucion: "Fuente: INE",
  atribucion_requerida: true,
  redistribuible: true,
  derivable: true,
  comercial: true,
  copyleft: false,
  licencia_clasificacion: "evidencia",
  official_url: "https://www.ine.es",
  provider: "INE",
};

describe("crédito de una ficha", () => {
  it("usa la atribución de la BD y no inventa avisos si la licencia consta", () => {
    expect(creditoDeSerie(SERIE)).toEqual({
      sourceId: "ine_x",
      fuente: "Instituto Nacional de Estadística",
      credito: "Fuente: INE",
      licencia: "CC BY 4.0",
      marcas: [],
      proveedor: "INE",
      urlOficial: "https://www.ine.es",
    });
  });

  it("sin proveedor ni url en la BD, salen nulos", () => {
    const c = creditoDeSerie({ ...SERIE, official_url: undefined, provider: null });
    expect(c.proveedor).toBeNull();
    expect(c.urlOficial).toBeNull();
  });

  it("copyleft lleva su marca en el crédito y en los avisos", () => {
    const c = creditoDeSerie({ ...SERIE, copyleft: true, licencia: "ODbL 1.0", atribucion: "© OpenStreetMap" });
    expect(c.credito).toBe("© OpenStreetMap (ODbL)");
    expect(c.marcas).toContain("ODbL");
  });

  it("una clasificación sin evidencia se marca «por confirmar»; sin clasificar, también", () => {
    expect(creditoDeSerie({ ...SERIE, licencia_clasificacion: "inferida" }).marcas).toEqual(["licencia por confirmar"]);
    expect(creditoDeSerie({ ...SERIE, licencia_clasificacion: null }).marcas).toEqual(["licencia sin clasificar"]);
  });

  it("sin atribución propia, el crédito es el nombre de la fuente; si no se exige, ninguno", () => {
    expect(creditoDeSerie({ ...SERIE, atribucion: null }).credito).toBe("Instituto Nacional de Estadística");
    expect(creditoDeSerie({ ...SERIE, atribucion_requerida: false }).credito).toBeNull();
  });

  it("una entrada por fuente", () => {
    expect(creditosUnicos([SERIE, SERIE, { ...SERIE, source_id: "otra" }]).map((c) => c.sourceId)).toEqual([
      "ine_x",
      "otra",
    ]);
  });
});

describe("destacados", () => {
  const FIXTURE = metaDatoDe(fixture) as MetaDato;
  afterEach(() => registrarMetaDato(FIXTURE));
  const c = (indicador: string, anyo_hasta: number, n_obs = 10) => ({ indicador, anyo_hasta, n_obs });
  // Los preferidos son los de `orden_destacado` del registro (el fixture de la BD en la 163).
  it("primero los preferidos del catálogo en su orden, luego el resto por recencia, máximo N", () => {
    expect(indicadoresPreferidos()).toEqual(["poblacion", "pib", "ipc"]);
    const r = elegirDestacados(
      [c("zeta", 2020), c("ipc", 2025), c("alfa", 2024), c("poblacion", 2023), c("pib", 2024)],
      4,
    );
    expect(r.map((x) => x.indicador)).toEqual(["poblacion", "pib", "ipc", "alfa"]);
  });
  it("una por indicador", () => {
    expect(elegirDestacados([c("pib", 2024), c("pib", 2020)], 4)).toHaveLength(1);
  });
  it("el orden lo pone el catálogo, sea cual sea el indicador", () => {
    registrarMetaDato({ ...FIXTURE, indicadores: { alfa: { ordenDestacado: 1 }, zeta: { ordenDestacado: 2 } } });
    const r = elegirDestacados([c("pib", 2025), c("zeta", 2020), c("alfa", 2010)], 3);
    expect(r.map((x) => x.indicador)).toEqual(["alfa", "zeta", "pib"]);
  });
  it("con una BD anterior a la 163 (sin `orden_destacado`), sin preferidos: todo por recencia", () => {
    registrarMetaDato({ ...FIXTURE, indicadores: {} });
    expect(indicadoresPreferidos()).toEqual([]);
    const r = elegirDestacados([c("pib", 2020), c("zeta", 2025), c("alfa", 2024)], 3);
    expect(r.map((x) => x.indicador)).toEqual(["zeta", "alfa", "pib"]);
  });
});

describe("nivel de una entidad", () => {
  const niveles = [
    { fuente_id: "a", label: "MUNICIPIOS" },
    { fuente_id: "b", label: "Municipio" },
    { fuente_id: "c", label: "Municipality" },
  ];
  it("prefiere la fuente del padre", () => {
    expect(elegirNivel(niveles, "c")).toBe("Municipality");
  });
  it("sin fuente de padre, el primero que no esté en mayúsculas", () => {
    expect(elegirNivel(niveles, null)).toBe("Municipio");
    expect(elegirNivel(niveles, "zzz")).toBe("Municipio");
  });
  it("si todo está en mayúsculas, el primero; sin etiquetas, nada", () => {
    expect(elegirNivel([{ fuente_id: "a", label: "PAÍS" }], null)).toBe("PAÍS");
    expect(elegirNivel([{ fuente_id: "a", label: null }, { fuente_id: "b", label: " " }], null)).toBeNull();
  });
});
