/**
 * La REGIÓN del logo, derivada del país del ámbito (ISO 3166-1 alpha-3, como lo nombra el
 * mapa mundial: `pais:FRA`).
 *
 * No es geografía política ni cultural seria: son ocho cajones para que la ruina y el
 * gorro tengan algo que ver con el sitio que se mira. Un país que no está en la tabla cae
 * en `mundo`, que tiene piezas genéricas. Se acepta también el alpha-2 de las elecciones
 * españolas (`ES`), por comodidad.
 */
export type Region =
  | "iberia"
  | "mediterraneo"
  | "europa"
  | "islas-britanicas"
  | "americas"
  | "oriente"
  | "africa"
  | "mundo";

export const REGIONES: readonly Region[] = [
  "iberia",
  "mediterraneo",
  "europa",
  "islas-britanicas",
  "americas",
  "oriente",
  "africa",
  "mundo",
];

const TABLA: ReadonlyArray<readonly [Region, string]> = [
  ["iberia", "ESP PRT AND GIB ES PT AD"],
  [
    "mediterraneo",
    "ITA GRC TUR CYP MLT EGY TUN DZA MAR LBY LBN ISR PSE SYR JOR ALB MNE HRV BIH SVN VAT SMR MCO",
  ],
  ["islas-britanicas", "GBR IRL IMN JEY GGY"],
  [
    "europa",
    "FRA DEU AUT CHE BEL NLD LUX DNK SWE NOR FIN ISL POL CZE SVK HUN ROU BGR SRB MKD UKR BLR LTU LVA EST MDA RUS LIE XKX FRO GEO ARM",
  ],
  [
    "americas",
    "USA CAN MEX GTM BLZ HND SLV NIC CRI PAN CUB DOM HTI JAM PRI TTO BHS BRB COL VEN ECU PER BOL CHL ARG URY PRY BRA GUY SUR GRL",
  ],
  [
    "oriente",
    "CHN JPN KOR PRK TWN MNG HKG MAC VNM THA KHM LAO MMR MYS SGP IDN PHL BRN TLS IND PAK BGD LKA NPL BTN MDV",
  ],
  [
    "africa",
    "NGA GHA SEN MLI ETH KEN TZA ZAF NAM BWA ZWE ZMB MOZ AGO COD COG GAB CMR TCD NER BFA CIV GIN SLE LBR TGO BEN MRT GMB GNB CPV SDN SSD ERI DJI SOM UGA RWA BDI MWI MDG MUS SYC COM LSO SWZ GNQ STP CAF",
  ],
];

const POR_PAIS: ReadonlyMap<string, Region> = new Map(
  TABLA.flatMap(([region, codigos]) => codigos.split(" ").map((c) => [c, region] as const)),
);

export function regionDePais(pais: string | null | undefined): Region {
  if (!pais) return "mundo";
  return POR_PAIS.get(pais.toUpperCase()) ?? "mundo";
}
