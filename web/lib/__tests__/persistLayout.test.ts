import { beforeEach, describe, it, expect } from "vitest";
import { DESCARTADOS_V9, VERSION_LAYOUT, migrarLayout } from "@/lib/store/migraciones";
import { useAppStore } from "@/lib/store";
import { pausarPersistencia, reanudarPersistencia } from "@/lib/store/persistencia";
import { itemsDePreset, PRESET_DEFECTO, RELACION_INFERIORES } from "@/lib/core/inspectorFields";

/**
 * La cadena de migraciones del layout persistido. Lo que se prueba aquí no es cada
 * paso por separado sino que se ENCADENAN: la primera versión de esta función hacía
 * `return` en la primera rama que tocaba y un navegador viejo se saltaba el resto.
 */
describe("migrarLayout", () => {
  const v2 = {
    zones: { izquierda: ["inspector"] },
    floats: [{ id: "tabla" }],
    wbSeccion: "query",
    wbDockTab: "reparto",
    wbDockOpen: true,
    wbDrawerTab: "series",
    wbDrawerOpen: true,
    onboardingDismissed: true,
    clasificaciones: [{ id: "x", fuente: "usuario" }],
  };

  it("desde v2 pasa por TODAS las migraciones, no solo por la primera", () => {
    const r = migrarLayout(v2, 2) as Record<string, unknown>;
    // v3: el shell de docks/flotantes ya no existe.
    expect(r).not.toHaveProperty("zones");
    expect(r).not.toHaveProperty("floats");
    // v5 + v6: el chrome que decide qué tapa el lienzo se repone una vez.
    expect(r).not.toHaveProperty("wbDrawerOpen");
    expect(r).not.toHaveProperty("wbDockOpen");
    expect(r).not.toHaveProperty("wbSeccion");
    // v7: inspector y cajón se funden en el panel de datos; v9: su pestaña se descarta.
    expect(r).not.toHaveProperty("wbDockTab");
    expect(r).not.toHaveProperty("wbDrawerTab");
    expect(r).not.toHaveProperty("wbPanelTab");
    // Lo que el usuario eligió y no estorba, se conserva.
    expect(r.onboardingDismissed).toBe(true);
    expect(r.clasificaciones).toEqual(v2.clasificaciones);
  });

  it("desde v5 solo repone lo de v6 (sección plegada y tarjeta cerrada)", () => {
    const r = migrarLayout({ ...v2, zones: undefined }, 5) as Record<string, unknown>;
    expect(r).not.toHaveProperty("wbSeccion");
    expect(r).not.toHaveProperty("wbDockOpen");
    // Lo que sí se conserva de v5: el onboarding y las clasificaciones.
    expect(r.onboardingDismissed).toBe(true);
    expect(r.clasificaciones).toEqual(v2.clasificaciones);
  });

  it("desde v6 descarta las pestañas del inspector y del cajón (la del panel arranca por defecto)", () => {
    const v6 = { wbDockTab: "pactos", wbDrawerTab: "scatter", wbDrawerAlto: 400 };
    const desplegado = migrarLayout({ ...v6, wbDrawerOpen: true }, 6) as Record<string, unknown>;
    const plegado = migrarLayout({ ...v6, wbDrawerOpen: false }, 6) as Record<string, unknown>;
    for (const r of [desplegado, plegado]) {
      expect(r).not.toHaveProperty("wbPanelTab");
      for (const viejo of ["wbDockTab", "wbDrawerTab", "wbDrawerOpen", "wbDrawerAlto"]) {
        expect(r).not.toHaveProperty(viejo);
      }
      // Sin vista persistida: arranca en mapa + datos (valor por defecto del slice).
      expect(r).not.toHaveProperty("wbVista");
    }
  });

  it("desde v7, la sección «Funcionalidades» abierta pasa a Grupos (rail de cinco)", () => {
    const v7 = { wbSeccion: "funcionalidades", wbVista: "dividida", wbPanelTab: "tabla" };
    const r = migrarLayout(v7, 7) as Record<string, unknown>;
    expect(r.wbSeccion).toBe("comparacion");
    // La vista del lienzo no se toca; la pestaña la descarta la v9.
    expect(r.wbVista).toBe("dividida");
    expect(r).not.toHaveProperty("wbPanelTab");
  });

  it("desde v7, cualquier otra sección (o el sidebar plegado) se conserva", () => {
    for (const seccion of ["datos", "query", "comparacion", "clasificador", "escenarios", null]) {
      const r = migrarLayout({ wbSeccion: seccion }, 7) as Record<string, unknown>;
      expect(r.wbSeccion, String(seccion)).toBe(seccion);
    }
    expect(migrarLayout({}, 7)).not.toHaveProperty("wbSeccion");
  });

  /** Un navegador de la v8 con todo lo que la app persiste. */
  const v8 = {
    dato: { metrica: null, variante: null, dimensiones: null, periodo: null, dataset: null, vintage: { modo: "vigente" } },
    datosSeleccion: [{ metrica: { kind: "pct_votos", sigla: "PP" } }],
    datoEnMapa: 0,
    inspectorPresetId: "elecciones",
    inspectorPresetManual: true,
    inspectorItems: [{ tipo: "campo", campo: "votos" }],
    wbPanelTab: "pactos",
    wbSeccion: "datos",
    wbVista: "dividida",
    wbPanelAncho: 520,
    formulas: [{ id: "fx1" }],
    clasificaciones: [{ id: "x", fuente: "usuario" }],
    activeClasificacionId: "x",
    clasificacionesDato: [{ id: "c1" }],
    clasificacionDatoActivaId: "c1",
    onboardingDismissed: true,
    autocompletar: false,
    fusiones: [{ id: "f1" }],
    reasignaciones: [{ id: "r1" }],
    virtuales: [{ id: "v1" }],
    gruposVisibles: false,
    gruposEstilo: "frontera",
    fronterasSuperiores: false,
    fusionesVisibles: false,
    mapaBase: { carreteras: false },
    mapaBaseHist: { ciudades: true },
  };

  it("desde v8 (E19) descarta el dato, su selección, el Inspector y la pestaña, y conserva el resto", () => {
    const r = migrarLayout(v8, 8) as Record<string, unknown>;
    for (const campo of DESCARTADOS_V9) expect(r, campo).not.toHaveProperty(campo);
    expect(DESCARTADOS_V9).toEqual([
      "dato", "datosSeleccion", "datoEnMapa", "inspectorPresetId", "inspectorPresetManual", "inspectorItems", "wbPanelTab",
    ]);
    const resto: Record<string, unknown> = { ...v8 };
    for (const campo of DESCARTADOS_V9) delete resto[campo];
    expect(r).toEqual(resto);
  });

  it("en la v9 no se descarta nada", () => {
    expect(migrarLayout(v8, 9)).toEqual(v8);
  });

  it("de la v9 a la v10 (P8a2) se lee tal cual: el resultado de la v9 ya es la medida completa", () => {
    expect(VERSION_LAYOUT).toBe(10);
    const v9 = {
      ...v8,
      dato: { ...v8.dato, metrica: { kind: "resultado" } },
      datosSeleccion: [{ metrica: { kind: "resultado" } }, { metrica: { kind: "pct_votos", sigla: "PP" } }],
    };
    expect(migrarLayout(v9, 9)).toEqual(v9);
    // Vuelta atrás: un build de la v9 lee un layout de la v10 sin migrar nada (sus pasos son `version < N`).
    expect(migrarLayout(v9, 10)).toEqual(v9);
  });

  it("en la versión actual no cambia nada", () => {
    const actual = { wbSeccion: "datos", wbVista: "datos", wbPanelTab: "pactos" };
    expect(migrarLayout(actual, VERSION_LAYOUT)).toEqual(actual);
  });

  it("un estado que no es un objeto se devuelve tal cual", () => {
    expect(migrarLayout(null, 2)).toBeNull();
    expect(migrarLayout("roto", 2)).toBe("roto");
  });

  it("no muta el objeto persistido que recibe", () => {
    const entrada = { ...v2 };
    migrarLayout(entrada, 2);
    expect(entrada.zones).toBeDefined();
    expect(entrada.wbSeccion).toBe("query");
  });
});

