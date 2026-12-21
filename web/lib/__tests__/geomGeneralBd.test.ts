// @vitest-environment node
//
// La geometría general (`/api/geom` por el camino general, fase 3, S3) y la regla del código de
// `/api/ubicaciones` (S2) contra una BD real. OPT-IN: `DATABASE_URL_GEOMETRIA_TEST=postgres://…`
// (sin ella, se salta). Solo lee; con el rol de la web (`app_web`) basta. Los tests de siempre
// doblan `sql` (`geomGeneralRuta.test.ts`, `ubicacionesRuta.test.ts`): esto es lo único que mira
// el SQL de verdad.
//
//   docker run --rm --user 1001:1001 --network datamaps_net -e HOME=/tmp \
//     --env-file <repo>/.env --env-file <repo>/.env.web-prod \
//     -v <checkout>:/repo -w /repo/web node:22-alpine \
//     sh -c 'DATABASE_URL_GEOMETRIA_TEST="$DATABASE_URL" node_modules/.bin/vitest run lib/__tests__/geomGeneralBd.test.ts'
//
// Fija, con los datos de la BD del PC tras la 170 (2026-11-11; las comunidades, tras la 174, 2026-11-17):
//   - la regla del código (S2, paso 1: el esquema del nivel del dato): países → ISO-3; Francia y
//     EE. UU. en CGAZ → el id de `world.admin_area` (`world_admin_area`); España en el IGN → INE;
//   - que cada feature lleva lo mismo que la ubicación de `/api/ubicaciones` (clave, nombre,
//     código, esquema, padre, hijos, profundidad);
//   - las lectoras de la 170: la tolerancia exacta del catálogo, el presupuesto, el bbox, una
//     pieza como `Polygon`, y que lo leído es lo mismo que simplificar la frontera en vivo.

import { afterAll, describe, expect, it, vi } from "vitest";

const urlBd = process.env.DATABASE_URL_GEOMETRIA_TEST;

