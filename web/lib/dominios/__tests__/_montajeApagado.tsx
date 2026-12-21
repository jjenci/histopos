/**
 * Arnés de los tests de APAGADO de un dominio (generalización, fase 2, E17): la aplicación
 * cargada como en un build con `NEXT_PUBLIC_DOMINIOS_APAGADOS`, y montada con todo lo que pide
 * datos al abrirla, para ver QUÉ pide a la red.
 *
 * Se apaga como en producción: la variable y los módulos recién cargados (`vi.resetModules()`:
 * el registro lee la variable al cargarse, y el store se crea de nuevo con su catálogo). Por eso
 * todo lo de la aplicación se importa aquí dentro, DESPUÉS de cambiar la variable; importado
 * arriba sería el de otro build.
 *
 * Lo montado, bajo el `TerritoryDataProvider` real (el pipeline):
 *  · lo que el shell monta una vez (`Workbench`): la clasificación del sistema, la línea temporal
 *    única, la coherencia de la elección y el año vigente;
 *  · la cabecera que pide algo (el topo de la marca y las fichas de la vista);
 *  · el mapa (`MapCanvas`, con su leyenda), la cinta (`Timeline`), el Inspector, la Tabla, las
 *    Series y el Gestor de datos.
 * Cada pieza va en su límite de error: lo que lance al pintar se anota con su nombre.
 *
 * Lo único que NO es de la aplicación: MapLibre y el virtualizador de la Tabla, que no arrancan
 * en jsdom (los doblan los tests con `vi.mock`, que tiene que ir en el fichero del test), y la red
 * (`_redDoble.ts`, con una geometría sintética pequeña para que haya ubicaciones que enfocar).
 */
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Component, type ComponentType, type ReactNode } from "react";
import { vi } from "vitest";
import type { GeoFeatureCollection } from "@/lib/types";
import { instalarRedDoble, responder, trasCalma, type RedDoble } from "@/lib/__tests__/_redDoble";
import fixtureMeta from "@/lib/__tests__/fixtures/metaDato.json";
import { CLAVE_COMUNIDAD, CLAVE_MUNICIPIO, CLAVE_PAIS, CLAVE_PROVINCIA } from "@/lib/__tests__/_paisesPorClave";

type GeoFeature = GeoFeatureCollection["features"][number];

const cuadrado = (codigo: string, nombre: string, x: number, extra: Record<string, unknown> = {}): GeoFeature => ({
  type: "Feature",
  id: codigo,
  properties: { clave: codigo, nombre, ...extra },
  geometry: { type: "Polygon", coordinates: [[[x, 40], [x + 1, 40], [x + 1, 41], [x, 41], [x, 40]]] },
});
const coleccion = (features: GeoFeature[]): GeoFeatureCollection => ({ type: "FeatureCollection", features });
/** Una unidad como la sirve el camino general de `/api/geom` (la entidad, su clave y su código). */
const general = (clave: string, nombre: string, codigo: string, esquema: string, padre: string, profundidad: number, x: number) => ({
  type: "Feature",
  id: Number(clave.slice(3)),
  properties: { clave, nombre, codigo, esquema, padre, nHijos: 1, profundidad },
  geometry: { type: "Polygon", coordinates: [[[x, 40], [x + 1, 40], [x + 1, 41], [x, 41], [x, 40]]] },
});

/**
 * La geometría sintética, por `nivel` y ámbito (`ambitoCodigo` o, por su clave, `ambito`; `""` sin
 * él): unas pocas ubicaciones con los códigos de la jerarquía grabada, para que el Inspector tenga a
 * quién enfocar y de quién pedir el desglose. Lo que no está aquí, la colección vacía del doble. Las
 * provincias, por el camino general y por su clave (fase 3, C6a), y sus municipios por la suya.
 */