/**
 * La v9 de punta a punta (generalización, fase 2, E19): un navegador de la v8 arranca con el
 * dato, el Inspector y la pestaña de una sesión nueva, y con sus muebles y su análisis.
 */
describe("un navegador de la v8 al rehidratar", () => {
  const CLAVE = "datamaps-layout";

  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({ gruposEstilo: "relleno", fronterasSuperiores: true, wbVista: "mapa" });
  });

  it("vuelve al dato inicial y al Inspector y la pestaña por defecto, y conserva lo demás", async () => {
    const { dato, wbPanelTab } = useAppStore.getState();
    localStorage.setItem(
      CLAVE,
      JSON.stringify({
        version: 8,
        state: {
          dato: { ...dato, metrica: { kind: "indicador", codigo: "poblacion" }, periodo: "2020" },
          datosSeleccion: [{ ...dato, metrica: { kind: "indicador", codigo: "poblacion" } }],
          datoEnMapa: 0,
          inspectorPresetId: "economia",
          inspectorPresetManual: true,
          inspectorItems: [],
          wbPanelTab: "tabla",
          wbVista: "dividida",
          gruposEstilo: "frontera",
          fronterasSuperiores: false,
        },
      }),
    );
    await Promise.resolve(useAppStore.persist.rehydrate());
    const s = useAppStore.getState();
    expect(s.dato).toEqual(dato);
    expect([s.inspectorPresetId, s.inspectorPresetManual, s.inspectorItems]).toEqual([
      PRESET_DEFECTO,
      false,
      itemsDePreset(PRESET_DEFECTO),
    ]);
    expect(s.wbPanelTab).toBe(wbPanelTab);
    expect([s.wbVista, s.gruposEstilo, s.fronterasSuperiores]).toEqual(["dividida", "frontera", false]);
  });

  it("un navegador de la v9 mirando el resultado lo abre igual en la v10 (se traduce, no se descarta)", async () => {
    const { dato } = useAppStore.getState();
    const state = {
      dato: { ...dato, metrica: { kind: "resultado" } },
      datosSeleccion: [{ ...dato, metrica: { kind: "resultado" } }, { ...dato, metrica: { kind: "pct_votos", sigla: "PP" } }],
      datoEnMapa: 0,
      inspectorPresetId: "elecciones",
      inspectorPresetManual: true,
      inspectorItems: sinInferiores(),
      wbPanelTab: "tabla",
    };
    const leer = async (version: number) => {
      localStorage.setItem(CLAVE, JSON.stringify({ version, state }));
      await Promise.resolve(useAppStore.persist.rehydrate());
      const s = useAppStore.getState();
      return JSON.parse(JSON.stringify([s.dato, s.datosSeleccion, s.datoEnMapa, s.lens, s.inspectorPresetId, s.inspectorPresetManual, s.inspectorItems, s.wbPanelTab]));
    };
    const enV9 = await leer(9);
    expect(enV9[0].metrica).toEqual({ kind: "resultado" });
    expect(enV9[6]).toEqual(sinInferiores());
    expect(await leer(VERSION_LAYOUT)).toEqual(enV9);
  });

  /**
   * La selección del Inspector de antes de que existieran las «Ubicaciones inferiores» (el preset
   * sin ellas) se actualizaba en `merge` al preset de hoy. La v9 la descarta antes de llegar ahí,
   * y la de un navegador de la v9 ya la eligió el usuario con las secciones de hoy: si quitó el
   * desglose, no se le vuelve a poner al recargar (fase 2, E21).
   */
  const sinInferiores = () =>
    itemsDePreset(PRESET_DEFECTO).filter((it) => !(it.tipo === "relacion" && it.relacion === RELACION_INFERIORES));

  it("la selección del Inspector de antes del desglose la descarta la v9: arranca con el preset de hoy", async () => {
    expect(sinInferiores().length).toBe(itemsDePreset(PRESET_DEFECTO).length - 1);
    localStorage.setItem(
      CLAVE,
      JSON.stringify({ version: 8, state: { inspectorPresetId: PRESET_DEFECTO, inspectorItems: sinInferiores() } }),
    );
    await Promise.resolve(useAppStore.persist.rehydrate());
    expect(useAppStore.getState().inspectorItems).toEqual(itemsDePreset(PRESET_DEFECTO));
  });

  it("en la v9, una selección sin el desglose es del usuario y se respeta al recargar", async () => {
    localStorage.setItem(
      CLAVE,
      JSON.stringify({
        version: VERSION_LAYOUT,
        state: { inspectorPresetId: PRESET_DEFECTO, inspectorPresetManual: true, inspectorItems: sinInferiores() },
      }),
    );
    await Promise.resolve(useAppStore.persist.rehydrate());
    expect(useAppStore.getState().inspectorItems).toEqual(sinInferiores());
  });
});

