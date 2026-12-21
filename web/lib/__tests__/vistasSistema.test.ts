// Las vistas de sistema y las selecciones del Inspector del núcleo como configuración (fase 2,
// E20; IND-21, IND-22, IND-23, UI-64): `lib/config/vistasSistema.json`, leído por
// `lib/core/vistasSistema.ts` y `inspectorFields.ts` y validado con el saneado de lo guardado.
// Lo que dicen las seis vistas (campos, huecos, URL) sigue en `vistas.test.ts`.

import { afterEach, describe, expect, it, vi } from "vitest";
import CONFIG from "@/lib/config/vistasSistema.json";
import {
  leerVistasSistema,
  vistaAterrizaje,
  vistaAterrizajeDe,
  vistaSistema,
  vistasDestacadas,
  vistasSistema,
} from "@/lib/core/vistasSistema";
import {
  PRESET_DEFECTO,
  inspectorPresets,
  itemKey,
  itemsDePreset,
  leerSeleccionesInspector,
  presetDefectoDe,
} from "@/lib/core/inspectorFields";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { destacadaPorId } from "@/lib/core/destacadas";
import { metaDatoDe, registrarMetaDato, vaciarMetaDato } from "@/lib/core/metaDato";
import fixtureMeta from "@/lib/__tests__/fixtures/metaDato.json";
import { CLAVES_CARGADAS } from "./_nivelesCargados";
import "@/lib/i18n/en/registro";

/** Los mensajes de `console.error` mientras corre `f`, sin ensuciar la salida. */
function errores(f: () => void): string[] {
  const espia = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    f();
    return espia.mock.calls.map((c) => String(c[0]));
  } finally {
    espia.mockRestore();
  }
}

/** Una vista válida del fichero, la política, sin sus marcas, con cambios. */
const vista = (cambios: Record<string, unknown>) => ({
  ...CONFIG.vistas[0],
  aterrizaje: false,
  destacada: false,
  ...cambios,
});

describe("el fichero de vistas de sistema", () => {
  it("trae las seis de fábrica, en su orden, y todas validan", () => {
    const e = errores(() => expect(leerVistasSistema(CONFIG).map((v) => v.paquete.id)).toEqual(CONFIG.vistas.map((v) => v.id)));
    expect(e).toEqual([]);
    expect(vistasSistema().map((v) => v.id)).toEqual(["politica", "militar", "economica", "demografia", "otros", "general"]);
  });

  it("el nivel y el ámbito de cada vista los nombra la jerarquía cargada (fase 3, C2a)", () => {
    // El saneado solo mira la forma del nivel (`Nivel` es una clave de dato); que exista lo dice
    // la jerarquía, y la de fábrica se contrasta aquí con la jerarquía grabada (`/api/ubicaciones`).
    for (const v of vistasSistema()) {
      expect(CLAVES_CARGADAS.has(v.nivel), v.id).toBe(true);
      for (const d of v.drillPath) expect(CLAVES_CARGADAS.has(d.nivel), `${v.id} ${d.nivel}`).toBe(true);
    }
  });

  it("el dato de cada vista: sin dato, un indicador o una expresión destacada del catálogo", () => {
    const pibPc = destacadaPorId("pib_pc")!;
    expect(Object.fromEntries(vistasSistema().map((v) => [v.id, [v.dato.metrica, v.dato.dimensiones]]))).toEqual({
      politica: [null, null],
      militar: [{ kind: "indicador", codigo: "gasto_militar_est" }, null],
      economica: [{ kind: "indicador", codigo: pibPc.indicador }, pibPc.dimensiones],
      demografia: [{ kind: "indicador", codigo: "poblacion" }, null],
      otros: [{ kind: "indicador", codigo: "co2" }, { normalizacion: "per_capita" }],
      general: [{ kind: "indicador", codigo: "poblacion" }, null],
    });
  });

  it("el aterrizaje es «Política»: sin dato, mapa político, por países (también en inglés)", () => {
    for (const locale of ["es", "en"] as const) {
      const v = vistaAterrizaje(locale);
      expect(v.id).toBe("politica");
      expect(v.dato).toEqual(DATO_INICIAL);
      expect(v.lens).toEqual({ kind: "politico" });
      expect(v.nivel).toBe("pais");
    }
  });

  it("las destacadas del onboarding son Política, Económica y Demografía, en ese orden (UI-64)", () => {
    expect(vistasDestacadas().map((v) => v.id)).toEqual(["politica", "economica", "demografia"]);
    expect(vistasDestacadas("en").map((v) => v.id)).toEqual(["politica", "economica", "demografia"]);
    expect(vistasDestacadas()[1]).toBe(vistaSistema("economica"));
  });

  it("la selección de partida del Inspector es la marcada «defecto» (IND-21)", () => {
    const marcada = (CONFIG.seleccionesInspector as { id: string; defecto?: boolean }[]).find((p) => p.defecto);
    expect(PRESET_DEFECTO).toBe(marcada?.id);
    expect(inspectorPresets().some((p) => p.id === PRESET_DEFECTO)).toBe(true);
  });

  it("las selecciones del fichero son las del núcleo, en su orden, y todas sus entradas valen (IND-22)", () => {
    const e = errores(() =>
      expect(leerSeleccionesInspector(CONFIG).map((p) => p.id)).toEqual(CONFIG.seleccionesInspector.map((p) => p.id)),
    );
    expect(e).toEqual([]);
    const nucleo = inspectorPresets().slice(-CONFIG.seleccionesInspector.length);
    expect(nucleo.map((p) => p.id)).toEqual(CONFIG.seleccionesInspector.map((p) => p.id));
  });
});

