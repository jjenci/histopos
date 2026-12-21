// La selección del Inspector en el núcleo: presets, saneado y la regla de cuál rige. Lo del
// dominio electoral («Elecciones», sus campos de participación) se prueba en su dominio
// (`lib/dominios/electoral/__tests__/inspectorElectoral.test.tsx`; fase 2, E12).
import { describe, it, expect, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  HUECOS,
  inspectorPresets,
  PRESET_DEFECTO,
  coincideConPreset,
  esInspectorItem,
  getPreset,
  itemKey,
  itemsDePreset,
  metricasDeItems,
  sanearItems,
  presetSegunDominio,
} from "@/lib/core/inspectorFields";
import { createInspectorSlice } from "@/lib/store/inspectorSlice";
import type { AppState } from "@/lib/store/types";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { useAppStore } from "@/lib/store";
import { useInspectorVista } from "@/lib/hooks/useInspectorVista";

/**
 * Monta el inspectorSlice sobre un store mínimo en memoria para ejercer sus acciones. Sin dato
 * (lo que se mira decide la selección que se ve, y las ediciones parten de ella).
 */
function makeInspector() {
  let state = { dato: DATO_INICIAL, lens: { kind: "politico" }, fuenteFronteras: null } as AppState;
  const set = (partial: unknown) => {
    const next = typeof partial === "function" ? (partial as (s: AppState) => Partial<AppState>)(state) : partial;
    state = { ...state, ...(next as Partial<AppState>) };
  };
  const slice = createInspectorSlice(set as never, (() => state) as never, {} as never);
  state = { ...state, ...slice } as AppState;
  return { get: () => state };
}

describe("inspectorFields/presets", () => {
  it("el preset de partida es el del núcleo, «Economía y demografía», no el de un dominio", () => {
    expect(PRESET_DEFECTO).toBe("economia");
    expect(getPreset(PRESET_DEFECTO).deVista).toBeUndefined();
  });

  it("el preset económico-demográfico son indicadores por ubicación + su desglose", () => {
    const items = itemsDePreset("economia");
    expect(items.length).toBeGreaterThan(0);
    // Todos sus CAMPOS son indicadores; el único bloque de lista es el desglose por
    // ubicaciones inferiores (el retrato socioeconómico no tiene nada electoral).
    expect(
      items
        .filter((it) => it.tipo === "campo")
        .every((it) => it.tipo === "campo" && it.metrica.kind === "indicador"),
    ).toBe(true);
    expect(items.filter((it) => it.tipo === "relacion").map(itemKey)).toEqual(["rel:inferiores"]);
    const codigos = metricasDeItems(items).map((m) => (m.kind === "indicador" ? m.codigo : ""));
    expect(codigos).toContain("poblacion");
    expect(codigos).toContain("renta");
    // El PIB per cápita es `pib` con su expresión (088), al lado del PIB total.
    expect(
      metricasDeItems(items).some(
        (m) => m.kind === "indicador" && m.codigo === "pib" && m.dimensiones?.normalizacion === "per_capita",
      ),
    ).toBe(true);
  });

  it("todos los presets son items válidos y sin duplicados", () => {
    for (const p of inspectorPresets()) {
      expect(p.items.every(esInspectorItem)).toBe(true);
      expect(new Set(p.items.map(itemKey)).size).toBe(p.items.length);
    }
  });

  it("itemsDePreset devuelve copias: editar la selección no muta el preset", () => {
    const items = itemsDePreset("economia");
    items.pop();
    expect(itemsDePreset("economia").length).toBe(getPreset("economia").items.length);
    expect(items.length).toBe(getPreset("economia").items.length - 1);
  });

  it("un preset desconocido cae al de partida", () => {
    expect(getPreset("no-existe").id).toBe(PRESET_DEFECTO);
  });

  it("coincideConPreset detecta la selección editada", () => {
    const items = itemsDePreset("economia");
    expect(coincideConPreset(items, "economia")).toBe(true);
    expect(coincideConPreset(items.slice(1), "economia")).toBe(false);
    expect(coincideConPreset(items, "politica")).toBe(false);
  });
});

