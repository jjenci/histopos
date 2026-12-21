import { afterEach, describe, expect, it } from "vitest";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { construirLinaje, describirCalculo, describirLinaje } from "@/lib/core/linaje";
import {
  OBSERVADO,
  cobertura,
  describirProcedencia,
  esDerivadoTerritorial,
  esReconstruido,
  esRepartido,
  leerProxyReparto,
  reconstruido,
  rotuloProcedencia,
  type Procedencia,
} from "@/lib/core/procedencia";
import { dimensionesParaMapa } from "@/lib/core/referencia";
import { combinarFuentes } from "@/lib/core/fuentes";
import { entidadIdDe, itemsDesdeGeom } from "@/lib/core/itemsDesdeGeom";
import { agruparRespuestas, enriquecerConIndicadores } from "@/lib/query/useIndicadorData";
import { useAppStore } from "@/lib/store";
import type { QueryMetric } from "@/lib/store/types";
import type { GeoFeatureCollection, SerieProcedencia } from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas } from "@/lib/__tests__/_columnas";
import { conBloque } from "@/lib/__tests__/_bloque";

// Migración 143: series de país actual REPARTIDAS a las fronteras de la época.

const REPARTIDO: Procedencia = {
  tipo: "repartido", metodo: "area", cobertura: 0.9747, nOrigenes: 2,
  origenes: [
    { entidadId: 281531, codigo: "ESP", nombre: "España", peso: 0.9747, valor: 6_800_000 },
    { entidadId: 281532, codigo: "PRT", peso: 0.01 },
  ],
};

const POB: QueryMetric = { kind: "indicador", codigo: "poblacion" };
const MADDISON = { normalizacion: "total", metodo: "estimacion_historica" };

describe("procedencia · repartido", () => {
  it("es una derivación territorial, pero no un reconstruido", () => {
    expect(esRepartido(REPARTIDO)).toBe(true);
    expect(esReconstruido(REPARTIDO)).toBe(false);
    expect(esDerivadoTerritorial(REPARTIDO)).toBe(true);
    expect(esDerivadoTerritorial(reconstruido({ nivelOrigen: "provincia", nHijos: 1, nHijosTotal: 2 }))).toBe(true);
    expect(esDerivadoTerritorial(OBSERVADO)).toBe(false);
    expect(esDerivadoTerritorial(undefined)).toBe(false);
  });

  it("se describe en español, con el recuento y sin inventar nombres", () => {
    expect(describirProcedencia(REPARTIDO)).toBe(
      "Repartido por área desde 2 países actuales (fronteras de hoy) · cubre el 97 % de su territorio",
    );
    const uno: Procedencia = { tipo: "repartido", metodo: "area", cobertura: 1, nOrigenes: 1 };
    expect(describirProcedencia(uno)).toBe(
      "Repartido por área desde 1 país actual (fronteras de hoy) · cubre el 100 % de su territorio",
    );
    expect(describirProcedencia({ ...uno, metodo: "manual" })).toMatch(/^Repartido con pesos declarados/);
    expect(describirProcedencia({ ...uno, metodo: "proxy" })).toMatch(/^Repartido en proporción a otra serie/);
    expect(describirProcedencia({ ...uno, metodo: "mixto" })).toMatch(/^Repartido \(varios métodos\)/);
    expect(describirProcedencia(REPARTIDO)).not.toContain("España");
  });

  it("el rótulo corto distingue «Repartido» de «Reconstruido»", () => {
    expect(rotuloProcedencia(REPARTIDO)).toBe("Repartido");
    expect(rotuloProcedencia(reconstruido({ nivelOrigen: "provincia", nHijos: 1, nHijosTotal: 1 }))).toBe("Reconstruido");
    expect(rotuloProcedencia(OBSERVADO)).toBeUndefined();
  });

  it("su cobertura es la del territorio cubierto", () => {
    expect(cobertura(REPARTIDO)).toBeCloseTo(0.9747);
  });

  it("con varias fuentes, lo observado de otra gana al repartido", () => {
    const out = combinarFuentes([
      { id: "a", valores: new Map([["entidad:id:7", 10]]), procedencia: new Map([["entidad:id:7", REPARTIDO]]) },
      { id: "b", valores: new Map([["entidad:id:7", 12]]) },
    ]);
    expect(out.valores.get("entidad:id:7")).toBe(12);
    expect(out.fuente.get("entidad:id:7")).toBe("b");
  });
});

