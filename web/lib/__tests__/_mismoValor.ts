// Datos sintéticos y coordenadas del «mismo valor» (generalización, fase 0, P5).
//
// Los comparten P5a (`lib/__tests__/mismoValor.test.tsx`: mapa, hover, exportación, Tabla y
// Series) y P5b (`components/__tests__/mismoValor.test.tsx`: el Inspector), para que las
// seis vistas lean EXACTAMENTE la misma red y el mismo estado.
//
// Las respuestas de datos son SINTÉTICAS (pequeñas y explícitas, aquí abajo), no grabadas
// de la BD: lo que se prueba es que las vistas coinciden entre sí, no qué publica la fuente.
// La jerarquía, las comunidades y las subregiones son las grabadas del P2 (`fixtures/api/`).

import { useAppStore } from "@/lib/store";
import type { DatoActivo, Nivel, QueryMetric } from "@/lib/store/types";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import type { GeoFeatureCollection, IndicadorDisponible, SelectionGroup } from "@/lib/types";
import { PIB, POBLACION, VOCABULARIO } from "./_catalogoPibPoblacion";
import { responder } from "./_redDoble";
import { CLAVE_MUNICIPIO, CLAVE_PROVINCIA, entidadDeProvincia, type ProvinciaDeTest } from "./_paisesPorClave";

type GeoFeature = GeoFeatureCollection["features"][number];

export const ES = "generales-2023-07-23";
export const PERIODO = "2023";

// ── Respuestas sintéticas ────────────────────────────────────────────────────────

/**
 * El catálogo de `_catalogoPibPoblacion.ts` con una variante que publica 2022 y 2023 en
 * provincia y comunidad: las Series sacan su eje de periodos de `variantes`
 * (`periodosDe`), y la foto del catálogo no las trae.
 */
const conVariante = (f: IndicadorDisponible): IndicadorDisponible => ({
  ...f,
  variantes: [
    {
      clave: "", label: "Total", metadata: {},
      niveles: [
        { nivel: "provincia", periodos: ["2022", PERIODO] },
        { nivel: "ccaa", periodos: ["2022", PERIODO] },
      ],
    },
  ],
});
export const CATALOGO = { indicadores: [conVariante(PIB), conVariante(POBLACION)], vocabulario: VOCABULARIO };

/**
 * Valores por indicador → nivel → periodo → código. La población sirve igual con o sin
 * expresión (`normalizacion=total` del dato y la población de PESO, sin `dim`); el PIB
 * solo se pide per cápita en euros. Castilla y León (`07`) NO tiene dato propio en
 * `ccaa`, ni del PIB ni de la población: su valor solo puede salir de sus provincias, y lo
 * reconstruye el servidor con `completar=1` (`filasComunidades`, fase 3, C5a).
 * Ávila (`05`) tiene población pero no PIB: cuenta en la cobertura como hija sin dato.
 */
export const VALORES: Record<string, Record<string, Record<string, Record<string, number>>>> = {
  poblacion: {
    provincia: {
      "2022": { "05": 158_000, "09": 356_000, "28": 6_900_000, "34": 159_500 },
      [PERIODO]: { "05": 158_421, "09": 357_650, "28": 7_000_000, "34": 159_123 },
    },
    ccaa: { "2022": { "13": 6_900_000 }, [PERIODO]: { "13": 7_000_000 } },
    municipio: { "2022": { "28079": 3_300_000 }, [PERIODO]: { "28079": 3_332_035 } },
  },
  pib: {
    provincia: {
      "2022": { "09": 29_000, "28": 39_000, "34": 25_000 },
      [PERIODO]: { "09": 30_000, "28": 40_000, "34": 26_000 },
    },
    ccaa: { "2022": { "13": 39_000 }, [PERIODO]: { "13": 40_000 } },
  },
};

const cuadrado = (codigo: string, nombre: string, x: number): GeoFeature => ({
  type: "Feature", id: codigo,
  properties: { clave: codigo, nombre },
  geometry: { type: "Polygon", coordinates: [[[x, 40], [x + 1, 40], [x + 1, 41], [x, 41], [x, 40]]] },
});
/**
 * Las provincias de la red (fase 3, C6a: por su clave, por el camino general y por `/api/ubicaciones`
 * del nivel), con su código INE (el de los valores sintéticos), su comunidad y su columna.
 */
const PROVINCIAS: ReadonlyArray<{ codigo: ProvinciaDeTest; nombre: string; comunidad: string; x: number }> = [
  { codigo: "05", nombre: "Ávila", comunidad: "07", x: -5 },
  { codigo: "09", nombre: "Burgos", comunidad: "07", x: -4 },
  { codigo: "28", nombre: "Madrid", comunidad: "13", x: -3 },
  { codigo: "34", nombre: "Palencia", comunidad: "07", x: -2 },
];

/**
 * Las comunidades por su entidad (fase 3, C5a): las de las fixtures grabadas (`/api/hierarchy` y
 * `/api/ubicaciones` de la raíz) las nombran así. Su código INE es el de los valores sintéticos.
 */