const GEOM: Record<string, unknown> = {
  "pais:": coleccion([cuadrado("ESP", "España", -4), cuadrado("FRA", "Francia", 2), cuadrado("PRT", "Portugal", -9)]),
  "ccaa:": coleccion([cuadrado("07", "Castilla y León", -5), cuadrado("13", "Comunidad de Madrid", -3)]),
  [`2:${CLAVE_PAIS.ESP}`]: {
    type: "FeatureCollection",
    features: [
      general(CLAVE_PROVINCIA["09"], "Burgos", "09", "ine_provincia", CLAVE_COMUNIDAD["07"], 2, -4),
      general(CLAVE_PROVINCIA["28"], "Madrid", "28", "ine_provincia", CLAVE_COMUNIDAD["13"], 2, -3),
    ],
  },
  // Los municipios por el camino general y su clave (fase 3, C7), y las secciones de uno por su clave.
  [`3:${CLAVE_PROVINCIA["09"]}`]: {
    type: "FeatureCollection",
    features: [general(CLAVE_MUNICIPIO["09059"], "Burgos", "09059", "ine_municipio", CLAVE_PROVINCIA["09"], 3, -4)],
  },
  [`3:${CLAVE_PROVINCIA["28"]}`]: {
    type: "FeatureCollection",
    features: [general(CLAVE_MUNICIPIO["28079"], "Madrid", "28079", "ine_municipio", CLAVE_PROVINCIA["28"], 3, -3)],
  },
  [`seccion:${CLAVE_MUNICIPIO["09059"]}`]: coleccion([cuadrado("0905901001", "Burgos 01-001", -4, { padre: CLAVE_MUNICIPIO["09059"] })]),
  "adm1:FRA": coleccion([cuadrado("ADM:1", "Île-de-France", 2, { pais_iso3: "FRA" })]),
};

/**
 * Lo que responde la red: la geometría sintética, un `/api/hist/anios` vacío y válido (reintenta
 * con esperas reales si falla) y, lo demás, el doble de los
 * dorados. Cualquier ruta de un dominio apagado que se pida queda anotada igual: lo que se mira es
 * QUÉ se pide, no qué vuelve.
 */
export function responderApagado(url: string): { status: number; cuerpo: unknown } | null {
  const u = new URL(url, "http://doble");
  const p = u.searchParams;
  if (u.pathname === "/api/geom" && p.has("nivel") && !p.has("fuente")) {
    const g = GEOM[`${p.get("nivel")}:${p.get("ambitoCodigo") ?? p.get("ambito") ?? ""}`];
    if (g) return { status: 200, cuerpo: g };
  }
  if (u.pathname === "/api/hist/anios") return { status: 200, cuerpo: { anios: [] } };
  return responder(url);
}

/** Lo que lanza una pieza al pintar, con su nombre: sin límite de error React lo tragaría. */
class Atrapa extends Component<{ nombre: string; errores: string[]; children: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch(error: Error) {
    this.props.errores.push(`${this.props.nombre}: ${error.message}`);
  }
  render() {
    return this.state.error ? null : this.props.children;
  }
}

