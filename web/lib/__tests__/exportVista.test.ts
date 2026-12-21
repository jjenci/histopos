import { describe, it, expect } from "vitest";
import { componerPng, construirGeoJsonVista, filas, unirCreditos, type VistaExportable } from "@/lib/export/vista";
import { TOKENS_POR_DEFECTO } from "@/lib/map/tokensMapa";
import type { ResultadoAmbito, ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { conColumnas } from "@/lib/__tests__/_columnas";

// `extra` puede traer columnas planas (`indicadores`): se trasponen a celdas (`_columnas.ts`).
const item = (codigo: string, nombre: string, extra: Partial<ResultadoPlano> = {}) =>
  conColumnas({
    clave: codigo,
    nombre,
    partidos: [],
    ganador: null,
    participacion: null,
    ...extra,
  }) as ResultadoAmbito;

const base = (over: Partial<VistaExportable> = {}): VistaExportable => ({
  items: [],
  metrica: null,
  etiquetaValor: "valor",
  nivel: "provincia",
  creditos: ["Geometrías: IGN CNIG"],
  ...over,
});

describe("export de la vista: el valor exportado es el que se ve", () => {
  it("con un indicador activo saca el valor del indicador, no una celda vacía", () => {
    // El fallo que esto vigila: exportar `items` SIN enriquecer con el indicador
    // producía un fichero entero de celdas vacías, y sin ningún aviso.
    const v = base({
      metrica: { kind: "indicador", codigo: "pib" },
      etiquetaValor: "PIB",
      items: [item("01", "Araba/Álava", { indicadores: { pib: 41700 } } as Partial<ResultadoAmbito>)],
    });
    expect(filas(v)).toEqual([{ codigo: "01", nombre: "Araba/Álava", valor: 41700 }]);
  });

  it("con el resultado electoral exporta la sigla ganadora, que es lo que pinta el mapa", () => {
    const v = base({
      metrica: { kind: "resultado" },
      items: [item("28", "Madrid", { ganador: { sigla: "PP", color: "#1d6cc4", votos: 10, pct: 0.4, escanos: 3 } })],
    });
    expect(filas(v)[0].valor).toBe("PP");
  });

  it("sin dato no hay valor que exportar, aunque el item traiga un ganador", () => {
    const v = base({
      items: [item("28", "Madrid", { ganador: { sigla: "PP", color: "#1d6cc4", votos: 10, pct: 0.4, escanos: 3 } })],
    });
    expect(filas(v)[0].valor).toBeNull();
  });

  it("una medida que lee otra elección se exporta con sus filas (`ctx`), no vacía", () => {
    const otra = new Map([["g-2019", new Map([["28", item("28", "Madrid", { ganador: { sigla: "PSOE", color: "#000", votos: 1, pct: 0.4, escanos: 1 } })]])]]);
    const v = base({ metrica: { kind: "ganador_en", periodo: "g-2019" }, items: [item("28", "Madrid")], ctx: otra });
    expect(filas(v)[0].valor).toBe("PSOE");
  });

  it("una ubicación sin dato sale como null, no como cero", () => {
    const v = base({
      metrica: { kind: "indicador", codigo: "pib" },
      items: [item("52", "Melilla")],
    });
    expect(filas(v)[0].valor).toBeNull();
  });
});

describe("export de la vista: el código de una unidad nombrada por su clave (fase 3, C3 y C4)", () => {
  it("una subregión agrupada sale con su M49 y un país con su ISO-3; sin código para mostrar, vacío; nunca la clave", () => {
    const v = base({
      nivel: "pais",
      items: [
        item("AGG:subregion:id:281382", "Asia Oriental", { codigoMostrar: { esquema: "un_m49", codigo: "030" } } as Partial<ResultadoAmbito>),
        item("AGG:subregion:id:281395", "Antártida"),
        item("id:281531", "España", { codigoMostrar: { esquema: "iso_3166_1_alpha3", codigo: "ESP" } } as Partial<ResultadoAmbito>),
        item("id:1558370", "Protectorado de Kuwait"),
      ],
    });
    const fs = filas(v);
    expect(fs.map((f) => f.codigo)).toEqual(["030", "", "ESP", ""]);
    expect(JSON.stringify(fs)).not.toMatch(/id:\d/);
  });
});

describe("export de la vista: GeoJSON", () => {
  const geom = {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: { clave: "01", nombre: "Araba/Álava" }, geometry: null },
      { type: "Feature", properties: { clave: "48", nombre: "Bizkaia" }, geometry: null },
      { type: "Feature", properties: { clave: "99", nombre: "Sin datos" }, geometry: null },
    ],
  };

  const v = base({
    metrica: { kind: "indicador", codigo: "pib" },
    etiquetaValor: "PIB",
    geom,
    items: [
      item("01", "Araba/Álava", { indicadores: { pib: 41700 } } as Partial<ResultadoAmbito>),
      item("48", "Bizkaia", { indicadores: { pib: 38300 } } as Partial<ResultadoAmbito>),
    ],
  });

  it("añade el valor a cada feature casando por código, sin perder sus propiedades", () => {
    const fc = construirGeoJsonVista(v)!;
    expect(fc.features).toHaveLength(3);
    expect(fc.features[0].properties).toEqual({
      codigo_ine: "01",
      nombre: "Araba/Álava",
      PIB: 41700,
    });
    expect((fc.features[1].properties as Record<string, unknown>).PIB).toBe(38300);
  });

  it("una geometría sin item correspondiente queda a null, no se inventa nada", () => {
    const fc = construirGeoJsonVista(v)!;
    expect((fc.features[2].properties as Record<string, unknown>).PIB).toBeNull();
  });

  it("lleva los créditos dentro: un GeoJSON suelto no viaja con la leyenda", () => {
    const fc = construirGeoJsonVista(v)!;
    expect(fc.metadata.creditos).toEqual(["Geometrías: IGN CNIG"]);
  });

  it("sin geometría no produce fichero en vez de uno vacío", () => {
    expect(construirGeoJsonVista(base({ geom: null }))).toBeNull();
  });

  it("una unidad nombrada por su clave (una provincia, C6a) casa por su clave, no por el código que se exporta", () => {
    const porClave = base({
      metrica: { kind: "indicador", codigo: "pib" },
      etiquetaValor: "PIB",
      geom: {
        type: "FeatureCollection",
        features: [{ type: "Feature", properties: { clave: "id:283136", codigo: "01", nombre: "Araba/Álava" }, geometry: null }],
      },
      items: [
        item("id:283136", "Araba/Álava", {
          indicadores: { pib: 41700 },
          codigoMostrar: { esquema: "ine_provincia", codigo: "01" },
        } as Partial<ResultadoAmbito>),
      ],
    });
    expect((construirGeoJsonVista(porClave)!.features[0].properties as Record<string, unknown>).PIB).toBe(41700);
    // Y el CSV la exporta con su código INE.
    expect(filas(porClave)[0].codigo).toBe("01");
  });

  it("ninguna clave sale en el GeoJSON: el id y `codigo_ine` (la clave del mapa, C14b) por su código, el padre traducido, lo interno fuera (C6a)", () => {
    // Una provincia y una comunidad agrupada como las pinta el cliente (`adaptarFeature`).
    const provincia = {
      type: "Feature", id: "id:283101", geometry: null,
      properties: {
        clave: "id:283101", nombre: "Burgos", padre: "id:283077", n_hijos: 371, entidad_id: 283101,
        codigo: "09", esquema: "ine_provincia",
      },
    };
    const agrupada = {
      type: "Feature", id: "AGG:ccaa:id:283084", geometry: null,
      properties: { clave: "AGG:ccaa:id:283084", nombre: "Cataluña", padre: "id:281531", entidad_id: 283084, codigo: "09", esquema: "ine_ccaa" },
    };
    const v = base({
      metrica: { kind: "indicador", codigo: "poblacion" },
      etiquetaValor: "Población",
      geom: { type: "FeatureCollection", features: [provincia, agrupada] },
      items: [
        item("id:283101", "Burgos", { indicadores: { poblacion: 357650 }, codigoMostrar: { esquema: "ine_provincia", codigo: "09" } } as Partial<ResultadoAmbito>),
      ],
      // Solo sabe el código de Castilla y León; España (la raíz) no está entre los códigos.
      codigoMostrarDe: (c) => (c === "id:283077" ? "07" : null),
    });
    const fc = construirGeoJsonVista(v)!;
    expect(JSON.stringify(fc)).not.toMatch(/id:\d/);
    expect(fc.features[0]).toMatchObject({ id: "09", properties: { codigo_ine: "09", nombre: "Burgos", padre: "07", "Población": 357650 } });
    expect(Object.keys(fc.features[0].properties)).toEqual(["codigo_ine", "nombre", "padre", "Población"]);
    // La agrupada, por el código de su comunidad; sin el de su padre, el padre no sale.
    expect(fc.features[1]).toMatchObject({ id: "09", properties: { codigo_ine: "09", nombre: "Cataluña" } });
    expect(fc.features[1].properties).not.toHaveProperty("padre");
    // Lo que no va por su clave, tal cual (un municipio, con el INE de su provincia).
    const muni = { type: "Feature", id: "09059", geometry: null, properties: { clave: "09059", nombre: "Burgos", provincia_codigo_ine: "09" } };
    const fm = construirGeoJsonVista(base({ geom: { type: "FeatureCollection", features: [muni] } }))!;
    expect(fm.features[0]).toMatchObject({ id: "09059", properties: { codigo_ine: "09059", provincia_codigo_ine: "09" } });
    expect(fm.features[0].properties).not.toHaveProperty("clave");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Bloque 3 · el export lleva la comparación
// ─────────────────────────────────────────────────────────────────────────────

describe("export de la vista: comparación en tiempo/escenario (misma geometría)", () => {
  const v = base({
    metrica: { kind: "indicador", codigo: "pib" },
    etiquetaValor: "PIB",
    items: [
      item("01", "Araba/Álava", { indicadores: { pib: 120 } } as Partial<ResultadoAmbito>),
      item("48", "Bizkaia", { indicadores: { pib: 80 } } as Partial<ResultadoAmbito>),
    ],
    comparacion: {
      eje: "tiempo",
      etiquetaA: "2020",
      etiquetaB: "2015",
      tipo: "numero",
      itemsB: [item("01", "Araba/Álava", { indicadores: { pib: 100 } } as Partial<ResultadoAmbito>)],
    },
  });

  it("cada fila lleva valorA, valorB y la Δ formateada; sin B → null y guion, nunca cero", () => {
    const fs = filas(v);
    expect(fs[0]).toEqual({ codigo: "01", nombre: "Araba/Álava", valor: 120, valorB: 100, delta: "+20" });
    expect(fs[1]).toMatchObject({ codigo: "48", valor: 80, valorB: null, delta: "—" });
  });

  it("el GeoJSON añade <etiqueta>_B y <etiqueta>_delta y dice qué se compara en metadata", () => {
    const fc = construirGeoJsonVista({
      ...v,
      geom: { type: "FeatureCollection", features: [
        { type: "Feature", properties: { clave: "01" }, geometry: null },
        { type: "Feature", properties: { clave: "99" }, geometry: null },
      ] },
    })!;
    expect(fc.features[0].properties).toMatchObject({ PIB: 120, PIB_B: 100, PIB_delta: "+20" });
    expect(fc.features[1].properties).toMatchObject({ PIB: null, PIB_B: null, PIB_delta: null });
    expect(fc.metadata).toMatchObject({ comparacion: { eje: "tiempo", a: "2020", b: "2015" } });
  });

  it("con el resultado compara el ganador: la Δ es «PP → PSOE» o «igual»", () => {
    const g = (sigla: string) => ({ ganador: { sigla, color: "#000", votos: 1, pct: 0.4, escanos: 1 } });
    const fs = filas(base({
      metrica: { kind: "resultado" },
      items: [item("28", "Madrid", g("PP")), item("08", "Barcelona", g("PSOE"))],
      comparacion: { eje: "tiempo", etiquetaA: "2023", etiquetaB: "2019", tipo: "texto",
        itemsB: [item("28", "Madrid", g("PSOE")), item("08", "Barcelona", g("PSOE"))] },
    }));
    expect(fs[0]).toMatchObject({ valor: "PP", valorB: "PSOE", delta: "PP → PSOE" });
    expect(fs[1]).toMatchObject({ valor: "PSOE", valorB: "PSOE", delta: "igual" });
  });
});

describe("export de la vista: comparación en el eje ubicación (dos sitios)", () => {
  const v = base({
    metrica: { kind: "indicador", codigo: "pib" },
    etiquetaValor: "PIB",
    items: [item("08", "Barcelona", { indicadores: { pib: 120 } } as Partial<ResultadoAmbito>)],
    comparacion: {
      eje: "ubicacion",
      etiquetaA: "Cataluña",
      etiquetaB: "Madrid",
      tipo: "numero",
      itemsB: [item("28", "Madrid", { indicadores: { pib: 200 } } as Partial<ResultadoAmbito>)],
    },
  });

  it("dos bloques de filas, cada una con su ámbito y sin columnas B", () => {
    const fs = filas(v);
    expect(fs).toEqual([
      { codigo: "08", nombre: "Barcelona", valor: 120, ambito: "Cataluña" },
      { codigo: "28", nombre: "Madrid", valor: 200, ambito: "Madrid" },
    ]);
  });

  it("el GeoJSON es solo la geometría de A: sin columnas B y sin filas de B", () => {
    const fc = construirGeoJsonVista({
      ...v,
      geom: { type: "FeatureCollection", features: [{ type: "Feature", properties: { clave: "08" }, geometry: null }] },
    })!;
    expect(fc.features[0].properties).toEqual({ codigo_ine: "08", PIB: 120 });
    expect((fc.metadata as Record<string, unknown>).comparacion).toBeUndefined();
  });
});

describe("export de la vista: PNG compuesto y créditos de la B", () => {
  const lienzo = (w: number, h: number) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  };

  it("dos mapas lado a lado suman anchos; apilados suman altos; la banda de créditos va debajo", () => {
    // jsdom no implementa el 2D context: `componerPng` devuelve null si no lo hay, y aquí
    // solo se comprueba la geometría del lienzo con un contexto simulado.
    const orig = HTMLCanvasElement.prototype.getContext;
    const ctx = { drawImage: () => {}, fillRect: () => {}, fillText: () => {}, fillStyle: "", font: "", textBaseline: "" };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    HTMLCanvasElement.prototype.getContext = (() => ctx) as any;
    try {
      const lado = componerPng([lienzo(700, 500), lienzo(700, 500)], { creditos: ["G"], rotulo: "A ⇄ B" })!;
      expect([lado.width, lado.height]).toEqual([1400, 500 + 44]);
      const apilado = componerPng([lienzo(390, 300), lienzo(390, 300)], { creditos: ["G"], apilado: true })!;
      expect([apilado.width, apilado.height]).toEqual([390, 600 + 44]);
      const solo = componerPng([lienzo(1000, 600)], { creditos: [] })!;
      expect([solo.width, solo.height]).toEqual([1000, 644]);
      expect(componerPng([], { creditos: [] })).toBeNull();
    } finally {
      HTMLCanvasElement.prototype.getContext = orig;
    }
  });

  it("la banda de créditos va en el tema activo (`--surface-0` y `--fg-muted`)", () => {
    const orig = HTMLCanvasElement.prototype.getContext;
    const estilos: string[] = [];
    const ctx = {
      drawImage: () => {},
      fillRect: () => {},
      fillText: () => {},
      font: "",
      textBaseline: "",
      set fillStyle(v: string) {
        estilos.push(v);
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    HTMLCanvasElement.prototype.getContext = (() => ctx) as any;
    try {
      document.documentElement.classList.add("dark");
      componerPng([lienzo(10, 10)], { creditos: ["G"] });
      expect(estilos).toEqual([TOKENS_POR_DEFECTO.oscuro.surface0, TOKENS_POR_DEFECTO.oscuro.fgMuted]);
      document.documentElement.classList.remove("dark");
      estilos.length = 0;
      componerPng([lienzo(10, 10)], { creditos: ["G"] });
      expect(estilos).toEqual([TOKENS_POR_DEFECTO.claro.surface0, TOKENS_POR_DEFECTO.claro.fgMuted]);
    } finally {
      HTMLCanvasElement.prototype.getContext = orig;
      document.documentElement.classList.remove("dark");
    }
  });

  it("los créditos de la B se añaden sin repetir los comunes", () => {
    expect(unirCreditos(["Geometrías: IGN", "Resultados: Interior"], ["Geometrías: IGN", "Datos: INE"])).toEqual([
      "Geometrías: IGN",
      "Resultados: Interior",
      "Datos: INE",
    ]);
  });
});

describe("export de la vista: varias fuentes", () => {
  const v = base({
    metrica: { kind: "indicador", codigo: "poblacion" },
    etiquetaValor: "Población",
    items: [
      item("28", "Madrid", conColumnas({ indicadores: { poblacion: 7 }, indicadoresFuente: { poblacion: "eurostat" } })),
      item("51", "Ceuta", conColumnas({ indicadores: { poblacion: 0.08 }, indicadoresFuente: { poblacion: "ine" } })),
      item("52", "Melilla"),
    ],
    fuentes: { clave: "poblacion", nombres: { eurostat: "Eurostat", ine: "INE" } },
  });

  it("cada fila dice de qué fuente sale su valor; sin dato, vacío", () => {
    expect(filas(v).map((f) => f.fuente)).toEqual(["Eurostat", "INE", ""]);
  });

  it("con una sola fuente no hay columna fuente (el fichero de siempre)", () => {
    expect(filas({ ...v, fuentes: null })[0]).not.toHaveProperty("fuente");
  });

  it("el GeoJSON lleva la fuente en las propiedades", () => {
    const fc = construirGeoJsonVista({
      ...v,
      geom: { type: "FeatureCollection", features: [{ type: "Feature", properties: { clave: "51" }, geometry: null }] },
    });
    expect((fc!.features[0].properties as Record<string, unknown>).fuente).toBe("INE");
  });
});
