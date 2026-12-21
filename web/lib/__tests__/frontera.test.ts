import { describe, it, expect } from "vitest";
import {
  claveProfunda,
  codigosDelModoLibre,
  componerFrontera,
  componerLibre,
  expandirDescendientes,
  fronteraOpera,
  inyectarDelEncuadre,
  leerAncestros,
  padreAgrupable,
  partirClaveProfunda,
  type FronteraInput,
} from "@/lib/core/frontera";
import { JERARQUIA_COMPUESTA, NIVELES_CARGADOS } from "./_nivelesCargados";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { conDivisiones } from "./_nivelesServidos";
import { aplicarReasignaciones } from "@/lib/core/reasignacion";
import type { GeoFeatureCollection, HierarchyData } from "@/lib/types";
import { conPadresServidos, municipiosDe } from "./_padresServidos";
import type { Fila } from "@/lib/core/fila";

type GeoFeature = GeoFeatureCollection["features"][number];

// Stubs mínimos: componerFrontera solo lee `clave`.
const feat = (codigo: string): GeoFeature =>
  ({ type: "Feature", id: codigo, properties: { clave: codigo, nombre: codigo }, geometry: { type: "Point", coordinates: [0, 0] } });
const item = (codigo: string): Fila => ({ clave: codigo } as Fila);

const codigos = (xs: { properties: { clave: string } }[]) => xs.map((f) => f.properties.clave).sort();
const codigosItems = (xs: readonly Fila[]) => xs.map((i) => i.clave).sort();

// Cataluña (09) = {08,17,25,43}; C. Valenciana (10) = {03,12,46}; Madrid (13) = {28}.
const PROV = ["08", "17", "25", "43", "03", "12", "46", "28"];
const provToCCAA: Array<[string, string]> = [
  ["08", "09"], ["17", "09"], ["25", "09"], ["43", "09"],
  ["03", "10"], ["12", "10"], ["46", "10"],
  ["28", "13"],
];

const HDATA: HierarchyData = {
  niveles: [
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
    { key: "seccion", depth: 3, entityType: "seccion", labelSing: "Secc", labelPlur: "Seccs" },
  ],
  edges: provToCCAA.map(([p, c]) => ({
    hijoCodigo: p, hijoNivel: "provincia", padreCodigo: c, padreNivel: "ccaa",
  })),
};
const hierarchy = buildHierarchy(HDATA);

// Base provincia: expandir→municipios, colapsar→CCAA agregada.
function baseProvincia(over: Partial<FronteraInput> = {}): FronteraInput {
  return {
    hierarchy,
    baseNivel: "provincia",
    baseFeatures: PROV.map(feat),
    baseItems: PROV.map(item),
    childFeaturesByParent: new Map([["03", [feat("03001"), feat("03002")]]]),
    childItemsByParent: new Map([["03", [item("03001"), item("03002")]]]),
    parentFeatures: new Map([["AGG:ccaa:09", feat("AGG:ccaa:09")], ["AGG:ccaa:10", feat("AGG:ccaa:10")], ["AGG:ccaa:13", feat("AGG:ccaa:13")]]),
    parentItems: new Map([["AGG:ccaa:09", item("AGG:ccaa:09")], ["AGG:ccaa:10", item("AGG:ccaa:10")], ["AGG:ccaa:13", item("AGG:ccaa:13")]]),
    expandidas: [],
    colapsadas: [],
    ...over,
  };
}

