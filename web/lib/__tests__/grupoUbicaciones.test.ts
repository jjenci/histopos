import { describe, expect, it } from "vitest";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { buildHierarchy } from "../core/hierarchy";
import { nombresDelNivel, selectGroupAggregate, selectGroupMembers } from "../store/selectors";
import { createSelectionSlice, MAX_GROUPS } from "../store/selectionSlice";
import { createInspectorSlice } from "../store/inspectorSlice";
import { reglaDeAgregacion } from "../core/metrics";
import { esReconstruido } from "../core/procedencia";
import type { AppState } from "../store/types";
import type { HierarchyData, SelectionGroup, VotosPartido } from "../types";
import { conPadresServidos, municipiosDe } from "./_padresServidos";
import { grupo } from "./_fixtures";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { plana } from "@/lib/__tests__/_bloque";

// Un grupo es una SELECCIÓN DE UBICACIONES. Estas pruebas cubren las dos mitades de esa
// idea: resolver qué ubicaciones lo componen (lo que lista la pestaña Grupos) y agregar
// esas mismas ubicaciones (lo que inspecciona el Inspector). Las dos salen de
// `selectGroupMembers`, para que no puedan contar cosas distintas.

// ── Fixtures ──────────────────────────────────────────────────────────────────

function vp(sigla: string, votos: number, escanos: number): VotosPartido {
  return { sigla, color: "#111", votos, pct: 0, escanos };
}

function ubi(codigo: string, votos: number, escanos: number, indicadores?: Record<string, number>): ResultadoAmbito {
  return conColumnas({
    id: Number(codigo.replace(/\D/g, "")) || 0,
    clave: codigo,
    nombre: `Ubi ${codigo}`,
    ganador: vp("PP", votos, escanos),
    partidos: [vp("PP", votos, escanos)],
    participacion: { censo: votos * 2, votantes: votos, validos: votos, blancos: 0, nulos: 0, pct: 0.5 },
    escanos_circunscripcion: escanos,
    ...(indicadores ? { indicadores } : {}),
  }) as ResultadoAmbito;
}

// ccaa 09 = { provincias 08, 17 }; la CCAA no tiene dato propio.
const H_DATA: HierarchyData = {
  niveles: [
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
  ],
  edges: [
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "17", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
  ],
  raiz: null,
};
const H = buildHierarchy(H_DATA);

const ITEMS = [ubi("08", 1000, 10), ubi("17", 500, 5), ubi("25", 200, 2)];

// ── Miembros ──────────────────────────────────────────────────────────────────

/** Los miembros como `nivel:codigo`: es lo que decía el prefijo del espejo plano
 *  (`AGG:ccaa:09` = la comunidad 09, no la provincia 09), ahora dicho por el propio miembro. */
const pares = (g: { miembros: { nivel: string; codigo: string }[] }) =>
  g.miembros.map((m) => `${m.nivel}:${m.codigo}`);

describe("selectGroupMembers", () => {
  const g: SelectionGroup = grupo({ id: "g1", label: "G", color: "#3b82f6", codigos: ["25", "08"] });

  it("conserva el orden en que se añadieron las ubicaciones", () => {
    expect(selectGroupMembers(ITEMS, g).map((m) => m.codigo)).toEqual(["25", "08"]);
    expect(selectGroupMembers(ITEMS, g).map((m) => m.item?.nombre)).toEqual(["Ubi 25", "Ubi 08"]);
  });

  it("devuelve item null para un código sin datos en el nivel actual", () => {
    const conHueco: SelectionGroup = grupo({ ...g, codigos: ["08", "99"], miembros: undefined });
    const m = selectGroupMembers(ITEMS, conHueco);
    expect(m).toHaveLength(2);
    expect(m[1]).toEqual({ codigo: "99", nivel: "provincia", item: null });
  });

  it("con fallback jerárquico reconstruye la ubicación sin dato propio desde sus hijas", () => {
    // Un miembro que ES una CCAA, mirando un mapa de PROVINCIAS: el `nivel` del
    // fallback es el del render (el de `ITEMS`), no el del miembro — que ahora viaja
    // en el propio miembro y no hay que deducirlo de nada.
    const ccaa: SelectionGroup = grupo({
      ...g,
      miembros: [{ nivel: "ccaa", codigo: "09" }],
      codigos: undefined,
    });
    // Sin fallback no hay nada que enseñar…
    expect(selectGroupMembers(ITEMS, ccaa)[0].item).toBeNull();
    // …con fallback, la CCAA sale agregada desde 08 + 17.
    const [m] = selectGroupMembers(ITEMS, ccaa, { hierarchy: H, nivel: "provincia" });
    // Y se nombra como el agregado, no como la provincia homónima.
    expect(m.codigo).toBe("AGG:ccaa:09");
    expect(m.nivel).toBe("ccaa");
    expect(plana(m.item)?.escanos_circunscripcion).toBe(15);
    expect(plana(m.item)?.partidos[0].votos).toBe(1500);
  });
});

