import { describe, it, expect } from "vitest";
import "@/lib/i18n/en/registro";
import * as jerarquia from "@/lib/core/hierarchy";
import { jerarquiaDeUbicaciones } from "@/lib/core/hierarchy";
import {
  buildHierarchy,
  nivelesPorDebajo,
  conNivelesServidos,
  etiquetaDeNivel,
} from "@/lib/core/hierarchy";
import { profundidadPorFuente } from "@/lib/core/divisionVieja";
import { nivelServido } from "./_nivelesServidos";
import { codigoOficial, esAgregado, esVirtual, idDeVirtual, idVirtualDe, virtualCode } from "@/lib/core/ambito";
import { partirClaveProfunda } from "@/lib/core/frontera";
import type { HierarchyData } from "@/lib/types";
import { comoServida, respuestasDeJerarquia } from "./_jerarquia";

const DATA: HierarchyData = {
  niveles: [
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
  ],
  edges: [
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "17", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "01", hijoNivel: "provincia", padreCodigo: "16", padreNivel: "ccaa" },
  ],
};

describe("core/hierarchy", () => {
  const h = buildHierarchy(DATA);

  it("ordena niveles por depth y expone base/leaf", () => {
    expect(h.levels.map((l) => l.key)).toEqual(["ccaa", "provincia", "municipio"]);
    expect(h.baseLevel).toBe("ccaa");
    expect(h.leafLevel).toBe("municipio");
  });

  it("childLevel/parentLevel recorren la escalera por depth", () => {
    expect(h.childLevel("ccaa")).toBe("provincia");
    expect(h.childLevel("provincia")).toBe("municipio");
    expect(h.childLevel("municipio")).toBeNull();
    expect(h.parentLevel("municipio")).toBe("provincia");
    expect(h.parentLevel("provincia")).toBe("ccaa");
    expect(h.parentLevel("ccaa")).toBeNull();
  });

  it("childrenOf/parentOf resuelven aristas coarse del grafo", () => {
    expect(h.childrenOf("09", "ccaa").sort()).toEqual(["08", "17"]);
    expect(h.childrenOf("99", "ccaa")).toEqual([]);
    expect(h.parentOf("08", "provincia")).toBe("09");
    expect(h.parentOf("01", "provincia")).toBe("16");
    // La relación leaf (municipio→provincia) no viaja en las aristas coarse, y ya no se deriva del
    // prefijo de su código (fase 3, C7, NIV-11): sin arista, sin padre.
    expect(h.parentOf("08019", "municipio")).toBeNull();
    expect(h.parentAggCode("08019", "municipio")).toBeNull();
  });

  it("ya no hay padre por prefijo de código (fase 3, C7): ni la función ni su tabla de longitudes", () => {
    expect("padrePorPrefijo" in jerarquia).toBe(false);
    expect("LONGITUD_CODIGO" in jerarquia).toBe(false);
  });

  it("el padre servido de un municipio entra como arista SUELTA: `parentOf` y `ancestros` la ven, su nivel no se enumera", () => {
    const conSueltas = buildHierarchy({
      ...DATA,
      edges: [...DATA.edges, { hijoCodigo: "08019", hijoNivel: "municipio", padreCodigo: "08", padreNivel: "provincia" }],
      nivelesEnumerados: ["provincia"],
    });
    expect(conSueltas.parentOf("08019", "municipio")).toBe("08");
    expect(conSueltas.parentAggCode("08019", "municipio")).toBe("AGG:provincia:08");
    expect(conSueltas.ancestros("08019", "municipio")).toEqual([
      { nivel: "provincia", codigo: "08" },
      { nivel: "ccaa", codigo: "09" },
    ]);
    // La provincia no enumera sus municipios por una arista suelta.
    expect(conSueltas.childrenOf("08", "provincia")).toEqual([]);
    expect(conSueltas.unidadesDe("municipio")).toEqual([]);
  });

  it("parentAggCode usa el prefijo AGG:ccaa: para la CCAA (back-compat)", () => {
    expect(h.parentAggCode("08", "provincia")).toBe("AGG:ccaa:09");
    expect(h.parentAggCode("09", "ccaa")).toBeNull();
  });

  it("nivelesPorDebajo lista los niveles más detallados que el ámbito actual", () => {
    // Sin ancestros (toda España): todos los niveles son visibles "por debajo".
    expect(nivelesPorDebajo(h, [])).toEqual(["ccaa", "provincia", "municipio"]);
    // Dentro de una CCAA: provincias y municipios.
    expect(nivelesPorDebajo(h, [{ nivel: "ccaa" }])).toEqual(["provincia", "municipio"]);
    // Dentro de una provincia: solo municipios.
    expect(nivelesPorDebajo(h, [{ nivel: "provincia" }])).toEqual(["municipio"]);
    // El ancestro más profundo manda aunque el path no esté ordenado.
    expect(nivelesPorDebajo(h, [{ nivel: "provincia" }, { nivel: "ccaa" }])).toEqual(["municipio"]);
  });

  it("buildHierarchy(undefined) devuelve un resolver vacío seguro", () => {
    const empty = buildHierarchy(undefined);
    expect(empty.levels).toEqual([]);
    expect(empty.childLevel("ccaa")).toBeNull();
    expect(empty.childrenOf("09", "ccaa")).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// La vista mundial y los niveles SERVIDOS (fase 3, C2b y C9b). La jerarquía sale de `/api/ubicaciones`
// (`jerarquiaDeUbicaciones`; aquí, de las respuestas que darían una escrita a mano,
// `respuestasDeJerarquia`): el nivel de los países por su nivel del dato (`pais`), los padres
// declarados y la profundidad declarada; los niveles bajo los demás países los cuelga
// `conNivelesServidos` con lo que sirve `/api/ubicaciones` para el país (o el mundo) y la cartografía:
// claves = la profundidad, etiquetas del catálogo o genéricas, y tantos como haya.
// ─────────────────────────────────────────────────────────────────────────────
describe("core/hierarchy · jerarquiaDeUbicaciones y los niveles servidos", () => {
  const CON_NACION: HierarchyData = {
    niveles: [
      { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
      { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
      { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
      { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    ],
    // La raíz por su clave, una sola identidad (fase 3, C9a): la de sus aristas y la de su feature.
    edges: [{ hijoCodigo: "09", hijoNivel: "ccaa", padreCodigo: "id:281531", padreNivel: "nacion" }],
    raiz: { codigo: "id:281531", nombre: "España", nivel: "nacion" },
  };
  const MUNDO = comoServida(CON_NACION)!;
  // Francia en CGAZ: tres niveles con nombre y uno sin él (se rotula en genérico).
  const FRANCIA = [
    nivelServido(1, { etiqueta: "Región", etiquetaPlural: "Regiones", nUnidades: 13 }),
    nivelServido(2, { etiqueta: "Departamento", etiquetaPlural: "Departamentos", nUnidades: 96 }),
    nivelServido(3, { etiqueta: "Arrondissement", etiquetaPlural: "Arrondissements", nUnidades: 320 }),
    nivelServido(4, { nUnidades: 2054 }),
  ];
  const H = buildHierarchy(conNivelesServidos(MUNDO, FRANCIA));

  it("renombra el nivel nación a `pais` conservando depth y etiquetas", () => {
    expect(H.level("pais")?.labelPlur).toBe("Países");
    expect(H.level("nacion")).toBeNull();
  });

  it("ya no inyecta las divisiones: sin niveles servidos, bajo «Países» solo está España", () => {
    const solo = buildHierarchy(MUNDO);
    expect(solo.levels.map((l) => l.key)).toEqual(["subregion", "pais", "ccaa", "provincia"]);
    expect(solo.childLevels("pais")).toEqual(["ccaa"]);
    expect(solo.childLevel("pais", "FRA")).toBeNull();
    for (const k of ["adm1", "adm2", "1"]) expect(solo.level(k)).toBeNull();
  });

  it("pone la profundidad DECLARADA a los niveles del catálogo, relativa a la raíz (el país, 0)", () => {
    expect(MUNDO.niveles.map((n) => [n.key, n.profundidad])).toEqual([
      ["subregion", -1],
      ["pais", 0],
      ["ccaa", 1],
      ["provincia", 2],
    ]);
  });

  it("cuelga de `pais` los niveles servidos, con su profundidad por clave y su etiqueta", () => {
    expect(H.childLevels("pais")).toEqual(["ccaa", "1"]);
    expect(H.level("1")).toMatchObject({ labelSing: "Región", labelPlur: "Regiones", padre: "pais", profundidad: 1, nivelDato: "adm1" });
    expect(H.level("2")).toMatchObject({ labelPlur: "Departamentos", padre: "1", profundidad: 2 });
    // Sin etiqueta en el catálogo, la genérica con su nivel.
    expect(H.level("4")?.labelSing).toBe("División de nivel 4");
    expect(H.level("4")?.labelPlur).toBe("Divisiones de nivel 4");
    // La misma profundidad que ccaa: es lo que la escalera lineal no sabía representar.
    expect(H.level("1")?.depth).toBe(H.level("ccaa")?.depth);
    expect(H.level("3")?.depth).toBe((H.level("pais")?.depth ?? 0) + 3);
  });

  it("tantos niveles como sirve el país: ni uno más (Natural Earth, uno solo)", () => {
    // Antes «Ver por» listaba cinco «Divisiones» en cualquier país (NIV-07).
    const ne = buildHierarchy(conNivelesServidos(MUNDO, [nivelServido(1, { nUnidades: 101 })]));
    expect(ne.childLevel("pais", "FRA")).toBe("1");
    expect(ne.childLevel("1")).toBeNull();
    expect(nivelesPorDebajo(ne, [{ nivel: "pais", codigo: "FRA" }])).toEqual(["1"]);
    expect(ne.level("1")?.labelPlur).toBe("Divisiones");
    // El nivel en curso que esta cartografía no sirve (Francia nivel 2 → Natural Earth): la
    // etiqueta genérica por su profundidad, no la clave en crudo; en los dos idiomas.
    expect(ne.level("2")).toBeFalsy();
    expect(etiquetaDeNivel(ne, "2", "plur")).toBe("Divisiones de nivel 2");
    expect(etiquetaDeNivel(ne, "2", "sing", "en")).toBe("Level 2 division");
    expect(etiquetaDeNivel(ne, "1", "plur", "en")).toBe("Divisiones");
    // Lo que no es un nivel servido (el país, una clave vieja que no está) sale como está.
    expect(etiquetaDeNivel(ne, "0", "plur")).toBe("0");
    expect(etiquetaDeNivel(ne, "comarca", "sing")).toBe("comarca");
    expect(etiquetaDeNivel(ne, "provincia", "sing")).toBe("Prov");
  });

  it("mientras la jerarquía no llega (la vacía), ninguna clave cruda: «…» en los dos idiomas (C9c)", () => {
    const vacia = buildHierarchy(undefined);
    for (const nivel of ["pais", "subregion", "provincia", "2"]) {
      expect(etiquetaDeNivel(vacia, nivel, "plur")).toBe("…");
      expect(etiquetaDeNivel(vacia, nivel, "sing", "en")).toBe("…");
    }
    // Una carga fallida no está «cargando»: lo de siempre (la clave, o la genérica de un nivel servido).
    expect(jerarquia.esJerarquiaSinCargar(vacia)).toBe(true);
    expect(jerarquia.esJerarquiaSinCargar(jerarquia.JERARQUIA_FALLIDA)).toBe(false);
    expect(etiquetaDeNivel(jerarquia.JERARQUIA_FALLIDA, "pais", "plur")).toBe("pais");
    expect(etiquetaDeNivel(jerarquia.JERARQUIA_FALLIDA, "2", "plur")).toBe("Divisiones de nivel 2");
  });

  it("los del país y la profundidad del país no se duplican; sin niveles, el mismo objeto", () => {
    const conPais = conNivelesServidos(MUNDO, [nivelServido(0), ...FRANCIA]);
    expect(conPais!.niveles.filter((n) => n.key === "0")).toEqual([]);
    expect(conNivelesServidos(MUNDO, [])).toBe(MUNDO);
    expect(conNivelesServidos(MUNDO, null)).toBe(MUNDO);
    expect(conNivelesServidos(undefined, FRANCIA)).toBeUndefined();
  });

  it("la rama se elige por el CÓDIGO: España baja a sus comunidades, Francia a sus niveles servidos", () => {
    expect(H.childLevel("pais", "id:281531")).toBe("ccaa");
    expect(H.childLevel("pais", "FRA")).toBe("1");
    // La raíz se reconoce por su clave y SOLO por ella (fase 3, C9a): el ISO-2 de su escalera (`ES`)
    // ya no es ella, ni tampoco su ISO-3.
    expect(H.childLevel("pais", "ES")).toBe("1");
    expect(H.childLevel("pais", "ESP")).toBe("1");
    // Y no por parecido: otra clave que empieza igual no es España.
    expect(H.childLevel("pais", "id:2815310")).toBe("1");
    // Acepta el código con prefijo de agregado, como el resto del modelo.
    expect(H.childLevel("pais", "AGG:pais:id:281531")).toBe("ccaa");
  });

  it("la vista de la raíz como una sola unidad conserva la clave de su nivel en la escalera (C9a)", () => {
    // La declara el servidor (D14): la clave de la vista, su nivel del dato y su nombre, el de los países.
    expect(H.raiz).toMatchObject({ codigo: "id:281531", nivel: "pais", nivelComoUnidad: "nacion", nivelDato: "nacional", etiqueta: "País" });
    // Ese nivel no es ninguno de la jerarquía compuesta.
    expect(H.level("nacion")).toBeNull();
  });

  it("sin código y con bifurcación devuelve null en vez de adivinar una rama", () => {
    expect(H.childLevel("pais")).toBeNull();
    // Dentro de una rama ya no hay ambigüedad: el código sobra.
    expect(H.childLevel("ccaa")).toBe("provincia");
  });

  it("el padre sigue siendo único en las dos ramas", () => {
    expect(H.parentLevel("ccaa")).toBe("pais");
    expect(H.parentLevel("1")).toBe("pais");
    expect(H.parentLevel("pais")).toBe("subregion");
  });

  it("`esDescendiente` sigue las ramas, no la profundidad", () => {
    expect(H.esDescendiente("provincia", "pais")).toBe(true);
    expect(H.esDescendiente("1", "pais")).toBe(true);
    // Comparten depth y no se ven la una a la otra: es justo lo que `depth` no distinguía.
    expect(H.esDescendiente("1", "ccaa")).toBe(false);
    expect(H.esDescendiente("provincia", "1")).toBe(false);
    expect(H.esDescendiente("3", "1")).toBe(true);
    expect(H.esDescendiente("provincia", "2")).toBe(false);
  });

  it("`nivelesPorDebajo` desde Francia ofrece sus niveles servidos y NO comunidades autónomas", () => {
    expect(nivelesPorDebajo(H, [{ nivel: "pais", codigo: "FRA" }])).toEqual(["1", "2", "3", "4"]);
    expect(nivelesPorDebajo(H, [{ nivel: "pais", codigo: "id:281531" }])).toEqual(["ccaa", "provincia"]);
    // Dentro de una región, sólo los niveles por debajo de ella.
    expect(nivelesPorDebajo(H, [{ nivel: "pais", codigo: "FRA" }, { nivel: "1", codigo: "id:566721" }])).toEqual([
      "2", "3", "4",
    ]);
  });

  it("sin drill se ofrece la rama de la raíz, no la del resto del mundo", () => {
    // "Ver por divisiones" sin decir de qué país pediría las de todo el planeta.
    expect(nivelesPorDebajo(H, [])).toEqual(["subregion", "pais", "ccaa", "provincia"]);
  });

  it("las aristas quedan remapeadas al nivel `pais`", () => {
    expect(H.childrenOf("id:281531", "pais")).toEqual(["09"]);
    expect(H.raiz?.nivel).toBe("pais");
  });

  it("sin ámbitos con cartografía propia (ni raíz), solo el esqueleto del mundo, sin escalera", () => {
    const r = respuestasDeJerarquia(CON_NACION);
    const sinRaiz = jerarquiaDeUbicaciones({ ...r, mundo: { ...r.mundo, ambitosPropios: [] }, raiz: null, segundo: null });
    expect(sinRaiz.raiz).toBeUndefined();
    expect(sinRaiz.niveles.map((n) => n.key)).toEqual(["subregion", "pais"]);
    expect(buildHierarchy(sinRaiz).childLevels("pais")).toEqual([]);
  });

  it("una jerarquía SIN `padre` se sigue comportando como la escalera de siempre", () => {
    const lineal = buildHierarchy(DATA);
    expect(lineal.childLevel("ccaa")).toBe("provincia");
    expect(lineal.parentLevel("municipio")).toBe("provincia");
    expect(lineal.childLevels("provincia")).toEqual(["municipio"]);
    expect(lineal.esDescendiente("municipio", "ccaa")).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Profundidades con huecos. `geo.nivel` no las tiene consecutivas —entre `mesa` (4) y
// `barrio` (6) no hay ningún 5— y mientras el padre de un nivel fue `depth - 1` exacto,
// el nivel de debajo de un hueco se quedaba sin padre: sin drill, sin agregación hacia
// arriba y sin ámbito. No mordía sólo porque esos dos niveles están inactivos y
// `getNiveles` los filtra, así que lo que llegaba al cliente venía consecutivo por
// curación manual del catálogo.
// ─────────────────────────────────────────────────────────────────────────────
describe("core/hierarchy · profundidades no consecutivas", () => {
  const CON_HUECO: HierarchyData = {
    niveles: [
      { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Mun", labelPlur: "Muns" },
      { key: "seccion", depth: 3, entityType: "seccion", labelSing: "Sec", labelPlur: "Secs" },
      { key: "mesa", depth: 4, entityType: "mesa", labelSing: "Mesa", labelPlur: "Mesas" },
      // Sin `depth` 5: es el hueco que hay hoy en el catálogo.
      { key: "barrio", depth: 6, entityType: "barrio", labelSing: "Barrio", labelPlur: "Barrios" },
    ],
    edges: [],
  };
  const H = buildHierarchy(CON_HUECO);

  it("el nivel de debajo del hueco tiene padre: el inmediato por encima, no `depth - 1`", () => {
    expect(H.parentLevel("barrio")).toBe("mesa");
    expect(H.childLevel("mesa")).toBe("barrio");
  });

  it("se puede bajar y subir saltando el hueco", () => {
    expect(H.childLevels("mesa")).toEqual(["barrio"]);
    expect(H.esDescendiente("barrio", "municipio")).toBe(true);
    expect(H.esDescendiente("municipio", "barrio")).toBe(false);
  });

  it("el hueco no se cuela como nivel: bajar desde él no inventa nada", () => {
    expect(H.childLevel("barrio")).toBeNull();
    expect(H.parentLevel("municipio")).toBeNull();
  });

  it("`nivelesPorDebajo` cruza el hueco entero", () => {
    expect(nivelesPorDebajo(H, [{ nivel: "seccion", codigo: "0800101001" }])).toEqual([
      "mesa",
      "barrio",
    ]);
  });

  it("con profundidades consecutivas se comporta igual que siempre", () => {
    const lineal = buildHierarchy(DATA);
    expect(lineal.parentLevel("municipio")).toBe("provincia");
    expect(lineal.childLevel("ccaa")).toBe("provincia");
  });
});

describe("core/divisionVieja · profundidadPorFuente (hasta dónde baja cada cartografía, catálogo de fronteras)", () => {
  it("baja por clases: los ADM3 de gbOpen cuelgan de los ADM2 de CGAZ, así que CGAZ llega a 5", () => {
    // La forma real de la base en octubre de 2026.
    const clases = [
      { sourceId: "geoboundaries_cgaz", nivel: 1, padreSourceId: null },
      { sourceId: "natural_earth", nivel: 1, padreSourceId: null },
      { sourceId: "geoboundaries_cgaz", nivel: 2, padreSourceId: "geoboundaries_cgaz" },
      { sourceId: "geoboundaries_gbopen", nivel: 3, padreSourceId: "geoboundaries_cgaz" },
      { sourceId: "geoboundaries_gbopen", nivel: 4, padreSourceId: "geoboundaries_gbopen" },
      { sourceId: "geoboundaries_gbopen", nivel: 5, padreSourceId: "geoboundaries_gbopen" },
    ];
    const p = profundidadPorFuente(clases);
    expect(p.get("geoboundaries_cgaz")).toBe(5);
    // Natural Earth: nadie cuelga de sus ADM1.
    expect(p.get("natural_earth")).toBe(1);
    // gbOpen no tiene ADM1 propias: no es una cartografía que se pueda elegir.
    expect(p.has("geoboundaries_gbopen")).toBe(false);
  });

  it("un hueco en la cadena corta la bajada: sin ADM3 no se llega a ADM4 aunque exista", () => {
    const p = profundidadPorFuente([
      { sourceId: "a", nivel: 1, padreSourceId: null },
      { sourceId: "a", nivel: 2, padreSourceId: "a" },
      { sourceId: "b", nivel: 4, padreSourceId: "c" },
    ]);
    expect(p.get("a")).toBe(2);
  });

  it("sin ADM1 no hay nada que medir", () => {
    expect(profundidadPorFuente([]).size).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Reasignar ubicaciones: el resolver recibe aristas de override (`core/reasignacion.ts`)
// y tiene que seguir sin enumerar lo que no está completo, y bajar por la rama de la
// raíz desde un país virtual hecho de comunidades.
// ─────────────────────────────────────────────────────────────────────────────
describe("core/hierarchy · gate de `nivelesEnumerados`", () => {
  // Una arista suelta de municipio, como la que deja mover 08019 a la provincia 17.
  const CON_OVERRIDE: HierarchyData = {
    ...DATA,
    edges: [
      ...DATA.edges,
      { hijoCodigo: "08019", hijoNivel: "municipio", padreCodigo: "17", padreNivel: "provincia" },
      { hijoCodigo: "09001", hijoNivel: "municipio", padreCodigo: "VIR:x", padreNivel: "provincia" },
    ],
  };

  it("sin la lista, todo nivel con aristas cuenta como completo (comportamiento de siempre)", () => {
    const h = buildHierarchy(CON_OVERRIDE);
    expect(h.childrenOf("17", "provincia")).toEqual(["08019"]);
  });

  it("con la lista, un nivel no enumerado no lista hijos pero `parentOf` sí los ve", () => {
    const h = buildHierarchy({ ...CON_OVERRIDE, nivelesEnumerados: ["provincia"] });
    expect(h.childrenOf("17", "provincia")).toEqual([]);
    expect(h.parentOf("08019", "municipio")).toBe("17");
    // Los niveles completos siguen enumerando.
    expect(h.childrenOf("09", "ccaa").sort()).toEqual(["08", "17"]);
  });

  it("una virtual enumera sus hijos a cualquier nivel", () => {
    const h = buildHierarchy({ ...CON_OVERRIDE, nivelesEnumerados: ["provincia"] });
    expect(h.childrenOf("VIR:x", "provincia")).toEqual(["09001"]);
    expect(h.parentOf("09001", "municipio")).toBe("VIR:x");
  });

  // `unidadesDe` (fase 3, C5b: la lista de las comunidades, que ya no tiene otra) pasa por la misma
  // puerta: las dos aristas sueltas de municipio no hacen de su nivel una lista de dos municipios.
  it("`unidadesDe`: un nivel enumerado lista todas sus unidades; uno que no, ninguna", () => {
    const h = buildHierarchy({ ...CON_OVERRIDE, nivelesEnumerados: ["provincia"] });
    expect([...h.unidadesDe("provincia")].sort()).toEqual(["01", "08", "17"]);
    expect(h.unidadesDe("municipio")).toEqual([]);
    // Sin la lista, todo nivel con aristas cuenta como completo (comportamiento de siempre).
    expect([...buildHierarchy(CON_OVERRIDE).unidadesDe("municipio")].sort()).toEqual(["08019", "09001"]);
    // Un nivel sin aristas, o que no existe, no tiene unidades.
    expect(h.unidadesDe("ccaa")).toEqual([]);
    expect(h.unidadesDe("nada")).toEqual([]);
  });
});

describe("core/hierarchy · `ramaRaiz`", () => {
  const MUNDO: HierarchyData = {
    niveles: [
      { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
      { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    ],
    edges: [{ hijoCodigo: "09", hijoNivel: "ccaa", padreCodigo: "VIR:cat", padreNivel: "nacion" }],
    raiz: { codigo: "id:281531", nombre: "España", nivel: "nacion" },
  };

  const SERVIDOS = [nivelServido(1)];

  it("sin la lista, un país virtual baja por los niveles servidos", () => {
    expect(buildHierarchy(conNivelesServidos(comoServida(MUNDO), SERVIDOS)).childLevel("pais", "VIR:cat")).toBe("1");
  });

  it("con la lista, baja por la escalera de la raíz (también con prefijo de agregado)", () => {
    const h = buildHierarchy({ ...conNivelesServidos(comoServida(MUNDO), SERVIDOS)!, ramaRaiz: ["VIR:cat"] });
    expect(h.childLevel("pais", "VIR:cat")).toBe("ccaa");
    expect(h.childLevel("pais", "AGG:pais:VIR:cat")).toBe("ccaa");
    // La raíz sigue igual y el resto del mundo también.
    expect(h.childLevel("pais", "id:281531")).toBe("ccaa");
    expect(h.childLevel("pais", "FRA")).toBe("1");
  });
});

describe("core/hierarchy · códigos `VIR:`", () => {
  it("helpers de código", () => {
    expect(virtualCode("x")).toBe("VIR:x");
    expect(esVirtual("VIR:x")).toBe(true);
    expect(esVirtual("AGG:ccaa:VIR:x")).toBe(false);
    expect(idDeVirtual("VIR:x")).toBe("x");
    expect(idDeVirtual("FUS:x")).toBeNull();
    // Con prefijo de agregado (el espejo del mapa), solo `idVirtualDe`.
    expect(idVirtualDe("AGG:ccaa:VIR:x")).toBe("x");
    expect(idVirtualDe("AGG:ccaa:VIR:x")).toBe("x");
    expect(idVirtualDe("VIR:x")).toBe("x");
    expect(idVirtualDe("AGG:ccaa:09")).toBeNull();
  });

  it("no es un agregado y su código oficial es él mismo", () => {
    expect(esAgregado("VIR:x")).toBe(false);
    expect(codigoOficial("VIR:x")).toBe("VIR:x");
    expect(codigoOficial("AGG:ccaa:VIR:x")).toBe("VIR:x");
    expect(codigoOficial("AGG:pais:VIR:x")).toBe("VIR:x");
  });

  it("no se corta por prefijo ni se lee como clave profunda", () => {
    expect(buildHierarchy(DATA).parentOf("VIR:x", "municipio")).toBeNull();
    expect(buildHierarchy(DATA).parentOf("VIR:abcde", "seccion")).toBeNull();
    expect(partirClaveProfunda("VIR:x")).toBeNull();
    expect(partirClaveProfunda("ccaa:AGG:ccaa:VIR:x")).toEqual({ nivel: "ccaa", codigo: "AGG:ccaa:VIR:x" });
  });
});

describe("core/hierarchy · el código propio de las unidades por su clave (fase 3, C6a)", () => {
  // Las provincias por su clave en las aristas y su INE aparte (`codigos`), con un `09` que es a la vez
  // una comunidad (Cataluña) y una provincia (Burgos): el nivel decide.
  const POR_CLAVE: HierarchyData = {
    ...DATA,
    edges: [
      { hijoCodigo: "id:2", hijoNivel: "provincia", padreCodigo: "id:9", padreNivel: "ccaa" },
      { hijoCodigo: "id:3", hijoNivel: "provincia", padreCodigo: "id:9", padreNivel: "ccaa" },
    ],
    codigos: [
      { nivel: "ccaa", clave: "id:9", codigo: "09" },
      { nivel: "provincia", clave: "id:2", codigo: "08" },
      { nivel: "provincia", clave: "id:3", codigo: "09" },
    ],
  };

  it("`claveDeCodigo`, por nivel: el 09 de una provincia no es el de una comunidad", () => {
    const h = buildHierarchy(POR_CLAVE);
    expect(h.claveDeCodigo("09", "provincia")).toBe("id:3");
    expect(h.claveDeCodigo("09", "ccaa")).toBe("id:9");
    expect(h.claveDeCodigo(" 08 ", "provincia")).toBe("id:2");
    expect(h.claveDeCodigo("99", "provincia")).toBeNull();
    expect(h.claveDeCodigo("09", "municipio")).toBeNull();
  });

  it("un municipio no cuelga de su provincia por el prefijo de su código (fase 3, C7): sin arista, sin padre", () => {
    const h = buildHierarchy(POR_CLAVE);
    expect(h.parentOf("09059", "municipio")).toBeNull();
    expect(h.parentAggCode("09059", "municipio")).toBeNull();
    expect(h.ancestros("08019", "municipio")).toEqual([]);
    expect(buildHierarchy(DATA).parentOf("09059", "municipio")).toBeNull();
    // Con su padre servido (una arista suelta, por su clave), sube por la clave de su provincia.
    const conSuelta = buildHierarchy({
      ...POR_CLAVE,
      edges: [...POR_CLAVE.edges, { hijoCodigo: "id:59", hijoNivel: "municipio", padreCodigo: "id:3", padreNivel: "provincia" }],
      nivelesEnumerados: ["provincia"],
    });
    expect(conSuelta.ancestros("id:59", "municipio")).toEqual([
      { nivel: "provincia", codigo: "id:3" },
      { nivel: "ccaa", codigo: "id:9" },
    ]);
  });

  it("una unidad por su clave no cuelga de nadie sin arista: su clave no lleva dentro la de nadie", () => {
    // La provincia por su clave, preguntada como si fuera un municipio (el menú lo hace): sin padre.
    expect(buildHierarchy(POR_CLAVE).parentOf("id:283101", "municipio")).toBeNull();
  });

  it("`jerarquiaDeUbicaciones` saca los códigos propios de las unidades de la raíz servidas", () => {
    const h = buildHierarchy(
      comoServida({
        ...POR_CLAVE,
        niveles: [{ key: "nacion", depth: -1, entityType: "n", labelSing: "P", labelPlur: "Ps" }, ...POR_CLAVE.niveles],
        edges: [{ hijoCodigo: "id:9", hijoNivel: "ccaa", padreCodigo: "id:1", padreNivel: "nacion" }, ...POR_CLAVE.edges],
        raiz: { codigo: "id:1", nombre: "R", nivel: "nacion" },
      }),
    );
    expect(h.claveDeCodigo("09", "provincia")).toBe("id:3");
    expect(h.claveDeCodigo("09", "ccaa")).toBe("id:9");
    expect(h.codigoDeClave("id:3")).toBe("09");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// La raíz del ámbito que se mira (fase 3, C9b, NIV-71, API-48): no hay «la» raíz del contrato; de los
// ámbitos con cartografía propia que sirve `/api/ubicaciones`, el del camino de drill y, sin él, el
// primero (el país implícito de una vista sin país).
// ─────────────────────────────────────────────────────────────────────────────
describe("core/hierarchy · raizDeLaVista", () => {
  const PROPIOS = [
    { clave: "id:1", cartografia: "propia_1" },
    { clave: "id:2", cartografia: "propia_2" },
  ];
  it("el del camino de drill, también con prefijo de agregado; sin él, el primero", () => {
    expect(jerarquia.raizDeLaVista(PROPIOS, [{ codigo: "id:2" }, { codigo: "id:77" }])).toBe("id:2");
    expect(jerarquia.raizDeLaVista(PROPIOS, [{ codigo: "AGG:pais:id:2" }])).toBe("id:2");
    expect(jerarquia.raizDeLaVista(PROPIOS, [{ codigo: "id:77" }])).toBe("id:1");
    expect(jerarquia.raizDeLaVista(PROPIOS, [])).toBe("id:1");
  });
  it("sin ámbitos con cartografía propia, ninguna", () => {
    expect(jerarquia.raizDeLaVista([], [{ codigo: "id:1" }])).toBeNull();
    expect(jerarquia.raizDeLaVista(null, [])).toBeNull();
  });
  it("la jerarquía de la segunda: su escalera, no la de la primera", () => {
    const d = jerarquiaDeUbicaciones({
      mundo: { ambito: null, cartografia: { id: "c", conFecha: false }, ambitosPropios: PROPIOS, niveles: [
        { clave: "0", etiqueta: "País", etiquetaPlural: "Países", nUnidades: 2, conFrontera: true, areaKm2: null, zoomMin: null, nivelDato: "pais" },
      ], ubicaciones: [] },
      raiz: { ambito: { clave: "id:2", nombre: "Dos", codigo: "DOS", esquema: "iso", clase: "pais", profundidad: 0, bbox: null },
        cartografia: { id: "propia_2", conFecha: false },
        niveles: [{ clave: "1", etiqueta: "Condado", etiquetaPlural: "Condados", nUnidades: 1, conFrontera: true, areaKm2: null, zoomMin: null, nivelDato: "condado" }],
        ubicaciones: [{ clave: "id:21", nombre: "C", codigo: "21", esquema: "x", padre: "id:2", nHijos: 0, profundidad: 1 }] },
    });
    expect(d.raiz).toMatchObject({ codigo: "id:2", nombre: "Dos", codigoPais: "DOS", nivel: "pais" });
    const h = buildHierarchy(d);
    expect(h.childLevel("pais", "id:2")).toBe("condado");
    expect(h.childLevel("pais", "id:1")).toBeNull();
    expect(h.childrenOf("id:2", "pais")).toEqual(["id:21"]);
    expect(h.level("condado")).toMatchObject({ labelPlur: "Condados", soloRaiz: true, porEntidad: true, profundidad: 1 });
  });
});