describe("linaje · repartido", () => {
  const serie = (calculo: SerieProcedencia["calculo"]): SerieProcedencia => ({
    serieId: 9, indicador: "poblacion", serieNombre: null, serieExterna: "reparto.pop",
    variante: null, unidad: "personas", nivel: "pais", periodo: "1500", tipoDato: null,
    calculo, derivacion: null, url: null,
    fuente: {
      sourceId: "ggdc_mpd_2023", nombre: "Maddison Project Database 2023", proveedor: "GGDC",
      urlOficial: null, estado: "active",
      licencia: { texto: "CC BY 4.0", atribucion: null, requerida: true, flags: null },
    },
    captura: null,
  });
  const CAMPO = `indicador:${claveEfectiva("poblacion", { ...MADDISON, referencia: "epoca" })}`;

  it("con la procedencia del mapa, dice que se repartió y desde dónde", () => {
    const l = construirLinaje({
      campo: CAMPO, valor: 6_700_000, codigo: "entidad:id:7", version: null,
      procedencia: REPARTIDO, serie: serie("repartido"),
    });
    expect(l.calculo).toMatchObject({ tipo: "repartido", detalle: { metodo: "area", nOrigenes: 2 } });
    expect(describirCalculo(l.calculo)).toBe("Repartido por área desde las fronteras actuales · GGDC");
  });

  it("solo con la marca de la serie tampoco cae en «observado»", () => {
    const l = construirLinaje({
      campo: CAMPO, valor: 1, codigo: "entidad:id:7", version: null, serie: serie("repartido"),
    });
    expect(l.calculo.tipo).toBe("repartido");
    expect(describirLinaje(l)).not.toContain("Observado");
  });
});

// Migración 149: el reparto por proxy nombra la serie en la ficha.

const PROXY_149 = {
  clave: "pob_eurostat_prov_2014", rotulo: "población de 2014 (Eurostat)",
  periodo: "fijo:2014", source_id: "eurostat_dissemination",
};

describe("procedencia · reparto por proxy (149)", () => {
  it("leerProxyReparto: sin la 149 (null) o con basura no hay proxy", () => {
    expect(leerProxyReparto(null)).toBeUndefined();
    expect(leerProxyReparto(undefined)).toBeUndefined();
    expect(leerProxyReparto("población")).toBeUndefined();
    expect(leerProxyReparto([PROXY_149])).toBeUndefined();
    expect(leerProxyReparto({ clave: "x" })).toBeUndefined();
    expect(leerProxyReparto({ clave: "x", rotulo: "  " })).toBeUndefined();
  });

  it("leerProxyReparto: la fila entera de la 149, con y sin imputación", () => {
    expect(leerProxyReparto(PROXY_149)).toEqual({
      clave: "pob_eurostat_prov_2014", rotulo: "población de 2014 (Eurostat)",
      periodo: "fijo:2014", sourceId: "eurostat_dissemination",
    });
    const conImp = leerProxyReparto({ ...PROXY_149, imputacion: { metodo: "densidad_media", piezas: ["07", 35, "38"] } });
    expect(conImp?.imputacion).toEqual({ metodo: "densidad_media", piezas: ["07", "38"] });
    // Imputación mal formada: se ignora, el proxy sigue valiendo.
    expect(leerProxyReparto({ ...PROXY_149, imputacion: { piezas: "07" } })).not.toHaveProperty("imputacion");
    expect(leerProxyReparto({ ...PROXY_149, imputacion: { metodo: "x", piezas: [] } })).not.toHaveProperty("imputacion");
  });

  const proxy = leerProxyReparto(PROXY_149)!;
  const uno: Procedencia = { tipo: "repartido", metodo: "proxy", cobertura: 1, nOrigenes: 1, proxy };

  it("con proxy la ficha nombra la serie", () => {
    expect(describirProcedencia(uno)).toBe(
      "Repartido por población de 2014 (Eurostat) desde 1 país actual (fronteras de hoy) · cubre el 100 % de su territorio",
    );
  });

  it("mixto con proxy dice el proxy y el área", () => {
    expect(describirProcedencia({ ...uno, metodo: "mixto", nOrigenes: 2 })).toMatch(
      /^Repartido por población de 2014 \(Eurostat\) y por área desde 2 países actuales/,
    );
  });

  it("la imputación se cuenta en singular y en plural, y un método desconocido no inventa el «por»", () => {
    const con = (metodo: string, piezas: string[]): Procedencia => ({ ...uno, proxy: { ...proxy, imputacion: { metodo, piezas } } });
    expect(describirProcedencia(con("densidad_media", ["07"]))).toBe(
      "Repartido por población de 2014 (Eurostat) desde 1 país actual (fronteras de hoy), con 1 provincia estimada por densidad media · cubre el 100 % de su territorio",
    );
    expect(describirProcedencia(con("densidad_media", ["07", "35", "38"]))).toContain(
      ", con 3 provincias estimadas por densidad media ·",
    );
    expect(describirProcedencia(con("otro", ["07", "35"]))).toContain(", con 2 provincias estimadas ·");
  });

  it("sin proxy, el texto de siempre", () => {
    expect(describirProcedencia({ ...uno, proxy: undefined })).toMatch(/^Repartido en proporción a otra serie desde 1 país actual/);
    expect(describirProcedencia(REPARTIDO)).toMatch(/^Repartido por área desde 2 países actuales/);
    // Un proxy con método de área (no debería llegar) no cambia el texto del área.
    expect(describirProcedencia({ ...REPARTIDO, proxy })).toMatch(/^Repartido por área desde/);
  });

  it("el linaje copia el proxy y lo nombra", () => {
    const l = construirLinaje({
      campo: `indicador:${claveEfectiva("poblacion", { ...MADDISON, referencia: "epoca" })}`,
      valor: 1, codigo: "entidad:id:7", version: null, procedencia: uno,
    });
    expect(l.calculo).toMatchObject({ tipo: "repartido", detalle: { metodo: "proxy", proxy: { clave: "pob_eurostat_prov_2014" } } });
    expect(describirCalculo(l.calculo)).toBe("Repartido por población de 2014 (Eurostat) desde las fronteras actuales");
    expect(describirCalculo({ tipo: "repartido", detalle: { metodo: "mixto", cobertura: 1, nOrigenes: 2, proxy }, serie: null })).toBe(
      "Repartido por población de 2014 (Eurostat) y por área desde las fronteras actuales",
    );
    expect(describirCalculo({ tipo: "repartido", detalle: { metodo: "proxy", cobertura: 1, nOrigenes: 1 }, serie: null })).toBe(
      "Repartido desde las fronteras actuales",
    );
  });
});

