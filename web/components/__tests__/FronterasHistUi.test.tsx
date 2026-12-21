/**
 * Lo que se ve de las fuentes históricas: el selector con su licencia, la leyenda con el texto
 * literal de cada una, la instantánea, el aviso del mapa vacío y las dos fichas. Lo histórico es
 * de un dominio en beta: sus cartografías y las cabeceras de sus fichas llevan la etiqueta.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import FuenteFronterasSelector from "@/components/map/FuenteFronterasSelector";
import { AvisoFronterasHist, LeyendaFronterasHist } from "@/components/map/LeyendaFronterasHist";
import { CreditosFuentes } from "@/components/procedencia/CreditosFuentes";
import SeccionFuentesEntidad from "@/lib/dominios/historico/ui/SeccionFuentesEntidad";
import SeccionUnidadHist from "@/lib/dominios/historico/ui/SeccionUnidadHist";
import { useAppStore } from "@/lib/store";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import { creditosDeFronteras } from "@/lib/dominios/historico/atribucionFronteras";
import { enlaceExploradorDeFeature } from "@/lib/core/menuUbicacion";
import { unidadesDeGeom } from "@/lib/core/unidadesDeLente";
import { LENTE_GOBIERNO } from "@/lib/dominios/historico/descriptoresLente";
import { t } from "@/lib/i18n";
import type { Hierarchy } from "@/lib/core/hierarchy";
import type { FuenteHistDeEntidad } from "@/lib/types";
import {
  ATRIBUCION_CLIOPATRIA,
  ATRIBUCION_CSHAPES,
  ATRIBUCION_HBM,
  AVISO_CSHAPES,
  AVISO_HBM,
  CGAZ,
  CLIOPATRIA,
  CSHAPES,
  HBM,
  OHM,
} from "@/lib/__tests__/fixturesFronterasHist";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

let catalogo = [CGAZ, OHM, CLIOPATRIA, CSHAPES, HBM];
const BETA = t("dominios.etiquetaBeta.texto");
let respuestas: Record<string, unknown>;
let fuentesEntidad: FuenteHistDeEntidad[];

function montar(ui: ReactElement) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={cliente}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  catalogo = [CGAZ, OHM, CLIOPATRIA, CSHAPES, HBM];
  respuestas = {};
  fuentesEntidad = [];
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.startsWith("/api/geom/fuentes")) {
      return new Response(JSON.stringify({ fuentes: catalogo, porDefecto: CGAZ.sourceId }));
    }
    if (url.startsWith("/api/hist/fuentes-entidad")) return new Response(JSON.stringify({ fuentes: fuentesEntidad }));
    const fuente = new URL(url, "http://x").searchParams.get("cartografia") ?? "";
    if (!(fuente in respuestas)) return new Response("{}", { status: 400 });
    return new Response(JSON.stringify(respuestas[fuente]));
  });
  useAppStore.setState({ nivel: "pais", fuenteFronteras: null, segundaOpinion: null, asOf: null, lens: { kind: "politico" } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const fc = (features: unknown[], extra: Record<string, unknown> = {}) => ({ type: "FeatureCollection", features, ...extra });
const feature = (props: Record<string, unknown>) => ({ type: "Feature", id: "x", properties: props, geometry: null });

async function abrirSelector() {
  montar(<FuenteFronterasSelector />);
  fireEvent.click(await screen.findByTitle(t("mapa.fuenteFronteras.ayuda")));
}

describe("selector de fuente", () => {
  it("cada fuente propia enseña licencia, condiciones y enlaces sin abrir nada más", async () => {
    await abrirSelector();
    const cshapes = within(screen.getByTestId("fuente-cshapes_2_0"));
    expect(cshapes.getByText("CC-BY-NC-SA-4.0")).toBeTruthy();
    expect(cshapes.getByText(t("fronterasHist.selector.noComercial"))).toBeTruthy();
    expect(cshapes.getByText(t("fronterasHist.selector.compartirIgual"))).toBeTruthy();
    expect(cshapes.getByText(AVISO_CSHAPES)).toBeTruthy();
    expect((cshapes.getByText(t("fronterasHist.selector.enlaceLicencia")) as HTMLAnchorElement).href).toBe(CSHAPES.licenciaUrl);

    const hbm = within(screen.getByTestId("fuente-historical_basemaps"));
    expect(hbm.getByText(t("fronterasHist.selector.copyleft"))).toBeTruthy();
    expect((hbm.getByText(t("fronterasHist.selector.enlaceCodigo")) as HTMLAnchorElement).href).toBe(HBM.codigoUrl);
    expect(hbm.getByText(new RegExp(t("fronterasHist.selector.instantaneas")))).toBeTruthy();

    const clio = within(screen.getByTestId("fuente-cliopatria"));
    expect(clio.queryByText(t("fronterasHist.selector.noComercial"))).toBeNull();
    expect(clio.getByText(t("fronterasHist.selector.sinIndicadores"))).toBeTruthy();
  });

  it("las cartografías históricas llevan la etiqueta beta, junto a su nombre; la moderna no", async () => {
    await abrirSelector();
    for (const f of [OHM, CLIOPATRIA, CSHAPES, HBM]) {
      const etiqueta = within(screen.getByTestId(`fuente-${f.sourceId}`)).getByText(BETA);
      expect(etiqueta.parentElement?.firstChild?.textContent, f.sourceId).toBe(f.nombre);
      expect(etiqueta.getAttribute("title")).toBe(t("dominios.etiquetaBeta.ayuda"));
    }
    expect(within(screen.getByTestId(`fuente-${CGAZ.sourceId}`)).queryByText(BETA)).toBeNull();
  });

  it("una cartografía moderna no lleva rótulo de indicadores", async () => {
    await abrirSelector();
    expect(within(screen.getByTestId(`fuente-${CGAZ.sourceId}`)).queryByText(t("fronterasHist.selector.sinIndicadores"))).toBeNull();
  });

  it("no es un listbox: los enlaces dentro de una opción no le llegarían al lector de pantalla", async () => {
    await abrirSelector();
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.queryAllByRole("option")).toEqual([]);
    const opcion = within(screen.getByTestId("fuente-cshapes_2_0"));
    const boton = opcion.getByRole("button", { pressed: false });
    const descripcion = document.getElementById(boton.getAttribute("aria-describedby") ?? "");
    expect(descripcion?.textContent).toContain(AVISO_CSHAPES);
    expect(within(screen.getByTestId(`fuente-${CGAZ.sourceId}`)).getByRole("button", { pressed: true })).toBeTruthy();
  });

  it("los enlaces no están dentro del botón de la opción", async () => {
    await abrirSelector();
    for (const a of within(screen.getByTestId("fuente-historical_basemaps")).getAllByRole("link")) {
      expect(a.closest("button")).toBeNull();
    }
  });

  it("elegir una fuente propia la guarda y pone año", async () => {
    await abrirSelector();
    fireEvent.click(within(screen.getByTestId("fuente-cliopatria")).getByRole("button"));
    expect(useAppStore.getState().fuenteFronteras).toBe("cliopatria");
    expect(useAppStore.getState().asOf).toBe("1900");
  });

  it("con el flag apagado la lista no trae las no comerciales: tampoco se ofrecen", async () => {
    catalogo = [CGAZ, OHM, CLIOPATRIA];
    useAppStore.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST, asOf: "1900" });
    await abrirSelector();
    expect(screen.queryByTestId("fuente-cshapes_2_0")).toBeNull();
    const opciones = within(screen.getByTestId("segunda-opinion")).getAllByRole("option").map((o) => o.textContent);
    expect(opciones).toEqual([t("fronterasHist.segunda.ninguna"), CLIOPATRIA.nombre]);
  });
});

describe("control de segunda opinión", () => {
  it("con un mapa moderno no existe", async () => {
    await abrirSelector();
    expect(screen.queryByTestId("segunda-opinion")).toBeNull();
  });

  it("con uno histórico ofrece las otras fuentes históricas, no la activa ni las modernas", async () => {
    useAppStore.setState({ fuenteFronteras: "cliopatria", asOf: "1500" });
    await abrirSelector();
    const select = within(screen.getByTestId("segunda-opinion")).getByRole("combobox") as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(["", OHM.sourceId, CSHAPES.sourceId, HBM.sourceId]);
    fireEvent.change(select, { target: { value: CSHAPES.sourceId } });
    expect(useAppStore.getState().segundaOpinion).toBe(CSHAPES.sourceId);
    fireEvent.change(select, { target: { value: "" } });
    expect(useAppStore.getState().segundaOpinion).toBeNull();
  });
});

describe("leyenda", () => {
  it.each([
    ["cliopatria", ATRIBUCION_CLIOPATRIA, CLIOPATRIA.licenciaUrl, null],
    ["cshapes_2_0", ATRIBUCION_CSHAPES, CSHAPES.licenciaUrl, AVISO_CSHAPES],
    ["historical_basemaps", ATRIBUCION_HBM, HBM.licenciaUrl, AVISO_HBM],
  ])("%s: texto literal, enlaces y aviso", async (fuente, atribucion, licenciaUrl, aviso) => {
    respuestas[fuente] = fc([feature({ clave: "a" })]);
    useAppStore.setState({ fuenteFronteras: fuente, asOf: "1900" });
    montar(<LeyendaFronterasHist />);
    expect((await screen.findByTestId("leyenda-atribucion")).textContent).toBe(atribucion);
    const licencia = screen.getByText(t("fronterasHist.selector.enlaceLicencia")) as HTMLAnchorElement;
    expect(licencia.href).toBe(licenciaUrl);
    expect(screen.getByText(t("fronterasHist.selector.enlaceOrigen"))).toBeTruthy();
    if (aviso) expect(screen.getByText(aviso)).toBeTruthy();
    expect(screen.getByTestId("leyenda-sin-indicadores").textContent).toBe(t("fronterasHist.leyenda.sinIndicadores"));
  });

  it("instantánea: dice cuál se ve, y nunca «la más cercana»", async () => {
    respuestas.historical_basemaps = fc([feature({ clave: "a", instantanea: 1880 })], { fecha_efectiva: "1880-07-01" });
    useAppStore.setState({ fuenteFronteras: "historical_basemaps", asOf: "1900" });
    montar(<LeyendaFronterasHist />);
    const r = await screen.findByTestId("leyenda-instantanea");
    expect(r.textContent).toBe(t("fronterasHist.leyenda.instantanea", { fuente: "Historical Basemaps", anio: "1880" }));
    expect(r.textContent).not.toMatch(/cercan/i);
  });

  it("antes de la primera instantánea, un mensaje en la leyenda y sobre el mapa", async () => {
    respuestas.historical_basemaps = fc([], { fecha_efectiva: null });
    useAppStore.setState({ fuenteFronteras: "historical_basemaps", asOf: "-5000" });
    montar(
      <>
        <LeyendaFronterasHist />
        <AvisoFronterasHist />
      </>,
    );
    const esperado = t("fronterasHist.aviso.antesDePrimera", { fuente: "Historical Basemaps", anio: t("tiempo.anioAC", { anio: 5000 }) });
    expect((await screen.findByTestId("aviso-fronteras-hist")).textContent).toBe(esperado);
    expect(screen.getByTestId("leyenda-vacio").textContent).toBe(esperado);
  });

  it("una segunda opinión sin lindes de esa fecha lo dice, en vez de una muestra de trazo que no se ve", async () => {
    respuestas.cliopatria = fc([feature({ clave: "a" })]);
    respuestas.cshapes_2_0 = fc([]);
    useAppStore.setState({ fuenteFronteras: "cliopatria", segundaOpinion: "cshapes_2_0", asOf: "1500" });
    montar(<LeyendaFronterasHist />);
    expect((await screen.findByTestId("leyenda-segunda-vacia")).textContent).toBe(
      t("fronterasHist.leyenda.segundaSinLindes", { anio: "1500" }),
    );
    // No es la principal la que está vacía: el mapa enseña algo y no hay aviso de mapa vacío.
    expect(screen.queryByTestId("leyenda-vacio")).toBeNull();
  });

  it("en móvil el aviso deja libre la columna de los controles de zoom", async () => {
    respuestas.cshapes_2_0 = fc([]);
    useAppStore.setState({ fuenteFronteras: "cshapes_2_0", asOf: "1500" });
    montar(<AvisoFronterasHist />);
    expect((await screen.findByTestId("aviso-fronteras-hist")).className).toContain("max-sm:right-14");
  });

  it("con lindes en la segunda opinión no dice que le falten", async () => {
    respuestas.cliopatria = fc([feature({ clave: "a" })]);
    respuestas.cshapes_2_0 = fc([feature({ clave: "b" })]);
    useAppStore.setState({ fuenteFronteras: "cliopatria", segundaOpinion: "cshapes_2_0", asOf: "1938" });
    montar(<LeyendaFronterasHist />);
    await screen.findByTestId("leyenda-segunda");
    await waitFor(() => expect(screen.getAllByTestId("leyenda-atribucion").length).toBe(2));
    expect(screen.queryByTestId("leyenda-segunda-vacia")).toBeNull();
  });

  it("OHM sola no añade nada, y con segunda opinión enseña el trazo y su atribución", async () => {
    respuestas.openhistoricalmap = fc([feature({ clave: "a" })]);
    respuestas.cliopatria = fc([feature({ clave: "b" })]);
    useAppStore.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST, asOf: "1500" });
    const { unmount, container } = montar(<LeyendaFronterasHist />);
    await waitFor(() => expect(container.textContent).toBe(""));
    unmount();

    useAppStore.setState({ segundaOpinion: "cliopatria" });
    montar(<LeyendaFronterasHist />);
    expect((await screen.findByTestId("leyenda-segunda")).textContent).toBe(
      t("fronterasHist.leyenda.segundaPunteada", { fuente: CLIOPATRIA.nombre }),
    );
    expect(within(screen.getByTestId("leyenda-fuente-cliopatria")).getByText(ATRIBUCION_CLIOPATRIA)).toBeTruthy();
    // OHM no es una interpretación: sus datos sí casan, y no se dice lo contrario.
    expect(screen.queryByTestId("leyenda-sin-indicadores")).toBeNull();
  });
});

describe("créditos", () => {
  it("el desplegable lleva la fuente, su texto literal y su licencia; la línea, el literal", () => {
    const fronteras = creditosDeFronteras(HBM, CSHAPES);
    render(
      <CreditosFuentes
        creditos={{ lineas: [ATRIBUCION_HBM, ATRIBUCION_CSHAPES], geom: null, dominio: [], datos: [], fronteras }}
      />,
    );
    const boton = screen.getByRole("button");
    expect(boton.textContent).toContain(ATRIBUCION_HBM);
    fireEvent.click(boton);
    expect(within(screen.getByTestId("creditos-fronteras-historical_basemaps")).getByText(AVISO_HBM)).toBeTruthy();
    expect(within(screen.getByTestId("creditos-fronteras-cshapes_2_0")).getByText(ATRIBUCION_CSHAPES)).toBeTruthy();
  });
});

describe("ficha de una unidad sin entidad", () => {
  const unidad = {
    clave: "cliopatria-roma",
    nombre: "Imperio romano",
    entidad_id: null,
    fuente: "cliopatria",
    licencia: "CC-BY-4.0",
    src_ref: "cliopatria:roma",
    vigencia_desde: "0027-01-01 BC",
    vigencia_hasta: "0395-01-01",
    precision: "year",
    instantanea: null,
  };

  beforeEach(() => {
    respuestas.cliopatria = fc([feature(unidad)]);
    useAppStore.setState({ fuenteFronteras: "cliopatria", asOf: "100" });
  });

  it("dice nombre, fuente, vigencia y licencia, y que no es ninguna entidad", async () => {
    montar(<SeccionUnidadHist propiedades={unidad} />);
    const ficha = within(await screen.findByTestId("ficha-unidad-hist"));
    expect(ficha.getByText("Imperio romano")).toBeTruthy();
    await waitFor(() => expect(ficha.getByText(CLIOPATRIA.nombre)).toBeTruthy());
    expect(ficha.getByText(t("fronterasHist.unidad.vigencia"))).toBeTruthy();
    expect(ficha.getByText("CC-BY-4.0")).toBeTruthy();
    expect(ficha.getByText("cliopatria:roma")).toBeTruthy();
    expect(ficha.getByText(ATRIBUCION_CLIOPATRIA)).toBeTruthy();
    expect(ficha.getByTestId("unidad-sin-entidad").textContent).toBe(t("fronterasHist.unidad.sinEntidad"));
    expect(ficha.queryByRole("link", { name: t("fronterasHist.unidad.verEntidad") })).toBeNull();
    // La cabecera, con la etiqueta beta del dominio histórico.
    expect(within(ficha.getByText(t("fronterasHist.unidad.titulo"))).getByText(BETA)).toBeTruthy();
  });

  it("el menú no enlaza al explorador ni el gobierno pregunta por ella: no se inventa una entidad", () => {
    expect(enlaceExploradorDeFeature(unidad.clave, unidad, "pais", {} as Hierarchy)).toBeNull();
    expect(unidadesDeGeom({ features: [{ properties: unidad }] }, "pais", (c) => LENTE_GOBIERNO.admiteCartografia(c)).size).toBe(0);
  });

  it("la certeza va traducida, no el valor crudo de la fuente", async () => {
    montar(<SeccionUnidadHist propiedades={{ ...unidad, certainty: "approximate" }} />);
    const ficha = within(await screen.findByTestId("ficha-unidad-hist"));
    expect(ficha.getByText(t("fronterasHist.valores.certeza.approximate"))).toBeTruthy();
    expect(ficha.queryByText("approximate")).toBeNull();
  });

  it("con instantánea enseña el año de la foto en vez de una vigencia", async () => {
    montar(<SeccionUnidadHist propiedades={{ ...unidad, instantanea: 1880 }} />);
    const ficha = within(await screen.findByTestId("ficha-unidad-hist"));
    expect(ficha.getByText(t("fronterasHist.unidad.instantanea"))).toBeTruthy();
    expect(ficha.getByText("1880")).toBeTruthy();
    expect(ficha.queryByText(t("fronterasHist.unidad.vigencia"))).toBeNull();
  });
});

describe("ficha de una unidad con entidad", () => {
  const unidad = { clave: "cliopatria-roma", nombre: "Imperio romano", entidad_id: 77, fuente: "cliopatria" };

  it("enlaza a su entidad, y el menú también", async () => {
    montar(<SeccionUnidadHist propiedades={unidad} />);
    const ficha = within(await screen.findByTestId("ficha-unidad-hist"));
    const enlace = ficha.getByRole("link", { name: t("fronterasHist.unidad.verEntidad") }) as HTMLAnchorElement;
    expect(enlace.getAttribute("href")).toBe("/explorador/entidad%3Aid%3A77");
    expect(ficha.queryByTestId("unidad-sin-entidad")).toBeNull();
    expect(enlaceExploradorDeFeature(unidad.clave, unidad, "pais", {} as Hierarchy)).toContain("entidad");
    // La equivalencia sirve para enlazar la ficha, no para pintar datos de otro sobre estas lindes.
    expect(unidadesDeGeom({ features: [{ properties: unidad }] }, "pais", (c) => LENTE_GOBIERNO.admiteCartografia(c)).size).toBe(0);
  });
});

describe("«Qué dice cada fuente»", () => {
  const fila = (over: Partial<FuenteHistDeEntidad>): FuenteHistDeEntidad => ({
    interpretacion: "cliopatria",
    fuente: "Cliopatria (Seshat)",
    nombre: "Roman Empire",
    codigo: "cliopatria-roma",
    vigenciaDesde: "0027-01-01 BC",
    vigenciaHasta: "0395-01-01",
    precision: "year",
    certainty: null,
    srcRef: "cliopatria:roma",
    locator: null,
    licencia: "CC-BY-4.0",
    licenciaUrl: "https://creativecommons.org/licenses/by/4.0/",
    atribucion: ATRIBUCION_CLIOPATRIA,
    aviso: null,
    origenUrl: "https://doi.org/10.5281/zenodo.23128623",
    relacion: "misma",
    metodo: "wikidata",
    evidencia: "Q2277",
    iou: 0.81,
    confidence: "alta",
    ...over,
  });
  const ohm = fila({
    interpretacion: FUENTE_FRONTERAS_HIST,
    fuente: "OpenHistoricalMap",
    nombre: "Imperium Romanum",
    atribucion: "OpenHistoricalMap contributors",
    srcRef: "ohm_relation:123",
    relacion: null,
    metodo: null,
    evidencia: null,
    iou: null,
    confidence: null,
  });

  it("lado a lado, cada una con su nombre, procedencia, licencia y evidencia", async () => {
    fuentesEntidad = [ohm, fila({})];
    montar(<SeccionFuentesEntidad entidadId={77} asOf="100" />);
    const titulo = await screen.findByText(t("fronterasHist.entidad.titulo"));
    expect(within(titulo).getByText(BETA)).toBeTruthy();
    const clio = within(screen.getByTestId("fuente-entidad-cliopatria"));
    expect(clio.getByText("Roman Empire")).toBeTruthy();
    expect(clio.getByText("cliopatria:roma")).toBeTruthy();
    expect(clio.getByText(ATRIBUCION_CLIOPATRIA)).toBeTruthy();
    expect((clio.getByText("CC-BY-4.0") as HTMLAnchorElement).href).toBe("https://creativecommons.org/licenses/by/4.0/");
    expect(clio.getByText("Q2277")).toBeTruthy();
    expect(clio.getByText("alta")).toBeTruthy();
    const delOhm = within(screen.getByTestId("fuente-entidad-openhistoricalmap"));
    expect(delOhm.getByText("Imperium Romanum")).toBeTruthy();
    expect(delOhm.getByText("ohm_relation:123")).toBeTruthy();
    // OHM es la referencia: no tiene evidencia de equivalencia, y no se pinta una fila vacía.
    expect(delOhm.queryByText(t("fronterasHist.entidad.evidencia"))).toBeNull();
  });

  it("los valores de la equivalencia salen legibles, y lo que no se conoce, crudo", async () => {
    fuentesEntidad = [fila({ certainty: "approximate", metodo: "nombre_vigencia_iou", confidence: "possible", relacion: "misma" })];
    montar(<SeccionFuentesEntidad entidadId={77} asOf="100" />);
    const clio = within(await screen.findByTestId("fuente-entidad-cliopatria"));
    expect(clio.getByText(t("fronterasHist.valores.certeza.approximate"))).toBeTruthy();
    expect(clio.getByText(t("fronterasHist.valores.metodo.nombre_vigencia_iou"))).toBeTruthy();
    expect(clio.getByText(t("fronterasHist.valores.confianza.possible"))).toBeTruthy();
    expect(clio.getByText(t("fronterasHist.valores.relacion.misma"))).toBeTruthy();
    expect(clio.queryByText("nombre_vigencia_iou")).toBeNull();
  });

  it("si solo responde OHM no hay nada que comparar", async () => {
    fuentesEntidad = [ohm];
    const { container } = montar(<SeccionFuentesEntidad entidadId={77} asOf="100" />);
    await waitFor(() => expect(container.textContent).toBe(""));
  });

  it("sin entidad o sin año no pregunta", () => {
    const { container, rerender } = montar(<SeccionFuentesEntidad entidadId={null} asOf="100" />);
    expect(container.textContent).toBe("");
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <SeccionFuentesEntidad entidadId={77} asOf={null} />
      </QueryClientProvider>,
    );
    expect(container.textContent).toBe("");
  });
});
