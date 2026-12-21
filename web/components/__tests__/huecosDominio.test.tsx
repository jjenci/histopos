/**
 * Grupos y Escenarios por registro de dominios (generalización, fase 2, E14; UI-39, UI-47): sus
 * partes de un dominio van en huecos (`InterfazDominio.huecos.grupos` y `.escenarios`) y el panel
 * los compone sin saber qué dominio hay; si se puede crear un escenario lo dicen las capacidades
 * del dominio (`Dominio.capacidades`).
 *  · Con una elección, lo de hoy, en el mismo orden: el reparto «Suma / Distrito único» bajo la
 *    barra de grupos; en Escenarios, el workspace, las transformaciones globales, el árbol de
 *    simulaciones, la leyenda, las reglas de reparto y el diff. Una elección sin regla de reparto
 *    modelada apaga la simulación con su motivo.
 *  · Con un indicador o sin dato, nada electoral: el árbol de escenarios del dato, que se puede
 *    crear y derivar (las transformaciones del núcleo siguen disponibles sin elecciones).
 *  · Un dominio que no existe rellena los dos huecos y declara sus capacidades: sale lo suyo sin
 *    una línea de los paneles que lo nombre.
 * Con el electoral apagado, en `huecosDominioApagado.test.tsx`. Lo único doblado: el store (un
 * objeto), lo que pide datos y cuál es el dominio activo (por id, entre los dominios del build
 * más el sintético).
 */
import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { buildHierarchy } from "@/lib/core/hierarchy";
import type { Dominio, InterfazDominio } from "@/lib/dominios/tipos";
import { t } from "@/lib/i18n";
import type { SelectionGroup } from "@/lib/types";

const S = vi.hoisted(() => {
  const dominio = {
    id: "sintetico",
    claveNombre: "dominios.historico.nombre",
    estado: "estable",
    rutasApi: [],
    // Lo suyo no se simula: el panel apaga crear y derivar, con este motivo.
    capacidades: () => ({ simulable: false, editable: false, motivo: "Lo sintético no se simula." }),
  } as unknown as Dominio;
  const interfaz: InterfazDominio = {
    id: "sintetico",
    huecos: {
      grupos: { Componente: () => <p data-testid="grupos-sintetico">grupos sintéticos</p> },
      escenarios: {
        Componente: ({ posicion }) => <p data-parte={`sintetico-${posicion}`}>parte {posicion}</p>,
        claveArbol: "secciones.clases",
        claveNuevo: "paneles.comun.reset",
        claveSinCambios: "paneles.escenarios.resumen.sinCambios",
      },
    },
  };
  return { dominio, interfaz, activo: { id: null as string | null } };
});

// La interfaz de este build más la sintética.
vi.mock("@/lib/dominios/interfaz", async () => {
  const real = await vi.importActual<typeof import("@/lib/dominios/interfaz")>("@/lib/dominios/interfaz");
  const { crearRegistro, TODOS } = await vi.importActual<typeof import("@/lib/dominios/registro")>("@/lib/dominios/registro");
  const registro = crearRegistro([...TODOS, S.dominio], new Set());
  return {
    ...real,
    INTERFAZ: real.crearInterfaz(registro, [...TODOS.map((d) => d.id), "sintetico"], [...real.INTERFACES, S.interfaz]),
  };
});
// Lo que se mira es del dominio `S.activo.id`.
vi.mock("@/lib/hooks/useDominioActivo", async () => {
  const { TODOS } = await vi.importActual<typeof import("@/lib/dominios/registro")>("@/lib/dominios/registro");
  return { useDominioActivo: () => [...TODOS, S.dominio].find((d) => d.id === S.activo.id) ?? null };
});

