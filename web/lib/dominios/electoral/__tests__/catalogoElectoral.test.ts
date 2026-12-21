// @vitest-environment node
//
// Lo que el electoral aporta a `/api/catalogo` (fase 5, P3a), con las filas de la BD del PC en la 181
// grabadas (`_catalogoBd.ts`): la forma de cada parte, que todo sale de la BD (ni un id, sigla o
// rótulo en el código: aquí tampoco, se comparan con las filas), qué consulta hace cada petición, y
// que con el dominio apagado su bloque no sale y no se consulta nada.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BD, FILAS_CONSULTA_DEFECTO, FILAS_PARTIDO, FILAS_PERIODO, FILAS_VOCABULARIO, PUBLICADO } from "./_catalogoBd";
import reglasBd from "@/lib/__tests__/fixtures/familias/reglas.json";
import { manifiestoElectoral } from "../manifiesto";
import { olvidarVeredictos } from "../servidor/veredicto";
import { veredictosAnotados } from "./_reparto";

vi.mock("@/lib/db", async () => (await import("./_catalogoBd")).moduloDb());

const ID = manifiestoElectoral.id;
const ENTORNO = process.env.NEXT_PUBLIC_DOMINIOS_APAGADOS;

beforeEach(() => {
  BD.periodos = FILAS_PERIODO;
  BD.consultas = [];
  olvidarVeredictos();
});
afterEach(() => {
  if (ENTORNO === undefined) delete process.env.NEXT_PUBLIC_DOMINIOS_APAGADOS;
  else process.env.NEXT_PUBLIC_DOMINIOS_APAGADOS = ENTORNO;
});

async function pedir(consulta: string) {
  const { GET } = await import("@/app/api/catalogo/route");
  const { NextRequest } = await import("next/server");
  return GET(new NextRequest(`http://x/api/catalogo${consulta}`));
}

type Bloque = {
  periodos?: {
    id: string | null;
    orden: number | null;
    rotulo: string | null;
    tiers: unknown[];
    periodos: { id: string; regla: unknown; veredicto: Record<string, unknown>; capacidades: Record<string, unknown> }[];
  }[];
  niveles?: Record<string, unknown[]>;
  vocabulario?: Record<string, { clave: string; rotulo: string; motor?: boolean }[]>;
  partidos?: { jurisdiccion: string; sigla: string; color: string | null; origen_color: string }[];
};
const bloque = async (r: Response) => ((await r.json()) as { dominios: Record<string, Bloque> }).dominios[ID];

