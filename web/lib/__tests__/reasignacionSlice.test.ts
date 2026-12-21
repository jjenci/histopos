import { describe, it, expect } from "vitest";
import {
  MAX_REASIGNACIONES,
  MAX_VIRTUALES,
  VIRTUAL_COLORS,
  createReasignacionSlice,
  esUbicacionReasignada,
  esUbicacionVirtual,
} from "@/lib/store/reasignacionSlice";
import { FUSION_COLORS } from "@/lib/store/fusionSlice";
import type { AppState } from "@/lib/store/types";

/** Store mínimo en memoria: el slice más los campos de selección que toca al borrar. */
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
    seleccion: null,
    selectedCodigo: null,
    ...createReasignacionSlice(set as never, get as never, {} as never),
  } as unknown as AppState;
  return { get, set: (p: Partial<AppState>) => set(p) };
}

const BURGOS = { nivel: "provincia", codigo: "09" };
const LEON = { nivel: "provincia", codigo: "24" };
const RIOJA = { nivel: "ccaa", codigo: "17" };
const CATALUNA = { nivel: "ccaa", codigo: "09" };
const ESPANA = { nivel: "pais", codigo: "ES" };

describe("reasignacionSlice: reasignaciones", () => {
  it("crea con id y la guarda tal cual", () => {
    const s = makeStore();
    const id = s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA, desde: 2015 });
    expect(id).toEqual(expect.any(String));
    expect(s.get().reasignaciones).toEqual([{ id, hijo: BURGOS, padre: RIOJA, desde: 2015 }]);
  });

  it("rechaza fechas inválidas: desde >= hasta, o años que no son enteros", () => {
    const s = makeStore();
    expect(s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA, desde: 2000, hasta: 2000 })).toBeNull();
    expect(s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA, desde: 2010, hasta: 2000 })).toBeNull();
    expect(s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA, desde: 2000.5 })).toBeNull();
    expect(s.get().reasignaciones).toEqual([]);
  });

  it("rechaza mover una ubicación dentro de sí misma", () => {
    const s = makeStore();
    expect(s.get().crearReasignacion({ hijo: BURGOS, padre: BURGOS })).toBeNull();
  });

  it("rechaza el duplicado exacto y el solape de rango del MISMO hijo", () => {
    const s = makeStore();
    expect(s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA })).not.toBeNull();
    expect(s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA })).toBeNull(); // duplicado
    expect(s.get().crearReasignacion({ hijo: BURGOS, padre: CATALUNA, desde: 2000 })).toBeNull(); // solape
    expect(s.get().reasignaciones).toHaveLength(1);
  });

  it("rangos disjuntos del mismo hijo sí valen, y hasta es EXCLUSIVO", () => {
    const s = makeStore();
    expect(s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA, hasta: 2000 })).not.toBeNull();
    // «hasta 2000» y «desde 2000» no se pisan en 2000.
    expect(s.get().crearReasignacion({ hijo: BURGOS, padre: CATALUNA, desde: 2000, hasta: 2010 })).not.toBeNull();
    expect(s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA, desde: 2010 })).not.toBeNull();
    // 2009 cae dentro de [2000, 2010).
    expect(s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA, desde: 1999, hasta: 2001 })).toBeNull();
    expect(s.get().reasignaciones).toHaveLength(3);
  });

  it("hijos distintos no chocan entre sí", () => {
    const s = makeStore();
    expect(s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA })).not.toBeNull();
    expect(s.get().crearReasignacion({ hijo: LEON, padre: RIOJA })).not.toBeNull();
    // Mismo código en otro nivel es otro hijo (09 es Burgos y Cataluña).
    expect(s.get().crearReasignacion({ hijo: CATALUNA, padre: ESPANA })).not.toBeNull();
  });

  it("respeta el tope", () => {
    const s = makeStore();
    for (let i = 0; i < MAX_REASIGNACIONES; i++) {
      expect(s.get().crearReasignacion({ hijo: { nivel: "municipio", codigo: `m${i}` }, padre: RIOJA })).not.toBeNull();
    }
    expect(s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA })).toBeNull();
  });

  it("borra por id", () => {
    const s = makeStore();
    const a = s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA })!;
    const b = s.get().crearReasignacion({ hijo: LEON, padre: RIOJA })!;
    s.get().borrarReasignacion(a);
    expect(s.get().reasignaciones.map((r) => r.id)).toEqual([b]);
  });

  it("setRangoReasignacion cambia el rango, y rechaza desde >= hasta", () => {
    const s = makeStore();
    const id = s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA })!;
    s.get().setRangoReasignacion(id, 2000, 2010);
    expect(s.get().reasignaciones[0]).toMatchObject({ desde: 2000, hasta: 2010 });

    s.get().setRangoReasignacion(id, 2010, 2000);
    s.get().setRangoReasignacion(id, 2005, 2005);
    expect(s.get().reasignaciones[0]).toMatchObject({ desde: 2000, hasta: 2010 });

    s.get().setRangoReasignacion(id, null, null);
    expect(s.get().reasignaciones[0]).toMatchObject({ desde: null, hasta: null });
  });

  it("setRangoReasignacion no admite pisar otro movimiento del mismo hijo", () => {
    const s = makeStore();
    s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA, hasta: 2000 });
    const b = s.get().crearReasignacion({ hijo: BURGOS, padre: CATALUNA, desde: 2000, hasta: 2010 })!;
    s.get().setRangoReasignacion(b, 1990, 2010);
    expect(s.get().reasignaciones.find((r) => r.id === b)).toMatchObject({ desde: 2000, hasta: 2010 });
    // Cambiarse a sí misma no cuenta como solape.
    s.get().setRangoReasignacion(b, 2000, 2020);
    expect(s.get().reasignaciones.find((r) => r.id === b)).toMatchObject({ desde: 2000, hasta: 2020 });
  });

  it("setRangoReasignacion con un id desconocido no hace nada", () => {
    const s = makeStore();
    s.get().setRangoReasignacion("nope", 2000, 2010);
    expect(s.get().reasignaciones).toEqual([]);
  });
});

