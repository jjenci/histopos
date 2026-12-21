import { describe, expect, it } from "vitest";
import { DICCIONARIOS, t } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";
import { es } from "@/lib/i18n/es";
import { pseudolocalizar } from "@/lib/i18n/pseudo";

function hojas(nodo: unknown, prefijo = ""): [string, string][] {
  if (typeof nodo === "string") return [[prefijo, nodo]];
  return Object.entries(nodo as object).flatMap(([k, v]) => hojas(v, prefijo ? `${prefijo}.${k}` : k));
}

const parametros = (texto: string) => [...texto.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const hojasEs = new Map(hojas(es));
const hojasEn = new Map(hojas(en));

/**
 * Lo que se escribe igual en los dos idiomas, a propósito: marcas, siglas, unidades y plantillas
 * sin palabras. Un valor igual al español que no esté aquí es casi siempre un texto sin traducir.
 */
const IGUALES_A_PROPOSITO = new Set([
  "admin.bloques.color",
  "admin.bloques.espectro.familiaEjemplo",
  "admin.bloques.id",
  "admin.grupos.color",
  "admin.huecos.alias",
  "admin.huecos.fixme",
  "admin.huecos.km2",
  "admin.huecos.zoom",
  "admin.indicadores.series",
  "admin.indicadores.unidadEjemplo",
  "admin.partidos.color",
  "analisis.linaje.origenPeso",
  "appNav.apps.workbench.titulo",
  "appNav.marca",
  "avisos.ubicacion.nombreNivel",
  "beta.chip",
  "cabecera.workbench.titulo",
  "cabecera.workbench.version",
  "datos.comun.total",
  "datos.exportar.delta",
  "datos.http.estado",
  "datos.rotulos.globalN",
  "dominios.etiquetaBeta.texto",
  "explorador.filtros.fuentePlaceholder",
  "explorar.columnas.datos_definicion.n_obs",
  "explorar.columnas.datos_definicion.n_series",
  "explorar.columnas.datos_emisor.n_obs",
  "explorar.columnas.datos_sujeto.n_obs",
  "explorar.columnas.geometrias.area_km2",
  "explorar.tabla.geojson",
  "explorar.tabla.no",
  "explorar.tipoDato.provisional",
  "fuenteDato.rango",
  "graficos.punto",
  "graficos.puntoDispersion",
  "ingestaUi.fuente.ejeCopyleft",
  "ingestaUi.fuente.ejeDerivable",
  "ingestaUi.fuente.http",
  "ingestaUi.fuente.licenciaObservadaEjemplo",
  "ingestaUi.fuente.snapshots",
  "ingestaUi.fuente.url",
  "ingestaUi.linaje.nodo.snapshot",
  "ingestaUi.matriz.licencia",
  "ingestaUi.matriz.obs",
  "ingestaUi.matriz.series",
  "ingestaUi.objetos.singular",
  "ingestaUi.tipoCampo.enum",
  "ingestaUi.tipoCampo.json",
  "ingestaUi.tipoCampo.uuid",
  "ingestaUi.valor.no",
  "inspector.cabecera.esquema.iso_3166_1_alpha2",
  "inspector.cabecera.esquema.iso_3166_1_alpha3",
  "inspector.franja.delta",
  "legal.seccion",
  "mapa.controles.zoom.off",
  "mapa.controles.zoom.on",
  "nucleo.hierarchy.nivelCargando",
  "nucleo.territorios.fuente.geoboundaries_gbopen",
  "nucleo.territorios.fuente.pleiades_places",
  "nucleo.territorios.fuente.wikidata_asentamientos",
  "paneles.calculos.compositor.factor",
  "paneles.comun.reset",
  "paneles.consultas.not",
  "paneles.escenarios.cambios.swing",
  "paneles.escenarios.cambios.swingChip",
  "paneles.escenarios.resumen.edits",
  "paneles.escenarios.resumen.swing",
  "paneles.escenarios.workspace.version",
  "paneles.pactos.cortoAbs",
  "paneles.pactos.cortoNo",
  "paneles.registro.inspector.titulo",
  "paneles.registro.json.titulo",
  "paneles.registro.series.titulo",
  "panelesDatos.comun.csv",
  "panelesDatos.comun.png",
  "panelesDatos.dispersion.r",
  "panelesDatos.expresion.igualA",
  "panelesDatos.gestor.escenarioReal",
  "panelesDatos.grafico.apiladas100",
  "panelesDatos.inspector.historia.iso3",
  "panelesDatos.inspector.historia.wikidata",
  "panelesDatos.metricas.ratio",
  "panelesDatos.series.objetoTotal",
  "panelesDatos.series.serie.coalicion",
  "pie.copyright",
  "pie.legal",
  "seo.descripcion.base",
  "seo.descripcion.dato",
  "seo.og.marca",
  "seo.og.subtitulo",
  "seo.sitio",
  "territorios.fronteras.km2",
  "territorios.selector.conValor",
  "workbench.eleccion.tier",
  "workbench.fichas.compararFuentes",
  "workbench.vistas.no",
]);

describe("diccionario en", () => {
  it("tiene exactamente las claves de es", () => {
    expect([...hojasEn.keys()].sort()).toEqual([...hojasEs.keys()].sort());
  });

  it("usa los mismos parámetros que es en cada texto", () => {
    const distintos = [...hojasEs].filter(([k, v]) => parametros(v).join() !== parametros(hojasEn.get(k) ?? "").join());
    expect(distintos.map(([k]) => k)).toEqual([]);
  });

  it("no deja textos en español por traducir", () => {
    const iguales = [...hojasEs].filter(([k, v]) => hojasEn.get(k) === v && !IGUALES_A_PROPOSITO.has(k));
    expect(iguales.map(([k]) => k)).toEqual([]);
  });

  it("no le quedan caracteres del español", () => {
    // Salvo la opción que lleva a la otra versión, escrita para quien lee español.
    const conAcento = [...hojasEn].filter(([k, v]) => k !== "appNav.otroIdioma" && /[áéíóúñÁÉÍÓÚÑ¿¡«»]/.test(v));
    expect(conAcento.map(([k]) => k)).toEqual([]);
  });

  it("una página en español no carga el inglés: hay que registrarlo", async () => {
    expect(t("tiempo.anioAC", { anio: 44 }, "en")).toBe("44 a. C.");
    await import("@/lib/i18n/en/registro");
    expect(DICCIONARIOS.en).toBe(en);
    expect(t("tiempo.anioAC", { anio: 44 }, "en")).toBe("44 BC");
    expect(t("historico.sinFecha", { count: 1 }, "en")).toBe("1 entity with no known date is not shown");
    // El defecto sigue siendo español.
    expect(t("tiempo.anioAC", { anio: 44 })).toBe("44 a. C.");
  });
});

describe("pseudo-locale", () => {
  it("envuelve cada texto y conserva claves y parámetros", () => {
    const p = pseudolocalizar(en);
    expect(p.tiempo.anioAC).toBe("⟦{anio} BC⟧");
    expect(hojas(p).map(([k]) => k)).toEqual(hojas(en).map(([k]) => k));
    expect(hojas(p).every(([, v]) => v.startsWith("⟦") && v.endsWith("⟧"))).toBe(true);
  });
});
