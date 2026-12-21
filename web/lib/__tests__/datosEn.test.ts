// @vitest-environment jsdom
/**
 * La capa de datos en inglés: lo que se guarda sigue en español y se traduce al pintarlo, y el
 * español no cambia. Los literales españoles los afirman los tests de cada módulo.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { conColumnas } from "@/lib/__tests__/_columnas";
import "@/lib/i18n/en/registro";
import { registrarCatalogo, vaciarCatalogos } from "@/lib/i18n/catalogo";
import {
  rotuloClasificacion,
  rotuloGrupoClasificacion,
  rotuloGuardado,
} from "@/lib/store/rotulos";
import { buildClasificacionPactometro } from "@/lib/clasificacion/pactometro";
import { buildClasificacionSistema } from "@/lib/clasificacion/sistema";
import { escenarioLabel } from "@/lib/store/selectors";
import { plantillasDeConsulta } from "@/lib/query/queryTemplates";
import { plantillasElectorales } from "@/lib/dominios/electoral/plantillas";
import { consultaDefectoDe, vaciarCatalogoElectoral } from "@/lib/dominios/electoral/catalogo";
import { registrarCatalogoConPlantillas } from "@/lib/dominios/electoral/__tests__/_catalogoElectoral";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import { textoMotivoNuevaVirtual, TEXTO_MOTIVO_NUEVA_VIRTUAL } from "@/lib/query/useNuevaVirtual";
import { errorHttp } from "@/lib/query/errorHttp";
import { expresableEnUrl } from "@/lib/vista/urlVista";
import { urlsFichaEntidad } from "@/lib/dominios/historico/fichaEntidad";
import { urlDeUnidades } from "@/lib/query/useCeldasDeUnidades";
import { claveAsentamientos, urlAsentamientos } from "@/lib/query/useAsentamientos";
import { consultaGeomPaises } from "@/lib/query/territorio/nivelServido";
import { filas, exportarCsvVista, type VistaExportable } from "@/lib/export/vista";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import type { SimVersion } from "@/lib/store/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

const exportCSV = vi.hoisted(() => vi.fn());
vi.mock("@/components/charts/export", () => ({
  exportCSV,
  exportGeoJSON: vi.fn(),
  triggerDownload: vi.fn(),
}));

describe("rotuloGuardado: lo guardado en español se pinta traducido", () => {
  it("en español devuelve la entrada, sea lo que sea", () => {
    expect(rotuloGuardado("Simulación 2", "es")).toBe("Simulación 2");
    expect(rotuloGuardado("Mi versión", "es")).toBe("Mi versión");
  });

  it.each([
    ["Simulación 2", "Simulation 2"],
    ["Simulación", "Simulation"],
    ["Global 1", "Global 1"],
    ["Grupo 3", "Group 3"],
    ["Fusión 1", "Merge 1"],
    ["Unidad 4", "Unit 4"],
    ["Clase 2", "Class 2"],
    ["Mi clasificación", "My classification"],
    ["Mis clases", "My classes"],
    ["Nueva consulta", "New query"],
    ["Pactómetro", "Pacts"],
    ["Derivada de Real", "Derived from Actual"],
    ["Simulación 2 (copia)", "Simulation 2 (copy)"],
    ["Derivada de Simulación 1 (copia)", "Derived from Simulation 1 (copy)"],
  ])("%s → %s", (guardado, pintado) => {
    expect(rotuloGuardado(guardado, "en")).toBe(pintado);
  });

  it("lo que escribió el usuario se queda, también dentro de un rótulo compuesto", () => {
    expect(rotuloGuardado("Mi versión", "en")).toBe("Mi versión");
    expect(rotuloGuardado("Simulación de prueba", "en")).toBe("Simulación de prueba");
    expect(rotuloGuardado("Mi versión (copia)", "en")).toBe("Mi versión (copy)");
  });
});

describe("clasificaciones del sistema", () => {
  afterEach(() => vaciarCatalogos());

  it("se guardan en español aunque la página esté en inglés", () => {
    document.documentElement.lang = "en";
    try {
      expect(buildClasificacionPactometro().label).toBe("Pactómetro");
      expect(buildClasificacionSistema().grupos.map((g) => g.label)).toEqual(["Izquierda", "Centro", "Derecha"]);
    } finally {
      document.documentElement.lang = "";
    }
  });

  it("se pintan traducidas, por su id", () => {
    expect(rotuloClasificacion(buildClasificacionPactometro(), "en")).toBe("Pacts");
    expect(rotuloClasificacion(buildClasificacionSistema(), "en")).toBe("Spectrum (system)");
    expect(buildClasificacionPactometro().grupos.map((g) => rotuloGrupoClasificacion(g, "en"))).toEqual([
      "In favor",
      "Against",
      "Abstention",
    ]);
    expect(rotuloClasificacion(buildClasificacionPactometro(), "es")).toBe("Pactómetro");
  });

  it("una clasificación o un grupo del usuario se quedan como los escribió", () => {
    expect(rotuloClasificacion({ id: "abc", label: "Mis bloques" }, "en")).toBe("Mis bloques");
    expect(rotuloGrupoClasificacion({ id: "abc", label: "Centro" }, "en")).toBe("Centro");
    expect(rotuloGrupoClasificacion({ id: "centro", label: "Mi centro" }, "en")).toBe("Mi centro");
  });

  it("un bloque que solo conoce la BD sale del catálogo", () => {
    registrarCatalogo("en", { bloque: { label: { ultra: "Far right" } } });
    expect(rotuloGrupoClasificacion({ id: "ultra", label: "Ultraderecha" }, "en")).toBe("Far right");
  });
});

describe("escenarioLabel", () => {
  it("Real y las simulaciones por idioma; lo escrito se queda", () => {
    const sims = [
      { id: "a", label: "Simulación 1" },
      { id: "b", label: "Mi sim" },
    ] as SimVersion[];
    expect(escenarioLabel(sims, "real", "en")).toBe("Actual");
    expect(escenarioLabel(sims, "a", "en")).toBe("Simulation 1");
    expect(escenarioLabel(sims, "b", "en")).toBe("Mi sim");
    expect(escenarioLabel(sims, "x", "en")).toBe("Actual");
    expect(escenarioLabel(sims, "a")).toBe("Simulación 1");
  });
});

describe("plantillas de consulta", () => {
  // Con los valores por defecto de la jurisdicción (P10b): el catálogo de la BD.
  beforeAll(registrarCatalogoConPlantillas);
  afterAll(vaciarCatalogoElectoral);
  const ES = () => plantillasElectorales("es", consultaDefectoDe(null));

  it("el español es la misma tabla de siempre", () => {
    expect(plantillasDeConsulta(INTERFAZ, "electoral", { medida: null, locale: "es" })).toBe(ES());
    expect(ES()[0].build({ sigla: "VOX" }).label).toBe("Ganadas por VOX");
  });

  it("en inglés la plantilla y lo que construye van en inglés; la condición es la misma", () => {
    const en = plantillasElectorales("en", consultaDefectoDe(null));
    expect(plantillasDeConsulta(INTERFAZ, "electoral", { medida: null, locale: "en" })).toBe(en);
    expect(en[0].label).toBe("Won by a party");
    const def = en[0].build({ sigla: "VOX" });
    expect(def.label).toBe("Won by VOX");
    expect(def.root).toEqual(ES()[0].build({ sigla: "VOX" }).root);
    expect(en.length).toBe(ES().length);
  });

  it("las del dato llevan su nombre dentro de la frase", () => {
    const metrica = { kind: "indicador", codigo: "pib" } as const;
    const ps = plantillasDeConsulta(INTERFAZ, null, { medida: metrica, nombre: "GDP", locale: "en" });
    expect(ps.map((p) => p.label)).toEqual(["GDP above a threshold", "GDP below a threshold", "GDP (gradient)"]);
  });
});

describe("motivos y errores", () => {
  it("el motivo de la unidad virtual lleva su tope", () => {
    expect(textoMotivoNuevaVirtual("tope_virtuales", "en")).toMatch(/^Maximum of \d+ virtual units/);
    expect(textoMotivoNuevaVirtual("tope_reasignaciones", "en")).toMatch(/^Maximum of \d+ reassignments/);
    expect(TEXTO_MOTIVO_NUEVA_VIRTUAL.tope_virtuales).toBe(textoMotivoNuevaVirtual("tope_virtuales"));
    expect(TEXTO_MOTIVO_NUEVA_VIRTUAL.tope_virtuales).toMatch(/^Máximo \d+ unidades virtuales/);
  });

  it("el error HTTP sale en el idioma de la página", () => {
    expect(errorHttp(500, "/api/x").message).toBe("HTTP 500 en /api/x");
    expect(errorHttp(404).message).toBe("HTTP 404");
    document.documentElement.lang = "en";
    try {
      expect(errorHttp(500, "/api/x").message).toBe("HTTP 500 from /api/x");
    } finally {
      document.documentElement.lang = "";
    }
  });

  it("por qué una vista no cabe en la URL", () => {
    const s = {
      dato: { metrica: null },
      lens: { kind: "ganador" },
      selectionGroups: [{}],
      fusiones: [],
      reasignaciones: [],
      activeVersionId: "real",
      activeGlobalVersionId: null,
    } as unknown as Parameters<typeof expresableEnUrl>[0];
    expect(expresableEnUrl(s).motivos).toEqual(["hay grupos de ubicaciones"]);
    expect(expresableEnUrl(s, "en").motivos).toEqual(["there are location groups"]);
  });
});

describe("el idioma en las peticiones de nombres históricos", () => {
  // Antes, `urlFichaHist`: la ficha propia del histórico se fue en la fase 6 (H8); sus facetas.
  it("la ficha de la entidad", () => {
    expect(urlsFichaEntidad("entidad:id:7", "1980").cronologia).toBe("/api/agentes/entidad%3Aid%3A7/cronologia?asOf=1980");
    expect(urlsFichaEntidad("entidad:id:7", null).cronologia).toBe("/api/agentes/entidad%3Aid%3A7/cronologia?asOf=");
    expect(urlsFichaEntidad("entidad:id:7", "1980", "en").cronologia).toBe("/api/agentes/entidad%3Aid%3A7/cronologia?asOf=1980&lang=en");
    expect(urlsFichaEntidad("entidad:id:7", null, "en").ficha).toBe("/api/agentes/entidad%3Aid%3A7/ficha?asOf=&lang=en");
  });

  it("el gobierno (la lente que pinta por unidad, H7): el idioma en la URL de `/api/datos`", () => {
    const p = { indicador: "gobierno", fecha: "2000-01-01", ambito: "region:001", cartografia: "natural_earth" };
    expect(urlDeUnidades(p, ["pais:ESP"])).not.toContain("lang");
    expect(urlDeUnidades({ ...p, lang: "en" }, ["pais:ESP"])).toContain("lang=en");
  });

  it("los asentamientos: el idioma en la URL y en la clave", () => {
    const vista = { bounds: [0, 0, 1, 1] as [number, number, number, number], zoom: 6 };
    expect(urlAsentamientos(vista, null)).not.toContain("lang");
    expect(urlAsentamientos(vista, null, "en")).toContain("lang=en");
    expect(claveAsentamientos(vista, null, "en")).not.toEqual(claveAsentamientos(vista, null));
  });

  it("las fronteras de países: el nombre llega en el idioma, así que cada idioma es otra clave (C3)", () => {
    // Los países se nombran por su clave (`id:N`): el nombre ya no se traduce por el ISO-3 en el
    // cliente sino que lo traduce el servidor (`lang=en`).
    const hoy = { fuente: null, asOf: null };
    expect(consultaGeomPaises(hoy, "en").queryKey).not.toEqual(consultaGeomPaises(hoy).queryKey);
    const hist = { fuente: FUENTE_FRONTERAS_HIST, asOf: "1900" };
    expect(consultaGeomPaises(hist, "en").queryKey).not.toEqual(consultaGeomPaises(hist).queryKey);
  });
});

describe("exportar el CSV", () => {
  const item = conColumnas({ clave: "01", nombre: "Álava", indicadores: {} }) as unknown as ResultadoAmbito;
  const v: VistaExportable = {
    items: [item],
    metrica: null,
    etiquetaValor: "Winner",
    nivel: "provincia",
    creditos: [],
  };

  beforeEach(() => exportCSV.mockClear());

  it("las cabeceras en español son las de siempre", () => {
    exportarCsvVista(v, "es");
    expect(exportCSV.mock.calls[0][1]).toEqual(["codigo", "nombre", "Winner"]);
  });

  it("en inglés, en inglés", () => {
    exportarCsvVista({ ...v, fuentes: { clave: "x", nombres: {} } }, "en");
    expect(exportCSV.mock.calls[0][1]).toEqual(["code", "name", "Winner", "source"]);
  });

  it("sin idioma, el de la página", () => {
    document.documentElement.lang = "en";
    try {
      exportarCsvVista(v);
    } finally {
      document.documentElement.lang = "";
    }
    expect(exportCSV.mock.calls[0][1]).toEqual(["code", "name", "Winner"]);
  });

  it("las filas no cambian de forma con el idioma", () => {
    expect(filas(v, "en")).toEqual(filas(v, "es"));
  });
});
