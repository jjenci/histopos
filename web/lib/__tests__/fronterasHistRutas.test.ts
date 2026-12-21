// @vitest-environment node
//
// Las fuentes históricas con interpretación propia (160) en las rutas: `/api/geom` (por el camino
// general, con la cartografía y `nivel=0`: la forma vieja, `nivel=pais&fuente=`, se fue en la fase 3,
// C14a), su catálogo, `/api/procedencia?kind=geom`, `/api/geom/efectiva` y `/api/hist/fuentes-entidad`.
//
// Se sustituye SOLO la BD, y no `lib/queries`: lo que se fija aquí vive entre las dos cosas (el
// flag de no comerciales apaga la fuente en la lista y por eso da 400; una BD sin la 160 deja el
// catálogo como estaba). La SQL de verdad se prueba en `fronterasHistBd.test.ts`.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const bd = vi.hoisted(() => ({
  consultas: [] as { texto: string; valores: unknown[] }[],
  /** Sin la 160: lo suyo da el mismo error que da Postgres. */
  sin160: false,
  /** Otro error al leer las licencias: no es «falta la migración» y no se puede tragar. */
  errorLicencias: null as { code: string; message: string } | null,
  /** Las interpretaciones que tienen lindes cargadas. */
  conLindes: ["cliopatria", "cshapes_2_0", "historical_basemaps"],
  /** La cartografía que pide la petición de `/api/geom` (`null`: la de defecto). */
  cartografia: null as string | null,
}));

/**
 * `geo.cartografia` de la BD del PC (167): si tiene fecha. Las interpretaciones están en el catálogo de
 * cartografías aunque falte la 160 o el flag las apague: lo que decide si se sirven es el catálogo de
 * fronteras (`resolverFuenteFronteras`), como antes.
 */
const CARTOGRAFIAS: Record<string, boolean> = {
  geoboundaries_cgaz: false,
  openhistoricalmap: true,
  cliopatria: true,
  cshapes_2_0: true,
  historical_basemaps: true,
};

const LICENCIAS = [
  {
    interpretacion: "cliopatria", label: "Cliopatria (Seshat)", licencia_spdx: "CC-BY-4.0",
    licencia_url: "https://creativecommons.org/licenses/by/4.0/", origen_url: "https://doi.org/10.5281/zenodo.23128623",
    codigo_url: null, modo_temporal: "intervalo", atribucion: "Cliopatria, Seshat, v0.2.1, CC BY 4.0", aviso: null,
    version: "v0.2.1", no_comercial: false, share_alike: false, redistribuible: true, derivable: true, comercial: true,
    copyleft: false, licencia_clasificacion: "evidencia", provider: "Seshat", official_url: "https://github.com/x/cliopatria",
    ingestion_status: "active",
  },
  {
    interpretacion: "cshapes_2_0", label: "CShapes 2.0", licencia_spdx: "CC-BY-NC-SA-4.0",
    licencia_url: "https://creativecommons.org/licenses/by-nc-sa/4.0/", origen_url: "https://doi.org/10.1177/00220027211013563",
    codigo_url: null, modo_temporal: "intervalo", atribucion: "CShapes 2.0, CC BY-NC-SA 4.0, uso no comercial",
    aviso: "CC BY-NC-SA 4.0: solo uso no comercial.", version: "2.0", no_comercial: true, share_alike: true, redistribuible: true,
    derivable: true, comercial: false, copyleft: true, licencia_clasificacion: "evidencia", provider: "ETH Zurich",
    official_url: "https://icr.ethz.ch/data/cshapes/", ingestion_status: "active",
  },
  {
    interpretacion: "historical_basemaps", label: "Historical Basemaps", licencia_spdx: "GPL-3.0-only",
    licencia_url: "https://www.gnu.org/licenses/gpl-3.0.html", origen_url: "https://github.com/aourednik/historical-basemaps/tree/4b5039e",
    codigo_url: "https://github.com/jjenci/histopos-ingest/blob/main/x.py", modo_temporal: "instantanea",
    atribucion: "Historical Basemaps, A. Ourednik et al., GPL-3.0", aviso: "GPL-3.0: lo derivado debe ir bajo la misma licencia.",
    version: "4b5039e", no_comercial: true, share_alike: false, redistribuible: true, derivable: true, comercial: false,
    copyleft: true, licencia_clasificacion: "manual", provider: "A. Ourednik et al.",
    official_url: "https://github.com/aourednik/historical-basemaps", ingestion_status: "active",
  },
];

