// Las listas de lentes del Gestor y de la ficha «Codificación» salen del catálogo
// (`lentesOfrecidas`, `lib/core/medida.ts`) en vez de escribirse a mano dos veces: las mismas
// opciones y en el mismo orden que antes, sin las que la cartografía no admite (con su motivo) y
// sin las de un dominio apagado. La de un dominio en beta (Gobierno) lleva su etiqueta
// (`EtiquetaBeta`); las del núcleo y las electorales, no.

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import { instalarCatalogo } from "@/lib/core/medida";
import { crearRegistro, REGISTRO, TODOS } from "@/lib/dominios/registro";
import { t } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";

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
  useElecciones: () => ({ elecciones: [{ id: "g2023", denominacion: "Generales 2023", fecha: "2023-07-23" }] }),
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
vi.mock("@/lib/query/useEjeTiempo", () => ({ useEjeTiempo: () => ({ anio: 2023, periodoServido: null }) }));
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

const { default: GestorDatosPanel } = await import("@/components/panels/GestorDatosPanel");
const { default: FichasVista } = await import("@/components/workbench/FichasVista");

const ELECTORALES = ["Ganador", "Ganador (ventaja)", "Participación", "1º", "2º", "3º"];
/** El texto de la etiqueta «beta», con lo que oye el lector de pantalla. */
const BETA = `${t("dominios.etiquetaBeta.texto")} ${t("dominios.etiquetaBeta.lector")}`;
/** Gobierno es del dominio histórico, en beta: su opción lleva la etiqueta. */
const GOBIERNO = `Gobierno ${BETA}`;
const TODAS = ["Mapa político", GOBIERNO, ...ELECTORALES];
const MOTIVO_GESTOR = t("panelesDatos.gestor.lente.historicoSinLentes");
const MOTIVO_FICHA = t("workbench.fichas.sinLentesHistorico");

const inicial = useAppStore.getState();
beforeEach(() => {
  useAppStore.setState(inicial, true);
  useAppStore.setState({ eleccionId: "g2023", lens: { kind: "politico" } });
});
afterEach(() => {
  cleanup();
  instalarCatalogo(REGISTRO.catalogo);
});

const textos = (botones: HTMLElement[]) => botones.map((b) => b.textContent ?? "");

/** Los rótulos (sin la etiqueta) de los botones que llevan la etiqueta «beta». */
const conEtiqueta = (botones: HTMLElement[]) =>
  botones
    .filter((b) => within(b).queryByText(t("dominios.etiquetaBeta.texto")) !== null)
    .map((b) => (b.textContent ?? "").replace(BETA, "").trim());

/** Los botones de la sección «Cómo se colorea el mapa» del Gestor. */
function seccionGestor(): HTMLElement {
  render(<GestorDatosPanel />);
  const seccion = screen.getByText(t("panelesDatos.gestor.seccion.comoColorea")).closest("section");
  if (!seccion) throw new Error("sin sección de lentes");
  return seccion;
}

