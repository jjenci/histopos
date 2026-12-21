// @vitest-environment node
//
// Las fronteras históricas de otras fuentes contra una BD de verdad con la 160 y las cuatro
// fuentes cargadas: la forma de lo que sirve `/api/geom`, el aislamiento de OHM y cuánto tarda.
//
// OPT-IN: solo corre con `CHECK_FRONTERAS_DB=1` y un `DATABASE_URL` a esa BD (en la
// verificación de un cambio de esta capa). En la suite normal se salta; la lógica de las rutas
// la cubren `fronterasHistRutas.test.ts` y `fronterasHistCatalogo.test.ts`, con la SQL sustituida.
import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

const conBd = process.env.CHECK_FRONTERAS_DB === "1";
/** Objetivo de `/api/geom` sin ninguna caché delante. */
const OBJETIVO_MS = 1000;

type Fc = {
  type: string;
  fuente?: string;
  fecha_efectiva?: string | null;
  credito?: Record<string, unknown>;
  features: { id: unknown; properties: Record<string, unknown>; geometry: { type: string } }[];
};

/**
 * Los países del mundo de una cartografía con fecha en un año, por el camino general (la forma vieja,
 * `nivel=pais&fuente=`, se fue en la fase 3, C14a).
 */
async function geom(fuente: string, asOf: string): Promise<{ status: number; ms: number; fc: Fc; bytes: number }> {
  const { GET } = await import("@/app/api/geom/route");
  const t0 = performance.now();
  const r = await GET(new NextRequest(`http://x/api/geom?nivel=0&cartografia=${fuente}&asOf=${asOf}`));
  const texto = await r.text();
  const ms = performance.now() - t0;
  return { status: r.status, ms, fc: r.status === 200 ? JSON.parse(texto) : ({} as Fc), bytes: texto.length };
}

afterEach(() => {
  delete process.env.DATAMAPS_PERMITIR_NO_COMERCIAL;
});

