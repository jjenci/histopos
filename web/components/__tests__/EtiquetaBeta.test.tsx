/**
 * La etiqueta «beta» (`EtiquetaBeta`, components/ui) la decide el manifiesto de cada dominio
 * (`estado: "beta"`), no quien la pinta: quien la pone solo dice de qué dominio es lo que tiene al
 * lado. Para probarlo sin código específico, el registro de este fichero lleva, además de los
 * dominios de hoy, dos sintéticos: uno en beta y otro estable, cada uno con una lente propia; y el
 * catálogo de cartografías, una de cada uno (su `dominio` lo declara el catálogo, fase 6, H3b). La
 * etiqueta sale junto a las del de beta (y junto a las del histórico) y no junto a las del estable,
 * las electorales ni las del núcleo.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { instalarCatalogo, type DescriptorLente } from "@/lib/core/medida";
import { cartografiasConFecha, registrarCartografias, type EntradaCartografia } from "@/lib/core/cartografia";
import { manifiestoElectoral } from "@/lib/dominios/electoral/manifiesto";
import { manifiestoHistorico } from "@/lib/dominios/historico/manifiesto";
import { REGISTRO } from "@/lib/dominios/registro";
import type { Dominio } from "@/lib/dominios/tipos";
import { t, type ClaveI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import { CGAZ, OHM } from "@/lib/__tests__/fixturesFronterasHist";

const SINT = vi.hoisted(() => ({
  beta: "sintetico_beta",
  estable: "sintetico_estable",
  mapaBeta: "mapa_sintetico_beta",
  mapaEstable: "mapa_sintetico_estable",
  // Rótulos prestados del diccionario: no hay textos para dominios que no existen.
  rotuloBeta: "nucleo.lens.query.label",
  rotuloEstable: "datos.comun.total",
}));

vi.mock("@/lib/dominios/registro", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/dominios/registro")>();
  const { LENTE_POLITICO } = await import("@/lib/core/lentesNucleo");
  // Una lente sin parámetros que no pinta medida, como el mapa político, de otro dominio.
  const lente = (kind: string, dominio: string, claveRotulo: string) =>
    ({
      ...LENTE_POLITICO,
      kind,
      dominio,
      claveRotulo,
      claveAyuda: undefined,
      opciones: [{ kind }],
      aTexto: () => kind,
      deTexto: (resto: string | null) => (resto === null ? { kind } : undefined),
      validar: () => ({ kind }),
    }) as unknown as DescriptorLente;
  const dominio = (id: string, estado: Dominio["estado"], rotulo: string): Dominio => ({
    id,
    claveNombre: "dominios.historico.nombre",
    estado,
    rutasApi: [],
    lentes: [lente(`lente_${id}`, id, rotulo)],
  });
  const sinteticos = [dominio(SINT.beta, "beta", SINT.rotuloBeta), dominio(SINT.estable, "estable", SINT.rotuloEstable)];
  return { ...real, REGISTRO: real.crearRegistro([...real.TODOS, ...sinteticos], new Set()) };
});

// Lo que el Gestor pide a la red y no hace falta aquí (lo mismo que `listasLentes.test.tsx`).
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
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
vi.mock("@/lib/dominios/electoral/useElecciones", () => ({ useElecciones: () => ({ elecciones: [] }) }));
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

const { EtiquetaBeta } = await import("@/components/ui/EtiquetaBeta");
const { default: GestorDatosPanel } = await import("@/components/panels/GestorDatosPanel");
const { default: FuenteFronterasSelector } = await import("@/components/map/FuenteFronterasSelector");

const BETA = t("dominios.etiquetaBeta.texto");
/** La etiqueta con lo que oye el lector de pantalla. */
const BETA_ENTERA = `${BETA} ${t("dominios.etiquetaBeta.lector")}`;
const rotulo = (clave: string) => t(clave as ClaveI18n);

/** Las cartografías del selector: una moderna, la histórica y una de cada sintético. */
const MAPA_BETA = { ...CGAZ, sourceId: SINT.mapaBeta, nombre: "Mapa sintético en beta" };
const MAPA_ESTABLE = { ...CGAZ, sourceId: SINT.mapaEstable, nombre: "Mapa sintético estable" };

