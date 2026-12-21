/**
 * Colores de ATLAS de cada país (docs/diseno-producto.md §4.2, «Mapa político»): Francia
 * azul, España amarilla, Reino Unido rojo, Rusia verde, Alemania gris… como en un atlas
 * escolar o en un juego de estrategia. Son DATOS, como los colores de partido: hex en una
 * tabla, no clases de Tailwind, y no representan ninguna magnitud.
 *
 * CRITERIO DE LA TABLA
 *
 * 1. Las convenciones reconocibles mandan: las que pidió el usuario (Francia azul, España
 *    amarilla, Rusia verde, Alemania gris) y las de los atlas históricos y de los juegos de
 *    estrategia (EU4, HOI4) que casi todo el mundo reconoce: Reino Unido rojo, Italia verde
 *    claro, Portugal verde más oscuro, Austria crema, Turquía (y el Imperio otomano) verde
 *    oliva, Estados Unidos azul, China amarilla, Japón rojo, Brasil verde, Países Bajos
 *    naranja, Suecia azul, Polonia rosa, India azafrán… Inspiración, no copia: ningún valor
 *    sale de un fichero con licencia de esos juegos.
 * 2. Para el resto (la mayoría de África, Asia central, Oceanía, el Caribe) no hay
 *    convención fuerte: se reparten tonos de modo que DOS PAÍSES QUE SE TOCAN NO SE PAREZCAN.
 *    La tabla se ajustó contra la vecindad REAL de las fronteras que sirve `/api/geom`
 *    (geoBoundaries CGAZ, Natural Earth y OpenHistoricalMap de 1500 a 2020): todo par de
 *    vecinos queda a ΔE OKLab ≥ `UMBRAL_VECINOS` en los dos temas sin ajuste alguno
 *    (`lib/__tests__/coloresPais.test.ts`, con los grafos en `fixtures/paisesReales.json`).
 *    Si una geometría nueva junta a dos parecidos, el coloreado los separa en ejecución
 *    (`paletaPolitica.ts`, `separarDeVecinos`).
 * 3. Son colores del tema CLARO, medios-claros como los de un atlas impreso: el rótulo
 *    oscuro (`--map-etiqueta`) se lee sobre todos con ≥ 4,5:1. La variante OSCURA no se
 *    escribe aquí: se deriva de esta (`colorOscuro`), igual para todos.
 *
 * QUÉ CÓDIGOS LLEGAN (`codigoPais`)
 *
 * Las features del nivel país se nombran por su clave (`clave` = `id:N`, fase 3, C3), una
 * clave interna sin significado fuera de la BD; el país de hoy se reconoce por su CÓDIGO:
 * - CGAZ y Natural Earth: el ISO 3166-1 alfa-3 en `codigo` (con `esquema`).
 * - OpenHistoricalMap: alfa-3 cuando la entidad lo tiene (`codigo_iso`/`iso_a3`); si no, su
 *   QID de Wikidata (`qid`), estable entre ingestas: los Estados históricos que SON un país
 *   de hoy (el Imperio ruso, el otomano, la III República…) se traducen por QID
 *   (`QID_A_PAIS`). Además el histórico usa códigos retirados de la ISO 3166-3 (`SUN`,
 *   `CSK`, `DDR`, `YUG`…) y alguno propio (`XKS` por Kosovo): `CODIGOS_ANTIGUOS`.
 * - La nación (España como una sola unidad) es el país España, por su clave y su `codigo` alfa-3 como
 *   cualquier otro (fase 3, C9a; antes, una feature con su alfa-2, `ES`, en `clave`).
 * Todo se normaliza a alfa-3. Lo que no se reconoce (una clave sin QID conocido, una provincia,
 * una división del mundo) no tiene color de atlas: el coloreado por grafo de siempre.
 *
 * TERRITORIOS
 *
 * Groenlandia, Puerto Rico, la Polinesia francesa… no son países soberanos: `SOBERANO_DE`
 * dice de quién dependen. El coloreado los trata como dependencias (como las colonias del
 * histórico): un color de la familia del de su soberano.
 */

