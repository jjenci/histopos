// La lente Gobierno (tarea 08). Desde la fase 6 (H7) no tiene camino propio: pinta la medida categórica
// `gobierno` por unidad (`DescriptorLente.deUnidades`). Reescrito sobre el camino nuevo, con los mismos
// casos: qué se pide por cada feature (`unidadesDeGeom`), color, marca de lo heredado y leyenda (el núcleo
// de las categóricas, `lib/core/categoria.ts`) sobre las celdas que da el proveedor (aquí, escritas con
// `celdaDeGobierno`, la misma forma), y cómo se escribe un gobernante (`historico/textoGobierno.ts`).
import { describe, expect, it } from "vitest";
import type { GobiernoEn } from "@/lib/queries";
import { oscurecer } from "@/lib/colors";
import { tinteSoberano } from "@/lib/core/colorTinte";
import { contrasteBorde } from "@/lib/map/bordeContraste";
import {
  COLOR_SIN_CATEGORIA as COLOR_SIN_PARTIDO,
  K_BORDE_DE_HEREDADO as K_BORDE_HEREDADO,
  bordeDeHeredado as bordeHeredado,
  coloresDeCategorias,
  leyendaDeCategorias,
  marcaDeCategorias,
  rellenoDeHeredado as rellenoHeredado,
  type CategoriaDeUnidad,
} from "@/lib/core/categoria";
import { fechaDeLaLente as fechaGobierno, unidadesDeGeom as miembrosDeGeom } from "@/lib/core/unidadesDeLente";
import { LENTE_GOBIERNO } from "@/lib/dominios/historico/descriptoresLente";
import { celdaDeGobierno } from "@/lib/dominios/historico/__tests__/_celdaDeGobierno";
import {
  ATRIBUCION_WIKIDATA,
  fichaGobierno as fichaDeCelda,
  motivoSinPartido,
  textoPartido,
  textoGobernante,
} from "@/lib/dominios/historico/textoGobierno";
import { t } from "@/lib/i18n";

const ATRIBUCION_EDITORIAL = t("nucleo.lenteGobierno.atribucionEditorial");
const LENTE = LENTE_GOBIERNO.deUnidades!;

/** Las unidades pintadas (código → token) con las celdas de unos gobiernos (por token). */
function unidades(claves: ReadonlyMap<string, string>, porClave: ReadonlyMap<string, GobiernoEn>, codigos = [...claves.keys()]): CategoriaDeUnidad[] {
  return codigos.map((c) => {
    const g = porClave.get(claves.get(c) ?? "");
    return [c, g ? celdaDeGobierno(g, "es") : null] as const;
  });
}
const coloresGobierno = (claves: ReadonlyMap<string, string>, porClave: ReadonlyMap<string, GobiernoEn>) =>
  coloresDeCategorias(unidades(claves, porClave));
const tramaHeredados = (claves: ReadonlyMap<string, string>, porClave: ReadonlyMap<string, GobiernoEn>) =>
  marcaDeCategorias(unidades(claves, porClave));
function leyendaGobierno(claves: ReadonlyMap<string, string>, porClave: ReadonlyMap<string, GobiernoEn>, codigos = [...claves.keys()]) {
  const us = unidades(claves, porClave, codigos);
  const l = leyendaDeCategorias(us, { sinCategoria: LENTE.sinCategoria });
  const detalles = us.flatMap(([, c]) => (c && "detalle" in c ? [c.detalle] : []));
  return {
    partidos: l.entradas.map((e) => ({ sigla: e.rotulo, n: e.n })),
    sinPartido: l.sinCategoria,
    sinDatos: l.sinDato,
    heredados: l.heredadas,
    atribucion: LENTE.atribucion!(detalles, "es"),
  };
}
const fichaGobierno = (g: GobiernoEn | undefined, cargando: boolean) =>
  fichaDeCelda(g ? celdaDeGobierno(g, "es") : undefined, cargando, "es");