describe("reasignacionSlice: unidades virtuales", () => {
  it("crea con color de la paleta propia (distinta de la de fusiones) y etiqueta", () => {
    const s = makeStore();
    const id = s.get().crearVirtual({ nivel: "ccaa", label: "  León ", padre: ESPANA })!;
    const v = s.get().virtuales[0];
    expect(v).toMatchObject({ id, nivel: "ccaa", label: "León", padre: ESPANA });
    expect(VIRTUAL_COLORS).toContain(v.color);
    for (const c of VIRTUAL_COLORS) expect(FUSION_COLORS as readonly string[]).not.toContain(c);
  });

  it("reparte colores distintos y respeta un color explícito", () => {
    const s = makeStore();
    s.get().crearVirtual({ nivel: "ccaa", label: "A", padre: ESPANA });
    s.get().crearVirtual({ nivel: "ccaa", label: "B", padre: ESPANA });
    s.get().crearVirtual({ nivel: "ccaa", label: "C", padre: ESPANA, color: "#123456" });
    const colores = s.get().virtuales.map((v) => v.color);
    expect(new Set(colores).size).toBe(3);
    expect(colores[2]).toBe("#123456");
  });

  it("respeta el tope y pone un nombre por defecto si la etiqueta viene vacía", () => {
    const s = makeStore();
    for (let i = 0; i < MAX_VIRTUALES; i++) {
      expect(s.get().crearVirtual({ nivel: "ccaa", label: " ", padre: ESPANA })).not.toBeNull();
    }
    expect(s.get().virtuales[0].label).toBe("Unidad 1");
    expect(s.get().crearVirtual({ nivel: "ccaa", label: "X", padre: ESPANA })).toBeNull();
  });

  it("renombra", () => {
    const s = makeStore();
    const id = s.get().crearVirtual({ nivel: "ccaa", label: "León", padre: ESPANA })!;
    s.get().renombrarVirtual(id, "Reino de León");
    expect(s.get().virtuales[0].label).toBe("Reino de León");
  });

  it("borrar es EN CASCADA: sus reasignaciones y las virtuales que colgaban de ella", () => {
    const s = makeStore();
    const pais = s.get().crearVirtual({ nivel: "pais", label: "Cataluña", padre: { nivel: "subregion", codigo: "EU" } })!;
    const ccaa = s.get().crearVirtual({ nivel: "ccaa", label: "Girona", padre: { nivel: "pais", codigo: `VIR:${pais}` } })!;
    const otra = s.get().crearVirtual({ nivel: "ccaa", label: "León", padre: ESPANA })!;
    s.get().crearReasignacion({ hijo: BURGOS, padre: { nivel: "ccaa", codigo: `VIR:${ccaa}` } }); // cuelga de la nieta
    s.get().crearReasignacion({ hijo: { nivel: "ccaa", codigo: "CT" }, padre: { nivel: "pais", codigo: `VIR:${pais}` } });
    const sobrevive = s.get().crearReasignacion({ hijo: LEON, padre: { nivel: "ccaa", codigo: `VIR:${otra}` } })!;
    const normal = s.get().crearReasignacion({ hijo: { nivel: "provincia", codigo: "28" }, padre: RIOJA })!;

    s.get().borrarVirtual(pais);

    expect(s.get().virtuales.map((v) => v.id)).toEqual([otra]);
    expect(s.get().reasignaciones.map((r) => r.id).sort()).toEqual([sobrevive, normal].sort());
  });

  it("borrar una id desconocida no toca nada", () => {
    const s = makeStore();
    s.get().crearVirtual({ nivel: "ccaa", label: "León", padre: ESPANA });
    s.get().borrarVirtual("nope");
    expect(s.get().virtuales).toHaveLength(1);
  });

  it("suelta la selección si apuntaba a la virtual borrada (VIR: o AGG:ccaa:VIR:)", () => {
    for (const codigo of ["VIR:", "AGG:ccaa:VIR:"]) {
      const s = makeStore();
      const id = s.get().crearVirtual({ nivel: "ccaa", label: "León", padre: ESPANA })!;
      s.set({ seleccion: { nivel: "ccaa", codigo: `VIR:${id}` }, selectedCodigo: `${codigo}${id}` });
      s.get().borrarVirtual(id);
      expect(s.get().selectedCodigo).toBeNull();
      expect(s.get().seleccion).toBeNull();
    }
  });

  it("se lleva las reasignaciones que cuelgan de ella también con el padre prefijado (AGG:ccaa:VIR:)", () => {
    const s = makeStore();
    const id = s.get().crearVirtual({ nivel: "ccaa", label: "León", padre: ESPANA })!;
    s.set({
      reasignaciones: [
        { id: "r1", hijo: BURGOS, padre: { nivel: "ccaa", codigo: `AGG:ccaa:VIR:${id}` } },
        { id: "r2", hijo: LEON, padre: RIOJA },
      ],
    });
    s.get().borrarVirtual(id);
    expect(s.get().reasignaciones.map((r) => r.id)).toEqual(["r2"]);
  });

  it("deja la selección en paz si apuntaba a otra cosa", () => {
    const s = makeStore();
    const id = s.get().crearVirtual({ nivel: "ccaa", label: "León", padre: ESPANA })!;
    s.set({ seleccion: { nivel: "provincia", codigo: "09" }, selectedCodigo: "09" });
    s.get().borrarVirtual(id);
    expect(s.get().selectedCodigo).toBe("09");
    expect(s.get().seleccion).toEqual({ nivel: "provincia", codigo: "09" });
  });
});

