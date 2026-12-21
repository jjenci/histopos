// Las unidades del primer nivel bajo la raíz (`unidadesNombradas`, `nivelBajoLaRaiz`, fase 3, C5b): la
// lista de las comunidades, ya sin `/api/ccaa`. Quiénes, de las aristas efectivas; cómo se llaman, de
// `/api/ubicaciones` de la raíz y, las virtuales, de su rótulo, solo las de SU nivel; en qué orden, el
// de la base con las demás detrás. El cableado con React Query y el store, en `useHierarchyEfectiva`.

import { describe, expect, it } from "vitest";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { aplicarReasignaciones } from "@/lib/core/reasignacion";
import { nivelBajoLaRaiz, unidadesNombradas } from "@/lib/query/territorio/useUnidadesDeLaRaiz";
import type { Ubicacion } from "@/lib/territorios/ubicaciones";
import type { HierarchyData, UbicacionReasignada, UbicacionVirtual } from "@/lib/types";

const RAW: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
  ],
  edges: [
    { hijoCodigo: "09", hijoNivel: "provincia", padreCodigo: "08", padreNivel: "ccaa" },
    { hijoCodigo: "24", hijoNivel: "provincia", padreCodigo: "08", padreNivel: "ccaa" },
    { hijoCodigo: "26", hijoNivel: "provincia", padreCodigo: "17", padreNivel: "ccaa" },
    { hijoCodigo: "08", hijoNivel: "ccaa", padreCodigo: "ES", padreNivel: "nacion" },
    { hijoCodigo: "17", hijoNivel: "ccaa", padreCodigo: "ES", padreNivel: "nacion" },
    { hijoCodigo: "ES", hijoNivel: "nacion", padreCodigo: "039", padreNivel: "subregion" },
  ],
  raiz: { codigo: "ES", nombre: "España", nivel: "nacion" },
};
const BASE = buildHierarchy(RAW);

const ubi = (clave: string, nombre: string): Ubicacion =>
  ({ clave, nombre, codigo: clave, esquema: "ine_ccaa", padre: "ESP", nHijos: 1, profundidad: 1 });
const SERVIDAS = [ubi("17", "La Rioja"), ubi("08", "Castilla y León")];

/** Una virtual de cada nivel: una comunidad (León) y una provincia (el Bierzo, dentro de ella). */
const LEON: UbicacionVirtual = { id: "leon", nivel: "ccaa", label: "Región Leonesa", color: "#000", padre: { nivel: "nacion", codigo: "ES" } };
const BIERZO: UbicacionVirtual = { id: "bierzo", nivel: "provincia", label: "El Bierzo", color: "#111", padre: { nivel: "ccaa", codigo: "VIR:leon" } };

function efectiva(reasignaciones: UbicacionReasignada[], virtuales: UbicacionVirtual[]) {
  const out = aplicarReasignaciones({ data: RAW, base: BASE, reasignaciones, virtuales, anio: null });
  return { h: buildHierarchy(out.data), vivas: out.afectados.virtualesVivas };
}

describe("unidadesNombradas · las comunidades del escenario con su nombre (C5b)", () => {
  it("el primer nivel bajo la raíz, por su rama", () => {
    expect(nivelBajoLaRaiz(BASE)).toBe("ccaa");
    expect(nivelBajoLaRaiz(buildHierarchy(undefined))).toBeNull();
  });

  it("sin escenario: las de la base, en su orden, con el nombre servido", () => {
    const { unidades, servidas } = unidadesNombradas(BASE, BASE, "ccaa", SERVIDAS, []);
    expect(unidades).toEqual([{ codigo: "08", nombre: "Castilla y León" }, { codigo: "17", nombre: "La Rioja" }]);
    expect(servidas.map((u) => u.codigo)).toEqual(["17", "08"]);
  });

  it("una virtual solo nombra (y entra en) la lista de SU nivel: la provincia virtual, no", () => {
    // León (comunidad virtual) recibe la provincia 24, y dentro de ella el Bierzo (provincia virtual)
    // recibe el municipio 24089 (Ponferrada): las dos virtuales viven.
    const { h, vivas } = efectiva(
      [
        { id: "r-leon", hijo: { nivel: "provincia", codigo: "24" }, padre: { nivel: "ccaa", codigo: "VIR:leon" } },
        { id: "r-bierzo", hijo: { nivel: "municipio", codigo: "24089" }, padre: { nivel: "provincia", codigo: "VIR:bierzo" } },
      ],
      [LEON, BIERZO],
    );
    expect(vivas.map((v) => v.id).sort()).toEqual(["bierzo", "leon"]);
    const { unidades, nombres } = unidadesNombradas(h, BASE, "ccaa", SERVIDAS, vivas);
    expect(unidades.map((u) => u.codigo)).toEqual(["08", "17", "VIR:leon"]);
    expect(nombres.get("VIR:leon")).toBe("Región Leonesa");
    // La provincia virtual no es una comunidad: ni nombre ni sitio en la lista.
    expect(nombres.has("VIR:bierzo")).toBe(false);
    expect(unidades.some((u) => u.codigo === "VIR:bierzo")).toBe(false);
    // Y en la lista de su nivel, la de las provincias, sí.
    expect(unidadesNombradas(h, BASE, "provincia", [], vivas).nombres.get("VIR:bierzo")).toBe("El Bierzo");
  });

  it("sin los nombres servidos, ninguna (nunca su clave)", () => {
    expect(unidadesNombradas(BASE, BASE, "ccaa", null, [LEON]).unidades).toEqual([]);
  });
});
