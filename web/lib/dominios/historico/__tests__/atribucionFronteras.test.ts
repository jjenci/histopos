import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  avisoExportacion,
  creditoDeFuente,
  creditosDeFronteras,
  filasCsvDeFronteras,
  fuenteDeGeom,
  instantaneaDe,
  lineasDeExportacion,
  lineasDeFronteras,
  metadatosDeFronteras,
  textoValorHist,
} from "@/lib/dominios/historico/atribucionFronteras";
import { componerPng, construirGeoJsonVista, exportarCsvVista, type VistaExportable } from "@/lib/export/vista";
import { t } from "@/lib/i18n";
import "@/lib/i18n/en/registro";
import {
  ATRIBUCION_CLIOPATRIA,
  ATRIBUCION_CSHAPES,
  ATRIBUCION_HBM,
  AVISO_CSHAPES,
  AVISO_HBM,
  CLIOPATRIA,
  CSHAPES,
  HBM,
  OHM,
} from "@/lib/__tests__/fixturesFronterasHist";

const exportCSV = vi.hoisted(() => vi.fn());
vi.mock("@/components/charts/export", () => ({
  exportCSV,
  exportGeoJSON: vi.fn(),
  triggerDownload: vi.fn(),
}));

describe("créditos de las fuentes históricas", () => {
  it("cada fuente se acredita con su texto literal, letra por letra", () => {
    const lineas = (f: typeof CLIOPATRIA) => lineasDeFronteras(creditosDeFronteras(f, null));
    expect(lineas(CLIOPATRIA)).toEqual([ATRIBUCION_CLIOPATRIA]);
    expect(lineas(CSHAPES)).toEqual([ATRIBUCION_CSHAPES]);
    expect(lineas(HBM)).toEqual([ATRIBUCION_HBM]);
  });

  it("OHM sola sigue como estaba: no añade créditos aparte", () => {
    expect(creditosDeFronteras(OHM, null)).toEqual([]);
  });

  it("con segunda opinión salen las dos fuentes, y OHM no repite su línea de geometrías", () => {
    const creditos = creditosDeFronteras(OHM, CLIOPATRIA);
    expect(creditos.map((c) => [c.sourceId, c.rol])).toEqual([
      ["openhistoricalmap", "principal"],
      ["cliopatria", "segunda"],
    ]);
    expect(lineasDeFronteras(creditos)).toEqual([ATRIBUCION_CLIOPATRIA]);
    // Como segunda opinión OHM no tiene línea de geometrías que la nombre: va la suya.
    expect(lineasDeFronteras(creditosDeFronteras(CLIOPATRIA, OHM))).toEqual([ATRIBUCION_CLIOPATRIA, OHM.atribucion]);
  });

  it("un aviso vacío (Cliopatria) no es un aviso", () => {
    expect(creditoDeFuente(CLIOPATRIA).aviso).toBeNull();
    expect(creditoDeFuente(CSHAPES).aviso).toBe(AVISO_CSHAPES);
  });

  it("OHM usa su URL oficial como origen, y no tiene código", () => {
    const c = creditoDeFuente(OHM);
    expect(c.origenUrl).toBe(OHM.urlOficial);
    expect(c.codigoUrl).toBeNull();
  });
});

describe("la instantánea que se ve", () => {
  const conFeature = {
    fecha_efectiva: "1880-07-01",
    features: [{ properties: { instantanea: 1880 } }],
  };

  it("sale de la respuesta, nunca del año pedido, y solo en una fuente de instantáneas", () => {
    expect(instantaneaDe(conFeature, "instantanea")).toBe(1880);
    expect(instantaneaDe(conFeature, "intervalo")).toBeNull();
    expect(instantaneaDe(null, "instantanea")).toBeNull();
  });

  it("los a. C. llegan negativos", () => {
    expect(instantaneaDe({ features: [{ properties: { instantanea: -2000 } }] }, "instantanea")).toBe(-2000);
    expect(instantaneaDe({ fecha_efectiva: "2000-07-01 BC", features: [] }, "instantanea")).toBe(-2000);
  });

  it("sin features y sin fecha efectiva, ninguna", () => {
    expect(instantaneaDe({ fecha_efectiva: null, features: [] }, "instantanea")).toBeNull();
  });
});