describe("textoPartido", () => {
  it("sigla y posición en minúscula: «PP, derecha»", () => {
    expect(textoPartido({ sigla: "PP", nombre: "Partido Popular", posicionLabel: "Derecha" })).toBe("PP, derecha");
  });
  it("sin posición, solo la sigla; sin sigla, el nombre", () => {
    expect(textoPartido({ sigla: "PP", nombre: "Partido Popular", posicionLabel: null })).toBe("PP");
    expect(textoPartido({ sigla: null, nombre: "Convergència", posicionLabel: "Centro" })).toBe("Convergència, centro");
  });
  it("sin partido, nada", () => {
    expect(textoPartido(null)).toBeNull();
    expect(textoPartido({ sigla: null, nombre: null, posicionLabel: "Centro" })).toBeNull();
  });
});

const feat = (props: Record<string, unknown>) => ({ properties: props });

function gob(clave: string, extra: Partial<GobiernoEn> = {}): GobiernoEn {
  return {
    clave,
    entidadId: 1,
    heredado: false,
    origen: { id: 1, nombre: "España" },
    rol: "head_of_government",
    persona: "José María Aznar",
    qidPersona: "Q55637",
    partido: {
      id: "pp", nombre: "Partido Popular", sigla: "PP", color: "#1F8FE2",
      posicion: "derecha", posicionLabel: "Derecha", eje: 2, bloque: "derecha",
    },
    motivoPartido: "fechado",
    desde: "1996-05-04",
    hasta: "2004-04-16",
    precision: "day",
    cierto: true,
    fuenteMandato: "Wikidata",
    fuentePartido: "Wikidata",
    licencias: ["CC0-1.0"],
    ...extra,
  };
}

describe("miembrosDeGeom", () => {
  it("base, agregado colapsado, hijo desplegado, entidad_id y división", () => {
    const m = miembrosDeGeom(
      {
        features: [
          feat({ clave: "08" }),
          feat({ clave: "AGG:ccaa:09" }),
          feat({ clave: "08019", nivel_hijo: "municipio" }),
          feat({ clave: "entidad:id:12", entidad_id: 12 }),
          feat({ clave: "ESP", entidad_id: "7" }),
          feat({ clave: "ADM:345" }),
          feat({ clave: "AGG:subregion:155" }),
        ],
      },
      "provincia",
    );
    expect(Object.fromEntries(m)).toEqual({
      "08": "provincia:08",
      "AGG:ccaa:09": "ccaa:09",
      "08019": "municipio:08019",
      "entidad:id:12": "id:12",
      ESP: "id:7",
      "ADM:345": "provincia:ADM:345",
      "AGG:subregion:155": "subregion:155",
    });
  });

  it("fusiones y virtuales no gobiernan: fuera", () => {
    const m = miembrosDeGeom(
      { features: [feat({ clave: "FUS:a" }), feat({ clave: "VIR:x" }), feat({ clave: "AGG:ccaa:VIR:y" }), feat({})] },
      "ccaa",
    );
    expect(m.size).toBe(0);
    expect(miembrosDeGeom(null, "ccaa").size).toBe(0);
  });

  it("una unidad de una cartografía que la lente no admite (una interpretación) no se pide", () => {
    expect(miembrosDeGeom({ features: [feat({ clave: "x", entidad_id: 9, fuente: "cartografia-que-no-esta" })] }, "pais", () => false).size).toBe(0);
    expect(miembrosDeGeom({ features: [feat({ clave: "x", entidad_id: 9, fuente: "cartografia-que-no-esta" })] }, "pais").get("x")).toBe("id:9");
  });

  it("una división del mundo va con su nivel adm", () => {
    expect(miembrosDeGeom({ features: [feat({ clave: "ADM:9" })] }, "adm1").get("ADM:9")).toBe("adm1:ADM:9");
  });
});

