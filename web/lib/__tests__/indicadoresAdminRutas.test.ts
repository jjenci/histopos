// @vitest-environment node
//
// La regla de agregación en /api/admin/indicadores (migración 161, pasos A5 y A6 de la fase 1):
// el esquema zod con las restricciones de la 161, y las rutas con las consultas de verdad
// (`lib/queries`, `lib/catalogo/usosComoPeso`) sobre una BD de mentira, para fijar qué
// columnas escriben y qué leen.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fallosRegla, type ReglaIndicadorAdmin } from "@/lib/core/reglaAgregacion";
import { CuerpoAlta, cuerpoEdicion } from "@/app/api/admin/indicadores/esquema";

type Consulta = { texto: string; valores: unknown[] };

const bd = vi.hoisted(() => ({
  consultas: [] as { texto: string; valores: unknown[] }[],
  /** Lo que responde cada consulta (por defecto, ninguna fila). */
  responder: (() => []) as (texto: string, valores: unknown[]) => unknown,
}));

vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray, ...valores: unknown[]) => {
    const texto = strings.join("?");
    return {
      then(ok: (filas: unknown) => unknown, mal: (e: unknown) => unknown) {
        bd.consultas.push({ texto, valores });
        try {
          return Promise.resolve(bd.responder(texto, valores)).then(ok, mal);
        } catch (e) {
          return Promise.reject(e).then(ok, mal);
        }
      },
    };
  };
  return { sql: Object.assign(sql, { json: (v: unknown) => ({ json: v }) }) };
});

const invalidarMetaDato = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/catalogo/metaDatoServidor", () => ({ invalidarMetaDato }));

import { GET, POST } from "@/app/api/admin/indicadores/route";
import { PATCH } from "@/app/api/admin/indicadores/[codigo]/route";