describe("reasignacionSlice: independizar", () => {
  it("crea la virtual intermedia (padre = abuelo) y la reasignación hijo → VIR de una vez", () => {
    const s = makeStore();
    const id = s.get().independizar(LEON, ESPANA, "ccaa", "León")!;
    expect(s.get().virtuales).toHaveLength(1);
    expect(s.get().virtuales[0]).toMatchObject({ id, nivel: "ccaa", label: "León", padre: ESPANA });
    expect(s.get().reasignaciones).toHaveLength(1);
    expect(s.get().reasignaciones[0]).toMatchObject({
      hijo: LEON,
      padre: { nivel: "ccaa", codigo: `VIR:${id}` },
    });
  });

  it("devuelve null y no escribe nada si no caben más virtuales o reasignaciones", () => {
    const s = makeStore();
    for (let i = 0; i < MAX_VIRTUALES; i++) {
      s.get().crearVirtual({ nivel: "ccaa", label: `V${i}`, padre: ESPANA });
    }
    expect(s.get().independizar(LEON, ESPANA, "ccaa", "León")).toBeNull();
    expect(s.get().reasignaciones).toEqual([]);

    const t = makeStore();
    for (let i = 0; i < MAX_REASIGNACIONES; i++) {
      t.get().crearReasignacion({ hijo: { nivel: "municipio", codigo: `m${i}` }, padre: RIOJA });
    }
    expect(t.get().independizar(LEON, ESPANA, "ccaa", "León")).toBeNull();
    expect(t.get().virtuales).toEqual([]);
  });

  it("devuelve null si el hijo ya tiene un movimiento que rige siempre", () => {
    const s = makeStore();
    s.get().crearReasignacion({ hijo: LEON, padre: RIOJA });
    expect(s.get().independizar(LEON, ESPANA, "ccaa", "León")).toBeNull();
    expect(s.get().virtuales).toEqual([]);
  });

  it("borrar la virtual devuelve al hijo a casa", () => {
    const s = makeStore();
    const id = s.get().independizar(LEON, ESPANA, "ccaa", "León")!;
    s.get().borrarVirtual(id);
    expect(s.get().reasignaciones).toEqual([]);
    expect(s.get().virtuales).toEqual([]);
  });
});