describe("la lente y el nivel de partida del store salen de la vista de aterrizaje", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/config/vistasSistema.json");
    vi.resetModules();
  });

  it("con el fichero de hoy, «Política»: el mundo por países con el mapa político", async () => {
    const { createViewSlice } = await import("@/lib/store/viewSlice");
    const slice = createViewSlice(() => {}, (() => ({})) as never, {} as never);
    expect(slice.lens).toEqual(vistaAterrizaje().lens);
    expect(slice.nivel).toBe(vistaAterrizaje().nivel);
  });

  it("si el fichero cambia de aterrizaje, el store abre en el nuevo", async () => {
    vi.resetModules();
    vi.doMock("@/lib/config/vistasSistema.json", () => ({
      default: { ...CONFIG, vistas: [vista({ id: "por-comunidades", aterrizaje: true, nivel: "ccaa" })] },
    }));
    const { createViewSlice } = await import("@/lib/store/viewSlice");
    const slice = createViewSlice(() => {}, (() => ({})) as never, {} as never);
    expect(slice.nivel).toBe("ccaa");
    expect(slice.lens).toEqual({ kind: "politico" });
  });
});

describe("una vista que no valida se descarta con un error", () => {
  it("lo que el saneado de las vistas guardadas cambiaría no se abre distinto: se descarta", () => {
    let leidas: ReturnType<typeof leerVistasSistema> = [];
    const e = errores(() => {
      leidas = leerVistasSistema({
        vistas: [
          vista({ id: "buena" }),
          vista({ id: "lente-rara", lens: { kind: "inventada" } }),
          vista({ id: "nivel-raro", nivel: "planeta tierra" }),
          vista({ id: "preset-raro", inspector: { presetId: "no-existe" } }),
          vista({ id: "panel-raro", panel: "nada" }),
          vista({ id: "clave-rara", nivell: "pais" }),
          vista({ id: "metrica-rara", dato: { metrica: { kind: "inventada" } } }),
          vista({ id: "dato-raro", dato: 5 }),
          vista({ id: "sin-texto", claveNombre: "nucleo.vistas.noExiste.nombre" }),
          vista({ id: "buena", nivel: "ccaa" }),
          vista({ id: "" }),
          7,
        ],
      });
    });
    expect(leidas.map((v) => v.paquete.id)).toEqual(["buena"]);
    expect(leidas[0].paquete.nivel).toBe("pais");
    for (const id of ["lente-rara", "nivel-raro", "preset-raro", "panel-raro", "clave-rara", "metrica-rara", "dato-raro", "sin-texto"]) {
      expect(e.filter((m) => m.includes(`«${id}»`)), id).toHaveLength(1);
    }
    expect(e.filter((m) => m.includes("«buena»"))).toEqual([expect.stringMatching(/id repetido/)]);
    expect(e.filter((m) => m.includes("«?»"))).toHaveLength(2);
    expect(e).toHaveLength(11);
    // El motivo nombra lo que cambia.
    expect(e.find((m) => m.includes("«nivel-raro»"))).toMatch(/«nivel»/);
    expect(e.find((m) => m.includes("«clave-rara»"))).toMatch(/«nivell»/);
  });

  it("una destacada que el catálogo no tiene deja la vista sin dato, sin error", () => {
    let leidas: ReturnType<typeof leerVistasSistema> = [];
    const e = errores(() => {
      leidas = leerVistasSistema({ vistas: [vista({ id: "x", dato: { destacada: "no_existe" } })] });
    });
    expect(e).toEqual([]);
    expect(leidas[0].paquete.dato).toEqual(DATO_INICIAL);
  });

  it("un fichero sin lista de vistas no tiene vistas, y sin aterrizaje válido se abre la vista vacía", () => {
    expect(errores(() => expect(leerVistasSistema({})).toEqual([]))).toHaveLength(1);
    let aterrizaje = vistaAterrizaje();
    const e = errores(() => {
      aterrizaje = vistaAterrizajeDe(
        leerVistasSistema({ vistas: [vista({ id: "x", aterrizaje: true, nivel: "planeta tierra" }), vista({ id: "y" })] }),
      );
    });
    expect(e).toHaveLength(2);
    expect(e[1]).toMatch(/aterrizaje/);
    expect([aterrizaje.dato, aterrizaje.lens, aterrizaje.nivel]).toEqual([DATO_INICIAL, { kind: "politico" }, "pais"]);
  });

  it("con dos aterrizajes manda el primero, y se avisa", () => {
    let id = "";
    const e = errores(() => {
      id = vistaAterrizajeDe(
        leerVistasSistema({ vistas: [vista({ id: "a", aterrizaje: true }), vista({ id: "b", aterrizaje: true })] }),
      ).id;
    });
    expect(id).toBe("a");
    expect(e).toEqual([expect.stringMatching(/varias vistas marcadas «aterrizaje»/)]);
  });
});