/** El editor de la ficha «Codificación», abierto. */
function editorFicha(): HTMLElement {
  render(<FichasVista />);
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${t("workbench.fichas.codificacion")}:`) }));
  const editor = screen.getByText(t("workbench.fichas.comoAColor")).parentElement;
  if (!editor) throw new Error("sin editor de codificación");
  return editor;
}

const apagar = (...ids: string[]) => instalarCatalogo(crearRegistro(TODOS, new Set(ids)).catalogo);

describe("Gestor: lista de lentes", () => {
  it("sin dato, todas en el orden de siempre; el mapa político, pulsado", () => {
    const s = seccionGestor();
    expect(textos(within(s).getAllByRole("button"))).toEqual(TODAS);
    expect(within(s).getByRole("button", { name: "Mapa político" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(s).queryByText(MOTIVO_GESTOR)).toBeNull();
  });

  it("elegir un puesto del podio pone esa lente", () => {
    const s = seccionGestor();
    fireEvent.click(within(s).getByRole("button", { name: "2º" }));
    expect(useAppStore.getState().lens).toEqual({ kind: "podio", rank: 2 });
    expect(within(s).getByRole("button", { name: "2º" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("con un dato, solo las que no pintan medida; elegir Gobierno quita el dato", () => {
    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "pib" } } });
    const s = seccionGestor();
    expect(textos(within(s).getAllByRole("button"))).toEqual(["Mapa político", GOBIERNO]);
    fireEvent.click(within(s).getByRole("button", { name: GOBIERNO }));
    expect(useAppStore.getState().lens).toEqual({ kind: "gobierno" });
    expect(useAppStore.getState().dato.metrica).toBeNull();
  });

  it("con OpenHistoricalMap, sin las electorales y con su motivo", () => {
    useAppStore.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST });
    const s = seccionGestor();
    expect(textos(within(s).getAllByRole("button"))).toEqual(["Mapa político", GOBIERNO]);
    expect(within(s).getByText(MOTIVO_GESTOR)).toBeTruthy();
  });

  it("con una interpretación en el mapa de países, tampoco Gobierno", () => {
    useAppStore.setState({ fuenteFronteras: "cliopatria", nivel: "pais" });
    const s = seccionGestor();
    expect(textos(within(s).getAllByRole("button"))).toEqual(["Mapa político"]);
    expect(within(s).getByText(MOTIVO_GESTOR)).toBeTruthy();
  });

  it("con el electoral apagado, sin sus lentes y sin motivo", () => {
    apagar("electoral");
    const s = seccionGestor();
    expect(textos(within(s).getAllByRole("button"))).toEqual(["Mapa político", GOBIERNO]);
    expect(within(s).queryByText(MOTIVO_GESTOR)).toBeNull();
  });

  it("con el histórico apagado, sin Gobierno", () => {
    apagar("historico");
    const s = seccionGestor();
    expect(textos(within(s).getAllByRole("button"))).toEqual(["Mapa político", ...ELECTORALES]);
  });

  it("la etiqueta beta va junto a Gobierno y no junto a las del núcleo ni las electorales", () => {
    const s = seccionGestor();
    expect(conEtiqueta(within(s).getAllByRole("button"))).toEqual(["Gobierno"]);
    // Los puestos del podio llevan su rótulo («Podio») fuera de los botones: tampoco va ahí.
    expect(within(s).getAllByText(t("dominios.etiquetaBeta.texto"))).toHaveLength(1);
    expect(within(s).getByRole("button", { name: GOBIERNO }).querySelector("[title]")?.getAttribute("title")).toBe(
      t("dominios.etiquetaBeta.ayuda"),
    );
  });
});

describe("ficha «Codificación»: lista de lentes", () => {
  it("sin dato, todas en el orden de siempre", () => {
    expect(textos(within(editorFicha()).getAllByRole("button"))).toEqual(TODAS);
  });

  it("con OpenHistoricalMap, sin las electorales y con su motivo", () => {
    useAppStore.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST });
    const e = editorFicha();
    expect(textos(within(e).getAllByRole("button"))).toEqual(["Mapa político", GOBIERNO]);
    expect(within(e).getByText(MOTIVO_FICHA)).toBeTruthy();
  });

  it("con un dato, las que no pintan medida y la explicación de la coropleta", () => {
    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "pib" } } });
    const e = editorFicha();
    expect(textos(within(e).getAllByRole("button"))).toEqual(["Mapa político", GOBIERNO]);
    expect(within(e).getByText(t("workbench.fichas.coropleta"))).toBeTruthy();
  });

  it("la etiqueta beta va junto a Gobierno y no junto a las del núcleo ni las electorales", () => {
    const e = editorFicha();
    expect(conEtiqueta(within(e).getAllByRole("button"))).toEqual(["Gobierno"]);
    expect(within(e).getAllByText(t("dominios.etiquetaBeta.texto"))).toHaveLength(1);
  });

  it("con el electoral apagado, sin sus lentes; con el histórico apagado, sin Gobierno", () => {
    apagar("electoral");
    expect(textos(within(editorFicha()).getAllByRole("button"))).toEqual(["Mapa político", GOBIERNO]);
    cleanup();
    apagar("historico");
    expect(textos(within(editorFicha()).getAllByRole("button"))).toEqual(["Mapa político", ...ELECTORALES]);
  });
});