describe("colores, marca de lo heredado y leyenda", () => {
  const claves = new Map([
    ["01", "ccaa:01"],
    ["09", "ccaa:09"],
    ["13", "ccaa:13"],
    ["08", "provincia:08"],
    ["99", "ccaa:99"],
  ]);
  const porClave = new Map<string, GobiernoEn>([
    ["ccaa:01", gob("ccaa:01")],
    ["ccaa:13", gob("ccaa:13")],
    ["ccaa:09", gob("ccaa:09", {
      persona: "Jordi Pujol",
      partido: { id: "cdc", nombre: "Convergència Democràtica de Catalunya", sigla: "CDC", color: "#002782", posicion: "centro", posicionLabel: "Centro", eje: 0, bloque: "derecha" },
      licencias: ["editorial"], fuenteMandato: "Editorial", fuentePartido: "Editorial",
    })],
    ["provincia:08", gob("provincia:08", { persona: "Jordi Pujol", partido: null, motivoPartido: "ambiguo", heredado: true, origen: { id: 2, nombre: "Cataluña" } })],
  ]);

  it("color del partido, gris medio sin partido, el tinte si es heredado y nada sin fila", () => {
    expect(coloresGobierno(claves, porClave)).toEqual([
      { clave: "01", color: "#1F8FE2" },
      { clave: "09", color: "#002782" },
      { clave: "13", color: "#1F8FE2" },
      // Heredado y sin partido: el tinte del gris medio.
      { clave: "08", color: tinteSoberano(COLOR_SIN_PARTIDO) },
    ]);
  });

  it("lo heredado: tinte del color de su gobierno en el relleno, no el color pleno", () => {
    const pp = new Map([["ccaa:13", gob("ccaa:13")], ["provincia:28", gob("provincia:28", { heredado: true })]]);
    const c = coloresGobierno(new Map([["13", "ccaa:13"], ["28", "provincia:28"]]), pp);
    expect(c).toEqual([
      { clave: "13", color: "#1F8FE2" },
      { clave: "28", color: tinteSoberano("#1F8FE2") },
    ]);
    // Mismo tono, más claro: se lee como el mismo partido y no como otro.
    expect(c[1].color).not.toBe("#1F8FE2");
  });

  it("la marca de lo heredado no es una trama: sus códigos y el borde de cada uno", () => {
    const m = tramaHeredados(claves, porClave);
    expect(m).toEqual({
      tipo: "heredado",
      codigos: ["08"],
      bordes: [{ clave: "08", color: oscurecer(COLOR_SIN_PARTIDO, K_BORDE_HEREDADO) }],
    });
    // Ni rastro del patrón «puntos»: es el de la 2.ª fuente (§4.2.4).
    expect(m).not.toHaveProperty("patron");
    expect(JSON.stringify(m)).not.toContain("puntos");
  });

  it("sin heredados la marca va vacía (el mapa la recibe igual y no pinta nada)", () => {
    expect(tramaHeredados(new Map([["01", "ccaa:01"]]), porClave)).toEqual({ tipo: "heredado", codigos: [], bordes: [] });
    expect(tramaHeredados(new Map(), new Map())).toEqual({ tipo: "heredado", codigos: [], bordes: [] });
  });

  it("el borde de lo heredado es el color del gobierno oscurecido y contrasta con su tinte", () => {
    for (const color of ["#1F8FE2", "#E30613", "#5AC035", "#FFB232", "#00C3B2", "#FFD700", "#FFED00", "#ADCFEF", COLOR_SIN_PARTIDO]) {
      expect(bordeHeredado(color)).toBe(oscurecer(color, K_BORDE_HEREDADO));
      expect(rellenoHeredado(color)).toBe(tinteSoberano(color));
      // ≥ 3:1 (WCAG 1.4.11): el contorno se distingue del relleno que rodea.
      expect(contrasteBorde(rellenoHeredado(color), bordeHeredado(color), 1), color).toBeGreaterThanOrEqual(3);
    }
  });

  it("un color que no es #rrggbb no se tiñe ni se oscurece (nunca un color inválido para MapLibre)", () => {
    for (const color of ["#abc", "rgb(1, 2, 3)", "rojo"]) {
      expect(rellenoHeredado(color)).toBe(color);
      expect(bordeHeredado(color)).toBe(color);
    }
  });

  it("leyenda: recuentos, orden por unidades y atribución mixta", () => {
    const l = leyendaGobierno(claves, porClave, [...claves.keys(), "FUS:a"]);
    expect(l.partidos.map((p) => [p.sigla, p.n])).toEqual([["PP", 2], ["CDC", 1]]);
    expect(l.sinPartido).toBe(1);
    expect(l.sinDatos).toBe(2);
    expect(l.heredados).toBe(1);
    expect(l.atribucion).toEqual([ATRIBUCION_WIKIDATA, ATRIBUCION_EDITORIAL]);
  });

  it("atribución solo Wikidata o solo editorial", () => {
    const soloWd = leyendaGobierno(new Map([["01", "ccaa:01"]]), porClave);
    expect(soloWd.atribucion).toEqual([ATRIBUCION_WIKIDATA]);
    const soloEd = leyendaGobierno(new Map([["09", "ccaa:09"]]), porClave);
    expect(soloEd.atribucion).toEqual([ATRIBUCION_EDITORIAL]);
    expect(leyendaGobierno(new Map(), porClave).atribucion).toEqual([]);
  });

  it("la leyenda: a igualdad de unidades, por sigla; «sin partido» aparte aunque venga en el diccionario", () => {
    const tres = new Map([["a", "id:1"], ["b", "id:2"], ["c", "id:3"]]);
    const g = new Map<string, GobiernoEn>([
      ["id:1", gob("id:1", { partido: { ...gob("x").partido!, id: "z", sigla: "ZZ" } })],
      ["id:2", gob("id:2", { partido: { ...gob("x").partido!, id: "a", sigla: "AA" } })],
      ["id:3", gob("id:3", { partido: null })],
    ]);
    const l = leyendaGobierno(tres, g);
    expect(l.partidos.map((p) => p.sigla)).toEqual(["AA", "ZZ"]);
    expect(l.sinPartido).toBe(1);
  });
});