describe("una selección del Inspector o un ítem que no valen se descartan con un error", () => {
  const textos = {
    claveLabel: "nucleo.inspector.preset.economia.label",
    claveDescripcion: "nucleo.inspector.preset.economia.descripcion",
  };

  it("con el saneado de lo persistido; una destacada ausente no sale, sin error", () => {
    let leidas: ReturnType<typeof leerSeleccionesInspector> = [];
    const e = errores(() => {
      leidas = leerSeleccionesInspector({
        seleccionesInspector: [
          {
            id: "buena",
            ...textos,
            items: [
              { tipo: "campo", metrica: { kind: "indicador", codigo: "poblacion" } },
              { tipo: "campo", metrica: { kind: "inventada" } },
              { tipo: "hueco", id: "nada" },
              { tipo: "destacada", id: "no_existe" },
              { tipo: "destacada", id: "pib_pc" },
              { tipo: "relacion", relacion: "inferiores" },
            ],
          },
          { id: "sin-items", ...textos },
          { id: "sin-texto", ...textos, claveLabel: "no.existe", items: [] },
          { id: "buena", ...textos, items: [] },
          "nada",
        ],
      });
    });
    expect(leidas.map((p) => p.id)).toEqual(["buena"]);
    const pibPc = destacadaPorId("pib_pc")!;
    expect(leidas[0].items.map(itemKey)).toEqual([
      itemKey({ tipo: "campo", metrica: { kind: "indicador", codigo: "poblacion" } }),
      itemKey({ tipo: "campo", metrica: { kind: "indicador", codigo: pibPc.indicador, dimensiones: pibPc.dimensiones } }),
      "rel:inferiores",
    ]);
    expect(leidas[0].deVista).toBeUndefined();
    expect(e).toHaveLength(6);
    for (const id of ["sin-items", "sin-texto"]) expect(e.filter((m) => m.includes(`«${id}»`)), id).toHaveLength(1);
  });
});