describe("avisos de lo exportado", () => {
  it("CShapes: NC-SA, que es no comercial y que lo exportado hereda la licencia, con enlace", () => {
    expect(avisoExportacion(creditoDeFuente(CSHAPES))).toBe(
      t("fronterasHist.exportar.avisoNcSa", {
        fuente: "CShapes 2.0",
        licencia: "CC-BY-NC-SA-4.0",
        url: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
      }),
    );
    expect(avisoExportacion(creditoDeFuente(CSHAPES))).toContain("hereda");
  });

  it("Historical Basemaps: GPL-3.0, con enlace al origen y al código", () => {
    const aviso = avisoExportacion(creditoDeFuente(HBM)) as string;
    expect(aviso).toContain("GPL-3.0-only");
    expect(aviso).toContain(HBM.origenUrl);
    expect(aviso).toContain(HBM.codigoUrl);
  });

  it("una CC BY no pide nada más que la atribución", () => {
    expect(avisoExportacion(creditoDeFuente(CLIOPATRIA))).toBeNull();
  });

  it("en inglés, el aviso de la app se traduce y el literal de la fuente no", () => {
    const lineas = lineasDeExportacion(creditosDeFronteras(CSHAPES, null), "en");
    expect(lineas.join("\n")).toContain("non-commercial");
    expect(lineas).toContain(AVISO_CSHAPES);
  });
});

const base = (over: Partial<VistaExportable>): VistaExportable => ({
  items: [],
  metrica: null,
  etiquetaValor: "valor",
  nivel: "pais",
  creditos: [],
  ...over,
});

/** Lo que `useCreditos` entrega con una principal y, si la hay, una segunda opinión. */
function vistaDe(principal: typeof CLIOPATRIA, segunda: typeof CLIOPATRIA | null = null, instantanea: number | null = null) {
  const fronteras = creditosDeFronteras(principal, segunda, { principal: instantanea });
  return base({
    creditos: [...lineasDeFronteras(fronteras), "Mapa base: OpenFreeMap"],
    fronteras,
    geom: { type: "FeatureCollection", features: [] },
  });
}