describe("reasignacionSlice: crearVirtualConHijos", () => {
  const PALENCIA = { nivel: "provincia", codigo: "34" };
  const ZAMORA = { nivel: "provincia", codigo: "49" };

  it("crea la virtual y una reasignación por hijo, con el mismo tramo, de una vez", () => {
    const s = makeStore();
    const id = s.get().crearVirtualConHijos({
      nivel: "ccaa", label: " Región Leonesa ", padre: ESPANA, hijos: [LEON, ZAMORA], desde: 2015,
    })!;
    expect(id).toEqual(expect.any(String));
    expect(s.get().virtuales).toEqual([
      { id, nivel: "ccaa", label: "Región Leonesa", color: VIRTUAL_COLORS[0], padre: ESPANA },
    ]);
    const destino = { nivel: "ccaa", codigo: `VIR:${id}` };
    expect(s.get().reasignaciones).toEqual([
      { id: expect.any(String), hijo: LEON, padre: destino, desde: 2015 },
      { id: expect.any(String), hijo: ZAMORA, padre: destino, desde: 2015 },
    ]);
  });

  it("sin fechas no guarda `desde`/`hasta` (rige siempre, como el resto)", () => {
    const s = makeStore();
    s.get().crearVirtualConHijos({ nivel: "ccaa", label: "León", padre: ESPANA, hijos: [LEON] });
    expect(Object.keys(s.get().reasignaciones[0]).sort()).toEqual(["hijo", "id", "padre"]);
  });

  it("todo o nada: el tope cuenta las N reasignaciones, no la primera", () => {
    const s = makeStore();
    for (let i = 0; i < MAX_REASIGNACIONES - 1; i++) {
      s.get().crearReasignacion({ hijo: { nivel: "municipio", codigo: `m${i}` }, padre: RIOJA });
    }
    expect(
      s.get().crearVirtualConHijos({ nivel: "ccaa", label: "X", padre: ESPANA, hijos: [LEON, ZAMORA] }),
    ).toBeNull();
    expect(s.get().virtuales).toEqual([]);
    expect(s.get().reasignaciones).toHaveLength(MAX_REASIGNACIONES - 1);
    // Con uno solo sí cabe.
    expect(s.get().crearVirtualConHijos({ nivel: "ccaa", label: "X", padre: ESPANA, hijos: [LEON] })).not.toBeNull();
  });

  it("respeta el tope de virtuales", () => {
    const s = makeStore();
    for (let i = 0; i < MAX_VIRTUALES; i++) s.get().crearVirtual({ nivel: "ccaa", label: `V${i}`, padre: ESPANA });
    expect(s.get().crearVirtualConHijos({ nivel: "ccaa", label: "X", padre: ESPANA, hijos: [LEON] })).toBeNull();
    expect(s.get().reasignaciones).toEqual([]);
  });

  it("rechaza sin escribir: sin hijos, fechas al revés, niveles mezclados, repetidos o una hija virtual que no existe", () => {
    const s = makeStore();
    const crear = (extra: Partial<Parameters<AppState["crearVirtualConHijos"]>[0]>) =>
      s.get().crearVirtualConHijos({ nivel: "ccaa", label: "X", padre: ESPANA, hijos: [LEON], ...extra });
    expect(crear({ hijos: [] })).toBeNull();
    expect(crear({ desde: 2010, hasta: 2000 })).toBeNull();
    expect(crear({ hijos: [LEON, { nivel: "municipio", codigo: "24089" }] })).toBeNull();
    expect(crear({ hijos: [LEON, LEON] })).toBeNull();
    expect(crear({ hijos: [{ nivel: "provincia", codigo: "VIR:otra" }] })).toBeNull();
    expect(s.get().virtuales).toEqual([]);
    expect(s.get().reasignaciones).toEqual([]);
  });

  it("anidadas: las hijas virtuales se RECUELGAN en la misma escritura; las reales se reasignan", () => {
    const s = makeStore();
    const leonV = s.get().crearVirtual({ nivel: "ccaa", label: "León", padre: ESPANA })!;
    const otraV = s.get().crearVirtual({ nivel: "ccaa", label: "Otra", padre: ESPANA })!;
    const SUR = { nivel: "subregion", codigo: "039" };
    const id = s.get().crearVirtualConHijos({
      nivel: "pais", label: "Reino", padre: SUR, hijos: [{ nivel: "ccaa", codigo: `VIR:${leonV}` }, CATALUNA], desde: 2000,
    })!;
    expect(id).toEqual(expect.any(String));
    const destino = { nivel: "pais", codigo: `VIR:${id}` };
    const by = new Map(s.get().virtuales.map((v) => [v.id, v]));
    expect(by.get(leonV)!.padre).toEqual(destino);
    expect(by.get(otraV)!.padre).toEqual(ESPANA);
    expect(by.get(id)!.padre).toEqual(SUR);
    // Solo la hija REAL lleva reasignación (con su tramo); la virtual no tiene fechas.
    expect(s.get().reasignaciones).toEqual([{ id: expect.any(String), hijo: CATALUNA, padre: destino, desde: 2000 }]);
  });

  it("anidadas: rechaza una hija de otro nivel y el ciclo (el padre nuevo cuelga de una hija)", () => {
    const s = makeStore();
    const pais = s.get().crearVirtual({ nivel: "pais", label: "P", padre: { nivel: "subregion", codigo: "039" } })!;
    const ccaa = s.get().crearVirtual({ nivel: "ccaa", label: "C", padre: { nivel: "pais", codigo: `VIR:${pais}` } })!;
    const antes = s.get().virtuales;
    // Hija declarada como provincia pero que es una comunidad.
    expect(
      s.get().crearVirtualConHijos({ nivel: "ccaa", label: "X", padre: ESPANA, hijos: [{ nivel: "provincia", codigo: `VIR:${ccaa}` }] }),
    ).toBeNull();
    // Una subregión virtual hecha del país P, pero colgada (dato absurdo) de la comunidad C, que cuelga de P.
    expect(
      s.get().crearVirtualConHijos({
        nivel: "subregion", label: "S", padre: { nivel: "ccaa", codigo: `VIR:${ccaa}` }, hijos: [{ nivel: "pais", codigo: `VIR:${pais}` }],
      }),
    ).toBeNull();
    expect(s.get().virtuales).toBe(antes);
  });

  it("sin padre (nivel más alto) y solo con hijas virtuales: no gasta reasignaciones", () => {
    const s = makeStore();
    const p = s.get().crearVirtual({ nivel: "pais", label: "P", padre: { nivel: "subregion", codigo: "039" } })!;
    const id = s.get().crearVirtualConHijos({ nivel: "subregion", label: "S", padre: null, hijos: [{ nivel: "pais", codigo: `VIR:${p}` }] })!;
    expect(s.get().virtuales.find((v) => v.id === id)!.padre).toBeNull();
    expect(s.get().virtuales.find((v) => v.id === p)!.padre).toEqual({ nivel: "subregion", codigo: `VIR:${id}` });
    expect(s.get().reasignaciones).toEqual([]);
  });

  it("rechaza si ALGÚN hijo ya tiene un movimiento que se solapa; un tramo disjunto sí vale", () => {
    const s = makeStore();
    s.get().crearReasignacion({ hijo: PALENCIA, padre: RIOJA, hasta: 2000 });
    expect(
      s.get().crearVirtualConHijos({ nivel: "ccaa", label: "X", padre: ESPANA, hijos: [LEON, PALENCIA] }),
    ).toBeNull();
    expect(s.get().virtuales).toEqual([]);
    expect(
      s.get().crearVirtualConHijos({ nivel: "ccaa", label: "X", padre: ESPANA, hijos: [LEON, PALENCIA], desde: 2000 }),
    ).not.toBeNull();
    expect(s.get().reasignaciones).toHaveLength(3);
  });

  it("borrarla en cascada devuelve a casa a TODOS sus hijos y deja las demás", () => {
    const s = makeStore();
    s.get().crearReasignacion({ hijo: BURGOS, padre: RIOJA });
    const id = s.get().crearVirtualConHijos({ nivel: "ccaa", label: "X", padre: ESPANA, hijos: [LEON, ZAMORA] })!;
    s.get().borrarVirtual(id);
    expect(s.get().virtuales).toEqual([]);
    expect(s.get().reasignaciones.map((r) => r.hijo)).toEqual([BURGOS]);
  });
});

