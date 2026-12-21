// La incidencia 51, que ninguna cartografía puede reproducir (generalización, fase 2, E5).
//
// La issue: con fronteras históricas y sin métrica, la app seguía siendo electoral (pedía los
// resultados de España, el Inspector enseñaba sus secciones y la leyenda sus partidos). La
// arreglaba un parche por cartografía (`dominioEnMapa`). Desde E5 «sin dato» es un estado propio
// y el dominio sale de la medida o de la lente: sin una medida electoral explícita no hay nada
// electoral, sea cual sea la cartografía.
//
// Sin dato, con las 7 cartografías de la matriz de la fase 0 y una inventada, sin año y en 1500,
// y con la lente del mapa político, la del Gobierno o una electoral rancia (la del ganador,
// puesta tal cual en el store, sin pasar por las acciones que la casan con el dato):
//   · ninguna petición electoral (el resultado por `/api/datos` y la lista del catálogo electoral; antes de
//     P11, `/api/results`, `/api/elections` y `/api/simulador-baseline`);
//   · el Inspector sin secciones electorales (ningún resultado, preset y campos no electorales);
//   · la leyenda sin partidos.
// Y lo mismo con una medida electoral EXPLÍCITA (el resultado, un % de votos, la participación,
// el ganador en otra elección) sobre las cuatro cartografías históricas, llegue por un enlace o
// por las acciones del store: ninguna la admite y la vista cae a sin dato con el mapa político.

import { cleanup, render, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { dominioDeMedida } from "@/lib/core/dominioActivo";
import type { Lens, QueryMetric } from "@/lib/store/types";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { useInspectorVista } from "@/lib/hooks/useInspectorVista";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { useResultadoActivo } from "@/lib/dominios/electoral/useResultadoActivo";
import { ContenidoLeyenda } from "@/components/map/MapLegend";
import { t } from "@/lib/i18n";
import { paramsAVista } from "@/lib/vista/urlVista";
import { SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import { instalarRedDoble, trasCalma } from "./_redDoble";

const FUENTES: ReadonlyArray<string | null> = [
  null,
  "geoboundaries_cgaz",
  "natural_earth",
  "openhistoricalmap",
  "cliopatria",
  "cshapes_2_0",
  "historical_basemaps",
  "fuente_inventada",
];
const ANIOS: ReadonlyArray<string | null> = [null, "1500"];
const LENTES: ReadonlyArray<[string, Lens]> = [
  ["politico", { kind: "politico" }],
  ["gobierno", { kind: "gobierno" }],
  ["ganador (rancia)", { kind: "ganador" }],
];

// Desde P11 lo electoral es el resultado por `/api/datos` (votos con su jurisdicción) y la lista de
// elecciones del catálogo electoral; las tres rutas viejas se borraron (y siguen sin poder pedirse).
const ELECTORAL = /^\/api\/(results|elections|simulador-baseline)(\?|$)|^\/api\/catalogo\?dominio=electoral|^\/api\/datos\?.*jurisdiccion/;
const SIN_EXTRA: QueryMetric[] = [];
const INICIAL = useAppStore.getState();

const CASOS = FUENTES.flatMap((fuente) =>
  ANIOS.flatMap((asOf) => LENTES.map(([nombre, lens]) => [`${fuente ?? "moderna"} · ${asOf ?? "hoy"} · ${nombre}`, fuente, asOf, lens] as const)),
);

beforeEach(() => {
  useAppStore.setState(INICIAL, true);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
});

const HISTORICAS = ["openhistoricalmap", "cliopatria", "cshapes_2_0", "historical_basemaps"] as const;
/** Medidas electorales explícitas, con su texto de enlace (`d=`). */
const EXPLICITAS: ReadonlyArray<[string, QueryMetric]> = [
  ["resultado", { kind: "resultado" }],
  ["pct_votos:PP", { kind: "pct_votos", sigla: "PP" }],
  ["participacion", { kind: "participacion" }],
  ["ganador_en:generales-2019-11-10", { kind: "ganador_en", periodo: "generales-2019-11-10" }],
];
const CASOS_EXPLICITOS = HISTORICAS.flatMap((fuente) =>
  EXPLICITAS.map(([texto, metrica]) => [`${texto} sobre ${fuente}`, texto, metrica, fuente] as const),
);

/**
 * Monta lo que pinta y pide la vista (el punto único, el dato del mapa, el Inspector, el dominio
 * y la leyenda) y comprueba que nada es electoral.
 */
async function nadaElectoral() {
  const red = instalarRedDoble();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  const { result, unmount } = renderHook(
    () => {
      useTerritoryData();
      useDatoActivo({ extra: SIN_EXTRA });
      return { resultado: useResultadoActivo(), activo: useDominioActivo(), inspector: useInspectorVista() };
    },
    { wrapper },
  );
  const leyenda = render(<ContenidoLeyenda />, { wrapper });
  await trasCalma(qc);

  // Ninguna petición electoral.
  expect(red.pedidas().filter((u) => ELECTORAL.test(u))).toEqual([]);

  // El Inspector, sin secciones electorales: no se mira ningún resultado, el preset no es el
  // electoral y ninguno de sus campos es una medida electoral.
  expect(result.current.resultado).toBe(false);
  expect(result.current.activo?.id ?? null).not.toBe("electoral");
  expect(result.current.inspector.presetId).not.toBe("elecciones");
  const electorales = result.current.inspector.items.filter(
    (it) => it.tipo === "campo" && dominioDeMedida(it.metrica as QueryMetric) === "electoral",
  );
  expect(electorales).toEqual([]);

  // La leyenda, sin partidos.
  const texto = leyenda.container.textContent ?? "";
  expect(texto).not.toContain(t("mapa.leyendaMapa.partidoGanador", undefined, "es"));
  expect(texto).not.toContain(t("mapa.leyendaMapa.ganadorVentaja", undefined, "es"));

  unmount();
  leyenda.unmount();
  qc.clear();
}

/** La vista sin dato con la cartografía, el año y la lente del caso, puesta tal cual. */
function ponerVista(fuente: string | null, asOf: string | null, lens: Lens) {
  useAppStore.setState({
    dato: DATO_INICIAL,
    lens,
    nivel: "pais",
    drillPath: [],
    fuenteFronteras: fuente,
    asOf,
    vistaUrlPendiente: false,
  });
}

describe("#51 no se reproduce con ninguna cartografía (sin dato)", () => {
  it.each(CASOS)("%s", async (_id, fuente, asOf, lens) => {
    ponerVista(fuente, asOf, lens);
    await nadaElectoral();
  }, 30_000);

  it("y por las acciones del store la lente rancia no llega a quedarse", () => {
    for (const fuente of FUENTES) {
      useAppStore.setState(INICIAL, true);
      useAppStore.setState({ lens: { kind: "ganador" } });
      useAppStore.getState().setFuenteFronteras(fuente);
      expect(useAppStore.getState().dato.metrica, String(fuente)).toBeNull();
      expect(useAppStore.getState().lens, String(fuente)).toEqual({ kind: "politico" });
    }
  });

  it("una medida electoral explícita sobre fronteras históricas, puesta TAL CUAL en el store, tampoco", async () => {
    // Sin pasar por las acciones (que la quitarían): el dominio activo mira la cartografía.
    useAppStore.setState({
      dato: { ...DATO_INICIAL, metrica: { kind: "pct_votos", sigla: "PP" } },
      lens: { kind: "politico" },
      nivel: "pais",
      fuenteFronteras: "cliopatria",
      asOf: "1500",
      vistaUrlPendiente: false,
    });
    const red = instalarRedDoble();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result, unmount } = renderHook(
      () => {
        useTerritoryData();
        return { resultado: useResultadoActivo(), activo: useDominioActivo() };
      },
      { wrapper },
    );
    await trasCalma(qc);
    expect(red.pedidas().filter((u) => ELECTORAL.test(u))).toEqual([]);
    expect(result.current.resultado).toBe(false);
    expect(result.current.activo).toBeNull();
    unmount();
    qc.clear();
  });

  it("control: con el resultado electoral explícito y la cartografía moderna, sí es electoral", async () => {
    useAppStore.getState().setDato({ metrica: { kind: "resultado" } });
    useAppStore.setState({ nivel: "provincia", vistaUrlPendiente: false });
    const red = instalarRedDoble();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result, unmount } = renderHook(
      () => {
        useTerritoryData();
        return useResultadoActivo();
      },
      { wrapper },
    );
    await trasCalma(qc);
    expect(result.current).toBe(true);
    expect(red.pedidas().some((u) => u.startsWith("/api/datos?") && u.includes("jurisdiccion"))).toBe(true);
    unmount();
    qc.clear();
  });
});