// ── Agregado ──────────────────────────────────────────────────────────────────

describe("selectGroupAggregate", () => {
  const g: SelectionGroup = grupo({ id: "g1", label: "G", color: "#3b82f6", codigos: ["08", "17"] });

  it("agrega exactamente los miembros que lista selectGroupMembers", () => {
    const agg = selectGroupAggregate(ITEMS, g);
    const miembros = selectGroupMembers(ITEMS, g).map((m) => m.item);
    expect(plana(agg)?.escanos_circunscripcion).toBe(15);
    expect(plana(agg)?.partidos[0].votos).toBe(miembros.reduce((s, m) => s + (plana(m)?.partidos[0].votos ?? 0), 0));
  });

  it("con fallback marca el agregado como reconstruido y cuenta las ubicaciones", () => {
    const conHueco: SelectionGroup = grupo({ ...g, codigos: ["08", "17", "99"], miembros: undefined });
    const agg = selectGroupAggregate(ITEMS, conHueco, undefined, { hierarchy: H, nivel: "provincia" });
    const proc = plana(agg)?.procedencia;
    expect(esReconstruido(proc)).toBe(true);
    if (!esReconstruido(proc)) throw new Error("procedencia no reconstruida");
    // 2 de 3: el código sin datos cuenta en el total, que es lo que la ficha explica.
    expect(proc.nHijos).toBe(2);
    expect(proc.nHijosTotal).toBe(3);
  });

  it("sin fallback no emite procedencia (los llamantes históricos no cambian)", () => {
    expect(plana(selectGroupAggregate(ITEMS, g))?.procedencia).toBeUndefined();
  });
});

// ── Slice ─────────────────────────────────────────────────────────────────────

/** Store mínimo con los dos slices que se tocan (selección + foco del Inspector). */
function makeStore() {
  let state = {} as AppState;
  const set = (partial: unknown) => {
    const next =
      typeof partial === "function"
        ? (partial as (s: AppState) => Partial<AppState>)(state)
        : partial;
    state = { ...state, ...(next as Partial<AppState>) };
  };
  const get = () => state;
  state = {
    ...state,
    // Sin viewSlice: el nivel de la vista, contra el que se interpretan los códigos que
    // llegan del mapa, se siembra a mano.
    nivel: "provincia",
    ...createSelectionSlice(set as never, get as never, {} as never),
    ...createInspectorSlice(set as never, get as never, {} as never),
  } as AppState;
  return { get, set: (p: Partial<AppState>) => set(p) };
}