/** `[alfa-3, alfa-2, color de atlas en claro]`, con el nombre en el comentario. */
const TABLA: ReadonlyArray<readonly [string, string, string]> = [
  ["ESP", "ES", "#f2c73c"], // España
  ["PRT", "PT", "#5fa86e"], // Portugal
  ["FRA", "FR", "#5b86d9"], // Francia
  ["GBR", "GB", "#e86a68"], // Reino Unido
  ["IRL", "IE", "#6cc58a"], // Irlanda
  ["DEU", "DE", "#9a9a9a"], // Alemania
  ["AUT", "AT", "#f1e6c8"], // Austria
  ["CHE", "CH", "#e07a85"], // Suiza
  ["ITA", "IT", "#a8d88a"], // Italia
  ["BEL", "BE", "#d4837a"], // Bélgica
  ["NLD", "NL", "#f39a3d"], // Países Bajos
  ["LUX", "LU", "#8fd0e6"], // Luxemburgo
  ["DNK", "DK", "#e0707e"], // Dinamarca
  ["NOR", "NO", "#ec9b84"], // Noruega
  ["SWE", "SE", "#6fa3df"], // Suecia
  ["FIN", "FI", "#e6eef7"], // Finlandia
  ["ISL", "IS", "#a9c9ee"], // Islandia
  ["EST", "EE", "#7fa6e3"], // Estonia
  ["LVA", "LV", "#b89ad8"], // Letonia
  ["LTU", "LT", "#c7cf63"], // Lituania
  ["POL", "PL", "#e07fa6"], // Polonia
  ["CZE", "CZ", "#77c3bf"], // Chequia
  ["SVK", "SK", "#9cd69a"], // Eslovaquia
  ["HUN", "HU", "#d79a62"], // Hungría
  ["ROU", "RO", "#ebd35a"], // Rumanía
  ["BGR", "BG", "#8fc29f"], // Bulgaria
  ["GRC", "GR", "#86c0ee"], // Grecia
  ["TUR", "TR", "#a6a65a"], // Turquía
  ["SRB", "RS", "#a993d6"], // Serbia
  ["HRV", "HR", "#8fb4e6"], // Croacia
  ["SVN", "SI", "#c4b2e0"], // Eslovenia
  ["BIH", "BA", "#e6c35c"], // Bosnia y Herzegovina
  ["MNE", "ME", "#74b5a3"], // Montenegro
  ["ALB", "AL", "#da7a74"], // Albania
  ["MKD", "MK", "#f0b44c"], // Macedonia del Norte
  ["XKX", "XK", "#8aa7dc"], // Kosovo
  ["MDA", "MD", "#e7a585"], // Moldavia
  ["UKR", "UA", "#87bce6"], // Ucrania
  ["BLR", "BY", "#c4a77a"], // Bielorrusia
  ["RUS", "RU", "#6fb25e"], // Rusia
  ["AND", "AD", "#9fb3e6"], // Andorra
  ["MCO", "MC", "#e5848c"], // Mónaco
  ["SMR", "SM", "#a8d3f3"], // San Marino
  ["VAT", "VA", "#e7d9f0"], // Vaticano
  ["LIE", "LI", "#8d97da"], // Liechtenstein
  ["MLT", "MT", "#e69a9a"], // Malta
  ["CYP", "CY", "#e8aa62"], // Chipre
  ["GEO", "GE", "#e6a0a0"], // Georgia
  ["ARM", "AM", "#eba65a"], // Armenia
  ["AZE", "AZ", "#8fa8e6"], // Azerbaiyán
  ["KAZ", "KZ", "#7fd0d9"], // Kazajistán
  ["UZB", "UZ", "#91b9e8"], // Uzbekistán
  ["TKM", "TM", "#9cd08a"], // Turkmenistán
  ["KGZ", "KG", "#e3887a"], // Kirguistán
  ["TJK", "TJ", "#9ad0c0"], // Tayikistán
  ["AFG", "AF", "#c4a3d6"], // Afganistán
  ["PAK", "PK", "#66a96a"], // Pakistán
  ["IRN", "IR", "#5cb8b0"], // Irán
  ["IRQ", "IQ", "#dcc28c"], // Irak
  ["SYR", "SY", "#d68b7c"], // Siria
  ["JOR", "JO", "#b9a6dc"], // Jordania
  ["ISR", "IL", "#9fc7ee"], // Israel
  ["LBN", "LB", "#8fd0b0"], // Líbano
  ["PSE", "PS", "#e6a0a0"], // Palestina
  ["SAU", "SA", "#6fbf78"], // Arabia Saudí
  ["KWT", "KW", "#e8a4b4"], // Kuwait
  ["QAT", "QA", "#b77a8c"], // Catar
  ["BHR", "BH", "#e88f8f"], // Baréin
  ["ARE", "AE", "#c7c27a"], // Emiratos Árabes Unidos
  ["OMN", "OM", "#e08870"], // Omán
  ["YEM", "YE", "#e0c0a0"], // Yemen
  ["IND", "IN", "#f2a65a"], // India
  ["NPL", "NP", "#e07f8e"], // Nepal
  ["BTN", "BT", "#e48a9a"], // Bután
  ["BGD", "BD", "#5fb08a"], // Bangladés
  ["LKA", "LK", "#c48aa8"], // Sri Lanka
  ["MDV", "MV", "#e57b7b"], // Maldivas
  ["CHN", "CN", "#f0d36a"], // China
  ["MNG", "MN", "#c98585"], // Mongolia
  ["PRK", "KP", "#cf7575"], // Corea del Norte
  ["KOR", "KR", "#8ab6e6"], // Corea del Sur
  ["JPN", "JP", "#e56f78"], // Japón
  ["TWN", "TW", "#7fa9e3"], // Taiwán
  ["MMR", "MM", "#7fcfd8"], // Birmania
  ["THA", "TH", "#b39ddf"], // Tailandia
  ["LAO", "LA", "#df7f86"], // Laos
  ["VNM", "VN", "#e8935a"], // Vietnam
  ["KHM", "KH", "#9ccf8c"], // Camboya
  ["MYS", "MY", "#87b3e8"], // Malasia
  ["SGP", "SG", "#e8b8d0"], // Singapur
  ["BRN", "BN", "#ecd36a"], // Brunéi
  ["IDN", "ID", "#e3857a"], // Indonesia
  ["PHL", "PH", "#7fc8c0"], // Filipinas
  ["TLS", "TL", "#e8a46a"], // Timor Oriental
  ["PNG", "PG", "#b9a3e0"], // Papúa Nueva Guinea
  ["USA", "US", "#6c97dc"], // Estados Unidos
  ["CAN", "CA", "#e88d8d"], // Canadá
  ["MEX", "MX", "#7fbe78"], // México
  ["GTM", "GT", "#8cc0ea"], // Guatemala
  ["BLZ", "BZ", "#e09378"], // Belice
  ["SLV", "SV", "#c2a9e0"], // El Salvador
  ["HND", "HN", "#8fd0c8"], // Honduras
  ["NIC", "NI", "#e6c36a"], // Nicaragua
  ["CRI", "CR", "#e38c8c"], // Costa Rica
  ["PAN", "PA", "#8fc8ea"], // Panamá
  ["CUB", "CU", "#e3956f"], // Cuba
  ["HTI", "HT", "#c49fd8"], // Haití
  ["DOM", "DO", "#e7a3b4"], // República Dominicana
  ["JAM", "JM", "#e9d266"], // Jamaica
  ["BHS", "BS", "#72c7cf"], // Bahamas
  ["TTO", "TT", "#d97a7a"], // Trinidad y Tobago
  ["BRB", "BB", "#8ab6e8"], // Barbados
  ["LCA", "LC", "#92d0c8"], // Santa Lucía
  ["VCT", "VC", "#a6d58f"], // San Vicente y las Granadinas
  ["GRD", "GD", "#e8b06a"], // Granada
  ["DMA", "DM", "#9fd07f"], // Dominica
  ["ATG", "AG", "#e78f8f"], // Antigua y Barbuda
  ["KNA", "KN", "#a3c7ea"], // San Cristóbal y Nieves
  ["COL", "CO", "#ecd062"], // Colombia
  ["VEN", "VE", "#c6a2dc"], // Venezuela
  ["ECU", "EC", "#73c4c0"], // Ecuador
  ["PER", "PE", "#ee9e66"], // Perú
  ["BOL", "BO", "#e0cf73"], // Bolivia
  ["PRY", "PY", "#b8a3df"], // Paraguay
  ["ARG", "AR", "#90c8ee"], // Argentina
  ["URY", "UY", "#e6c870"], // Uruguay
  ["CHL", "CL", "#e2806f"], // Chile
  ["BRA", "BR", "#6fbf6c"], // Brasil
  ["GUY", "GY", "#93c6ea"], // Guyana
  ["SUR", "SR", "#d88a7e"], // Surinam
  ["MAR", "MA", "#d9806f"], // Marruecos
  ["DZA", "DZ", "#9fcf86"], // Argelia
  ["TUN", "TN", "#e48a8a"], // Túnez
  ["LBY", "LY", "#93c3ea"], // Libia
  ["EGY", "EG", "#e8cf82"], // Egipto
  ["SDN", "SD", "#d6a27f"], // Sudán
  ["SSD", "SS", "#8cc2b3"], // Sudán del Sur
  ["ETH", "ET", "#b7cf66"], // Etiopía
  ["ERI", "ER", "#8cc0e6"], // Eritrea
  ["DJI", "DJ", "#e6a3a3"], // Yibuti
  ["SOM", "SO", "#8fc3ee"], // Somalia
  ["KEN", "KE", "#d9776f"], // Kenia
  ["UGA", "UG", "#c9a0dc"], // Uganda
  ["TZA", "TZ", "#6fc0cc"], // Tanzania
  ["RWA", "RW", "#e6a46e"], // Ruanda
  ["BDI", "BI", "#8fd0b0"], // Burundi
  ["COD", "CD", "#7fa4df"], // República Democrática del Congo
  ["COG", "CG", "#a8d27f"], // Congo
  ["GAB", "GA", "#e7cb68"], // Gabón
  ["GNQ", "GQ", "#8ec8b2"], // Guinea Ecuatorial
  ["CMR", "CM", "#e68c8c"], // Camerún
  ["NGA", "NG", "#7cbf7c"], // Nigeria
  ["CAF", "CF", "#c1a8e0"], // República Centroafricana
  ["TCD", "TD", "#ead273"], // Chad
  ["NER", "NE", "#f0a95e"], // Níger
  ["BEN", "BJ", "#c9a2dc"], // Benín
  ["TGO", "TG", "#8fc8ea"], // Togo
  ["GHA", "GH", "#8fcf8f"], // Ghana
  ["CIV", "CI", "#f2a85e"], // Costa de Marfil
  ["BFA", "BF", "#d9827c"], // Burkina Faso
  ["MLI", "ML", "#e3d06d"], // Malí
  ["MRT", "MR", "#73bfc0"], // Mauritania
  ["SEN", "SN", "#9db3e6"], // Senegal
  ["GMB", "GM", "#e38585"], // Gambia
  ["GNB", "GW", "#e8b35e"], // Guinea-Bisáu
  ["GIN", "GN", "#e07a7a"], // Guinea
  ["SLE", "SL", "#8fd2a8"], // Sierra Leona
  ["LBR", "LR", "#8aa0e2"], // Liberia
  ["AGO", "AO", "#da7f73"], // Angola
  ["ZMB", "ZM", "#9ccf7a"], // Zambia
  ["ZWE", "ZW", "#d9827f"], // Zimbabue
  ["MOZ", "MZ", "#d895c0"], // Mozambique
  ["MWI", "MW", "#e6c46a"], // Malaui
  ["NAM", "NA", "#c0a3dd"], // Namibia
  ["BWA", "BW", "#a7cfe8"], // Botsuana
  ["ZAF", "ZA", "#eab163"], // Sudáfrica
  ["LSO", "LS", "#a8c3f2"], // Lesoto
  ["SWZ", "SZ", "#8fd0c8"], // Esuatini
  ["MDG", "MG", "#e39477"], // Madagascar
  ["COM", "KM", "#a7d58f"], // Comoras
  ["MUS", "MU", "#e8a2a2"], // Mauricio
  ["SYC", "SC", "#8ec5ea"], // Seychelles
  ["CPV", "CV", "#8faee8"], // Cabo Verde
  ["STP", "ST", "#a8d48f"], // Santo Tomé y Príncipe
  ["ESH", "EH", "#d9ccab"], // Sahara Occidental
  ["AUS", "AU", "#ecb36a"], // Australia
  ["NZL", "NZ", "#8fc0ee"], // Nueva Zelanda
  ["FJI", "FJ", "#8fd0c8"], // Fiyi
  ["SLB", "SB", "#a8d48f"], // Islas Salomón
  ["VUT", "VU", "#e8b45e"], // Vanuatu
  ["WSM", "WS", "#e88f8f"], // Samoa
  ["TON", "TO", "#e3858f"], // Tonga
  ["KIR", "KI", "#8fb8ec"], // Kiribati
  ["TUV", "TV", "#a8d3f3"], // Tuvalu
  ["NRU", "NR", "#e8c46a"], // Nauru
  ["PLW", "PW", "#8fd0e6"], // Palaos
  ["FSM", "FM", "#a8c3f2"], // Micronesia
  ["MHL", "MH", "#e8a46a"], // Islas Marshall
  ["ATA", "AQ", "#eef2f6"], // Antártida
];

