import { describe, it, expect } from "vitest";
import { codigoDeFila, codigoServido, esEsquemaConNombre, rutaDeUbicacion } from "@/lib/core/identidadUbicacion";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { conDivisiones } from "./_nivelesServidos";
import { padresDeclaradosDeFeature, padresDeclaradosDeProps } from "@/lib/core/menuUbicacion";
import type { HierarchyData, Miembro } from "@/lib/types";

// El código oficial viene SERVIDO con la unidad (`codigo` y `esquema` de su feature o de su fila en
// `/api/ubicaciones`): ya no se deduce de su forma por el nivel (fase 3, C12a, NIV-35). Se enseña si
// su esquema se sabe nombrar (el diccionario) y el código no es una clave ni algo interno.
describe("codigoServido", () => {
  it.each([
    // [código servido, esquema servido, código oficial]
    ["07", "ine_ccaa", "07"],
    ["09", "ine_provincia", "09"],
    ["28079", "ine_municipio", "28079"],
    ["2807901001", "ine_seccion", "2807901001"],
    ["ESP", "iso_3166_1_alpha3", "ESP"],
    ["030", "un_m49", "030"],
    // Con el prefijo del agregado del mapa: el código del esquema, sin él.
    ["AGG:ccaa:07", "ine_ccaa", "07"],
    // Una forma que la regla de antes no aceptaba: lo que diga el esquema servido manda.
    ["001", "ine_provincia", "001"],
  ] as const)("%s (%s) → %s", (codigo, esquema, oficial) => {
    expect(codigoServido(codigo, esquema)).toEqual({ esquema, codigo: oficial });
  });

  it.each([
    // Sin esquema no se adivina: «09» puede ser Cataluña o Burgos.
    ["09", null],
    ["09", ""],
    // Un esquema que la aplicación no sabe nombrar (el id de una división del mundo).
    ["503", "world_admin_area"],
    ["DE-BY", "iso_3166_2"],
    // Claves internas: no hay código oficial que dar.
    ["id:281531", "iso_3166_1_alpha3"],
    ["entidad:id:282454", "iso_3166_1_alpha3"],
    ["hist_polity:d9453545-aace-40d2-a91c-b8963358603a", "iso_3166_1_alpha3"],
    ["FUS:k3x9", "ine_provincia"],
    ["VIR:abc", "ine_ccaa"],
    ["AGG:ccaa:VIR:abc", "ine_ccaa"],
    ["", "ine_provincia"],
  ] as const)("%s (%s) → sin código oficial", (codigo, esquema) => {
    expect(codigoServido(codigo, esquema)).toBeNull();
  });

  it("los esquemas que se saben nombrar son los del diccionario", () => {
    expect(esEsquemaConNombre("ine_provincia")).toBe(true);
    expect(esEsquemaConNombre("un_m49")).toBe(true);
    expect(esEsquemaConNombre("world_admin_area")).toBe(false);
    expect(esEsquemaConNombre(null)).toBe(false);
  });
});

// La jerarquía como la ve el cliente (`jerarquiaDeUbicaciones`): subregión → país →
// {ccaa → provincia → municipio → sección | adm1 → adm2 …}, con la raíz `ES`/`ESP`.
const HDATA: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "Comunidad autónoma", labelPlur: "Comunidades autónomas" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Municipio", labelPlur: "Municipios" },
    { key: "seccion", depth: 3, entityType: "seccion", labelSing: "Sección censal", labelPlur: "Secciones censales" },
  ],
  edges: [
    { hijoCodigo: "28", hijoNivel: "provincia", padreCodigo: "13", padreNivel: "ccaa" },
    { hijoCodigo: "09", hijoNivel: "provincia", padreCodigo: "07", padreNivel: "ccaa" },
    { hijoCodigo: "13", hijoNivel: "ccaa", padreCodigo: "ES", padreNivel: "nacion" },
    { hijoCodigo: "07", hijoNivel: "ccaa", padreCodigo: "ES", padreNivel: "nacion" },
    { hijoCodigo: "ES", hijoNivel: "nacion", padreCodigo: "039", padreNivel: "subregion" },
    { hijoCodigo: "ESP", hijoNivel: "nacion", padreCodigo: "039", padreNivel: "subregion" },
    { hijoCodigo: "FRA", hijoNivel: "nacion", padreCodigo: "155", padreNivel: "subregion" },
  ],
  raiz: { codigo: "ES", nombre: "España", nivel: "nacion" },
};
const hierarchy = buildHierarchy(conDivisiones(HDATA));

const NOMBRES: Record<string, string> = {
  "subregion:039": "Europa Meridional",
  "subregion:155": "Europa Occidental",
  "pais:ES": "España",
  "pais:FRA": "Francia",
  "ccaa:07": "Castilla y León",
  "ccaa:13": "Comunidad de Madrid",
  "provincia:09": "Burgos",
  "provincia:28": "Madrid",
  "1:id:503": "Auvergne-Rhône-Alpes",
  // Los municipios no están: con la vista en secciones no hay lista de la que sacarlos.
};
const nombreDe = (m: Miembro) => NOMBRES[`${m.nivel}:${m.codigo}`] ?? null;

function ruta(codigo: string, nivel: string | null, padresDeclarados?: ReadonlyMap<string, Miembro>) {
  return rutaDeUbicacion({ codigo, nivel, hierarchy, nombreDe, padresDeclarados });
}

