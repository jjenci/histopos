import { describe, it, expect } from "vitest";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { conDivisiones } from "./_nivelesServidos";
import {
  ambitosDeLasOpciones,
  caminoDelAmbito,
  entraEnLaUnidad,
  gruposComparables,
  opcionesConSuPadre,
  peldanoDeLaVista,
  opcionesDePeldano,
  pasosAmbito,
  peldanosAmbito,
  type EscenarioDePeldano,
  type PeldanoAmbito,
} from "@/lib/core/pasosAmbito";
import type { HierarchyData, Miembro } from "@/lib/types";

// La forma real de la jerarquía (`jerarquiaDeUbicaciones`, de `/api/ubicaciones`; antes `/api/hierarchy`):
// subregión → nación (España) → ccaa → provincia → municipio → sección, con las aristas de los países a
// su subregión y de las comunidades a la raíz, y los niveles servidos de los demás países («1»…«5»,
// `conDivisiones`).
const HDATA: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -1, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones", profundidad: -1 },
    { key: "pais", depth: 0, entityType: "pais", labelSing: "País", labelPlur: "Países", profundidad: 0, padre: "subregion" },
    {
      key: "ccaa", depth: 1, entityType: "ccaa", labelSing: "Comunidad autónoma", labelPlur: "Comunidades autónomas", profundidad: 1,
      padre: "pais", soloRaiz: true,
    },
    { key: "provincia", depth: 2, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias", profundidad: 2, padre: "ccaa" },
    { key: "municipio", depth: 3, entityType: "municipio", labelSing: "Municipio", labelPlur: "Municipios", profundidad: 3, padre: "provincia" },
    { key: "seccion", depth: 4, entityType: "seccion", labelSing: "Sección", labelPlur: "Secciones", profundidad: 4, padre: "municipio" },
  ],
  edges: [
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "09", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "pais" },
    { hijoCodigo: "FRA", hijoNivel: "pais", padreCodigo: "155", padreNivel: "subregion" },
    { hijoCodigo: "ESP", hijoNivel: "pais", padreCodigo: "039", padreNivel: "subregion" },
    { hijoCodigo: "ITA", hijoNivel: "pais", padreCodigo: "039", padreNivel: "subregion" },
  ],
  // La raíz con una sola identidad, la de su arista de país (fase 3, C9a), y la clave de su vista
  // como una sola unidad.
  raiz: { codigo: "ESP", nombre: "España", nivel: "pais", nivelComoUnidad: "nacion" },
};
const hierarchy = buildHierarchy(conDivisiones(HDATA));

const peldanos = (drillPath: Miembro[], nivel: string) =>
  peldanosAmbito(hierarchy, drillPath, nivel).map((p) => [p.nivel, p.padre ? `${p.padre.nivel}:${p.padre.codigo}` : null, p.valor]);