const COMUNIDADES: Record<string, { entidad: number; nombre: string; provincias: string[] }> = {
  "07": { entidad: 283077, nombre: "Castilla y León", provincias: ["05", "09", "24", "34", "37", "40", "42", "47", "49"] },
  "13": { entidad: 283081, nombre: "Comunidad de Madrid", provincias: ["28"] },
};
/** La raíz de la jerarquía grabada (España), por su clave. */
const RAIZ = "id:281531";

/** La clave de una provincia de la red por su código INE (la de las fixtures grabadas). */
export const claveProvincia = (codigo: string): string => CLAVE_PROVINCIA[codigo as ProvinciaDeTest] ?? codigo;

/** Las provincias por el camino general de `/api/geom` (`ambito=<raíz>&nivel=2`), como las sirve el servidor. */
function geomProvincias() {
  return {
    type: "FeatureCollection",
    features: PROVINCIAS.map((p) => ({
      type: "Feature",
      id: entidadDeProvincia(p.codigo),
      properties: {
        clave: CLAVE_PROVINCIA[p.codigo], nombre: p.nombre, codigo: p.codigo, esquema: "ine_provincia",
        padre: `id:${COMUNIDADES[p.comunidad].entidad}`, nHijos: 1, profundidad: 2,
      },
      geometry: cuadrado(p.codigo, p.nombre, p.x).geometry,
    })),
  };
}