/** Color de atlas (tema claro) por ISO 3166-1 alfa-3. */
export const COLORES_PAIS: Readonly<Record<string, string>> = Object.fromEntries(
  TABLA.map(([a3, , color]) => [a3, color]),
);

/*
 * Soberanía y país de hoy (fase 6, H11). Son dato de la BD (migración 189, cargado por
 * `soberania-load` desde `ingest/catalogs/soberania.csv`): el servidor pone en cada feature `soberano`
 * (alfa-3 del soberano de un territorio dependiente de hoy, de `geo.soberano_en` con
 * `relacion = 'dependencia'`) y, en el mapa histórico, `paisActual` (alfa-3 del país de hoy de una
 * entidad sin uno propio con color, por un código retirado o su QID, de `geo.v_pais_actual`;
 * `lib/territorios/soberania.ts`). Las tablas que había aquí se fueron el 2026-12-14, tras la prueba de
 * equivalencia contra la BD del PC (`f6/h11/equivalencia.py`: 245 de 254 entradas iguales). Quedan solo
 * las nueve que la BD no da, para que no cambie ningún color (regla del dueño).
 */

/** Territorios cuyo código no tiene entidad en la BD (código retirado): su soberano. */
const SOBERANO_SIN_BD: Readonly<Record<string, string>> = {
  ANT: "NLD", // Antillas Neerlandesas (disueltas en 2010)
};