describe("itemsDesdeGeom · la fila de una feature", () => {
  const feat = (props: Record<string, unknown>): GeoFeatureCollection["features"][number] => ({
    type: "Feature", id: "x", geometry: { type: "Point", coordinates: [0, 0] },
    properties: { clave: "id:281531", nombre: "Castilla", ...props },
  });

  it("sin un código aparte para la entidad (NIV-21): la clave es el código; el de mostrar, si lo trae", () => {
    const [a, b] = itemsDesdeGeom([feat({ entidad_id: 281531, codigo: "ESP", esquema: "iso_3166_1_alpha3" }), feat({})]);
    expect(a).toEqual({ id: 0, clave: "id:281531", nombre: "Castilla", codigoMostrar: { esquema: "iso_3166_1_alpha3", codigo: "ESP" } });
    expect(b).toEqual({ id: 1, clave: "id:281531", nombre: "Castilla" });
    expect(entidadIdDe({ clave: "x", nombre: "x", entidad_id: "42" })).toBe(42);
  });
});

describe("enriquecerConIndicadores · casado por entidad (mapa histórico, C3)", () => {
  const CLAVE = claveEfectiva("poblacion", { ...MADDISON, referencia: "epoca" });
  const item = (codigo: string): ResultadoAmbito => (conBloque({
    id: 1, clave: codigo, nombre: codigo, ganador: null, partidos: [], participacion: null,
  }));

  it("una polity, nombrada por su clave, casa con su serie repartida por la entidad de la fila (`entidad=1`)", () => {
    const datos = agruparRespuestas(
      [{ codigo: "poblacion", dimensiones: { ...MADDISON, referencia: "epoca" } }],
      [{
        periodo: "1500",
        items: [{ clave: "entidad:id:281531", entidad_id: 281531, valor: 6_700_000, procedencia: REPARTIDO }],
      }],
    );
    // La procedencia repartida se conserva (antes solo viajaba la reconstruida).
    expect(datos.procedenciaByCodigo.get(CLAVE)?.get("id:281531")).toEqual(REPARTIDO);
    const [esp, otra, sinEntidad] = enriquecerConIndicadores(
      [item("id:281531"), item("hist_polity:abc"), item("id:281571")],
      datos.byCodigo, undefined, datos.procedenciaByCodigo,
    );
    expect(columnas(esp).indicadores?.[CLAVE]).toBe(6_700_000);
    expect(columnas(esp).indicadoresProcedencia?.[CLAVE]).toEqual(REPARTIDO);
    expect(columnas(otra).indicadores).toBeUndefined();
    expect(columnas(sinEntidad).indicadores).toBeUndefined();
  });

  it("dos filas de la misma entidad: la observada gana a la repartida, llegue antes o después", () => {
    const filas = [
      { clave: "ESP", entidad_id: 5, valor: 1 },
      { clave: "entidad:id:5", entidad_id: 5, valor: 2, procedencia: REPARTIDO },
    ];
    for (const items of [filas, [...filas].reverse()]) {
      const datos = agruparRespuestas([{ codigo: "poblacion" }], [{ items } as never]);
      const [out] = enriquecerConIndicadores([item("id:5")], datos.byCodigo, undefined, datos.procedenciaByCodigo);
      expect(columnas(out).indicadores?.poblacion).toBe(1);
      expect(columnas(out).indicadoresProcedencia?.poblacion).toEqual(OBSERVADO);
    }
  });
});

