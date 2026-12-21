// @vitest-environment node
//
// Las tablas de «Licencias y créditos» (`lib/legal/fuentesServidas.ts`): solo lista lo que la
// puerta de licencias sirve (una fuente sin `redistribuible` en firme no sale; una capa no
// comercial, solo si el servidor las sirve), aguanta una BD sin las tablas opcionales y se
// memoiza una hora sin guardar los fallos. La BD se sustituye.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Filas = Record<string, unknown>[];
const TABLAS = ["raw.raw_sources", "indicadores.fuente_serie", "world.dataset_unit", "hist.v_interpretacion_licencia"] as const;
type Tabla = (typeof TABLAS)[number];

const respuestas = new Map<Tabla, Filas | Error>();
const pedidas: Tabla[] = [];

vi.mock("@/lib/db", () => ({
  // `sql` como plantilla etiquetada: se reconoce la consulta por la tabla de su FROM.
  sql: (trozos: TemplateStringsArray) => {
    const texto = trozos.join(" ");
    const tabla = TABLAS.find((t) => texto.includes(`FROM ${t}`));
    if (!tabla) return Promise.reject(new Error(`consulta inesperada: ${texto}`));
    pedidas.push(tabla);
    const r = respuestas.get(tabla) ?? [];
    return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
  },
}));

import { TTL_FUENTES_MS, fuentesServidasMemo, getFuentesServidas, olvidarFuentesServidas } from "@/lib/legal/fuentesServidas";

const fuente = (id: string, flags: { redistribuible: boolean | null; comercial?: boolean | null }) => ({
  source_id: id,
  provider: id.toUpperCase(),
  name: `Dataset ${id}`,
  license: "CC BY 4.0",
  official_url: `https://${id}.example`,
  evidence_url: `https://${id}.example/licencia`,
  leida_el: "2026-11-04",
  attribution_text: null,
  derivable: true,
  copyleft: false,
  licencia_clasificacion: "evidencia",
  comercial: true,
  ...flags,
});

const historica = (clave: string, comercial: boolean) => ({
  interpretacion: clave,
  label: clave,
  atribucion: `Atribución literal de ${clave}`,
  licencia_spdx: comercial ? "CC-BY-4.0" : "CC-BY-NC-SA-4.0",
  licencia_url: "https://licencia.example",
  origen_url: "https://origen.example",
  aviso: null,
  comercial,
  no_comercial: !comercial,
});

beforeEach(() => {
  respuestas.clear();
  pedidas.length = 0;
  olvidarFuentesServidas();
  vi.stubEnv("DATAMAPS_MONETIZA", "");
  vi.stubEnv("DATAMAPS_PERMITIR_NO_COMERCIAL", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("getFuentesServidas", () => {
  it("solo lista las fuentes que la puerta sirve: `redistribuible` tiene que constar en firme", async () => {
    respuestas.set("raw.raw_sources", [
      fuente("abierta", { redistribuible: true }),
      fuente("cerrada", { redistribuible: false }),
      fuente("sinconstar", { redistribuible: null }),
      fuente("nocomercial", { redistribuible: true, comercial: false }),
    ]);
    const r = await getFuentesServidas();
    expect(r.fuentes.map((f) => f.sourceId)).toEqual(["abierta", "nocomercial"]);
    expect(r.fuentes[0]).toMatchObject({
      proveedor: "ABIERTA",
      licencia: "CC BY 4.0",
      evidenciaUrl: "https://abierta.example/licencia",
      leidaEl: "2026-11-04",
      flags: { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" },
    });
    expect([...pedidas].sort()).toEqual([...TABLAS].sort());
  });

  it("si el sitio monetiza, lo que no deja uso comercial tampoco se lista", async () => {
    vi.stubEnv("DATAMAPS_MONETIZA", "1");
    respuestas.set("raw.raw_sources", [
      fuente("abierta", { redistribuible: true }),
      fuente("nocomercial", { redistribuible: true, comercial: false }),
    ]);
    expect((await getFuentesServidas()).fuentes.map((f) => f.sourceId)).toEqual(["abierta"]);
  });

  it("las fronteras históricas no comerciales solo salen si este servidor las sirve", async () => {
    respuestas.set("hist.v_interpretacion_licencia", [historica("libre", true), historica("nc", false)]);
    expect((await getFuentesServidas()).historicas.map((h) => h.clave)).toEqual(["libre"]);
    vi.stubEnv("DATAMAPS_PERMITIR_NO_COMERCIAL", "true");
    const con = (await getFuentesServidas()).historicas;
    expect(con.map((h) => h.clave)).toEqual(["libre", "nc"]);
    expect(con[1]).toMatchObject({ atribucion: "Atribución literal de nc", licencia: "CC-BY-NC-SA-4.0" });
  });

  it("una BD sin las tablas opcionales no rompe la página: esas tablas salen vacías", async () => {
    respuestas.set("raw.raw_sources", [fuente("abierta", { redistribuible: true })]);
    respuestas.set(
      "world.dataset_unit",
      Object.assign(new Error('relation "world.dataset_unit" does not exist'), { code: "42P01" }),
    );
    respuestas.set(
      "hist.v_interpretacion_licencia",
      Object.assign(new Error('relation "hist.v_interpretacion_licencia" does not exist'), { code: "42P01" }),
    );
    const r = await getFuentesServidas();
    expect(r.fuentes).toHaveLength(1);
    expect(r.fronteras).toEqual([]);
    expect(r.historicas).toEqual([]);
  });

  it("cualquier otro fallo de la BD se propaga (la página lo dice, no lo esconde)", async () => {
    respuestas.set("raw.raw_sources", Object.assign(new Error("connection refused"), { code: "ECONNREFUSED" }));
    await expect(getFuentesServidas()).rejects.toThrow("connection refused");
  });
});

describe("fuentesServidasMemo", () => {
  const vacia = { fuentes: [], excepciones: [], fronteras: [], historicas: [] };

  it("una hora en memoria; después se vuelve a leer", async () => {
    const leer = vi.fn(async () => vacia);
    await fuentesServidasMemo(1000, leer);
    await fuentesServidasMemo(1000 + TTL_FUENTES_MS - 1, leer);
    expect(leer).toHaveBeenCalledTimes(1);
    await fuentesServidasMemo(1000 + TTL_FUENTES_MS, leer);
    expect(leer).toHaveBeenCalledTimes(2);
  });

  it("un fallo no se guarda: la siguiente visita lo intenta otra vez", async () => {
    const leer = vi
      .fn<() => Promise<typeof vacia>>()
      .mockRejectedValueOnce(new Error("sin BD"))
      .mockResolvedValueOnce(vacia);
    await expect(fuentesServidasMemo(1000, leer)).rejects.toThrow("sin BD");
    // El olvido va en un microtask posterior al rechazo.
    await Promise.resolve();
    expect(await fuentesServidasMemo(1001, leer)).toBe(vacia);
    expect(leer).toHaveBeenCalledTimes(2);
  });
});