describe("reasignacionSlice: moverVirtual", () => {
  const SUR = { nivel: "subregion", codigo: "039" };

  it("reescribe `padre` y nada más (sin reasignación con hijo virtual, sin fechas)", () => {
    const s = makeStore();
    const leon = s.get().crearVirtual({ nivel: "ccaa", label: "León", padre: ESPANA })!;
    const pais = s.get().crearVirtual({ nivel: "pais", label: "P", padre: SUR })!;
    const hijo = s.get().crearReasignacion({ hijo: LEON, padre: { nivel: "ccaa", codigo: `VIR:${leon}` } })!;
    const antes = s.get().reasignaciones;
    expect(s.get().moverVirtual(leon, { nivel: "pais", codigo: `VIR:${pais}` })).toBe(true);
    expect(s.get().virtuales.find((v) => v.id === leon)).toMatchObject({ label: "León", padre: { nivel: "pais", codigo: `VIR:${pais}` } });
    expect(s.get().reasignaciones).toBe(antes);
    expect(s.get().reasignaciones[0].id).toBe(hijo);
  });

  it("false sin escribir: desconocida, mismo padre (también null → null) o ciclo", () => {
    const s = makeStore();
    const pais = s.get().crearVirtual({ nivel: "pais", label: "P", padre: SUR })!;
    const ccaa = s.get().crearVirtual({ nivel: "ccaa", label: "C", padre: { nivel: "pais", codigo: `VIR:${pais}` } })!;
    const sub = s.get().crearVirtual({ nivel: "subregion", label: "S", padre: null })!;
    const antes = s.get().virtuales;
    expect(s.get().moverVirtual("nope", ESPANA)).toBe(false);
    expect(s.get().moverVirtual(pais, SUR)).toBe(false);
    expect(s.get().moverVirtual(sub, null)).toBe(false);
    // Bajo sí misma o bajo una descendiente suya: ciclo.
    expect(s.get().moverVirtual(pais, { nivel: "pais", codigo: `VIR:${pais}` })).toBe(false);
    expect(s.get().moverVirtual(pais, { nivel: "ccaa", codigo: `VIR:${ccaa}` })).toBe(false);
    // También a través de una unidad real reasignada dentro de ella.
    s.get().crearReasignacion({ hijo: LEON, padre: { nivel: "ccaa", codigo: `VIR:${ccaa}` } });
    expect(s.get().moverVirtual(pais, LEON)).toBe(false);
    expect(s.get().virtuales).toBe(antes);
  });

  it("acepta `null` (el slice no conoce el catálogo; el nivel lo valida el núcleo)", () => {
    const s = makeStore();
    const sub = s.get().crearVirtual({ nivel: "subregion", label: "S", padre: SUR })!;
    expect(s.get().moverVirtual(sub, null)).toBe(true);
    expect(s.get().virtuales[0].padre).toBeNull();
  });

  it("borrarVirtual en cascada con `padre: null`: la de arriba arrastra a sus hijas; las demás sin padre siguen", () => {
    const s = makeStore();
    const sub = s.get().crearVirtual({ nivel: "subregion", label: "S", padre: null })!;
    const otraSub = s.get().crearVirtual({ nivel: "subregion", label: "S2", padre: null })!;
    const pais = s.get().crearVirtual({ nivel: "pais", label: "P", padre: { nivel: "subregion", codigo: `VIR:${sub}` } })!;
    s.get().crearReasignacion({ hijo: { nivel: "pais", codigo: "PRT" }, padre: { nivel: "subregion", codigo: `VIR:${sub}` } });
    s.get().crearReasignacion({ hijo: CATALUNA, padre: { nivel: "pais", codigo: `VIR:${pais}` } });
    s.get().borrarVirtual(sub);
    expect(s.get().virtuales.map((v) => v.id)).toEqual([otraSub]);
    expect(s.get().reasignaciones).toEqual([]);
    // Borrar una sin padre no toca a otra sin padre.
    s.get().borrarVirtual(otraSub);
    expect(s.get().virtuales).toEqual([]);
  });
});