describe("core/pasosAmbito · los peldaños salen de la jerarquía (NIV-26)", () => {
  it("el mapa mundial: el nivel más alto y, sin elegir nada, el de debajo entero; nada más", () => {
    expect(peldanos([], "pais")).toEqual([
      ["subregion", null, null],
      ["pais", null, null],
    ]);
  });

  it("la subregión elegida es el padre de los países", () => {
    expect(peldanos([{ nivel: "subregion", codigo: "039" }], "pais")).toEqual([
      ["subregion", null, "039"],
      ["pais", "subregion:039", null],
    ]);
  });

  it("bajo España, sus comunidades, provincias, municipios y secciones; bajo Francia, sus divisiones", () => {
    expect(
      peldanos(
        [
          { nivel: "pais", codigo: "ESP" },
          { nivel: "ccaa", codigo: "09" },
          { nivel: "provincia", codigo: "08" },
          { nivel: "municipio", codigo: "id:8019" },
        ],
        "seccion",
      ).map((p) => p[0]),
    ).toEqual(["subregion", "pais", "ccaa", "provincia", "municipio", "seccion"]);
    expect(peldanos([{ nivel: "pais", codigo: "FRA" }], "1")).toEqual([
      ["subregion", null, "155"],
      ["pais", "subregion:155", "FRA"],
      ["1", "pais:FRA", null],
    ]);
  });

  it("cuántos peldaños hay lo dice la jerarquía: un nivel por encima de la subregión o un sexto cabe", () => {
    const conRegion = buildHierarchy(
      conDivisiones({
        ...HDATA,
        niveles: [
          { key: "region", depth: -2, entityType: "region", labelSing: "Región", labelPlur: "Regiones", profundidad: -2 },
          ...HDATA.niveles.map((n) => (n.key === "subregion" ? { ...n, padre: "region" } : n)),
        ],
        edges: [...HDATA.edges, { hijoCodigo: "039", hijoNivel: "subregion", padreCodigo: "150", padreNivel: "region" }],
      }),
    );
    const pasos = peldanosAmbito(conRegion, [{ nivel: "pais", codigo: "ESP" }], "ccaa");
    expect(pasos.map((p) => [p.nivel, p.valor])).toEqual([
      ["region", "150"],
      ["subregion", "039"],
      ["pais", "ESP"],
      ["ccaa", null],
    ]);
    const hondo = peldanosAmbito(
      hierarchy,
      [1, 2, 3, 4, 5].reduce<Miembro[]>((c, k) => [...c, { nivel: String(k), codigo: `id:${k}` }], [{ nivel: "pais", codigo: "FRA" }]),
      "5",
    );
    expect(hondo.map((p) => p.nivel)).toEqual(["subregion", "pais", "1", "2", "3", "4", "5"]);
  });

  it("el rótulo de cada peldaño es el de su nivel, no «Subnivel N»", () => {
    const pasos = pasosAmbito(hierarchy, peldanosAmbito(hierarchy, [{ nivel: "ccaa", codigo: "09" }], "provincia"), () => ({
      opciones: [],
      cargando: false,
    }));
    expect(pasos.map((p) => p.etiqueta)).toEqual(["Subregión", "País", "Comunidad autónoma", "Provincia"]);
  });
});

describe("core/pasosAmbito · el ámbito sale de la ubicación (NIV-28, UI-60)", () => {
  it("el drill de una comunidad sin el país en el camino: el país y la subregión, de sus aristas", () => {
    expect(peldanos([{ nivel: "ccaa", codigo: "09" }], "provincia")).toEqual([
      ["subregion", null, "039"],
      ["pais", "subregion:039", "ESP"],
      ["ccaa", "pais:ESP", "09"],
      ["provincia", "ccaa:09", null],
    ]);
  });

  it("sin camino, una vista de la rama de la raíz mira la raíz; la de los países, el mundo", () => {
    expect(caminoDelAmbito(hierarchy, [], "provincia")).toEqual([
      { nivel: "subregion", codigo: "039" },
      { nivel: "pais", codigo: "ESP" },
    ]);
    expect(caminoDelAmbito(hierarchy, [], "pais")).toEqual([]);
    expect(caminoDelAmbito(hierarchy, [], "1")).toEqual([]);
  });

  it("España no se cuela en el camino de otro país (una división sin el país delante no tiene país)", () => {
    expect(caminoDelAmbito(hierarchy, [{ nivel: "1", codigo: "id:493" }], "2")).toEqual([{ nivel: "1", codigo: "id:493" }]);
  });

  it("cada paso del camino es el padre del siguiente aunque la jerarquía no lo sepa", () => {
    expect(
      caminoDelAmbito(
        hierarchy,
        [
          { nivel: "pais", codigo: "FRA" },
          { nivel: "1", codigo: "id:493" },
          { nivel: "2", codigo: "id:7001" },
        ],
        "3",
      ),
    ).toEqual([
      { nivel: "subregion", codigo: "155" },
      { nivel: "pais", codigo: "FRA" },
      { nivel: "1", codigo: "id:493" },
      { nivel: "2", codigo: "id:7001" },
    ]);
  });

  it("un municipio reasignado (por la jerarquía efectiva) abre con su provincia efectiva delante", () => {
    // La jerarquía efectiva conoce el padre del municipio por el escenario (una arista suelta).
    const efectiva = buildHierarchy(
      conDivisiones({
        ...HDATA,
        edges: [...HDATA.edges, { hijoCodigo: "id:9214", hijoNivel: "municipio", padreCodigo: "08", padreNivel: "provincia" }],
      }),
    );
    expect(peldanosAmbito(efectiva, [{ nivel: "municipio", codigo: "id:9214" }], "seccion").map((p) => [p.nivel, p.valor])).toEqual([
      ["subregion", "039"],
      ["pais", "ESP"],
      ["ccaa", "09"],
      ["provincia", "08"],
      ["municipio", "id:9214"],
      ["seccion", null],
    ]);
  });
});

