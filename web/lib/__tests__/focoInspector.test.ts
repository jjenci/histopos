import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  grupoQuePinta,
  inspectorTieneFichaPorDefecto,
  pintarPorGrupo,
  resolverFocoInspector,
} from "../store/selectors";
import { inspectorConFoco } from "../hooks/useInspectorVista";
import { JERARQUIA_COMPUESTA, NIVELES_CARGADOS } from "./_nivelesCargados";
import { enLaRamaDeLaRaiz } from "@/lib/core/raiz";
import { fusionCode } from "../core/ambito";
import type { PintadoPorGrupo } from "../store/selectors";
import { grupo } from "./_fixtures";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

// Precedencia del foco del Inspector. Es la regla que decide QUÉ se está viendo y, a
// través de `fuente`, qué se apaga: drill, «volver», el badge de simulación y la
// edición de campos. El caso que motivó todo esto: un grupo FIJADO tiene que sobrevivir
// al hover del mapa (antes el grupo era el último recurso y cualquier hover lo tapaba,
// así que sus datos no se podían ver).

function ambito(codigo: string): ResultadoAmbito {
  return conBloque({
    id: 1,
    clave: codigo,
    nombre: codigo,
    ganador: null,
    partidos: [],
    participacion: null,
    escanos_circunscripcion: 0,
  } as unknown as ResultadoPlano) as ResultadoAmbito;
}

const GRUPO = ambito("g1");
const UBI = ambito("08");
const IMPLICITO = ambito("g2");
const AMBITO = ambito("prov");
const RAIZ = ambito("ES");

const NADA = {
  grupoFijado: null,
  ubicacion: null,
  grupoImplicito: null,
  ambito: null,
  raiz: null,
};

describe("resolverFocoInspector", () => {
  it("el grupo FIJADO gana al hover/selección y a todo lo demás", () => {
    const r = resolverFocoInspector({
      ...NADA,
      grupoFijado: GRUPO,
      ubicacion: UBI,
      grupoImplicito: IMPLICITO,
      ambito: AMBITO,
      raiz: RAIZ,
    });
    expect(r.item).toBe(GRUPO);
    expect(r.fuente).toBe("grupo");
  });

  it("el grupo QUE PINTA la ubicación gana a la ubicación a secas", () => {
    // Clicar una provincia que el mapa ya ha teñido con el color de su grupo enseña la
    // ficha del GRUPO: es lo que se está viendo. Enseñar la provincia a secas obliga a
    // adivinar de dónde salía ese color.
    const r = resolverFocoInspector({
      ...NADA,
      grupoDeUbicacion: GRUPO,
      ubicacion: UBI,
      raiz: RAIZ,
    });
    expect(r.item).toBe(GRUPO);
    expect(r.fuente).toBe("grupo");
  });

  it("pero el grupo FIJADO sigue por encima del grupo de la ubicación", () => {
    const otro = ambito("g9");
    const r = resolverFocoInspector({
      ...NADA,
      grupoFijado: otro,
      grupoDeUbicacion: GRUPO,
      ubicacion: UBI,
    });
    expect(r.item).toBe(otro);
  });

  it("sin grupo que la pinte, la ubicación manda como siempre", () => {
    const r = resolverFocoInspector({ ...NADA, grupoDeUbicacion: null, ubicacion: UBI, raiz: RAIZ });
    expect(r.item).toBe(UBI);
    expect(r.fuente).toBe("ubicacion");
  });

  it("sin grupo fijado gana la ubicación bajo el cursor o seleccionada", () => {
    const r = resolverFocoInspector({ ...NADA, ubicacion: UBI, grupoImplicito: IMPLICITO, raiz: RAIZ });
    expect(r.item).toBe(UBI);
    expect(r.fuente).toBe("ubicacion");
  });

  it("el grupo implícito (modo libre) va por debajo de la ubicación", () => {
    const r = resolverFocoInspector({ ...NADA, grupoImplicito: IMPLICITO, ambito: AMBITO, raiz: RAIZ });
    expect(r.item).toBe(IMPLICITO);
    // Es un grupo igualmente: tampoco es drilleable ni editable.
    expect(r.fuente).toBe("grupo");
  });

  it("cae al ámbito del drill y, en último lugar, al agregado de la raíz", () => {
    expect(resolverFocoInspector({ ...NADA, ambito: AMBITO, raiz: RAIZ })).toEqual({
      item: AMBITO,
      fuente: "ambito",
    });
    expect(resolverFocoInspector({ ...NADA, raiz: RAIZ })).toEqual({ item: RAIZ, fuente: "raiz" });
  });

  it("sin nada que enfocar devuelve foco vacío", () => {
    expect(resolverFocoInspector(NADA)).toEqual({ item: null, fuente: null });
  });
});

// ── Qué ubicaciones se promueven a su grupo ───────────────────────────────────
//
// La promoción tiene una sola puerta: que el MAPA ya esté pintando esa ubicación con
// el valor de su grupo. Es el mismo `porCodigo` que colorea el mapa, así que ficha y
// color no pueden contar cosas distintas.

