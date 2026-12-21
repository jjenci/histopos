// El Gestor de datos y la ficha «Dato» por registro de dominios (generalización, fase 2, E14;
// UI-43, UI-62): lo electoral va en los huecos `gestor` y `fichaDato` del dominio y los paneles
// los componen sin saber qué dominio hay. Con una elección, lo de hoy: los bloques de partidos al
// final del Gestor y el selector de elección en la ficha «Dato» (sin él si la medida electoral es
// una coropleta, que elegir una elección cambiaría por el resultado); con un indicador o sin dato,
// nada electoral. Con el store de verdad; doblado lo que pide datos (como `listasLentes.test.tsx`).
// Con el electoral apagado ningún hueco se rellena (`registroPaneles.test.tsx`).

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import type { QueryMetric } from "@/lib/core/medida";
import { t } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import type { Eleccion } from "@/lib/types";
import { vaciarCatalogoElectoral } from "@/lib/dominios/electoral/catalogo";
import { medidaResultado, parcheResultado } from "@/lib/dominios/electoral/resultado";
import { registrarCatalogoDeLaBd } from "@/lib/dominios/electoral/__tests__/_catalogoElectoral";

const G2023 = vi.hoisted(
  (): Eleccion => ({
    id: "g2023", tipo: "generales", fecha: "2023-07-23", denominacion: "Generales 2023", jurisdiccion_id: "ES-CD",
    pais: "ES", pais_iso3: "ESP", vueltas: 1, tiers: [1], escanos_totales: 350, sistema: "lista_pr",
    camara: "Congreso de los Diputados",
    // Su regla de la BD (156): sin catálogo, se simula si declara una que el motor sabe aplicar (P5).
    regla: { metodo: "dhondt", umbral_pct: 0.03, umbral_ambito: "circunscripcion", magnitud_origen: "fichero" },
  }),
);

vi.mock("@/lib/query/useFuentesNombradas", () => ({ useFuentesNombradas: () => [] }));
vi.mock("@/lib/query/useFuentesComparables", () => ({
  useFuentesComparables: () => ({ a: null, nombreDe: () => "", fuentes: [] }),
}));
vi.mock("@/lib/query/useAmbito", () => ({
  useAmbito: () => ({ ambito: null, ancestroDe: () => null }),
}));
vi.mock("@/lib/query/useTerritoryData", () => ({
  useTerritoryData: () => ({ filasNivel: () => [], paisItems: [], itemsBase: [], extensiones: {}, ambitoDivision: null }),
}));
vi.mock("@/lib/query/territorio/useUnidadesDeLaRaiz", () => ({
  useUnidadesDeLaRaiz: () => ({ nivel: null, unidades: [], servidas: [], nombreDe: () => undefined, cargando: false }),
}));
// Los peldaños de la ficha «Ámbito» y los nombres por clave (fase 3, C12a), sin red.
vi.mock("@/lib/query/territorio/usePasosAmbito", () => ({
  usePasosAmbito: () => ({ pasos: [], nombreDe: () => null, unidadesVista: [] }),
  useEntraAlElegir: () => async () => false,
}));
vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: [], vocabulario: [], loading: false, completo: true }),
}));
vi.mock("@/lib/dominios/electoral/useElecciones", () => ({
  useElecciones: () => ({ elecciones: [G2023], todas: [G2023], activa: G2023 }),
}));
vi.mock("@/lib/query/useHierarchy", () => ({
  useHierarchy: () => ({
    hierarchy: {
      level: () => undefined,
      childLevel: () => null,
      esDescendiente: () => false,
      raiz: { codigo: "ES", nombre: "España", nivel: "nacion" },
      levels: [],
    },
  }),
}));
// La cinta, con el cursor del dominio que se mira (el electoral declara el suyo, `Dominio.marcasTiempo`, D10).
vi.mock("@/lib/query/useEjeTiempo", async () => {
  const { marcasTiempoElectoral } = await import("@/lib/dominios/electoral/tiempo");
  const { useDominioActivo } = await import("@/lib/hooks/useDominioActivo");
  const { useAppStore: store } = await import("@/lib/store");
  return {
    useEjeTiempo: () => {
      const activo = useDominioActivo()?.id;
      const eleccionId = store((s) => s.eleccionId);
      const cursor = activo === "electoral" ? marcasTiempoElectoral({ respuesta: [G2023], estado: eleccionId }).cursor : null;
      return { anio: 2023, periodoServido: null, cursor };
    },
  };
});
vi.mock("@/lib/query/useDatoActivo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/query/useDatoActivo")>()),
  useDatoActivo: () => ({
    licenciaActiva: null,
    combinacion: null,
    fuenteResuelta: null,
    resolucionActiva: null,
    periodoActivo: null,
  }),
}));
vi.mock("@/components/panels/MetricsPanel", () => ({ default: () => null }));
vi.mock("@/components/panels/FuentesDato", () => ({ default: () => null }));
vi.mock("@/components/panels/SeleccionDatos", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/panels/SeleccionDatos")>()),
  default: () => null,
}));
vi.mock("@/components/panels/calculos/CalculosSeccion", () => ({ default: () => null }));
vi.mock("@/components/panels/SelectorExpresion", () => ({ default: () => null }));
// El editor de la sigla del «% de votos» (lo registra el dominio) no es lo que se prueba aquí.
vi.mock("@/components/panels/EditorParametro", () => ({ default: () => null }));

