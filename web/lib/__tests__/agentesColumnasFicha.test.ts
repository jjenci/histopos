// @vitest-environment node
//
// `columnasFicha` (fase 7, A5): qué columnas lee la ficha de un agente. La clave, la etiqueta y las
// públicas, cruzadas con las columnas reales del origen y en su orden; nunca una geometría.

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ sql: Object.assign(() => ({}), { unsafe: () => ({}) }) }));

import { columnasFicha, tipoClave } from "@/lib/agentes/registro";

const ENTIDAD = {
  pk: "id",
  campo_etiqueta: "nombre",
  campos_publicos: ["id", "nombre", "tipo", "vigencia", "entity_id", "origen_modelo", "codigo_legacy"],
  columnas_origen: {
    id: "bigint",
    entity_id: "uuid",
    tipo: "text",
    nombre: "text",
    vigencia: "daterange",
    origen_modelo: "text",
    codigo_legacy: "text",
    creado_en: "timestamp with time zone",
    actualizado_en: "timestamp with time zone",
    clase: "text",
    canonica_id: "bigint",
  },
};

describe("columnasFicha", () => {
  it("lee las públicas en el orden de la tabla y deja fuera las privadas", () => {
    expect(columnasFicha(ENTIDAD)).toEqual(["id", "entity_id", "tipo", "nombre", "vigencia", "origen_modelo", "codigo_legacy"]);
  });

  it("la clave y la etiqueta van aunque no estén marcadas públicas", () => {
    expect(columnasFicha({ ...ENTIDAD, campos_publicos: [] })).toEqual(["id", "nombre"]);
  });

  it("una pública que el origen (la vista de lectura) no tiene se queda fuera, no rompe", () => {
    expect(columnasFicha({ ...ENTIDAD, campos_publicos: ["tipo", "no_existe"] })).toEqual(["id", "tipo", "nombre"]);
  });

  it("nunca una geometría, aunque se marque pública", () => {
    const t = {
      ...ENTIDAD,
      campos_publicos: ["geom", "contorno", "tipo"],
      columnas_origen: { ...ENTIDAD.columnas_origen, geom: "geometry(MultiPolygon,4326)", contorno: "geography" },
    };
    expect(columnasFicha(t)).toEqual(["id", "tipo", "nombre"]);
  });

  it("descarta nombres que no son identificadores y no se fía del prototipo", () => {
    const t = {
      ...ENTIDAD,
      campos_publicos: ["constructor", "Tipo; DROP", "toString"],
      columnas_origen: { id: "bigint", nombre: "text", "Tipo; DROP": "text" },
    };
    expect(columnasFicha(t)).toEqual(["id", "nombre"]);
  });
});

describe("tipoClave", () => {
  it("da el tipo real de la clave si es un nombre de tipo sencillo", () => {
    expect(tipoClave(ENTIDAD)).toBe("bigint");
    expect(tipoClave({ pk: "codigo", columnas_origen: { codigo: "character varying(20)" } })).toBe("character varying(20)");
  });
  it("null si no lo sabe o el tipo no es sencillo", () => {
    expect(tipoClave({ pk: "x", columnas_origen: {} })).toBeNull();
    expect(tipoClave({ pk: "x", columnas_origen: { x: "text; DROP" } })).toBeNull();
    expect(tipoClave({ pk: "constructor", columnas_origen: {} })).toBeNull();
  });
});
