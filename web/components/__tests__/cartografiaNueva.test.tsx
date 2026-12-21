/**
 * Una cartografía nueva entra por la BD, no por el código (fase 6, § 8.1 del plan; primera mitad, H1).
 *
 * Con el catálogo doblado (`geo.v_cartografia` con una cartografía inventada con fecha, de un dominio
 * en beta): llega al registro del navegador por el bloque de arranque, el adaptador de
 * `/api/geom/fuentes` la deja pasar, el selector la lista con la etiqueta «beta», y el catálogo fija
 * su año por defecto y su eje. Su id solo aparece en este test.
 *
 * Segunda mitad (H3b): los componentes la tratan por sus capacidades, como a cualquier otra con fecha
 * (el Gestor avisa de que no pinta indicadores, la leyenda lleva la etiqueta del dominio y no cuenta
 * una cobertura que no es suya) y su id no aparece en ningún fichero de `components/` ni `lib/`.
 * Lo del store (abrir la cartografía en SU `anioDefecto`, la cinta, la URL) es de H3a.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import FuenteFronterasSelector from "@/components/map/FuenteFronterasSelector";
import GestorDatosPanel from "@/components/panels/GestorDatosPanel";
import { ContenidoLeyenda } from "@/components/map/MapLegend";
import { rotuloCobertura } from "@/lib/core/historico";
import { useAppStore } from "@/lib/store";
import { t } from "@/lib/i18n";
import fixture from "@/lib/__tests__/fixtures/metaDato.json";
import { CGAZ } from "@/lib/__tests__/fixturesFronterasHist";
import { anioDefectoDe, cartografiaDe, cartografiasConFecha, registrarCartografias, tieneFecha, type EntradaCartografia } from "@/lib/core/cartografia";
import { metaDatoDe, registrarMetaDato, type MetaDato } from "@/lib/core/metaDato";
import { entradasDeFilas, type FilaVCartografia } from "@/lib/catalogo/cartografias";
import { fuentesOfrecidas, servirTemaCartografias } from "@/lib/catalogo/temaCartografias";
import { manifiestoHistorico } from "@/lib/dominios/historico/manifiesto";
import type { FuenteFronteras } from "@/lib/queries";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
// Lo que el Gestor y la leyenda piden a la red y no hace falta aquí (lo mismo que `EtiquetaBeta.test.tsx`
// y `FronterasHistMapa.test.tsx`): la vista es la de un año con la cartografía nueva.
const COBERTURA = vi.hoisted(() => ({ anio: 1750, pct: 62, km2: null, nLindes: 10, nSinFecha: 0 }));
vi.mock("@/lib/query/useHistorico", () => ({
  useHistorico: () => ({ activo: true, cobertura: COBERTURA, anioActivo: 1750 }),
}));
vi.mock("@/lib/query/useFronterasHist", () => ({ useFronterasHist: () => ({ creditos: [], principal: null }) }));
vi.mock("@/lib/query/useCreditos", () => ({ useCreditos: () => ({}) }));
vi.mock("@/lib/hooks/useClasesDelDato", () => ({ useClasesDelDato: () => null }));
vi.mock("@/lib/query/useFuentesNombradas", () => ({ useFuentesNombradas: () => [] }));
vi.mock("@/lib/query/useFuentesComparables", () => ({
  useFuentesComparables: () => ({ a: null, nombreDe: () => "", fuentes: [] }),
}));
vi.mock("@/lib/query/useAmbito", () => ({ useAmbito: () => ({ ambito: null, ancestroDe: () => null }) }));
vi.mock("@/lib/query/useTerritoryData", () => ({
  useTerritoryData: () => ({ items: [], filasNivel: () => [], paisItems: [], itemsBase: [], extensiones: {}, ambitoDivision: null }),
}));
vi.mock("@/lib/query/territorio/useUnidadesDeLaRaiz", () => ({
  useUnidadesDeLaRaiz: () => ({ nivel: null, unidades: [], servidas: [], nombreDe: () => undefined, cargando: false }),
}));
vi.mock("@/lib/query/territorio/usePasosAmbito", () => ({
  usePasosAmbito: () => ({ pasos: [], nombreDe: () => null, unidadesVista: [] }),
  useEntraAlElegir: () => async () => false,
}));
vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: [], vocabulario: [], loading: false, completo: true }),
}));
vi.mock("@/lib/dominios/electoral/useElecciones", () => ({ useElecciones: () => ({ elecciones: [] }) }));
vi.mock("@/lib/query/useEjeTiempo", () => ({ useEjeTiempo: () => ({ anio: 1750, periodoServido: null }) }));
vi.mock("@/lib/query/useDatoActivo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/query/useDatoActivo")>()),
  useDatoActivo: () => ({
    metrica: null,
    reqProcedencia: null,
    periodoDe: () => null,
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
vi.mock("@/components/procedencia/CreditosFuentes", () => ({ CreditosFuentes: () => null }));
vi.mock("@/components/procedencia/LinajePopover", () => ({ BotonFuenteDato: () => null }));
vi.mock("@/components/map/LeyendaFuente", () => ({ LeyendaFuenteActiva: () => null }));
vi.mock("@/components/map/LeyendaGobierno", () => ({ default: () => null }));
vi.mock("@/components/map/LeyendaFronterasHist", () => ({ LeyendaFronterasHist: () => null }));

const NUEVA = "prueba_x";
const BETA = t("dominios.etiquetaBeta.texto");

const licencia = {
  licencia_spdx: "CC0-1.0", redistribuible: true, derivable: true, comercial: true, copyleft: false,
  no_comercial: false, share_alike: false, licencia_clasificacion: "evidencia",
};
/** `geo.v_cartografia` doblada: la de hoy y la nueva, con fecha, del dominio en beta. */
const FILAS: FilaVCartografia[] = [
  {
    id: CGAZ.sourceId, nombre: CGAZ.nombre, orden: 20, defecto: true, dominio: null, con_fecha: false, modo_temporal: null,
    anio_defecto: null, dato: "actual", interpretacion: null, esquemas: null, con_lindes: true, ...licencia,
  },
  {
    id: NUEVA, nombre: "Atlas de prueba", orden: 99, defecto: false, dominio: manifiestoHistorico.id, con_fecha: true,
    modo_temporal: "intervalo", anio_defecto: 1750, dato: "ninguno", interpretacion: NUEVA, esquemas: ["prx"],
    con_lindes: true, ...licencia,
  },
];
const ENTRADAS = entradasDeFilas(FILAS, [], { apagados: new Set(), permiteNoComercial: false });
const FILA_SELECTOR: FuenteFronteras = { ...CGAZ, sourceId: NUEVA, nombre: "Atlas de prueba", historica: true, cobertura: null };

