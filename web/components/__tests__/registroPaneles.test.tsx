/**
 * El registro de paneles (generalización, fase 2, E11; UI-01, UI-03, UI-52, ELL-32): el rail y
 * las pestañas se componen con los paneles del núcleo más los que aportan los dominios
 * encendidos (`InterfazDominio.paneles`), cada uno con su zona y su orden. Con todo encendido son
 * los de antes en cada dominio (mismo orden, mismos títulos), salvo la Dispersión, que es del
 * núcleo y se ve también con un indicador y sin dato. Con el electoral apagado (la variable, como
 * en producción) no hay paneles electorales ni «Bloques», ni rellena ningún hueco (E14).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  PANEL_REGISTRY,
  componerPaneles,
  hayEjesDispersion,
  panelesVisibles,
  tituloDe,
  type PanelMeta,
} from "@/components/panels/registry";
import {
  PESTANAS_ANALISIS,
  PESTANAS_UBICACION_NUCLEO,
  esPestanaRegistrada,
} from "@/components/workbench/disposicion";
import { REGISTRO, TODOS, crearRegistro } from "@/lib/dominios/registro";
import { INTERFACES, INTERFAZ, crearInterfaz } from "@/lib/dominios/interfaz";
import { interfazElectoral } from "@/lib/dominios/electoral/ui";
import { manifiestoElectoral } from "@/lib/dominios/electoral/manifiesto";
import { manifiestoHistorico } from "@/lib/dominios/historico/manifiesto";
import type { HuecoPanel, ZonaPanel } from "@/lib/dominios/tipos";

const ELECTORAL = manifiestoElectoral.id;
const HISTORICO = manifiestoHistorico.id;
const ZONAS: readonly ZonaPanel[] = ["rail", "ubicacion", "analisis"];
/** Los huecos de los paneles del núcleo (`HuecosDominio`). */
const HUECOS: readonly HuecoPanel[] = ["gestor", "escenarios", "grupos", "clasificar", "series", "fichaDato"];

/** Los ids de una zona, en su orden, mirando el dominio `activo`. */
const ids = (zona: ZonaPanel, activo: string | null, registro = PANEL_REGISTRY) =>
  panelesVisibles(registro, zona, activo).map((p) => p.id);

