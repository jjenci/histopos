// @vitest-environment node
//
// El registro de proveedores de faceta (fase 6, H8): una faceta la sirve quien se registra para su
// tipo, sin que el núcleo la nombre. Aquí, una faceta sintética registrada en el propio test: su
// conteo, su página, la forma de su cursor y que, sin proveedor, una faceta que el núcleo no sirve
// sale vacía (la de un dominio apagado). Los dominios no se cargan: su registro está sustituido.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => {
  const sql = () => Object.assign(Promise.resolve([{ n: 0 }]), {});
  return { sql: Object.assign(sql, { unsafe: () => Promise.resolve([]) }) };
});
const dominios = vi.hoisted(() => ({ cargas: 0 }));
vi.mock("@/lib/dominios/servidor", () => ({
  registrarFacetasDeDominios: () => {
    dominios.cargas++;
  },
}));

import { contarFaceta, facetaPublica, paginaFaceta, proveedorDeFaceta, registrarProveedorFaceta, type ProveedorFaceta } from "@/lib/agentes/facetas";
import { CACHE_PUBLICA, responderAgentes } from "@/lib/agentes/respuesta";
import { codificarCursor } from "@/lib/agentes/cursor";
import { FILTROS_VACIOS } from "@/lib/agentes/filtros";
import type { AgenteResuelto } from "@/lib/agentes/registro";

const FACETA = { clave: "sintetica", tipo: "sintetica", rol: null, label: "Sintética", descripcion: "", orden: 1 };
const AGENTE = {
  tipo: { clave: "entidad", label_sing: "Entidad", facetas: [FACETA] },
  urn: { tipo: "entidad", esquema: "id", codigo: "7" },
  urnCanonico: "entidad:id:7",
  pk: 7,
} as unknown as AgenteResuelto;

const quitar: Array<() => void> = [];
afterEach(() => {
  while (quitar.length) quitar.pop()!();
});

function sintetica(): ProveedorFaceta & { pedidas: unknown[][] } {
  const pedidas: unknown[][] = [];
  return {
    pedidas,
    contar: async (a, fac, f) => {
      pedidas.push(["contar", a.pk, fac.clave, f]);
      return 3;
    },
    pagina: async (a, _fac, _f, o, n, c) => {
      pedidas.push(["pagina", a.pk, o.fecha, n, c]);
      return { columnas: [{ clave: "x", label: "X" }], filas: [{ x: 1 }], cursor: null };
    },
    formaCursor: (_fac, o) => (o.fecha !== undefined ? null : { k: ["texto"], id: "entero" }),
  };
}

describe("registro de proveedores de faceta", () => {
  it("una faceta registrada la sirve su proveedor: conteo y página, con sus opciones", async () => {
    const p = sintetica();
    quitar.push(registrarProveedorFaceta("sintetica", p));
    expect(await contarFaceta(AGENTE, FACETA as never, FILTROS_VACIOS)).toBe(3);
    const pagina = await paginaFaceta(AGENTE, "sintetica", FILTROS_VACIOS, { limite: 5, fecha: "1900-07-01" });
    expect(pagina).toEqual({ faceta: FACETA, columnas: [{ clave: "x", label: "X" }], filas: [{ x: 1 }], cursor: null });
    expect(p.pedidas).toEqual([
      ["contar", 7, "sintetica", FILTROS_VACIOS],
      ["pagina", 7, "1900-07-01", 5, null],
    ]);
    // Registrada, no hace falta cargar los dominios.
    expect(dominios.cargas).toBe(0);
  });

  it("el cursor se valida con la forma que dice el proveedor antes de llegarle", async () => {
    const p = sintetica();
    quitar.push(registrarProveedorFaceta("sintetica", p));
    const bueno = codificarCursor({ k: "abc", id: "12" });
    await paginaFaceta(AGENTE, "sintetica", FILTROS_VACIOS, { cursor: bueno });
    expect(p.pedidas.at(-1)).toEqual(["pagina", 7, undefined, 50, { k: "abc", id: "12" }]);
    const malo = codificarCursor({ k: "abc", id: "no-entero" });
    await expect(paginaFaceta(AGENTE, "sintetica", FILTROS_VACIOS, { cursor: malo })).rejects.toThrow(/cursor/);
    // En una fecha, el proveedor dice que no pagina: el cursor no se lee.
    await paginaFaceta(AGENTE, "sintetica", FILTROS_VACIOS, { cursor: malo, fecha: null });
    expect(p.pedidas.at(-1)).toEqual(["pagina", 7, null, 50, null]);
  });

  it("sin proveedor, una faceta que el núcleo no sirve no tiene filas (un dominio apagado)", async () => {
    expect(await proveedorDeFaceta("sintetica")).toBeUndefined();
    expect(dominios.cargas).toBe(1);
    expect(await contarFaceta(AGENTE, FACETA as never, FILTROS_VACIOS)).toBe(0);
    expect(await paginaFaceta(AGENTE, "sintetica", FILTROS_VACIOS)).toEqual({ faceta: FACETA, columnas: [], filas: [], cursor: null });
    // Los dominios se cargan una vez.
    expect(dominios.cargas).toBe(1);
  });

  it("quitarlo deja de servirla", async () => {
    const quita = registrarProveedorFaceta("sintetica", sintetica());
    expect(await proveedorDeFaceta("sintetica")).toBeDefined();
    quita();
    expect(await proveedorDeFaceta("sintetica")).toBeUndefined();
  });
});

describe("caché de una faceta pública (fase 6, H8)", () => {
  it("la faceta es pública solo si su proveedor lo declara con esas opciones", async () => {
    const p = { ...sintetica(), publica: (o: { fecha?: string | null }) => o.fecha !== undefined };
    quitar.push(registrarProveedorFaceta("sintetica", p));
    expect(await facetaPublica(AGENTE, "sintetica", { fecha: null })).toBe(true);
    expect(await facetaPublica(AGENTE, "sintetica", {})).toBe(false);
    quitar.pop()!();
    quitar.push(registrarProveedorFaceta("sintetica", sintetica()));
    expect(await facetaPublica(AGENTE, "sintetica", { fecha: null })).toBe(false);
  });

  it("responderAgentes pone la caché pública solo a una respuesta buena que lo pida; lo demás, no-store", async () => {
    expect((await responderAgentes(async () => ({}), () => true)).headers.get("Cache-Control")).toBe(CACHE_PUBLICA);
    expect((await responderAgentes(async () => ({}))).headers.get("Cache-Control")).toMatch(/no-store/);
    expect((await responderAgentes(async () => ({}), () => false)).headers.get("Cache-Control")).toMatch(/no-store/);
    const fallo = await responderAgentes(async () => {
      throw new Error("x");
    }, () => true);
    expect(fallo.status).toBe(500);
    expect(fallo.headers.get("Cache-Control")).toMatch(/no-store/);
  });

  it("las tres facetas del histórico son públicas en una fecha (el Inspector) y no en el explorador", async () => {
    const { facetasHistoricas } = await import("@/lib/dominios/historico/servidor/facetas");
    for (const tipo of ["ficha", "cronologia", "relaciones"]) {
      expect(facetasHistoricas[tipo]!.publica?.({ fecha: "1900-07-01" }), tipo).toBe(true);
      expect(facetasHistoricas[tipo]!.publica?.({ fecha: null }), tipo).toBe(true);
      expect(facetasHistoricas[tipo]!.publica?.({}), tipo).toBe(false);
    }
  });
});
