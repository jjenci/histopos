// @vitest-environment node
//
// El «detalle» de la lista pública del Explorador (tipos genéricos) solo sale de un campo público
// (`meta.campo.publico`, migración 185; fase 7). Antes se elegía el primer campo de texto listado
// sin mirar `publico`: un campo retirado de la ficha seguía saliendo en la lista.

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ sql: Object.assign(() => [], { unsafe: () => "" }) }));

import { campoDetalle } from "@/lib/agentes/lista";
import type { TipoCampo } from "@/lib/ingesta/tipos";

const campo = (clave: string, o: Partial<{ activo: boolean; en_listado: boolean; tipo: TipoCampo; publico: boolean }> = {}) => ({
  clave,
  activo: true,
  en_listado: true,
  tipo: "texto" as TipoCampo,
  publico: true,
  ...o,
});

describe("campoDetalle", () => {
  it("un campo privado en el listado delante de uno público: el detalle sale del público", () => {
    const campos = [campo("codigo"), campo("nombre"), campo("nota_interna", { publico: false }), campo("proveedor")];
    expect(campoDetalle(campos, "nombre", "codigo")?.clave).toBe("proveedor");
  });

  it("todos privados: ninguno (la fila va con detalle null)", () => {
    const campos = [campo("codigo"), campo("nombre"), campo("a", { publico: false }), campo("b", { publico: false })];
    expect(campoDetalle(campos, "nombre", "codigo")).toBeUndefined();
  });

  it("sigue sin tomar la etiqueta, la clave, los inactivos, los fuera del listado ni los que no son texto", () => {
    const campos = [
      campo("codigo"),
      campo("nombre"),
      campo("x", { activo: false }),
      campo("y", { en_listado: false }),
      campo("z", { tipo: "entero" }),
      campo("vale"),
    ];
    expect(campoDetalle(campos, "nombre", "codigo")?.clave).toBe("vale");
  });
});
