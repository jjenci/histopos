// @vitest-environment node
//
// La carga de una ficha en servidor, sin BD: las consultas de las rutas de `/api/agentes`
// se sustituyen y lo que se fija es qué se pide, qué se enseña y qué se corta por licencia.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { AgenteNoEncontradoError, TipoDesconocidoError } = vi.hoisted(() => ({
  AgenteNoEncontradoError: class extends Error {},
  TipoDesconocidoError: class extends Error {},
}));

const FACETAS = [
  { clave: "ficha", tipo: "ficha", rol: null },
  { clave: "datos", tipo: "datos", rol: "sujeto" },
  { clave: "geometrias", tipo: "geometrias", rol: null },
  { clave: "relaciones", tipo: "relaciones", rol: null },
  { clave: "hijos", tipo: "hijos", rol: null },
];
const AGENTE = {
  tipo: { clave: "entidad", facetas: FACETAS },
  urn: { tipo: "entidad", esquema: "iso_3166_1_alpha3", codigo: "ESP" },
  urnCanonico: "entidad:id:1",
  pk: 1,
};
const FICHA = {
  urn: "entidad:id:1",
  tipo: { clave: "entidad", facetas: FACETAS },
  nombre: "España",
  campos: {},
  codigos: [
    { esquema: "iso_3166_1_alpha2", codigo: "ES", primario: true, vigencia: "(,)" },
    { esquema: "iso_3166_1_alpha3", codigo: "ESP", primario: true, vigencia: "(,)" },
  ],
  niveles: [{ fuente_id: "x", profundidad: 0, label: "País", label_plur: "Países" }],
  conteos: { ficha: 1, datos: 5, geometrias: 2, relaciones: 3, hijos: 2 },
  mapa: { nivel: "pais", codigo: "ESP" },
  mapaHist: null,
};

const resolverUrn = vi.fn(async () => AGENTE);
const fichaAgente = vi.fn(async () => FICHA);
const paginaFaceta = vi.fn();
const destacadosSujeto = vi.fn();
const ultimaObservacion = vi.fn();
const datoDeEntidad = vi.fn();
const citablesDeSeries = vi.fn(async () => new Map());
type PadreDirecto = { padre_id: number; nombre: string; fuente_id: string };
const padreDe = vi.fn<(id: number, fuente: string | null, esquemas: readonly string[]) => Promise<PadreDirecto | null>>(async () => null);
const relacionesNoJerarquicas = vi.fn(async (): Promise<Record<string, unknown>[]> => []);
const monetiza = vi.fn(() => false);
const sqlMock = vi.fn(async (): Promise<Record<string, unknown>[]> => []);

vi.mock("@/lib/db", () => ({ sql: (...a: unknown[]) => sqlMock(...(a as [])) }));
vi.mock("@/lib/licencias", () => ({ monetiza: () => monetiza() }));
vi.mock("@/lib/agentes/ficha", () => ({ fichaAgente: (...a: unknown[]) => fichaAgente(...(a as [])) }));
vi.mock("@/lib/agentes/registro", () => ({
  TIPO_ENTIDAD: "entidad",
  AgenteNoEncontradoError,
  TipoDesconocidoError,
  resolverUrn: (...a: unknown[]) => resolverUrn(...(a as [])),
}));
// `destacadosSujeto` es la consulta doblada (las filas que trae el SQL) MÁS la elección de verdad,
// la que decide la licencia con `lib/datos/licencia.ts` (fase 4, D4): la ficha ya no filtra nada.
vi.mock("@/lib/agentes/facetas", async (original) => ({
  paginaFaceta: (...a: unknown[]) => paginaFaceta(...(a as [])),
  destacadosSujeto: async (...a: unknown[]) =>
    (await original<typeof import("@/lib/agentes/facetas")>()).mejorServiblePorIndicador(await destacadosSujeto(...(a as []))),
  relacionesNoJerarquicas: (...a: unknown[]) => relacionesNoJerarquicas(...(a as [])),
  ultimaObservacion: (...a: unknown[]) => ultimaObservacion(...(a as [])),
  datoDeEntidad: (...a: unknown[]) => datoDeEntidad(...(a as [])),
  citablesDeSeries: (...a: unknown[]) => citablesDeSeries(...(a as [])),
  padreDe: (...a: Parameters<typeof padreDe>) => padreDe(...a),
}));

