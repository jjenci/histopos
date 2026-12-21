// @vitest-environment node
//
// `/api/agentes`: lo que viene mal escrito en la URL es un 400, nunca un 500 con el
// mensaje de Postgres dentro. Antes: `?limite=abc` → `500 invalid input syntax for type
// bigint: "NaN"`; `?limite=1.5` → 500 por un `LIMIT 2.5`; un cursor `{"k":"a","id":"x"}`
// → 500 `NaN` en `datos`/`hijos` y `Invalid time value` en `geometrias`/`cronologia`. Y un
// 500 de verdad lleva un mensaje genérico; el detalle, solo al log.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const consultas = vi.hoisted(() => [] as { texto: string; valores: unknown[] }[]);

vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray, ...valores: unknown[]) => {
    consultas.push({ texto: strings.join("?"), valores });
    return Object.assign(Promise.resolve([]), {});
  };
  return { sql: Object.assign(sql, { unsafe: () => Promise.resolve([]) }) };
});

vi.mock("@/lib/queries", () => ({ flagsDeSerie: vi.fn(async () => null) }));

const FACETAS = [
  { clave: "datos", tipo: "datos", rol: "sujeto" },
  { clave: "geometrias", tipo: "geometrias", rol: null },
  { clave: "hijos", tipo: "hijos", rol: null },
  { clave: "cronologia", tipo: "cronologia", rol: null },
  { clave: "relaciones", tipo: "relaciones", rol: null },
].map((f, i) => ({ ...f, label: f.clave, descripcion: "", orden: i }));

const TIPO = { clave: "entidad", label_sing: "Entidad", label_plur: "Entidades", facetas: FACETAS, pk: "id" };
const AGENTE = {
  tipo: TIPO,
  urn: { tipo: "entidad", esquema: "id", codigo: "1" },
  urnCanonico: "entidad:id:1",
  pk: 1,
};

vi.mock("@/lib/agentes/registro", async (original) => ({
  ...(await original<typeof import("@/lib/agentes/registro")>()),
  getTipo: vi.fn(async () => TIPO),
  resolverUrn: vi.fn(async () => AGENTE),
}));

import { codificarCursor } from "@/lib/agentes/cursor";
import { responderAgentes } from "@/lib/agentes/respuesta";

const cursor = (k: string, id: string) => codificarCursor({ k, id });
const SEP = "\u001f";

async function lista(qs: string) {
  const { GET } = await import("@/app/api/agentes/route");
  return GET(new NextRequest(`http://x/api/agentes?tipo=entidad&${qs}`));
}
async function faceta(nombre: string, qs: string) {
  const { GET } = await import("@/app/api/agentes/[urn]/[faceta]/route");
  return GET(new NextRequest(`http://x/api/agentes/entidad:id:1/${nombre}?${qs}`), {
    params: Promise.resolve({ urn: "entidad:id:1", faceta: nombre }),
  });
}

beforeEach(() => {
  consultas.length = 0;
});

describe("?limite= inválido es 400; uno decimal se trunca", () => {
  it.each(["abc", "NaN", "Infinity", "1e400"])("lista con limite=%s → 400 sin consultar", async (l) => {
    const r = await lista(`limite=${l}`);
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe("bad_request");
    expect(consultas.filter((c) => c.texto.includes("LIMIT"))).toHaveLength(0);
  });

  it.each(["datos", "hijos", "geometrias", "cronologia"])("faceta %s con limite=abc → 400", async (f) => {
    const r = await faceta(f, "limite=abc");
    expect(r.status).toBe(400);
  });

  it("limite=1.5 pagina de 1 en 1 (LIMIT 2: una de más para saber si hay siguiente)", async () => {
    expect((await faceta("datos", "limite=1.5")).status).toBe(200);
    const q = consultas.find((c) => c.texto.includes("LIMIT"))!;
    expect(q.valores.at(-1)).toBe(2);
    expect((await lista("limite=1.5")).status).toBe(200);
  });

  it("limite fuera de rango se acota a [1, 200]", async () => {
    expect((await faceta("hijos", "limite=100000")).status).toBe(200);
    expect(consultas.find((c) => c.texto.includes("LIMIT"))!.valores.at(-1)).toBe(201);
  });
});