/** La aplicación de un build con `apagados` (la lista de la variable). */
export async function cargarAplicacion(apagados: string) {
  vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", apagados);
  vi.resetModules();
  // Los metadatos del dato, como en `vitest.setup.ts`: el registro es de módulo y se ha vaciado.
  const metaDato = await import("@/lib/core/metaDato");
  metaDato.registrarMetaDato(metaDato.metaDatoDe(fixtureMeta)!);

  const store = await import("@/lib/store");
  const { REGISTRO } = await import("@/lib/dominios/registro");
  const { MANIFIESTOS } = await import("@/lib/dominios/encendidos");
  const { resolverVista } = await import("@/lib/vista/resolverVista");
  const { paramsAVista, parcheDeEnlace } = await import("@/lib/vista/urlVista");
  const { SCHEMA_WORKSPACE } = await import("@/lib/store/workspaceSlice");
  const { TerritoryDataProvider } = await import("@/lib/query/TerritoryDataProvider");
  const { useSyncSistemaClasificacion } = await import("@/lib/query/useSyncSistemaClasificacion");
  const { useLineaTemporalUnica } = await import("@/lib/query/useEjeTiempo");
  const { useCoherenciaEleccion } = await import("@/lib/dominios/electoral/useElecciones");
  const { useSincronizarAnioVigente } = await import("@/lib/query/useAnioVigente");

  /** Lo que el shell (`Workbench`, `Lienzo`) monta una vez y pide por su cuenta. */
  function Shell() {
    useSincronizarAnioVigente();
    useSyncSistemaClasificacion();
    useLineaTemporalUnica();
    useCoherenciaEleccion();
    return null;
  }

  const piezas: Array<[string, ComponentType]> = [
    ["shell", Shell],
    ["topo", (await import("@/components/marca/TopoMarca")).default as ComponentType],
    ["fichas", (await import("@/components/workbench/FichasVista")).default as ComponentType],
    ["mapa", (await import("@/components/map/MapCanvas")).default],
    ["cinta", (await import("@/components/workbench/Timeline")).default],
    ["inspector", (await import("@/components/panels/InspectorPanel")).default],
    ["tabla", (await import("@/components/panels/TablaPanel")).default],
    ["series", (await import("@/components/panels/SeriesPanel")).default],
    ["gestor", (await import("@/components/panels/GestorDatosPanel")).default],
  ];

  const inicial = store.useAppStore.getState();

  return {
    useAppStore: store.useAppStore,
    inicial,
    REGISTRO,
    MANIFIESTOS,
    /** Vuelve al estado con que se abre la aplicación. */
    reiniciar() {
      store.useAppStore.setState(inicial, true);
    },
    /** Aplica una vista de fábrica por su id, como `?vista=<id>`. */
    async aplicarVistaDeFabrica(id: string) {
      const r = await resolverVista(id);
      if (!r || typeof r !== "object") throw new Error(`la vista de fábrica «${id}» no existe`);
      store.useAppStore.getState().aplicarVista(r.paquete, { origen: r.origen });
    },
    /** Aplica un enlace (`d=…&n=…`) como `useVistaUrl`. */
    aplicarEnlace(query: string) {
      const leida = paramsAVista(new URLSearchParams(query));
      store.useAppStore.getState().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista });
      store.useAppStore.setState(parcheDeEnlace(leida, true));
      store.useAppStore.getState().marcarVistaUrlAplicada();
    },
    /**
     * Monta todas las piezas con el estado que haya en el store y espera a que la red se calme.
     * Devuelve lo pedido y lo que lanzó cada pieza.
     */
    async montar(): Promise<{ red: RedDoble; errores: string[]; desmontar(): void }> {
      const red = instalarRedDoble(responderApagado);
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const errores: string[] = [];
      const r = render(
        <QueryClientProvider client={qc}>
          <TerritoryDataProvider>
            {piezas.map(([nombre, Pieza]) => (
              <Atrapa key={nombre} nombre={nombre} errores={errores}>
                <Pieza />
              </Atrapa>
            ))}
          </TerritoryDataProvider>
        </QueryClientProvider>,
      );
      await trasCalma(qc);
      return {
        red,
        errores,
        desmontar() {
          r.unmount();
          qc.clear();
        },
      };
    },
  };
}

export type Aplicacion = Awaited<ReturnType<typeof cargarAplicacion>>;

/**
 * Las rutas de la API de un dominio (las de su manifiesto) entre las pedidas: un prefijo cierra
 * la ruta y sus subrutas por segmentos, como en `proxy.ts`.
 */
export function pedidasDelDominio(a: Aplicacion, id: string, pedidas: readonly string[]): string[] {
  const rutas = a.MANIFIESTOS.find((x) => x.id === id)?.rutasApi ?? [];
  if (rutas.length === 0) throw new Error(`el dominio «${id}» no declara rutas`);
  return pedidas.filter((url) => {
    const ruta = new URL(url, "http://doble").pathname;
    return rutas.some((p) => ruta === p || ruta.startsWith(`${p}/`));
  });
}