const pide = (method: string, url: string, body?: unknown) =>
  new NextRequest(`http://x${url}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
  });
const params = (codigo: string) => ({ params: Promise.resolve({ codigo }) });
const pgError = (code: string, message: string) => Object.assign(new Error(message), { code });

const SUMA = { magnitud: "extensiva", agregacion: "suma" } as const;
const MEDIA = {
  magnitud: "intensiva",
  agregacion: "media_ponderada",
  peso_indicador: "pib",
  peso_dimensiones: { normalizacion: "total" },
  peso_hereda: ["frecuencia"],
} as const;
const BASE = { nombre: "X", unidad_defecto: "%", descripcion: "" };

const escrituras = (): Consulta[] => bd.consultas.filter((c) => /INSERT|UPDATE/.test(c.texto));
const comprobacionesDePeso = (): Consulta[] => bd.consultas.filter((c) => c.texto.includes("agregacion = 'suma'"));
const consultasDeUsos = (): Consulta[] => bd.consultas.filter((c) => c.texto.includes("regla_agregacion_expresion"));

beforeEach(() => {
  bd.consultas = [];
  bd.responder = (texto) => {
    if (texto.includes("agregacion = 'suma'")) return [{ "?column?": 1 }];
    if (texto.includes("INSERT")) return [{ codigo: "x" }];
    if (texto.includes("UPDATE")) return Object.assign([], { count: 1 });
    return [];
  };
  invalidarMetaDato.mockClear();
});

// ── Las restricciones ────────────────────────────────────────────────────────

describe("fallosRegla (las restricciones de la 161)", () => {
  const regla = (r: Partial<ReglaIndicadorAdmin>): ReglaIndicadorAdmin => ({
    magnitud: "extensiva", agregacion: "suma", peso_indicador: null, peso_dimensiones: {}, peso_hereda: [], ...r,
  });

  it("válidas: suma, media ponderada intensiva con peso, índice no agregable", () => {
    expect(fallosRegla(regla({}))).toEqual([]);
    expect(fallosRegla(regla({ ...MEDIA }), "tasa")).toEqual([]);
    expect(fallosRegla(regla({ magnitud: "indice", agregacion: "no_agregable" }))).toEqual([]);
    expect(fallosRegla(regla({ magnitud: "intensiva", agregacion: "no_agregable" }))).toEqual([]);
  });

  it("media ponderada ⇔ peso; sin ella, ni expresión ni ejes del peso", () => {
    expect(fallosRegla(regla({ magnitud: "intensiva", agregacion: "media_ponderada" }))).toEqual(["peso_falta"]);
    expect(fallosRegla(regla({ peso_indicador: "pib" }))).toEqual(["peso_sobra"]);
    expect(fallosRegla(regla({ peso_dimensiones: { normalizacion: "total" } }))).toEqual(["peso_sobra"]);
    expect(fallosRegla(regla({ peso_hereda: ["frecuencia"] }))).toEqual(["peso_sobra"]);
  });

  it("media ponderada ⇒ intensiva; índice ⇒ no agregable; nunca su propio peso", () => {
    expect(fallosRegla(regla({ ...MEDIA, magnitud: "extensiva" }))).toEqual(["media_no_intensiva"]);
    expect(fallosRegla(regla({ magnitud: "indice" }))).toEqual(["indice_agregable"]);
    expect(fallosRegla(regla({ ...MEDIA }), "pib")).toEqual(["peso_propio"]);
  });
});

describe("esquema zod del alta y la edición", () => {
  const caminos = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
    (r.error?.issues ?? []).map((i) => `${i.path.join(".")}:${i.message}`);

  it("acepta una suma (el peso, por defecto vacío) y una media ponderada completa", () => {
    const suma = CuerpoAlta.safeParse({ codigo: "x", nombre: "X", ...SUMA });
    expect(suma.success && suma.data).toEqual({
      codigo: "x", nombre: "X", unidad_defecto: "", descripcion: "",
      ...SUMA, peso_indicador: null, peso_dimensiones: {}, peso_hereda: [],
    });
    expect(CuerpoAlta.safeParse({ codigo: "x", ...BASE, ...MEDIA }).success).toBe(true);
    expect(cuerpoEdicion("x").safeParse({ ...BASE, magnitud: "indice", agregacion: "no_agregable" }).success).toBe(true);
  });

  it("la regla es obligatoria y de valores cerrados", () => {
    expect(caminos(CuerpoAlta.safeParse({ codigo: "x", ...BASE })).map((c) => c.split(":")[0])).toEqual([
      "magnitud",
      "agregacion",
    ]);
    expect(CuerpoAlta.safeParse({ codigo: "x", ...BASE, magnitud: "otra", agregacion: "suma" }).success).toBe(false);
    expect(CuerpoAlta.safeParse({ codigo: "x", ...BASE, magnitud: "extensiva", agregacion: "media" }).success).toBe(false);
  });

  it("rechaza lo que rechazarían los CHECK de la 161, con el campo que falla", () => {
    expect(caminos(CuerpoAlta.safeParse({ codigo: "x", ...BASE, ...MEDIA, peso_indicador: null }))).toEqual([
      "peso_indicador:peso_falta",
    ]);
    expect(caminos(CuerpoAlta.safeParse({ codigo: "x", ...BASE, ...SUMA, peso_indicador: "pib" }))).toEqual([
      "peso_indicador:peso_sobra",
    ]);
    expect(caminos(CuerpoAlta.safeParse({ codigo: "x", ...BASE, ...MEDIA, magnitud: "extensiva" }))).toEqual([
      "agregacion:media_no_intensiva",
    ]);
    expect(caminos(CuerpoAlta.safeParse({ codigo: "x", ...BASE, magnitud: "indice", agregacion: "suma" }))).toEqual([
      "agregacion:indice_agregable",
    ]);
    expect(caminos(CuerpoAlta.safeParse({ codigo: "pib", ...BASE, ...MEDIA }))).toEqual(["peso_indicador:peso_propio"]);
    // En la edición el código viene de la ruta.
    expect(caminos(cuerpoEdicion("pib").safeParse({ ...BASE, ...MEDIA }))).toEqual(["peso_indicador:peso_propio"]);
  });

  it("la expresión y los ejes del peso tienen forma de vocabulario", () => {
    const con = (extra: object) => CuerpoAlta.safeParse({ codigo: "x", ...BASE, ...MEDIA, ...extra }).success;
    expect(con({ peso_dimensiones: { "Normalización": "total" } })).toBe(false);
    expect(con({ peso_dimensiones: { normalizacion: "" } })).toBe(false);
    expect(con({ peso_dimensiones: { normalizacion: null } })).toBe(false);
    expect(con({ peso_hereda: ["frecuencia", "frecuencia"] })).toBe(false);
    expect(con({ peso_hereda: "frecuencia" })).toBe(false);
  });
});

// ── Las rutas ────────────────────────────────────────────────────────────────

describe("POST /api/admin/indicadores", () => {
  it("escribe la regla con el alta, comprueba que el peso se suma e invalida los metadatos", async () => {
    const r = await POST(pide("POST", "/api/admin/indicadores", { codigo: "x", ...BASE, ...MEDIA }));
    expect(r.status).toBe(201);
    expect(comprobacionesDePeso().map((c) => c.valores)).toEqual([["pib"]]);
    const [alta] = escrituras();
    expect(alta.texto).toMatch(/magnitud, agregacion, peso_indicador, peso_dimensiones, peso_hereda/);
    expect(alta.valores).toEqual([
      "x", "X", "%", "",
      "intensiva", "media_ponderada", "pib", { json: { normalizacion: "total" } }, ["frecuencia"],
    ]);
    expect(invalidarMetaDato).toHaveBeenCalledTimes(1);
  });

  it("una suma no pregunta por el peso y lo escribe vacío", async () => {
    const r = await POST(pide("POST", "/api/admin/indicadores", { codigo: "x", ...BASE, ...SUMA }));
    expect(r.status).toBe(201);
    expect(comprobacionesDePeso()).toEqual([]);
    expect(escrituras()[0].valores.slice(4)).toEqual(["extensiva", "suma", null, { json: {} }, []]);
  });

  it("sin regla, o con una que incumple la 161, 400 sin tocar la BD", async () => {
    const sin = await POST(pide("POST", "/api/admin/indicadores", { codigo: "x", nombre: "X" }));
    expect(sin.status).toBe(400);
    const mal = await POST(pide("POST", "/api/admin/indicadores", { codigo: "x", ...BASE, ...MEDIA, magnitud: "extensiva" }));
    expect(mal.status).toBe(400);
    expect((await mal.json()).issues[0]).toMatchObject({ path: ["agregacion"], message: "media_no_intensiva" });
    expect(bd.consultas).toEqual([]);
    expect(invalidarMetaDato).not.toHaveBeenCalled();
  });

  it("un peso que no se suma es un 400 que nombra el campo", async () => {
    bd.responder = () => [];
    const r = await POST(pide("POST", "/api/admin/indicadores", { codigo: "x", ...BASE, ...MEDIA }));
    expect(r.status).toBe(400);
    expect((await r.json()).issues).toEqual([{ code: "custom", path: ["peso_indicador"], message: "peso_no_suma" }]);
    expect(escrituras()).toEqual([]);
  });

  it("una BD sin la 161 (columna que no existe) es un 503 que lo dice; un eje fuera del vocabulario, 400", async () => {
    bd.responder = () => {
      throw pgError("42703", 'column "magnitud" of relation "indicador" does not exist');
    };
    const sin161 = await POST(pide("POST", "/api/admin/indicadores", { codigo: "x", ...BASE, ...SUMA }));
    expect(sin161.status).toBe(503);
    expect((await sin161.json()).message).toContain("161");

    bd.responder = (texto) => {
      if (texto.includes("INSERT")) throw pgError("P0001", "dimension desconocida frecuencia=diaria en el peso_dimensiones");
      return [{ "?column?": 1 }];
    };
    const vocab = await POST(pide("POST", "/api/admin/indicadores", { codigo: "x", ...BASE, ...MEDIA }));
    expect(vocab.status).toBe(400);
    expect((await vocab.json()).message).toContain("dimension desconocida");
    expect(invalidarMetaDato).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/admin/indicadores/[codigo]", () => {
  it("escribe la regla con la edición e invalida los metadatos", async () => {
    const r = await PATCH(pide("PATCH", "/api/admin/indicadores/tasa", { ...BASE, ...MEDIA }), params("tasa"));
    expect(r.status).toBe(200);
    const [edicion] = escrituras();
    expect(edicion.texto).toMatch(/magnitud = \?, agregacion = \?, peso_indicador = \?/);
    expect(edicion.valores).toEqual([
      "X", "%", "",
      "intensiva", "media_ponderada", "pib", { json: { normalizacion: "total" } }, ["frecuencia"],
      "tasa",
    ]);
    expect(invalidarMetaDato).toHaveBeenCalledTimes(1);
  });

  it("su propio peso, 400; un código que no existe, 404 sin invalidar", async () => {
    const propio = await PATCH(pide("PATCH", "/api/admin/indicadores/pib", { ...BASE, ...MEDIA }), params("pib"));
    expect(propio.status).toBe(400);
    bd.responder = (texto) => (texto.includes("UPDATE") ? Object.assign([], { count: 0 }) : []);
    const noExiste = await PATCH(pide("PATCH", "/api/admin/indicadores/nada", { ...BASE, ...SUMA }), params("nada"));
    expect(noExiste.status).toBe(404);
    expect(invalidarMetaDato).not.toHaveBeenCalled();
  });

  it("una BD sin la 161 es un 503, no un 500", async () => {
    bd.responder = () => {
      throw pgError("42703", 'column "magnitud" of relation "indicador" does not exist');
    };
    const r = await PATCH(pide("PATCH", "/api/admin/indicadores/x", { ...BASE, ...SUMA }), params("x"));
    expect(r.status).toBe(503);
  });

  // Enmienda 7 del plan de la fase 1: un peso tiene que sumarse, y la BD no lo impide.
  describe("un indicador que es el peso de otras reglas", () => {
    const USOS = [{ uso: "eje normalizacion=per_capita" }, { uso: "indicador renta" }];
    const conUsos = (texto: string) => {
      if (texto.includes("regla_agregacion_expresion")) return USOS;
      if (texto.includes("agregacion = 'suma'")) return [{ "?column?": 1 }];
      if (texto.includes("UPDATE")) return Object.assign([], { count: 1 });
      return [];
    };

    it("no puede dejar de sumarse: 400 con el campo y quién lo usa, sin escribir", async () => {
      bd.responder = conUsos;
      const media = { ...BASE, ...MEDIA, peso_indicador: "superficie" };
      for (const cuerpo of [media, { ...BASE, magnitud: "intensiva", agregacion: "no_agregable" }]) {
        bd.consultas = [];
        const r = await PATCH(pide("PATCH", "/api/admin/indicadores/poblacion", cuerpo), params("poblacion"));
        expect(r.status).toBe(400);
        const j = await r.json();
        expect(j.issues).toEqual([{ code: "custom", path: ["agregacion"], message: "peso_en_uso" }]);
        expect(j.usos).toEqual(["eje normalizacion=per_capita", "indicador renta"]);
        expect(consultasDeUsos().map((c) => c.valores)).toEqual([["poblacion", "poblacion", "poblacion", "poblacion"]]);
        expect(escrituras()).toEqual([]);
      }
      expect(invalidarMetaDato).not.toHaveBeenCalled();
    });

    it("seguir sumando no pregunta y se guarda", async () => {
      bd.responder = conUsos;
      const r = await PATCH(pide("PATCH", "/api/admin/indicadores/poblacion", { ...BASE, ...SUMA }), params("poblacion"));
      expect(r.status).toBe(200);
      expect(consultasDeUsos()).toEqual([]);
      expect(escrituras()).toHaveLength(1);
    });

    it("si no es el peso de nadie, puede dejar de sumarse", async () => {
      const r = await PATCH(
        pide("PATCH", "/api/admin/indicadores/tasa", { ...BASE, magnitud: "indice", agregacion: "no_agregable" }),
        params("tasa"),
      );
      expect(r.status).toBe(200);
      expect(consultasDeUsos()).toHaveLength(1);
    });
  });
});

describe("GET /api/admin/indicadores", () => {
  it("lee la regla por `to_jsonb`, que no rompe con una BD anterior a la 161", async () => {
    const fila = {
      codigo: "pib", nombre: "PIB", unidad_defecto: "€", descripcion: "", n_series: 3,
      magnitud: "extensiva", agregacion: "suma", peso_indicador: null, peso_dimensiones: {}, peso_hereda: [],
    };
    bd.responder = () => [fila];
    const r = await GET();
    expect(await r.json()).toEqual([fila]);
    const [lectura] = bd.consultas;
    expect(lectura.texto).toContain("to_jsonb(i)");
    expect(lectura.texto).not.toMatch(/i\.(magnitud|agregacion|peso_)/);
  });
});
