// @vitest-environment node
//
// La regla de `principal` del mapa de OHM (fase 3, C3; desde la fase 6, H4, la aplica `geo.fronteras_en`)
// contra una BD real. OPT-IN:
// `DATABASE_URL_GEOMETRIA_TEST=postgres://…` (sin ella, se salta), como `geomGeneralBd.test.ts`.
// Solo lee; con el rol de la web (`app_web`) basta. Hasta la fase 7 (R29) solo la protegía la huella
// de paridad `geom-pais-openhistoricalmap-1900`.
//
//   docker run --rm --user 1001:1001 --network datamaps_net -e HOME=/tmp \
//     --env-file <repo>/.env --env-file <repo>/.env.web-prod \
//     -v <checkout>:/repo -w /repo/web node:22-alpine \
//     sh -c 'DATABASE_URL_GEOMETRIA_TEST="$DATABASE_URL" node_modules/.bin/vitest run lib/__tests__/geomPaisesHistPrincipalBd.test.ts'
//
// La regla: `principal` es la feature de ESTE mapa que dibuja al soberano último. Si el soberano
// tiene ISO-3, la mayor de las dibujadas con ese ISO-3 y, si no hay ninguna, el ISO-3 mismo; sin
// ISO-3, la clave de su entidad.
//
// Los casos, mirados con SELECT en la BD del PC el 2026-12-08 (OHM, 1900-07-01):
//   - Goa Portuguesa (entidad 282268) depende de la polity de Portugal con ISO-3 PRT (entidad
//     281539), que en 1900 no se dibuja: el mapa dibuja el Reino de Portugal (282113), sin ISO-3.
//     Sale `PRT`, el ISO-3 mismo, y no `id:281539`, la clave del soberano, que no está en el mapa.
//   - Las Indias Orientales Neerlandesas (282866) dependen de los Países Bajos (NLD, 281575), que
//     sí se dibujan: sale la clave de esa feature, `id:281575`.
//   - Macao (281659) depende del Reino de Portugal, sin ISO-3: sale su clave, `id:282113`.
// El desempate por área (dos dibujadas con el mismo ISO-3) no se da hoy en ningún año de OHM
// mirado (1700–2000): lo fija la comprobación general de abajo para cuando aparezca.

import { describe, expect, it, vi } from "vitest";

const urlBd = process.env.DATABASE_URL_GEOMETRIA_TEST;

vi.mock("@/lib/db", async (importOriginal) => {
  if (process.env.DATABASE_URL_GEOMETRIA_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_GEOMETRIA_TEST;
  return importOriginal();
});

import { fronterasDelModelo } from "@/lib/territorios/fronterasEn";

interface Feature {
  id: unknown;
  properties: { clave: string; codigo: string | null; entidad_id: number | null; principal: string | null; relacion: string | null };
  geometry: { type: string; coordinates: unknown };
}

/** Área plana (grados²) de un Polygon o MultiPolygon de GeoJSON: lo que mide `ST_Area` en la SQL. */
function area(g: Feature["geometry"]): number {
  const anillo = (r: number[][]) => {
    let s = 0;
    for (let i = 0; i + 1 < r.length; i++) s += r[i]![0]! * r[i + 1]![1]! - r[i + 1]![0]! * r[i]![1]!;
    return Math.abs(s) / 2;
  };
  const poligono = (p: number[][][]) => p.reduce((s, r, i) => s + (i === 0 ? anillo(r) : -anillo(r)), 0);
  if (g.type === "Polygon") return poligono(g.coordinates as number[][][]);
  if (g.type === "MultiPolygon") return (g.coordinates as number[][][][]).reduce((s, p) => s + poligono(p), 0);
  return 0;
}

async function mapa(asOf: string): Promise<Feature[]> {
  const fc = await fronterasDelModelo({ cartografia: "openhistoricalmap", fecha: asOf, tolerancia: 0.05, lang: "es" });
  return (JSON.parse(fc) as { features: Feature[] }).features;
}

describe.skipIf(!urlBd)("la regla `principal` del mapa de OHM (`geo.fronteras_en`) · BD real", { timeout: 120_000 }, () => {
  it("1900: el ISO-3 del soberano sin dibujar, la feature que lo dibuja, y la clave sin ISO-3", async () => {
    const fs = await mapa("1900-07-01");
    const de = (entidad: number) => {
      const f = fs.find((x) => x.properties.entidad_id === entidad);
      expect(f, `entidad ${entidad} en el mapa de 1900`).toBeDefined();
      return f!.properties;
    };
    // Goa: PRT no lo dibuja nadie (Portugal es el Reino, sin ISO-3), y la clave del soberano no está en el mapa.
    expect(de(282268)).toMatchObject({ relacion: "colony_of", principal: "PRT" });
    expect(fs.some((x) => x.properties.codigo === "PRT")).toBe(false);
    expect(fs.some((x) => x.properties.clave === "id:281539")).toBe(false);
    // Las Indias Orientales Neerlandesas: la feature de los Países Bajos, por su ISO-3.
    expect(de(282866)).toMatchObject({ relacion: "colony_of", principal: "id:281575" });
    expect(de(281575).codigo).toBe("NLD");
    // Macao: el Reino de Portugal no tiene ISO-3; va su clave, que es la de una feature dibujada.
    expect(de(281659)).toMatchObject({ relacion: "colony_of", principal: "id:282113" });
    expect(de(282113).codigo).toBeNull();
  });

  it("en 1800, 1900 y 1938 todo `principal` es la mayor dibujada con ese ISO-3, el ISO-3 sin dibujo o una clave", async () => {
    for (const asOf of ["1800-07-01", "1900-07-01", "1938-07-01"]) {
      const fs = await mapa(asOf);
      const porClave = new Map(fs.map((f) => [f.properties.clave, f]));
      const conPrincipal = fs.filter((f) => f.properties.principal != null);
      expect(conPrincipal.length, asOf).toBeGreaterThan(0);
      for (const f of conPrincipal) {
        const p = f.properties.principal!;
        const caso = `${asOf} ${f.properties.clave} → ${p}`;
        const dibujada = porClave.get(p);
        if (dibujada) {
          // Si la dibujada tiene ISO-3, es la mayor de las que lo llevan.
          const iso = dibujada.properties.codigo;
          if (iso != null) {
            const mayor = Math.max(...fs.filter((x) => x.properties.codigo === iso).map((x) => area(x.geometry)));
            expect(area(dibujada.geometry), caso).toBe(mayor);
          }
        } else {
          // Si no es una feature del mapa, es un ISO-3 que no dibuja ninguna (nunca una clave suelta).
          expect(p, caso).toMatch(/^[A-Z]{3}$/);
          expect(fs.some((x) => x.properties.codigo === p), caso).toBe(false);
        }
      }
    }
  });
});