describe("referencia · dimensionesParaMapa", () => {
  it("en el mapa histórico un indicador pide las fronteras de la época", () => {
    expect(dimensionesParaMapa(MADDISON, FUENTE_FRONTERAS_HIST, POB)).toEqual({ ...MADDISON, referencia: "epoca" });
    expect(dimensionesParaMapa(null, FUENTE_FRONTERAS_HIST, POB)).toEqual({ referencia: "epoca" });
  });

  it("fuera de él se quita `epoca`, sin tocar `agente` ni un `actual` explícito", () => {
    expect(dimensionesParaMapa({ ...MADDISON, referencia: "epoca" }, null, POB)).toEqual(MADDISON);
    expect(dimensionesParaMapa({ referencia: "epoca" }, "cgaz", POB)).toBeNull();
    const agente = { referencia: "agente" };
    expect(dimensionesParaMapa(agente, null, POB)).toBe(agente);
    expect(dimensionesParaMapa(agente, FUENTE_FRONTERAS_HIST, POB)).toBe(agente);
    const actual = { referencia: "actual" };
    expect(dimensionesParaMapa(actual, FUENTE_FRONTERAS_HIST, POB)).toBe(actual);
  });

  it("una métrica electoral no se toca", () => {
    expect(dimensionesParaMapa(null, FUENTE_FRONTERAS_HIST, { kind: "participacion" })).toBeNull();
    expect(dimensionesParaMapa(null, FUENTE_FRONTERAS_HIST, null)).toBeNull();
  });
});

describe("store · referencia al entrar y salir del mapa histórico", () => {
  afterEach(() => {
    useAppStore.getState().setFuenteFronteras(null);
    useAppStore.getState().setDato({ metrica: null });
  });

  it("entrar en OHM añade `referencia=epoca` al dato y a su entrada; salir la quita", () => {
    const s = useAppStore.getState;
    s().setDato({ metrica: POB, dimensiones: MADDISON });
    s().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    expect(s().dato.dimensiones).toEqual({ ...MADDISON, referencia: "epoca" });
    expect(s().datosSeleccion[s().datoEnMapa!].dimensiones).toEqual({ ...MADDISON, referencia: "epoca" });
    s().setFuenteFronteras(null);
    expect(s().dato.dimensiones).toEqual(MADDISON);
  });

  it("volver a «fronteras actuales» dentro del mapa histórico se respeta", () => {
    const s = useAppStore.getState;
    s().setDato({ metrica: POB, dimensiones: MADDISON });
    s().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    s().setDato({ dimensiones: MADDISON });
    expect(s().dato.dimensiones).toEqual(MADDISON);
  });

  it("cambiar de indicador estando en el mapa histórico ya lo pide de la época", () => {
    const s = useAppStore.getState;
    s().setDato({ metrica: POB, dimensiones: MADDISON });
    s().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    s().setDato({ metrica: { kind: "indicador", codigo: "pib" } });
    expect(s().dato.dimensiones).toEqual({ referencia: "epoca" });
  });

  it("una métrica electoral no se toca", () => {
    const s = useAppStore.getState;
    s().setDato({ metrica: { kind: "participacion" } });
    s().setFuenteFronteras(FUENTE_FRONTERAS_HIST);
    expect(s().dato.dimensiones).toBeNull();
  });
});