const sinEscenario: EscenarioDePeldano = {
  hierarchy,
  salidasDe: () => [],
  entradasDe: () => [],
  virtuales: [],
  nombreDe: () => null,
};

describe("core/pasosAmbito · las unidades de un peldaño, iguales para cualquier nivel (NIV-27)", () => {
  const p: PeldanoAmbito = { nivel: "provincia", padre: { nivel: "ccaa", codigo: "09" }, valor: null };

  it("las servidas bajo su padre, por nombre", () => {
    const servidas = [
      { clave: "id:2", nombre: "Girona" },
      { clave: "id:1", nombre: "Barcelona" },
    ];
    expect(opcionesDePeldano(p, servidas, sinEscenario)).toEqual([
      { codigo: "id:1", nombre: "Barcelona" },
      { codigo: "id:2", nombre: "Girona" },
    ]);
  });

  it("con el escenario: sin las que salen, con las que entran (con su nombre) y con sus virtuales", () => {
    const esc: EscenarioDePeldano = {
      ...sinEscenario,
      salidasDe: (m) => (m.codigo === "09" ? [{ nivel: "provincia", codigo: "id:2" }] : []),
      entradasDe: (m) => (m.codigo === "09" ? [{ nivel: "provincia", codigo: "id:9" }] : []),
      nombreDe: (m) => (m.codigo === "id:9" ? "Huesca" : null),
      virtuales: [
        { id: "v1", nivel: "provincia", padre: { nivel: "ccaa", codigo: "09" }, nombre: "Mi provincia" },
        { id: "v2", nivel: "provincia", padre: { nivel: "ccaa", codigo: "13" }, nombre: "De otra" },
      ],
    };
    const servidas = [
      { clave: "id:1", nombre: "Barcelona" },
      { clave: "id:2", nombre: "Girona" },
    ];
    expect(opcionesDePeldano(p, servidas, esc).map((o) => o.nombre)).toEqual(["Barcelona", "Huesca", "Mi provincia"]);
  });

  it("bajo una unidad virtual (que la BD no conoce), sus hijas efectivas", () => {
    const virtual = buildHierarchy(
      conDivisiones({
        ...HDATA,
        edges: [...HDATA.edges, { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "VIR:x", padreNivel: "ccaa" }],
      }),
    );
    const esc = { ...sinEscenario, hierarchy: virtual, nombreDe: (m: Miembro) => (m.codigo === "08" ? "Barcelona" : null) };
    expect(opcionesDePeldano({ nivel: "provincia", padre: { nivel: "ccaa", codigo: "VIR:x" }, valor: null }, null, esc)).toEqual([
      { codigo: "08", nombre: "Barcelona" },
    ]);
  });
});

describe("core/pasosAmbito · con qué comparar (UI-59)", () => {
  const pasos = pasosAmbito(hierarchy, peldanosAmbito(hierarchy, [], "provincia"), (p) => ({
    opciones: p.nivel === "pais" ? [{ codigo: "FRA", nombre: "Francia" }] : p.nivel === "ccaa" ? [{ codigo: "09", nombre: "Cataluña" }] : [],
    cargando: false,
  }));

  it("las unidades de los peldaños, por nivel, y las de la vista si su nivel no es un peldaño", () => {
    const grupos = gruposComparables(hierarchy, pasos, {
      nivel: "provincia",
      unidades: [
        { codigo: "id:2", nombre: "Girona" },
        { codigo: "id:1", nombre: "Barcelona" },
      ],
    });
    expect(grupos.map((g) => [g.nivel, g.etiqueta, g.opciones.map((o) => o.nombre)])).toEqual([
      ["pais", "Países", ["Francia"]],
      ["ccaa", "Comunidades autónomas", ["Cataluña"]],
      ["provincia", "Provincias", ["Barcelona", "Girona"]],
    ]);
  });

  it("no las de un nivel sin otro debajo (la comparación enseña la otra por dentro)", () => {
    const grupos = gruposComparables(hierarchy, pasos, { nivel: "seccion", unidades: [{ codigo: "id:1", nombre: "S1" }] });
    expect(grupos.map((g) => g.nivel)).toEqual(["pais", "ccaa"]);
  });
});