describe("#51 tampoco con una medida electoral explícita (las cuatro cartografías históricas)", () => {
  // Por un enlace, como `useVistaUrl`: `/?d=<medida>&fr=<fuente>&as=1500&n=pais`.
  it.each(CASOS_EXPLICITOS)("enlace: %s", async (_id, texto, _metrica, fuente) => {
    const { vista } = paramsAVista(new URLSearchParams(`d=${texto}&fr=${fuente}&as=1500&n=pais`));
    useAppStore.getState().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista });
    useAppStore.getState().marcarVistaUrlAplicada();
    expect(useAppStore.getState().dato.metrica).toBeNull();
    expect(useAppStore.getState().lens).toEqual({ kind: "politico" });
    await nadaElectoral();
  }, 30_000);

  // Por las acciones: se elige la medida en el mapa de hoy y se pasa a las fronteras históricas.
  it.each(CASOS_EXPLICITOS)("acciones: %s", (_id, _texto, metrica, fuente) => {
    useAppStore.getState().setDato({ metrica });
    expect(useAppStore.getState().dato.metrica).toEqual(metrica);
    useAppStore.getState().setFuenteFronteras(fuente);
    const s = useAppStore.getState();
    expect(s.dato.metrica).toBeNull();
    expect(s.lens).toEqual({ kind: "politico" });
    // Si estaba en la selección de datos, espera en la lista: ninguna se pinta.
    expect(s.datoEnMapa).toBeNull();
    // Y elegirla ya sobre esas fronteras tampoco la pone.
    s.setDato({ metrica });
    expect(useAppStore.getState().dato.metrica).toBeNull();
    expect(useAppStore.getState().datoEnMapa).toBeNull();
  });
});