const OHM_WS = {
  source_id: "openhistoricalmap", name: "OpenHistoricalMap", provider: "OHM", license: "CC0-1.0",
  license_url: "https://creativecommons.org/publicdomain/zero/1.0/", attribution: "OpenHistoricalMap contributors",
  homepage_url: "https://www.openhistoricalmap.org", version: null, notes: null, cobertura: 200,
};
const CGAZ = {
  source_id: "geoboundaries_cgaz", name: "CGAZ", provider: "geoBoundaries", license: "CC BY 4.0", license_url: null,
  attribution: "geoBoundaries", homepage_url: null, version: null, notes: null, cobertura: 198, cobertura_adm1: 3224,
};
/** Las fichas del registro único de fuentes (`raw.v_fuente`, 186): de ahí sale el crédito de la geometría (H2). */
const VF_OHM = {
  fuente_id: "openhistoricalmap", raw_source_id: "ohm_openhistoricalmap", origen: "world", nombre: "OpenHistoricalMap",
  proveedor: "OHM", url_oficial: "https://www.openhistoricalmap.org", version: null, estado: "active", licencia: "CC0-1.0",
  licencia_spdx: "CC0-1.0", licencia_url: "https://creativecommons.org/publicdomain/zero/1.0/",
  atribucion: "OpenHistoricalMap contributors", atribucion_requerida: true, redistribuible: true, derivable: true,
  comercial: true, copyleft: false, licencia_clasificacion: "inferida",
};
const VF_IGN = {
  fuente_id: "ign_cnig_lineas_limite", raw_source_id: "ign_cnig_lineas_limite", origen: "raw", nombre: "IGN CNIG",
  proveedor: "IGN", url_oficial: null, version: null, estado: "active", licencia: "CC-BY-4.0", licencia_spdx: null,
  licencia_url: null, atribucion: "IGN · IGN CNIG", atribucion_requerida: true, redistribuible: true, derivable: true,
  comercial: true, copyleft: false, licencia_clasificacion: "evidencia",
};
const FILA_ENTIDAD = {
  interpretacion: "cliopatria", fuente: "Cliopatria (Seshat)", nombre: "Roman Empire", codigo: "cliopatria:Roman Empire",
  vigencia_desde: "0027-01-01 BC", vigencia_hasta: "0395-01-01", precision: "year", certainty: "approximate",
  src_ref: "cliopatria:1", locator: "v0.2.1", licencia: "CC-BY-4.0", licencia_url: "https://creativecommons.org/licenses/by/4.0/",
  atribucion: "Cliopatria, CC BY 4.0", aviso: null, origen_url: "https://doi.org/10.5281/zenodo.23128623",
  relacion: "misma", metodo: "qid_verificado", evidencia: "Q2277", iou: "0.81", confidence: "probable",
};

/** Una linde: con la colección vacía, el camino general no la guarda en caché («no-store»). */
const UNA = '{"type":"Feature","id":"x","properties":{"clave":"x","entidad_id":7},"geometry":null}';

