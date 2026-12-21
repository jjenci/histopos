// @vitest-environment node
//
// `getNivelesTerritoriales` (fase 4, D11a): los niveles del dato que son peldaño de alguna escalera
// territorial, de la BD y sin nombrar ninguno: los de `geo.nivel_local` de todas las cartografías, sus
// alias de `nivel_esquema` y el de la raíz (el mundo como una sola unidad), en el vocabulario del
// catálogo (`nacional` → `nacion`, como `cobertura[].nivel`), ordenados y sin repetidos.

import { beforeEach, describe, expect, it, vi } from "vitest";

const bd = vi.hoisted(() => ({ consultas: [] as string[], filas: [] as { nivel: string }[] }));
vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray) => {
    const texto = strings.join("?");
    return {
      then: (ok: (f: unknown[]) => unknown, mal?: (e: unknown) => unknown) => {
        bd.consultas.push(texto);
        return Promise.resolve(bd.filas).then(ok, mal);
      },
    };
  };
  sql.json = (x: unknown) => x;
  return { sql };
});

import { getNivelesTerritoriales } from "@/lib/queries";

beforeEach(() => {
  bd.consultas = [];
});

describe("getNivelesTerritoriales", () => {
  it("de la BD, en el vocabulario del catálogo, ordenados y sin repetidos", async () => {
    bd.filas = [{ nivel: "pais" }, { nivel: "nacional" }, { nivel: "mundo" }, { nivel: "ccaa" }, { nivel: "pais" }];
    expect(await getNivelesTerritoriales()).toEqual(["ccaa", "mundo", "nacion", "pais"]);
    bd.filas = [];
    expect(await getNivelesTerritoriales()).toEqual([]);
  });

  it("la consulta: las escaleras de todas las cartografías, sus alias y la raíz por sus códigos; sin literales de nivel", async () => {
    bd.filas = [];
    await getNivelesTerritoriales();
    const q = bd.consultas.at(-1)!.replace(/\s+/g, " ");
    expect(q).toMatch(/FROM geo\.nivel_local l WHERE l\.nivel_dato IS NOT NULL/);
    expect(q).toMatch(/ne\.alias_de = x\.nivel/);
    expect(q).toMatch(/ORDER BY geo\.profundidad_de\(l\.ambito_id, l\.cartografia_id, current_date\) \+ l\.profundidad_rel, l\.ambito_id LIMIT 1/);
    expect(q).toMatch(/ne\.alias_de IS NULL AND \(ne\.entidad_fija_id = r\.id OR ne\.esquema IN \(SELECT k\.esquema FROM geo\.entidad_codigo k/);
    expect(q).toMatch(/ORDER BY ne\.prioridad, ne\.nivel LIMIT 1/);
    // Las tres partes entran en la lista: las escaleras, sus alias y el nivel de la raíz (D11b, fleco de D11a).
    expect(q).toMatch(/SELECT x\.nivel FROM locales x UNION SELECT ne\.nivel FROM indicadores\.nivel_esquema ne JOIN locales x ON ne\.alias_de = x\.nivel UNION SELECT d\.nivel FROM de_la_raiz d\s*$/);
    // Ningún nivel, cartografía ni esquema escrito en la consulta (solo `current_date`).
    expect(q).not.toMatch(/'[a-z_0-9]+'/);
    expect(q).not.toMatch(/\bcartografia_id = /);
  });
});