/** Las mismas en `/api/ubicaciones` del nivel (`ambito=<raíz>&nivel=2`): sus filas sin geometría. */
function ubicacionesProvincias() {
  return {
    ambito: { clave: RAIZ, nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3", clase: "pais", profundidad: 0 },
    cartografia: { id: "ign_es", conFecha: false },
    niveles: [],
    ubicaciones: PROVINCIAS.map((p) => ({
      clave: CLAVE_PROVINCIA[p.codigo], nombre: p.nombre, codigo: p.codigo, esquema: "ine_provincia",
      padre: `id:${COMUNIDADES[p.comunidad].entidad}`, nHijos: 1, profundidad: 2,
    })),
  };
}

/** Las comunidades por el camino general de `/api/geom` (`ambito=<raíz>&nivel=1`), como las sirve el servidor. */
function geomComunidades() {
  return {
    type: "FeatureCollection",
    features: Object.entries(COMUNIDADES).map(([codigo, c], i) => ({
      type: "Feature",
      id: c.entidad,
      properties: {
        clave: `id:${c.entidad}`, nombre: c.nombre, codigo, esquema: "ine_ccaa", padre: RAIZ,
        nHijos: c.provincias.length, profundidad: 1,
      },
      geometry: cuadrado(codigo, c.nombre, i === 0 ? -5 : -3).geometry,
    })),
  };
}

/**
 * El dato de las comunidades como lo sirve el servidor (`getObservacionesRollup`, fase 3, S7): el
 * suyo si lo publica y, con `completar=1`, el de las que no lo publican reconstruido desde sus
 * provincias con la regla de la BD (extensivo: suma; intensivo: media ponderada por la población),
 * con su procedencia y cobertura. Con `entidad=1`, cada fila con su entidad.
 */
function filasComunidades(indicador: string, periodo: string, completar: boolean, entidad: boolean) {
  const propios = VALORES[indicador]?.ccaa?.[periodo] ?? {};
  const prov = VALORES[indicador]?.provincia?.[periodo] ?? {};
  const pesos = VALORES.poblacion.provincia[periodo] ?? {};
  const filas: Array<Record<string, unknown>> = [];
  for (const [codigo, c] of Object.entries(COMUNIDADES)) {
    const conEntidad = entidad ? { entidad_id: c.entidad } : {};
    if (propios[codigo] !== undefined) {
      filas.push({ clave: codigo, ...conEntidad, valor: propios[codigo] });
      continue;
    }
    if (!completar) continue;
    const conDato = c.provincias.filter((p) => prov[p] !== undefined);
    if (conDato.length === 0) continue;
    const intensivo = indicador !== "poblacion";
    const conPeso = c.provincias.filter((p) => pesos[p] !== undefined);
    const valor = intensivo
      ? conDato.reduce((s, p) => s + prov[p] * pesos[p], 0) / conDato.reduce((s, p) => s + pesos[p], 0)
      : conDato.reduce((s, p) => s + prov[p], 0);
    const procedencia = {
      tipo: "reconstruido", nivelOrigen: "provincia", nHijos: conDato.length, nHijosTotal: c.provincias.length,
      ...(intensivo
        ? { coberturaPeso: conDato.reduce((s, p) => s + pesos[p], 0) / conPeso.reduce((s, p) => s + pesos[p], 0) }
        : {}),
    };
    filas.push({ clave: codigo, ...conEntidad, valor, procedencia });
  }
  return filas;
}

/** Las respuestas del «mismo valor»; lo demás, el doble del P4 (grabadas, catálogo, vacíos). */
export function responderMismoValor(url: string): { status: number; cuerpo: unknown } | null {
  const u = new URL(url, "http://doble");
  const p = u.searchParams;
  if (u.pathname === "/api/indicadores" && [...p].length === 0) return { status: 200, cuerpo: CATALOGO };
  // La ficha suelta del dato de la vista (`useIndicadores`, mientras no llega el catálogo).
  if (u.pathname === "/api/indicadores" && p.get("catalogo") === "1") {
    const ficha = CATALOGO.indicadores.find((f) => f.codigo === p.get("indicador"));
    return { status: 200, cuerpo: { indicadores: ficha ? [ficha] : [], vocabulario: VOCABULARIO } };
  }
  if (u.pathname === "/api/indicadores" && p.has("indicador")) {
    const periodo = p.get("periodo") ?? PERIODO;
    if (p.get("nivel") === "ccaa") {
      const items = filasComunidades(p.get("indicador")!, periodo, p.get("completar") === "1", p.get("entidad") === "1");
      return { status: 200, cuerpo: { items, periodo, licencia: null } };
    }
    const datos = VALORES[p.get("indicador")!]?.[p.get("nivel")!]?.[periodo] ?? {};
    // Las provincias (fase 3, C6a) y los municipios (C7), con `entidad=1`, con la de cada fila.
    const conEntidad = (codigo: string) =>
      p.get("entidad") === "1" && p.get("nivel") === "provincia" && codigo in CLAVE_PROVINCIA
        ? { entidad_id: entidadDeProvincia(codigo as ProvinciaDeTest) }
        : p.get("entidad") === "1" && p.get("nivel") === "municipio" && codigo in CLAVE_MUNICIPIO
          ? { entidad_id: Number(CLAVE_MUNICIPIO[codigo as keyof typeof CLAVE_MUNICIPIO].slice(3)) }
          : {};
    return {
      status: 200,
      cuerpo: {
        items: Object.entries(datos).map(([clave, valor]) => ({ clave, ...conEntidad(clave), valor })),
        periodo,
        licencia: null,
      },
    };
  }
  // Métricas guardadas del usuario (`useSavedMetrics`, en la Tabla): ninguna.
  if (u.pathname === "/api/saved-views") return { status: 200, cuerpo: [] };
  if (u.pathname === "/api/geom" && p.get("ambito") === RAIZ && p.get("nivel") === "1" && [...p].length === 2) {
    return { status: 200, cuerpo: geomComunidades() };
  }
  if (u.pathname === "/api/geom" && p.get("ambito") === RAIZ && p.get("nivel") === "2" && [...p].length === 2) {
    return { status: 200, cuerpo: geomProvincias() };
  }
  if (u.pathname === "/api/ubicaciones" && p.get("ambito") === RAIZ && p.get("nivel") === "2" && [...p].length === 2) {
    return { status: 200, cuerpo: ubicacionesProvincias() };
  }
  return responder(url);
}

// ── Coordenadas ──────────────────────────────────────────────────────────────────

/** El estado del store al cargar el módulo: el punto de partida de cada caso. */
export const INICIAL = useAppStore.getState();

export const POBLACION_TOTAL = { codigo: "poblacion", dimensiones: { normalizacion: "total" } };
export const PIB_PC_EUR = {
  codigo: "pib",
  dimensiones: { conversion: "ninguna", moneda: "EUR", normalizacion: "per_capita", precios: "corrientes" },
};

export interface Coordenada {
  nivel: Nivel;
  indicador: { codigo: string; dimensiones: Record<string, string> };
  selectedCodigo?: string | null;
  grupos?: SelectionGroup[];
}

/** Deja el store en la coordenada `c` (dato de indicador en `PERIODO`, sin escenario). */
export function aplicar(c: Coordenada) {
  useAppStore.setState(INICIAL, true);
  const dato: DatoActivo = {
    ...DATO_INICIAL,
    metrica: { kind: "indicador", codigo: c.indicador.codigo } satisfies QueryMetric,
    dimensiones: c.indicador.dimensiones,
    periodo: PERIODO,
  };
  useAppStore.setState({
    eleccionId: ES, paisEleccion: null, vuelta: 1, tier: 1,
    nivel: c.nivel, drillPath: [], expandidas: [], colapsadas: [], viewportBbox: null, modoLibre: false,
    fuenteFronteras: null, asOf: null, autocompletar: true,
    selectionGroups: c.grupos ?? [], gruposVisibles: (c.grupos ?? []).length > 0, activeGroupId: null,
    fusiones: [], fusionesVisibles: true, vistaUrlPendiente: false, fronterasSuperiores: true,
    reasignaciones: [], virtuales: [], anioVigente: null,
    simVersions: [], activeVersionId: "real", activeGlobalVersionId: null,
    selectedCodigo: c.selectedCodigo ?? null,
    dato, datosSeleccion: [dato], datoEnMapa: 0,
  });
}

// ── Valores esperados ────────────────────────────────────────────────────────────

export const pob = VALORES.poblacion.provincia[PERIODO];
export const pib = VALORES.pib.provincia[PERIODO];
/** Media ponderada por población de las provincias dadas: Σ(v·w)/Σw. */
export const ponderada = (codigos: string[]) =>
  codigos.reduce((s, c) => s + pib[c] * pob[c], 0) / codigos.reduce((s, c) => s + pob[c], 0);