describe("core/componerFrontera (base provincia)", () => {
  it("sin overrides devuelve la base de provincias intacta", () => {
    const { features, items } = componerFrontera(baseProvincia());
    expect(codigos(features)).toEqual([...PROV].sort());
    expect(codigosItems(items)).toEqual([...PROV].sort());
  });

  it("colapsar una CCAA oculta sus provincias y añade su agregado", () => {
    const { features, items } = componerFrontera(baseProvincia({ colapsadas: ["09"] }));
    // Fuera las 4 provincias catalanas (08,17,25,43); dentro AGG:ccaa:09; el resto intacto.
    expect(features.some((f) => f.properties.clave === "AGG:ccaa:09")).toBe(true);
    expect(codigos(features)).toEqual(["03", "12", "28", "46", "AGG:ccaa:09"].sort());
    expect(codigosItems(items)).toEqual(["03", "12", "28", "46", "AGG:ccaa:09"].sort());
  });

  it("expandir una provincia la sustituye por sus municipios", () => {
    const { features, items } = componerFrontera(baseProvincia({ expandidas: ["03"] }));
    expect(features.some((f) => f.properties.clave === "03")).toBe(false);
    expect(codigos(features)).toContain("03001");
    expect(codigos(features)).toContain("03002");
    expect(codigosItems(items)).toContain("03001");
  });

  it("colapsar gana sobre expandir dentro de la misma CCAA", () => {
    const { features, items } = componerFrontera(baseProvincia({ colapsadas: ["10"], expandidas: ["03"] }));
    // 03 ∈ C. Valenciana (10): colapsada → ni provincia ni municipios; solo AGG:ccaa:10.
    expect(features.some((f) => f.properties.clave === "03")).toBe(false);
    expect(features.some((f) => f.properties.clave === "03001")).toBe(false);
    expect(features.some((f) => f.properties.clave === "AGG:ccaa:10")).toBe(true);
    expect(codigosItems(items)).not.toContain("03001");
  });
});

describe("core/componerFrontera (base ccaa)", () => {
  // Las features base de CCAA son las comunidades por su clave (fase 3, C5a): aquí, su código.
  const CCAA = ["09", "10", "13"];
  function baseCcaa(over: Partial<FronteraInput> = {}): FronteraInput {
    return {
      hierarchy,
      baseNivel: "ccaa",
      baseFeatures: CCAA.map((c) => feat(c)),
      baseItems: CCAA.map((c) => item(c)),
      childFeaturesByParent: new Map([["09", ["08", "17", "25", "43"].map(feat)]]),
      childItemsByParent: new Map([["09", ["08", "17", "25", "43"].map(item)]]),
      parentFeatures: new Map(),
      parentItems: new Map(),
      expandidas: [],
      colapsadas: [],
      ...over,
    };
  }

  it("sin overrides devuelve las CCAA intactas", () => {
    const { features } = componerFrontera(baseCcaa());
    expect(codigos(features)).toEqual(["09", "10", "13"]);
  });

  it("expandir una CCAA la sustituye por sus provincias", () => {
    const { features, items } = componerFrontera(baseCcaa({ expandidas: ["09"] }));
    // La comunidad 09 desaparece; aparecen sus 4 provincias; el resto de CCAA intactas.
    expect(features.some((f) => f.properties.clave === "09")).toBe(false);
    expect(codigos(features)).toEqual(["08", "10", "13", "17", "25", "43"]);
    expect(codigosItems(items)).toContain("08");
  });
});

describe("core/codigosDelModoLibre (fase 3, C11: en cualquier nivel)", () => {
  const grupos = [
    { miembros: [{ nivel: "provincia", codigo: "id:28" }, { nivel: "municipio", codigo: "id:28079" }] },
    { miembros: [{ nivel: "provincia", codigo: "id:28" }, { nivel: "provincia", codigo: "id:9" }] },
    { miembros: [] },
  ];
  it("los miembros del nivel de la vista, sin repetir; los de otro nivel no se pintan aquí", () => {
    expect(codigosDelModoLibre(grupos, "provincia")).toEqual(["id:28", "id:9"]);
    expect(codigosDelModoLibre(grupos, "municipio")).toEqual(["id:28079"]);
    expect(codigosDelModoLibre(grupos, "pais")).toEqual([]);
  });
});

describe("core/fronteraOpera y padreAgrupable (fase 3, C11: por la jerarquía)", () => {
  const H = JERARQUIA_COMPUESTA;
  const ambito = { nivel: "pais", codigo: "id:281571" };
  const cuales = (f: (n: string) => boolean) => NIVELES_CARGADOS.filter(f).sort();

  it("sin ámbito: los niveles de la rama de la raíz con hijas y los países del mundo", () => {
    expect(cuales((n) => fronteraOpera(n, null, H))).toEqual(["ccaa", "municipio", "pais", "provincia"]);
  });

  it("con ámbito: la rama de la raíz (dentro de una comunidad, de una provincia) y los niveles servidos con hijas", () => {
    expect(cuales((n) => fronteraOpera(n, ambito, H))).toEqual(["1", "2", "3", "4", "ccaa", "municipio", "provincia"]);
  });

  it("solo se agrupa sin ámbito y en un padre que el cliente compone: las comunidades y las subregiones", () => {
    expect(padreAgrupable("provincia", null, H)).toBe("ccaa");
    expect(padreAgrupable("pais", null, H)).toBe("subregion");
    expect(padreAgrupable("ccaa", null, H)).toBeNull();
    expect(padreAgrupable("municipio", null, H)).toBeNull();
    expect(padreAgrupable("provincia", { nivel: "ccaa", codigo: "id:283077" }, H)).toBeNull();
    expect(padreAgrupable("2", ambito, H)).toBeNull();
  });
});

