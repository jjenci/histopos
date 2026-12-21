// Fase 3, C6b: la rama de la raíz (`lib/core/raiz.ts`) y las filas por nivel del punto único
// (`lib/query/territorio/filasNivel.ts`), sobre la jerarquía cargada como en la app (la foto de
// `/api/hierarchy` con el mundo encima y los niveles servidos del mundo). Ningún nivel por su nombre en
// el código: aquí se fija qué deduce cada regla de la jerarquía de verdad.

import { describe, expect, it } from "vitest";
import {
  enLaRamaDeLaRaiz,
  nivelBajoLaRaiz,
  nivelBaseDeLaRaiz,
  nivelCompuestoEnCliente,
  nivelConFrontera,
  nivelesDeLaRama,
  sobreLaRaiz,
} from "@/lib/core/raiz";
import { conFilasVirtuales, filasPorNivel } from "@/lib/query/territorio/filasNivel";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { JERARQUIA_COMPUESTA, NIVELES_CARGADOS } from "./_nivelesCargados";
import type { Fila } from "@/lib/core/fila";

const H = JERARQUIA_COMPUESTA;
const cuales = (f: (n: string) => boolean) => NIVELES_CARGADOS.filter(f).sort();

describe("la rama de la raíz, por la jerarquía", () => {
  it("el primer nivel bajo la raíz son las comunidades y la base de composición, las provincias", () => {
    expect(nivelBajoLaRaiz(H)).toBe("ccaa");
    expect(nivelBaseDeLaRaiz(H)).toBe("provincia");
    expect(nivelesDeLaRama(H)).toEqual(["ccaa", "provincia"]);
  });

  it("cuelgan de la raíz por su rama las comunidades y lo de debajo; no el mundo ni las divisiones", () => {
    expect(cuales((n) => enLaRamaDeLaRaiz(n, H))).toEqual(["ccaa", "municipio", "provincia", "seccion"]);
  });

  it("miran desde la raíz hacia arriba los países y las subregiones", () => {
    expect(cuales((n) => sobreLaRaiz(n, H))).toEqual(["pais", "subregion"]);
  });

  it("la frontera de detalle opera sin ámbito en las comunidades, las provincias y los países", () => {
    expect(cuales((n) => nivelConFrontera(n, H))).toEqual(["ccaa", "pais", "provincia"]);
  });

  it("se recomponen en el cliente las comunidades y las subregiones (sus hijas, enumeradas); no la raíz ni las provincias", () => {
    expect(cuales((n) => nivelCompuestoEnCliente(n, H))).toEqual(["ccaa", "subregion"]);
  });

  it("sin jerarquía (aún no ha llegado), nada", () => {
    const vacia = buildHierarchy(undefined);
    expect(nivelBajoLaRaiz(vacia)).toBeNull();
    expect(nivelBaseDeLaRaiz(vacia)).toBeNull();
    expect(nivelesDeLaRama(vacia)).toEqual([]);
    expect(enLaRamaDeLaRaiz("provincia", vacia)).toBe(false);
    expect(nivelConFrontera("provincia", vacia)).toBe(false);
  });
});

const fila = (codigo: string, nombre = codigo): Fila => ({ id: 1, clave: codigo, nombre });

describe("las filas por nivel", () => {
  it("cada nivel con sus filas del escenario y, aparte, las reales; la primera entrada de un nivel gana", () => {
    const esc = [fila("a", "A*")];
    const reales = [fila("a")];
    const { filasNivel, niveles } = filasPorNivel([
      { nivel: "provincia", filas: esc, reales },
      { nivel: "provincia", filas: [fila("otra")] },
      { nivel: "ccaa", filas: [fila("c")] },
      { nivel: "municipio", filas: [] },
    ]);
    expect(filasNivel("provincia")).toBe(esc);
    expect(filasNivel("provincia", { real: true })).toBe(reales);
    // Sin reales aparte, las mismas.
    expect(filasNivel("ccaa", { real: true })).toBe(filasNivel("ccaa"));
    // Un nivel sin filas (o que no está) no tiene ninguna, y no cuenta entre los niveles.
    expect(filasNivel("municipio")).toEqual([]);
    expect(filasNivel("pais")).toEqual([]);
    expect(niveles).toEqual(["provincia", "ccaa"]);
  });

  it("las virtuales vivas del nivel se añaden como filas neutras; sin ellas, la MISMA lista", () => {
    const base = [fila("09", "Burgos")];
    expect(conFilasVirtuales(base, [], "provincia")).toBe(base);
    const otraDeNivel = [{ id: "c", nivel: "ccaa", label: "Otra", color: "#000", padre: null }];
    expect(conFilasVirtuales(base, otraDeNivel, "provincia")).toBe(base);
    const vivas = [
      { id: "v1", nivel: "provincia", label: "Enclave", color: "#000", padre: null },
      { id: "v2", nivel: "provincia", label: "Otro", color: "#000", padre: null },
    ];
    const con = conFilasVirtuales(base, vivas, "provincia");
    expect(con.map((f) => [f.clave, f.nombre])).toEqual([
      ["09", "Burgos"],
      ["VIR:v1", "Enclave"],
      ["VIR:v2", "Otro"],
    ]);
    // Neutras: identidad y nombre, sin campos de ningún dominio.
    expect(Object.keys(con[1]!).sort()).toEqual(["clave", "id", "nombre"]);
    // Una que ya viene en la lista no se repite.
    expect(conFilasVirtuales([...base, fila("VIR:v1", "Enclave")], vivas, "provincia")).toHaveLength(3);
  });
});