const H = buildHierarchy({
  niveles: [{ key: "provincia", depth: 0, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" }],
  edges: [],
  raiz: null,
});
const ubi = (codigo: string, nombre: string): ResultadoAmbito =>
  conBloque({ id: 1, clave: codigo, nombre, ganador: null, partidos: [], participacion: null } as unknown as ResultadoPlano) as ResultadoAmbito;
const PROVINCIAS = [ubi("09", "Burgos"), ubi("28", "Madrid")];
const GRUPO: SelectionGroup = {
  id: "g1",
  label: "Meseta",
  color: "#3b82f6",
  miembros: [
    { nivel: "provincia", codigo: "09" },
    { nivel: "provincia", codigo: "28" },
  ],
};

/** El Bundestag: sin regla de reparto modelada, no se simula (tarea 12). */
const DE = {
  id: "de-bundestag-2025-02-23", tipo: "generales", fecha: "2025-02-23", denominacion: "Bundestag 2025",
  jurisdiccion_id: "DE-BT", pais: "DE", vueltas: 1, escanos_totales: 630, tiers: [1, 2], pais_iso3: "DEU",
  sistema: "mmp", camara: "Bundestag",
};

const STATE: Record<string, unknown> = {};
const ESTADO_INICIAL = {
  // Grupos
  selectionGroups: [GRUPO],
  activeGroupId: "g1",
  inspectorFocoGrupoId: null,
  nivel: "provincia",
  modoLibre: false,
  grupoReparto: "suma",
  fusiones: [],
  wbAncla: null,
  // Escenarios
  simVersions: [],
  activeVersionId: "real",
  activeGlobalVersionId: null,
  escenarioActivo: null,
  eleccionActiva: null,
  capturarWorkspace: () => ({}),
};
vi.mock("@/lib/store", () => ({
  useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE),
}));
// El nombre por clave de un miembro sin fila (R39): sin React Query en la prueba.
vi.mock("@/lib/query/territorio/nombresUbicacion", () => ({ useNombresDeUbicaciones: () => () => null }));
vi.mock("@/lib/hooks/useColumnasLista", () => ({ useColumnasLista: () => [] }));
vi.mock("@/lib/query/useHierarchy", () => ({ useHierarchy: () => ({ hierarchy: H, isLoading: false }) }));
vi.mock("@/lib/query/useTerritoryData", () => ({
  useTerritoryData: () => ({ items: PROVINCIAS, filasNivel: () => PROVINCIAS, extensiones: {} }),
}));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({ metrica: null, enriquecer: (items: ResultadoAmbito[]) => items }),
}));
vi.mock("@/lib/query/useSavedAmbitos", () => ({
  useSavedAmbitos: () => ({ ambitos: [], loading: false, saving: false, removing: false }),
}));
vi.mock("@/lib/store/useTerritoryInteraction", () => ({
  useTerritoryInteraction: () => ({ selectTerritory: vi.fn(), selectMiembro: vi.fn() }),
}));
vi.mock("@/components/panels/FuncionalidadesPanel", () => ({
  TarjetaFusionar: () => null,
  TarjetaReasignar: () => null,
}));
vi.mock("@/lib/query/useIndicadores", () => ({ useIndicadores: () => ({ indicadores: [], vocabulario: [], loading: false }) }));
vi.mock("@/lib/query/useEscenarios", () => ({
  useEscenarios: () => ({
    escenarios: [], loading: false, error: null,
    create: { mutateAsync: vi.fn(), isPending: false },
    saveVersion: { mutateAsync: vi.fn(), isPending: false },
    rename: { mutateAsync: vi.fn(), isPending: false },
    remove: { mutateAsync: vi.fn(), isPending: false },
    cargar: vi.fn(),
  }),
}));

import GruposPanel from "@/components/panels/GruposPanel";
import EscenariosPanel from "@/components/panels/EscenariosPanel";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

beforeEach(() => {
  for (const k of Object.keys(STATE)) delete STATE[k];
  Object.assign(STATE, ESTADO_INICIAL);
  S.activo.id = null;
});
afterEach(cleanup);

const DISTRITO_UNICO = t("paneles.grupos.distritoUnico");
const NUEVA_SIMULACION = t("paneles.escenarios.nuevaSimulacion");
const NUEVO_ESCENARIO = t("paneles.escenarios.nuevoEscenario");
const GLOBALES = t("paneles.escenarios.global.titulo");
const REGLAS = t("paneles.escenarios.reglas.titulo");

/** Los títulos de las secciones de Escenarios (y las partes sintéticas), en el orden del panel. */
function seccionesEscenarios(): string[] {
  const titulos = [
    t("paneles.escenarios.workspace.titulo"),
    GLOBALES,
    t("paneles.escenarios.localTitulo"),
    t("paneles.escenarios.datoTitulo"),
    t("secciones.clases"),
    REGLAS,
  ];
  return [...document.querySelectorAll("span, p")]
    .map((e) => (e.getAttribute("data-parte") ? `[${e.getAttribute("data-parte")}]` : (e.textContent ?? "").trim()))
    .filter((x) => titulos.includes(x) || x.startsWith("["));
}

