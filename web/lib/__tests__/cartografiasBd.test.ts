// @vitest-environment node
//
// El catálogo de cartografías en /admin/territorios (fase 3, S9) contra una BD real, OPT-IN:
// `DATABASE_URL_CARTOGRAFIAS_TEST=postgres://…` (sin ella, se salta). Solo lee:
//   - las fuentes de contornos (`fuentesFrontera`, por `n_puntos`) son las mismas que daba la lista
//     fija de tablas de origen (consulta de antes, copiada aquí tal cual);
//   - el catálogo (`catalogoCartografias`) se lee con el rol de la web y trae las fuentes de cada
//     cartografía de la menos profunda a la más;
//   - cada fuente de jerarquía o de contornos de la BD se llama y se ordena como antes en español
//     (la lista fija de `core/territorios.ts` hasta S9, copiada aquí) y en inglés, este con el
//     catálogo traducido de la BD: necesita `traduccion-load` con las filas `cartografia` de la
//     ingesta (S9). Sin ellas falla, y dice cuál falta.
//
// Receta en el PC (rol app_web, como prod):
//   docker run --rm --user 1001:1001 --network datamaps_net --env-file <repo>/.env \
//     --env-file <repo>/.env.web-prod -e HOME=/tmp -e CI=1 -v <checkout>:/repo -w /repo/web \
//     node:22-alpine sh -c 'DATABASE_URL_CARTOGRAFIAS_TEST="$DATABASE_URL" node_modules/.bin/vitest run \
//     lib/__tests__/cartografiasBd.test.ts'

import { afterAll, describe, expect, it, vi } from "vitest";
import { t, type ClaveI18n, type Locale } from "@/lib/i18n";
import "@/lib/i18n/en/registro";

const urlBd = process.env.DATABASE_URL_CARTOGRAFIAS_TEST;