/**
 * La sección abierta, de punta a punta: lo que el navegador guardó con la versión de antes
 * pasa por `migrate` y por `merge` al rehidratar.
 */
describe("sección del sidebar al rehidratar", () => {
  const CLAVE = "datamaps-layout";

  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({ wbSeccion: null, wbAncla: null });
  });

  it("un layout v7 con «Funcionalidades» abierta arranca en Grupos", async () => {
    localStorage.setItem(CLAVE, JSON.stringify({ version: 7, state: { wbSeccion: "funcionalidades" } }));
    await Promise.resolve(useAppStore.persist.rehydrate());
    expect(useAppStore.getState().wbSeccion).toBe("comparacion");
  });

  it("un id que ya no es sección, aunque venga con la versión actual, no se cuela", async () => {
    useAppStore.setState({ wbSeccion: "datos" });
    localStorage.setItem(
      CLAVE,
      JSON.stringify({ version: VERSION_LAYOUT, state: { wbSeccion: "funcionalidades" } }),
    );
    await Promise.resolve(useAppStore.persist.rehydrate());
    expect(useAppStore.getState().wbSeccion).toBe("datos");
  });

  it("el ancla de un salto no se persiste: es la respuesta a un clic", () => {
    const { partialize } = useAppStore.persist.getOptions();
    useAppStore.getState().setWbSeccion("comparacion", "unidades");
    const guardado = partialize!(useAppStore.getState()) as Record<string, unknown>;
    expect(guardado.wbSeccion).toBe("comparacion");
    expect(guardado).not.toHaveProperty("wbAncla");
  });
});

