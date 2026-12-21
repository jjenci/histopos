// @vitest-environment node
//
// La ficha de agente lee solo la clave, la etiqueta y los campos públicos (`meta.campo.publico`,
// migración 185; fase 7, A5), sin `SELECT *`: una columna nueva de la tabla no se publica sola.
// Sin BD: `sql` es un doble que devuelve, de una fila completa, solo las columnas que se le piden.

import { describe, expect, it, vi } from "vitest";

/** La fila entera de `raw.raw_sources`, con lo privado. */
const { FILA, pedidas, textos } = vi.hoisted(() => ({ FILA: {
  source_id: "airef_datalab",
  name: "AIReF DataLab",
  provider: "AIReF",
  notes: "nota interna",
  ingestion_status: "pendiente",
  descarte_motivo: null,
  licencia_evidencia_id: 7,
  created_at: new Date("2026-01-02T03:04:05Z"),
} as Record<string, unknown>, pedidas: [] as string[][], textos: [] as string[] }));

vi.mock("@/lib/db", () => {
  const ident = (x: unknown) => ({ __ident: Array.isArray(x) ? x : [x] });
  const sql = (strings: unknown, ...values: unknown[]) => {
    if (!(Array.isArray(strings) && "raw" in (strings as object))) return ident(strings);
    const texto = (strings as string[]).join("?");
    textos.push(texto);
    if (/^\s*SELECT\s+\?\s+FROM/.test(texto)) {
      const cols = (values[0] as { __ident: string[] }).__ident;
      pedidas.push(cols);
      return Promise.resolve([Object.fromEntries(cols.filter((c) => c in FILA).map((c) => [c, FILA[c]]))]);
    }
    return Promise.resolve([]);
  };
  sql.unsafe = (s: string) => ({ __unsafe: s });
  return { sql };
});
vi.mock("@/lib/territorios/fronterasEn", () => ({ mapaHistDeEntidad: async () => null }));
vi.mock("@/lib/territorios/ubicaciones", () => ({ enLaCartografia: vi.fn(), leerContexto: vi.fn() }));
vi.mock("@/lib/territorios/jerarquiaVieja", () => ({ leerEscaleraVieja: vi.fn(), leerRaizVieja: vi.fn(), nivelesPorClave: vi.fn() }));
vi.mock("@/lib/catalogo/metaDatoServidor", () => ({ asegurarCartografias: async () => {} }));
// Las cuentas llegan al revés del orden de las facetas: la ficha las devuelve en el de las facetas.
vi.mock("@/lib/agentes/facetas", () => ({
  contarFaceta: (_a: unknown, fac: { orden: number }) => new Promise((r) => setTimeout(() => r(fac.orden), 30 - fac.orden * 10)),
}));

import { fichaAgente } from "@/lib/agentes/ficha";
import type { AgenteResuelto, TipoInterno } from "@/lib/agentes/registro";
import { FILTROS_VACIOS } from "@/lib/agentes/filtros";

const TIPO: TipoInterno = {
  id: 4,
  clave: "raw_source",
  label_sing: "Fuente",
  label_plur: "Fuentes",
  icono: null,
  descripcion: "",
  filas_estimadas: null,
  esquema_urn: "source_id",
  facetas: [
    { clave: "ficha", tipo: "ficha", rol: null, label: "Ficha", descripcion: "", orden: 0 },
    { clave: "datos", tipo: "datos", rol: "emisor", label: "Datos", descripcion: "", orden: 1 },
    { clave: "relaciones", tipo: "relaciones", rol: null, label: "Relaciones", descripcion: "", orden: 2 },
  ],
  esquema_fisico: "raw",
  tabla_fisica: "raw_sources",
  vista_lectura: null,
  pk: "source_id",
  campo_etiqueta: "name",
  campo_orden: "name",
  clase: "mapeado",
  campos_publicos: ["source_id", "name", "provider"],
  columnas_origen: {
    source_id: "text",
    name: "text",
    provider: "text",
    notes: "text",
    ingestion_status: "text",
    descarte_motivo: "text",
    licencia_evidencia_id: "bigint",
    created_at: "timestamp with time zone",
  },
};

describe("fichaAgente: solo campos públicos", () => {
  it("no pide ni devuelve un campo privado", async () => {
    const a: AgenteResuelto = {
      tipo: TIPO,
      urn: { tipo: "raw_source", esquema: "source_id", codigo: "airef_datalab" },
      urnCanonico: "raw_source:source_id:airef_datalab",
      pk: "airef_datalab",
    };
    const f = await fichaAgente(a, FILTROS_VACIOS);
    expect(pedidas.at(-1)).toEqual(["source_id", "name", "provider"]);
    expect(Object.keys(f.campos)).toEqual(["source_id", "name", "provider"]);
    for (const privado of ["notes", "ingestion_status", "descarte_motivo", "licencia_evidencia_id", "created_at"]) {
      expect(f.campos).not.toHaveProperty(privado);
    }
    expect(f.nombre).toBe("AIReF DataLab");
    expect(textos.some((t) => /SELECT\s+\*/.test(t))).toBe(false);
  });

  it("busca por la clave con su tipo (sin ::text en la columna) y da los conteos en el orden de las facetas", async () => {
    const a: AgenteResuelto = {
      tipo: TIPO,
      urn: { tipo: "raw_source", esquema: "source_id", codigo: "airef_datalab" },
      urnCanonico: "raw_source:source_id:airef_datalab",
      pk: "airef_datalab",
    };
    textos.length = 0;
    const f = await fichaAgente(a, FILTROS_VACIOS);
    expect(textos).toContain("? = ?::?");
    expect(textos.some((t) => t.includes("::text ="))).toBe(false);
    expect(Object.keys(f.conteos)).toEqual(["ficha", "datos", "relaciones"]);
    expect(f.conteos).toEqual({ ficha: 0, datos: 1, relaciones: 2 });
  });
});
