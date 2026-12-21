// El panel Grupos no enseña la clave interna de un miembro sin nombre (generalización, fase 7, R39).
import { describe, expect, it } from "vitest";
import { filaSinNombre, nombreVisibleDeMiembro } from "@/lib/core/nombreMiembro";
import { t } from "@/lib/i18n";

const SIN = "Ubicación sin nombre";

describe("nombre visible de un miembro de grupo", () => {
  it("un miembro de otro nivel sin fila cargada: su nombre por la clave o el texto neutro, nunca `id:N`", () => {
    const fila = { codigo: "id:283101", item: null };
    const m = { nivel: "provincia", codigo: "id:283101" };
    expect(filaSinNombre(fila, m)).toBe(true);
    // Antes la lista enseñaba `id:283101`.
    expect(nombreVisibleDeMiembro(fila, m, null, SIN)).toBe(SIN);
    expect(nombreVisibleDeMiembro(fila, m, "Burgos", SIN)).toBe("Burgos");
  });

  it("una fila reconstruida con el código por nombre tampoco lo enseña", () => {
    const fila = { codigo: "id:283101", item: { nombre: "id:283101" } };
    const m = { nivel: "provincia", codigo: "id:283101" };
    expect(filaSinNombre(fila, m)).toBe(true);
    expect(nombreVisibleDeMiembro(fila, m, null, SIN)).toBe(SIN);
    // Un código desnudo del miembro (`09`) o un agregado tampoco son nombres.
    const desnudo = { codigo: "AGG:ccaa:09", item: { nombre: "09" } };
    expect(nombreVisibleDeMiembro(desnudo, { nivel: "ccaa", codigo: "09" }, null, SIN)).toBe(SIN);
  });

  it("un resuelto que es una clave no cuenta como nombre", () => {
    expect(nombreVisibleDeMiembro({ codigo: "x", item: null }, { nivel: "1", codigo: "id:7" }, "id:7", SIN)).toBe(SIN);
  });

  it("con nombre de verdad en la fila, el de la fila (lo de hoy)", () => {
    const fila = { codigo: "09", item: { nombre: "Burgos" } };
    expect(filaSinNombre(fila, { nivel: "provincia", codigo: "09" })).toBe(false);
    expect(nombreVisibleDeMiembro(fila, { nivel: "provincia", codigo: "09" }, "Otra", SIN)).toBe("Burgos");
  });

  // El inglés lo exige el tipo `Diccionario` (tsc).
  it("el texto neutro está en el diccionario", () => {
    expect(t("paneles.grupos.miembroSinNombre", {}, "es")).toBe("Ubicación sin nombre");
  });
});