const { default: GestorDatosPanel } = await import("@/components/panels/GestorDatosPanel");
const { default: FichasVista } = await import("@/components/workbench/FichasVista");

const BLOQUES = t("panelesDatos.gestor.seccion.bloques");
const ELECCION = t("workbench.eleccion.etiqueta");

const RESULTADO: QueryMetric = { kind: "resultado" };
const PCT_VOTOS: QueryMetric = { kind: "pct_votos", sigla: "PSOE" };
const PIB: QueryMetric = { kind: "indicador", codigo: "pib" };

const inicial = useAppStore.getState();
beforeEach(() => {
  useAppStore.setState(inicial, true);
  useAppStore.setState({ eleccionId: "g2023", eleccionActiva: G2023, lens: { kind: "politico" } });
});
afterEach(cleanup);

const mirar = (metrica: QueryMetric | null) => useAppStore.setState({ dato: { ...DATO_INICIAL, metrica } });

/** Los títulos de las secciones del Gestor, en su orden. */
function seccionesGestor(): string[] {
  render(<GestorDatosPanel />);
  return screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent ?? "");
}

/** El editor de la ficha «Dato», abierto. */
function editorDato(): HTMLElement {
  render(<FichasVista />);
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${t("workbench.fichas.dato")}:`) }));
  const editor = screen.getByText(t("workbench.fichas.queSeMide")).parentElement;
  if (!editor) throw new Error("sin editor de la ficha Dato");
  return editor;
}

describe("Gestor de datos: el hueco del dominio", () => {
  it("con una elección, «Bloques de partidos» al final, como siempre", () => {
    mirar(RESULTADO);
    const secciones = seccionesGestor();
    expect(secciones.at(-1)).toBe(BLOQUES);
    expect(secciones.at(-2)).toBe(t("panelesDatos.gestor.seccion.comoColorea"));
    expect(screen.getByRole("button", { name: t("panelesDatos.gestor.bloques.aplicar") })).toBeTruthy();
  });

  it("con una medida electoral como coropleta, los bloques y cómo volver a las lentes electorales", () => {
    mirar(PCT_VOTOS);
    expect(seccionesGestor()).toContain(BLOQUES);
    expect(screen.getByText(t("panelesDatos.gestor.datoCoropletaElectoral"))).toBeTruthy();
    expect(screen.queryByText(t("panelesDatos.gestor.datoCoropleta"))).toBeNull();
  });

  it("con un indicador, sin bloques y con la ayuda del núcleo", () => {
    mirar(PIB);
    expect(seccionesGestor()).not.toContain(BLOQUES);
    expect(screen.getByText(t("panelesDatos.gestor.datoCoropleta"))).toBeTruthy();
    expect(screen.queryByText(t("panelesDatos.gestor.datoCoropletaElectoral"))).toBeNull();
  });

  it("sin dato, sin bloques", () => {
    mirar(null);
    expect(seccionesGestor()).not.toContain(BLOQUES);
  });
});

describe("ficha «Dato»: el hueco del dominio", () => {
  it("con una elección, el selector de elección bajo el selector de dato", () => {
    mirar(RESULTADO);
    const editor = editorDato();
    const selector = within(editor).getByRole("combobox", { name: ELECCION });
    expect((selector as HTMLSelectElement).value).toBe("g2023");
    // Después del selector de dato: es el segundo desplegable del editor.
    expect(within(editor).getAllByRole("combobox").indexOf(selector)).toBe(1);
  });

  it("con una medida electoral como coropleta, sin él (elegir una elección la cambiaría)", () => {
    mirar(PCT_VOTOS);
    expect(within(editorDato()).queryByRole("combobox", { name: ELECCION })).toBeNull();
  });

  it("con un indicador o sin dato, nada electoral", () => {
    mirar(PIB);
    expect(within(editorDato()).queryByRole("combobox", { name: ELECCION })).toBeNull();
    cleanup();
    mirar(null);
    expect(within(editorDato()).queryByRole("combobox", { name: ELECCION })).toBeNull();
  });
});

// Fase 2, E16: las fichas de la barra de la vista ya no preguntan por un binario «elecciones» /
// «datos». El eje de «Tiempo» y «Comparar» es el que impone el dominio que se mira
// (desde D10, el cursor de la cinta que declara, `Dominio.marcasTiempo`); «otra simulación», si su dominio dice que se simula
// (`capacidades`); y lo que el electoral tiene que decir (el nombre de una elección que no se
// simula, la ayuda de su coropleta) lo pone su hueco `fichaDato`.
describe("barra de la vista: lo que dice el dominio que se mira", () => {
  const BUNDESTAG: Eleccion = {
    id: "de-2025", tipo: "generales", fecha: "2025-02-23", denominacion: "Bundestag 2025", jurisdiccion_id: "DE-BT",
    pais: "DE", pais_iso3: "DEU", vueltas: 1, tiers: [1, 2], escanos_totales: 630, sistema: "mmp", camara: "Bundestag",
  };
  const ficha = (etiqueta: string) =>
    screen.getByRole("button", { name: new RegExp(`^${etiqueta}:`) });
  /** El valor de una ficha: su `title` es «etiqueta: valor». */
  const valor = (etiqueta: string) => ficha(etiqueta).getAttribute("title")?.slice(etiqueta.length + 2);
  /** Los ejes que ofrece la ficha «Comparar», abierta. */
  function ejesComparar(): string[] {
    render(<FichasVista />);
    fireEvent.click(ficha(t("workbench.fichas.comparar")));
    const eje = screen.getByRole("combobox", { name: t("workbench.comparar.eje") }) as HTMLSelectElement;
    return [...eje.options].map((o) => o.value);
  }

  it("«Dato»: el resultado de una elección que se simula es «Escenario»; el de una que no, ella con su tier", () => {
    mirar(RESULTADO);
    render(<FichasVista />);
    expect(valor(t("workbench.fichas.dato"))).toBe(t("workbench.fichas.escenario"));
    cleanup();
    useAppStore.setState({ eleccionId: BUNDESTAG.id, eleccionActiva: BUNDESTAG, ...parcheResultado(medidaResultado({ tier: 2 })) });
    // El rótulo del tier sale del catálogo electoral de la BD (fase 5, P5).
    registrarCatalogoDeLaBd({ ingles: false });
    render(<FichasVista />);
    expect(valor(t("workbench.fichas.dato"))).toBe("Bundestag 2025 · Zweitstimme · listas");
    vaciarCatalogoElectoral();
  });

  it("«Tiempo»: con una elección, la elección; con un indicador o sin dato, el año", () => {
    mirar(RESULTADO);
    render(<FichasVista />);
    expect(valor(t("workbench.fichas.tiempo"))).toBe("Generales 2023");
    cleanup();
    mirar(PIB);
    render(<FichasVista />);
    expect(valor(t("workbench.fichas.tiempo"))).toBe("2023");
    cleanup();
    mirar(null);
    render(<FichasVista />);
    expect(valor(t("workbench.fichas.tiempo"))).toBe("2023");
  });

  it("«Codificación»: la ayuda de la coropleta la añade el dominio que se mira", () => {
    mirar(PCT_VOTOS);
    render(<FichasVista />);
    fireEvent.click(ficha(t("workbench.fichas.codificacion")));
    expect(screen.getByText(t("workbench.fichas.coropletaElecciones"))).toBeTruthy();
    cleanup();
    mirar(PIB);
    render(<FichasVista />);
    fireEvent.click(ficha(t("workbench.fichas.codificacion")));
    expect(screen.getByText(t("workbench.fichas.coropleta"))).toBeTruthy();
  });

  it("«Comparar»: otra elección u otro periodo según el eje, y otra simulación solo si se simula", () => {
    mirar(RESULTADO);
    expect(ejesComparar()).toEqual(["tiempo", "escenario", "ubicacion"]);
    expect(screen.getByRole("option", { name: t("workbench.comparar.otraEleccion") })).toBeTruthy();
    cleanup();
    // Una elección sin regla de reparto modelada no se simula (`capacidades`).
    useAppStore.setState({ eleccionId: BUNDESTAG.id, eleccionActiva: BUNDESTAG });
    expect(ejesComparar()).toEqual(["tiempo", "ubicacion"]);
    cleanup();
    mirar(PIB);
    expect(ejesComparar()).toEqual(["tiempo", "ubicacion"]);
    expect(screen.getByRole("option", { name: t("workbench.comparar.otroPeriodo") })).toBeTruthy();
    cleanup();
    // La lente Gobierno es del histórico, que no declara capacidades: nada que simular.
    mirar(null);
    useAppStore.setState({ lens: { kind: "gobierno" } });
    expect(ejesComparar()).toEqual(["tiempo", "ubicacion"]);
  });
});
