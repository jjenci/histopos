import { describe, expect, it } from "vitest";
import { buildHierarchy, conNivelAportado, nivelesPorDebajo, type NivelAportado } from "@/lib/core/hierarchy";
import { CARTOGRAFIA_ELECTORAL } from "@/lib/dominios/electoral/cartografia";
import type { HierarchyData } from "@/lib/types";
import { conDivisiones } from "./_nivelesServidos";
import { comoServida } from "./_jerarquia";
import { conCircunscripciones } from "./_circunscripciones";

const NIVEL_CIRCUNSCRIPCION = CARTOGRAFIA_ELECTORAL.nivel;

// La jerarquía tal y como la ve el cliente: el payload de `/api/hierarchy` pasado por
// `jerarquiaDeUbicaciones` (subregión → país → {ccaa | los niveles servidos «1»…}) y, con una
// elección de fuera activa, con el nivel que aporta la cartografía electoral (`conNivelAportado`
// con `CARTOGRAFIA_ELECTORAL`, fase 3, C13; antes `conCircunscripciones`, en el núcleo).
const RAW: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "Comunidad autónoma", labelPlur: "Comunidades autónomas" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias" },
  ],
  edges: [
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "ESP", hijoNivel: "nacion", padreCodigo: "039", padreNivel: "subregion" },
    { hijoCodigo: "DEU", hijoNivel: "nacion", padreCodigo: "155", padreNivel: "subregion" },
  ],
  // La raíz con una sola identidad, la de su arista de país (fase 3, C9a).
  raiz: { codigo: "ESP", nombre: "España", nivel: "nacion" },
};
const MUNDO = conDivisiones(RAW);

describe("conNivelAportado: un nivel de la cartografía de un dominio, sin nombrarlo", () => {
  // Un dominio inventado con un nivel inventado: el núcleo no sabe de qué es.
  const DISTRITO: NivelAportado = {
    clave: "distrito",
    labelSing: "Distrito",
    labelPlur: "Distritos",
    ambitos: ["FRA"],
    cartografia: { nivel: "3", contenedoras: null },
  };

  it("lo cuelga de los países que dice, con cómo se piden sus unidades y sin profundidad", () => {
    const d = conNivelAportado(MUNDO, DISTRITO)!;
    const n = d.niveles.find((x) => x.key === "distrito")!;
    expect(n).toMatchObject({ padre: "pais", soloPais: ["FRA"], labelPlur: "Distritos", tieneGeom: true });
    expect(n.cartografia).toEqual({ nivel: "3", contenedoras: null });
    expect(n.profundidad).toBeUndefined();
    const h = buildHierarchy(d);
    expect(h.childLevel("pais", "FRA")).toBe("distrito");
    expect(h.childLevel("pais", "DEU")).toBe("1");
  });

  it("sin nivel o sin países, EL MISMO objeto", () => {
    expect(conNivelAportado(MUNDO, null)).toBe(MUNDO);
    expect(conNivelAportado(MUNDO, { ...DISTRITO, ambitos: [] })).toBe(MUNDO);
    expect(conNivelAportado(MUNDO, { ...DISTRITO, ambitos: [" "] })).toBe(MUNDO);
  });
});