describe("con una elección", () => {
  beforeEach(() => {
    S.activo.id = "electoral";
  });

  it("Grupos: el reparto de escaños del grupo bajo la barra de grupos, como siempre", () => {
    render(<GruposPanel />);
    const suma = screen.getByRole("button", { name: t("paneles.grupos.suma") });
    expect(suma.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: DISTRITO_UNICO }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText(t("paneles.grupos.pistaSuma"))).toBeTruthy();
  });

  it("Grupos: sin ubicaciones en ningún grupo, tampoco con una elección", () => {
    STATE.selectionGroups = [{ ...GRUPO, miembros: [] }];
    render(<GruposPanel />);
    expect(screen.queryByText(DISTRITO_UNICO)).toBeNull();
  });

  it("Escenarios: workspace, globales, simulaciones de la elección, reglas y diff, en ese orden", () => {
    render(<EscenariosPanel />);
    expect(seccionesEscenarios()).toEqual([
      t("paneles.escenarios.workspace.titulo"),
      GLOBALES,
      t("paneles.escenarios.localTitulo"),
      REGLAS,
    ]);
    expect(screen.getByRole("button", { name: NUEVA_SIMULACION })).toBeTruthy();
    expect(screen.getByRole("button", { name: t("paneles.escenarios.global.nueva") })).toBeTruthy();
    expect(screen.getByRole("button", { name: t("paneles.escenarios.derivarDeReal") })).toBeTruthy();
    // Sin la ayuda de los escenarios del dato.
    expect(screen.queryByText(t("paneles.escenarios.datoAyuda"))).toBeNull();
  });

  it("Escenarios: con una simulación activa, su método y su barrera del 3 %", () => {
    // Sin operaciones electorales todavía (E18): la regla es la de toda simulación nueva.
    STATE.simVersions = [
      { id: "s1", label: "Simulación 1", ambito: "local", base: { kind: "real" }, indicadores: {}, fijados: [], derivados: {}, ops: {} },
    ];
    STATE.activeVersionId = "s1";
    render(<EscenariosPanel />);
    expect(screen.getByText(t("paneles.comun.metodo"))).toBeTruthy();
    expect(screen.getByText("3,0 %")).toBeTruthy();
    expect(screen.getByText(t("paneles.escenarios.cambios.sinCambiosElectoral", { base: t("paneles.escenarios.real") }))).toBeTruthy();
  });

  it("Escenarios: una elección sin regla de reparto modelada no se simula, y se dice por qué", () => {
    STATE.eleccionActiva = DE;
    render(<EscenariosPanel />);
    const nueva = screen.getByRole("button", { name: NUEVA_SIMULACION }) as HTMLButtonElement;
    expect(nueva.disabled).toBe(true);
    expect(screen.getByRole("note").textContent).toMatch(/Sin regla de reparto modelada/);
    expect(screen.queryByText(GLOBALES)).toBeNull();
    expect(screen.queryByText(REGLAS)).toBeNull();
    expect(screen.queryByRole("button", { name: t("paneles.escenarios.derivarDeReal") })).toBeNull();
  });
});

describe("con un indicador o sin dato (ningún dominio)", () => {
  it("Grupos: sin nada electoral", () => {
    render(<GruposPanel />);
    expect(screen.queryByText(DISTRITO_UNICO)).toBeNull();
    expect(screen.queryByText(t("paneles.grupos.escanos"))).toBeNull();
  });

  it("Escenarios: el árbol de escenarios del dato, que se crea y se deriva; nada electoral", () => {
    STATE.eleccionActiva = DE; // la elección del store no cuenta si no se mira
    render(<EscenariosPanel />);
    expect(seccionesEscenarios()).toEqual([t("paneles.escenarios.workspace.titulo"), t("paneles.escenarios.datoTitulo")]);
    expect(screen.getByText(t("paneles.escenarios.datoAyuda"))).toBeTruthy();
    expect((screen.getByRole("button", { name: NUEVO_ESCENARIO }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole("button", { name: t("paneles.escenarios.derivarDeReal") })).toBeTruthy();
    expect(screen.queryByText(NUEVA_SIMULACION)).toBeNull();
    expect(screen.queryByRole("note")).toBeNull();
  });
});

describe("un dominio sintético rellena los huecos y declara sus capacidades", () => {
  beforeEach(() => {
    S.activo.id = "sintetico";
  });

  it("Grupos: su parte, donde iría la electoral", () => {
    render(<GruposPanel />);
    expect(screen.getByTestId("grupos-sintetico")).toBeTruthy();
    expect(screen.queryByText(DISTRITO_UNICO)).toBeNull();
  });

  it("Escenarios: sus dos partes en su sitio, sus textos y sus capacidades", () => {
    render(<EscenariosPanel />);
    expect(seccionesEscenarios()).toEqual([
      t("paneles.escenarios.workspace.titulo"),
      "[sintetico-antes]",
      t("secciones.clases"),
      "[sintetico-despues]",
    ]);
    const nuevo = screen.getByRole("button", { name: t("paneles.comun.reset") }) as HTMLButtonElement;
    expect(nuevo.disabled).toBe(true);
    expect(nuevo.title).toBe("Lo sintético no se simula.");
    expect(screen.getByRole("note").textContent).toBe("Lo sintético no se simula.");
    expect(screen.queryByText(GLOBALES)).toBeNull();
    expect(screen.queryByText(NUEVO_ESCENARIO)).toBeNull();
  });
});