describe("core/pasosAmbito · un peldaño de padre heredado no pierde alcance (ronda 1)", () => {
  const amb = (drillPath: Miembro[], nivel: string) => {
    const ps = peldanosAmbito(hierarchy, drillPath, nivel);
    return ambitosDeLasOpciones(ps, hierarchy).map((a, i) => [
      ps[i].nivel,
      ps[i].padreHeredado ?? false,
      a.ambito ? `${a.ambito.nivel}:${a.ambito.codigo}` : null,
      a.ampliado,
    ]);
  };

  it("heredado = no es un paso del camino de drill; elegido, sí", () => {
    // Las comunidades de España sin camino: la subregión y España las da el sitio, nadie las eligió.
    expect(amb([], "ccaa")).toEqual([
      ["subregion", false, null, false],
      // Los países: todos los del mundo (su subregión, heredada).
      ["pais", true, null, true],
      // Las comunidades: bajo España, que es su país: lo mismo que antes.
      ["ccaa", true, "pais:ESP", false],
    ]);
    // La subregión elegida acota los países a los suyos.
    expect(amb([{ nivel: "subregion", codigo: "039" }], "pais")).toEqual([
      ["subregion", false, null, false],
      ["pais", false, "subregion:039", false],
    ]);
  });

  it("bajo el país, un padre heredado amplía al país del camino (las provincias de toda España)", () => {
    // Una provincia elegida: su comunidad, heredada; las provincias se listan en toda España.
    expect(amb([{ nivel: "provincia", codigo: "08" }], "municipio")).toEqual([
      ["subregion", false, null, false],
      ["pais", true, null, true],
      ["ccaa", true, "pais:ESP", false],
      ["provincia", true, "pais:ESP", true],
      ["municipio", false, "provincia:08", false],
    ]);
  });

  it("las de su padre primero (con el escenario, como siempre) y luego las demás, sin repetir", () => {
    const [, pais] = peldanosAmbito(hierarchy, [], "ccaa");
    const r = opcionesConSuPadre(
      pais,
      [
        { clave: "FRA", nombre: "Francia", padre: "155" },
        { clave: "ITA", nombre: "Italia", padre: "039" },
        { clave: "DEU", nombre: "Alemania", padre: "155" },
        { clave: "ESP", nombre: "España", padre: "039" },
      ],
      { hierarchy, salidasDe: () => [], entradasDe: () => [], virtuales: [], nombreDe: () => null },
    );
    expect(r.opciones.map((o) => o.nombre)).toEqual(["España", "Italia", "Alemania", "Francia"]);
    expect(r.delPadre).toBe(2);
  });

  it("el nivel de la vista que no es un peldaño: sus unidades, bajo la unidad elegida más honda", () => {
    // Las provincias de toda España: tras «Comunidad autónoma» sin elegir no hay peldaño de provincias.
    expect(peldanoDeLaVista(peldanosAmbito(hierarchy, [], "provincia"), "provincia")).toEqual({
      nivel: "provincia",
      padre: { nivel: "pais", codigo: "ESP" },
      valor: null,
    });
    // Si ya es un peldaño, nada.
    expect(peldanoDeLaVista(peldanosAmbito(hierarchy, [{ nivel: "ccaa", codigo: "09" }], "provincia"), "provincia")).toBeNull();
  });
});

describe("core/pasosAmbito · entrar o seleccionar al elegir (ronda 1)", () => {
  const conNiveles = (n: number[], conFecha = false) => ({
    cartografia: { id: "x", conFecha },
    niveles: n.map((nUnidades, i) => ({
      clave: String(i + 1), etiqueta: null, etiquetaPlural: null, nUnidades, conFrontera: true, areaKm2: null, zoomMin: null, nivelDato: null,
    })),
  });

  it("se entra si tiene niveles con unidades; un territorio sin divisiones (Gibraltar) se selecciona", () => {
    expect(entraEnLaUnidad(conNiveles([13, 96]), false)).toBe(true);
    expect(entraEnLaUnidad(conNiveles([]), false)).toBe(false);
    expect(entraEnLaUnidad(conNiveles([0]), false)).toBe(false);
    expect(entraEnLaUnidad(null, false)).toBe(false);
  });

  it("con fecha, solo si sus niveles valen ese año (los de una cartografía con fecha)", () => {
    expect(entraEnLaUnidad(conNiveles([19]), true)).toBe(false);
    expect(entraEnLaUnidad(conNiveles([19], true), true)).toBe(true);
  });
});