/** El catálogo de cartografías: el de los tests más una de cada sintético, con su dominio declarado. */
const deSintetico = (id: string, dominio: string): EntradaCartografia => ({
  id,
  interpretacion: null,
  esquemas: [],
  conFecha: false,
  dominio,
});
let catalogoAntes: readonly EntradaCartografia[] = [];
beforeAll(() => {
  catalogoAntes = cartografiasConFecha();
  registrarCartografias([...catalogoAntes, deSintetico(SINT.mapaBeta, SINT.beta), deSintetico(SINT.mapaEstable, SINT.estable)]);
});
afterAll(() => registrarCartografias(catalogoAntes));

const inicial = useAppStore.getState();
beforeEach(() => {
  useAppStore.setState(inicial, true);
  useAppStore.setState({ lens: { kind: "politico" }, nivel: "pais", fuenteFronteras: null });
  instalarCatalogo(REGISTRO.catalogo);
  vi.stubGlobal("fetch", async () =>
    new Response(JSON.stringify({ fuentes: [CGAZ, OHM, MAPA_BETA, MAPA_ESTABLE], porDefecto: CGAZ.sourceId })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function montar(ui: ReactElement) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={cliente}>{ui}</QueryClientProvider>);
}

/** Los botones de la sección «Cómo se colorea el mapa» del Gestor, por su rótulo sin la etiqueta. */
function lentesDelGestor(): Map<string, HTMLElement> {
  render(<GestorDatosPanel />);
  const seccion = screen.getByText(t("panelesDatos.gestor.seccion.comoColorea")).closest("section");
  if (!seccion) throw new Error("sin sección de lentes");
  const botones = within(seccion).getAllByRole("button");
  return new Map(botones.map((b) => [(b.textContent ?? "").replace(BETA_ENTERA, "").trim(), b]));
}

const llevaEtiqueta = (el: HTMLElement) => within(el).queryByText(BETA) !== null;

describe("EtiquetaBeta", () => {
  it("sale con un dominio en beta y no con uno estable, el núcleo ni uno que no existe", () => {
    for (const [dominio, sale] of [
      [manifiestoHistorico.id, true],
      [SINT.beta, true],
      [manifiestoElectoral.id, false],
      [SINT.estable, false],
      [null, false],
      [undefined, false],
      ["inventado", false],
    ] as const) {
      const { container } = render(<EtiquetaBeta dominio={dominio} />);
      expect(container.textContent !== "", String(dominio)).toBe(sale);
      cleanup();
    }
  });

  it("explica que está en pruebas: al pasar el ratón y al lector de pantalla", () => {
    render(
      <button>
        Gobierno
        <EtiquetaBeta dominio={manifiestoHistorico.id} />
      </button>,
    );
    const etiqueta = screen.getByText(BETA);
    expect(etiqueta.getAttribute("title")).toBe(t("dominios.etiquetaBeta.ayuda"));
    expect(screen.getByRole("button").textContent).toBe(`Gobierno ${BETA_ENTERA}`);
    expect(screen.getByRole("button", { name: `Gobierno ${BETA_ENTERA}` })).toBeTruthy();
  });
});

describe("un dominio sintético en beta lleva la etiqueta sin código para él", () => {
  it("en la lista de lentes del Gestor: junto a la suya y a Gobierno; no junto a la del estable ni al mapa político", () => {
    const lentes = lentesDelGestor();
    const deBeta = lentes.get(rotulo(SINT.rotuloBeta));
    const deEstable = lentes.get(rotulo(SINT.rotuloEstable));
    if (!deBeta || !deEstable) throw new Error(`faltan las lentes sintéticas: ${[...lentes.keys()].join(", ")}`);
    expect(llevaEtiqueta(deBeta)).toBe(true);
    expect(llevaEtiqueta(deEstable)).toBe(false);
    const conEtiqueta = [...lentes].filter(([, b]) => llevaEtiqueta(b)).map(([r]) => r);
    expect(conEtiqueta.sort()).toEqual([t("nucleo.lens.gobierno.label"), rotulo(SINT.rotuloBeta)].sort());
  });

  it("en el selector de fronteras: junto a su cartografía y a la histórica; no junto a la del estable ni la moderna", async () => {
    montar(<FuenteFronterasSelector />);
    fireEvent.click(await screen.findByTitle(t("mapa.fuenteFronteras.ayuda")));
    const opcion = (sourceId: string) => screen.getByTestId(`fuente-${sourceId}`);
    expect(llevaEtiqueta(opcion(SINT.mapaBeta))).toBe(true);
    expect(llevaEtiqueta(opcion(OHM.sourceId))).toBe(true);
    expect(llevaEtiqueta(opcion(SINT.mapaEstable))).toBe(false);
    expect(llevaEtiqueta(opcion(CGAZ.sourceId))).toBe(false);
  });
});