vi.mock("@/lib/db", async (importOriginal) => {
  if (process.env.DATABASE_URL_GEOMETRIA_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_GEOMETRIA_TEST;
  return importOriginal();
});

import { sql } from "@/lib/db";
import { PRESUPUESTO_VERTICES } from "@/lib/core/resolucion";
import { leerGeometriaGeneral, type PeticionGeom } from "@/lib/territorios/geometria";
import { leerUbicaciones, type Ubicacion } from "@/lib/territorios/ubicaciones";

interface Feature {
  id: unknown;
  properties: Record<string, unknown>;
  geometry: { type: string; coordinates: unknown };
}
interface Fc {
  cartografia: { id: string; conFecha: boolean };
  nivel: string | null;
  tolerancia: number | null;
  features: Feature[];
}

const ESP = "id:281531";
const PETICION: PeticionGeom = { ambito: null, padre: null, cartografia: null, fecha: null, nivel: null, bbox: null, locale: "es" };

async function geometria(p: Partial<PeticionGeom>): Promise<Fc> {
  const r = await leerGeometriaGeneral({ ...PETICION, ...p });
  if (!r.ok) throw new Error(`${r.estado} ${r.error}: ${r.mensaje}`);
  return JSON.parse(r.fc) as Fc;
}

async function ubicaciones(p: { ambito?: string; padre?: string; cartografia?: string; nivel: number }): Promise<Ubicacion[]> {
  const r = await leerUbicaciones({
    ambito: p.ambito ?? null,
    padre: p.padre ?? null,
    cartografia: p.cartografia ?? null,
    fecha: null,
    nivel: p.nivel,
    locale: "es",
  });
  if (!r.ok) throw new Error(`${r.estado} ${r.error}: ${r.mensaje}`);
  return r.respuesta.ubicaciones;
}

function* posiciones(c: unknown): Generator<number[]> {
  if (!Array.isArray(c)) return;
  if (typeof c[0] === "number") {
    yield c as number[];
    return;
  }
  for (const x of c) yield* posiciones(x);
}
const vertices = (fc: Fc) => fc.features.reduce((n, f) => n + [...posiciones(f.geometry.coordinates)].length, 0);

describe.skipIf(!urlBd)("geometría general y regla del código · BD real", { timeout: 180_000 }, () => {
  afterAll(async () => {
    await sql.end();
  });

  it("regla del código (S2): países ISO-3; Francia y EE. UU. en CGAZ, el id de world.admin_area; España en el IGN, INE", async () => {
    const paises = await ubicaciones({ cartografia: "geoboundaries_cgaz", nivel: 0 });
    expect(paises.length).toBeGreaterThan(190);
    expect(paises.filter((u) => u.codigo !== null).every((u) => u.esquema === "iso_3166_1_alpha3" && /^[A-Z]{3}$/.test(u.codigo!))).toBe(true);
    expect(paises.find((u) => u.codigo === "FRA")?.clave).toBe("id:281571");

    for (const pais of ["iso_3166_1_alpha3:FRA", "iso_3166_1_alpha3:USA"]) {
      const adm1 = await ubicaciones({ ambito: pais, cartografia: "geoboundaries_cgaz", nivel: 1 });
      expect(adm1.length, pais).toBeGreaterThan(10);
      expect(adm1.every((u) => u.esquema === "world_admin_area" && /^\d+$/.test(u.codigo ?? "")), pais).toBe(true);
    }

    // Las comunidades, 19 desde la migración 174 (2026-11-17): la 20 («Territorios no asociados»), sin
    // provincias, ya no es una unidad de `ign_es`.
    const esperado: [number, string, RegExp, number][] = [
      [1, "ine_ccaa", /^\d{2}$/, 19],
      [2, "ine_provincia", /^\d{2}$/, 52],
      [3, "ine_municipio", /^\d{5}$/, 8132],
    ];
    const porNivel = new Map<number, Ubicacion[]>();
    for (const [nivel, esquema, forma, n] of esperado) {
      const us = await ubicaciones({ ambito: ESP, nivel });
      expect(us, esquema).toHaveLength(n);
      expect(us.every((u) => u.esquema === esquema && forma.test(u.codigo ?? "")), esquema).toBe(true);
      porNivel.set(nivel, us);
    }
    // Ninguna comunidad sin provincias (la 20 era la única); una unidad sin hijas se sigue sirviendo
    // donde la cartografía la tiene: los 13 municipios sin secciones.
    expect(porNivel.get(1)!.some((u) => u.codigo === "20")).toBe(false);
    expect(porNivel.get(1)!.every((u) => u.nHijos > 0)).toBe(true);
    expect(porNivel.get(3)!.filter((u) => u.nHijos === 0)).toHaveLength(13);
    const secciones = await ubicaciones({ ambito: ESP, padre: "ine_provincia:28", nivel: 4 });
    expect(secciones).toHaveLength(4479);
    expect(secciones.every((u) => u.esquema === "ine_seccion" && /^28\d{8}$/.test(u.codigo ?? ""))).toBe(true);
  });

  it("comunidades de España: a 0,01, cada feature es la ubicación de /api/ubicaciones con su contorno", async () => {
    const [fc, us] = await Promise.all([geometria({ ambito: ESP, nivel: 1 }), ubicaciones({ ambito: ESP, nivel: 1 })]);
    expect(fc).toMatchObject({ cartografia: { id: "ign_es", conFecha: false }, nivel: "1", tolerancia: 0.01 });
    // 19 desde la migración 174 (sin la comunidad 20, que no tiene provincias).
    expect(fc.features).toHaveLength(19);
    expect(fc.features.every((f) => f.properties.codigo !== "20")).toBe(true);
    const porClave = new Map(us.map((u) => [u.clave, u]));
    for (const f of fc.features) {
      expect(f.properties).toEqual(porClave.get(String(f.properties.clave)));
      expect(f.properties.clave).toBe(`id:${f.id}`);
    }
  });

  it("el ámbito mismo (C9a): España a su propia profundidad, una feature, la de /api/ubicaciones de los países", async () => {
    const [fc, paises] = await Promise.all([geometria({ ambito: ESP, nivel: 0 }), ubicaciones({ nivel: 0 })]);
    // La cartografía de la raíz y la tolerancia de su primer nivel (la de sus comunidades).
    expect(fc).toMatchObject({ cartografia: { id: "ign_es", conFecha: false }, nivel: "0", tolerancia: 0.01 });
    expect(fc.features).toHaveLength(1);
    const [f] = fc.features;
    expect(f.properties).toMatchObject({ clave: ESP, codigo: "ESP", esquema: "iso_3166_1_alpha3", profundidad: 0, nHijos: 19 });
    expect(f.id).toBe(Number(ESP.slice(3)));
    // Su padre, su subregión: la de España en la lista de países.
    expect(f.properties.padre).toBe(paises.find((u) => u.clave === ESP)?.padre);
    // Otro país no es una unidad de la cartografía de España: sin features (el ámbito a su profundidad
    // solo se sirve donde la cartografía lo tiene).
    const francia = await geometria({ ambito: "iso_3166_1_alpha3:FRA", nivel: 0, cartografia: "ign_es" }).catch(() => null);
    expect(francia?.features ?? []).toHaveLength(0);
  });

  it("lo leído de la 170 es simplificar la frontera en vivo; una pieza, Polygon; varias, MultiPolygon", async () => {
    const fc = await geometria({ ambito: ESP, nivel: 1 });
    // Aragón es de una pieza; Canarias, de 1.074.
    const aragon = fc.features.find((f) => f.properties.codigo === "02")!;
    const canarias = fc.features.find((f) => f.properties.codigo === "05")!;
    expect(aragon.geometry.type).toBe("Polygon");
    expect(canarias.geometry.type).toBe("MultiPolygon");
    const [vivo] = await sql<{ g: string }[]>`
      SELECT ST_AsGeoJSON(ST_GeometryN(ST_Multi(ST_SimplifyPreserveTopology(f.geom, 0.01)), 1), 6) AS g
        FROM geo.entidad_frontera f
       WHERE f.entidad_id = ${Number(aragon.id)} AND f.fuente_id = 'ign_cnig_lineas_limite'
         AND f.vigencia @> current_date`;
    expect(aragon.geometry).toEqual(JSON.parse(vivo.g));
  });

  it("municipios de España: 0,01 por el presupuesto (0,005 no cabe); sin bbox, las secciones de España no", async () => {
    const fc = await geometria({ ambito: ESP, nivel: 3 });
    expect(fc.tolerancia).toBe(0.01);
    expect(fc.features).toHaveLength(8132);
    expect(vertices(fc)).toBeLessThanOrEqual(PRESUPUESTO_VERTICES);
    const r = await leerGeometriaGeneral({ ...PETICION, ambito: ESP, nivel: 4 });
    expect(r).toMatchObject({ ok: false, estado: 400, error: "demasiadas_unidades", detalle: { n: 36_446 } });
  });

  it("secciones: de la provincia 28 por padre a 0,0006 (el encuadre, C11b: 40.331 vértices, como antes de C8); de un bbox de Madrid, a 0,0002", async () => {
    const porPadre = await geometria({ ambito: ESP, padre: "ine_provincia:28", nivel: 4 });
    expect(porPadre).toMatchObject({ nivel: "4", tolerancia: 0.0006 });
    expect(porPadre.features).toHaveLength(4479);
    expect(vertices(porPadre)).toBe(40_331);
    // Un municipio por secciones (Madrid, 604 km²) se ve encuadrado a la más fina.
    const municipio = await geometria({ ambito: "ine_municipio:28079", nivel: 4 });
    expect(municipio.tolerancia).toBe(0.0002);
    const porBbox = await geometria({ ambito: ESP, nivel: 4, bbox: [-3.8, 40.35, -3.6, 40.5] });
    expect(porBbox.tolerancia).toBe(0.0002);
    expect(porBbox.features).toHaveLength(2382);
    expect(porBbox.features.every((f) => String(f.properties.codigo).startsWith("28"))).toBe(true);
  });

  it("países de CGAZ a 0,05 y departamentos de Francia a 0,005, como la ruta vieja", async () => {
    const paises = await geometria({ cartografia: "geoboundaries_cgaz", nivel: 0 });
    expect(paises.tolerancia).toBe(0.05);
    expect(paises.features).toHaveLength(198);
    const fra = await geometria({ ambito: "iso_3166_1_alpha3:FRA", cartografia: "geoboundaries_cgaz", nivel: 2 });
    expect(fra.tolerancia).toBe(0.005);
    expect(fra.features).toHaveLength(96);
    expect(fra.features.every((f) => f.properties.esquema === "world_admin_area")).toBe(true);
  });

  it("las sueltas (`fuera`, C11b): las 177 comunas de Francia que no cuelgan de ninguna región", async () => {
    const fc = await geometria({ ambito: "iso_3166_1_alpha3:FRA", cartografia: "geoboundaries_cgaz", nivel: 5, fueraDe: 1 });
    expect(fc.features).toHaveLength(177);
    expect(fc.tolerancia).toBe(0.0002);
    const mal = await leerGeometriaGeneral({ ...PETICION, ambito: "iso_3166_1_alpha3:FRA", cartografia: "geoboundaries_cgaz", nivel: 5, fueraDe: 5 });
    expect(mal).toMatchObject({ ok: false, estado: 400 });
  });

  it("las sueltas de la India (649.707 aldeas en el nivel): se recorre solo lo de fuera de sus estados, en segundos y no en un minuto", async () => {
    // Antes se filtraba el nivel entero: 64 s y un 503 con una conexión del pool retenida.
    const t0 = Date.now();
    const fc = await geometria({ ambito: "iso_3166_1_alpha3:IND", cartografia: "geoboundaries_cgaz", nivel: 5, fueraDe: 1 });
    expect(Date.now() - t0).toBeLessThan(5_000);
    expect(fc.features.length).toBeLessThanOrEqual(100);
    // Fuera de la profundidad válida (por encima del primer nivel bajo el ámbito), un 400 sin recorrer nada.
    const t1 = Date.now();
    const mal = await leerGeometriaGeneral({ ...PETICION, ambito: "iso_3166_1_alpha3:IND", cartografia: "geoboundaries_cgaz", nivel: 5, fueraDe: 0 });
    expect(mal).toMatchObject({ ok: false, estado: 400 });
    expect(Date.now() - t1).toBeLessThan(2_000);
  });

  it("OpenHistoricalMap en 1900: la función histórica, con id = la entidad", async () => {
    const fc = await geometria({ cartografia: "openhistoricalmap", fecha: "1900-07-01" });
    expect(fc).toMatchObject({ cartografia: { id: "openhistoricalmap", conFecha: true }, nivel: "0", tolerancia: 0.05 });
    expect(fc.features.length).toBeGreaterThan(100);
    const conEntidad = fc.features.filter((f) => typeof f.properties.entidad_id === "number");
    expect(conEntidad.length).toBeGreaterThan(100);
    for (const f of conEntidad) expect(f.properties.clave).toBe(`id:${f.id}`);
  });
});