const FUS = fusionCode("f1");

const PINTADO: PintadoPorGrupo = {
  items: [],
  porCodigo: new Map([
    ["08", { grupo: grupo({ id: "g1", label: "Nordeste", color: "#3b82f6", codigos: ["08", "17"] }), agregado: GRUPO }],
    [FUS, { grupo: grupo({ id: "g2", label: "Con fusión", color: "#f59e0b", codigos: [FUS] }), agregado: IMPLICITO }],
  ]),
};

describe("grupoQuePinta", () => {
  it("devuelve el grupo (y su agregado) de una ubicación que el mapa pinta por grupo", () => {
    const p = grupoQuePinta("08", PINTADO);
    expect(p?.grupo.id).toBe("g1");
    expect(p?.agregado).toBe(GRUPO);
  });

  it("una ubicación fuera de todo grupo no se promueve", () => {
    expect(grupoQuePinta("25", PINTADO)).toBeNull();
  });

  it("con los grupos ocultos (sin pintado) no se promueve nada", () => {
    expect(grupoQuePinta("08", null)).toBeNull();
  });

  it("sin ubicación enfocada no hay nada que promover", () => {
    expect(grupoQuePinta(null, PINTADO)).toBeNull();
  });

  it("una FUSIÓN nunca se promueve, aunque esté en un grupo pintado", () => {
    // Una fusión es una ubicación por derecho propio: tiene ficha, desglose en sus
    // miembros y un «× deshacer». Se enfoca por la rama `ubicacion`.
    expect(grupoQuePinta(FUS, PINTADO)).toBeNull();
  });

  it("el pintado de verdad indexa a los miembros del grupo (no sólo el fixture)", () => {
    const g = grupo({ id: "g1", label: "Nordeste", color: "#3b82f6", codigos: ["08", "17"] });
    const items = [UBI, ambito("17"), ambito("25")];
    const pintado = pintarPorGrupo(items, [g]);
    expect(grupoQuePinta("08", pintado)?.grupo.id).toBe("g1");
    expect(grupoQuePinta("25", pintado)).toBeNull();
  });
});

// ─── La ficha por defecto: un criterio para el panel y para el hook ──────────────
//
// `InspectorPanel` enseña sin hover ni selección el agregado de la raíz (`raiz:` de
// `resolverFocoInspector`) donde `enLaRamaDeLaRaiz` lo dice, y `useInspectorVista` decide con
// `inspectorTieneFichaPorDefecto` si pide los campos. Si no casan, un nivel enseña la ficha sin sus
// campos (o los pide sin ficha). Desde la fase 3 (C6b; NIV-69) los dos usan la regla de la jerarquía
// (`lib/core/raiz.ts`), no una lista de niveles por su nombre: aquí se lee del fuente que el panel la
// usa y se compara nivel a nivel con la jerarquía cargada como en la app.
describe("ficha por defecto del Inspector: el mismo criterio en el panel y en el hook", () => {
  const fuente = fs.readFileSync(path.join(__dirname, "../../components/panels/InspectorPanel.tsx"), "utf8");
  const H = JERARQUIA_COMPUESTA;
  const SIN_FOCO = {
    hoveredCodigo: null,
    selectedCodigo: null,
    inspectorFocoGrupoId: null,
    modoLibre: false,
    selectionGroups: [],
    drillPath: [],
    hierarchy: H,
  };

  it("el panel decide la raíz por defecto con la regla de la jerarquía (si cambia de forma, este test lo dice)", () => {
    expect(fuente).toMatch(/const conRaizPorDefecto = enLaRamaDeLaRaiz\(nivel, hierarchy\);/);
    expect(fuente).toMatch(/\braiz:\s*conRaizPorDefecto\s*\?/);
  });

  it("la raíz es la ficha por defecto de las comunidades y de lo que cuelga de ellas; no del mundo ni de las divisiones", () => {
    expect(NIVELES_CARGADOS.filter((n) => enLaRamaDeLaRaiz(n, H)).sort()).toEqual(
      ["ccaa", "municipio", "provincia", "seccion"],
    );
  });

  it.each(NIVELES_CARGADOS)("%s: el hook pide los campos justo donde el panel tiene ficha", (nivel) => {
    const panel = enLaRamaDeLaRaiz(nivel, H);
    expect(inspectorTieneFichaPorDefecto({ nivel, drillPath: [], hierarchy: H })).toBe(panel);
    expect(inspectorConFoco({ ...SIN_FOCO, nivel })).toBe(panel);
  });

  it("con un ámbito (drill) siempre hay ficha; con una ubicación enfocada, también", () => {
    for (const nivel of NIVELES_CARGADOS) {
      expect(inspectorConFoco({ ...SIN_FOCO, nivel, drillPath: [{ nivel: "pais", codigo: "FRA" }] })).toBe(true);
      expect(inspectorConFoco({ ...SIN_FOCO, nivel, selectedCodigo: "X" })).toBe(true);
      expect(inspectorConFoco({ ...SIN_FOCO, nivel, hoveredCodigo: "X" })).toBe(true);
    }
  });
});