describe("codigoDeFila", () => {
  it("una subregión agrupada por su clave (C4): su M49 de la feature, o nada; nunca la clave", () => {
    const m49 = { esquema: "un_m49", codigo: "030" };
    expect(codigoDeFila({ clave: "AGG:subregion:id:281382", codigoMostrar: m49 }, "pais")).toEqual(m49);
    expect(codigoDeFila({ clave: "AGG:subregion:id:281395" }, "pais")).toBeNull();
  });

  it("sin código servido, ninguno: ya no se deduce de la forma del código por el nivel (NIV-35)", () => {
    expect(codigoDeFila({ clave: "AGG:subregion:030" }, "pais")).toBeNull();
    expect(codigoDeFila({ clave: "09" }, "provincia")).toBeNull();
    expect(codigoDeFila({ clave: "ESP" }, "pais")).toBeNull();
  });

  it("una circunscripción o una división con su código servido lo enseñan si su esquema tiene nombre", () => {
    const ine = { esquema: "ine_provincia", codigo: "09" };
    expect(codigoDeFila({ clave: "id:283101", codigoMostrar: ine })).toEqual(ine);
    // El id de `world.admin_area` de una división no dice nada a nadie.
    expect(codigoDeFila({ clave: "id:503", codigoMostrar: { esquema: "world_admin_area", codigo: "503" } })).toBeNull();
  });
});

describe("rutaDeUbicacion", () => {
  it("una comunidad: España › Comunidad autónoma (la de §6.4)", () => {
    expect(ruta("AGG:ccaa:07", "ccaa")).toEqual({ ancestros: ["España"], nivel: "Comunidad autónoma" });
    // Pintada como padre colapsado en la vista de provincias: el agregado dice su nivel.
    expect(ruta("AGG:ccaa:13", "provincia")).toEqual({ ancestros: ["España"], nivel: "Comunidad autónoma" });
  });

  it("una provincia y un municipio suben hasta el país, sin la subregión", () => {
    expect(ruta("28", "provincia")).toEqual({
      ancestros: ["España", "Comunidad de Madrid"],
      nivel: "Provincia",
    });
    // El municipio cuelga de su provincia por su padre servido (el de su feature, declarado): no viaja
    // en las aristas, y ya no se corta su código (fase 3, C7).
    const declarados = new Map<string, Miembro>([["municipio:09059", { nivel: "provincia", codigo: "09" }]]);
    expect(ruta("09059", "municipio", declarados)).toEqual({
      ancestros: ["España", "Castilla y León", "Burgos"],
      nivel: "Municipio",
    });
    // Sin él (y sin arista), la ruta se queda en él: no se inventa su provincia por su código.
    expect(ruta("09059", "municipio")).toEqual({ ancestros: [], nivel: "Municipio" });
  });

  it("un ancestro sin nombre se omite: nunca se pinta su código", () => {
    // La sección dice su municipio y el municipio su provincia (padres servidos).
    const declarados = new Map<string, Miembro>([
      ["seccion:2807901001", { nivel: "municipio", codigo: "28079" }],
      ["municipio:28079", { nivel: "provincia", codigo: "28" }],
    ]);
    const r = ruta("2807901001", "seccion", declarados);
    expect(r).toEqual({ ancestros: ["España", "Comunidad de Madrid", "Madrid"], nivel: "Sección censal" });
    expect(r.ancestros.join(" ")).not.toMatch(/\d/);
  });

  it("un país (y la raíz) dan su subregión", () => {
    expect(ruta("FRA", "pais")).toEqual({ ancestros: ["Europa Occidental"], nivel: "País" });
    expect(ruta("ESP", "pais")).toEqual({ ancestros: ["Europa Meridional"], nivel: "País" });
    expect(ruta("ES", "pais")).toEqual({ ancestros: ["Europa Meridional"], nivel: "País" });
    expect(ruta("AGG:subregion:039", "pais")).toEqual({ ancestros: [], nivel: "Subregión" });
  });

  it("una división del mundo sube por lo que declaran sus propiedades y se para en el país", () => {
    const props = { profundidad: 1, padre: "FRA" };
    const declarados = padresDeclaradosDeProps("id:503", "1", props, hierarchy);
    expect(ruta("id:503", "1", declarados)).toEqual({ ancestros: ["Francia"], nivel: "División" });
    // Una de nivel 2 declara su región, y el salto a su país lo pone el ámbito en el que se está.
    const props2 = { profundidad: 2, padre: "id:503" };
    const declarados2 = padresDeclaradosDeFeature("id:9001", "2", props2, hierarchy, [{ nivel: "pais", codigo: "FRA" }]);
    expect(ruta("id:9001", "2", declarados2)).toEqual({
      ancestros: ["Francia", "Auvergne-Rhône-Alpes"],
      nivel: "División de nivel 2",
    });
    // Sin propiedades no hay aristas de divisiones: queda el nivel.
    expect(ruta("id:503", "1")).toEqual({ ancestros: [], nivel: "División" });
  });

  it("una entidad histórica sin ISO-3 no tiene ancestros; una fusión no tiene ruta", () => {
    expect(ruta("entidad:id:282454", "pais")).toEqual({ ancestros: [], nivel: "País" });
    expect(ruta("FUS:k3x9", "provincia")).toEqual({ ancestros: [], nivel: null });
    expect(ruta("28", null)).toEqual({ ancestros: [], nivel: null });
  });

  it("una declaración en ciclo no cuelga la interfaz", () => {
    const ciclo = new Map<string, Miembro>([
      ["1:id:1", { nivel: "1", codigo: "id:2" }],
      ["1:id:2", { nivel: "1", codigo: "id:1" }],
    ]);
    expect(ruta("id:1", "1", ciclo).nivel).toBe("División");
  });
});