vi.mock("@/lib/db", async (importOriginal) => {
  if (process.env.DATABASE_URL_CARTOGRAFIAS_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_CARTOGRAFIAS_TEST;
  return importOriginal();
});

// ── Lo de antes de S9, tal cual ─────────────────────────────────────────────

const PRIORIDAD_ANTES = ["ign_cnig_lineas_limite", "geoboundaries_cgaz", "natural_earth", "un_m49"];
const NOMBRES_ANTES: Record<string, string> = {
  geoboundaries_cgaz: "geoBoundaries CGAZ",
  geoboundaries_gbopen: "geoBoundaries gbOpen",
  natural_earth: "Natural Earth",
  openhistoricalmap: "OpenHistoricalMap",
  wikidata_asentamientos: "Wikidata",
  pleiades_places: "Pleiades",
};
/** Las claves de i18n de antes, con su texto: las de IGN y M49 ya no están en el diccionario. */
const TRADUCIDOS_ANTES: Record<string, { es: string; en: string } | "diccionario"> = {
  ign_cnig_lineas_limite: { es: "IGN (España)", en: "IGN (Spain)" },
  un_m49: { es: "ONU M49", en: "UN M49" },
  ine_cartografia_seccionado: "diccionario",
  mir_infoelectoral_resultados: "diccionario",
  ign_cnig_nomenclator: "diccionario",
  ohm_openhistoricalmap: "diccionario",
};

function nombreAntes(f: string, locale: Locale): string {
  const tr = TRADUCIDOS_ANTES[f];
  if (tr === undefined) return NOMBRES_ANTES[f] ?? f;
  return typeof tr === "string" ? t(`nucleo.territorios.fuente.${f}` as ClaveI18n, undefined, locale) : tr[locale];
}

function ordenarAntes(fuentes: Iterable<string>): string[] {
  const rango = (f: string) => {
    const i = PRIORIDAD_ANTES.indexOf(f);
    return i < 0 ? PRIORIDAD_ANTES.length : i;
  };
  return [...new Set(fuentes)].sort((a, b) => rango(a) - rango(b) || a.localeCompare(b));
}

describe.skipIf(!urlBd)("catálogo de cartografías · BD real", { timeout: 120_000 }, () => {
  afterAll(async () => {
    const { sql } = await import("@/lib/db");
    await sql.end();
  });

  async function leer() {
    const { sql } = await import("@/lib/db");
    const c = await import("@/lib/territorios/consulta");
    const hoy = new Date().toISOString().slice(0, 10);
    const [catalogo, jerarquia, frontera, fronteraAntes] = await Promise.all([
      c.catalogoCartografias(),
      c.fuentesJerarquia(hoy),
      c.fuentesFrontera(),
      sql<{ fuente_id: string }[]>`
        SELECT DISTINCT fuente_id FROM geo.entidad_frontera
         WHERE origen_modelo IN ('world.country_boundary', 'world.admin_area', 'geo.nacion',
                                 'geo.comunidad_autonoma', 'geo.provincia', 'geo.municipio',
                                 'geo.seccion_censal', 'hist.territory_shape', 'gestion')
         ORDER BY 1`,
    ]);
    return {
      catalogo,
      jerarquia: jerarquia.map((f) => f.fuente_id),
      frontera: frontera.map((f) => f.fuente_id),
      fronteraAntes: fronteraAntes.map((f) => f.fuente_id),
    };
  }

  it("las fuentes de contornos son las de la lista de tablas de antes", async () => {
    const { frontera, fronteraAntes } = await leer();
    expect(frontera.length).toBeGreaterThan(0);
    expect(frontera).toEqual(fronteraAntes);
  });

  it("el catálogo llega con el rol de la web, en su orden y con sus fuentes", async () => {
    const { catalogo } = await leer();
    expect(catalogo.map((c) => c.orden)).toEqual([...catalogo.map((c) => c.orden)].sort((a, b) => a - b));
    const ign = catalogo.find((c) => c.id === "ign_es");
    expect(ign).toMatchObject({ nombre: "IGN (España)", conFecha: false, reservaId: "geoboundaries_cgaz" });
    expect(ign?.fuentes).toEqual(["ign_cnig_lineas_limite", "ine_cartografia_seccionado"]);
    expect(catalogo.find((c) => c.id === "openhistoricalmap")).toMatchObject({ conFecha: true, fuentes: [] });
  });

  it("en español, cada fuente se llama y se ordena como antes", async () => {
    const { nombreFuente, ordenarFuentes } = await import("@/lib/core/territorios");
    const { catalogo, jerarquia, frontera } = await leer();
    for (const f of new Set([...jerarquia, ...frontera])) {
      expect([f, nombreFuente(f, catalogo, "es")]).toEqual([f, nombreAntes(f, "es")]);
    }
    expect(ordenarFuentes(jerarquia, catalogo)).toEqual(ordenarAntes(jerarquia));
    // La única diferencia de orden: OpenHistoricalMap (contornos) nombra una cartografía del
    // catálogo y va por su `orden` (50), delante de las secundarias gbOpen y secciones del INE.
    const sinOhm = (l: string[]) => l.filter((f) => f !== "openhistoricalmap");
    expect(sinOhm(ordenarFuentes(frontera, catalogo))).toEqual(sinOhm(ordenarAntes(frontera)));
  });

  it("en inglés, cada fuente se llama como antes (necesita traduccion-load de S9)", async () => {
    const { nombreFuente } = await import("@/lib/core/territorios");
    const { leerCatalogo } = await import("@/lib/i18n/catalogoServidor");
    const { registrarCatalogo, vaciarCatalogos } = await import("@/lib/i18n/catalogo");
    const { catalogo, jerarquia, frontera } = await leer();
    const traducido = await leerCatalogo("en");
    const faltan = catalogo.filter((c) => traducido.cartografia?.nombre?.[c.id] == null).map((c) => c.id);
    expect(faltan, "falta `traduccion-load` con el ámbito `cartografia` (ingesta, S9)").toEqual([]);
    registrarCatalogo("en", traducido);
    try {
      for (const f of new Set([...jerarquia, ...frontera])) {
        expect([f, nombreFuente(f, catalogo, "en")]).toEqual([f, nombreAntes(f, "en")]);
      }
    } finally {
      vaciarCatalogos();
    }
  });
});