/**
 * `merge` del store: lo que el navegador devuelve de `datamaps-layout` es de fiar solo
 * hasta cierto punto (otra versión de la app, una edición a mano, una escritura a medias).
 * Las reasignaciones y las virtuales se filtran con sus guards, como las fusiones.
 */
describe("merge del layout: reasignaciones y virtuales", () => {
  const CLAVE = "datamaps-layout";
  const BUENA = {
    id: "r1",
    hijo: { nivel: "provincia", codigo: "09" },
    padre: { nivel: "ccaa", codigo: "17" },
    desde: 2015,
    hasta: null,
  };
  const VIRTUAL = {
    id: "v1",
    nivel: "ccaa",
    label: "León",
    color: "#14b8a6",
    padre: { nivel: "pais", codigo: "ES" },
  };

  async function rehidratar(state: Record<string, unknown>) {
    localStorage.setItem(CLAVE, JSON.stringify({ version: VERSION_LAYOUT, state }));
    await Promise.resolve(useAppStore.persist.rehydrate());
  }

  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({ reasignaciones: [], virtuales: [] });
  });

  it("conserva las buenas y descarta la basura sin tirar el resto", async () => {
    await rehidratar({
      reasignaciones: [
        BUENA,
        { ...BUENA, id: "alReves", desde: 2020, hasta: 2010 },
        { id: "sinPadre", hijo: BUENA.hijo },
        "basura",
        null,
      ],
      virtuales: [VIRTUAL, { ...VIRTUAL, id: "sinColor", color: undefined }, 7],
    });
    expect(useAppStore.getState().reasignaciones.map((r) => r.id)).toEqual(["r1"]);
    expect(useAppStore.getState().virtuales.map((v) => v.id)).toEqual(["v1"]);
  });

  it("si el campo no es una lista, se queda lo que había en memoria", async () => {
    useAppStore.setState({ reasignaciones: [{ ...BUENA, id: "enMemoria" }] });
    await rehidratar({ reasignaciones: "roto", virtuales: { no: "lista" } });
    expect(useAppStore.getState().reasignaciones.map((r) => r.id)).toEqual(["enMemoria"]);
    expect(useAppStore.getState().virtuales).toEqual([]);
  });
});

/**
 * `fronterasSuperiores` (la frontera gruesa del nivel superior) es mueble, no pregunta:
 * persiste en el layout del navegador, con defecto encendido, y NO viaja en el escenario.
 */
describe("fronterasSuperiores en el layout", () => {
  const CLAVE = "datamaps-layout";

  async function rehidratar(state: Record<string, unknown>) {
    localStorage.setItem(CLAVE, JSON.stringify({ version: VERSION_LAYOUT, state }));
    await Promise.resolve(useAppStore.persist.rehydrate());
  }

  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({ fronterasSuperiores: true });
  });

  it("está encendida por defecto", () => {
    expect(useAppStore.getState().fronterasSuperiores).toBe(true);
  });

  it("se guarda en el layout al cambiarla, sin subir la versión", () => {
    // El almacén arranca en pausa (ver `persistencia.ts`): sin reanudar no escribe.
    reanudarPersistencia();
    try {
      useAppStore.getState().setFronterasSuperiores(false);
    } finally {
      pausarPersistencia();
    }
    const guardado = JSON.parse(localStorage.getItem(CLAVE) ?? "{}");
    expect(guardado.state.fronterasSuperiores).toBe(false);
    expect(guardado.version).toBe(VERSION_LAYOUT);
  });

  it("se restaura al rehidratar", async () => {
    await rehidratar({ fronterasSuperiores: false });
    expect(useAppStore.getState().fronterasSuperiores).toBe(false);
  });

  it("un layout anterior (sin el campo) o corrupto deja lo que había", async () => {
    await rehidratar({});
    expect(useAppStore.getState().fronterasSuperiores).toBe(true);
    useAppStore.setState({ fronterasSuperiores: false });
    await rehidratar({ fronterasSuperiores: "no" });
    expect(useAppStore.getState().fronterasSuperiores).toBe(false);
  });
});

