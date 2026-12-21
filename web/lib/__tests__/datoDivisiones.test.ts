/**
 * El dato de un nivel SERVIDO (fase 3, C2b: las divisiones de un país). La BD guarda el dato con
 * su código de fuente (el ISO 3166-2 de un estado de EE. UU., `US-CA`, migración 136) y con su
 * entidad (`observacion.entidad_id`, la canónica desde la 171). El cliente lo pide por el nivel
 * del dato del nivel servido (`nivelDato` de `/api/ubicaciones`, un token opaco) con la entidad de
 * cada fila (`entidad=1`) y lo casa por la clave de esa entidad (`id:N`), que es como el mapa
 * nombra la unidad en CUALQUIER cartografía: ya no viaja la cartografía pintada (`fronteras=`) ni
 * el servidor traduce al código de una cartografía (`ADM:<id>`, fuera `observacionesDeDivisiones`).
 *
 * El bloque con BD es OPT-IN, como `metaDatoBd.test.ts`: corre con `CHECK_ALIAS_DB=1` y un
 * `DATABASE_URL` real, y necesita los datos de EE. UU. por estado ingeridos (137).
 */
import { describe, it, expect } from "vitest";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { agruparRespuestas, nivelDelDato, urlDe } from "@/lib/query/useIndicadorData";
import { RAW_MUNDO } from "./_nivelesCargados";
import { conDivisiones, nivelServido } from "./_nivelesServidos";

const h = buildHierarchy(conDivisiones(RAW_MUNDO, [nivelServido(1, { nivelDato: "adm1" }), nivelServido(2, { nivelDato: null })]));

describe("el dato de un nivel servido: por su nivel del dato y por entidad", () => {
  it("un nivel servido se pide por su `nivelDato`, con la entidad de cada fila", () => {
    expect(nivelDelDato("1", h)).toEqual({ nivel: "adm1", porEntidad: true });
    const url = new URL(urlDe({ codigo: "pib" }, "adm1", false, true), "http://x");
    expect(url.searchParams.get("nivel")).toBe("adm1");
    expect(url.searchParams.get("entidad")).toBe("1");
    // Ni la cartografía pintada ni el país: el dato no depende de ellos.
    expect(url.searchParams.has("fronteras")).toBe(false);
    expect(url.searchParams.has("pais")).toBe(false);
  });

  it("un nivel servido sin nivel del dato (o que la jerarquía aún no conoce) no pide nada", () => {
    expect(nivelDelDato("2", h)).toEqual({ nivel: null, porEntidad: true });
    expect(nivelDelDato("3", h)).toEqual({ nivel: null, porEntidad: true });
  });

  it("los niveles con nombre se piden por él; el de los países, con la entidad (C3); la escalera de España, con ella hasta las secciones (C8)", () => {
    expect(nivelDelDato("pais", h)).toEqual({ nivel: "pais", porEntidad: true });
    // `/api/hierarchy` marca los cuatro niveles bajo la raíz que se nombran por su clave (C5a, C6a, C7
    // y C8).
    expect(nivelDelDato("provincia", h)).toEqual({ nivel: "provincia", porEntidad: true });
    expect(nivelDelDato("municipio", h)).toEqual({ nivel: "municipio", porEntidad: true });
    expect(nivelDelDato("seccion", h)).toEqual({ nivel: "seccion", porEntidad: true });
    expect(new URL(urlDe({ codigo: "pib" }, "pais", false), "http://x").searchParams.has("entidad")).toBe(false);
    expect(new URL(urlDe({ codigo: "pib" }, "pais", false, true), "http://x").searchParams.get("entidad")).toBe("1");
  });

  it("sin la jerarquía aún no se sabe cómo pedir un nivel con nombre: no se pide (ni dos veces)", () => {
    expect(nivelDelDato("pais", buildHierarchy(undefined))).toEqual({ nivel: null, porEntidad: false });
    expect(nivelDelDato("provincia", buildHierarchy(undefined))).toEqual({ nivel: null, porEntidad: false });
  });

  it("el valor de una fila con entidad se indexa SOLO por su clave (`id:N`), la del mapa", () => {
    const { byCodigo, procedenciaByCodigo } = agruparRespuestas(
      [{ codigo: "pib" }],
      [{
        items: [
          { clave: "US-CA", entidad_id: 568414, valor: 4.1e12 },
          { clave: "US-TX", entidad_id: 565715, valor: 2.4e12, procedencia: { tipo: "reconstruido", nHijos: 2, nHijosTotal: 3 } },
          { clave: "US-NV", valor: 2e11 },
        ],
      } as never],
    );
    expect(byCodigo.get("pib")?.get("id:568414")).toBe(4.1e12);
    // El código guardado es de la fuente y chocaría con el de otro nivel (el `09` de Cataluña con
    // el de Barcelona): una sola clave por fila (fase 3, C5a; NIV-20, IND-67).
    expect(byCodigo.get("pib")?.has("US-CA")).toBe(false);
    expect(procedenciaByCodigo.get("pib")?.get("id:565715")).toMatchObject({ tipo: "reconstruido" });
    // Sin entidad, solo por su código.
    expect([...(byCodigo.get("pib")?.keys() ?? [])]).toEqual(["id:568414", "id:565715", "US-NV"]);
  });
});

const conBd = process.env.CHECK_ALIAS_DB === "1";

describe.skipIf(!conBd)("las divisiones contra la BD", () => {
  it("la tasa de paro de EE. UU. se sirve por estado con su código y su entidad, la del mapa en las dos cartografías", async () => {
    // Por la ruta general (fase 4, D3: antes `getObservaciones` de `lib/queries.ts`, fuera).
    const { servirIndicadores } = await import("@/lib/datos/adaptadorIndicadores");
    const { sql } = await import("@/lib/db");
    const filas = (await servirIndicadores({
      indicador: "tasa_paro_mensual", nivel: "adm1", completar: false, procedencia: false, entidad: true,
    })).items;
    const estados = filas.filter((o) => o.clave.startsWith("US-") && o.clave !== "US-PR");
    expect(estados).toHaveLength(51);
    expect(estados.every((o) => typeof o.entidad_id === "number")).toBe(true);
    // California: la clave de su polígono es la misma en CGAZ y en Natural Earth (la canónica,
    // 171) y es la entidad de su dato.
    const ca = estados.find((o) => o.clave === "US-CA")!;
    const [cgaz, ne] = await Promise.all(
      ["geoboundaries_cgaz", "natural_earth"].map((c) => sql<{ clave: number }[]>`
        SELECT geo.canonica(h.entidad_id) AS clave
          FROM geo.hijas_de(geo.ubicacion_de('pais:USA'), ${c}, 1) h
          JOIN geo.entidad e ON e.id = h.entidad_id
         WHERE e.nombre = 'California'`),
    );
    expect(Number(cgaz[0]?.clave)).toBe(ca.entidad_id);
    expect(Number(ne[0]?.clave)).toBe(ca.entidad_id);
  });

  it("la procedencia de una división se busca por su entidad (`id:N`)", async () => {
    const { sql } = await import("@/lib/db");
    const { getProcedenciaObservacion } = await import("@/lib/queries");
    const [{ id }] = await sql<{ id: number }[]>`
      SELECT o.entidad_id AS id FROM indicadores.observacion o
       WHERE o.nivel = 'adm1' AND o.codigo_ine = 'US-TX' AND o.entidad_id IS NOT NULL LIMIT 1`;
    const p = await getProcedenciaObservacion("pib", "adm1", `id:${id}`);
    expect(p?.fuente.sourceId).toBe("bea_regional");
    await sql.end();
  });
});