describe("inspectorFields/saneado de lo persistido", () => {
  it("descarta items corruptos, métricas desconocidas y duplicados, conservando el orden", () => {
    const saneado = sanearItems([
      { tipo: "campo", metrica: { kind: "censo" } },
      { tipo: "campo", metrica: { kind: "no_existe" } },
      { tipo: "relacion", relacion: "partidos" },
      { tipo: "relacion", relacion: "inventada" },
      { tipo: "campo", metrica: { kind: "censo" } },
      null,
      "basura",
      { tipo: "campo", metrica: { kind: "indicador", codigo: "poblacion" } },
    ]);
    expect(saneado?.map(itemKey)).toEqual([
      "campo:censo",
      "rel:partidos",
      "campo:indicador:poblacion:{}::",
    ]);
  });

  it("rechaza métricas con parámetros (el selector del Inspector no las produce)", () => {
    // `pct_votos` necesita sigla: no es un campo que el «+» pueda componer.
    expect(esInspectorItem({ tipo: "campo", metrica: { kind: "pct_votos", sigla: "PP" } })).toBe(false);
    expect(esInspectorItem({ tipo: "campo", metrica: { kind: "indicador" } })).toBe(false);
  });

  it("null cuando no hay nada persistido; [] cuando el usuario lo vació", () => {
    expect(sanearItems(undefined)).toBeNull();
    expect(sanearItems({})).toBeNull();
    expect(sanearItems([])).toEqual([]);
  });
});

describe("inspectorSlice", () => {
  it("arranca con los campos del preset de aterrizaje", () => {
    const s = makeInspector().get();
    expect(s.inspectorPresetId).toBe(PRESET_DEFECTO);
    expect(s.inspectorItems.map(itemKey)).toEqual(itemsDePreset(PRESET_DEFECTO).map(itemKey));
  });

  it("cambiar de preset carga sus campos", () => {
    const i = makeInspector();
    i.get().setInspectorPreset("economia");
    expect(i.get().inspectorPresetId).toBe("economia");
    expect(i.get().inspectorItems.map(itemKey)).toEqual(itemsDePreset("economia").map(itemKey));
    expect(i.get().inspectorEsPreset()).toBe(true);
  });

  it("añadir y quitar marcan la selección como editada; restaurar la devuelve al preset", () => {
    const i = makeInspector();
    const n = i.get().inspectorItems.length;

    i.get().addInspectorItem({ tipo: "campo", metrica: { kind: "indicador", codigo: "idh" } });
    expect(i.get().inspectorItems.length).toBe(n + 1);
    expect(i.get().inspectorEsPreset()).toBe(false);

    // Añadir lo mismo dos veces no duplica.
    i.get().addInspectorItem({ tipo: "campo", metrica: { kind: "indicador", codigo: "idh" } });
    expect(i.get().inspectorItems.length).toBe(n + 1);

    const primero = itemKey(i.get().inspectorItems[0]);
    i.get().removeInspectorItem(0);
    expect(i.get().inspectorItems.length).toBe(n);
    expect(i.get().inspectorItems.map(itemKey)).not.toContain(primero);

    i.get().resetInspectorItems();
    expect(i.get().inspectorEsPreset()).toBe(true);
    expect(i.get().inspectorItems.map(itemKey)).toEqual(itemsDePreset(PRESET_DEFECTO).map(itemKey));
  });

  it("un preset inexistente cae al de aterrizaje", () => {
    const i = makeInspector();
    i.get().setInspectorPreset("fantasma");
    expect(i.get().inspectorPresetId).toBe(PRESET_DEFECTO);
  });
});