/** Códigos que la BD no lleva a un país de hoy: siete sin entidad y Kosovo (`XKX` no es país de hoy en la BD). */
const PAIS_ACTUAL_SIN_BD: Readonly<Record<string, string>> = {
  XKS: "XKX",
  YMD: "YEM",
  ZAR: "COD",
  BUR: "MMR",
  TMP: "TLS",
  VDR: "VNM",
  RHO: "ZWE",
  HVO: "BFA",
};

/** Las excepciones a mano (código → alfa-3), para los tests. */
export const EXCEPCIONES_SOBERANIA: Readonly<{ soberano: Readonly<Record<string, string>>; paisActual: Readonly<Record<string, string>> }> = {
  soberano: SOBERANO_SIN_BD,
  paisActual: PAIS_ACTUAL_SIN_BD,
};

const RE_ALFA3 = /^[A-Z]{3}$/;

function texto(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v.trim().toUpperCase() : null;
}

/**
 * El país de hoy (alfa-3, con color en la tabla) al que corresponde una feature, o `null`.
 * Mira, por orden: `clave`, `codigo` (el código de una ubicación del camino general),
 * `iso_a3`/`codigo_iso` (o una de las excepciones a mano) y, si ninguno es un país con color, el
 * `paisActual` que pone la BD (por un código retirado o el QID de Wikidata). Un territorio NO es un
 * país: ver `territorioDe`.
 */