describe("selectionSlice: miembros y foco", () => {
  it("toggleInGroup alterna en un grupo CONCRETO sin tocar el activo ni los demás", () => {
    const s = makeStore();
    const a = s.get().createGroup("A");
    const b = s.get().createGroup("B"); // queda activo
    s.get().toggleInGroup(a, "08");
    expect(s.get().selectionGroups.find((g) => g.id === a)?.miembros.map((m) => m.codigo)).toEqual(["08"]);
    expect(s.get().selectionGroups.find((g) => g.id === b)?.miembros.map((m) => m.codigo)).toEqual([]);
    expect(s.get().activeGroupId).toBe(b);
    // Segunda llamada = quitar.
    s.get().toggleInGroup(a, "08");
    expect(s.get().selectionGroups.find((g) => g.id === a)?.miembros.map((m) => m.codigo)).toEqual([]);
  });

  it("quitarMiembroDeGrupo quita ESE miembro aunque se esté mirando otro nivel", () => {
    const s = makeStore();
    const a = s.get().createGroup("A");
    s.get().toggleInGroup(a, "09"); // Burgos, a nivel provincia
    s.set({ nivel: "ccaa" });
    // Desde la vista de CCAA el código «09» es Cataluña: `toggleInGroup` la añadiría.
    s.get().quitarMiembroDeGrupo(a, { nivel: "provincia", codigo: "09" });
    expect(s.get().selectionGroups.find((g) => g.id === a)?.miembros).toEqual([]);
  });

  it("seleccionarMiembro selecciona ESE miembro aunque se esté mirando otro nivel", () => {
    const s = makeStore();
    s.set({ nivel: "ccaa", hierarchy: H, colapsadas: [] });
    // Burgos (provincia 09) desde la vista de CCAA: `select("09")` es Cataluña.
    s.get().select("09");
    expect(s.get().seleccion).toEqual({ nivel: "ccaa", codigo: "09" });
    s.get().seleccionarMiembro({ nivel: "provincia", codigo: "09" });
    expect(s.get().seleccion).toEqual({ nivel: "provincia", codigo: "09" });
    // Aquí no se dibuja: no resalta nada, en vez de resaltar la CCAA homónima.
    expect(s.get().selectedCodigo).toBeNull();
    // En su nivel sí, con su código.
    s.set({ nivel: "provincia" });
    s.get().seleccionarMiembro({ nivel: "provincia", codigo: "09" });
    expect(s.get().selectedCodigo).toBe("09");
  });

  it("toggleInGroup con un id desconocido es no-op", () => {
    const s = makeStore();
    const a = s.get().createGroup("A");
    s.get().toggleInGroup("no-existe", "08");
    expect(s.get().selectionGroups.find((g) => g.id === a)?.miembros.map((m) => m.codigo)).toEqual([]);
  });

  it("toggleInActiveGroup sigue auto-creando el grupo destino del Ctrl+clic derecho", () => {
    const s = makeStore();
    s.get().toggleInActiveGroup("08");
    expect(s.get().selectionGroups).toHaveLength(1);
    expect(s.get().selectionGroups[0].miembros.map((m) => m.codigo)).toEqual(["08"]);
    expect(s.get().activeGroupId).toBe(s.get().selectionGroups[0].id);
    // Y sigue alternando sobre el activo.
    s.get().toggleInActiveGroup("08");
    expect(s.get().selectionGroups[0].miembros.map((m) => m.codigo)).toEqual([]);
  });

  it("toggleInActiveGroup respeta el cupo: sin grupo activo y lleno, no crea", () => {
    const s = makeStore();
    for (let i = 0; i < MAX_GROUPS; i++) s.get().createGroup(`G${i}`);
    s.set({ activeGroupId: null });
    s.get().toggleInActiveGroup("08");
    expect(s.get().selectionGroups).toHaveLength(MAX_GROUPS);
    expect(s.get().selectionGroups.every((g) => g.miembros.length === 0)).toBe(true);
  });

  it("deleteGroup suelta el foco del Inspector solo si era ese grupo", () => {
    const s = makeStore();
    const a = s.get().createGroup("A");
    const b = s.get().createGroup("B");
    s.get().setInspectorFocoGrupo(b);
    s.get().deleteGroup(a);
    expect(s.get().inspectorFocoGrupoId).toBe(b);
    s.get().deleteGroup(b);
    expect(s.get().inspectorFocoGrupoId).toBeNull();
  });
});

// ── Regla de agregación (pista del Inspector y de la lista) ───────────────────

describe("reglaDeAgregacion", () => {
  it("distingue extensivos, intensivos y no agregables", () => {
    expect(reglaDeAgregacion({ kind: "indicador", codigo: "poblacion" })).toBe("suma de las ubicaciones");
    // El PIB per cápita es `pib` con su expresión desde la 088: la regla la lleva ella.
    expect(reglaDeAgregacion({ kind: "indicador", codigo: "pib", dimensiones: { normalizacion: "per_capita", conversion: "mercado", precios: "corrientes", moneda: "USD" } }))
      .toContain("media ponderada");
    expect(reglaDeAgregacion({ kind: "indicador", codigo: "pib" })).toBe("suma de las ubicaciones");
    expect(reglaDeAgregacion({ kind: "censo" })).toBe("suma de las ubicaciones");
    // Un porcentaje no se promedia: se recompone sobre los totales agregados.
    expect(reglaDeAgregacion({ kind: "participacion" })).toBe("recompuesto sobre el conjunto");
  });
});

