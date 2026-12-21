// @vitest-environment node
//
// Lo que el cliente da por hecho de los niveles SERVIDOS (fase 3, C2b) contra una BD real. OPT-IN:
// `DATABASE_URL_NIVELES_TEST=postgres://…` (sin ella, se salta). Solo lee; con el rol de la web
// (`app_web`) basta:
//
//   docker run --rm --user 1001:1001 --network datamaps_net -e HOME=/tmp \
//     --env-file <repo>/.env --env-file <repo>/.env.web-prod \
//     -v <checkout>:/repo -w /repo/web node:22-alpine \
//     sh -c 'DATABASE_URL_NIVELES_TEST="$DATABASE_URL" node_modules/.bin/vitest run lib/__tests__/nivelesServidosBd.test.ts'
//
// Fija, con los datos de la BD del PC (migraciones 167-173):
//   - la regla del código y el esquema de `/api/ubicaciones` (S2): países → ISO-3; las divisiones de
//     Francia y EE. UU., en CGAZ y en Natural Earth → el id de `world.admin_area`
//     (`world_admin_area`), que depende de la cartografía y por eso el cliente lee la CLAVE; España
//     en el IGN → INE;
//   - los niveles que la jerarquía cuelga bajo un país: claves = profundidad, con su nivel del dato,
//     tantos como sirve la cartografía (Francia: cinco en CGAZ, uno en Natural Earth);
//   - que el país se pide por `pais:FRA` (`nivel:codigo`, el token del cliente hasta C3) y es la
//     misma ubicación que `iso_3166_1_alpha3:FRA`, y que sus hijas cuelgan de él;
//   - que solo se sirven las etiquetas de nivel curadas (filas de `geo.nivel_local` sin fuente);
//   - que el dato de una división casa con su polígono por la entidad: la `entidad_id` de cada fila
//     de `/api/indicadores` con `entidad=1` es la clave de su unidad en CGAZ y en Natural Earth (la
//     canónica, 171), y la procedencia se encuentra por esa clave;
//   - que el explorador abre un país por su clave (`id:N`, C3) en el nivel de los países, también uno
//     con ISO-2 (el diccionario da antes su par de la nación) y España, y una división con el país
//     del camino por su clave;
//   - que el explorador lee las etiquetas de nivel curadas (C12a) y que cada nivel sirve el esquema
//     del código de sus unidades.

import { afterAll, describe, expect, it, vi } from "vitest";

const urlBd = process.env.DATABASE_URL_NIVELES_TEST;

