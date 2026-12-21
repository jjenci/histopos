// @vitest-environment node
//
// Escenarios y vistas guardadas por la columna `analysis.escenario.tipo` (migración 165,
// generalización fase 2, E19): `listEscenarios` filtra por ella y `createEscenario` la escribe.
// Antes las separaba una marca en `descripcion`; ninguna consulta la mira ya. La SQL se
// sustituye: el doble de `sql` guarda el texto de cada consulta y sus parámetros.

import { beforeEach, describe, expect, it, vi } from "vitest";

type Frag = { texto: string; valores: unknown[]; then: Promise<unknown>["then"] };
const CONSULTAS: { texto: string; valores: unknown[] }[] = [];

function responder(texto: string): Promise<unknown> {
  if (texto.includes("INSERT INTO analysis.escenario ")) {
    return Promise.resolve([{ id: "e1", nombre: "x", tipo: "vista", descripcion: null, version_actual: 1 }]);
  }
  return Promise.resolve([]);
}

const esFrag = (v: unknown): v is Frag => !!v && typeof v === "object" && "texto" in v;

vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray, ...vals: unknown[]): Frag => {
    const valores: unknown[] = [];
    const texto = strings.reduce((t, s, i) => {
      if (i === 0) return s;
      const v = vals[i - 1];
      if (esFrag(v)) {
        valores.push(...v.valores);
        return t + v.texto + s;
      }
      valores.push(v);
      return t + "?" + s;
    }, "");
    return {
      texto,
      valores,
      then: (ok, ko) => {
        CONSULTAS.push({ texto, valores });
        return responder(texto).then(ok, ko);
      },
    };
  };
  const conJson = Object.assign(sql, { json: (x: unknown) => x });
  return { sql: Object.assign(conJson, { begin: (f: (tx: typeof conJson) => unknown) => f(conJson) }) };
});

beforeEach(() => {
  CONSULTAS.length = 0;
});

const plano = (t: string) => t.replace(/\s+/g, " ").trim();

describe("listEscenarios por tipo", () => {
  it.each(["escenario", "vista"] as const)("«%s» filtra por la columna, con las filas vivas", async (tipo) => {
    const { listEscenarios } = await import("@/lib/queries");
    await listEscenarios(tipo);
    expect(CONSULTAS).toHaveLength(1);
    const [{ texto, valores }] = CONSULTAS;
    expect(plano(texto)).toMatch(/WHERE deleted_at IS NULL AND tipo = \?/);
    expect(valores).toEqual([tipo]);
    // La cabecera trae el tipo, y nada filtra ya por la descripción.
    expect(plano(texto)).toMatch(/SELECT id, nombre, tipo, descripcion/);
    expect(texto).not.toMatch(/descripcion\s*(=|IS DISTINCT)/);
  });
});

describe("createEscenario escribe el tipo", () => {
  it("la fila lleva su tipo y la descripción que se le dé (ninguna marca)", async () => {
    const { createEscenario } = await import("@/lib/queries");
    const payload = { schema: 20, vistaGuardada: {} };
    const fila = await createEscenario("Mi mapa", null, payload, "vista");
    expect(fila.id).toBe("e1");
    const cabecera = CONSULTAS.find((c) => c.texto.includes("INSERT INTO analysis.escenario "))!;
    expect(plano(cabecera.texto)).toMatch(/INSERT INTO analysis\.escenario \(nombre, descripcion, tipo\) VALUES \(\?, \?, \?\)/);
    expect(cabecera.valores).toEqual(["Mi mapa", null, "vista"]);
    // Y su versión 1 con el payload tal cual.
    const version = CONSULTAS.find((c) => c.texto.includes("INSERT INTO analysis.escenario_version"))!;
    expect(version.valores).toEqual(["e1", payload]);
  });

  it("un escenario se escribe como escenario", async () => {
    const { createEscenario } = await import("@/lib/queries");
    await createEscenario("Esc", "notas", {}, "escenario");
    const cabecera = CONSULTAS.find((c) => c.texto.includes("INSERT INTO analysis.escenario "))!;
    expect(cabecera.valores).toEqual(["Esc", "notas", "escenario"]);
  });
});

describe("getEscenario", () => {
  it("devuelve también el tipo de la fila", async () => {
    const { getEscenario } = await import("@/lib/queries");
    await getEscenario("3f0c5a52-4f6c-4c1e-9c43-0d2f6f6b1a11");
    expect(plano(CONSULTAS[0].texto)).toMatch(/SELECT e\.id, e\.nombre, e\.tipo, e\.descripcion/);
  });
});
