import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { afterEach, describe, expect, it } from "vitest";
import "@/lib/i18n/en/registro";
import { accionesMenuUbicacion, type ContextoMenuUbicacion } from "@/lib/core/menuUbicacion";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { metricDescriptors, metricLabel, formatMetricValue, METRIC_DESCRIPTORS } from "@/lib/core/metrics";
import { lensLabel, lensLeyenda } from "@/lib/core/lens";
import { formatearValor, construirFicha, textoAlternativa } from "@/lib/core/tooltip";
import { fichaElectoral } from "@/lib/dominios/electoral/ficha";
import { textoAnio, textoFechaHist, textoRangoAnios } from "@/lib/core/historico";
import { describirProcedencia, rotuloProcedencia } from "@/lib/core/procedencia";
import { formatDelta, formatCompareResult, comparar } from "@/lib/core/compare";
import { nombrePais, etiquetaVuelta } from "@/lib/core/eleccion";
import { capacidadesEleccion } from "@/lib/dominios/electoral/capacidades";
import { resumenRegla } from "@/lib/dominios/electoral/rotulos";
import { vaciarCatalogoElectoral } from "@/lib/dominios/electoral/catalogo";
import { registrarCatalogoDeLaBd } from "@/lib/dominios/electoral/__tests__/_catalogoElectoral";
import { vistaSistema, vistasSistema } from "@/lib/core/vistasSistema";
import { inspectorPresets, huecosInspector, getPreset, esHuecoId } from "@/lib/core/inspectorFields";
import { pasosAmbito, peldanosAmbito } from "@/lib/core/pasosAmbito";
import { conDivisiones } from "./_nivelesServidos";
import { formatearNumero, tiparFormula, nombresOperador } from "@/lib/core/formula";
import { etiquetaPeriodoEn, etiquetaPeriodo } from "@/lib/core/serie";
import { fmtCelda, ordenarFilas } from "@/lib/core/tabla";
import { memoPorIdioma } from "@/lib/core/porIdioma";
import { destacadaDe, destacadasDe } from "@/lib/core/destacadas";
import { registrarCatalogo, vaciarCatalogos } from "@/lib/i18n/catalogo";
import { DICCIONARIOS, registrarDiccionario, t, type Locale } from "@/lib/i18n";
import type { HierarchyData } from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

const HDATA: HierarchyData = {
  niveles: [
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "Country", labelPlur: "Countries" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "Community", labelPlur: "Communities" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Province", labelPlur: "Provinces" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Municipality", labelPlur: "Municipalities" },
  ],
  edges: [["08", "09"]].map(([p, c]) => ({ hijoCodigo: p, hijoNivel: "provincia", padreCodigo: c, padreNivel: "ccaa" })),
};
const hierarchy = buildHierarchy(HDATA);
/** La de arriba, con los países y las divisiones servidas de los demás (`conDivisiones`). */
const conDivisionesH = () =>
  buildHierarchy(
    conDivisiones({
      ...HDATA,
      raiz: { codigo: "ESP", nombre: "Spain", nivel: "nacion" },
    }),
  );

const ctxMenu = (over: Partial<ContextoMenuUbicacion> = {}): ContextoMenuUbicacion => ({
  codigo: "08",
  props: null,
  nivel: "provincia",
  hierarchy,
  gestoDetallePosible: true,
  expandidas: [],
  enGrupoActivo: false,
  topeGruposAlcanzado: false,
  ...over,
});

const item = (over: Partial<ResultadoAmbito> = {}): ResultadoAmbito => (conBloque({
  id: 1,
  clave: "08",
  nombre: "Barcelona",
  ganador: { sigla: "PSC", color: "#f00", pct: 0.125, escanos: 1 },
  partidos: [
    { sigla: "PSC", color: "#f00", votos: 1, pct: 0.125, escanos: 1 },
    { sigla: "PP", color: "#00f", votos: 1234, pct: 0.1, escanos: 3 },
  ],
  participacion: { censo: 1234567, votantes: 1000, pct: 0.7 },
  ...over,
} as unknown as ResultadoPlano) as ResultadoAmbito);

