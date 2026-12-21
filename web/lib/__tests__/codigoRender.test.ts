import { describe, it, expect } from "vitest";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { codigoRender, codigosRender } from "@/lib/core/codigoRender";
import type { HierarchyData } from "@/lib/types";

// El modelo habla en `{nivel, codigo}` y el mapa sólo en `clave`. Estas pruebas
// fijan la traducción entre los dos, que es lo único que impide que un miembro
// multinivel llegue al filtro de MapLibre como una cadena que no casa con nada — un
// fallo que no da error de tipos y que en pantalla sólo se ve como «no se resalta».

const DATA: HierarchyData = {
  niveles: [
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
  ],
  edges: [],
};

const H = buildHierarchy(DATA);

describe("core/codigoRender", () => {
  it("un miembro del propio nivel se dibuja con su código desnudo", () => {
    expect(codigoRender({ nivel: "provincia", codigo: "08" }, "provincia", H)).toBe("08");
  });

  it("un miembro de un nivel superior se dibuja como el agregado que usa la frontera", () => {
    // Es como `componerFrontera` nombra a un padre colapsado.
    expect(codigoRender({ nivel: "ccaa", codigo: "09" }, "provincia", H)).toBe("AGG:ccaa:09");
    // Los niveles que no son CCAA llevan el prefijo genérico.
    expect(codigoRender({ nivel: "provincia", codigo: "08" }, "municipio", H)).toBe(
      "AGG:provincia:08",
    );
  });

  it("un miembro de un nivel inferior no aparece en este render", () => {
    expect(codigoRender({ nivel: "municipio", codigo: "08019" }, "provincia", H)).toBeNull();
    expect(codigoRender({ nivel: "provincia", codigo: "08" }, "ccaa", H)).toBeNull();
  });

  it("un nivel que la jerarquía no conoce sólo casa consigo mismo", () => {
    // Una fusión, o un código de otro dataset: no se puede situar en la escalera.
    expect(codigoRender({ nivel: "adm1", codigo: "FRA.11" }, "provincia", H)).toBeNull();
    expect(codigoRender({ nivel: "adm1", codigo: "FRA.11" }, "adm1", H)).toBe("FRA.11");
  });

  it("la misma cifra en dos niveles da dos códigos distintos", () => {
    // El caso que motiva todo el bloque: CCAA «09» es Cataluña, provincia «09» Burgos.
    const codigos = codigosRender(
      [
        { nivel: "provincia", codigo: "09" },
        { nivel: "ccaa", codigo: "09" },
      ],
      "provincia",
      H,
    );
    expect(codigos).toEqual(["09", "AGG:ccaa:09"]);
  });

  it("conserva el orden y descarta los que no se dibujan", () => {
    const codigos = codigosRender(
      [
        { nivel: "ccaa", codigo: "09" },
        { nivel: "municipio", codigo: "08019" }, // más abajo: fuera
        { nivel: "provincia", codigo: "25" },
      ],
      "provincia",
      H,
    );
    expect(codigos).toEqual(["AGG:ccaa:09", "25"]);
  });
});