/** Lo que devuelve la BD de mentira para el texto de una consulta. */
function responder(texto: string, valores: unknown[]): unknown[] {
  const falta160 = /hist\.(v_interpretacion_licencia|shape_de|equivalencia|v_polity)\b/.exec(texto);
  if (bd.sin160 && falta160) {
    throw Object.assign(new Error(`relation "${falta160[0]}" does not exist`), { code: "42P01" });
  }
  // Las fronteras de una interpretación (`geo.fronteras_en` con su crédito; fase 6, H4).
  if (/geo\.fronteras_en\(/.test(texto) && /'credito'/.test(texto)) return [{ fc: `{"type":"FeatureCollection","fuente":"x","features":[${UNA}]}` }];
  if (/JOIN hist\.v_polity p ON p\.entity_id::text = k\.codigo/.test(texto) && /world\.source ws/.test(texto)) return [];
  if (/hist\.equivalencia/.test(texto)) return [FILA_ENTIDAD];
  if (/FROM hist\.v_interpretacion_licencia/.test(texto)) {
    if (bd.errorLicencias) throw Object.assign(new Error(bd.errorLicencias.message), { code: bd.errorLicencias.code });
    const pedidas = valores.find(Array.isArray) as string[];
    return LICENCIAS.filter((l) => pedidas.includes(l.interpretacion));
  }
  if (/FROM hist\.interpretation i/.test(texto)) {
    return bd.conLindes.map((interpretacion) => ({ interpretacion }));
  }
  if (/JOIN world\.country_boundary b ON b\.source_id = s\.source_id/.test(texto)) return [CGAZ];
  if (/world\.admin_area/.test(texto)) return [];
  // Las otras geometrías: el mapa de OHM y las cartografías modernas.
  if (/'FeatureCollection'/.test(texto)) return [{ fc: `{"type":"FeatureCollection","features":[${UNA}]}` }];
  // El camino general de `/api/geom`: el contexto de la petición (la cartografía pedida o la de
  // defecto), los niveles del mundo (los países, a profundidad 0) y el catálogo de resoluciones.
  if (/geo\.cartografia_de\(t\.ambito/.test(texto)) {
    const c = bd.cartografia ?? "geoboundaries_cgaz";
    const existe = Object.hasOwn(CARTOGRAFIAS, c);
    return [{ ambito: null, padre: null, cartografia: existe ? c : null, con_fecha: existe ? CARTOGRAFIAS[c] : null, elegida_ok: existe, q_plegado: null, canonica: false }];
  }
  if (/FROM geo\.niveles_de\(/.test(texto)) {
    return [{ profundidad: 0, label_sing: null, label_plur: null, n_unidades: 244, con_frontera: true, area_km2: 146_646_534, zoom_min: null, nivel_dato: "pais", esquema: "iso_3166_1_alpha3", etiqueta_curada: false }];
  }
  if (/FROM geo\.resolucion r/.test(texto)) return [0.05, 0.02, 0.01, 0.005].map((tolerancia) => ({ tolerancia }));
  // La ficha de OHM en el catálogo de fronteras (`world.source`).
  if (/FROM world\.source s\s+WHERE s\.source_id = /.test(texto)) return [OHM_WS];
  // El crédito de la geometría del nivel país (`creditoDeNivel`): la ficha del registro de la elegida
  // (solo OHM la tiene en esta BD de mentira) o, sin elegir, la de la cartografía de defecto.
  if (/FROM geo\.cartografia WHERE defecto/.test(texto)) return [{ id: "geoboundaries_cgaz" }];
  if (/FROM raw\.v_fuente v\s+WHERE v\.fuente_id = /.test(texto)) return valores.includes("openhistoricalmap") ? [VF_OHM] : [];
  // La de un nivel español: `geo.nivel` declara una sola fuente.
  if (/FROM geo\.nivel n\s+JOIN raw\.v_fuente v/.test(texto)) return [VF_IGN];
  return [];
}

vi.mock("@/lib/db", () => {
  type Fragmento = { __fragmento: { texto: string; valores: unknown[] } };
  const esFragmento = (v: unknown): v is Fragmento => typeof v === "object" && v !== null && "__fragmento" in v;
  const sql = (strings: TemplateStringsArray, ...crudos: unknown[]) => {
    // Un fragmento anidado (`${fragmento}`) se aplana: su texto en su sitio y sus valores en la lista.
    let unido = strings[0];
    const valores: unknown[] = [];
    crudos.forEach((v, i) => {
      if (esFragmento(v)) {
        unido += v.__fragmento.texto;
        valores.push(...v.__fragmento.valores);
      } else {
        unido += "?";
        valores.push(v);
      }
      unido += strings[i + 1];
    });
    // Sin los comentarios del SQL, que también nombran tablas y Postgres no los lee.
    const texto = unido.replace(/--.*$/gm, "");
    // Perezoso: un fragmento no se espera nunca, y solo lo que se espera es una consulta.
    return {
      __fragmento: { texto, valores },
      then(ok: (filas: unknown[]) => unknown, mal: (e: unknown) => unknown) {
        bd.consultas.push({ texto, valores });
        try {
          return Promise.resolve(responder(texto, valores)).then(ok, mal);
        } catch (e) {
          return Promise.reject(e).then(ok, mal);
        }
      },
    };
  };
  return { sql };
});

import { GET as geomGET } from "@/app/api/geom/route";
import { GET as fuentesGET } from "@/app/api/geom/fuentes/route";
import { GET as efectivaGET } from "@/app/api/geom/efectiva/route";
import { GET as procedenciaGET } from "@/app/api/procedencia/route";
import { GET as entidadGET } from "@/app/api/hist/fuentes-entidad/route";
import { getFuentesFronteras } from "@/lib/queries";
import { creditoDeNivel } from "@/lib/territorios/creditoCapa";
import { LICENCIA_DESCONOCIDA } from "@/lib/core/cartografia";
import { registrarCartografias, type CartografiaConFecha } from "@/lib/core/cartografias";
import fixture from "./fixtures/metaDato.json";

/** Las cartografías con fecha de la foto de la BD. */
const FOTO = (fixture as { cartografias: CartografiaConFecha[] }).cartografias;

const peticion = (ruta: string, qs: string) => new NextRequest(`http://x${ruta}?${qs}`);
/** Los países del mundo por el camino general: `nivel=0`, con la cartografía de `qs` o la de defecto. */
const geom = (qs: string) => {
  bd.cartografia = new URLSearchParams(qs).get("cartografia");
  return geomGET(peticion("/api/geom", `nivel=0&${qs}`));
};
const idsCatalogo = async () => (await getFuentesFronteras("pais")).map((f) => f.sourceId);
/** La consulta de las fronteras de una interpretación que se lanzó (`geo.fronteras_en` con su crédito). */
const consultaInterp = () => bd.consultas.find((c) => /geo\.fronteras_en\(/.test(c.texto) && /'credito'/.test(c.texto));

beforeEach(() => {
  bd.consultas.length = 0;
  bd.sin160 = false;
  bd.errorLicencias = null;
  bd.conLindes = ["cliopatria", "cshapes_2_0", "historical_basemaps"];
  bd.cartografia = null;
  delete process.env.DATAMAPS_PERMITIR_NO_COMERCIAL;
  delete process.env.DATAMAPS_MONETIZA;
});

afterEach(() => {
  delete process.env.DATAMAPS_PERMITIR_NO_COMERCIAL;
  delete process.env.DATAMAPS_MONETIZA;
});

describe("el catálogo de fronteras", () => {
  it("lista las interpretaciones con lindes detrás de las cartografías de siempre", async () => {
    expect(await idsCatalogo()).toEqual(["geoboundaries_cgaz", "openhistoricalmap", "cliopatria"]);
  });

  it("una fuente sin lindes cargadas no se ofrece: dejaría el mapa en blanco", async () => {
    bd.conLindes = [];
    expect(await idsCatalogo()).toEqual(["geoboundaries_cgaz", "openhistoricalmap"]);
  });

  it("no comercial apagada: fuera de la lista. Solo `true` la enciende", async () => {
    expect(await idsCatalogo()).not.toContain("cshapes_2_0");
    expect(await idsCatalogo()).not.toContain("historical_basemaps");
    for (const casi of ["1", "TRUE", "yes", ""]) {
      process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = casi;
      expect(await idsCatalogo()).not.toContain("cshapes_2_0");
    }
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    expect(await idsCatalogo()).toEqual([
      "geoboundaries_cgaz", "openhistoricalmap", "cliopatria", "cshapes_2_0", "historical_basemaps",
    ]);
  });

  it("cada entrada lleva lo que hay que enseñar de ella, y apaga las divisiones", async () => {
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    const fuentes = await getFuentesFronteras("pais");
    expect(fuentes.find((f) => f.sourceId === "historical_basemaps")).toMatchObject({
      nombre: "Historical Basemaps", proveedor: "A. Ourednik et al.", licencia: "GPL-3.0-only",
      atribucion: "Historical Basemaps, A. Ourednik et al., GPL-3.0", version: "4b5039e",
      historica: true, interpretacion: "historical_basemaps", licenciaSpdx: "GPL-3.0-only",
      noComercial: true, shareAlike: false, copyleft: true, modoTemporal: "instantanea",
      origenUrl: expect.stringMatching(/^https:/), codigoUrl: expect.stringMatching(/^https:/),
      cobertura: null, coberturaAdm1: 0, profundidadMax: 0,
    });
    expect(fuentes.find((f) => f.sourceId === "cshapes_2_0")).toMatchObject({ shareAlike: true, noComercial: true });
    expect(fuentes.find((f) => f.sourceId === "openhistoricalmap")).toMatchObject({ historica: true, modoTemporal: "intervalo" });
    // Las modernas no dicen que son históricas.
    expect(fuentes.find((f) => f.sourceId === "geoboundaries_cgaz")?.historica).toBeUndefined();
  });

  it("solo el nivel país: `subregion` une países, y una polity no es de ninguno", async () => {
    expect((await getFuentesFronteras("subregion")).map((f) => f.sourceId)).toEqual(["geoboundaries_cgaz"]);
  });

  it("sin la 160 el catálogo sigue como hoy, sin error", async () => {
    bd.sin160 = true;
    expect(await idsCatalogo()).toEqual(["geoboundaries_cgaz", "openhistoricalmap"]);
    const r = await fuentesGET(peticion("/api/geom/fuentes", "nivel=pais"));
    expect(r.status).toBe(200);
    expect((await r.json()).porDefecto).toBe("geoboundaries_cgaz");
  });

  it("otro error de la BD no se disfraza de «falta la migración»", async () => {
    bd.errorLicencias = { code: "42501", message: "permission denied for view v_interpretacion_licencia" };
    await expect(getFuentesFronteras("pais")).rejects.toMatchObject({ code: "42501" });
  });
});

describe("/api/geom con una interpretación", () => {
  it("fuente válida: pregunta a esa interpretación, en esa fecha y con el caché de siempre", async () => {
    const r = await geom("cartografia=cliopatria&asOf=1500");
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("public, max-age=3600, s-maxage=86400");
    const c = consultaInterp();
    expect(c?.valores).toContain("cliopatria");
    expect(c?.valores).toContain("1500-07-01");
  });

  it("fuente desconocida: 400, nunca otra cartografía en silencio", async () => {
    const r = await geom("cartografia=atlantis&asOf=1500");
    expect(r.status).toBe(400);
    expect((await r.json()).message).toMatch(/desconocida/);
    expect(consultaInterp()).toBeUndefined();
  });

  it("sin asOf: 400, igual que OHM", async () => {
    for (const qs of ["cartografia=cliopatria", "cartografia=openhistoricalmap"]) {
      const r = await geom(qs);
      expect(r.status).toBe(400);
      expect((await r.json()).message).toMatch(/exige un año/);
    }
    expect(consultaInterp()).toBeUndefined();
  });

  it("no comercial apagada: 400; encendida: 200", async () => {
    for (const f of ["cshapes_2_0", "historical_basemaps"]) {
      expect((await geom(`cartografia=${f}&asOf=1938`)).status).toBe(400);
    }
    expect(consultaInterp()).toBeUndefined();
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    for (const f of ["cshapes_2_0", "historical_basemaps"]) {
      expect((await geom(`cartografia=${f}&asOf=1938`)).status).toBe(200);
    }
    expect(consultaInterp()?.valores).toContain("1938-07-01");
  });

  it("un año a. C. llega como lo entiende Postgres", async () => {
    expect((await geom("cartografia=cliopatria&asOf=-500")).status).toBe(200);
    expect(consultaInterp()?.valores).toContain("0500-07-01 BC");
  });

  it("una fecha completa se respeta, también antes de Cristo", async () => {
    await geom("cartografia=cliopatria&asOf=-0044-03-15");
    expect(consultaInterp()?.valores).toContain("0044-03-15 BC");
  });

  it("el año 0 no existe: 400", async () => {
    for (const asOf of ["0", "0000", "-0"]) {
      expect((await geom(`cartografia=cliopatria&asOf=${asOf}`)).status).toBe(400);
    }
    expect(consultaInterp()).toBeUndefined();
  });

  it("un año antes de lo que cabe en `date` se acota, en vez de un 500 de la BD", async () => {
    expect((await geom("cartografia=cliopatria&asOf=-9999")).status).toBe(200);
    expect(consultaInterp()?.valores).toContain("4700-07-01 BC");
  });

  it("cada feature lleva lo pactado, y `iso_a3` no: estas capas no casan con indicadores", async () => {
    await geom("cartografia=cliopatria&asOf=1500");
    const texto = consultaInterp()?.texto ?? "";
    for (const clave of [
      "clave", "nombre", "entidad_id", "fuente", "licencia", "src_ref", "locator", "precision", "certainty",
      "boundary_kind", "tipo", "tipo_etiqueta", "vigencia_desde", "vigencia_hasta", "instantanea",
    ]) {
      expect(texto).toContain(`'${clave}',`);
    }
    expect(texto).toContain("'fecha_efectiva',");
    expect(texto).not.toContain("iso_a3");
    // Una sola interpretación, y ninguna tabla por la que se pudiera colar otra.
    expect(texto).not.toMatch(/hist\.territory_shape|hist\.v_shape_interp/);
  });

  it("la colección lleva la atribución de su fuente: el crédito viaja con la geometría", async () => {
    await geom("cartografia=cliopatria&asOf=1500");
    const texto = consultaInterp()?.texto ?? "";
    expect(texto).toContain("'credito',");
    for (const clave of [
      "sourceId", "nombre", "atribucion", "licencia", "licenciaUrl", "origenUrl", "codigoUrl", "aviso",
      "noComercial", "shareAlike", "copyleft", "modoTemporal",
    ]) {
      expect(texto).toContain(`'${clave}',`);
    }
  });

  it("sin la 160 una interpretación es una fuente desconocida, y OHM se sigue dibujando sin ella", async () => {
    bd.sin160 = true;
    expect((await geom("cartografia=cliopatria&asOf=1500")).status).toBe(400);
    expect((await geom("cartografia=openhistoricalmap&asOf=1500")).status).toBe(200);
    // Con la cartografía por defecto, igual.
    expect((await geom("")).status).toBe(200);
  });
});

describe("el sitio monetiza", () => {
  it("corta las capas no comerciales aunque alguien encendiera el flag", async () => {
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    process.env.DATAMAPS_MONETIZA = "1";
    expect(await idsCatalogo()).toEqual(["geoboundaries_cgaz", "openhistoricalmap", "cliopatria"]);
    for (const f of ["cshapes_2_0", "historical_basemaps"]) {
      expect((await geom(`cartografia=${f}&asOf=1938`)).status).toBe(400);
    }
    expect((await geom("cartografia=cliopatria&asOf=1938")).status).toBe(200);
  });
});

describe("la puerta de licencia de las capas (fase 6, H2)", () => {
  it("con la licencia en el catálogo (la 187), una capa no comercial con el interruptor apagado es un 451, no un 400", async () => {
    const noComercial = { ...LICENCIA_DESCONOCIDA, comercial: false, noComercial: true };
    registrarCartografias(FOTO.map((c) => (c.id === "cshapes_2_0" ? { ...c, licencia: noComercial } : c)));
    try {
      const r = await geom("cartografia=cshapes_2_0&asOf=1938");
      expect(r.status).toBe(451);
      expect(r.headers.get("Cache-Control")).toBe("no-store");
      expect(await r.json()).toMatchObject({ error: "licencia", flag: "comercial", cartografia: "cshapes_2_0" });
      // Encendido, se sirve (con la caché corta de las no comerciales).
      process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
      const s = await geom("cartografia=cshapes_2_0&asOf=1938");
      expect(s.status).toBe(200);
      expect(s.headers.get("Cache-Control")).toBe("private, max-age=300");
    } finally {
      registrarCartografias(FOTO);
    }
  });
});

describe("lo no comercial no se queda en cachés que no se pueden purgar", () => {
  const PRIVADA = "private, max-age=300";
  const PUBLICA = "public, max-age=3600, s-maxage=86400";
  const cache = (r: Response) => r.headers.get("Cache-Control");

  beforeEach(() => {
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
  });

  it("/api/geom: privada la capa no comercial y pública la que no lo es", async () => {
    for (const f of ["cshapes_2_0", "historical_basemaps"]) {
      expect(cache(await geom(`cartografia=${f}&asOf=1938`))).toBe(PRIVADA);
    }
    expect(cache(await geom("cartografia=cliopatria&asOf=1938"))).toBe(PUBLICA);
    expect(cache(await geom("cartografia=openhistoricalmap&asOf=1938"))).toBe(PUBLICA);
  });

  it("el catálogo y `fuentes-entidad` las nombran: privados mientras el flag esté encendido", async () => {
    expect(cache(await fuentesGET(peticion("/api/geom/fuentes", "nivel=pais")))).toBe(PRIVADA);
    expect(cache(await entidadGET(peticion("/api/hist/fuentes-entidad", "entidad=12&asOf=1500")))).toBe(PRIVADA);
    delete process.env.DATAMAPS_PERMITIR_NO_COMERCIAL;
    expect(cache(await fuentesGET(peticion("/api/geom/fuentes", "nivel=pais")))).toBe("public, max-age=300, s-maxage=3600");
    expect(cache(await entidadGET(peticion("/api/hist/fuentes-entidad", "entidad=12&asOf=1500")))).toBe(PUBLICA);
  });

  it("/api/procedencia ya no acredita capas de interpretación (su crédito viaja con su geometría): siempre como siempre", async () => {
    const r = (qs: string) => procedenciaGET(peticion("/api/procedencia", `kind=geom&${qs}`));
    expect(cache(await r("nivel=pais&fuente=cshapes_2_0"))).toBe(PUBLICA);
    expect(cache(await r("nivel=pais&fuente=cliopatria"))).toBe(PUBLICA);
    expect(cache(await r("nivel=ccaa"))).toBe(PUBLICA);
  });
});

// Qué lindes elige el mapa de OHM (la interpretación por defecto, el soberano de la fecha, el desempate de
// `hist.lindes_en`) es desde la fase 6 (H4) cosa de `geo.fronteras_en`, en la BD: se prueba en la ingesta.
describe("el mapa de OHM sale de `geo.fronteras_en`", () => {
  it("con su cartografía, su fecha y su idioma, y la app no lee ninguna tabla de `hist.*`", async () => {
    await geom("cartografia=openhistoricalmap&asOf=1500");
    const c = bd.consultas.find((x) => /geo\.fronteras_en\(/.test(x.texto));
    expect(c?.valores).toEqual(expect.arrayContaining(["openhistoricalmap", "1500-07-01", "es"]));
    expect(c?.texto).not.toMatch(/\bhist\./);
    expect(c?.texto).not.toMatch(/'credito'/);
  });
});

describe("/api/geom/efectiva no tiene contorno de una fuente histórica", () => {
  it.each(["openhistoricalmap", "cliopatria"])("%s: 400, no otra cartografía", async (fuente) => {
    // Por clave y cartografía (la forma de antes, `nivel=pais&codigo=FRA&fuente=`, se fue en la fase 3, C10).
    const r = await efectivaGET(peticion("/api/geom/efectiva", `ubicacion=id:281571&cartografia=${fuente}&sin=id:564216`));
    expect(r.status).toBe(400);
    // La forma de antes también es 400.
    expect((await efectivaGET(peticion("/api/geom/efectiva", `nivel=pais&codigo=FRA&fuente=${fuente}`))).status).toBe(400);
  });
});

describe("/api/procedencia?kind=geom", () => {
  const fuenteDe = async (fuente: string) => {
    const r = await procedenciaGET(peticion("/api/procedencia", `kind=geom&nivel=pais&fuente=${fuente}`));
    expect(r.status).toBe(200);
    return (await r.json()).fuente;
  };

  it("una interpretación no se acredita por aquí (fase 6, H2): su crédito, con su licencia y su atribución literal, viaja con su geometría", async () => {
    expect(await fuenteDe("cliopatria")).toBeNull();
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    expect(await fuenteDe("cshapes_2_0")).toBeNull();
  });

  it("OHM ya no sale sin crédito por no tener filas en `world.country_boundary`, y su ficha es la del registro", async () => {
    expect(await fuenteDe("openhistoricalmap")).toEqual({
      sourceId: "openhistoricalmap", nombre: "OpenHistoricalMap", proveedor: "OHM", urlOficial: "https://www.openhistoricalmap.org",
      estado: null,
      licencia: { texto: "CC0-1.0 (https://creativecommons.org/publicdomain/zero/1.0/)", atribucion: "OpenHistoricalMap contributors", requerida: true, flags: null },
    });
    const c = bd.consultas.find((x) => /FROM raw\.v_fuente v\s+WHERE/.test(x.texto));
    expect(c?.valores).toContain("openhistoricalmap");
    expect(c?.texto).not.toMatch(/JOIN world\.country_boundary/);
  });

  it("sin elegir, la cartografía de defecto del catálogo", async () => {
    await procedenciaGET(peticion("/api/procedencia", "kind=geom&nivel=pais"));
    const c = bd.consultas.find((x) => /FROM raw\.v_fuente v\s+WHERE/.test(x.texto));
    expect(c?.valores).toContain("geoboundaries_cgaz");
  });

  it.each([[false], [true]])(
    "en un nivel español manda su cartografía, con cualquier fuente guardada (flag encendido: %s)",
    async (encendido) => {
      if (encendido) process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
      for (const fuente of ["cliopatria", "cshapes_2_0", "openhistoricalmap"]) {
        const r = await procedenciaGET(peticion("/api/procedencia", `kind=geom&nivel=ccaa&fuente=${fuente}`));
        expect((await r.json()).fuente.sourceId).toBe("ign_cnig_lineas_limite");
      }
    },
  );

  it("sin la 160, nula y sin error", async () => {
    bd.sin160 = true;
    expect(await creditoDeNivel("pais", "cliopatria")).toBeNull();
    expect(await fuenteDe("cliopatria")).toBeNull();
  });
});

describe("/api/hist/fuentes-entidad", () => {
  const entidad = (qs: string) => entidadGET(peticion("/api/hist/fuentes-entidad", qs));

  it("exige una entidad y una fecha que existan", async () => {
    for (const qs of ["asOf=1500", "entidad=12", "entidad=abc&asOf=1500", "entidad=0&asOf=1500", "entidad=12&asOf=0", "entidad=12&asOf=ayer"]) {
      expect((await entidad(qs)).status).toBe(400);
    }
    expect(bd.consultas).toHaveLength(0);
  });

  it("una fila con la licencia, la evidencia y la `iou` como número, sin geometrías", async () => {
    const r = await entidad("entidad=12&asOf=-27");
    expect(r.status).toBe(200);
    const { fuentes } = await r.json();
    expect(fuentes).toEqual([
      {
        interpretacion: "cliopatria", fuente: "Cliopatria (Seshat)", nombre: "Roman Empire", codigo: "cliopatria:Roman Empire",
        vigenciaDesde: "0027-01-01 BC", vigenciaHasta: "0395-01-01", precision: "year", certainty: "approximate",
        srcRef: "cliopatria:1", locator: "v0.2.1", licencia: "CC-BY-4.0", licenciaUrl: "https://creativecommons.org/licenses/by/4.0/",
        atribucion: "Cliopatria, CC BY 4.0", aviso: null, origenUrl: "https://doi.org/10.5281/zenodo.23128623",
        relacion: "misma", metodo: "qid_verificado", evidencia: "Q2277", iou: 0.81, confidence: "probable",
      },
    ]);
    const c = bd.consultas.find((x) => /hist\.equivalencia/.test(x.texto));
    expect(c?.valores).toContain("0027-07-01 BC");
    expect(c?.valores).toContain(12);
    expect(c?.texto).not.toMatch(/geom_core|geom_simple/);
  });

  it("el flag de no comerciales manda también aquí", async () => {
    await entidad("entidad=12&asOf=1500");
    expect(bd.consultas.find((x) => /hist\.equivalencia/.test(x.texto))?.valores).toContain(false);
    bd.consultas.length = 0;
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    await entidad("entidad=12&asOf=1500");
    expect(bd.consultas.find((x) => /hist\.equivalencia/.test(x.texto))?.valores).toContain(true);
  });

  it("sin la 160, una lista vacía y no un 500", async () => {
    bd.sin160 = true;
    const r = await entidad("entidad=12&asOf=1500");
    expect(r.status).toBe(200);
    expect((await r.json()).fuentes).toEqual([]);
  });
});

describe("el caso de mañana: una cartografía con fecha nueva, declarada en la BD (fase 4, D9)", () => {
  // Una interpretación más, con su licencia y sus lindes, que la BD declara con fecha (`cartografias` del
  // bloque de metadatos). Ninguna línea de código la nombra: se ofrece, se sirve y se lista.
  const NUEVA = { id: "atlas_nuevo", interpretacion: "atlas_nuevo", esquemas: ["atlas"] };
  const LICENCIA_NUEVA = { ...LICENCIAS[0], interpretacion: "atlas_nuevo", label: "Atlas nuevo" };

  beforeEach(() => {
    registrarCartografias([...FOTO, NUEVA]);
    LICENCIAS.push(LICENCIA_NUEVA);
    CARTOGRAFIAS.atlas_nuevo = true;
    bd.conLindes = [...bd.conLindes, "atlas_nuevo"];
  });

  afterEach(() => {
    registrarCartografias(FOTO);
    LICENCIAS.splice(LICENCIAS.indexOf(LICENCIA_NUEVA), 1);
    delete CARTOGRAFIAS.atlas_nuevo;
  });

  it("el catálogo de fronteras la ofrece, detrás de las de antes, con lo que hay que enseñar de ella", async () => {
    expect(await idsCatalogo()).toEqual(["geoboundaries_cgaz", "openhistoricalmap", "cliopatria", "atlas_nuevo"]);
    expect((await getFuentesFronteras("pais")).find((f) => f.sourceId === "atlas_nuevo")).toMatchObject({
      historica: true, interpretacion: "atlas_nuevo", nombre: "Atlas nuevo",
    });
  });

  it("`/api/geom` la dibuja de su interpretación en la fecha pedida, y sin fecha da 400", async () => {
    const r = await geom("cartografia=atlas_nuevo&asOf=1500");
    expect(r.status).toBe(200);
    expect(consultaInterp()?.valores).toContain("atlas_nuevo");
    expect((await geom("cartografia=atlas_nuevo")).status).toBe(400);
  });

  it("sus créditos son los de su licencia, y la ficha de una entidad la pregunta", async () => {
    await entidadGET(peticion("/api/hist/fuentes-entidad", "entidad=12&asOf=1500"));
    const c = bd.consultas.find((x) => /hist\.equivalencia/.test(x.texto));
    expect(c?.valores.find(Array.isArray)).toEqual(["cliopatria", "cshapes_2_0", "historical_basemaps", "atlas_nuevo"]);
  });

  it("los créditos de la geometría de la cartografía del modelo aceptan su ficha sin lindes en world.country_boundary", async () => {
    await creditoDeNivel("pais", "openhistoricalmap");
    const c = bd.consultas.find((x) => /FROM raw\.v_fuente v\s+WHERE v\.fuente_id = /.test(x.texto) && /country_boundary/.test(x.texto));
    expect(c?.valores.find(Array.isArray)).toEqual(["openhistoricalmap"]);
  });

  it("si la BD no la declara, no existe: ni se ofrece ni se dibuja", async () => {
    registrarCartografias(FOTO);
    expect(await idsCatalogo()).not.toContain("atlas_nuevo");
    expect((await geom("cartografia=atlas_nuevo&asOf=1500")).status).toBe(400);
  });
});