describe("exportación con atribución", () => {
  beforeEach(() => exportCSV.mockClear());

  const cabeceraCsv = (v: VistaExportable) => {
    exportarCsvVista(v, "es");
    const filas = exportCSV.mock.calls[0][2] as unknown[][];
    return filas.map((f) => String(f[0])).filter((c) => c.startsWith("#")).map((c) => c.slice(2));
  };

  it("CSV de CShapes: atribución literal, licencia con enlace, aviso NC-SA y el de la fuente", () => {
    const c = cabeceraCsv(vistaDe(CSHAPES));
    expect(c).toContain(ATRIBUCION_CSHAPES);
    expect(c).toContain(t("fronterasHist.exportar.licenciaConEnlace", { fuente: "CShapes 2.0", licencia: "CC-BY-NC-SA-4.0", url: CSHAPES.licenciaUrl as string }));
    expect(c).toContain(avisoExportacion(creditoDeFuente(CSHAPES)));
    expect(c).toContain(AVISO_CSHAPES);
  });

  it("CSV de Historical Basemaps: aviso GPL con origen y código, y qué instantánea es", () => {
    const c = cabeceraCsv(vistaDe(HBM, null, 1880));
    expect(c).toContain(ATRIBUCION_HBM);
    expect(c).toContain(AVISO_HBM);
    const todo = c.join("\n");
    expect(todo).toContain(HBM.origenUrl);
    expect(todo).toContain(HBM.codigoUrl);
    expect(c).toContain(t("fronterasHist.exportar.instantanea", { fuente: "Historical Basemaps", anio: "1880" }));
  });

  it("CSV con segunda opinión: acredita las dos y dice cuál va en punteado", () => {
    const c = cabeceraCsv(vistaDe(CLIOPATRIA, CSHAPES));
    expect(c).toContain(ATRIBUCION_CLIOPATRIA);
    expect(c).toContain(ATRIBUCION_CSHAPES);
    expect(c).toContain(t("fronterasHist.exportar.segunda", { fuente: "CShapes 2.0" }));
    expect(c).toContain(avisoExportacion(creditoDeFuente(CSHAPES)));
  });

  it("CSV sin fuentes históricas: el de siempre", () => {
    expect(cabeceraCsv(base({ creditos: ["Geometrías: CGAZ"] }))).toEqual(["Geometrías: CGAZ"]);
  });

  it("GeoJSON: `metadata.fronteras` lleva atribución, licencia y enlaces de cada fuente activa", () => {
    const fc = construirGeoJsonVista(vistaDe(HBM, CSHAPES, 1880)) as unknown as {
      metadata: { creditos: string[]; fronteras: ReturnType<typeof metadatosDeFronteras> };
    };
    expect(fc.metadata.creditos).toContain(ATRIBUCION_HBM);
    expect(fc.metadata.creditos).toContain(ATRIBUCION_CSHAPES);
    const [hbm, cshapes] = fc.metadata.fronteras;
    expect(hbm).toMatchObject({
      fuente: "historical_basemaps",
      rol: "principal",
      atribucion: ATRIBUCION_HBM,
      licencia: "GPL-3.0-only",
      licencia_url: HBM.licenciaUrl,
      origen_url: HBM.origenUrl,
      codigo_url: HBM.codigoUrl,
      aviso: AVISO_HBM,
      instantanea: 1880,
    });
    expect(hbm.aviso_exportacion).toContain(HBM.codigoUrl);
    expect(cshapes).toMatchObject({ fuente: "cshapes_2_0", rol: "segunda", atribucion: ATRIBUCION_CSHAPES, aviso: AVISO_CSHAPES });
    expect(cshapes.aviso_exportacion).toContain("hereda");
  });

  it("GeoJSON sin fuentes históricas: sin el campo", () => {
    const fc = construirGeoJsonVista(base({ geom: { type: "FeatureCollection", features: [] } })) as unknown as {
      metadata: Record<string, unknown>;
    };
    expect(fc.metadata).not.toHaveProperty("fronteras");
  });
});

describe("PNG con atribución quemada", () => {
  const lienzo = (w: number, h: number) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  };

  /** Dibuja con un contexto simulado: cada carácter mide 8 px, y anota lo que se escribe. */
  function componer(avisos: string[] | undefined, ancho = 1000) {
    const escrito: string[] = [];
    const ctx = {
      drawImage: () => {},
      fillRect: () => {},
      fillText: (s: string) => escrito.push(s),
      measureText: (s: string) => ({ width: s.length * 8 }),
      fillStyle: "",
      font: "",
      textBaseline: "",
    };
    const orig = HTMLCanvasElement.prototype.getContext;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    HTMLCanvasElement.prototype.getContext = (() => ctx) as any;
    try {
      const png = componerPng([lienzo(ancho, 500)], {
        creditos: [ATRIBUCION_CSHAPES],
        avisos,
        colores: { fondo: "#fff", texto: "#000" },
      })!;
      return { png, escrito };
    } finally {
      HTMLCanvasElement.prototype.getContext = orig;
    }
  }

  it("la atribución y los avisos se queman enteros: la banda crece en vez de apretarlos", () => {
    const avisos = lineasDeExportacion(creditosDeFronteras(CSHAPES, null));
    const { png, escrito } = componer(avisos, 600);
    // Nada se pierde al partir en líneas, ni siquiera las URL.
    const quemado = escrito.join(" ");
    expect(quemado).toContain(ATRIBUCION_CSHAPES);
    expect(quemado).toContain(AVISO_CSHAPES);
    expect(quemado).toContain(CSHAPES.licenciaUrl);
    expect(png.height).toBeGreaterThan(500 + 44);
    // Ninguna línea se pasa del ancho.
    for (const l of escrito) expect(l.length * 8).toBeLessThanOrEqual(600 - 24);
  });

  it("sin avisos, la banda de siempre", () => {
    const { png, escrito } = componer(undefined);
    expect(png.height).toBe(544);
    expect(escrito).toEqual([ATRIBUCION_CSHAPES]);
  });
});