// ── Miembros con nivel ────────────────────────────────────────────────────────
//
// El cambio que ordena el bloque: un miembro guarda SU nivel en vez de dejar que se
// adivine contra lo que se esté pintando. `codigos` sobrevive como espejo plano
// alineado por posición mientras los consumidores migran.

describe("selectionSlice: el miembro guarda su nivel", () => {
  it("el mismo código en dos niveles son dos miembros distintos", () => {
    const s = makeStore();
    const a = s.get().createGroup("A");
    s.get().toggleInGroup(a, "09"); // provincia 09 = Burgos
    s.set({ nivel: "ccaa" });
    s.get().toggleInGroup(a, "09"); // ccaa 09 = Cataluña

    const g = s.get().selectionGroups.find((x) => x.id === a)!;
    expect(g.miembros).toEqual([
      { nivel: "provincia", codigo: "09" },
      { nivel: "ccaa", codigo: "09" },
    ]);
    // Y el espejo sigue siendo lo que el mapa mandó, sin desambiguar.
    expect(pares(g)).toEqual(["provincia:09", "ccaa:09"]);
  });

  it("un código de agregado declara su nivel y se guarda desnudo", () => {
    const s = makeStore();
    const a = s.get().createGroup("A");
    s.get().toggleInGroup(a, "AGG:ccaa:09");

    const g = s.get().selectionGroups.find((x) => x.id === a)!;
    expect(g.miembros).toEqual([{ nivel: "ccaa", codigo: "09" }]);
    // El espejo conserva el código TAL CUAL, que es lo que filtra el mapa.
    expect(pares(g)).toEqual(["ccaa:09"]);
  });

  it("quitar un miembro no desalinea el espejo", () => {
    const s = makeStore();
    const a = s.get().createGroup("A");
    s.get().toggleInGroup(a, "08");
    s.set({ nivel: "ccaa" });
    s.get().toggleInGroup(a, "AGG:ccaa:09");
    s.set({ nivel: "provincia" });
    s.get().toggleInGroup(a, "17");
    // Se quita el de en medio.
    s.get().toggleInGroup(a, "AGG:ccaa:09");

    const g = s.get().selectionGroups.find((x) => x.id === a)!;
    expect(pares(g)).toEqual(["provincia:08", "provincia:17"]);
    expect(g.miembros).toEqual([
      { nivel: "provincia", codigo: "08" },
      { nivel: "provincia", codigo: "17" },
    ]);
  });

  it("clearGroup vacía los dos", () => {
    const s = makeStore();
    const a = s.get().createGroup("A");
    s.get().toggleInGroup(a, "08");
    s.get().clearGroup(a);

    const g = s.get().selectionGroups.find((x) => x.id === a)!;
    expect(g.miembros).toEqual([]);
    expect(pares(g)).toEqual([]);
  });

  it("restoreGroup materializa miembros de un grupo guardado sin ellos", () => {
    const s = makeStore();
    // Lo guardado antes de este bloque: códigos a secas.
    s.get().restoreGroup({ label: "Viejo", color: "#3b82f6", codigos: ["08", "AGG:ccaa:09"] });

    const g = s.get().selectionGroups[0];
    expect(g.miembros).toEqual([
      { nivel: "provincia", codigo: "08" }, // el defecto histórico
      { nivel: "ccaa", codigo: "09" }, // el prefijo manda sobre el defecto
    ]);
    expect(pares(g)).toEqual(["provincia:08", "ccaa:09"]);
  });

  it("restoreGroup respeta el nivel del payload cuando viene", () => {
    const s = makeStore();
    s.get().restoreGroup({ label: "Munis", color: "#3b82f6", codigos: ["08019"], nivel: "municipio" });

    expect(s.get().selectionGroups[0].miembros).toEqual([
      { nivel: "municipio", codigo: "08019" },
    ]);
  });

  it("restoreGroup con miembros los usa tal cual y deriva el espejo", () => {
    const s = makeStore();
    s.get().restoreGroup({
      label: "Mixto",
      color: "#3b82f6",
      miembros: [
        { nivel: "ccaa", codigo: "09" },
        { nivel: "municipio", codigo: "08019" },
      ],
    });

    const g = s.get().selectionGroups[0];
    expect(g.miembros).toHaveLength(2);
    expect(pares(g)).toEqual(["ccaa:09", "municipio:08019"]);
  });
});