describe("inspectorFields · la selección sigue al dominio", () => {
  const base = { presetGuardado: "elecciones", manual: false, esPreset: true };

  it("sin dominio que aporte la suya enseña la del núcleo sin que nadie pulse nada", () => {
    // El Inspector aterrizaba SIEMPRE en «Elecciones», así que con el PIB del FMI
    // activo enseñaba Escaños, Partidos y Mesas con su «Sin resultado electoral».
    expect(presetSegunDominio({ ...base, presetDominio: null })).toBe("economia");
    expect(presetSegunDominio({ ...base, presetDominio: undefined })).toBe(PRESET_DEFECTO);
  });

  it("con un dominio que aporta la suya, la suya", () => {
    expect(presetSegunDominio({ ...base, presetGuardado: "economia", presetDominio: "elecciones" })).toBe("elecciones");
    expect(presetSegunDominio({ ...base, presetGuardado: "economia", presetDominio: "otra" })).toBe("otra");
  });

  it("elegido a mano, manda el usuario aunque cambie el dato", () => {
    expect(presetSegunDominio({ ...base, manual: true, presetDominio: null })).toBe("elecciones");
  });

  it("una selección editada nunca se pisa", () => {
    expect(presetSegunDominio({ ...base, esPreset: false, presetDominio: null })).toBe("elecciones");
  });
});

describe("inspectorSlice · fijar el preset a mano", () => {
  it("arranca siguiendo al dominio y deja de hacerlo al elegir uno", () => {
    const i = makeInspector();
    expect(i.get().inspectorPresetManual).toBe(false);
    i.get().setInspectorPreset("economia");
    expect(i.get().inspectorPresetManual).toBe(true);
  });
});

describe("inspectorFields · huecos, relaciones de país y presets de vista (tarea 15)", () => {
  it("un hueco es un ítem válido solo si está en el catálogo", () => {
    expect(esInspectorItem({ tipo: "hueco", id: "religion" })).toBe(true);
    expect(esInspectorItem({ tipo: "hueco", id: "partido_gobernante" })).toBe(true);
    expect(esInspectorItem({ tipo: "hueco", id: "no-existe" })).toBe(false);
    expect(esInspectorItem({ tipo: "hueco" })).toBe(false);
    expect(esInspectorItem({ tipo: "hueco", id: "toString" })).toBe(false);
  });

  it("las relaciones de país son válidas; una inventada, no (tampoco las del prototipo)", () => {
    for (const r of ["gobierno", "ultima_eleccion", "pertenencias", "escanos"])
      expect(esInspectorItem({ tipo: "relacion", relacion: r }), r).toBe(true);
    for (const r of ["inventada", "toString", "constructor"])
      expect(esInspectorItem({ tipo: "relacion", relacion: r }), r).toBe(false);
  });

  it("el hueco tiene su propia clave y no se duplica al sanear", () => {
    expect(itemKey({ tipo: "hueco", id: "lengua" })).toBe("hueco:lengua");
    const out = sanearItems([
      { tipo: "hueco", id: "lengua" },
      { tipo: "hueco", id: "lengua" },
      { tipo: "hueco", id: "nada" },
    ]);
    expect(out).toEqual([{ tipo: "hueco", id: "lengua" }]);
  });

  it("los presets de siempre siguen siendo los mismos y los dos primeros (el del electoral, delante)", () => {
    expect(inspectorPresets().slice(0, 2).map((p) => p.id)).toEqual(["elecciones", "economia"]);
    expect(inspectorPresets().filter((p) => p.deVista).map((p) => p.id)).toEqual([
      "politica", "militar", "economica", "demografia", "otros", "general",
    ]);
  });

  it("los presets de vista sobreviven al saneado de lo persistido", () => {
    for (const p of inspectorPresets()) {
      expect(sanearItems(JSON.parse(JSON.stringify(p.items))), p.id).toEqual(p.items);
    }
  });

  it("un preset de vista se puede fijar a mano y sus ítems son una copia", () => {
    const i = makeInspector();
    i.get().setInspectorPreset("politica");
    expect(i.get().inspectorPresetId).toBe("politica");
    expect(i.get().inspectorItems).toEqual(itemsDePreset("politica"));
    expect(i.get().inspectorItems).not.toBe(getPreset("politica").items);
    expect(i.get().inspectorEsPreset()).toBe(true);
  });

  it("los huecos nombran la razón: ninguno está vacío", () => {
    for (const [id, h] of Object.entries(HUECOS)) {
      expect(h.label.length, id).toBeGreaterThan(0);
      expect(h.motivo.length, id).toBeGreaterThan(10);
    }
  });
});