describe("/api/catalogo con el dominio electoral", () => {
  it("sin parámetros: periodos, niveles y vocabulario, con caché, ETag y sin partidos", async () => {
    const r = await pedir("");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("public, max-age=300, s-maxage=3600");
    expect(r.headers.get("etag")).toMatch(/^W\//);
    const b = (await bloque(r))!;
    expect(Object.keys(b)).toEqual(["periodos", "niveles", "vocabulario"]);
    // Una sola lectura de las elecciones (con los niveles), una del vocabulario, una de los valores por
    // defecto de las plantillas (P10b), una de los niveles de cada jurisdicción (P9b) y, la primera vez,
    // las tres de lo publicado para el veredicto (regla, circunscripciones, resultados); los partidos y
    // las familias, no.
    expect(BD.consultas.map((c) => c.texto.match(/elections\.\w+/)![0]).sort()).toEqual([
      "elections.eleccion",
      "elections.resultado",
      "elections.v_consulta_defecto",
      "elections.v_eleccion_niveles",
      "elections.v_eleccion_periodo",
      "elections.v_regla_circunscripcion",
      "elections.vocabulario",
    ]);
  });

  it("periodos por jurisdicción: lo de la jurisdicción una vez, sus elecciones en el orden de la lectura", async () => {
    const b = (await bloque(await pedir("?partes=periodos")))!;
    const jurs = b.periodos!;
    const ids = [...new Set(FILAS_PERIODO.map((f) => f.jurisdiccion_id))];
    expect(jurs.map((j) => j.id)).toEqual(ids);
    const primera = FILAS_PERIODO[0]!;
    const j = jurs[0]!;
    expect(j.orden).toBe(primera.orden);
    expect(j.rotulo).toBe(primera.rotulo_camara);
    expect(j.periodos.map((p) => p.id)).toEqual(FILAS_PERIODO.filter((f) => f.jurisdiccion_id === j.id).map((f) => f.id));
    // La regla del periodo lleva además su base y desde cuándo rige.
    expect(j.periodos[0]!.regla).toEqual({
      ...(primera.regla as object),
      umbral_base: primera.regla_umbral_base,
      vigente_desde: primera.regla_vigente_desde,
    });
    // Solo `periodos`: la lectura sin la columna cara, el vocabulario (qué métodos tiene el motor, para
    // el veredicto; no sale), los valores por defecto de las plantillas (P10b) y lo publicado; nada más.
    expect(Object.keys(b)).toEqual(["periodos"]);
    expect(BD.consultas).toHaveLength(6);
    expect(BD.consultas[0]!.texto).toContain("elections.v_eleccion_periodo");
    expect(BD.consultas[0]!.texto).not.toContain("p.niveles");
  });

  it("cada periodo con su veredicto y sus capacidades: las 10 generales reproducen (P4) y se simulan", async () => {
    const b = (await bloque(await pedir("?partes=periodos")))!;
    const periodos = b.periodos!.flatMap((j) => j.periodos);
    const anotados = new Map(veredictosAnotados().map((a) => [a.eleccion, a]));
    expect(periodos).toHaveLength(10);
    for (const p of periodos) {
      const a = anotados.get(p.id)!;
      expect(p.veredicto).toEqual({
        veredicto: a.veredicto,
        motivo: null,
        comparadas: expect.any(Number),
        diferencias: Number(a.diferencias),
        fijas: Number(a.fijas),
      });
      expect(p.capacidades).toEqual({ simulable: true, motivo: null });
    }
    // Memorizado: la segunda petición no vuelve a leer lo publicado.
    BD.consultas = [];
    await pedir("?partes=periodos");
    expect(BD.consultas.map((c) => c.texto.match(/elections\.\w+/)![0]).sort()).toEqual([
      "elections.v_consulta_defecto",
      "elections.v_eleccion_periodo",
      "elections.vocabulario",
    ]);
  });

  it("sin resultados por circunscripción, ni regla que comprobar: no se simula, con su motivo", async () => {
    BD.publicado = new Map();
    try {
      const b = (await bloque(await pedir("?partes=periodos")))!;
      const p = b.periodos![0]!.periodos[0]!;
      expect(p.veredicto).toMatchObject({ veredicto: "sin_resultados" });
      expect(p.capacidades).toEqual({ simulable: false, motivo: "sin_resultados" });
    } finally {
      BD.publicado = PUBLICADO;
    }
  });

  it("niveles por elección, de la columna de la vista", async () => {
    const b = (await bloque(await pedir("?partes=niveles")))!;
    expect(Object.keys(b.niveles!)).toEqual(FILAS_PERIODO.map((f) => f.id));
    expect(b.niveles![FILAS_PERIODO[0]!.id as string]).toEqual(FILAS_PERIODO[0]!.niveles);
  });

  it("vocabulario por tipo en su orden; `motor` solo en el tipo que lo usa", async () => {
    const b = (await bloque(await pedir("?partes=vocabulario")))!;
    const voc = b.vocabulario!;
    const tipos = [...new Set(FILAS_VOCABULARIO.map((f) => f.tipo as string))];
    expect(Object.keys(voc)).toEqual(tipos);
    for (const t of tipos) {
      const filas = FILAS_VOCABULARIO.filter((f) => f.tipo === t);
      expect(voc[t]!.map((e) => e.clave)).toEqual(filas.map((f) => f.clave));
      const conMotor = filas.some((f) => f.motor === true);
      expect(voc[t]!.every((e) => ("motor" in e) === conMotor)).toBe(true);
    }
    expect(Object.values(voc).some((es) => es.some((e) => e.motor === true))).toBe(true);
  });

  it("partidos solo si se piden; `jurisdiccion` acota la consulta", async () => {
    const b = (await bloque(await pedir(`?partes=partidos&jurisdiccion=${FILAS_PARTIDO[0]!.jurisdiccion}`)))!;
    expect(b.partidos).toEqual(FILAS_PARTIDO);
    expect(BD.consultas).toHaveLength(1);
    expect(BD.consultas[0]!.texto).toMatch(/WHERE p\.jurisdiccion_id = \$1/);
    expect(BD.consultas[0]!.params).toEqual([FILAS_PARTIDO[0]!.jurisdiccion]);
  });

  it("familias solo si se piden: las reglas de la BD por jurisdicción; `jurisdiccion` suma las suyas a las de todas", async () => {
    const b = (await bloque(await pedir("?partes=familias")))! as Bloque & { familias?: unknown };
    expect(Object.keys(b)).toEqual(["familias"]);
    expect(b.familias).toEqual(reglasBd);
    expect(BD.consultas).toHaveLength(1);
    expect(BD.consultas[0]!.texto).toContain("elections.familia_sigla");
    BD.consultas = [];
    await pedir("?partes=familias&jurisdiccion=ES-CD");
    expect(BD.consultas[0]!.texto).toMatch(/WHERE f\.jurisdiccion_id IS NULL OR f\.jurisdiccion_id = \$1/);
  });

  it("cada jurisdicción de los periodos con los valores por defecto de sus plantillas (P10b)", async () => {
    const b = (await bloque(await pedir("?partes=periodos")))! as Bloque & { periodos: { id: string; consulta_defecto: unknown }[] };
    for (const j of b.periodos) {
      const fila = FILAS_CONSULTA_DEFECTO.find((f) => f.jurisdiccion_id === j.id)!;
      expect(j.consulta_defecto).toEqual(Object.fromEntries(Object.entries(fila).filter(([k]) => k !== "jurisdiccion_id")));
    }
  });

  it("400 con una parte que no existe", async () => {
    const r = await pedir("?partes=capacidades");
    expect(r.status).toBe(400);
    expect(((await r.json()) as { errores: string[] }).errores[0]).toMatch(/capacidades/);
    expect(BD.consultas).toHaveLength(0);
  });

  it("jurisdicciones con orden primero (por orden), las demás detrás por id", async () => {
    const base = FILAS_PERIODO[0]!;
    BD.periodos = [
      { ...base, id: "e1", jurisdiccion_id: "Z", orden: null },
      { ...base, id: "e2", jurisdiccion_id: "B", orden: 2, tiers_rotulo: null },
      { ...base, id: "e3", jurisdiccion_id: "A", orden: null },
      { ...base, id: "e4", jurisdiccion_id: "C", orden: 1, tiers_rotulo: { "2": "dos", "1": "uno" } },
    ];
    const b = (await bloque(await pedir("?partes=periodos")))!;
    expect(b.periodos!.map((j) => j.id)).toEqual(["C", "B", "A", "Z"]);
    expect(b.periodos![0]!.tiers).toEqual([{ tier: 1, rotulo: "uno" }, { tier: 2, rotulo: "dos" }]);
    expect(b.periodos![1]!.tiers).toEqual([]);
  });

  it("con el dominio apagado su bloque no sale y no se consulta nada", async () => {
    process.env.NEXT_PUBLIC_DOMINIOS_APAGADOS = ID;
    const r = await pedir(`?dominio=${ID}&partes=partidos`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ dominios: {} });
    expect((await pedir("")).status).toBe(200);
    expect(BD.consultas).toHaveLength(0);
  });

  it("un fallo transitorio de la BD es un 503, no un 500", async () => {
    BD.periodos = new Proxy([], {
      get() {
        throw Object.assign(new Error("tiempo agotado"), { code: "57014" });
      },
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await pedir("?partes=periodos");
    expect(r.status).toBe(503);
    error.mockRestore();
  });
});