// ── El nivel del miembro manda ────────────────────────────────────────────────

describe("selectGroupMembers — resuelve por nivel, no por prefijo", () => {
  // Un mapa de provincias donde ADEMÁS está Cataluña colapsada: los dos «09» a la vez.
  const CONFLICTO = [...ITEMS, ubi("AGG:ccaa:09", 1500, 15)];

  it("distingue la CCAA 09 de la provincia 09 en el mismo array de items", () => {
    const conflictivo = grupo({
      id: "g1",
      label: "G",
      color: "#3b82f6",
      miembros: [{ nivel: "ccaa", codigo: "09" }],
    });
    const soloProv = grupo({
      id: "g2",
      label: "G",
      color: "#3b82f6",
      miembros: [{ nivel: "provincia", codigo: "09" }],
    });
    const fallback = { hierarchy: H, nivel: "provincia" };

    // La CCAA encuentra el agregado colapsado…
    expect(selectGroupMembers(CONFLICTO, conflictivo, fallback)[0].item?.nombre).toBe("Ubi AGG:ccaa:09");
    // …y la provincia homónima, que no está en el mapa, no lo roba.
    expect(selectGroupMembers(CONFLICTO, soloProv, fallback)[0].item).toBeNull();
  });

  it("un grupo con una CCAA y dos provincias resuelve los tres miembros", () => {
    const mixto = grupo({
      id: "g1",
      label: "Mixto",
      color: "#3b82f6",
      miembros: [
        { nivel: "ccaa", codigo: "09" },
        { nivel: "provincia", codigo: "25" },
      ],
    });
    const m = selectGroupMembers(CONFLICTO, mixto, { hierarchy: H, nivel: "provincia" });

    expect(m.map((x) => x.codigo)).toEqual(["AGG:ccaa:09", "25"]);
    expect(m.map((x) => x.nivel)).toEqual(["ccaa", "provincia"]);
    expect(m.every((x) => x.item !== null)).toBe(true);
  });
});

describe("selectGroupAggregate — procedencia de un grupo multinivel", () => {
  const fallback = { hierarchy: H, nivel: "provincia" };

  it("un grupo de un solo nivel sigue declarándolo", () => {
    const g1 = grupo({ id: "g1", label: "G", color: "#3b82f6", codigos: ["08", "17"] });
    const agg = selectGroupAggregate(ITEMS, g1, undefined, fallback);
    const proc = plana(agg)?.procedencia;

    expect(esReconstruido(proc)).toBe(true);
    if (!esReconstruido(proc)) throw new Error("procedencia no reconstruida");
    expect(proc.nivelOrigen).toBe("provincia");
  });

  it("uno que mezcla niveles NO inventa un nivel de miembros", () => {
    // Decir «reconstruido desde 2 provincias» sobre una CCAA y una provincia sería
    // falso, y la ficha de linaje lo enseña tal cual.
    const mixto = grupo({
      id: "g1",
      label: "Mixto",
      color: "#3b82f6",
      miembros: [
        { nivel: "ccaa", codigo: "09" },
        { nivel: "provincia", codigo: "25" },
      ],
    });
    const agg = selectGroupAggregate([...ITEMS, ubi("AGG:ccaa:09", 1500, 15)], mixto, undefined, fallback);
    const proc = plana(agg)?.procedencia;

    expect(esReconstruido(proc)).toBe(true);
    if (!esReconstruido(proc)) throw new Error("procedencia no reconstruida");
    expect(proc.nivelOrigen).toBeNull();
    // La cobertura sí es honesta: 2 de 2.
    expect(proc.nHijos).toBe(2);
    expect(proc.nHijosTotal).toBe(2);
  });
});

// ── Doble conteo ──────────────────────────────────────────────────────────────