describe("reasignacionSlice: guards", () => {
  const buena = { id: "r1", hijo: BURGOS, padre: RIOJA };

  it("acepta una reasignación bien formada, con o sin fechas", () => {
    expect(esUbicacionReasignada(buena)).toBe(true);
    expect(esUbicacionReasignada({ ...buena, desde: 2000, hasta: 2010, label: "x" })).toBe(true);
    expect(esUbicacionReasignada({ ...buena, desde: null, hasta: null })).toBe(true);
    expect(esUbicacionReasignada({ ...buena, desde: 2000 })).toBe(true);
    expect(esUbicacionReasignada({ ...buena, padre: { nivel: "ccaa", codigo: "VIR:abc" } })).toBe(true);
  });

  it("rechaza lo mal formado", () => {
    expect(esUbicacionReasignada(null)).toBe(false);
    expect(esUbicacionReasignada("x")).toBe(false);
    expect(esUbicacionReasignada({ ...buena, id: 3 })).toBe(false);
    expect(esUbicacionReasignada({ ...buena, hijo: { nivel: "provincia" } })).toBe(false);
    expect(esUbicacionReasignada({ ...buena, padre: null })).toBe(false);
    expect(esUbicacionReasignada({ ...buena, desde: "2000" })).toBe(false);
    expect(esUbicacionReasignada({ ...buena, hasta: 2000.5 })).toBe(false);
    expect(esUbicacionReasignada({ ...buena, desde: 2010, hasta: 2000 })).toBe(false);
    expect(esUbicacionReasignada({ ...buena, desde: 2000, hasta: 2000 })).toBe(false);
    expect(esUbicacionReasignada({ ...buena, label: 5 })).toBe(false);
    // `origen` es opcional, pero si viene tiene que ser una unidad (si no, `canon()` revienta).
    expect(esUbicacionReasignada({ ...buena, origen: { nivel: "provincia", codigo: "09" } })).toBe(true);
    expect(esUbicacionReasignada({ ...buena, origen: "09" })).toBe(false);
    expect(esUbicacionReasignada({ ...buena, origen: { nivel: "provincia" } })).toBe(false);
    expect(esUbicacionReasignada({ ...buena, origen: null })).toBe(false);
  });

  it("`nombres` opcional: solo cadenas", () => {
    expect(esUbicacionReasignada({ ...buena, nombres: { hijo: "Burgos", padre: "La Rioja" } })).toBe(true);
    expect(esUbicacionReasignada({ ...buena, nombres: { hijo: "Burgos" } })).toBe(true);
    expect(esUbicacionReasignada({ ...buena, nombres: {} })).toBe(true);
    expect(esUbicacionReasignada({ ...buena, nombres: null })).toBe(false);
    expect(esUbicacionReasignada({ ...buena, nombres: "Burgos" })).toBe(false);
    expect(esUbicacionReasignada({ ...buena, nombres: { padre: 17 } })).toBe(false);
  });

  it("valida las virtuales", () => {
    const v = { id: "v", nivel: "ccaa", label: "León", color: "#14b8a6", padre: ESPANA };
    expect(esUbicacionVirtual(v)).toBe(true);
    expect(esUbicacionVirtual({ ...v, color: undefined })).toBe(false);
    // `null` = sin padre (nivel más alto); ausente sigue siendo un dato roto.
    expect(esUbicacionVirtual({ ...v, nivel: "subregion", padre: null })).toBe(true);
    expect(esUbicacionVirtual({ ...v, padre: undefined })).toBe(false);
    expect(esUbicacionVirtual({ ...v, padre: { nivel: "pais" } })).toBe(false);
    expect(esUbicacionVirtual({ ...v, nivel: 1 })).toBe(false);
    expect(esUbicacionVirtual(undefined)).toBe(false);
  });
});
