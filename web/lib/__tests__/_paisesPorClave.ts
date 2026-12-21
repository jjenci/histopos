// Los países como los sirve el camino general de `/api/geom?nivel=0` (fase 3, C3): cada uno por su
// entidad (`id:N`, su clave) con su ISO-3 como `codigo`; y las subregiones M49 (C4), por su clave con
// su M49. Los ids son los de la BD del PC (los de las respuestas grabadas de `fixtures/api/`); fuera
// de los tests no se escribe ninguno.

/** La clave de cada país de los tests, por su ISO-3 (las entidades de la BD del PC). */
export const CLAVE_PAIS = {
  AND: "id:281529",
  DEU: "id:281570",
  ESP: "id:281531",
  FRA: "id:281571",
  GBR: "id:281557",
  IND: "id:281498",
  ITA: "id:281535",
  MAR: "id:281433",
  MDG: "id:281419",
  PRT: "id:281539",
  USA: "id:281473",
} as const;

export type Iso3DeTest = keyof typeof CLAVE_PAIS;

/**
 * La clave de cada subregión M49 de los tests, por su código M49 (las entidades de la BD del PC): desde
 * C4 se nombran por su clave en el mapa, en el dato, en el escenario y en las aristas.
 */
export const CLAVE_SUBREGION = {
  "039": "id:281387",
  "155": "id:281390",
} as const;

/**
 * La clave de cada comunidad autónoma de los tests, por su código INE (las entidades de la BD del PC):
 * desde C5a se nombran por su clave en el mapa, en el dato, en el escenario y en las aristas.
 */
export const CLAVE_COMUNIDAD = {
  "04": "id:283086",
  "07": "id:283077",
  "09": "id:283089",
  "10": "id:283091",
  "13": "id:283081",
  "16": "id:283095",
  "17": "id:283088",
} as const;

/**
 * La clave de cada provincia de España, por su código INE (las entidades de la BD del PC, las de
 * `fixtures/api/hierarchy.json`): desde C6a se nombran por su clave en el mapa, en el dato, en el
 * escenario y en las aristas.
 */
export const CLAVE_PROVINCIA = {
  "01": "id:283136",
  "02": "id:283144",
  "03": "id:283147",
  "04": "id:283134",
  "05": "id:283146",
  "06": "id:283148",
  "07": "id:283102",
  "08": "id:283100",
  "09": "id:283101",
  "10": "id:283103",
  "11": "id:283105",
  "12": "id:283109",
  "13": "id:283104",
  "14": "id:283112",
  "15": "id:283106",
  "16": "id:283114",
  "17": "id:283107",
  "18": "id:283115",
  "19": "id:283108",
  "20": "id:283110",
  "21": "id:283116",
  "22": "id:283118",
  "23": "id:283111",
  "24": "id:283121",
  "25": "id:283122",
  "26": "id:283124",
  "27": "id:283128",
  "28": "id:283130",
  "29": "id:283119",
  "30": "id:283120",
  "31": "id:283137",
  "32": "id:283138",
  "33": "id:283123",
  "34": "id:283139",
  "35": "id:283113",
  "36": "id:283125",
  "37": "id:283126",
  "38": "id:283132",
  "39": "id:283127",
  "40": "id:283140",
  "41": "id:283141",
  "42": "id:283135",
  "43": "id:283142",
  "44": "id:283129",
  "45": "id:283143",
  "46": "id:283145",
  "47": "id:283117",
  "48": "id:283097",
  "49": "id:283131",
  "50": "id:283133",
  "51": "id:283098",
  "52": "id:283099",
} as const;

export type ProvinciaDeTest = keyof typeof CLAVE_PROVINCIA;

/**
 * La clave de unos municipios de España, por su código INE (las entidades de la BD del PC): desde C7
 * se nombran por su clave en el mapa, en el dato, en el escenario y en el enlace. La tabla entera, la
 * del comparador (`e2e/equivalencias-municipios.json`).
 */
export const CLAVE_MUNICIPIO = {
  /** Abajas (Burgos). */
  "09001": "id:283925",
  /** Burgos. */
  "09059": "id:283955",
  /** Condado de Treviño (Burgos), el municipio de las reasignaciones. */
  "09109": "id:283977",
  /** Alegría-Dulantzi (Álava). */
  "01001": "id:290909",
  /** Vitoria-Gasteiz. */
  "01059": "id:290024",
  /** Madrid. */
  "28079": "id:286011",
} as const;

/**
 * La clave de unas secciones censales, por su código INE (las entidades de la BD del PC): desde C8 se
 * nombran por su clave en el mapa, en el dato, en el escenario y en el enlace. Las de las provincias de
 * Burgos y Madrid, enteras, en la tabla del comparador (`e2e/equivalencias-secciones.json`).
 */
export const CLAVE_SECCION = {
  /** Burgos — distrito 01 sección 001. */
  "0905901001": "id:298610",
  /** Burgos — distrito 01 sección 002. */
  "0905901002": "id:298611",
  /** Burgos — distrito 02 sección 001. */
  "0905902001": "id:298615",
  /** Burgos — distrito 02 sección 002. */
  "0905902002": "id:298562",
  /** Madrid — distrito 01 sección 001. */
  "2807901001": "id:308832",
} as const;

/** La entidad de una provincia de los tests (`entidad_id` de una fila con `entidad=1`). */
export const entidadDeProvincia = (codigo: ProvinciaDeTest): number => Number(CLAVE_PROVINCIA[codigo].slice(3));

/** Un cuadrado de lado 1 en la columna `i`: una geometría que no se solapa con la de al lado. */
const cuadrado = (i: number) => ({ type: "Polygon" as const, coordinates: [[[i, 0], [i + 1, 0], [i + 1, 1], [i, 1], [i, 0]]] });

/**
 * La respuesta de `/api/geom?nivel=0` (la forma general: `id` = la entidad, propiedades de
 * ubicación) con estos países, en este orden.
 */
export function coleccionPaises(paises: ReadonlyArray<readonly [Iso3DeTest, string]>) {
  return {
    type: "FeatureCollection",
    cartografia: { id: "geoboundaries_cgaz", conFecha: false },
    nivel: "0",
    tolerancia: 0.05,
    features: paises.map(([iso, nombre], i) => {
      const clave = CLAVE_PAIS[iso];
      return {
        type: "Feature",
        id: Number(clave.slice(3)),
        properties: { clave, nombre, codigo: iso, esquema: "iso_3166_1_alpha3", padre: null, nHijos: 0, profundidad: 0 },
        geometry: cuadrado(i),
      };
    }),
  };
}

/** La entidad de un país de los tests (`entidad_id` de una fila de `/api/indicadores?…&entidad=1`). */
export const entidadDe = (iso: Iso3DeTest): number => Number(CLAVE_PAIS[iso].slice(3));