describe("registro de paneles · lo que declara cada uno", () => {
  it("cada panel declara su id, su zona, su orden y de quién es (el núcleo o un dominio registrado)", () => {
    for (const [id, meta] of Object.entries(PANEL_REGISTRY)) {
      expect(meta.id, id).toBe(id);
      expect(ZONAS, id).toContain(meta.zona);
      expect(Number.isFinite(meta.orden), id).toBe(true);
      if (meta.dominio !== null) expect(REGISTRO.encendido(meta.dominio), id).toBe(true);
    }
  });

  it("Reparto, Pactos y Editar (votos y escaños) los aporta el dominio electoral, y son pestañas de la ubicación", () => {
    for (const id of ["reparto", "pactos", "editar"]) {
      expect(PANEL_REGISTRY[id].dominio, id).toBe(ELECTORAL);
      expect(PANEL_REGISTRY[id].zona, id).toBe("ubicacion");
    }
    expect(interfazElectoral.paneles?.map((p) => p.id)).toEqual(["reparto", "pactos", "editar"]);
  });

  it("los demás son del núcleo, la Dispersión también", () => {
    const delNucleo = ["datos", "query", "comparacion", "clasificador", "escenarios", "inspector", "json", "tabla", "series", "scatter"];
    for (const id of delNucleo) expect(PANEL_REGISTRY[id].dominio, id).toBeNull();
    expect(Object.keys(PANEL_REGISTRY).sort()).toEqual([...delNucleo, "reparto", "pactos", "editar"].sort());
  });

  it("«Funcionalidades» ya no es un panel: sus tarjetas viven en Grupos (rail de cinco, §3.4)", () => {
    expect(Object.keys(PANEL_REGISTRY)).not.toContain("funcionalidades");
  });

  it("las pestañas de análisis del registro son las que conoce el store (`PESTANAS_ANALISIS`)", () => {
    const analisis = Object.values(PANEL_REGISTRY).filter((p) => p.zona === "analisis");
    expect(analisis.map((p) => p.id).sort()).toEqual([...PESTANAS_ANALISIS].sort());
    for (const p of analisis) expect(p.dominio, p.id).toBeNull();
    // Y el rail es del núcleo entero: un dominio solo aporta pestañas de la ubicación.
    for (const p of Object.values(PANEL_REGISTRY).filter((x) => x.zona === "rail")) expect(p.dominio, p.id).toBeNull();
  });

  it("las pestañas de la ubicación del núcleo son las que conoce el store (`PESTANAS_UBICACION_NUCLEO`)", () => {
    const delNucleo = Object.values(PANEL_REGISTRY).filter((p) => p.zona === "ubicacion" && p.dominio === null);
    expect(delNucleo.map((p) => p.id).sort()).toEqual([...PESTANAS_UBICACION_NUCLEO].sort());
  });

  it("cada dominio declara sin React los ids de las pestañas que registra su interfaz (`Dominio.pestanas`)", () => {
    for (const d of TODOS) {
      const interfaz = INTERFACES.find((i) => i.id === d.id);
      expect(d.pestanas ?? [], d.id).toEqual((interfaz?.paneles ?? []).map((p) => p.id));
    }
    expect(REGISTRO.catalogo.pestanas()).toEqual(["reparto", "pactos", "editar"]);
  });

  it("toda pestaña del registro es una pestaña registrada para el store; una inventada, no", () => {
    for (const p of Object.values(PANEL_REGISTRY).filter((x) => x.zona !== "rail")) {
      expect(esPestanaRegistrada(p.id), p.id).toBe(true);
    }
    for (const x of ["holograma", "", "datos", 7, null]) expect(esPestanaRegistrada(x), String(x)).toBe(false);
  });

  it("un id repetido entre el núcleo y un dominio es un error de programación", () => {
    const base = { ...PANEL_REGISTRY.inspector };
    expect(() => componerPaneles([base], { paneles: [{ ...base, zona: "ubicacion", dominio: ELECTORAL }] })).toThrow(
      /repetido/,
    );
  });
});

describe("registro de paneles · el rail y las pestañas de cada dominio", () => {
  it("el rail es el mismo en los dos: Datos, Consultas, Grupos, Clasificar y Escenarios", () => {
    const rail = ["datos", "query", "comparacion", "clasificador", "escenarios"];
    for (const activo of [ELECTORAL, HISTORICO, null]) expect(ids("rail", activo), String(activo)).toEqual(rail);
  });

  it("con una elección: Inspector, Reparto, Pactos, Editar y JSON; y Tabla, Series y Dispersión", () => {
    expect(ids("ubicacion", ELECTORAL)).toEqual(["inspector", "reparto", "pactos", "editar", "json"]);
    expect(ids("analisis", ELECTORAL)).toEqual(["tabla", "series", "scatter"]);
  });

  it("con un indicador, sin dato o con el Gobierno: solo las del núcleo, y la Dispersión ahora también", () => {
    for (const activo of [null, HISTORICO]) {
      expect(ids("ubicacion", activo), String(activo)).toEqual(["inspector", "json"]);
      expect(ids("analisis", activo), String(activo)).toEqual(["tabla", "series", "scatter"]);
    }
    expect(hayEjesDispersion(null)).toBe(true);
  });

  it("el cuarto hueco del rail se llama Bloques con una elección y Clases con cualquier otro dato", () => {
    expect(tituloDe("clasificador", ELECTORAL)).toBe("Bloques");
    expect(tituloDe("clasificador", null)).toBe("Clases");
    expect(tituloDe("clasificador", HISTORICO)).toBe("Clases");
    // El resto no cambia de nombre con el dominio.
    expect(tituloDe("comparacion", null)).toBe("Grupos");
    expect(tituloDe("query", ELECTORAL)).toBe(PANEL_REGISTRY.query.title);
    expect(tituloDe("series", ELECTORAL)).toBe(tituloDe("series", null));
  });

  it("los huecos los rellena el dominio que se mira: los seis, con una elección", () => {
    for (const h of HUECOS) {
      expect(INTERFAZ.hueco(h, ELECTORAL)?.Componente, h).toBe(interfazElectoral.huecos?.[h]?.Componente);
      expect(INTERFAZ.hueco(h, ELECTORAL), h).not.toBeNull();
      for (const activo of [null, HISTORICO]) expect(INTERFAZ.hueco(h, activo), `${h} ${activo}`).toBeNull();
    }
  });

  it("cambiar de quién es un panel cambia dónde se ve (la clasificación sale del registro)", () => {
    const copia: Record<string, PanelMeta> = { ...PANEL_REGISTRY, reparto: { ...PANEL_REGISTRY.reparto, dominio: null } };
    expect(ids("ubicacion", null, copia)).toEqual(["inspector", "reparto", "json"]);
  });
});