describe("cursor validado por faceta", () => {
  const manipulado = cursor("a", "x");

  it.each(["datos", "hijos", "geometrias", "cronologia"])("%s con cursor {k:'a', id:'x'} → 400", async (f) => {
    const r = await faceta(f, `cursor=${manipulado}`);
    expect(r.status).toBe(400);
    expect((await r.json()).message).toMatch(/cursor/);
    expect(consultas.filter((c) => c.texto.includes("LIMIT"))).toHaveLength(0);
  });

  it("un cursor ilegible es 400 (antes devolvía la primera página: un bucle)", async () => {
    expect((await faceta("hijos", "cursor=no-es-un-cursor")).status).toBe(400);
    expect((await lista("cursor=no-es-un-cursor")).status).toBe(400);
  });

  it("la lista de entidades: rango no numérico o id no numérico → 400", async () => {
    expect((await lista(`cursor=${cursor(`x${SEP}Madrid`, "1")}`)).status).toBe(400);
    expect((await lista(`cursor=${cursor(`0${SEP}Madrid`, "x")}`)).status).toBe(400);
    expect((await lista(`cursor=${cursor(`0${SEP}Madrid`, "7")}`)).status).toBe(200);
  });

  it("valores de una serie: el año tiene que caber en smallint", async () => {
    expect((await faceta("datos", `serie=3&cursor=${cursor(`99999${SEP}2020`, "1")}`)).status).toBe(400);
    expect((await faceta("datos", `serie=3&cursor=${cursor(`2020${SEP}2020-M1`, "1")}`)).status).toBe(200);
  });

  it("geometrías y cronología: fecha imposible → 400; '-infinity' y a. C. son cursores válidos", async () => {
    expect((await faceta("geometrias", `cursor=${cursor(`cgaz${SEP}2021-02-30`, "5")}`)).status).toBe(400);
    expect((await faceta("cronologia", `cursor=${cursor("ayer", "5")}`)).status).toBe(400);
    for (const fecha of ["-infinity", "1833-01-01", "0044-03-15 BC"]) {
      consultas.length = 0;
      expect((await faceta("geometrias", `cursor=${cursor(`cgaz${SEP}${fecha}`, "5")}`)).status, fecha).toBe(200);
      // La fecha viaja como texto: tipada date, postgres.js la pasaría por `new Date()`.
      expect(consultas.some((c) => c.texto.includes("::text::date"))).toBe(true);
      expect((await faceta("cronologia", `cursor=${cursor(fecha, "sucesion:5")}`)).status, fecha).toBe(200);
    }
  });

  it("relaciones: claves de texto, id de texto (`j:<id>`)", async () => {
    const c = cursor(`contiene${SEP}saliente${SEP}Madrid`, "j:12");
    expect((await faceta("relaciones", `cursor=${c}`)).status).toBe(200);
    expect((await faceta("relaciones", `cursor=${cursor("solo-un-trozo", "j:12")}`)).status).toBe(400);
  });
});

describe("500 sin el mensaje de dentro", () => {
  const consola = vi.spyOn(console, "error").mockImplementation(() => {});
  afterEach(() => consola.mockClear());

  it("un error inesperado sale con mensaje genérico; el detalle va al log", async () => {
    const e = new Error('invalid input syntax for type bigint: "NaN"');
    const r = await responderAgentes(async () => {
      throw e;
    });
    expect(r.status).toBe(500);
    const body = await r.json();
    expect(body).toMatchObject({ error: "server_error", message: "error inesperado" });
    expect(JSON.stringify(body)).not.toMatch(/bigint|NaN/);
    expect(consola).toHaveBeenCalledWith("[api/agentes]", e);
  });

  it("el statement_timeout de la web (57014) es un 503 que se entiende", async () => {
    const r = await responderAgentes(async () => {
      throw Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" });
    });
    expect(r.status).toBe(503);
    expect((await r.json()).error).toBe("timeout");
  });
});
