import { describe, it, expect } from "vitest";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { cubiertos, miembrosQueSuman } from "@/lib/core/solape";
import { fusionCode } from "@/lib/core/ambito";
import { aplicarReasignaciones } from "@/lib/core/reasignacion";
import type { HierarchyData } from "@/lib/types";
import { conPadresServidos, municipiosDe } from "./_padresServidos";

// Con miembros de un solo nivel un ámbito no podía contarse dos veces. Con miembros
// multinivel sí: Cataluña Y Barcelona suma Barcelona dos veces y el resultado es un
// número plausible y equivocado, sin nada que lo delate. El diseño de la Fase 4 se
// quedó en un nivel por ámbito justo por esto; aquí se levanta esa restricción con el
// guard puesto.

const DATA_BD: HierarchyData = {
  niveles: [
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
  ],
  edges: [
    // Cataluña (09) ⊃ Barcelona (08), Girona (17). Aragón (16) ⊃ Huesca (22).
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "17", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "22", hijoNivel: "provincia", padreCodigo: "16", padreNivel: "ccaa" },
  ],
  raiz: null,
};
// Barcelona (08019) cuelga de su provincia por su padre servido (una arista suelta: fase 3, C7, ya no
// se corta su código).
const DATA = conPadresServidos(DATA_BD, municipiosDe([["08019", "08"]]));
const H = buildHierarchy(DATA);

describe("core/hierarchy — ancestros", () => {
  it("sube toda la escalera, no un solo salto", () => {
    // municipio 08019 → provincia 08 (por prefijo) → ccaa 09 (por arista).
    expect(H.ancestros("08019", "municipio")).toEqual([
      { nivel: "provincia", codigo: "08" },
      { nivel: "ccaa", codigo: "09" },
    ]);
  });

  it("para en la raíz", () => {
    expect(H.ancestros("09", "ccaa")).toEqual([]);
  });
});

describe("core/solape", () => {
  it("detecta el contenido a UN salto y gana el más grueso", () => {
    const miembros = [
      { nivel: "ccaa", codigo: "09" },
      { nivel: "provincia", codigo: "08" },
    ];
    expect(cubiertos(miembros, H)).toEqual([
      { miembro: { nivel: "provincia", codigo: "08" }, por: { nivel: "ccaa", codigo: "09" } },
    ]);
    expect(miembrosQueSuman(miembros, H)).toEqual([{ nivel: "ccaa", codigo: "09" }]);
  });

  it("detecta el contenido a DOS saltos (el caso que `parentOf` no ve)", () => {
    const miembros = [
      { nivel: "ccaa", codigo: "09" },
      { nivel: "municipio", codigo: "08019" },
    ];
    expect(cubiertos(miembros, H).map((c) => c.miembro.codigo)).toEqual(["08019"]);
    expect(miembrosQueSuman(miembros, H)).toEqual([{ nivel: "ccaa", codigo: "09" }]);
  });

  it("no detecta nada cuando el miembro cuelga de OTRA rama", () => {
    const miembros = [
      { nivel: "ccaa", codigo: "09" }, // Cataluña
      { nivel: "provincia", codigo: "22" }, // Huesca, que es de Aragón
    ];
    expect(cubiertos(miembros, H)).toEqual([]);
    expect(miembrosQueSuman(miembros, H)).toHaveLength(2);
  });

  it("la misma cifra en dos niveles NO es un solapamiento", () => {
    // provincia 09 (Burgos) no cuelga de ccaa 09 (Cataluña): son cosas distintas.
    const miembros = [
      { nivel: "ccaa", codigo: "09" },
      { nivel: "provincia", codigo: "09" },
    ];
    expect(cubiertos(miembros, H)).toEqual([]);
  });

  it("señala al ancestro MÁS CERCANO que esté en el ámbito", () => {
    const miembros = [
      { nivel: "ccaa", codigo: "09" },
      { nivel: "provincia", codigo: "08" },
      { nivel: "municipio", codigo: "08019" },
    ];
    const c = cubiertos(miembros, H);
    // El municipio lo absorbe su provincia, no la comunidad.
    expect(c.find((x) => x.miembro.codigo === "08019")?.por).toEqual({
      nivel: "provincia",
      codigo: "08",
    });
    expect(miembrosQueSuman(miembros, H)).toEqual([{ nivel: "ccaa", codigo: "09" }]);
  });

  it("una fusión es opaca: ni cubre ni la cubren", () => {
    const miembros = [
      { nivel: "ccaa", codigo: "09" },
      { nivel: "provincia", codigo: fusionCode("f1") },
    ];
    expect(cubiertos(miembros, H)).toEqual([]);
  });

  it("un ámbito de un solo miembro no puede solaparse", () => {
    expect(cubiertos([{ nivel: "ccaa", codigo: "09" }], H)).toEqual([]);
  });
});

describe("core/solape — con un municipio reasignado (jerarquía efectiva)", () => {
  // Barcelona (08019) se mueve de la provincia 08 a la 22 (Huesca, de Aragón).
  const out = aplicarReasignaciones({
    data: DATA,
    base: H,
    reasignaciones: [
      { id: "r1", hijo: { nivel: "municipio", codigo: "08019" }, padre: { nivel: "provincia", codigo: "22" } },
    ],
    virtuales: [],
    anio: null,
  });
  const E = buildHierarchy(out.data);
  const muni = { nivel: "municipio", codigo: "08019" };

  it("un grupo {provincia destino, municipio movido} cuenta el municipio UNA vez", () => {
    const miembros = [{ nivel: "provincia", codigo: "22" }, muni];
    expect(cubiertos(miembros, E)).toEqual([
      { miembro: muni, por: { nivel: "provincia", codigo: "22" } },
    ]);
    expect(miembrosQueSuman(miembros, E)).toEqual([{ nivel: "provincia", codigo: "22" }]);
    // Con la jerarquía de la BD el municipio parecía independiente y se sumaba dos veces.
    expect(cubiertos(miembros, H)).toEqual([]);
    expect(miembrosQueSuman(miembros, H)).toHaveLength(2);
  });

  it("la provincia de ORIGEN ya no lo cubre", () => {
    const miembros = [{ nivel: "provincia", codigo: "08" }, muni];
    expect(cubiertos(miembros, E)).toEqual([]);
    expect(miembrosQueSuman(miembros, E)).toHaveLength(2);
  });

  it("la comunidad del destino lo cubre a dos saltos, y la del origen ya no", () => {
    expect(cubiertos([{ nivel: "ccaa", codigo: "16" }, muni], E).map((c) => c.miembro.codigo)).toEqual(["08019"]);
    expect(cubiertos([{ nivel: "ccaa", codigo: "09" }, muni], E)).toEqual([]);
  });

  it("los ancestros del municipio siguen la escalera efectiva", () => {
    expect(E.ancestros("08019", "municipio")).toEqual([
      { nivel: "provincia", codigo: "22" },
      { nivel: "ccaa", codigo: "16" },
    ]);
  });
});