describe("interfaz de dominios · composición pura", () => {
  const todos = TODOS.map((d) => d.id);

  it("un dominio apagado no aporta paneles ni huecos", () => {
    const apagado = crearInterfaz(crearRegistro(TODOS, new Set([ELECTORAL])), todos);
    expect(apagado.paneles).toEqual([]);
    expect(apagado.hueco("clasificar", ELECTORAL)).toBeNull();
    const encendido = crearInterfaz(crearRegistro(TODOS, new Set()), todos);
    expect(encendido.paneles.map((p) => [p.id, p.dominio])).toEqual([
      ["reparto", ELECTORAL],
      ["pactos", ELECTORAL],
      ["editar", ELECTORAL],
    ]);
  });

  it("una interfaz de un dominio que el build no trae, o dos del mismo, son un error de programación", () => {
    const registro = crearRegistro(TODOS, new Set());
    expect(() => crearInterfaz(registro, todos, [{ id: "inventado" }])).toThrow(/no es un dominio/);
    expect(() => crearInterfaz(registro, todos, [interfazElectoral, interfazElectoral])).toThrow(/repetida/);
  });
});

describe("con el dominio electoral apagado (la variable, como en producción)", () => {
  let m: typeof import("@/components/panels/registry") & {
    INTERFAZ: typeof INTERFAZ;
    esPestanaRegistrada: typeof esPestanaRegistrada;
  };

  beforeAll(async () => {
    vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", ELECTORAL);
    vi.resetModules();
    m = {
      ...(await import("@/components/panels/registry")),
      INTERFAZ: (await import("@/lib/dominios/interfaz")).INTERFAZ,
      esPestanaRegistrada: (await import("@/components/workbench/disposicion")).esPestanaRegistrada,
    };
  }, 60_000);

  afterAll(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("no hay paneles electorales en el registro, ni en el rail ni en las pestañas", () => {
    for (const id of ["reparto", "pactos", "editar"]) expect(Object.keys(m.PANEL_REGISTRY), id).not.toContain(id);
    for (const activo of [ELECTORAL, null]) {
      expect(ids("rail", activo, m.PANEL_REGISTRY), String(activo)).toEqual(["datos", "query", "comparacion", "clasificador", "escenarios"]);
      expect(ids("ubicacion", activo, m.PANEL_REGISTRY), String(activo)).toEqual(["inspector", "json"]);
      expect(ids("analisis", activo, m.PANEL_REGISTRY), String(activo)).toEqual(["tabla", "series", "scatter"]);
    }
  });

  it("una pestaña electoral persistida no es una pestaña registrada (el store la descarta)", () => {
    for (const id of ["reparto", "pactos", "editar"]) expect(m.esPestanaRegistrada(id), id).toBe(false);
    expect(m.esPestanaRegistrada("inspector")).toBe(true);
    expect(m.esPestanaRegistrada("scatter")).toBe(true);
  });

  it("ni «Bloques» ni Series por elecciones: el clasificador es Clases", () => {
    expect(m.tituloDe("clasificador", ELECTORAL)).toBe("Clases");
    expect(m.INTERFAZ.hueco("clasificar", ELECTORAL)).toBeNull();
    expect(m.INTERFAZ.hueco("series", ELECTORAL)).toBeNull();
  });

  it("ningún hueco electoral: ni reparto de grupos, ni simulación, ni bloques en el Gestor, ni elección en la ficha", () => {
    for (const h of HUECOS) expect(m.INTERFAZ.hueco(h, ELECTORAL), h).toBeNull();
  });
});