describe("selectGroupAggregate — un ámbito no se suma a sí mismo", () => {
  // CONFLICTO trae la CCAA 09 colapsada (1500 votos, 15 escaños) y sus provincias
  // 08 (1000/10) y 17 (500/5) a la vez: exactamente el mapa donde el doble conteo
  // puede colarse sin que se note.
  const CONFLICTO = [...ITEMS, ubi("AGG:ccaa:09", 1500, 15)];
  const fallback = { hierarchy: H, nivel: "provincia" };

  it("una CCAA y una de sus provincias suman la CCAA, no las dos", () => {
    const g = grupo({
      id: "g1",
      label: "Solapado",
      color: "#3b82f6",
      miembros: [
        { nivel: "ccaa", codigo: "09" },
        { nivel: "provincia", codigo: "08" },
      ],
    });
    const agg = selectGroupAggregate(CONFLICTO, g, undefined, fallback);

    // 1500, no 2500.
    expect(plana(agg)?.partidos[0].votos).toBe(1500);
    expect(plana(agg)?.escanos_circunscripcion).toBe(15);
  });

  it("el miembro absorbido sigue en la lista, diciendo quién lo absorbe", () => {
    const g = grupo({
      id: "g1",
      label: "Solapado",
      color: "#3b82f6",
      miembros: [
        { nivel: "ccaa", codigo: "09" },
        { nivel: "provincia", codigo: "08" },
      ],
    });
    const m = selectGroupMembers(CONFLICTO, g, fallback);

    expect(m).toHaveLength(2);
    expect(m[1].cubiertoPor).toEqual({ nivel: "ccaa", codigo: "09" });
    // Sin dato: no aporta a la suma…
    expect(m[1].item).toBeNull();
    // …pero no se ha borrado de la lista que el usuario montó.
    expect(m[1].codigo).toBe("08");
  });

  it("la cobertura no lo cuenta como un dato que falte", () => {
    const g = grupo({
      id: "g1",
      label: "Solapado",
      color: "#3b82f6",
      miembros: [
        { nivel: "ccaa", codigo: "09" },
        { nivel: "provincia", codigo: "08" },
      ],
    });
    const proc = plana(selectGroupAggregate(CONFLICTO, g, undefined, fallback))?.procedencia;

    expect(esReconstruido(proc)).toBe(true);
    if (!esReconstruido(proc)) throw new Error("procedencia no reconstruida");
    // 1 de 1, no 1 de 2: al absorbido no le falta el dato, es que no debe sumar.
    expect(proc.nHijos).toBe(1);
    expect(proc.nHijosTotal).toBe(1);
  });

  it("provincias de ramas distintas siguen sumando las dos", () => {
    const g = grupo({ id: "g1", label: "Normal", color: "#3b82f6", codigos: ["08", "17"] });
    const agg = selectGroupAggregate(ITEMS, g, undefined, fallback);
    expect(plana(agg)?.partidos[0].votos).toBe(1500);
    expect(plana(agg)?.escanos_circunscripcion).toBe(15);
  });
});

// ── Miembros fuera del nivel activo ───────────────────────────────────────────
//
// El criterio del bloque: «un grupo con una CCAA y dos municipios agrega bien». Los
// municipios no están en un mapa de provincias y sólo se piden POR provincia, así que
// el agregado depende de que sus datos lleguen por otra vía (`useMiembrosExternos`) y
// de que, cuando no lleguen, la lista lo diga en vez de enseñar un hueco.