/**
 * `marcaDerivados` (Normal / Suave de la trama de reconstruido) se retiró con la trama. Un
 * layout guardado antes lo trae: carga igual, el campo no entra en el estado y la siguiente
 * escritura ya no lo lleva. Sin subir `VERSION_LAYOUT`: `merge` solo copia lo que conoce.
 */
describe("un layout guardado con `marcaDerivados` (retirado)", () => {
  const CLAVE = "datamaps-layout";

  async function rehidratar(version: number, state: Record<string, unknown>) {
    localStorage.setItem(CLAVE, JSON.stringify({ version, state }));
    await Promise.resolve(useAppStore.persist.rehydrate());
  }

  const { wbSeccion } = useAppStore.getState();
  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({ gruposEstilo: "relleno", wbSeccion });
  });

  it("carga sin error, conserva lo demás y no mete el campo en el estado", async () => {
    await rehidratar(VERSION_LAYOUT, { marcaDerivados: "suave", gruposEstilo: "frontera" });
    expect(useAppStore.getState().gruposEstilo).toBe("frontera");
    expect(useAppStore.getState()).not.toHaveProperty("marcaDerivados");
    expect(useAppStore.getState()).not.toHaveProperty("setMarcaDerivados");
  });

  it("desde una versión anterior pasa por las migraciones igual", async () => {
    await rehidratar(7, { marcaDerivados: "normal", wbSeccion: "funcionalidades", gruposEstilo: "frontera" });
    expect(useAppStore.getState().wbSeccion).toBe("comparacion");
    expect(useAppStore.getState().gruposEstilo).toBe("frontera");
    expect(useAppStore.getState()).not.toHaveProperty("marcaDerivados");
  });

  it("la siguiente escritura del layout ya no lo lleva", async () => {
    await rehidratar(VERSION_LAYOUT, { marcaDerivados: "suave" });
    reanudarPersistencia();
    try {
      useAppStore.getState().setGruposEstilo("frontera");
    } finally {
      pausarPersistencia();
    }
    const guardado = JSON.parse(localStorage.getItem(CLAVE) ?? "{}");
    expect(guardado.state.gruposEstilo).toBe("frontera");
    expect(guardado.state).not.toHaveProperty("marcaDerivados");
    expect(guardado.version).toBe(VERSION_LAYOUT);
  });
});

/**
 * `mapaBase` / `mapaBaseHist` (qué se ve del mapa de fondo hoy y con la cartografía
 * histórica) son mueble, no pregunta: persisten en el layout, sin subir la versión.
 */
describe("mapa base en el layout", () => {
  const CLAVE = "datamaps-layout";

  async function rehidratar(state: Record<string, unknown>) {
    localStorage.setItem(CLAVE, JSON.stringify({ version: VERSION_LAYOUT, state }));
    await Promise.resolve(useAppStore.persist.rehydrate());
  }

  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({
      fuenteFronteras: null,
      mapaBase: { fronteras: true, ciudades: true, carreteras: true },
      mapaBaseHist: { fronteras: false, ciudades: false, carreteras: false },
    });
  });

  it("se guarda al cambiarlo, sin subir la versión", () => {
    reanudarPersistencia();
    try {
      useAppStore.getState().setCapasBase({ carreteras: false });
    } finally {
      pausarPersistencia();
    }
    const guardado = JSON.parse(localStorage.getItem(CLAVE) ?? "{}");
    expect(guardado.state.mapaBase).toEqual({ fronteras: true, ciudades: true, carreteras: false });
    expect(guardado.state.mapaBaseHist).toEqual({ fronteras: false, ciudades: false, carreteras: false });
    expect(guardado.version).toBe(VERSION_LAYOUT);
  });

  it("se restaura al rehidratar, y lo que falta o está roto toma lo que había", async () => {
    await rehidratar({ mapaBase: { fronteras: false }, mapaBaseHist: "roto" });
    expect(useAppStore.getState().mapaBase).toEqual({ fronteras: false, ciudades: true, carreteras: true });
    expect(useAppStore.getState().mapaBaseHist).toEqual({ fronteras: false, ciudades: false, carreteras: false });
  });
});
