// @vitest-environment node
//
// La búsqueda de ubicaciones (`/api/ubicaciones?q=`, fase 3, S8; la del buscador desde C12c), las
// relaciones por `geo.entidad` y el resolutor del explorador, contra una BD real, OPT-IN:
// `DATABASE_URL_BUSQUEDA_TEST=postgres://…` (sin ella, se salta). Solo lee:
//   - en España, búsqueda a búsqueda, las mismas ubicaciones y en el mismo orden que la consulta vieja
//     del buscador sobre las tablas por nivel (copiada aquí tal cual), con tildes y sin ellas, por
//     código y con el tope;
//   - la búsqueda general (sin ámbito): España por su cartografía antes que el mundo, sin repetir, sin
//     ids internos por código, por la entidad canónica y con la etiqueta de cada nivel;
//   - `/api/ubicaciones?q=` encuentra por nombre y por código, ordena, da el camino de antepasados
//     con sus códigos, se ciñe a un nivel y busca en inglés por el nombre traducido;
//   - el mundo sin ámbito busca en los países y su primer nivel, por el índice, en menos de 1 s, y 16
//     búsquedas a la vez (8 en un nivel grande, en la BD con su tope de tiempo) no dan ningún 500;
//   - las relaciones nombran el otro extremo desde `geo.entidad` y su autocompletado da lo mismo que
//     la consulta vieja (copiada aquí): conjunto, orden y tipos;
//   - el resolutor del explorador da la entidad de (nivel, código) como en prod.
//
// Receta en el PC (rol app_web, como prod):
//   docker run --rm --user 1001:1001 --network datamaps_net --env-file <repo>/.env \
//     --env-file <repo>/.env.web-prod -e HOME=/tmp -e CI=1 -v <checkout>:/repo -w /repo/web \
//     node:22-alpine sh -c 'DATABASE_URL_BUSQUEDA_TEST="$DATABASE_URL" node_modules/.bin/vitest run \
//     lib/__tests__/busquedaBd.test.ts'

import { afterAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const urlBd = process.env.DATABASE_URL_BUSQUEDA_TEST;

vi.mock("@/lib/db", async (importOriginal) => {
  if (process.env.DATABASE_URL_BUSQUEDA_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_BUSQUEDA_TEST;
  return importOriginal();
});

type Sql = (typeof import("@/lib/db"))["sql"];

/** La consulta de `buscar` en `lib/queries.ts` hasta S8, tal cual (salvo el `sql` que recibe). */
async function buscarAntes(sql: Sql, q: string, limite: number, lang?: "en", clave?: ClavesPorCodigo) {
  const { escaparLike } = await import("@/lib/core/like");
  const DE = "áéíóúüàèìòùâêîôûäëïöñçÁÉÍÓÚÜÀÈÌÒÙÂÊÎÔÛÄËÏÖÑÇ";
  const A = "aeiouuaeiouaeiouaeioncAEIOUUAEIOUAEIOUAEIONC";
  const plegado = (expr: unknown) => sql`translate(lower(${expr as never}), ${DE}, ${A})`;
  const enIngles = lang === "en";
  const rows = await sql<
    { tipo: string; codigo: string; nombre: string; nivel: string | null; provincia: string | null; ccaa: string | null; detalle: string | null }[]
  >`
    WITH consulta AS (
      SELECT ${plegado(q)} AS q, ${plegado(escaparLike(q))} AS patron
    ),
    filas AS (
      SELECT 'ubicacion'::text AS tipo, trim(n.codigo_iso) AS codigo, n.nombre,
             'nacion'::text AS nivel, NULL::text AS provincia, NULL::text AS ccaa,
             ${enIngles ? sql`'Country'` : sql`'País'`}::text AS detalle, 0 AS rango_nivel
        FROM geo.nacion n WHERE n.deleted_at IS NULL
      UNION ALL
      SELECT 'ubicacion', trim(ca.codigo), ca.nombre,
             'ccaa', NULL, trim(ca.codigo), ${enIngles ? sql`'Autonomous community'` : sql`'Comunidad autónoma'`}, 1
        FROM geo.comunidad_autonoma ca WHERE ca.deleted_at IS NULL
         -- Desde la migración 174 de la ingesta, solo las que la cartografía del IGN tiene en su nivel
         -- (la 20, Territorios no asociados, ya no): el buscador lee el árbol de la cartografía.
         AND EXISTS (SELECT 1 FROM geo.entidad_codigo k
                       JOIN geo.ubicacion_nivel u ON u.entidad_id = k.entidad_id
                                                 AND u.cartografia_id = 'ign_es' AND u.vigencia @> current_date
                      WHERE k.esquema = 'ine_ccaa' AND trim(k.codigo) = trim(ca.codigo) AND k.vigencia @> current_date)
      UNION ALL
      SELECT 'ubicacion', trim(p.codigo_ine), p.nombre,
             'provincia', trim(p.codigo_ine), trim(ca.codigo), ${enIngles ? sql`'Province · '` : sql`'Provincia · '`} || ca.nombre, 2
        FROM geo.provincia p
        JOIN geo.comunidad_autonoma ca ON ca.id = p.ca_id
       WHERE p.deleted_at IS NULL
      UNION ALL
      SELECT 'ubicacion', trim(m.codigo_ine), m.nombre,
             'municipio', trim(p.codigo_ine), trim(ca.codigo), ${enIngles ? sql`'Municipality · '` : sql`'Municipio · '`} || p.nombre, 3
        FROM geo.municipio m
        JOIN geo.provincia p ON p.id = m.provincia_id
        JOIN geo.comunidad_autonoma ca ON ca.id = p.ca_id
       WHERE m.deleted_at IS NULL
      UNION ALL
      SELECT 'indicador', i.codigo, i.nombre,
             NULL, NULL, NULL, NULLIF(i.unidad_defecto, ''), 4
        FROM indicadores.indicador i
      ${enIngles
        ? sql`
      UNION ALL
      SELECT 'indicador', i.codigo, tr.texto,
             NULL, NULL, NULL, NULLIF(i.unidad_defecto, ''), 4
        FROM indicadores.indicador i
        JOIN meta.traduccion tr
          ON tr.ambito = 'indicador' AND tr.campo = 'nombre' AND tr.idioma = 'en' AND tr.clave = i.codigo
      UNION ALL
      SELECT 'ubicacion', trim(pa.iso_a3), pa.name_en,
             'pais', NULL, NULL, 'Country', 0
        FROM world.country pa`
        : sql``}
    )
    SELECT f.tipo, f.codigo,
           ${enIngles ? sql`COALESCE(tn.texto, f.nombre)` : sql`f.nombre`} AS nombre,
           f.nivel, f.provincia, f.ccaa,
           ${enIngles ? sql`COALESCE(tu.texto, f.detalle)` : sql`f.detalle`} AS detalle
      FROM filas f
      ${enIngles
        ? sql`
      LEFT JOIN meta.traduccion tn
        ON f.tipo = 'indicador' AND tn.ambito = 'indicador' AND tn.campo = 'nombre'
       AND tn.idioma = 'en' AND tn.clave = f.codigo
      LEFT JOIN meta.traduccion tu
        ON f.tipo = 'indicador' AND tu.ambito = 'unidad' AND tu.campo = 'etiqueta'
       AND tu.idioma = 'en' AND tu.clave = f.detalle`
        : sql``},
           consulta c
     WHERE ${plegado(sql`f.nombre`)} LIKE '%' || c.patron || '%' ESCAPE '\\'
        OR lower(f.codigo) LIKE c.patron || '%' ESCAPE '\\'
     ORDER BY
       (lower(f.codigo) = c.q) DESC,
       (${plegado(sql`f.nombre`)} LIKE c.patron || '%' ESCAPE '\\') DESC,
       f.rango_nivel,
       f.nombre
     LIMIT ${enIngles ? limite * 2 : limite}
  `;
  const vistos = new Set<string>();
  // Las comunidades (C5a) y las provincias (C6a) por su clave antes de quitar repetidas: con su código
  // INE, una comunidad y la provincia de su mismo código (Castilla-La Mancha y Barcelona, `08`) se
  // tomaban por la misma.
  const filas = clave ? conUnidadesPorClave(rows, clave) : rows;
  const unicas = enIngles
    ? filas
        .filter((r) => {
          const clave = `${r.tipo}:${r.codigo}`;
          if (vistos.has(clave)) return false;
          vistos.add(clave);
          return true;
        })
        .slice(0, limite)
    : filas;
  return unicas.map((r) => ({ ...r }));
}

/** La clave de cada comunidad, de cada provincia y de cada municipio por su código INE. */
interface ClavesPorCodigo {
  ccaa: ReadonlyMap<string, string>;
  provincia: ReadonlyMap<string, string>;
  municipio: ReadonlyMap<string, string>;
}

/**
 * Desde la fase 3 el adaptador nombra las comunidades (C5a), las provincias (C6a) y los municipios (C7)
 * por su clave (`id:N`), como el mapa: el código de una comunidad, una provincia o un municipio hallado y los campos
 * `ccaa` y `provincia` de lo que cuelga de ellas. La consulta vieja las da por su código INE; para
 * comparar, se traduce con la BD (`geo.entidad_codigo`, el esquema de cada nivel). Lo demás, tal cual.
 */
async function unidadesPorClave(sql: Sql): Promise<ClavesPorCodigo> {
  const filas = await sql<{ esquema: string; codigo: string; clave: string }[]>`
    SELECT k.esquema, k.codigo, 'id:' || k.entidad_id AS clave
      FROM geo.entidad_codigo k
     WHERE k.esquema IN ('ine_ccaa', 'ine_provincia', 'ine_municipio') AND k.vigencia @> current_date`;
  const de = (esquema: string) => new Map(filas.filter((f) => f.esquema === esquema).map((f) => [f.codigo, f.clave]));
  return { ccaa: de("ine_ccaa"), provincia: de("ine_provincia"), municipio: de("ine_municipio") };
}
function conUnidadesPorClave<T extends { nivel: string | null; codigo: string; ccaa?: string | null; provincia?: string | null }>(
  filas: T[],
  clave: ClavesPorCodigo,
): T[] {
  return filas.map((f) => {
    const porClave =
      f.nivel === "ccaa"
        ? clave.ccaa.get(f.codigo)
        : f.nivel === "provincia"
          ? clave.provincia.get(f.codigo)
          : f.nivel === "municipio"
            ? clave.municipio.get(f.codigo)
            : undefined;
    return {
      ...f,
      ...(porClave ? { codigo: porClave } : {}),
      ...(f.provincia ? { provincia: clave.provincia.get(f.provincia) ?? f.provincia } : {}),
      ...(f.ccaa ? { ccaa: clave.ccaa.get(f.ccaa) ?? f.ccaa } : {}),
      // Lo que se enseña de una comunidad, una provincia o un municipio por su clave: su código INE (C5a, ronda 1).
      ...(porClave ? { codigoMostrar: f.codigo } : {}),
    };
  });
}

/**
 * La consulta vieja no fija el orden de dos filas que empatan en todo (dos municipios homónimos):
 * el adaptador los ordena por código. Para comparar, los empates de la vieja se reordenan igual.
 */
function conEmpatesPorCodigo<T extends { tipo: string; nombre: string; nivel: string | null; codigo: string }>(filas: T[]): T[] {
  const out = [...filas];
  for (let i = 0; i < out.length; i++) {
    let j = i;
    while (j + 1 < out.length && out[j + 1].tipo === out[i].tipo && out[j + 1].nombre === out[i].nombre && out[j + 1].nivel === out[i].nivel) j++;
    if (j > i) {
      const tramo = out.slice(i, j + 1).sort((a, b) => (a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0));
      out.splice(i, tramo.length, ...tramo);
      i = j;
    }
  }
  return out;
}

const BUSQUEDAS = [
  "madrid", "san", "valencia", "Sevilla", "parís", "paris", "york", "Ávila", "avila", "coruna", "coruña",
  "28", "09059", "españa", "espana", "la", "de", "villa", "castilla", "león", "toledo", "08", "01", "%%",
  "__", "o'", "a coruña", "río", "pob", "pib", "paro", "ES", "es", "ESP", "france", "spain", "islands",
  "united", "population", "logrono", "lérida", "álava", "illes", "ceuta", "são", "méxico", "côte", "saint",
  "san sebastián", "donostia", "zz",
];

describe.skipIf(!urlBd)("búsqueda de ubicaciones · BD real", { timeout: 300_000 }, () => {
  afterAll(async () => {
    const { sql } = await import("@/lib/db");
    await sql.end();
  });

  it("España da las mismas ubicaciones y en el mismo orden que la consulta vieja", async () => {
    const { sql } = await import("@/lib/db");
    const { GET } = await import("@/app/api/ubicaciones/route");
    const clave = await unidadesPorClave(sql);
    const [{ espana }] = await sql<{ espana: string }[]>`
      SELECT 'id:' || entidad_id AS espana FROM geo.entidad_codigo
       WHERE esquema = 'iso_3166_1_alpha3' AND codigo = 'ESP' AND vigencia @> current_date LIMIT 1`;
    const distintas: string[] = [];
    for (const q of BUSQUEDAS) {
      for (const limite of [20, 50]) {
        // La vieja con holgura, sin los indicadores (los busca el cliente, en su catálogo), y su tope.
        const viejas = conEmpatesPorCodigo(await buscarAntes(sql, q, 400, undefined, clave))
          .filter((r) => r.tipo === "ubicacion")
          .slice(0, limite)
          .map((r) => (r.nivel === "nacion" ? espana : r.codigo));
        const r = await GET(new NextRequest(`http://x/api/ubicaciones?ambito=iso_3166_1_alpha3:ESP&q=${encodeURIComponent(q)}&limite=${limite}`));
        const ahora = r.status === 200 ? ((await r.json()).ubicaciones as { clave: string }[]).map((u) => u.clave) : [`HTTP ${r.status}`];
        if (JSON.stringify(ahora) !== JSON.stringify(viejas)) distintas.push(`${q} ${limite}\n  antes ${viejas.join(",")}\n  ahora ${ahora.join(",")}`);
      }
    }
    expect(distintas).toEqual([]);
  });

  it("la búsqueda general (sin ámbito): España por su cartografía y el mundo, sin repetir ni ids internos", async () => {
    const { GET } = await import("@/app/api/ubicaciones/route");
    const pedir = async (qs: string) => {
      const r = await GET(new NextRequest(`http://x/api/ubicaciones?${qs}`));
      expect(r.status).toBe(200);
      return (await r.json()).ubicaciones as Array<{
        clave: string; nombre: string; codigo: string | null; profundidad: number; padre: string | null;
        etiqueta: string | null; exacto: boolean; prefijo: boolean; camino: { clave: string; nombre: string }[];
      }>;
    };
    // «madrid»: lo de España, como antes (provincia, municipio…), sin la comunidad dos veces.
    let u = await pedir("q=madrid");
    expect(u.slice(0, 2).map((x) => [x.nombre, x.codigo, x.etiqueta])).toEqual([["Madrid", "28", "Provincia"], ["Madrid", "28079", "Municipio"]]);
    expect(u.filter((x) => x.nombre === "Comunidad de Madrid")).toHaveLength(1);
    expect(new Set(u.map((x) => x.clave)).size).toBe(u.length);
    // «28»: la provincia exacta y luego sus municipios; ninguna división del mundo por su id interno.
    u = await pedir("q=28");
    expect(u[0]).toMatchObject({ nombre: "Madrid", codigo: "28", exacto: true });
    for (const x of u) expect(x.codigo?.startsWith("28")).toBe(true);
    expect(u.every((x) => x.profundidad >= 2)).toBe(true);
    // Un país, una región de Francia y un estado de EE. UU., con su etiqueta y su camino.
    u = await pedir("q=francia");
    expect(u[0]).toMatchObject({ nombre: "Francia", codigo: "FRA", profundidad: 0, etiqueta: "País" });
    u = await pedir("q=bretagne");
    expect(u[0]).toMatchObject({ nombre: "Bretagne", profundidad: 1, etiqueta: "Región" });
    expect(u[0].camino.at(-1)?.nombre).toBe("Francia");
    // California, por su entidad canónica (la de Natural Earth, S2b), como el listado de EE. UU.
    u = await pedir("q=california");
    const ca = u.find((x) => x.nombre === "California")!;
    const [{ canonica }] = await (await import("@/lib/db")).sql<{ canonica: string }[]>`
      SELECT 'id:' || coalesce((to_jsonb(e)->>'canonica_id')::bigint, e.id) AS canonica
        FROM geo.entidad e JOIN geo.entidad_codigo k ON k.entidad_id = e.id
       WHERE k.esquema = 'iso_3166_2' AND k.codigo = 'US-CA' LIMIT 1`;
    expect(ca.clave).toBe(canonica);
    expect(ca.etiqueta).toBe("Estado");
    const usa = await (await GET(new NextRequest("http://x/api/ubicaciones?ambito=iso_3166_1_alpha3:USA"))).json();
    expect(usa.ubicaciones.map((x: { clave: string }) => x.clave)).toContain(ca.clave);
    // En inglés, el nombre y la etiqueta traducidos.
    u = await pedir("q=spain&lang=en");
    expect(u[0]).toMatchObject({ nombre: "Spain", codigo: "ESP" });
    // Nada: lista vacía.
    expect(await pedir("q=zzqx")).toEqual([]);
  });

  it("/api/ubicaciones?q=: nombre y código, orden, camino con códigos, nivel y tope", async () => {
    const { GET } = await import("@/app/api/ubicaciones/route");
    const pedir = async (qs: string) => {
      const r = await GET(new NextRequest(`http://x/api/ubicaciones?${qs}`));
      expect(r.status).toBe(200);
      return r.json();
    };
    let j = await pedir("ambito=iso_3166_1_alpha3:ESP&q=madrid");
    expect(j.ambito.codigo).toBe("ESP");
    expect(j.cartografia.id).toBe("ign_es");
    // Lo que empieza por «madrid» primero, de arriba abajo: la provincia y luego el municipio.
    const [prov, muni] = j.ubicaciones;
    expect([prov.nombre, prov.codigo, prov.esquema, prov.profundidad]).toEqual(["Madrid", "28", "ine_provincia", 2]);
    expect([muni.nombre, muni.codigo, muni.esquema, muni.profundidad]).toEqual(["Madrid", "28079", "ine_municipio", 3]);
    // El camino, del ámbito al padre, con el código de cada nivel.
    expect(muni.camino.map((a: { codigo: string; profundidad: number }) => [a.codigo, a.profundidad])).toEqual([
      ["ESP", 0],
      ["13", 1],
      ["28", 2],
    ]);
    expect(muni.padre).toBe(muni.camino.at(-1).clave);
    // Sin nivel, España hasta los municipios (las secciones no caben en el tope): lo que empieza por
    // «madrid» primero y luego lo que lo contiene, la comunidad antes que los municipios.
    expect(j.ubicaciones.every((u: { profundidad: number }) => u.profundidad <= 3)).toBe(true);
    const nombres = j.ubicaciones.map((u: { nombre: string }) => u.nombre);
    expect(nombres.indexOf("Comunidad de Madrid")).toBeGreaterThan(nombres.lastIndexOf("Madridejos"));
    j = await pedir("ambito=iso_3166_1_alpha3:ESP&q=madrid&nivel=1");
    expect(j.ubicaciones.map((u: { nombre: string }) => u.nombre)).toEqual(["Comunidad de Madrid"]);
    // Por código, exacto primero; y ceñida a un nivel.
    j = await pedir("ambito=iso_3166_1_alpha3:ESP&q=28&nivel=2");
    expect(j.ubicaciones.map((u: { codigo: string }) => u.codigo)).toEqual(["28"]);
    j = await pedir("ambito=iso_3166_1_alpha3:ESP&q=28079");
    expect(j.ubicaciones[0]).toMatchObject({ nombre: "Madrid", codigo: "28079" });

    // Bajo un padre: solo lo suyo, y el camino empieza en él.
    j = await pedir("ambito=iso_3166_1_alpha3:ESP&padre=ine_provincia:28&q=madrid&limite=50");
    expect(j.ubicaciones.length).toBeGreaterThan(3);
    for (const u of j.ubicaciones) expect(u.codigo.startsWith("28")).toBe(true);
    expect(j.ubicaciones.find((u: { codigo: string }) => u.codigo === "28079").camino.map((a: { codigo: string }) => a.codigo)).toEqual(["28"]);

    // El tope.
    j = await pedir("ambito=iso_3166_1_alpha3:ESP&q=san&limite=3");
    expect(j.ubicaciones).toHaveLength(3);

    // Las secciones (un nivel por encima del tope), en la BD: con cuatro letras, sí; con menos, 400.
    j = await pedir("ambito=iso_3166_1_alpha3:ESP&q=ajalvir&nivel=4");
    expect(j.ubicaciones.length).toBeGreaterThan(0);
    for (const u of j.ubicaciones) expect(u.profundidad).toBe(4);
    const corta = await GET(new NextRequest("http://x/api/ubicaciones?ambito=iso_3166_1_alpha3:ESP&q=aja&nivel=4"));
    expect(corta.status).toBe(400);

    // El mundo, en inglés por el nombre traducido.
    j = await pedir("q=spain&nivel=0&lang=en");
    expect(j.ubicaciones[0]).toMatchObject({ nombre: "Spain", codigo: "ESP", esquema: "iso_3166_1_alpha3" });
    expect(j.ubicaciones[0].camino.length).toBe(2);
    j = await pedir("q=alemania&nivel=0&lang=en");
    expect(j.ubicaciones).toEqual([]);
    j = await pedir("q=alemania&nivel=0");
    expect(j.ubicaciones[0]).toMatchObject({ nombre: "Alemania", codigo: "DEU" });
  });

  it("sin ámbito: el mundo (los países y su primer nivel) y España, por el índice, deprisa; 8 a la vez sin agotar el pool", async () => {
    const { GET } = await import("@/app/api/ubicaciones/route");
    const { olvidarIndices } = await import("@/lib/territorios/indiceBusqueda");
    const pedir = async (qs: string) => {
      const t0 = performance.now();
      const r = await GET(new NextRequest(`http://x/api/ubicaciones?${qs}`));
      return { estado: r.status, j: r.status === 200 ? await r.json() : null, ms: performance.now() - t0 };
    };
    olvidarIndices();
    const tiempos: string[] = [];
    const primera = await pedir("q=san");
    tiempos.push(`mundo san (construye el índice): ${primera.ms.toFixed(0)} ms`);
    expect(primera.estado).toBe(200);
    for (const q of ["san", "lima", "sant", "la"]) {
      const r = await pedir(`q=${q}`);
      tiempos.push(`mundo ${q}: ${r.ms.toFixed(0)} ms`);
      expect(r.estado).toBe(200);
      expect(r.ms).toBeLessThan(1000);
      // El mundo hasta su primer nivel; España (cartografía propia, C12c), hasta los municipios.
      for (const u of r.j.ubicaciones) expect(u.profundidad).toBeLessThanOrEqual(3);
    }
    // 8 a la vez en el mundo y 8 en un nivel grande (en la BD): 200, 400 o 503, nunca un 500.
    const t0 = performance.now();
    const juntas = await Promise.all([
      ...["san", "lima", "sant", "rio", "york", "berlin", "paris", "madrid"].map((q) => pedir(`q=${q}`)),
      ...["lima", "sant", "berlin", "york", "saint", "villa", "nueva", "porto"].map((q) => pedir(`q=${q}&nivel=2`)),
    ]);
    tiempos.push(`16 a la vez: ${(performance.now() - t0).toFixed(0)} ms; estados ${juntas.map((r) => r.estado).join(",")}`);
    for (const r of juntas) expect([200, 503]).toContain(r.estado);
    expect(juntas.slice(0, 8).every((r) => r.estado === 200)).toBe(true);
    console.log(tiempos.join("\n"));
  });

  it("relaciones: el autocompletado da lo mismo que la consulta vieja (conjunto, orden y tipos)", async () => {
    const { sql } = await import("@/lib/db");
    const { patronContiene } = await import("@/lib/core/like");
    const r = await import("@/lib/ingesta/queries/relaciones");
    /** La consulta de `buscarEntidades` hasta S8, tal cual. */
    const antes = async (termino: string, tipo?: string) =>
      (
        await sql<{ entity_id: string; nombre: string; tipo: string }[]>`
          SELECT entity_id, nombre, tipo FROM (
            SELECT entity_id, nombre, 'municipio' AS tipo FROM geo.municipio WHERE deleted_at IS NULL
            UNION ALL SELECT entity_id, nombre, 'provincia' FROM geo.provincia WHERE deleted_at IS NULL
            UNION ALL SELECT entity_id, nombre, 'ccaa' FROM geo.comunidad_autonoma WHERE deleted_at IS NULL
            UNION ALL SELECT entity_id, nombre, 'partido' FROM elections.partido WHERE deleted_at IS NULL
            UNION ALL SELECT entity_id, denominacion, 'eleccion' FROM elections.eleccion WHERE deleted_at IS NULL
            UNION ALL SELECT r.entity_id, coalesce(r.clave_natural, o.label_sing), o.clave
                        FROM meta.registro r JOIN meta.objeto o ON o.id = r.objeto_id
                       WHERE r.deleted_at IS NULL
          ) t
           WHERE nombre ILIKE ${patronContiene(termino)} ESCAPE '\\'
             AND (${tipo ?? null}::text IS NULL OR tipo = ${tipo ?? null})
           ORDER BY nombre
           LIMIT 20`
      ).map((x) => ({ entity_id: String(x.entity_id), nombre: x.nombre, tipo: x.tipo }));
    // La vieja no desempataba dos nombres iguales: los empates, por (tipo, entidad) en las dos.
    const empates = (filas: { entity_id: string; nombre: string; tipo: string }[]) => {
      const out = [...filas];
      for (let i = 0; i < out.length; ) {
        let j = i;
        while (j + 1 < out.length && out[j + 1].nombre === out[i].nombre) j++;
        const tramo = out
          .slice(i, j + 1)
          .sort((a, b) => a.tipo.localeCompare(b.tipo) || a.entity_id.localeCompare(b.entity_id));
        out.splice(i, tramo.length, ...tramo);
        i = j + 1;
      }
      return out;
    };
    const tiempos: string[] = [];
    for (const [termino, tipo] of [
      ["madrid"], ["valencia"], ["sevilla"], ["barcelona"], ["sev"], ["Ávila"], ["la"], ["ma"], ["madrid", "ccaa"],
      ["madrid", "municipio"], ["san", "provincia"],
    ] as [string, string?][]) {
      const t0 = performance.now();
      const ahora = await r.buscarEntidades(termino, tipo);
      tiempos.push(`${termino}${tipo ? `/${tipo}` : ""}: ${(performance.now() - t0).toFixed(1)} ms`);
      expect(empates(ahora), `${termino} ${tipo ?? ""}`).toEqual(empates(await antes(termino, tipo)));
    }
    console.log(tiempos.join("\n"));
    // Con dos letras, milisegundos (el índice ya está construido).
    const t0 = performance.now();
    await r.buscarEntidades("se");
    expect(performance.now() - t0).toBeLessThan(200);
  });

  it("relaciones: el nombre del otro extremo sale de geo.entidad", async () => {
    const { sql } = await import("@/lib/db");
    const r = await import("@/lib/ingesta/queries/relaciones");
    // Una relación con un territorio (la pertenencia de un municipio a su provincia).
    const [arista] = await sql<{ desde: string; hasta: string; nombre: string }[]>`
      SELECT r.from_entity_id::text AS desde, r.to_entity_id::text AS hasta, p.nombre
        FROM relationships r JOIN geo.provincia p ON p.entity_id = r.to_entity_id
       WHERE r.rel_type = 'belongs_to'
       LIMIT 1`;
    if (arista) {
      const rels = await r.listarDeEntidad(arista.desde);
      expect(rels.find((x) => x.otro_id === arista.hasta)?.otro_nombre).toBe(arista.nombre);
    }
    const hallados = await r.buscarEntidades("Comunidad de Madrid");
    expect(hallados).toContainEqual(expect.objectContaining({ nombre: "Comunidad de Madrid", tipo: "ccaa" }));
  });

  it("el resolutor del explorador: la entidad de (nivel, código) por la clave", async () => {
    const { sql } = await import("@/lib/db");
    const { GET } = await import("@/app/api/agentes/resolver/route");
    const urn = async (qs: string) => {
      const res = await GET(new NextRequest(`http://x/api/agentes/resolver?${qs}`));
      return res.status === 200 ? ((await res.json()) as { urn: string }).urn : res.status;
    };
    const id = async (token: string) =>
      (await sql<{ id: number }[]>`SELECT geo.ubicacion_de(${token}) AS id`)[0].id;
    expect(await urn("nivel=municipio&codigo=28079")).toBe(`entidad:id:${await id("ine_municipio:28079")}`);
    expect(await urn("nivel=pais&codigo=ESP")).toBe(`entidad:id:${await id("iso_3166_1_alpha3:ESP")}`);
    expect(await urn("nivel=provincia&codigo=28")).toBe(`entidad:id:${await id("ine_provincia:28")}`);
    expect(await urn(`nivel=pais&codigo=entidad:id:${await id("iso_3166_1_alpha3:FRA")}`)).toBe(
      `entidad:id:${await id("iso_3166_1_alpha3:FRA")}`,
    );
    expect(await urn("nivel=municipio&codigo=99999")).toBe(404);
    // Por su entidad (`id:N`, las de los niveles servidos): esa entidad si existe; si no, 404.
    const fra = await id("iso_3166_1_alpha3:FRA");
    expect(await urn(`nivel=1&codigo=id:${fra}`)).toBe(`entidad:id:${fra}`);
    expect(await urn("nivel=1&codigo=id:999999999")).toBe(404);
    // Como en prod: un nivel que no es del catálogo, o un ISO-3 fuera del nivel de los países, no resuelve.
    for (const qs of [
      "nivel=foo&codigo=ESP",
      "nivel=municipio&codigo=ESP",
      "nivel=id&codigo=281531",
      "nivel=wikidata&codigo=Q100",
      "nivel=iso_3166_1_alpha3&codigo=ESP",
    ]) {
      expect(await urn(qs), qs).toBe(404);
    }
  });
});