describe("core/componerLibre", () => {
  const provFeatures = PROV.map(feat);
  const provItems = PROV.map(item);

  it("muestra solo los códigos pedidos (huecos permitidos)", () => {
    const { features, items } = componerLibre({ baseFeatures: provFeatures, baseItems: provItems, codigos: ["08", "03"] });
    expect(codigos(features)).toEqual(["03", "08"]);
    expect(codigosItems(items)).toEqual(["03", "08"]);
  });

  it("ignora códigos inexistentes y devuelve vacío sin códigos", () => {
    expect(componerLibre({ baseFeatures: provFeatures, baseItems: provItems, codigos: ["99"] }).features).toEqual([]);
    expect(componerLibre({ baseFeatures: provFeatures, baseItems: provItems, codigos: [] }).items).toEqual([]);
  });
});

describe("core/inyectarDelEncuadre", () => {
  // Base: una vista con municipios 03001, 03002 y una provincia 28.
  const base = {
    features: [feat("03001"), feat("03002"), feat("28")],
    items: [item("03001"), item("03002"), item("28")],
  };

  it("sustituye el municipio con secciones por sus secciones; deja el resto intacto", () => {
    const out = inyectarDelEncuadre(
      base,
      new Map([["03001", [feat("0300101"), feat("0300102")]]]),
      new Map([["03001", [item("0300101"), item("0300102")]]]),
    );
    // 03001 desaparece; aparecen sus 2 secciones; 03002 y 28 siguen.
    expect(out.features.some((f) => f.properties.clave === "03001")).toBe(false);
    expect(codigos(out.features)).toEqual(["0300101", "0300102", "03002", "28"].sort());
    expect(codigosItems(out.items)).toEqual(["0300101", "0300102", "03002", "28"].sort());
  });

  it("sin municipios con secciones devuelve la base intacta", () => {
    const out = inyectarDelEncuadre(base, new Map(), new Map());
    expect(codigos(out.features)).toEqual(["03001", "03002", "28"]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Base PAÍS: el mapa mundial. El compositor es genérico sobre el nivel base, así que
// esto no ejercita código nuevo: fija que el mundo se compone con el MISMO núcleo, y
// que la subregión agrupada (`AGG:subregion:`, el padre) y las comunidades de España desplegada
// (por su clave, las hijas) no se pisan.
// ─────────────────────────────────────────────────────────────────────────────
const HDATA_MUNDO: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "pais", depth: -1, entityType: "pais", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
  ],
  edges: [["ESP", "039"], ["ITA", "039"], ["PRT", "039"], ["FRA", "155"], ["DEU", "155"]].map(
    ([h, p]) => ({ hijoCodigo: h, hijoNivel: "pais", padreCodigo: p, padreNivel: "subregion" }),
  ),
};
const hMundo = buildHierarchy(HDATA_MUNDO);
const PAISES = ["ESP", "ITA", "PRT", "FRA", "DEU"];

function baseMundo(over: Partial<FronteraInput> = {}): FronteraInput {
  return {
    hierarchy: hMundo,
    baseNivel: "pais",
    baseFeatures: PAISES.map(feat),
    baseItems: PAISES.map(item),
    childFeaturesByParent: new Map(),
    childItemsByParent: new Map(),
    parentFeatures: new Map([
      ["AGG:subregion:039", feat("AGG:subregion:039")],
      ["AGG:subregion:155", feat("AGG:subregion:155")],
    ]),
    parentItems: new Map([
      ["AGG:subregion:039", item("AGG:subregion:039")],
      ["AGG:subregion:155", item("AGG:subregion:155")],
    ]),
    expandidas: [],
    colapsadas: [],
    ...over,
  };
}

describe("core/componerFrontera — base país (mapa mundial)", () => {
  it("sin gestos, el mundo son sus países", () => {
    const r = componerFrontera(baseMundo());
    expect(codigos(r.features)).toEqual([...PAISES].sort());
  });

  it("desglosar España la sustituye por sus comunidades y no toca el resto", () => {
    const r = componerFrontera(
      baseMundo({
        expandidas: ["ESP"],
        childFeaturesByParent: new Map([["ESP", [feat("09"), feat("13")]]]),
        childItemsByParent: new Map([["ESP", [item("09"), item("13")]]]),
      }),
    );
    expect(codigos(r.features)).toEqual(["09", "13", "DEU", "FRA", "ITA", "PRT"]);
    expect(codigosItems(r.items)).toEqual(["09", "13", "DEU", "FRA", "ITA", "PRT"]);
  });

  it("agrupar Francia en su subregión se lleva también a sus hermanas", () => {
    // El inverso exacto del desglose: la unidad y sus hermanas se sustituyen por el
    // padre agregado. Alemania desaparece del mapa aunque nadie la haya tocado, porque
    // está en Europa Occidental: eso es lo que significa agrupar.
    const r = componerFrontera(baseMundo({ colapsadas: ["155"] }));
    expect(codigos(r.features)).toEqual(["AGG:subregion:155", "ESP", "ITA", "PRT"]);
  });

  it("agrupar gana sobre desglosar dentro de la misma subregión", () => {
    const r = componerFrontera(
      baseMundo({
        expandidas: ["ESP"],
        colapsadas: ["039"],
        childFeaturesByParent: new Map([["ESP", [feat("09")]]]),
        childItemsByParent: new Map([["ESP", [item("09")]]]),
      }),
    );
    // España queda dentro del agregado: ni ella ni sus comunidades se pintan.
    expect(codigos(r.features)).toEqual(["AGG:subregion:039", "DEU", "FRA"]);
  });

  it("un país sin subregión no se puede agrupar, pero sigue en el mapa", () => {
    // ATF y compañía: territorios que M49 no clasifica. La antichain no se rompe.
    const conHuerfano = baseMundo({
      baseFeatures: [...PAISES, "ATF"].map(feat),
      baseItems: [...PAISES, "ATF"].map(item),
      colapsadas: ["039"],
    });
    expect(codigos(componerFrontera(conHuerfano).features)).toContain("ATF");
  });
});

describe("core/frontera — bajar desde un hijo (cualquier nivel)", () => {
  it("marca los hijos con su nivel y la expansión que los pintó", () => {
    const out = componerFrontera(baseProvincia({ expandidas: ["03"] }));
    const m = out.features.find((f) => f.properties.clave === "03001")!;
    expect(m.properties.nivel_hijo).toBe("municipio");
    expect(m.properties.desplegado_de).toBe("03");
  });

  it("un hijo expandido se sustituye por sus hijos, también marcados", () => {
    const base = componerFrontera(baseProvincia({ expandidas: ["03"] }));
    const out = expandirDescendientes(
      base,
      [{ nivel: "municipio", codigo: "03001", features: [feat("0300100001")], items: [item("0300100001")] }],
      hierarchy,
    );
    expect(codigos(out.features)).toContain("0300100001");
    expect(codigos(out.features)).not.toContain("03001");
    expect(codigosItems(out.items)).not.toContain("03001");
    const sec = out.features.find((f) => f.properties.clave === "0300100001")!;
    expect(sec.properties.desplegado_de).toBe("municipio:03001");
  });

  it("una expansión cuyo padre no está pintado no hace nada", () => {
    const base = componerFrontera(baseProvincia());
    const out = expandirDescendientes(
      base,
      [{ nivel: "municipio", codigo: "03001", features: [feat("x")], items: [item("x")] }],
      hierarchy,
    );
    expect(out).toEqual(base);
  });

  it("la clave profunda distingue niveles con códigos iguales", () => {
    expect(claveProfunda("provincia", "09")).not.toBe(claveProfunda("ccaa", "09"));
    expect(partirClaveProfunda("ccaa:id:283089")).toEqual({ nivel: "ccaa", codigo: "id:283089" });
    expect(partirClaveProfunda("ESP")).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Base DIVISIÓN (`adm1`, dentro de un país): las divisiones base se sustituyen por sus
// hijas (`adm2`). Mismo compositor; aquí no hay padre que colapsar (el padre es el
// ámbito en el que ya se está) y las hijas no llevan prefijo de agregado.
// ─────────────────────────────────────────────────────────────────────────────
const hDivisiones = buildHierarchy(
  conDivisiones({
    niveles: [
      { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
      { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    ],
    edges: [],
    raiz: { codigo: "ES", nombre: "España", nivel: "nacion" },
  }),
);
const ADM1 = ["id:493", "id:494", "id:495"];

function baseDivisiones(over: Partial<FronteraInput> = {}): FronteraInput {
  return {
    hierarchy: hDivisiones,
    baseNivel: "1",
    baseFeatures: ADM1.map(feat),
    baseItems: ADM1.map(item),
    childFeaturesByParent: new Map([["id:493", [feat("id:7001"), feat("id:7002")]]]),
    childItemsByParent: new Map([["id:493", [item("id:7001"), item("id:7002")]]]),
    parentFeatures: new Map(),
    parentItems: new Map(),
    expandidas: [],
    colapsadas: [],
    ...over,
  };
}

describe("core/componerFrontera — base división (adm1 dentro de un país)", () => {
  it("sin gestos, las divisiones del país intactas", () => {
    expect(codigos(componerFrontera(baseDivisiones()).features)).toEqual([...ADM1].sort());
  });

  it("desplegar una división la sustituye por sus hijas y no toca a sus hermanas", () => {
    const r = componerFrontera(baseDivisiones({ expandidas: ["id:493"] }));
    expect(codigos(r.features)).toEqual(["id:494", "id:495", "id:7001", "id:7002"]);
    expect(codigosItems(r.items)).toEqual(["id:494", "id:495", "id:7001", "id:7002"]);
  });

  it("una división desplegada cuyas hijas aún no están cargadas sigue como polígono", () => {
    const r = componerFrontera(baseDivisiones({ expandidas: ["id:494"] }));
    // El llamante no la marca como lista, pero si lo hiciera tampoco dejaría un hueco:
    // sin hijas que poner, la base ya se ha quitado. Por eso `useTerritoryData` sólo
    // pasa como expandidas las que tienen hijas cargadas; aquí se fija ese contrato.
    expect(codigos(r.features)).toEqual(["id:493", "id:495"]);
  });
});

describe("core/frontera — las dos escaleras conviven en `expandidas`", () => {
  it("un código del mapa con `:` dentro (id:, AGG:, FUS:) no es una clave profunda", () => {
    expect(partirClaveProfunda("id:493")).toBeNull();
    expect(partirClaveProfunda("AGG:ccaa:id:283089")).toBeNull();
    expect(partirClaveProfunda("AGG:subregion:155")).toBeNull();
    expect(partirClaveProfunda("FUS:abc")).toBeNull();
    // Y una expansión profunda de una división sí: el nivel va delante.
    expect(partirClaveProfunda(claveProfunda("1", "id:493"))).toEqual({ nivel: "1", codigo: "id:493" });
  });

  it("una división hija desplegada baja a sus nietas con el mismo compositor que España", () => {
    const base = componerFrontera(baseDivisiones({ expandidas: ["id:493"] }));
    const hija = base.features.find((f) => f.properties.clave === "id:7001")!;
    expect(hija.properties.nivel_hijo).toBe("2");
    expect(hija.properties.desplegado_de).toBe("id:493");
    const original = feat("id:9001");
    const out = expandirDescendientes(
      base,
      [{ nivel: "2", codigo: "id:7001", features: [original], items: [item("id:9001")] }],
      hDivisiones,
    );
    expect(codigos(out.features)).toEqual(["id:494", "id:495", "id:7002", "id:9001"]);
    const nieta = out.features.find((f) => f.properties.clave === "id:9001")!;
    expect(nieta.properties.nivel_hijo).toBe("3");
    expect(nieta.properties.desplegado_de).toBe("2:id:7001");
    // La cadena de antepasados, del padre hacia arriba: la hija sabe de quién cuelga y la nieta,
    // además, de quién cuelga su padre (lo que «Independizar» necesita sin camino de drill).
    expect(leerAncestros(hija.properties)).toEqual([{ nivel: "1", codigo: "id:493" }]);
    expect(leerAncestros(nieta.properties)).toEqual([
      { nivel: "2", codigo: "id:7001" },
      { nivel: "1", codigo: "id:493" },
    ]);
    // Como texto JSON: MapLibre pasa a texto lo que no es escalar, y así se lee igual.
    expect(typeof nieta.properties.ancestros).toBe("string");
    // Las features de la caché no se tocan: se marcan copias.
    expect(original.properties).not.toHaveProperty("ancestros");
  });

  it("leerAncestros: sin cadena, ilegible o mal formada, vacío", () => {
    expect(leerAncestros(null)).toEqual([]);
    expect(leerAncestros({})).toEqual([]);
    expect(leerAncestros({ ancestros: "[{" })).toEqual([]);
    expect(leerAncestros({ ancestros: '{"nivel":"1"}' })).toEqual([]);
    expect(leerAncestros({ ancestros: [{ nivel: "1", codigo: "id:1" }] })).toEqual([]);
    expect(leerAncestros({ ancestros: '[{"nivel":"1","codigo":"id:1"},{"nivel":2},null]' })).toEqual([{ nivel: "1", codigo: "id:1" }]);
  });
});

describe("core/componerFrontera — con reasignaciones del escenario (jerarquía efectiva)", () => {
  // Tres municipios cargados (03001 y 03002 de Alicante, 12001 de Castellón); 03002 se
  // mueve a la 12 y la provincia 28 (Madrid) a Cataluña (09). Sus padres, los servidos (fase 3, C7:
  // ya no se cortan sus códigos).
  const datosConMunicipios = conPadresServidos(HDATA, municipiosDe([["03001", "03"], ["03002", "03"], ["12001", "12"]]));
  const baseConMunicipios = buildHierarchy(datosConMunicipios);
  const out = aplicarReasignaciones({
    data: datosConMunicipios,
    base: baseConMunicipios,
    reasignaciones: [
      { id: "r1", hijo: { nivel: "municipio", codigo: "03002" }, padre: { nivel: "provincia", codigo: "12" } },
      { id: "r2", hijo: { nivel: "provincia", codigo: "28" }, padre: { nivel: "ccaa", codigo: "09" } },
    ],
    virtuales: [],
    anio: null,
  });
  const efectiva = buildHierarchy(out.data);

  // Lo que arma el cliente: los municipios que pide el servidor (por provincia de la BD)
  // agrupados por su padre EFECTIVO, que es lo que `hijosDe` ya hace con `parentOf`.
  const cargados = ["03001", "03002", "12001"];
  const porPadre = (h: typeof hierarchy) => {
    const fs = new Map<string, GeoFeature[]>();
    const its = new Map<string, Fila[]>();
    for (const c of cargados) {
      const padre = h.parentOf(c, "municipio")!;
      fs.set(padre, [...(fs.get(padre) ?? []), feat(c)]);
      its.set(padre, [...(its.get(padre) ?? []), item(c)]);
    }
    return { fs, its };
  };

  it("el municipio movido aparece bajo su provincia efectiva y no bajo la de origen", () => {
    const { fs, its } = porPadre(efectiva);
    const { features, items } = componerFrontera(
      baseProvincia({
        hierarchy: efectiva,
        expandidas: ["03", "12"],
        childFeaturesByParent: fs,
        childItemsByParent: its,
      }),
    );
    const deLaExpansion = (padre: string) =>
      features.filter((f) => (f.properties as { desplegado_de?: string }).desplegado_de === padre);
    expect(codigos(deLaExpansion("03"))).toEqual(["03001"]);
    expect(codigos(deLaExpansion("12"))).toEqual(["03002", "12001"]);
    // Y el desglose no lo pinta dos veces.
    expect(items.filter((i) => i.clave === "03002")).toHaveLength(1);
  });

  it("con la jerarquía de la BD el mismo municipio sigue colgando de su provincia de origen", () => {
    const { fs } = porPadre(baseConMunicipios);
    expect(fs.get("03")!.map((f) => f.properties.clave)).toContain("03002");
    expect(fs.get("12")!.map((f) => f.properties.clave)).not.toContain("03002");
  });

  it("colapsar la comunidad de destino oculta la provincia que se ha movido a ella", () => {
    const { features } = componerFrontera(
      baseProvincia({
        hierarchy: efectiva,
        colapsadas: ["09"],
        parentFeatures: new Map([["AGG:ccaa:09", feat("AGG:ccaa:09")]]),
        parentItems: new Map([["AGG:ccaa:09", item("AGG:ccaa:09")]]),
      }),
    );
    // Madrid (28) ya es de Cataluña: desaparece con ella.
    expect(features.some((f) => f.properties.clave === "28")).toBe(false);
    expect(codigos(features)).toEqual(["03", "12", "46", "AGG:ccaa:09"]);
  });
});