describe("las circunscripciones de una elección de fuera (el nivel de la cartografía electoral)", () => {
  it("sin país (elección española) devuelve EL MISMO objeto: la jerarquía de España es idéntica", () => {
    expect(conCircunscripciones(MUNDO, null)).toBe(MUNDO);
    expect(conCircunscripciones(MUNDO, [])).toBe(MUNDO);
    expect(conCircunscripciones(MUNDO, ["", "  "])).toBe(MUNDO);
    expect(conCircunscripciones(undefined, ["DEU"])).toBeUndefined();
  });

  it("sin nivel país (un payload sin mundo) no inventa nada", () => {
    expect(conCircunscripciones(RAW, ["DEU"])).toBe(RAW);
    expect(comoServida(RAW)!.niveles.some((n) => n.key === "pais")).toBe(true);
  });

  it("añade el nivel colgando del país, solo para ese país, y conserva lo demás del payload", () => {
    const conRama = { ...MUNDO, nivelesEnumerados: ["provincia"], ramaRaiz: ["VIR:x"] };
    const d = conCircunscripciones(conRama, ["DEU", "DE"])!;
    const n = d.niveles.find((x: { key: string }) => x.key === NIVEL_CIRCUNSCRIPCION)!;
    expect(n.padre).toBe("pais");
    expect(n.soloPais).toEqual(["DEU", "DE"]);
    expect(n.labelPlur).toBe("Circunscripciones");
    // Se piden por el camino general, con la cartografía de la elección: sus unidades son el nivel 2
    // de ella y sus contenedoras el 1 (fase 3, C13). Sin profundidad: grosor de frontera de siempre.
    expect(n.cartografia).toEqual({ nivel: "2", contenedoras: "1" });
    expect(n.profundidad).toBeUndefined();
    expect(d.nivelesEnumerados).toEqual(["provincia"]);
    expect(d.ramaRaiz).toEqual(["VIR:x"]);
    expect(d.edges).toBe(conRama.edges);
    // Idempotente: aplicarla dos veces no añade otro nivel.
    expect(conCircunscripciones(d, ["DEU"])).toBe(d);
  });

  describe("childLevel desde «Países»", () => {
    const h = buildHierarchy(conCircunscripciones(MUNDO, ["DEU", "DE"]));
    const hEs = buildHierarchy(MUNDO);

    it("Alemania baja a sus circunscripciones, por ISO-3, ISO-2 o como agregado", () => {
      expect(h.childLevel("pais", "DEU")).toBe(NIVEL_CIRCUNSCRIPCION);
      expect(h.childLevel("pais", "DE")).toBe(NIVEL_CIRCUNSCRIPCION);
      expect(h.childLevel("pais", "AGG:pais:DEU")).toBe(NIVEL_CIRCUNSCRIPCION);
    });

    it("Francia sigue bajando a sus divisiones y España a sus comunidades", () => {
      expect(h.childLevel("pais", "FRA")).toBe("1");
      expect(h.childLevel("pais", "ESP")).toBe("ccaa");
      // Ya no por el ISO-2 de su escalera (C9a): una sola identidad.
      expect(h.childLevel("pais", "ES")).toBe("1");
      // Sin código, con rama, no se adivina (como antes).
      expect(h.childLevel("pais")).toBeNull();
    });

    it("sin elección de fuera, Alemania baja a sus divisiones, como siempre", () => {
      expect(hEs.childLevel("pais", "DEU")).toBe("1");
      expect(hEs.level(NIVEL_CIRCUNSCRIPCION)).toBeNull();
    });

    it("la circunscripción es la hoja: sin hijos, su padre es el país", () => {
      expect(h.childLevel(NIVEL_CIRCUNSCRIPCION, "12")).toBeNull();
      expect(h.childLevels(NIVEL_CIRCUNSCRIPCION)).toEqual([]);
      expect(h.parentLevel(NIVEL_CIRCUNSCRIPCION)).toBe("pais");
      expect(h.esDescendiente(NIVEL_CIRCUNSCRIPCION, "pais")).toBe(true);
      expect(h.esDescendiente(NIVEL_CIRCUNSCRIPCION, "subregion")).toBe(true);
      expect(h.esDescendiente(NIVEL_CIRCUNSCRIPCION, "ccaa")).toBe(false);
    });
  });

  describe("nivelesPorDebajo («Ver por»)", () => {
    const h = buildHierarchy(conCircunscripciones(MUNDO, ["DEU", "DE"]));
    const hEs = buildHierarchy(MUNDO);

    it("dentro de Alemania solo se ofrecen sus circunscripciones", () => {
      expect(nivelesPorDebajo(h, [{ nivel: "pais", codigo: "DEU" }])).toEqual([NIVEL_CIRCUNSCRIPCION]);
    });

    it("sin ámbito se ofrece lo mismo que sin la rama: las circunscripciones cuelgan de un país concreto", () => {
      expect(nivelesPorDebajo(h, [])).toEqual(nivelesPorDebajo(hEs, []));
      expect(nivelesPorDebajo(h, [])).not.toContain(NIVEL_CIRCUNSCRIPCION);
    });

    it("dentro de España y de Francia, lo de siempre", () => {
      expect(nivelesPorDebajo(h, [{ nivel: "pais", codigo: "ESP" }])).toEqual(
        nivelesPorDebajo(hEs, [{ nivel: "pais", codigo: "ESP" }]),
      );
      expect(nivelesPorDebajo(h, [{ nivel: "pais", codigo: "FRA" }])).toEqual(
        nivelesPorDebajo(hEs, [{ nivel: "pais", codigo: "FRA" }]),
      );
    });
  });
});