describe.skipIf(!conBd)("fronteras históricas contra la BD", () => {
  it("un año antes de Cristo por el camino general (C3, ronda 2): las lindes de `geo.fronteras_en`; sin unidades, vacío y 200", async () => {
    const { GET } = await import("@/app/api/geom/route");
    const general = async (asOf: string) => {
      const r = await GET(new NextRequest(`http://x/api/geom?nivel=0&cartografia=cliopatria&asOf=${asOf}`));
      const texto = await r.text();
      return { status: r.status, texto, fc: r.status === 200 ? (JSON.parse(texto) as Fc) : null };
    };
    const m500 = await general("-500");
    expect(m500.status, m500.texto.slice(0, 300)).toBe(200);
    // La lectura de `geo.fronteras_en` a la que delega (fase 6, H4), en la misma fecha y a la misma
    // tolerancia.
    const { fronterasDeInterpretacion } = await import("@/lib/territorios/fronterasEn");
    const tolerancia = (JSON.parse(m500.texto) as { tolerancia: number }).tolerancia;
    const directa = JSON.parse(
      await fronterasDeInterpretacion({ cartografia: "cliopatria", fecha: "0500-07-01 BC", tolerancia, lang: "es" }, "cliopatria"),
    ) as Fc;
    expect(m500.fc!.features.length).toBeGreaterThan(0);
    // Las mismas lindes (el id, en la general, es el de la entidad: se comparan por su nombre).
    const nombres = (fc: Fc) => fc.features.map((f) => String(f.properties.nombre)).sort();
    expect(nombres(m500.fc!)).toEqual(nombres(directa));
    // Cliopatria llega al 3400 a. C.: en el 4500 a. C. no dice nada, y eso es una colección vacía.
    const m4500 = await general("-4500");
    expect(m4500.status, m4500.texto.slice(0, 300)).toBe(200);
    expect(m4500.fc!.features).toEqual([]);
    // Las otras lecturas que pasan una fecha a la BD: las ubicaciones y el explorador.
    const { GET: ubicaciones } = await import("@/app/api/ubicaciones/route");
    for (const qs of ["asOf=-500", "asOf=-4500", "cartografia=cliopatria&asOf=-500"]) {
      const r = await ubicaciones(new NextRequest(`http://x/api/ubicaciones?${qs}`));
      expect(r.status, `${qs}: ${(await r.clone().text()).slice(0, 300)}`).toBe(200);
    }
    const { GET: agentes } = await import("@/app/api/agentes/route");
    for (const qs of ["desde=-500", "anyo=-500"]) {
      const r = await agentes(new NextRequest(`http://x/api/agentes?tipo=entidad&${qs}`));
      expect(r.status, `${qs}: ${(await r.clone().text()).slice(0, 300)}`).toBe(200);
    }
    // En frío (tras reiniciar la BD) la primera lectura del -500 de Cliopatria tarda ~6 s y este caso
    // encadena ocho peticiones: con los 5 s de antes caducaba sin que nada fallase.
  }, 120_000);

  it("cada fuente, en -500, 1500 y 1938: forma, unicidad y tiempo", async () => {
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    const medidas: string[] = [];
    let peor = 0;
    // La conexión y el catálogo no son de ninguna fuente: se pagan antes de medir.
    await geom("cliopatria", "1000");
    for (const fuente of ["openhistoricalmap", "cliopatria", "historical_basemaps", "cshapes_2_0"]) {
      for (const asOf of ["-500", "1500", "1938"]) {
        // La primera petición de ese año es la que cuenta: la que no tiene nada delante.
        const { status, ms, fc, bytes } = await geom(fuente, asOf);
        const segunda = await geom(fuente, asOf);
        expect(status).toBe(200);
        medidas.push(
          `${fuente} ${asOf}: ${ms.toFixed(0)} ms (repetida ${segunda.ms.toFixed(0)} ms), ` +
            `${fc.features.length} lindes, ${(bytes / 1e6).toFixed(2)} MB`,
        );
        // La mejor de las dos: en una máquina ocupada un pico no es de la consulta.
        peor = Math.max(peor, Math.min(ms, segunda.ms));
        const ids = fc.features.map((f) => f.properties.clave);
        // OHM puede repetir el código en dos territorios de una misma entidad; las
        // interpretaciones lo prometen único en `hist.shape_de`.
        if (fuente !== "openhistoricalmap") {
          expect(new Set(ids).size).toBe(ids.length);
          expect(fc.fuente).toBe(fuente);
          for (const f of fc.features) {
            expect(f.properties.fuente).toBe(fuente);
            // El id del camino general: la entidad si la hay; si no, el código de la linde.
            expect(f.id).toBe(f.properties.entidad_id ?? f.properties.clave);
            expect(typeof f.properties.nombre).toBe("string");
            expect(typeof f.properties.licencia).toBe("string");
            expect(f.properties).not.toHaveProperty("iso_a3");
            expect(["Polygon", "MultiPolygon"]).toContain(f.geometry.type);
          }
        }
      }
    }
    console.log(`/api/geom sin caché:\n${medidas.join("\n")}`);
    expect(peor).toBeLessThan(OBJETIVO_MS);
  }, 180_000);

  it("la colección lleva la atribución de la vista, también sin una sola linde", async () => {
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    const { fc } = await geom("cshapes_2_0", "1938");
    expect(fc.credito).toMatchObject({
      sourceId: "cshapes_2_0",
      nombre: "CShapes 2.0",
      atribucion: "CShapes 2.0 (Schvitz et al. 2022, Journal of Conflict Resolution), CC BY-NC-SA 4.0, uso no comercial",
      licencia: "CC-BY-NC-SA-4.0",
      licenciaUrl: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
      noComercial: true,
      shareAlike: true,
      modoTemporal: "intervalo",
    });
    const clio = await geom("cliopatria", "1500");
    expect(clio.fc.credito).toMatchObject({ sourceId: "cliopatria", noComercial: false, aviso: null, codigoUrl: null });
    const vacio = await geom("cshapes_2_0", "1500");
    expect(vacio.fc.features).toEqual([]);
    expect(vacio.fc.credito).toMatchObject({ sourceId: "cshapes_2_0" });
  }, 60_000);

  it("una instantánea dice cuál es: la anterior más reciente, no la más cercana", async () => {
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    const { fc } = await geom("historical_basemaps", "1850");
    expect(fc.fecha_efectiva).toBe("1815-01-01");
    expect(fc.features[0].properties.instantanea).toBe(1815);
    const ac = await geom("historical_basemaps", "-450");
    expect(ac.fc.fecha_efectiva).toBe("-0500-01-01");
    expect(ac.fc.features[0].properties.instantanea).toBe(-500);
    // Antes de la primera foto no hay mapa, y la colección lo dice.
    const antes = await geom("historical_basemaps", "-4500");
    expect(antes.status).toBe(200);
    expect(antes.fc.features).toEqual([]);
    expect(antes.fc.fecha_efectiva).toBeNull();
  }, 60_000);

  it("una fuente de intervalos no tiene año de instantánea, y CShapes acaba en 2019", async () => {
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    const clio = await geom("cliopatria", "-500");
    expect(clio.fc.features.length).toBeGreaterThan(0);
    expect(clio.fc.fecha_efectiva).toBe("-0500-07-01");
    expect(clio.fc.features[0].properties.instantanea).toBeNull();
    expect(clio.fc.features[0].properties.licencia).toBe("CC-BY-4.0");
    const cs = await geom("cshapes_2_0", "2021");
    expect(cs.fc.features).toEqual([]);
    expect(cs.fc.fecha_efectiva).toBeNull();
  }, 60_000);

  it("con el flag apagado, las no comerciales ni se listan ni se sirven", async () => {
    const { getFuentesFronteras } = await import("@/lib/queries");
    const { creditoDeNivel } = await import("@/lib/territorios/creditoCapa");
    const ids = (await getFuentesFronteras("pais")).map((f) => f.sourceId);
    expect(ids).toContain("cliopatria");
    expect(ids).toContain("openhistoricalmap");
    expect(ids).not.toContain("cshapes_2_0");
    expect(ids).not.toContain("historical_basemaps");
    // Con la licencia en el catálogo (la 187), la puerta responde 451 (antes, 400).
    expect([400, 451]).toContain((await geom("cshapes_2_0", "1938")).status);
    expect([400, 451]).toContain((await geom("historical_basemaps", "1938")).status);
    expect(await creditoDeNivel("pais", "cshapes_2_0")).toBeNull();
  }, 60_000);

  it("ChronoAtlas no sale en el catálogo: no trae lindes", async () => {
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    const { getFuentesFronteras } = await import("@/lib/queries");
    const fuentes = await getFuentesFronteras("pais");
    const ids = fuentes.map((f) => f.sourceId);
    expect(ids).not.toContain("chronoatlas");
    const hb = fuentes.find((f) => f.sourceId === "historical_basemaps");
    expect(hb).toMatchObject({
      historica: true, interpretacion: "historical_basemaps", licencia: "GPL-3.0-only",
      licenciaSpdx: "GPL-3.0-only", noComercial: true, copyleft: true, shareAlike: false,
      modoTemporal: "instantanea", coberturaAdm1: 0, profundidadMax: 0, cobertura: null,
    });
    expect(hb?.codigoUrl).toMatch(/^https:/);
    expect(hb?.aviso).toMatch(/GPL/);
    // Sin condiciones no hay aviso, ni un texto vacío que pintar.
    expect(fuentes.find((f) => f.sourceId === "cliopatria")?.aviso).toBeNull();
  }, 60_000);

  it("el crédito de las geometrías cita a la fuente activa, también a OHM", async () => {
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    // Fase 6, H2: del registro (`raw.v_fuente`); una interpretación ya no se acredita por aquí (su
    // crédito viaja con su geometría, `credito` de `/api/geom`).
    const { creditoDeNivel } = await import("@/lib/territorios/creditoCapa");
    const ohm = await creditoDeNivel("pais", "openhistoricalmap");
    expect(ohm?.licencia.texto).toMatch(/CC0/);
    expect(await creditoDeNivel("pais", "cshapes_2_0")).toBeNull();
    expect(await creditoDeNivel("pais", "fuente_que_no_existe")).toBeNull();
  }, 60_000);

  it("la ficha: lo que dice cada fuente de una entidad con equivalencia, sin geometrías", async () => {
    process.env.DATAMAPS_PERMITIR_NO_COMERCIAL = "true";
    const { sql } = await import("@/lib/db");
    const { getFuentesDeEntidad } = await import("@/lib/dominios/historico/servidor/fuentesEntidad");
    const [c] = await sql<{ entidad_id: string; interpretacion: string; fecha: string }[]>`
      SELECT k.entidad_id, i.key AS interpretacion,
             to_char(COALESCE(lower(q.possible) + 1, DATE '1900-01-01'), 'YYYY-MM-DD') AS fecha
        FROM hist.equivalencia q
        JOIN hist.interpretation i ON i.id = q.interpretation_id
        JOIN geo.entidad_codigo k ON k.esquema = 'hist_polity' AND k.codigo = q.destino_id::text
       WHERE q.relacion = 'misma' AND i.key = 'cliopatria' AND q.metodo = 'qid_verificado'
         AND COALESCE(lower(q.possible), DATE '1900-01-01') > DATE '1000-01-01'
       ORDER BY k.entidad_id LIMIT 1`;
    const t0 = performance.now();
    const filas = await getFuentesDeEntidad(Number(c.entidad_id), c.fecha);
    console.log(`fuentes-entidad ${c.entidad_id} ${c.fecha}: ${(performance.now() - t0).toFixed(0)} ms`, filas.map((f) => f.interpretacion));
    const clio = filas.find((f) => f.interpretacion === "cliopatria");
    expect(clio).toMatchObject({ relacion: "misma", metodo: "qid_verificado", licencia: "CC-BY-4.0" });
    expect(clio?.codigo).toMatch(/^cliopatria:/);
    expect(clio?.atribucion).toMatch(/^Cliopatria/);
    expect(filas.map((f) => f.interpretacion).filter((i) => i === "cliopatria")).toHaveLength(1);
    expect(JSON.stringify(filas)).not.toMatch(/coordinates/);
  }, 60_000);

  it("el mapa de OHM y `hist.lindes_en` eligen lo mismo: el reparto cuadra con lo que se pinta", async () => {
    const { sql } = await import("@/lib/db");
    for (const asOf of ["-500", "1500", "1938"]) {
      const { fc } = await geom("openhistoricalmap", asOf);
      const fecha = asOf.startsWith("-") ? `${asOf.slice(1).padStart(4, "0")}-07-01 BC` : `${asOf}-07-01`;
      const filas = await sql<{ codigo: string }[]>`SELECT codigo FROM hist.lindes_en(${fecha}::text::date)`;
      // El mapa nombra cada entidad por su clave (`id:N`, fase 3, C3) y `hist.lindes_en` con la
      // regla de antes (el ISO-3 y, sin él, el urn de la entidad): se comparan las mismas lindes
      // con la regla de `lindes_en`, desde el código para mostrar y la entidad de cada feature.
      const comoLindes = (p: Record<string, unknown>) =>
        typeof p.codigo === "string" ? p.codigo : p.entidad_id != null ? `entidad:id:${p.entidad_id}` : String(p.clave);
      const mapa = fc.features.map((f) => comoLindes(f.properties)).sort();
      expect(mapa).toEqual(filas.map((f) => f.codigo).sort());
    }
  }, 60_000);

  // Desde la fase 6 (H8) la ficha es la de agentes: la entidad por `entidadDeCodigoHist` y su
  // cabecera de `hist.*` por la faceta `ficha` en una fecha (antes, `getFichaHist`).
  async function cabeceraHist(codigo: string, fecha: string | null): Promise<Record<string, unknown> | null> {
    const { entidadDeCodigoHist } = await import("@/lib/dominios/historico/servidor/polity");
    const { paginaFaceta } = await import("@/lib/agentes/facetas");
    const { FILTROS_VACIOS } = await import("@/lib/agentes/filtros");
    const id = await entidadDeCodigoHist(codigo, fecha);
    if (id === null) return null;
    const p = await paginaFaceta(
      {
        tipo: { clave: "entidad", facetas: [{ clave: "ficha", tipo: "ficha", rol: null, label: "", descripcion: "", orden: 0 }] },
        urnCanonico: `entidad:id:${id}`,
        pk: id,
      } as never,
      "ficha",
      FILTROS_VACIOS,
      { fecha },
    );
    return p.filas.length > 0 ? { id, ...Object.fromEntries(p.filas.map((f) => [f.campo, f.valor])) } : null;
  }

  it("la ficha y el explorador de una entidad de OHM siguen resolviendo por todas sus grafías", async () => {
    const { sql } = await import("@/lib/db");
    const { entidadDeCodigoHist } = await import("@/lib/dominios/historico/servidor/polity");
    const { paginaFaceta } = await import("@/lib/agentes/facetas");
    const { FILTROS_VACIOS } = await import("@/lib/agentes/filtros");
    const esp = await cabeceraHist("ESP", "1938-07-01");
    expect(esp?.id).toBeDefined();
    expect(await entidadDeCodigoHist("ESP", "1938-07-01")).toBe(esp?.id);
    expect((await cabeceraHist(`entidad:id:${esp?.id}`, "1938-07-01"))?.alpha3).toBe("ESP");
    if (typeof esp?.qid === "string") expect((await cabeceraHist(esp.qid, "1938-07-01"))?.alpha3).toBe("ESP");
    // Una polity fundida sigue llevando a la superviviente, por su redirección.
    const [fundida] = await sql<{ entity_id: string }[]>`
      SELECT c.entity_id::text FROM hist.v_entity_code c
        JOIN hist.v_polity p ON p.entity_id = c.entity_id
       WHERE c.scheme = 'superseded_by' LIMIT 1`;
    if (fundida) expect(await cabeceraHist(`hist_polity:${fundida.entity_id}`, null)).not.toBeNull();
    // La cronología corre: su SQL une tres lecturas filtradas.
    const pagina = await paginaFaceta(
      {
        tipo: { clave: "entidad", facetas: [{ clave: "cronologia", tipo: "cronologia", rol: "sujeto", label: "", descripcion: "", orden: 1 }] },
        urnCanonico: `entidad:id:${esp?.id}`,
        pk: esp?.id,
      } as never,
      "cronologia",
      FILTROS_VACIOS,
    );
    expect(Array.isArray(pagina.filas)).toBe(true);
  }, 60_000);

  it("los lectores de OHM no ven nada de las otras fuentes", async () => {
    const { sql } = await import("@/lib/db");
    const { entidadDeCodigoHist } = await import("@/lib/dominios/historico/servidor/polity");
    // Una unidad de Cliopatria no abre ficha por su uuid: la ficha es de OHM.
    const [u] = await sql<{ entity_id: string }[]>`
      SELECT p.entity_id::text FROM hist.v_polity_interp p WHERE p.interpretacion = 'cliopatria' LIMIT 1`;
    expect(await entidadDeCodigoHist(`hist_polity:${u.entity_id}`, null)).toBeNull();
    // Ninguna polity ajena tiene entidad: el sitemap, la lista y el SEO salen de `geo.entidad`.
    const [{ n }] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM geo.entidad_codigo k
        JOIN hist.v_polity_interp p ON p.entity_id::text = k.codigo
       WHERE k.esquema = 'hist_polity' AND p.interpretacion <> 'estandar'`;
    expect(n).toBe(0);
    const [{ m }] = await sql<{ m: number }[]>`
      SELECT count(*)::int AS m FROM geo.entidad_frontera f
        JOIN hist.v_shape_interp s ON s.id::text = f.origen_id::text
       WHERE f.origen_modelo = 'hist.territory_shape' AND s.interpretacion <> 'estandar'`;
    expect(m).toBe(0);
    const ficha = await cabeceraHist("ESP", "1938-07-01");
    expect(ficha?.alpha3).toBe("ESP");
    expect((ficha?.fuentes as string[]).join(" ")).not.toMatch(/Cliopatria|CShapes|Historical Basemaps|ChronoAtlas/);
  }, 60_000);
});