// Las ediciones parten de la selección que se VE, no de la guardada (verificación de E12): en un
// store virgen lo guardado es la de partida («Economía y demografía») y, mirando una elección, se
// ve «Elecciones». Añadir o quitar sobre lo guardado tiraba escaños, partidos y mesas.
describe("inspectorSlice · editar parte de lo que se ve", () => {
  const INICIAL = useAppStore.getState();
  afterEach(() => useAppStore.setState(INICIAL, true));

  /** Store virgen en la provincia 28, mirando `metrica`; devuelve lo que enseña el Inspector. */
  function mirando(metrica: AppState["dato"]["metrica"]) {
    useAppStore.setState(INICIAL, true);
    useAppStore.setState({
      dato: { ...DATO_INICIAL, metrica },
      nivel: "provincia",
      selectedCodigo: "28",
      vistaUrlPendiente: false,
    });
    return renderHook(() => useInspectorVista());
  }
  const claves = (items: { tipo: string }[]) => items.map((it) => itemKey(it as never));
  const ELECCIONES = itemsDePreset("elecciones").map(itemKey);
  const ECONOMIA = itemsDePreset("economia").map(itemKey);

  it("mirando una elección, añadir Gobierno lo suma a «Elecciones» (escaños, partidos y mesas siguen)", () => {
    const { result } = mirando({ kind: "resultado" });
    expect(result.current.presetId).toBe("elecciones");
    expect(claves(result.current.items)).toEqual(ELECCIONES);
    act(() => useAppStore.getState().addInspectorItem({ tipo: "relacion", relacion: "gobierno" }));
    expect(claves(result.current.items)).toEqual([...ELECCIONES, "rel:gobierno"]);
    // El marcador es el de lo que se veía, editado: «Elecciones*».
    expect(result.current.presetId).toBe("elecciones");
    expect(result.current.esPreset).toBe(false);
    // Restaurar vuelve a «Elecciones», y sigue al dominio como antes de tocar nada.
    act(() => useAppStore.getState().resetInspectorItems());
    expect(claves(result.current.items)).toEqual(ELECCIONES);
    expect(result.current.esPreset).toBe(true);
    expect(useAppStore.getState().inspectorPresetManual).toBe(false);
  });

  it("mirando una elección, quitar el primero quita el censo de «Elecciones»", () => {
    const { result } = mirando({ kind: "resultado" });
    act(() => useAppStore.getState().removeInspectorItem(0));
    expect(claves(result.current.items)).toEqual(ELECCIONES.slice(1));
    expect(result.current.presetId).toBe("elecciones");
    expect(result.current.esPreset).toBe(false);
  });

  it("mirando un indicador, añadir Partidos lo suma a «Economía y demografía»", () => {
    const { result } = mirando({ kind: "indicador", codigo: "poblacion" });
    expect(result.current.presetId).toBe("economia");
    act(() => useAppStore.getState().addInspectorItem({ tipo: "relacion", relacion: "partidos" }));
    expect(claves(result.current.items)).toEqual([...ECONOMIA, "rel:partidos"]);
    expect(result.current.presetId).toBe("economia");
    expect(result.current.esPreset).toBe(false);
  });

  it("añadir lo que ya se ve no cambia nada", () => {
    const { result } = mirando({ kind: "resultado" });
    act(() => useAppStore.getState().addInspectorItem({ tipo: "relacion", relacion: "partidos" }));
    expect(claves(result.current.items)).toEqual(ELECCIONES);
    expect(result.current.esPreset).toBe(true);
  });
});