import { MAX_ANCESTROS, anyoTope, cargarFichaSeo } from "@/lib/agentes/seo";
import { registrarCatalogo, vaciarCatalogos } from "@/lib/i18n/catalogo";
import "@/lib/i18n/en/registro";

function serie(over: Record<string, unknown> = {}) {
  return {
    serie_id: 10,
    indicador: "poblacion",
    indicador_nombre: "Población",
    serie_nombre: "Población residente",
    source_id: "ine_pob",
    fuente_nombre: "INE",
    unidad: "personas",
    n_obs: 30,
    anyo_desde: 1996,
    anyo_hasta: 2025,
    redistribuible: true,
    derivable: true,
    comercial: true,
    copyleft: false,
    licencia: "CC BY 4.0",
    atribucion: "Fuente: INE",
    atribucion_requerida: true,
    licencia_clasificacion: "evidencia",
    official_url: "https://www.ine.es",
    provider: "INE",
    ...over,
  };
}

/** `paginaFaceta` según la faceta y las opciones que se le piden. */
function respuestas(o: { padreHijos?: Record<string, unknown>[] } = {}) {
  paginaFaceta.mockImplementation(async (a: { pk: number }, clave: string) => {
    if (clave === "relaciones") {
      return {
        filas: [
          { direccion: "entrante", tipo: "contiene", otro_id: 77, otro_nombre: "Unión Europea", otro_urn: "entidad:id:77" },
          { direccion: "saliente", tipo: "contiene", otro_id: 5, otro_nombre: "Madrid", otro_urn: "entidad:id:5" },
        ],
      };
    }
    if (clave === "hijos") {
      if (a.pk === 77) return { filas: o.padreHijos ?? [] };
      return {
        filas: [
          { id: 5, nombre: "Andalucía", nivel: "Comunidad autónoma" },
          { id: 5, nombre: "Andalucía", nivel: "Comunidad autónoma" },
          { id: 6, nombre: "Aragón", nivel: "Comunidad autónoma" },
        ],
      };
    }
    return { filas: [] };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  monetiza.mockReturnValue(false);
  resolverUrn.mockImplementation(async () => AGENTE);
  destacadosSujeto.mockResolvedValue([serie()]);
  sqlMock.mockImplementation(async () => [
    { entidad_id: 77, esquema: "iso_3166_1_alpha3", codigo: "EUU" },
    { entidad_id: 5, esquema: "ine_ccaa", codigo: "01" },
    { entidad_id: 6, esquema: "ine_ccaa", codigo: "02" },
  ]);
  respuestas();
  ultimaObservacion.mockImplementation(async () => ({ anyo: 2025, periodo: "2025", valor: 48000000 }));
});

async function entidad(urn = "entidad:iso_3166_1_alpha3:ESP") {
  const r = await cargarFichaSeo(urn);
  if (r.tipo !== "entidad") throw new Error(`se esperaba una entidad, llegó ${r.tipo}`);
  return r.ficha;
}

/** ¿Se llegó a pedir algún valor de esa serie? (id de entidad 1, serie `id`) */
const pidioValoresDe = (id: number) => ultimaObservacion.mock.calls.some((c) => c[1] === id);

describe("la ficha en inglés", () => {
  afterEach(vaciarCatalogos);

  async function enIngles() {
    registrarCatalogo("en", {
      iso_3166_1_alpha3: { nombre: { ESP: "Spain", EUU: "European Union" } },
      // Las etiquetas curadas de los niveles, por su texto (ámbito `nivel_local`, fase 3, C12a).
      nivel_local: { etiqueta: { País: "Country", "Comunidad autónoma": "Autonomous community" } },
      indicador: { nombre: { poblacion: "Population" } },
      unidad: { etiqueta: { personas: "people" } },
      licencia: { license: { ine_pob: "Reuse with attribution" } },
      hist_vocab: { label_inversa: { "relation_type/colony_of": "has as a colony" } },
    });
    relacionesNoJerarquicas.mockResolvedValue([
      { id: "h:1", tipo: "colony_of", etiqueta: "tiene por colonia a", direccion: "entrante", otro_id: 77, otro_nombre: "Unión Europea" },
    ]);
    const r = await cargarFichaSeo("entidad:iso_3166_1_alpha3:ESP", "en");
    if (r.tipo !== "entidad") throw new Error(`se esperaba una entidad, llegó ${r.tipo}`);
    return r.ficha;
  }

  it("el nombre del país, el padre y las migas salen de su ISO-3", async () => {
    const f = await enIngles();
    expect(f.ficha.nombre).toBe("Spain");
    expect(f.padre?.nombre).toBe("European Union");
    expect(f.ancestros.map((a) => a.nombre)).toEqual(["European Union"]);
  });

  it("los topónimos se quedan y su nivel se traduce", async () => {
    const f = await enIngles();
    expect(f.hijos.map((h) => [h.nombre, h.nivel])).toEqual([
      ["Andalucía", "Autonomous community"],
      ["Aragón", "Autonomous community"],
    ]);
    expect(f.nivel).toBe("Country");
  });

  it("indicador, unidad, relación y licencia, con el original de la licencia aparte", async () => {
    const f = await enIngles();
    expect(f.datos[0]).toMatchObject({ indicador: "Population", unidad: "people" });
    expect(f.relaciones[0]).toMatchObject({ etiqueta: "has as a colony", nombre: "European Union" });
    expect(f.fuentes[0]).toMatchObject({ licencia: "Reuse with attribution", licenciaOriginal: "CC BY 4.0" });
  });

  it("sin catálogo sale en español y no marca nada como traducido", async () => {
    const r = await cargarFichaSeo("entidad:iso_3166_1_alpha3:ESP", "en");
    if (r.tipo !== "entidad") throw new Error(`se esperaba una entidad, llegó ${r.tipo}`);
    expect(r.ficha.ficha.nombre).toBe("España");
    expect(r.ficha.fuentes[0].licenciaOriginal).toBeUndefined();
  });
});

describe("licencia en la ficha en servidor", () => {
  it("una serie no redistribuible no se muestra y no se piden sus valores", async () => {
    destacadosSujeto.mockResolvedValue([
      serie({ serie_id: 10, redistribuible: false }),
      serie({ serie_id: 11, indicador: "pib", indicador_nombre: "PIB", source_id: "otra", fuente_nombre: "Otra" }),
    ]);
    const f = await entidad();
    expect(f.datos.map((d) => d.indicador)).toEqual(["PIB"]);
    expect(pidioValoresDe(10)).toBe(false);
    expect(pidioValoresDe(11)).toBe(true);
    expect(f.fuentes.map((c) => c.sourceId)).toEqual(["otra"]);
  });

  it("una licencia que no consta (null) tampoco se sirve", async () => {
    destacadosSujeto.mockResolvedValue([serie({ redistribuible: null })]);
    const f = await entidad();
    expect(f.datos).toEqual([]);
    expect(pidioValoresDe(10)).toBe(false);
  });

  it("con DATAMAPS_MONETIZA, comercial=false se corta y comercial=true pasa", async () => {
    monetiza.mockReturnValue(true);
    destacadosSujeto.mockResolvedValue([
      serie({ serie_id: 10, comercial: false }),
      serie({ serie_id: 11, indicador: "pib", indicador_nombre: "PIB", comercial: true }),
    ]);
    const f = await entidad();
    expect(destacadosSujeto).toHaveBeenCalledWith(1, expect.any(Number));
    expect(f.datos.map((d) => d.indicador)).toEqual(["PIB"]);
    expect(pidioValoresDe(10)).toBe(false);
  });

  it("sin monetizar, comercial=false se sirve", async () => {
    destacadosSujeto.mockResolvedValue([serie({ comercial: false })]);
    expect((await entidad()).datos).toHaveLength(1);
  });

  it("la fuente lleva su proveedor y su página oficial, para los datos estructurados", async () => {
    const f = await entidad();
    expect(f.fuentes[0]).toMatchObject({ proveedor: "INE", urlOficial: "https://www.ine.es" });
  });

  it("copyleft lleva su marca en el crédito", async () => {
    destacadosSujeto.mockResolvedValue([serie({ copyleft: true, licencia: "CC BY-SA 4.0" })]);
    const f = await entidad();
    expect(f.fuentes[0].credito).toBe("Fuente: INE (CC BY-SA)");
    expect(f.fuentes[0].marcas).toContain("CC BY-SA");
  });

  it("una serie cuyo último año no trae número se descarta, y su fuente no se cita", async () => {
    ultimaObservacion.mockResolvedValue(null);
    const f = await entidad();
    expect(f.datos).toEqual([]);
    expect(f.fuentes).toEqual([]);
  });
});

describe("enlaces y jerarquía", () => {
  it("el padre y los hijos salen con urn por código y sin repetidos", async () => {
    const f = await entidad();
    expect(f.padre).toEqual({ nombre: "Unión Europea", urn: "entidad:iso_3166_1_alpha3:EUU", nivel: null });
    expect(f.hijos.map((h) => [h.nombre, h.urn])).toEqual([
      ["Andalucía", "entidad:ine_ccaa:01"],
      ["Aragón", "entidad:ine_ccaa:02"],
    ]);
  });

  it("los hermanos son los hijos del padre, sin repetidos y sin la propia ficha", async () => {
    respuestas({
      padreHijos: [
        { id: 1, nombre: "España" },
        { id: 6, nombre: "Aragón" },
        { id: 6, nombre: "Aragón" },
      ],
    });
    const f = await entidad();
    expect(f.hermanos.map((h) => h.nombre)).toEqual(["Aragón"]);
  });

  it("un id sin ningún código cae a entidad:id:N", async () => {
    sqlMock.mockImplementation(async () => []);
    const f = await entidad();
    expect(f.padre?.urn).toBe("entidad:id:77");
  });

  it("canónico por política e indexable con serie", async () => {
    const f = await entidad("entidad:id:1");
    expect(f.urnCanonico).toBe("entidad:iso_3166_1_alpha3:ESP");
    expect(f.indexable).toBe(true);
  });
});

describe("ancestros", () => {
  const CADENA: Record<number, PadreDirecto> = {
    77: { padre_id: 78, nombre: "Europa", fuente_id: "ne" },
  };
  beforeEach(() => {
    sqlMock.mockImplementation(async () => [
      { entidad_id: 77, esquema: "iso_3166_1_alpha3", codigo: "EUU" },
      { entidad_id: 78, esquema: "iso_3166_1_alpha3", codigo: "EUR" },
      { entidad_id: 5, esquema: "ine_ccaa", codigo: "01" },
    ]);
  });

  it("sin padre, la cadena está vacía y no se sube", async () => {
    paginaFaceta.mockImplementation(async () => ({ filas: [] }));
    const f = await entidad();
    expect(f.ancestros).toEqual([]);
    expect(padreDe).not.toHaveBeenCalled();
  });

  it("sube de padre en padre, de la raíz al padre, con la cartografía del escalón anterior", async () => {
    padreDe.mockImplementation(async (id) => CADENA[id] ?? null);
    const f = await entidad();
    expect(f.ancestros.map((a) => a.nombre)).toEqual(["Europa", "Unión Europea"]);
    expect(f.ancestros.map((a) => a.urn)).toEqual(["entidad:iso_3166_1_alpha3:EUR", "entidad:iso_3166_1_alpha3:EUU"]);
    expect(f.padre).toEqual(f.ancestros[f.ancestros.length - 1]);
    expect(padreDe.mock.calls[0].slice(0, 2)).toEqual([77, null]);
    expect(padreDe.mock.calls[1].slice(0, 2)).toEqual([78, "ne"]);
  });

  it("un ciclo no se recorre dos veces", async () => {
    padreDe.mockImplementation(async (id) =>
      id === 77 ? { padre_id: 78, nombre: "Europa", fuente_id: "ne" } : { padre_id: 77, nombre: "Unión Europea", fuente_id: "ne" },
    );
    const f = await entidad();
    expect(f.ancestros.map((a) => a.nombre)).toEqual(["Europa", "Unión Europea"]);
  });

  it("la cadena tiene un tope de niveles", async () => {
    let n = 100;
    padreDe.mockImplementation(async () => ({ padre_id: ++n, nombre: `N${n}`, fuente_id: "ne" }));
    const f = await entidad();
    expect(f.ancestros).toHaveLength(MAX_ANCESTROS);
  });

  it("un fallo al subir no rompe la ficha: se queda con el padre", async () => {
    padreDe.mockRejectedValue(new Error("timeout"));
    const f = await entidad();
    expect(f.ancestros.map((a) => a.nombre)).toEqual(["Unión Europea"]);
  });
});

describe("otros urn", () => {
  it("un urn de otro tipo no consulta nada", async () => {
    const r = await cargarFichaSeo("raw_source:source_id:imf_weo");
    expect(r).toEqual({ tipo: "otro", urn: "raw_source:source_id:imf_weo" });
    expect(resolverUrn).not.toHaveBeenCalled();
    expect(fichaAgente).not.toHaveBeenCalled();
    expect(paginaFaceta).not.toHaveBeenCalled();
    expect(destacadosSujeto).not.toHaveBeenCalled();
  });

  it("un urn sin forma es inválido, sin consultas", async () => {
    expect(await cargarFichaSeo("esto no es un urn")).toEqual({ tipo: "invalida" });
    expect(resolverUrn).not.toHaveBeenCalled();
  });

  it("una entidad inexistente es no_encontrada (404 real)", async () => {
    resolverUrn.mockRejectedValue(new AgenteNoEncontradoError("no hay"));
    expect(await cargarFichaSeo("entidad:ine_municipio:99999")).toEqual({ tipo: "no_encontrada" });
  });

  it("un fallo de la BD no se disfraza de 404", async () => {
    resolverUrn.mockRejectedValue(new Error("conexión perdida"));
    await expect(cargarFichaSeo("entidad:ine_municipio:28079")).rejects.toThrow("conexión perdida");
  });
});

describe("año tope: lo posterior son proyecciones", () => {
  it("el tope es el último año cerrado", () => {
    expect(anyoTope(new Date("2026-10-25"))).toBe(2025);
    expect(anyoTope(new Date("2027-01-02"))).toBe(2026);
  });

  it("pide a la BD las series, y el último valor de cada una, con ese tope", async () => {
    await entidad();
    expect(destacadosSujeto).toHaveBeenCalledWith(1, anyoTope());
    expect(ultimaObservacion).toHaveBeenCalledWith(1, 10, anyoTope());
  });

  it("el valor y el periodo que se enseñan son los de la observación", async () => {
    ultimaObservacion.mockResolvedValue({ anyo: 2025, periodo: "2025-M12", valor: 120 });
    const f = await entidad();
    expect(f.datos[0]).toMatchObject({ anyo: 2025, periodo: "2025-M12", valor: 120, fuente: "INE" });
  });
});

describe("padre y nivel", () => {
  it("de varios padres directos, el que tiene ficha indexable", async () => {
    paginaFaceta.mockImplementation(async (a: { pk: number }, clave: string) => {
      if (clave === "relaciones") {
        return {
          filas: [
            { direccion: "entrante", tipo: "contiene", otro_id: 90, otro_nombre: "Adm2 mundo", otro_urn: "entidad:id:90", fuente_id: "geoboundaries_cgaz" },
            { direccion: "entrante", tipo: "contiene", otro_id: 77, otro_nombre: "Provincia", otro_urn: "entidad:id:77", fuente_id: "ign_cnig_lineas_limite" },
          ],
        };
      }
      if (clave === "hijos" && a.pk === 77) return { filas: [{ id: 6, nombre: "Aragón" }] };
      return { filas: [] };
    });
    sqlMock.mockImplementation(async () => [
      { entidad_id: 90, esquema: "world_admin_area", codigo: "1" },
      { entidad_id: 77, esquema: "ine_provincia", codigo: "28" },
      { entidad_id: 6, esquema: "ine_ccaa", codigo: "02" },
    ]);
    const f = await entidad();
    expect(f.padre).toMatchObject({ nombre: "Provincia", urn: "entidad:ine_provincia:28" });
    expect(f.hermanos.map((h) => h.nombre)).toEqual(["Aragón"]);
  });

  it("el nivel es el de la cartografía con la que cuelga del padre", async () => {
    fichaAgente.mockResolvedValueOnce({
      ...FICHA,
      niveles: [
        { fuente_id: "geoboundaries_gbopen", profundidad: 3, label: "MUNICIPIOS", label_plur: "MUNICIPIOS" },
        { fuente_id: "ign_cnig_lineas_limite", profundidad: 3, label: "Municipio", label_plur: "Municipios" },
      ],
    });
    paginaFaceta.mockImplementation(async (_a: unknown, clave: string) =>
      clave === "relaciones"
        ? { filas: [{ direccion: "entrante", tipo: "contiene", otro_id: 77, otro_nombre: "P", otro_urn: "entidad:id:77", fuente_id: "ign_cnig_lineas_limite" }] }
        : { filas: [] },
    );
    expect((await entidad()).nivel).toBe("Municipio");
  });

  it("los hijos con ficha indexable van antes que el resto", async () => {
    paginaFaceta.mockImplementation(async (_a: unknown, clave: string) =>
      clave === "hijos"
        ? { filas: [{ id: 21, nombre: "Sección 1" }, { id: 22, nombre: "Sección 2" }, { id: 23, nombre: "Getafe" }] }
        : { filas: [] },
    );
    sqlMock.mockImplementation(async () => [
      { entidad_id: 21, esquema: "ine_seccion", codigo: "1" },
      { entidad_id: 22, esquema: "ine_seccion", codigo: "2" },
      { entidad_id: 23, esquema: "ine_municipio", codigo: "28065" },
    ]);
    expect((await entidad()).hijos.map((h) => h.nombre)).toEqual(["Getafe", "Sección 1", "Sección 2"]);
  });
});

// El interruptor de D5 (`SEO_CON_LA_CIFRA_DEL_MAPA`): apagado (lo de hoy), la última observación de
// la serie destacada; encendido, la cifra del mapa (`datoDeEntidad`, la de la vista «Dato»), con la
// serie que la sirve como cita. Los indicadores destacados son los mismos.
describe("la cifra destacada: la de hoy o la del mapa", () => {
  const delMapa = {
    indicador: "poblacion", indicador_nombre: "Población", nivel: "pais", estado: "ok", anyo: 2031, periodo: "2031",
    valor: 51967396, unidad: "personas", fuente: "imf_weo_2026_10", dataset: "imf_weo", fuente_nombre: "World Economic Outlook",
    serie_id: 77, origen: "observado", sustitucion: null, bloqueo: null,
  };
  beforeEach(() => {
    datoDeEntidad.mockResolvedValue({ nivel: "pais", filas: [delMapa] });
    citablesDeSeries.mockResolvedValue(new Map([[77, serie({ serie_id: 77, source_id: "imf_weo_2026_10", fuente_nombre: "FMI", serie_nombre: "WEO" })]]));
  });

  it("apagado (por defecto): la de hoy, sin preguntar al mapa", async () => {
    const f = await entidad();
    expect(f.datos.map((d) => [d.valor, d.anyo, d.sourceId])).toEqual([[48000000, 2025, "ine_pob"]]);
    expect(datoDeEntidad).not.toHaveBeenCalled();
  });

  it("encendido: la del mapa, citada por la serie que la sirve; los mismos indicadores", async () => {
    const r = await cargarFichaSeo("entidad:iso_3166_1_alpha3:ESP", "es", { cifraDelMapa: true });
    if (r.tipo !== "entidad") throw new Error(r.tipo);
    expect(datoDeEntidad).toHaveBeenCalledWith(1, { anio: null, medidas: [{ indicador: "poblacion" }] });
    expect(r.ficha.datos.map((d) => [d.valor, d.anyo, d.periodo, d.sourceId, d.fuente])).toEqual([[51967396, 2031, "2031", "imf_weo_2026_10", "FMI"]]);
    expect(r.ficha.fuentes.map((c) => c.sourceId)).toEqual(["imf_weo_2026_10"]);
    expect(ultimaObservacion).not.toHaveBeenCalled();
  });

  it("encendido: sin cifra del mapa (o bloqueada), el indicador no se destaca", async () => {
    datoDeEntidad.mockResolvedValue({ nivel: "pais", filas: [{ ...delMapa, estado: "bloqueada", valor: null, serie_id: null }] });
    const r = await cargarFichaSeo("entidad:iso_3166_1_alpha3:ESP", "es", { cifraDelMapa: true });
    expect(r.tipo === "entidad" && r.ficha.datos).toEqual([]);
  });
});
