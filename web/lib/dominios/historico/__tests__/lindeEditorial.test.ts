// @vitest-environment node
//
// La linde editorial (154) en la ficha histórica: textos puros y la consulta, que
// tiene que tolerar una BD sin el catálogo `hist.linde_editorial`.

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  claveDeSrcRef,
  esSrcRefEditorial,
  etiquetaConfianza,
  textoEstadoOhm,
  textoLindeEditorial,
} from "@/lib/core/lindeEditorial";

describe("src_ref editorial", () => {
  it("reconoce editorial:<clave> y saca la clave", () => {
    expect(esSrcRefEditorial("editorial:chile_1898_puna")).toBe(true);
    expect(claveDeSrcRef("editorial:chile_1898_puna")).toBe("chile_1898_puna");
  });
  it("lo demás no lo es", () => {
    for (const v of ["ohm_relation:123", "editorial:", "", null, undefined, "x editorial:y"]) {
      expect(esSrcRefEditorial(v)).toBe(false);
      expect(claveDeSrcRef(v)).toBeNull();
    }
  });
});

describe("textos", () => {
  it("la confianza va en español y lo desconocido tal cual", () => {
    expect(etiquetaConfianza("certain")).toBe("cierta");
    expect(etiquetaConfianza("probable")).toBe("probable");
    expect(etiquetaConfianza("possible")).toBe("posible");
    expect(etiquetaConfianza("doubtful")).toBe("dudosa");
    expect(etiquetaConfianza("rara")).toBe("rara");
  });
  it("«Linde editorial · confianza X · nota»", () => {
    expect(textoLindeEditorial({ confianza: "probable", nota: "Cosida con la Puna de Atacama" })).toBe(
      "Linde editorial · confianza probable · Cosida con la Puna de Atacama",
    );
  });
  it("sin nota (BD sin catálogo) o con nota en blanco, no deja huecos", () => {
    expect(textoLindeEditorial({ confianza: "doubtful", nota: null })).toBe("Linde editorial · confianza dudosa");
    expect(textoLindeEditorial({ confianza: "doubtful", nota: "  " })).toBe("Linde editorial · confianza dudosa");
  });
  it("el estado respecto a OHM solo habla de pendiente y enviado", () => {
    expect(textoEstadoOhm("pendiente")).toBe("pendiente de contribuir a OHM");
    expect(textoEstadoOhm("enviado")).toContain("enviada a OHM");
    for (const v of ["en_ohm", "retirada", "no_contribuible", null]) expect(textoEstadoOhm(v)).toBeNull();
  });
});

// ── La consulta, con sql sustituido ─────────────────────────────────────────

type Plantilla = { texto: string; valores: unknown[] };
const llamadas: Plantilla[] = [];
let respuestas: Array<unknown[] | Error> = [];
vi.mock("@/lib/db", () => ({
  sql: (strings: TemplateStringsArray, ...valores: unknown[]) => {
    llamadas.push({ texto: strings.join("?"), valores });
    const r = respuestas.shift();
    if (r instanceof Error) return Promise.reject(r);
    return Promise.resolve(r ?? []);
  },
}));

const POLITY = "11111111-1111-1111-1111-111111111111";
const FILA = { src_ref: "editorial:chile_1898_puna", confidence: "probable", fuente: "Editorial", licencia: "CC0-1.0" };

beforeEach(() => {
  llamadas.length = 0;
  respuestas = [];
});

describe("getLindeEditorialHist", () => {
  it("sin fecha devuelve null sin tocar la BD", async () => {
    const { getLindeEditorialHist } = await import("@/lib/dominios/historico/servidor/lindeEditorial");
    expect(await getLindeEditorialHist(POLITY, null)).toBeNull();
    expect(llamadas).toHaveLength(0);
  });

  it("sin linde editorial (o sin la 154) devuelve null y no mira linde_editorial", async () => {
    const { getLindeEditorialHist } = await import("@/lib/dominios/historico/servidor/lindeEditorial");
    respuestas = [[]];
    expect(await getLindeEditorialHist(POLITY, "1899-01-15")).toBeNull();
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].valores).toEqual([POLITY, "1899-01-15", "1899-01-15"]);
    expect(llamadas.some((c) => c.texto.includes("linde_editorial"))).toBe(false);
  });

  it("con linde y sin tabla del catálogo: nota null", async () => {
    const { getLindeEditorialHist } = await import("@/lib/dominios/historico/servidor/lindeEditorial");
    respuestas = [[FILA], [{ ok: false }]];
    expect(await getLindeEditorialHist(POLITY, "1899-01-15")).toEqual({
      clave: "chile_1898_puna", confianza: "probable", nota: null, fuente: "Editorial", licencia: "CC0-1.0", ohmEstado: null,
    });
    expect(llamadas).toHaveLength(2);
  });

  it("con la tabla desapareciendo a mitad (42P01): nota null, sin lanzar", async () => {
    const { getLindeEditorialHist } = await import("@/lib/dominios/historico/servidor/lindeEditorial");
    respuestas = [[FILA], [{ ok: true }], Object.assign(new Error("no existe"), { code: "42P01" })];
    const r = await getLindeEditorialHist(POLITY, "1899-01-15");
    expect(r).toMatchObject({ clave: "chile_1898_puna", nota: null, ohmEstado: null });
  });

  it("otro error de la BD sí se propaga", async () => {
    const { getLindeEditorialHist } = await import("@/lib/dominios/historico/servidor/lindeEditorial");
    respuestas = [[FILA], [{ ok: true }], Object.assign(new Error("permiso"), { code: "42501" })];
    await expect(getLindeEditorialHist(POLITY, "1899-01-15")).rejects.toThrow("permiso");
  });

  it("con linde y catálogo: todos los campos", async () => {
    const { getLindeEditorialHist } = await import("@/lib/dominios/historico/servidor/lindeEditorial");
    respuestas = [[FILA], [{ ok: true }], [{ nota: "Cosida con la Puna", ohm_estado: "pendiente" }]];
    expect(await getLindeEditorialHist(POLITY, "1899-01-15")).toEqual({
      clave: "chile_1898_puna", confianza: "probable", nota: "Cosida con la Puna", fuente: "Editorial", licencia: "CC0-1.0", ohmEstado: "pendiente",
    });
    expect(llamadas[2].valores).toEqual(["chile_1898_puna"]);
  });

  it("clave en el catálogo ausente (fila sin catálogo): nota null", async () => {
    const { getLindeEditorialHist } = await import("@/lib/dominios/historico/servidor/lindeEditorial");
    respuestas = [[FILA], [{ ok: true }], []];
    expect(await getLindeEditorialHist(POLITY, "1899-01-15")).toMatchObject({ nota: null, ohmEstado: null });
  });
});