describe("selectGroupMembers — una CCAA y dos municipios", () => {
  // Los municipios cuelgan de su provincia por su padre servido (aristas sueltas: fase 3, C7).
  const H_MUNI = buildHierarchy(conPadresServidos({
    niveles: [
      { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
      { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
      { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
    ],
    // Cataluña (09) ⊃ Barcelona (08), Girona (17). Aragón (16) ⊃ Zaragoza (50).
    edges: [
      { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
      { hijoCodigo: "17", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
      { hijoCodigo: "50", hijoNivel: "provincia", padreCodigo: "16", padreNivel: "ccaa" },
    ],
    raiz: null,
  }, municipiosDe([["08019", "08"], ["17079", "17"]])));

  const mixto = grupo({
    id: "g1",
    label: "CCAA + 2 municipios",
    color: "#3b82f6",
    miembros: [
      { nivel: "ccaa", codigo: "16" }, // Aragón: no contiene a los municipios de abajo
      { nivel: "municipio", codigo: "08019" }, // Barcelona ciudad
      { nivel: "municipio", codigo: "17079" }, // Girona ciudad
    ],
  });

  it("con los municipios cargados, los tres miembros aportan y el agregado los suma", () => {
    // Lo que deja `useMiembrosExternos` en la base: la CCAA colapsada y los municipios.
    const base = [
      ubi("AGG:ccaa:16", 400, 4),
      ubi("08019", 100, 1),
      ubi("17079", 50, 1),
    ];
    const m = selectGroupMembers(base, mixto, { hierarchy: H_MUNI, nivel: "provincia" });

    expect(m.map((x) => x.nivel)).toEqual(["ccaa", "municipio", "municipio"]);
    expect(m.every((x) => x.item !== null)).toBe(true);

    const agg = selectGroupAggregate(base, mixto, undefined, {
      hierarchy: H_MUNI,
      nivel: "provincia",
    });
    expect(plana(agg)?.partidos[0].votos).toBe(550);
  });

  it("sin los municipios cargados salen sin dato, y la cobertura lo dice", () => {
    const base = [ubi("AGG:ccaa:16", 400, 4)];
    const m = selectGroupMembers(base, mixto, { hierarchy: H_MUNI, nivel: "provincia" });

    expect(m[1].item).toBeNull();
    expect(m[2].item).toBeNull();

    const proc = plana(selectGroupAggregate(base, mixto, undefined, {
      hierarchy: H_MUNI,
      nivel: "provincia",
    }))?.procedencia;
    expect(esReconstruido(proc)).toBe(true);
    if (!esReconstruido(proc)) throw new Error("procedencia no reconstruida");
    // 1 de 3: los que faltan se CUENTAN como huecos, no se esconden.
    expect(proc.nHijos).toBe(1);
    expect(proc.nHijosTotal).toBe(3);
    // Y sin un nivel común, la ficha no afirma uno.
    expect(proc.nivelOrigen).toBeNull();
  });

  it("un municipio DENTRO de la CCAA del grupo no se cuenta dos veces, y lo explica", () => {
    const solapado = grupo({
      id: "g1",
      label: "Solapado",
      color: "#3b82f6",
      miembros: [
        { nivel: "ccaa", codigo: "09" }, // Cataluña
        { nivel: "municipio", codigo: "08019" }, // …que ya contiene a Barcelona ciudad
      ],
    });
    const base = [ubi("AGG:ccaa:09", 1500, 15), ubi("08019", 100, 1)];
    const m = selectGroupMembers(base, solapado, { hierarchy: H_MUNI, nivel: "provincia" });

    expect(m[1].item).toBeNull();
    expect(m[1].motivo).toBe("ya cuenta dentro de Ubi AGG:ccaa:09");

    const agg = selectGroupAggregate(base, solapado, undefined, {
      hierarchy: H_MUNI,
      nivel: "provincia",
    });
    // 1500, no 1600.
    expect(plana(agg)?.partidos[0].votos).toBe(1500);
  });
});

// ── Nombres por nivel ─────────────────────────────────────────────────────────

describe("nombresDelNivel", () => {
  const nombrada = (codigo: string, nombre: string) => ({ ...ubi(codigo, 1, 1), nombre });
  // Lo que ve quien rotula una fusión: las provincias (siempre cargadas) y, encima,
  // las unidades del nivel en pantalla.
  const MEZCLA = [nombrada("09", "Burgos"), nombrada("08", "Barcelona"), nombrada("AGG:ccaa:09", "Cataluña")];

  it("en la vista de CCAA el «09» es la comunidad, no la provincia homónima", () => {
    expect(nombresDelNivel(MEZCLA, "ccaa").get("09")).toBe("Cataluña");
  });

  it("en la vista de provincias el «09» es la provincia y la CCAA colapsada no cuenta", () => {
    const n = nombresDelNivel(MEZCLA, "provincia");
    expect(n.get("09")).toBe("Burgos");
    expect(n.get("08")).toBe("Barcelona");
    expect(n.size).toBe(2);
  });
});