describe("textoGobernante", () => {
  it("Aznar con PP y derecha", () => {
    expect(textoGobernante(gob("pais:ESP"))).toBe("José María Aznar (PP, derecha)");
  });
  it("sin posición, solo la sigla", () => {
    const g = gob("pais:ESP");
    expect(textoGobernante({ ...g, partido: { ...g.partido!, posicionLabel: null } })).toBe("José María Aznar (PP)");
  });
  it("ambiguo: sin partido conocido, con el motivo aparte", () => {
    const g = gob("x", { partido: null, motivoPartido: "ambiguo" });
    expect(textoGobernante(g)).toBe("José María Aznar (sin partido conocido)");
    expect(motivoSinPartido(g)).toContain("varios partidos");
    expect(motivoSinPartido(gob("x"))).toBeNull();
  });
  it("sin nombre, el QID", () => {
    expect(textoGobernante(gob("x", { persona: null, qidPersona: "Q1058" }))).toBe("Q1058 (PP, derecha)");
  });
  it("heredado: dice de quién es el gobierno", () => {
    expect(textoGobernante(gob("provincia:08", { heredado: true, origen: { id: 2, nombre: "Cataluña" } }))).toBe(
      "José María Aznar (PP, derecha) · gobierno de Cataluña",
    );
  });
});

describe("fechaGobierno", () => {
  const hoy = new Date("2026-10-26T12:00:00Z");
  it("con el mapa por años, la del mapa", () => {
    expect(fechaGobierno({ asOf: "1996", mapaConTiempo: true, anioEje: 2000, hoy })).toBe("1996-07-01");
    expect(fechaGobierno({ asOf: "1996-03-03", mapaConTiempo: true, anioEje: null, hoy })).toBe("1996-03-03");
  });
  it("sin mapa por años, el cursor el 1 de julio; y si no, hoy", () => {
    expect(fechaGobierno({ asOf: "1700", mapaConTiempo: false, anioEje: 2000, hoy })).toBe("2000-07-01");
    expect(fechaGobierno({ asOf: null, mapaConTiempo: false, anioEje: null, hoy })).toBe("2026-10-26");
  });
  it("antes de Cristo, nada", () => {
    expect(fechaGobierno({ asOf: "-0044", mapaConTiempo: true, anioEje: null, hoy })).toBeNull();
    expect(fechaGobierno({ asOf: null, mapaConTiempo: false, anioEje: -44, hoy })).toBeNull();
  });
});

describe("fichaGobierno", () => {
  it("texto, color y cargo con fecha", () => {
    expect(fichaGobierno(gob("pais:ESP"), false)).toEqual({
      texto: "José María Aznar (PP, derecha)",
      color: "#1F8FE2",
      nota: expect.stringMatching(/^Jefatura de Gobierno · desde .*1996/),
    });
  });
  it("sin fila: cargando o sin datos", () => {
    expect(fichaGobierno(undefined, true).texto).toBe("Cargando…");
    expect(fichaGobierno(undefined, false)).toEqual({ texto: "Sin datos" });
  });
});