let antes: readonly EntradaCartografia[] = [];
beforeAll(() => {
  antes = cartografiasConFecha();
});
afterAll(() => {
  registrarCartografias(antes);
});
beforeEach(() => {
  // El bloque de arranque de un servidor con la 187: el registro del navegador se llena de él.
  registrarMetaDato(metaDatoDe({ ...fixture, cartografias: ENTRADAS }) as MetaDato);
  const { fuentes, porDefecto } = fuentesOfrecidas([CGAZ, FILA_SELECTOR], CGAZ.sourceId);
  vi.stubGlobal("fetch", async (url: string) =>
    url.startsWith("/api/geom/fuentes") ? new Response(JSON.stringify({ fuentes, porDefecto })) : new Response("{}", { status: 400 }),
  );
  useAppStore.setState({ nivel: "pais", fuenteFronteras: null, segundaOpinion: null, asOf: null, lens: { kind: "politico" } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  registrarMetaDato(metaDatoDe(fixture) as MetaDato);
});

describe("una cartografía nueva, declarada en la BD", () => {
  it("llega al registro con sus capacidades: con fecha, del dominio en beta, su año por defecto", () => {
    const c = cartografiaDe(NUEVA);
    expect(c).toMatchObject({ conFecha: true, dominio: manifiestoHistorico.id, nombre: "Atlas de prueba" });
    expect(anioDefectoDe(c)).toBe(1750);
    expect(tieneFecha(NUEVA)).toBe(true);
  });

  it("el selector la lista con la etiqueta «beta»; la de hoy, sin ella", async () => {
    const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={cliente}>
        <FuenteFronterasSelector />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByTitle(t("mapa.fuenteFronteras.ayuda")));
    const opcion = await screen.findByTestId(`fuente-${NUEVA}`);
    expect(within(opcion).getByText(/Atlas de prueba/)).toBeTruthy();
    expect(within(opcion).getByText(BETA)).toBeTruthy();
    expect(within(screen.getByTestId(`fuente-${CGAZ.sourceId}`)).queryByText(BETA)).toBeNull();
  });

  it("el catálogo la sirve con su año por defecto y su eje", async () => {
    const r = await servirTemaCartografias(new URLSearchParams(`tema=cartografias&eje=${NUEVA}`), {
      leerCatalogo: async () => ENTRADAS,
      leerEje: async () => [{ anio: 1750, nUnidades: 4, nSinFecha: 0, pct: null }],
      ofrecidasDeAntes: async () => [],
    });
    expect(r.ok && r.cuerpo.cartografias.find((c) => c.id === NUEVA)?.anioDefecto).toBe(1750);
    expect(r.ok && r.cuerpo.eje?.map((a) => a.anio)).toEqual([1750]);
  });

  it.todo("el store la abre en su `anioDefecto` y la cinta y la URL lo siguen (segunda mitad, H3a)");
});

describe("los componentes la tratan por sus capacidades, como a cualquier otra con fecha (H3b)", () => {
  const conLa = (fuenteFronteras: string) => useAppStore.setState({ fuenteFronteras, asOf: "1750" });

  it("el Gestor dice que sus lindes no pintan indicadores (su dato es `ninguno`); con la de hoy, no", () => {
    conLa(NUEVA);
    render(<GestorDatosPanel />);
    expect(screen.getByTestId("gestor-sin-indicadores").textContent).toBe(t("fronterasHist.gestor.sinIndicadores"));
    cleanup();
    conLa(CGAZ.sourceId);
    render(<GestorDatosPanel />);
    expect(screen.queryByTestId("gestor-sin-indicadores")).toBeNull();
  });

  it("la leyenda lleva la etiqueta de su dominio en beta y no cuenta una cobertura que no es suya", () => {
    conLa(NUEVA);
    render(<ContenidoLeyenda />);
    const rotulo = screen.getByTestId("leyenda-cobertura");
    expect(within(rotulo).getByText(BETA).getAttribute("title")).toBe(t("dominios.etiquetaBeta.ayuda"));
    expect(rotulo.textContent).not.toContain(rotuloCobertura(COBERTURA));
  });

  it("su id no aparece en ningún fichero de `components/` ni `lib/` (fuera de los tests)", () => {
    const web = path.resolve(__dirname, "../..");
    const conElId: string[] = [];
    const recorrer = (dir: string) => {
      for (const nombre of readdirSync(dir)) {
        const ruta = path.join(dir, nombre);
        if (statSync(ruta).isDirectory()) {
          if (nombre !== "__tests__" && nombre !== "node_modules") recorrer(ruta);
        } else if (/\.(ts|tsx|js|mjs|json)$/.test(nombre) && !/\.test\./.test(nombre)) {
          if (readFileSync(ruta, "utf8").includes(NUEVA)) conElId.push(path.relative(web, ruta));
        }
      }
    };
    for (const raiz of ["components", "lib"]) recorrer(path.join(web, raiz));
    expect(conElId).toEqual([]);
  });
});