export function codigoPais(props: Readonly<Record<string, unknown>> | null | undefined): string | null {
  if (!props) return null;
  for (const c of [texto(props.clave), texto(props.codigo), texto(props.iso_a3), texto(props.codigo_iso)]) {
    if (c && RE_ALFA3.test(c)) {
      if (COLORES_PAIS[c]) return c;
      if (PAIS_ACTUAL_SIN_BD[c]) return PAIS_ACTUAL_SIN_BD[c];
    }
  }
  const pais = texto(props.paisActual);
  return pais && RE_ALFA3.test(pais) && COLORES_PAIS[pais] ? pais : null;
}

/** El soberano (alfa-3) de una feature que es un territorio dependiente (`soberano` de la BD), o `null`. */
export function territorioDe(props: Readonly<Record<string, unknown>> | null | undefined): string | null {
  if (!props) return null;
  for (const c of [texto(props.clave), texto(props.codigo), texto(props.iso_a3), texto(props.codigo_iso)]) {
    if (c && SOBERANO_SIN_BD[c]) return SOBERANO_SIN_BD[c];
  }
  const soberano = texto(props.soberano);
  return soberano && RE_ALFA3.test(soberano) ? soberano : null;
}

/** El color de atlas (tema claro) de un alfa-3, o `undefined` si no está en la tabla. */
export function colorAtlas(alfa3: string): string | undefined {
  return COLORES_PAIS[alfa3];
}