describe("las destacadas que llegan después (el bloque de metadatos del dato)", () => {
  afterEach(() => registrarMetaDato(metaDatoDe(fixtureMeta)!));

  it("sin ellas, Económica abre sin dato y sin sus atajos; al llegar, las tablas se rehacen", () => {
    vaciarMetaDato();
    expect(vistaSistema("economica")!.dato).toEqual(DATO_INICIAL);
    const sinAtajos = itemsDePreset("economica").length;
    registrarMetaDato(metaDatoDe(fixtureMeta)!);
    expect(vistaSistema("economica")!.dato.metrica).toEqual({ kind: "indicador", codigo: "pib" });
    expect(itemsDePreset("economica").length).toBe(sinAtajos + 2);
  });
});

describe("un fichero roto no tumba el arranque", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/config/vistasSistema.json");
    vi.resetModules();
  });

  /** El fichero de hoy con la selección de partida («economia») cambiada. */
  const conEconomia = (cambio: Record<string, unknown>) => ({
    ...CONFIG,
    seleccionesInspector: CONFIG.seleccionesInspector.map((p) => (p.id === "economia" ? { ...p, ...cambio } : p)),
  });

  it("la de partida es la marcada «defecto» entre las que valen; si no vale, la primera que vale", () => {
    expect(errores(() => expect(presetDefectoDe(CONFIG)).toBe("economia"))).toEqual([]);
    let id = "";
    const e = errores(() => {
      id = presetDefectoDe(conEconomia({ claveLabel: "no.existe" }));
    });
    expect(id).toBe("politica");
    expect(e).toEqual([expect.stringMatching(/«politica»/)]);
    expect(errores(() => expect(presetDefectoDe(null)).toBe(""))).toHaveLength(1);
  });

  it.each([
    ["la selección «defecto» con una clave que no existe", conEconomia({ claveLabel: "no.existe" }), "politica"],
    ["la selección «defecto» con «items» mal formado", conEconomia({ items: "x" }), "politica"],
    ["sin selecciones", { vistas: CONFIG.vistas }, ""],
    ["{vistas: []}", { vistas: [] }, ""],
    ["null", null, ""],
  ])("%s: el store arranca, por países y con el mapa político", async (_caso, config, defecto) => {
    vi.resetModules();
    vi.doMock("@/lib/config/vistasSistema.json", () => ({ default: config }));
    const espia = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { useAppStore } = await import("@/lib/store");
      const campos = await import("@/lib/core/inspectorFields");
      expect(campos.PRESET_DEFECTO).toBe(defecto);
      const s = useAppStore.getState();
      expect(s.inspectorPresetId).toBe(defecto);
      expect(Array.isArray(s.inspectorItems)).toBe(true);
      expect([s.lens, s.nivel]).toEqual([{ kind: "politico" }, "pais"]);
      expect(Array.isArray(campos.getPreset("no-existe").items)).toBe(true);
      expect(espia).toHaveBeenCalled();
    } finally {
      espia.mockRestore();
    }
  });
});