describe("filasCsvDeFronteras", () => {
  it("sin fuentes propias no añade nada: los ficheros de siempre no cambian", () => {
    expect(filasCsvDeFronteras([])).toEqual([]);
  });

  it("comentarios con el texto literal, la licencia, el origen y el aviso de cada fuente activa", () => {
    const filas = filasCsvDeFronteras(creditosDeFronteras(CSHAPES, HBM)).map((f) => f[0]);
    expect(filas.every((l) => l.startsWith("# "))).toBe(true);
    expect(filas).toContain(`# ${ATRIBUCION_CSHAPES}`);
    expect(filas).toContain(`# ${ATRIBUCION_HBM}`);
    expect(filas).toContain(`# ${AVISO_HBM}`);
    expect(filas.some((l) => l.includes(CSHAPES.licenciaUrl as string))).toBe(true);
    expect(filas.some((l) => l.includes(HBM.origenUrl as string))).toBe(true);
    expect(filas.some((l) => l.includes(HBM.codigoUrl as string))).toBe(true);
  });
});

describe("fuenteDeGeom", () => {
  it("la atribución que trae `/api/geom` se lee como una entrada del catálogo", () => {
    const c = fuenteDeGeom({
      credito: {
        sourceId: "cshapes_2_0", nombre: "CShapes 2.0", atribucion: ATRIBUCION_CSHAPES, licencia: "CC-BY-NC-SA-4.0",
        licenciaUrl: CSHAPES.licenciaUrl, origenUrl: CSHAPES.origenUrl ?? null, codigoUrl: null, aviso: AVISO_CSHAPES,
        noComercial: true, shareAlike: true, copyleft: true, modoTemporal: "intervalo",
      },
    }, "cshapes_2_0");
    expect(c && creditoDeFuente(c)).toMatchObject({ sourceId: "cshapes_2_0", atribucion: ATRIBUCION_CSHAPES, noComercial: true, aviso: AVISO_CSHAPES });
  });

  it("una colección sin atribución, o de otra fuente, no acredita nada", () => {
    expect(fuenteDeGeom(null, "cliopatria")).toBeNull();
    expect(fuenteDeGeom({}, "cliopatria")).toBeNull();
    expect(fuenteDeGeom({ credito: { sourceId: "cshapes_2_0", atribucion: "x" } as never }, "cliopatria")).toBeNull();
    expect(fuenteDeGeom({ credito: { sourceId: "cliopatria", atribucion: "  " } as never }, "cliopatria")).toBeNull();
  });
});

describe("textoValorHist", () => {
  it("traduce los valores que conoce, en los dos idiomas", () => {
    expect(textoValorHist("certeza", "approximate", "es")).toBe("Aproximada");
    expect(textoValorHist("certeza", "approximate", "en")).toBe("Approximate");
    expect(textoValorHist("relacion", "misma", "en")).toBe("Same unit");
    expect(textoValorHist("metodo", "nombre_vigencia_iou", "en")).toBe("Name, dates and overlap");
    expect(textoValorHist("confianza", "possible", "es")).toBe("Posible");
  });

  it("lo que no conoce sale crudo, y lo vacío no sale", () => {
    expect(textoValorHist("metodo", "de_otro_sitio", "es")).toBe("de_otro_sitio");
    expect(textoValorHist("certeza", null, "es")).toBeNull();
    expect(textoValorHist("certeza", "toString", "es")).toBe("toString");
  });
});
