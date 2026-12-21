// @vitest-environment node
//
// Contrato de `/api/agentes/<urn>/datos` (faceta `datos`, rol sujeto): además de los campos
// de siempre, cada fila trae `atribucion`, `atribucion_requerida` y `licencia_clasificacion`.
// El ensanchamiento es INTENCIONADO: la ficha en servidor compone con ellos el crédito de la
// fuente (docs/seo.md). Si alguien los quita del SELECT, la ficha pierde su atribución sin
// que ningún otro test se entere.

import { beforeEach, describe, expect, it, vi } from "vitest";

const consultas = vi.hoisted(() => [] as string[]);

vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray) => {
    consultas.push(strings.join("?"));
    return Object.assign(Promise.resolve([]), {});
  };
  return { sql: Object.assign(sql, { unsafe: () => Promise.resolve([]) }) };
});

import { paginaFaceta } from "@/lib/agentes/facetas";
import { FILTROS_VACIOS } from "@/lib/agentes/filtros";
import type { AgenteResuelto } from "@/lib/agentes/registro";

const AGENTE = {
  tipo: {
    clave: "entidad",
    facetas: [{ clave: "datos", tipo: "datos", rol: "sujeto", label: "Datos", descripcion: "", orden: 1 }],
  },
  urn: { tipo: "entidad", esquema: "iso_3166_1_alpha3", codigo: "ESP" },
  urnCanonico: "entidad:id:1",
  pk: 1,
} as unknown as AgenteResuelto;

beforeEach(() => {
  consultas.length = 0;
});

describe("faceta datos (sujeto): columnas de licencia y atribución en cada fila", () => {
  it("el SELECT de la lista de series trae las tres columnas nuevas y las de licencia de siempre", async () => {
    await paginaFaceta(AGENTE, "datos", FILTROS_VACIOS, {});
    const select = consultas.find((q) => q.includes("fs.indicador") && q.includes("s.n_obs"));
    expect(select, "no se encontró el SELECT de datosSujeto").toBeDefined();
    for (const col of ["fs.atribucion", "fs.atribucion_requerida", "rs.licencia_clasificacion"]) {
      expect(select, col).toContain(col);
    }
  });

  it("las columnas visibles de la tabla no cambian: las nuevas viajan en la fila, no en la cabecera", async () => {
    const p = await paginaFaceta(AGENTE, "datos", FILTROS_VACIOS, {});
    const claves = p.columnas.map((c) => c.clave);
    expect(claves).toEqual([
      "indicador_nombre",
      "serie_nombre",
      "fuente_nombre",
      "unidad",
      "anyo_desde",
      "anyo_hasta",
      "n_obs",
      "licencia",
    ]);
    expect(claves).not.toContain("atribucion");
  });
});