describe("núcleo en inglés: el idioma llega al texto", () => {
  it("métricas: etiquetas, opciones y tablas por idioma", () => {
    expect(metricLabel({ kind: "participacion" }, "en")).toBe("Turnout");
    expect(metricLabel({ kind: "pct_votos", sigla: "PP" }, "en")).toBe("% votes PP");
    expect(metricDescriptors("en").validos.optionLabel).toBe("Valid votes");
    // Español por defecto, y la tabla vieja sigue siendo la española.
    expect(metricLabel({ kind: "participacion" })).toBe("Participación");
    expect(METRIC_DESCRIPTORS).toBe(metricDescriptors("es"));
  });

  it("números: 1,234.5 y 12.5%, sin espacio ante el %", () => {
    expect(formatearValor("numero", 1234.5, "en")).toBe("1,234.5");
    expect(formatearValor("porcentaje", 0.125, "en")).toBe("12.5%");
    expect(formatMetricValue("porcentaje", 0.125, "en")).toBe("12.5%");
    expect(fmtCelda("numero", 1234.5, "en")).toBe("1,234.5");
    expect(formatDelta(0.023, "porcentaje", "en")).toBe("+2.3 pp");
    expect(textoAlternativa("numero", 110, 100, "en")).toBe("110 (+10.0%)");
    // El formato de la traza agrupa siempre, también en inglés.
    expect(formatearNumero(1234, "en")).toBe("1,234");
    expect(formatearNumero(1234)).toBe("1.234");
    // Y el español no se ha movido.
    expect(formatearValor("numero", 1234.5)).toBe("1234,5");
    expect(formatearValor("porcentaje", 0.125)).toBe("12,5 %");
  });

  it("años antes de Cristo y fechas", () => {
    expect(textoAnio(-44, "en")).toBe("44 BC");
    expect(textoFechaHist("1959-12-15", "month", "inicio", "en")).toBe("Dec 1959");
    expect(textoFechaHist("0044-03-15 BC", "day", "inicio", "en")).toBe("Mar 15, 44 BC");
    expect(textoRangoAnios("[1982-05-30,)", "en")).toBe("from 1982");
    expect(etiquetaPeriodoEn("2024-T3", "en")).toBe("Q3 '24");
    expect(etiquetaPeriodoEn("2026-09-28", "en")).toBe("09/28/26");
    expect(etiquetaPeriodo("2024-T3")).toBe("T3 '24");
  });

  it("plurales: una frase por número", () => {
    // Las filas del resultado las aporta el dominio electoral (fase 2, E15).
    const ficha = (escanos: number) => {
      const fila = item({ ganador: { sigla: "PSC", color: "#f00", pct: 0.125, escanos }, votos_sin_sumar: true } as Partial<ResultadoAmbito>);
      return construirFicha(
        fila,
        { nivelLabel: "Province", aportacion: fichaElectoral(fila, { dato: null, comparacion: null, locale: "en" }) },
        "en",
      ).filas[0].valor;
    };
    expect(ficha(1)).toBe("PSC · 1 seat");
    expect(ficha(3)).toBe("PSC · 3 seats");
    expect(
      describirProcedencia({ tipo: "repartido", metodo: "area", cobertura: 0.97, nOrigenes: 1 }, "en"),
    ).toBe("Apportioned by area from 1 present-day country (today's borders) · covers 97% of its territory");
    expect(
      describirProcedencia({ tipo: "repartido", metodo: "area", cobertura: 0.97, nOrigenes: 2 }, "en"),
    ).toBe("Apportioned by area from 2 present-day countries (today's borders) · covers 97% of its territory");
  });

  it("menú de ubicación: frases enteras y motivos", () => {
    const acciones = accionesMenuUbicacion(ctxMenu(), "en");
    const por = (id: string) => acciones.find((a) => a.id === id)!;
    expect(por("inferiores").etiqueta).toBe("Show its municipalities");
    expect(por("superior").etiqueta).toBe("Group with its community");
    expect(por("grupo").etiqueta).toBe("Add to group");
    expect(por("reasignar").etiqueta).toBe("Change community (in this scenario only)");
    expect(por("independizar").etiqueta).toBe("Make independent: new community with only this location");
    const fuera = accionesMenuUbicacion(ctxMenu({ gestoDetallePosible: false }), "en");
    // Sin raíz no hay niveles en que opere la frontera que nombrar (con ella, por sus etiquetas: NIV-41).
    expect(fuera[0].motivo).toBe("Only in the full views");
    // Español por defecto.
    expect(accionesMenuUbicacion(ctxMenu())[2].etiqueta).toBe("Añadir a grupo");
  });

  it("lentes: el ordinal cambia de forma con el idioma", () => {
    expect(lensLabel({ kind: "podio", rank: 2 } as never, "en")).toBe("Podium #2");
    expect(lensLeyenda({ kind: "podio", rank: 2 } as never, undefined, "en")).toBe("Party ranked #2 in each unit");
    expect(lensLabel({ kind: "podio", rank: 2 } as never)).toBe("Podio 2º");
    expect(lensLeyenda({ kind: "ganador" } as never, undefined, "en")).toBe("Most-voted party");
  });

  it("procedencia, comparación y elecciones", () => {
    expect(rotuloProcedencia({ tipo: "reconstruido", nivelOrigen: "provincia", nHijos: 1, nHijosTotal: 2 }, "en")).toBe("Reconstructed");
    expect(formatCompareResult(comparar("PP", "PP", "texto"), "texto", undefined, "en")).toBe("same");
    expect(nombrePais("DE", "en")).toBe("Germany");
    expect(nombrePais("DE")).toBe("Alemania");
    expect(etiquetaVuelta(2, "en")).toBe("2nd round");
    // El método sale del vocabulario de la BD (fase 5, P5), con su inglés de `meta.traduccion`.
    registrarCatalogoDeLaBd();
    const europeas = { jurisdiccion_id: "ES-EP", regla: { metodo: "dhondt", umbral_pct: 0 }, escanos_totales: 54 } as never;
    expect(resumenRegla(europeas, "en")).toBe("D'Hondt with no threshold · single constituency · 54");
    expect(capacidadesEleccion(europeas, "en").motivoPactos).toBe("No Pacts: the Spanish delegation to the European Parliament is not a chamber.");
    vaciarCatalogoElectoral();
    vaciarCatalogos();
  });

  it("tablas de módulo: una por idioma, memorizadas, con las mismas identidades", () => {
    expect(vistasSistema("en")).toBe(vistasSistema("en"));
    expect(vistasSistema("en").map((v) => v.id)).toEqual(vistasSistema().map((v) => v.id));
    expect(vistaSistema("general", "en")?.nombre).toBe("Overview");
    expect(vistaSistema("general")?.nombre).toBe("General");
    expect(inspectorPresets("en").map((p) => p.id)).toEqual(inspectorPresets("es").map((p) => p.id));
    expect(getPreset("elecciones", "en").label).toBe("Elections");
    expect(huecosInspector("en").religion.label).toBe("Religion");
    expect(esHuecoId("religion")).toBe(true);
    expect(esHuecoId("nada")).toBe(false);
    expect(nombresOperador("en").pct_de).toBe("% of (A over B)");
  });

  describe("los atajos (expresiones destacadas) en inglés", () => {
    afterEach(vaciarCatalogos);
    // Las destacadas y sus expresiones son las del fixture de la BD (163); su inglés ya no está en
    // el diccionario de la app sino en `meta.traduccion` (ámbito `expresion_destacada`), que la
    // ingesta carga y `/api/i18n/catalogo` sirve. Aquí, esas filas tal como están en la BD.
    it("rótulos del catálogo traducido", () => {
      registrarCatalogo("en", {
        expresion_destacada: { rotulo: { pib: "GDP", pib_pc: "GDP per capita" } },
      });
      expect(destacadasDe("pib", "en")[0].rotulo).toBe("GDP");
      expect(
        destacadaDe("pib", { normalizacion: "per_capita", conversion: "mercado", precios: "corrientes", moneda: "USD" }, "en")?.rotulo,
      ).toBe("GDP per capita");
    });
  });

  it("una tabla construida sin el diccionario registrado no se queda con el español", () => {
    const registrado = DICCIONARIOS.en!;
    const tabla = memoPorIdioma((locale: Locale) => ({ texto: t("nucleo.tabla.territorio", undefined, locale) }));
    delete DICCIONARIOS.en;
    try {
      expect(tabla("en").texto).toBe("Territorio");
    } finally {
      registrarDiccionario("en", registrado);
    }
    expect(tabla("en").texto).toBe("Territory");
    expect(tabla("en")).toBe(tabla("en"));
  });

  it("las unidades son dato: no se traducen", () => {
    const unidadDe = () => "M US$";
    const raiz = {
      tipo: "op",
      op: "cociente",
      a: { tipo: "dato", codigo: "pib" },
      b: { tipo: "dato", codigo: "poblacion" },
    } as const;
    const en = tiparFormula(raiz, unidadDe, "en");
    expect(en.unidad).toBe("razón");
    expect(tiparFormula(raiz, unidadDe).unidad).toBe("razón");
  });

  it("los peldaños del ámbito tienen identidad propia (su nivel), sea cual sea el rótulo", () => {
    const h = conDivisionesH();
    const peldanos = peldanosAmbito(h, [{ nivel: "pais", codigo: "FRA" }], "1");
    const sinOpciones = () => ({ opciones: [], cargando: false });
    const en = pasosAmbito(h, peldanos, sinOpciones, "en");
    const es = pasosAmbito(h, peldanos, sinOpciones);
    // El rótulo es el de su nivel en la jerarquía (que `useHierarchy` ya compone en el idioma de la
    // página), no uno propio de la ficha («Sublevel 1»).
    expect(es.map((p) => p.etiqueta)).toEqual(["Country", "División"]);
    // El rótulo no decide nada: los dos idiomas resuelven los mismos niveles.
    expect(en.map((p) => p.nivel)).toEqual(es.map((p) => p.nivel));
  });

  it("el orden sigue al idioma", () => {
    const filas = [{ nombre: "Zaragoza", valores: [] }, { nombre: "Ávila", valores: [] }];
    expect(ordenarFilas(filas, { col: "nombre", dir: "asc" }, "en").map((f) => f.nombre)).toEqual(["Ávila", "Zaragoza"]);
  });
});