vi.mock("@/lib/db", async (importOriginal) => {
  if (process.env.DATABASE_URL_NIVELES_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_NIVELES_TEST;
  return importOriginal();
});

import { sql } from "@/lib/db";
import { getProcedenciaObservacion } from "@/lib/queries";
import { servirIndicadores } from "@/lib/datos/adaptadorIndicadores";
import { leerGeometriaGeneral } from "@/lib/territorios/geometria";
import { leerUbicaciones, type RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import { fichaAgente } from "@/lib/agentes/ficha";
import { paginaFaceta } from "@/lib/agentes/facetas";
import { listarAgentes } from "@/lib/agentes/lista";
import { getTipo, resolverUrn } from "@/lib/agentes/registro";
import { FILTROS_VACIOS } from "@/lib/agentes/filtros";

async function ubicaciones(ambito: string | null, cartografia: string | null, nivel: number | null = null): Promise<RespuestaUbicaciones> {
  const r = await leerUbicaciones({ ambito, padre: null, cartografia, fecha: null, nivel, locale: "es", q: null });
  if (!r.ok) throw new Error(`${r.estado} ${r.error}: ${r.mensaje}`);
  return r.respuesta;
}

describe.skipIf(!urlBd)("niveles servidos · BD real", { timeout: 180_000 }, () => {
  afterAll(async () => {
    await sql.end();
  });

  it("regla del código: países ISO-3; divisiones de Francia y EE. UU. (CGAZ y NE), el id de world.admin_area; España, INE", async () => {
    const mundo = await ubicaciones(null, "geoboundaries_cgaz", 0);
    const paises = mundo.ubicaciones.filter((u) => u.codigo !== null);
    expect(paises.length).toBeGreaterThan(190);
    expect(paises.every((u) => u.esquema === "iso_3166_1_alpha3" && /^[A-Z]{3}$/.test(u.codigo!))).toBe(true);
    for (const cartografia of ["geoboundaries_cgaz", "natural_earth"]) {
      for (const pais of ["pais:FRA", "pais:USA"]) {
        const r = await ubicaciones(pais, cartografia, 1);
        expect(r.ubicaciones.length, `${pais} ${cartografia}`).toBeGreaterThan(10);
        expect(r.ubicaciones.every((u) => u.esquema === "world_admin_area" && /^\d+$/.test(u.codigo ?? "")), `${pais} ${cartografia}`).toBe(true);
        // La identidad es la CLAVE: el código es de la cartografía.
        expect(r.ubicaciones.every((u) => /^id:\d+$/.test(u.clave))).toBe(true);
      }
    }
    const espana = await ubicaciones("pais:ESP", null, 2);
    expect(espana.cartografia.id).toBe("ign_es");
    expect(espana.ubicaciones.every((u) => u.esquema === "ine_provincia" && /^\d{2}$/.test(u.codigo ?? ""))).toBe(true);
  });

  it("la jerarquía del cliente (fase 3, C9b y C9c): en UNA petición, el mundo con sus países (clave y padre) y los ámbitos con cartografía propia con su raíz y su segundo nivel dentro", async () => {
    const r = await leerUbicaciones({ ambito: null, padre: null, cartografia: null, fecha: null, nivel: 0, locale: "es", q: null, campos: ["padre"], propios: 2 });
    if (!r.ok) throw new Error(r.mensaje);
    const mundo = r.respuesta;
    const espana = await ubicaciones("pais:ESP", null);
    expect(mundo.ambitosPropios?.map(({ clave, cartografia }) => ({ clave, cartografia }))).toEqual([
      { clave: espana.ambito?.clave, cartografia: "ign_es" },
    ]);
    // Lo de dentro es lo que sirven sus rutas (el cliente lo guarda con su clave): la raíz, y su
    // segundo nivel sin `lang`.
    const [propio] = mundo.ambitosPropios!;
    expect(propio.respuestas?.ambito).toEqual(espana);
    expect(propio.respuestas?.porNivel).toEqual({ "2": await ubicaciones(espana.ambito!.clave, null, 2) });
    expect(espana.niveles.map((n) => n.nivelDato)).toEqual(["ccaa", "provincia", "municipio", "seccion"]);
    // Cada país con su clave y su padre en el esqueleto (las aristas), y nada más.
    expect(mundo.ubicaciones.filter((u) => u.padre !== null).length).toBeGreaterThan(240);
    expect(mundo.ubicaciones.every((u) => Object.keys(u).sort().join() === "clave,padre")).toBe(true);
    // Sin `propios`, ni la lista; con un ámbito, tampoco.
    expect((await ubicaciones(null, null, 0)).ambitosPropios).toBeUndefined();
    expect(espana.ambitosPropios).toBeUndefined();
  });

  it("los niveles bajo Francia: cinco en CGAZ y uno en Natural Earth, con su nivel del dato; el país es `pais:FRA`", async () => {
    const cgaz = await ubicaciones("pais:FRA", "geoboundaries_cgaz");
    expect(cgaz.ambito).toMatchObject({ codigo: "FRA", esquema: "iso_3166_1_alpha3", profundidad: 0 });
    expect(cgaz.niveles.map((n) => [n.clave, n.nivelDato])).toEqual([
      ["1", "adm1"], ["2", "adm2"], ["3", "adm3"], ["4", "adm4"], ["5", "adm5"],
    ]);
    expect(cgaz.niveles.find((n) => n.clave === "1")).toMatchObject({ etiqueta: "Región", etiquetaPlural: "Regiones", nUnidades: 13 });
    const ne = await ubicaciones("pais:FRA", "natural_earth");
    expect(ne.niveles.map((n) => n.clave)).toEqual(["1"]);
    expect(ne.niveles[0].nUnidades).toBeGreaterThan(90);
    // El mismo país por su esquema: la misma clave.
    expect((await ubicaciones("iso_3166_1_alpha3:FRA", "geoboundaries_cgaz")).ambito?.clave).toBe(cgaz.ambito?.clave);
  });

  it("solo las etiquetas curadas (`geo.nivel_local.fuente_id = ''`): las de una fuente salen null", async () => {
    const etiquetas = async (ambito: string, lang: "es" | "en" = "es") => {
      const r = await leerUbicaciones({ ambito, padre: null, cartografia: "geoboundaries_cgaz", fecha: null, nivel: null, locale: lang, q: null });
      if (!r.ok) throw new Error(r.mensaje);
      return r.respuesta.niveles.map((n) => [n.clave, n.etiqueta, n.etiquetaPlural]);
    };
    // Francia: región y departamento curados; «Arrondissement» (igual en plural) y la lista de
    // 88 caracteres de las comunas son de geoBoundaries: genéricas en el cliente.
    expect(await etiquetas("pais:FRA")).toEqual([
      ["1", "Región", "Regiones"],
      ["2", "Departamento", "Departamentos"],
      ["3", null, null],
      ["4", null, null],
      ["5", null, null],
    ]);
    // Ninguna «gbOpen» ni tipo en inglés de una fuente, en ningún país de los que se vieron.
    for (const pais of ["pais:MEX", "pais:PRT", "pais:PER", "pais:PRY", "pais:BIH", "pais:IND", "pais:DEU"]) {
      const crudas = (await etiquetas(pais)).filter(([, sing]) => sing !== null);
      expect(crudas, pais).toEqual([]);
    }
    // La de EE. UU. es curada («Estado»): se enseña.
    expect((await etiquetas("pais:USA"))[0]).toEqual(["1", "Estado", "Estados"]);
    // El SQL que lo decide existe en la BD: cuántas de cada clase hay (sin lista de fuentes).
    const [c] = await sql<{ curadas: number; de_fuente: number }[]>`
      SELECT count(*) FILTER (WHERE fuente_id = '' AND label_sing IS NOT NULL)::int AS curadas,
             count(*) FILTER (WHERE fuente_id <> '' AND label_sing IS NOT NULL)::int AS de_fuente
        FROM geo.nivel_local`;
    expect(c.curadas).toBeGreaterThan(0);
    expect(c.de_fuente).toBeGreaterThan(c.curadas);
  });

  it("la geometría de las regiones por `pais:FRA`: cuelgan de Francia y llevan su profundidad", async () => {
    const r = await leerGeometriaGeneral({
      ambito: "pais:FRA", padre: null, cartografia: null, fecha: null, nivel: 1, bbox: null, locale: "es",
    });
    if (!r.ok) throw new Error(r.mensaje);
    const fc = JSON.parse(r.fc) as { features: Array<{ id: number; properties: Record<string, unknown> }> };
    const pais = (await ubicaciones("pais:FRA", null)).ambito!.clave;
    expect(fc.features).toHaveLength(13);
    expect(fc.features.every((f) => f.properties.padre === pais && f.properties.profundidad === 1)).toBe(true);
    expect(fc.features.every((f) => f.properties.clave === `id:${f.id}`)).toBe(true);
  });

  it("el dato de un estado de EE. UU. casa con su polígono por la entidad, en CGAZ y en Natural Earth", async () => {
    // Por la ruta general (fase 4, D3: antes `getObservaciones` de `lib/queries.ts`, fuera).
    const filas = (await servirIndicadores({
      indicador: "poblacion", nivel: "adm1", dimensiones: { normalizacion: "total" }, completar: false, procedencia: false, entidad: true,
    })).items;
    const porEntidad = new Map(filas.filter((o) => o.entidad_id !== undefined).map((o) => [`id:${o.entidad_id}`, o]));
    for (const cartografia of ["geoboundaries_cgaz", "natural_earth"]) {
      const estados = (await ubicaciones("pais:USA", cartografia, 1)).ubicaciones;
      const conDato = estados.filter((u) => porEntidad.has(u.clave));
      // Los 50 estados y el Distrito de Columbia, en las dos cartografías.
      expect(conDato.length, cartografia).toBeGreaterThanOrEqual(51);
      const california = estados.find((u) => u.nombre === "California")!;
      expect(porEntidad.get(california.clave)?.clave).toBe("US-CA");
    }
  });

  it("el explorador abre un país por su clave en el nivel de los países, y una división con el país por su clave (C3)", async () => {
    const claveDe = async (a3: string) => (await ubicaciones(`iso_3166_1_alpha3:${a3}`, null)).ambito!.clave;
    const mapaDe = async (urn: string) => (await fichaAgente(await resolverUrn(urn), FILTROS_VACIOS)).mapa;
    for (const a3 of ["FRA", "ESP", "USA"]) {
      const clave = await claveDe(a3);
      expect(await mapaDe(`entidad:${clave}`), a3).toEqual({ nivel: "pais", codigo: clave });
    }
    // Bretaña: su nivel servido, su clave y el camino desde Francia, por su clave.
    const francia = await claveDe("FRA");
    const bretana = (await ubicaciones(francia, "geoboundaries_cgaz", 1)).ubicaciones!.find((u) => u.nombre === "Bretagne")!;
    expect(await mapaDe(`entidad:${bretana.clave}`)).toEqual({
      nivel: "1",
      codigo: bretana.clave,
      ambito: [{ nivel: "pais", codigo: francia }],
    });
  });

  it("la procedencia del dato de una división se encuentra por su clave (`id:N`)", async () => {
    const tx = (await ubicaciones("pais:USA", "geoboundaries_cgaz", 1)).ubicaciones.find((u) => u.nombre === "Texas")!;
    const p = await getProcedenciaObservacion("pib", "adm1", tx.clave);
    expect(p?.fuente.sourceId).toBe("bea_regional");
  });

  // Fase 3, C12a (NIV-73, NIV-35): las etiquetas de nivel que lee el explorador son las CURADAS de
  // `geo.nivel_local` (las que la ingesta copió de una fuente salen nulas y se dicen por su
  // profundidad), y `/api/ubicaciones` sirve con cada nivel el esquema del código de sus unidades.
  it("la ficha de Burgos: «Provincia» en el IGN; la cruda de CGAZ («Province»), nula", async () => {
    const f = await fichaAgente(await resolverUrn("entidad:ine_provincia:09"), FILTROS_VACIOS);
    const ign = f.niveles.find((n) => n.fuente_id === "ign_cnig_lineas_limite");
    expect(ign).toMatchObject({ label: "Provincia", label_plur: "Provincias", profundidad: 2 });
    const cgaz = f.niveles.find((n) => n.fuente_id === "geoboundaries_cgaz");
    expect(cgaz).toMatchObject({ label: null, label_plur: null });
    expect(cgaz?.profundidad).toBeGreaterThan(0);
  });

  it("la lista: el nivel de cada entidad por cartografía, con la etiqueta curada o nula", async () => {
    const p = await listarAgentes(await getTipo("entidad"), { ...FILTROS_VACIOS, q: "Burgos" }, { limite: 10 });
    const burgos = p.filas.find((r) => r.urn === "entidad:id:283101");
    expect(burgos?.niveles?.find((n) => n.fuente_id === "ign_cnig_lineas_limite")?.label).toBe("Provincia");
    expect(burgos?.niveles?.find((n) => n.fuente_id === "geoboundaries_cgaz")?.label).toBeNull();
    // El detalle en español, compuesto de lo mismo.
    expect(burgos?.detalle).toMatch(/^División de nivel \d · geoboundaries_cgaz \| Provincia · ign_cnig_lineas_limite/);
  });

  it("las hijas de Francia: su nivel por la etiqueta curada («Región») y su profundidad", async () => {
    const pag = await paginaFaceta(await resolverUrn("entidad:iso_3166_1_alpha3:FRA"), "hijos", { ...FILTROS_VACIOS, fuente: "geoboundaries_cgaz" }, { limite: 50 });
    const conNivel = pag.filas.filter((r) => r.nivel !== null);
    expect(conNivel.length).toBeGreaterThan(0);
    expect(new Set(conNivel.map((r) => r.nivel))).toEqual(new Set(["Región"]));
    for (const r of pag.filas) expect(typeof r.nivel_profundidad).toBe("number");
  });

  it("los niveles de España sirven el esquema del código de sus unidades (el de su nivel del dato)", async () => {
    const esp = await ubicaciones("iso_3166_1_alpha3:ESP", null);
    const esquema = (p: number) => esp.niveles.find((n) => n.clave === String(p))?.esquema;
    expect([1, 2, 3, 4].map(esquema)).toEqual(["ine_ccaa", "ine_provincia", "ine_municipio", "ine_seccion"]);
  });
});
