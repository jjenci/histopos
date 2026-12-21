import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { describe, it, expect } from "vitest";
import { createViewSlice } from "@/lib/store/viewSlice";
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { buildHierarchy } from "@/lib/core/hierarchy";
import {
  hayUbicacionPorDefecto,
  resolverAmbitoDefecto,
  selectAmbitosDefecto,
} from "@/lib/store/selectors";
import type { AppState } from "@/lib/store/types";
import type { HierarchyData } from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { JERARQUIA_COMPUESTA } from "./_nivelesCargados";
import { plana } from "@/lib/__tests__/_bloque";

// Clic en una zona del mapa SIN ubicación (mar/fondo). Antes reiniciaba la vista entera
// (volvía a toda España por provincias), que es justo lo que no quiere quien está
// explorando: la vista se queda como está y el foco cae en la ubicación por defecto del
// nivel de ubicación MAYOR que se observa —o conserva la última clicada si no la hay—.

const DATA: HierarchyData = {
  niveles: [
    { key: "pais", depth: 0, entityType: "pais", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 1, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 2, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 3, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
  ],
  edges: [],
  // La raíz: de ella cuelga la rama cuyos niveles tienen ubicación por defecto (fase 3, C6b; NIV-69).
  raiz: { codigo: "ES", nombre: "España", nivel: "pais" },
};
const hierarchy = buildHierarchy(DATA);

/** Monta el viewSlice sobre un store mínimo en memoria para ejercer sus acciones. */
function makeView() {
  let state = {} as AppState;
  const set = (partial: unknown) => {
    const next =
      typeof partial === "function"
        ? (partial as (s: AppState) => Partial<AppState>)(state)
        : partial;
    state = { ...state, ...(next as Partial<AppState>) };
  };
  const slice = createViewSlice(set as never, (() => state) as never, {} as never);
  const tiempo = createTiempoSlice(set as never, (() => state) as never, {} as never);
  state = { ...state, ...slice, ...tiempo } as AppState;
  state.setHierarchy(hierarchy);
  return { get: () => state, set: (p: Partial<AppState>) => set(p) };
}

describe("viewSlice/soltarFoco (clic en el fondo del mapa)", () => {
  it("NO reinicia la vista: conserva nivel, drill y frontera", () => {
    const v = makeView();
    v.set({
      nivel: "municipio",
      drillPath: [
        { nivel: "ccaa", codigo: "09" },
        { nivel: "provincia", codigo: "08" },
      ],
      expandidas: ["17"],
      selectedCodigo: "08019",
      hoveredCodigo: "08019",
    });

    v.get().soltarFoco();

    expect(v.get().nivel).toBe("municipio");
    expect(v.get().drillPath).toEqual([
      { nivel: "ccaa", codigo: "09" },
      { nivel: "provincia", codigo: "08" },
    ]);
    expect(v.get().expandidas).toEqual(["17"]);
  });

  it("suelta hover y selección cuando la vista tiene ubicación por defecto", () => {
    const v = makeView();
    v.set({ nivel: "provincia", drillPath: [], selectedCodigo: "08", hoveredCodigo: "17" });

    v.get().soltarFoco();

    // Sin selección, el Inspector cae solo en el agregado de la raíz (España).
    expect(v.get().selectedCodigo).toBeNull();
    expect(v.get().hoveredCodigo).toBeNull();
  });

  it("en el nivel raíz «Países» CONSERVA la última ubicación clicada", () => {
    const v = makeView();
    v.set({ nivel: "pais", drillPath: [], selectedCodigo: "ESP", hoveredCodigo: "FRA" });

    v.get().soltarFoco();

    // No hay "país por defecto" (son ~200): vaciar el panel perdería el dato que el
    // usuario acababa de fijar, así que se queda.
    expect(v.get().selectedCodigo).toBe("ESP");
    expect(v.get().hoveredCodigo).toBeNull();
  });
});

describe("hayUbicacionPorDefecto", () => {
  // Por la jerarquía cargada como en la app (fase 3, C6b; NIV-69): los niveles de la rama de la raíz.
  const H = JERARQUIA_COMPUESTA;
  it("la hay en cualquier nivel que cuelgue de la raíz España por su rama", () => {
    for (const nivel of ["ccaa", "provincia", "municipio", "seccion"] as const) {
      expect(hayUbicacionPorDefecto({ nivel, drillPath: [], hierarchy: H })).toBe(true);
    }
  });

  it("no la hay en el nivel raíz «Países» sin drill…", () => {
    expect(hayUbicacionPorDefecto({ nivel: "pais", drillPath: [], hierarchy: H })).toBe(false);
    // Las 23 subregiones ONU son el nivel de encima: tampoco hay una "de por defecto".
    expect(hayUbicacionPorDefecto({ nivel: "subregion", drillPath: [], hierarchy: H })).toBe(false);
    // Ni en las divisiones de otro país sin ámbito (no cuelgan de la raíz por su rama).
    expect(hayUbicacionPorDefecto({ nivel: "1", drillPath: [], hierarchy: H })).toBe(false);
  });

  it("…pero sí en cuanto se ha entrado en un ámbito", () => {
    expect(
      hayUbicacionPorDefecto({ nivel: "pais", drillPath: [{ nivel: "ccaa", codigo: "09" }], hierarchy: H }),
    ).toBe(true);
  });

  it("sin jerarquía (aún no ha llegado) no la hay sin ámbito", () => {
    expect(hayUbicacionPorDefecto({ nivel: "provincia", drillPath: [], hierarchy: buildHierarchy(undefined) })).toBe(false);
  });
});

describe("selectAmbitosDefecto", () => {
  it("ordena los ancestros del drill del más profundo al más general", () => {
    const r = selectAmbitosDefecto(
      {
        drillPath: [
          { nivel: "ccaa", codigo: "09" },
          { nivel: "provincia", codigo: "08" },
        ],
      },
      hierarchy,
    );
    expect(r.map((a) => a.nivel)).toEqual(["provincia", "ccaa"]);
  });

  it("la ubicación por defecto de «provincias de Cataluña» es Cataluña, no España", () => {
    const r = selectAmbitosDefecto({ drillPath: [{ nivel: "ccaa", codigo: "09" }] }, hierarchy);
    expect(r[0]).toEqual({ nivel: "ccaa", codigo: "09" });
  });

  it("sin drill no hay ámbito (el foco cae en la raíz)", () => {
    expect(selectAmbitosDefecto({ drillPath: [] }, hierarchy)).toEqual([]);
  });
});

// ── Ficha de la ubicación por defecto ────────────────────────────────────────
// Con aristas ccaa→provincia para poder agregar una comunidad desde sus provincias.
const CON_ARISTAS = buildHierarchy({
  niveles: DATA.niveles,
  edges: [
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "17", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
  ],
});

const prov = (codigo: string, nombre: string, votos: number): ResultadoAmbito =>
  conBloque({
    id: Number(codigo),
    clave: codigo,
    nombre,
    ganador: { sigla: "X", color: "#000", votos, pct: 1, escanos: 1 },
    partidos: [{ sigla: "X", color: "#000", votos, pct: 1, escanos: 1 }],
    participacion: { censo: votos * 2, votantes: votos, validos: votos, blancos: 0, nulos: 0, pct: 0.5 },
    escanos_circunscripcion: 1,
  } as unknown as ResultadoPlano) as ResultadoAmbito;

const PROVINCIAS: Record<string, ResultadoAmbito> = {
  // OJO: "09" es a la vez la CCAA Cataluña y la provincia de Burgos.
  "08": prov("08", "Barcelona", 100),
  "17": prov("17", "Girona", 40),
  "09": prov("09", "Burgos", 7),
};
const LOOKUP = (nivel: string, codigo: string) =>
  nivel === "provincia" ? PROVINCIAS[codigo] : undefined;
const NOMBRES = (nivel: string, codigo: string) =>
  nivel === "ccaa" && codigo === "09" ? "Cataluña/Catalunya" : undefined;

describe("resolverAmbitoDefecto", () => {
  it("dentro de una CCAA agrega SUS provincias, no la provincia del mismo código", () => {
    const r = resolverAmbitoDefecto(
      { drillPath: [{ nivel: "ccaa", codigo: "09" }] },
      CON_ARISTAS,
      LOOKUP,
      NOMBRES,
    );
    // El bug que esto blinda: buscar solo por código daba Burgos (provincia "09") al
    // entrar en Cataluña (CCAA "09"), con sus datos y su nombre.
    expect(r?.nombre).toBe("Cataluña/Catalunya");
    expect(r?.clave).toBe("AGG:ccaa:09");
    expect(plana(r)?.partidos[0].votos).toBe(140);
  });

  it("dentro de una provincia devuelve su dato directo", () => {
    const r = resolverAmbitoDefecto(
      {
        drillPath: [
          { nivel: "ccaa", codigo: "09" },
          { nivel: "provincia", codigo: "08" },
        ],
      },
      CON_ARISTAS,
      LOOKUP,
      NOMBRES,
    );
    expect(r?.nombre).toBe("Barcelona");
  });

  it("si el ancestro más profundo no resuelve, cae al siguiente (sección → provincia)", () => {
    const r = resolverAmbitoDefecto(
      {
        drillPath: [
          { nivel: "ccaa", codigo: "09" },
          { nivel: "provincia", codigo: "08" },
          { nivel: "municipio", codigo: "08019" },
        ],
      },
      CON_ARISTAS,
      LOOKUP,
      NOMBRES,
    );
    expect(r?.nombre).toBe("Barcelona");
  });

  it("sin drill no hay ámbito", () => {
    expect(resolverAmbitoDefecto({ drillPath: [] }, CON_ARISTAS, LOOKUP)).toBeNull();
  });

  it("entrar en la raíz desde el mundo no es un ámbito: de ella se ocupa el llamante (C9a)", () => {
    // Desde la fase 3 (C9a) la raíz se nombra por su clave en el drill y en el grafo, y sus hijas
    // cuelgan de ella: el ámbito no la agrega de sus comunidades; el foco cae en su agregado por
    // defecto (el del Inspector, compuesto de la base), como sin drill.
    const RAIZ = "id:77";
    const h = buildHierarchy({
      niveles: DATA.niveles,
      edges: [
        { hijoCodigo: "09", hijoNivel: "ccaa", padreCodigo: RAIZ, padreNivel: "pais" },
        { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
      ],
      raiz: { codigo: RAIZ, nombre: "España", nivel: "pais" },
    });
    expect(resolverAmbitoDefecto({ drillPath: [{ nivel: "pais", codigo: RAIZ }] }, h, LOOKUP, NOMBRES)).toBeNull();
    // Otro país del drill sí lo es (agregado de sus hijas).
    expect(resolverAmbitoDefecto({ drillPath: [{ nivel: "ccaa", codigo: "09" }] }, h, LOOKUP, NOMBRES)?.nombre).toBe("Cataluña/Catalunya");
  });
});
