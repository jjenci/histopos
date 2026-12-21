/**
 * La GEOGRAFÍA del mapa base: relieve, vegetación, arena, hielo y picos.
 *
 * Positron (OpenFreeMap) es un mapa de calles casi plano: agua, ríos y poco más de
 * naturaleza, y ningún relieve (declara la fuente `ne2_shaded` pero no la usa en ninguna
 * capa). `ponerGeografiaBase(map, tokens)` se la añade al cargar el estilo:
 *
 * - `base-relieve-ne`: el sombreado de **Natural Earth II** (dominio público, lo sirve el
 *   propio OpenFreeMap). Relieve y tintes de vegetación a escala de continente y país; se
 *   desvanece entre z5 y z7, donde ya no tiene resolución.
 * - `base-relieve-dem`: hillshade calculado en el navegador desde un modelo de elevación
 *   público (**AWS Terrain Tiles**, codificación `terrarium`). Aparece entre z5 y z7, y da
 *   el relieve de cerca. Es el único tercero nuevo: ver `docs/legal/privacidad.md`.
 * - `base-vegetacion`, `base-arena`, `base-hielo`: la cobertura natural de OpenMapTiles
 *   (`landcover`) que Positron no pinta, o pinta casi blanca y solo de muy cerca.
 * - `base-picos`: nombres de cumbres (`mountain_peak`), si el tileset los trae.
 *
 * Orden: lo que cubre superficie (relieve NE, coberturas) va por DEBAJO del agua, para que
 * el mar siga plano y la costa la remarque la capa propia `world-paises-line`; el hillshade,
 * que en llano es transparente, va justo encima del agua y bajo ríos, carreteras y rótulos.
 * Todo lleva el prefijo `base-` y queda por debajo de las capas propias de la app, que se
 * añaden después y sin `beforeId` (o relativas a otras propias).
 *
 * Sutil a propósito: los rellenos del dato van al 0,78 de opacidad y el relieve no debe
 * competir con ellos. Se lee fuera del ámbito, en «sin dato» y en el modo por puntos.
 *
 * El tema: estas capas son de la app (prefijo en `PREFIJOS_CAPAS_PROPIAS`, así que el tinte
 * de `tinteBase.ts` no las toca) y las pinta `pintarGeografiaBase` con los tokens del tema
 * vigente, en los dos temas. Solo `setPaintProperty` sobre capas que existen, idempotente,
 * como el tinte.
 *
 * En el estilo de reserva (sin teselas) no se pone nada: sin `openmaptiles` no hay
 * proveedor y el fondo sigue siendo `--map-fondo` liso.
 */
import type { Map as MapaMapLibre } from "maplibre-gl";
import { rgbaDe, type TokensMapa } from "./tokensMapa";
import { localeDelDocumento, t } from "@/lib/i18n";

/** Fuente vectorial de Positron. Sin ella es el estilo de reserva. */
export const FUENTE_OPENMAPTILES = "openmaptiles";
/** Fuente raster de Natural Earth II. Positron la declara con este id; si no, se añade. */
export const FUENTE_NE = "ne2_shaded";
export const URL_NE = "https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png";
/** Fuente del modelo de elevación (AWS Terrain Tiles, antes Mapzen). */
export const FUENTE_DEM = "base-dem";
export const URL_DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";

export const ATRIBUCION_NE = '<a href="https://www.naturalearthdata.com/" target="_blank">Natural Earth</a>';
/** La atribución del relieve, en el idioma de la página: el mapa se monta fuera del render. */
const atribucionDem = () =>
  `<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank">${t("datos.mapa.atribucionRelieve", undefined, localeDelDocumento())}</a>`;

export const CAPA_RELIEVE_NE = "base-relieve-ne";
export const CAPA_VEGETACION = "base-vegetacion";
export const CAPA_ARENA = "base-arena";
export const CAPA_HIELO = "base-hielo";
export const CAPA_RELIEVE_DEM = "base-relieve-dem";
export const CAPA_PICOS = "base-picos";

/** Todas, en el orden en que se apilan (de abajo arriba). */
export const CAPAS_GEOGRAFIA: readonly string[] = [
  CAPA_RELIEVE_NE,
  CAPA_VEGETACION,
  CAPA_ARENA,
  CAPA_HIELO,
  CAPA_RELIEVE_DEM,
  CAPA_PICOS,
];

/** Lo que este módulo lee de una capa de `map.getStyle().layers`. */
interface Capa {
  id: string;
  type: string;
  "source-layer"?: string;
}

const POLIGONO = ["match", ["geometry-type"], ["MultiPolygon", "Polygon"], true, false];
const claseEn = (clases: string[]) => ["all", POLIGONO, ["match", ["get", "class"], clases, true, false]];

/** Rampa de opacidad por zoom: visible de `z0` a `z1` y fundida entre `z1` y `z2`. */
const desvanece = (max: number, z1: number, z2: number) => ["interpolate", ["linear"], ["zoom"], z1, max, z2, 0];
const aparece = (max: number, z1: number, z2: number) => ["interpolate", ["linear"], ["zoom"], z1, 0, z2, max];

/** `color` con alfa `a` (los hillshade no tienen opacidad: el alfa va en el color). */
function conAlfa(color: string, a: number): string {
  const c = rgbaDe(color);
  if (!c) return color;
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${+(a * c[3]).toFixed(3)})`;
}

/**
 * El `paint` de cada capa de geografía con los tokens `t`. Lo usan la creación de las capas
 * y el repintado al cambiar de tema, así que las dos dicen siempre lo mismo.
 */
export function paintGeografia(t: TokensMapa): Record<string, Record<string, unknown>> {
  const oscuro = t.tema === "oscuro";
  return {
    [CAPA_RELIEVE_NE]: {
      // En oscuro, gris y apagado: la imagen de Natural Earth es clara y verdosa.
      "raster-opacity": desvanece(oscuro ? 0.5 : 0.45, 5, 7),
      "raster-saturation": oscuro ? -1 : -0.35,
      "raster-brightness-max": oscuro ? 0.32 : 1,
      "raster-brightness-min": oscuro ? 0 : 0.1,
      "raster-contrast": oscuro ? 0.1 : 0,
    },
    [CAPA_VEGETACION]: {
      "fill-color": t.vegetacion,
      "fill-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0.35, 8, 0.6, 13, 0.45],
    },
    [CAPA_ARENA]: { "fill-color": t.arena, "fill-opacity": 0.6 },
    [CAPA_HIELO]: { "fill-color": t.hielo, "fill-opacity": 0.8 },
    [CAPA_RELIEVE_DEM]: {
      "hillshade-exaggeration": aparece(oscuro ? 0.6 : 0.55, 5, 7),
      "hillshade-shadow-color": conAlfa(t.relieveSombra, oscuro ? 0.85 : 0.75),
      "hillshade-highlight-color": conAlfa(t.relieveLuz, oscuro ? 0.2 : 0.5),
      "hillshade-accent-color": conAlfa(t.relieveSombra, oscuro ? 0.45 : 0.35),
      "hillshade-illumination-direction": 315,
    },
    [CAPA_PICOS]: {
      "text-color": t.fgSubtle,
      "text-halo-color": t.halo,
      "text-halo-width": 1.2,
    },
  };
}

/** El id de la primera capa del estilo que cumple `cumple`, o `undefined`. */
function primera(map: MapaMapLibre, cumple: (c: Capa) => boolean): string | undefined {
  const capas = (map.getStyle()?.layers ?? []) as unknown as Capa[];
  return capas.find(cumple)?.id;
}

const esAgua = (c: Capa) => c.id === "water" || (c.type === "fill" && c["source-layer"] === "water");
const esRio = (c: Capa) => c["source-layer"] === "waterway" && c.type === "line";
const esSimbolo = (c: Capa) => c.type === "symbol";
const esRotuloDeLugar = (c: Capa) => c.type === "symbol" && c["source-layer"] === "place";

/**
 * Añade la geografía al estilo cargado de `map` (ver la cabecera). Idempotente: lo que ya
 * existe no se vuelve a añadir, y sí se repinta con `t`. No hace nada en el estilo de reserva.
 */
export function ponerGeografiaBase(map: MapaMapLibre, t: TokensMapa): void {
  if (!map.getSource(FUENTE_OPENMAPTILES)) return;
  const paint = paintGeografia(t);

  if (!map.getSource(FUENTE_NE)) {
    map.addSource(FUENTE_NE, { type: "raster", tiles: [URL_NE], tileSize: 256, maxzoom: 6, attribution: ATRIBUCION_NE });
  }
  if (!map.getSource(FUENTE_DEM)) {
    map.addSource(FUENTE_DEM, {
      type: "raster-dem",
      tiles: [URL_DEM],
      encoding: "terrarium",
      tileSize: 256,
      // Hasta z12 basta para un hillshade de contexto: más allá MapLibre sobre-amplía y se
      // ahorran peticiones.
      maxzoom: 12,
      attribution: atribucionDem(),
    });
  }

  // Por debajo del agua: el relieve de Natural Earth y las coberturas.
  const bajoAgua = primera(map, esAgua) ?? primera(map, esSimbolo);
  if (!map.getLayer(CAPA_RELIEVE_NE)) {
    map.addLayer(
      { id: CAPA_RELIEVE_NE, type: "raster", source: FUENTE_NE, maxzoom: 7.5, paint: paint[CAPA_RELIEVE_NE] as never },
      bajoAgua,
    );
  }
  const coberturas: [string, string[], number][] = [
    [CAPA_VEGETACION, ["wood", "grass", "wetland"], 4],
    [CAPA_ARENA, ["sand", "rock"], 5],
    [CAPA_HIELO, ["ice"], 0],
  ];
  for (const [id, clases, minzoom] of coberturas) {
    if (map.getLayer(id)) continue;
    map.addLayer(
      {
        id,
        type: "fill",
        source: FUENTE_OPENMAPTILES,
        "source-layer": "landcover",
        minzoom,
        filter: claseEn(clases) as never,
        paint: paint[id] as never,
      },
      bajoAgua,
    );
  }

  // El hillshade, encima del agua (en llano no pinta) y debajo de ríos, carreteras y rótulos.
  if (!map.getLayer(CAPA_RELIEVE_DEM)) {
    map.addLayer(
      { id: CAPA_RELIEVE_DEM, type: "hillshade", source: FUENTE_DEM, minzoom: 4.5, paint: paint[CAPA_RELIEVE_DEM] as never },
      primera(map, esRio) ?? primera(map, esSimbolo),
    );
  }

  // Cumbres: bajo los rótulos de lugar, que mandan si chocan.
  if (!map.getLayer(CAPA_PICOS)) {
    map.addLayer(
      {
        id: CAPA_PICOS,
        type: "symbol",
        source: FUENTE_OPENMAPTILES,
        "source-layer": "mountain_peak",
        minzoom: 9,
        filter: ["match", ["geometry-type"], ["MultiPoint", "Point"], true, false] as never,
        layout: {
          "text-field": ["coalesce", ["get", "name:es"], ["get", "name"]] as never,
          "text-font": ["Noto Sans Italic"],
          "text-size": 11,
          "text-max-width": 8,
          "text-offset": [0, 0.4],
          "text-anchor": "top",
        },
        paint: paint[CAPA_PICOS] as never,
      },
      primera(map, esRotuloDeLugar),
    );
  }

  pintarGeografiaBase(map, t);
}

const iguales = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Repinta las capas de geografía que existan con los tokens `t`. Idempotente. */
export function pintarGeografiaBase(map: MapaMapLibre, t: TokensMapa): void {
  for (const [id, paint] of Object.entries(paintGeografia(t))) {
    if (!map.getLayer(id)) continue;
    for (const [prop, valor] of Object.entries(paint)) {
      if (iguales(map.getPaintProperty(id, prop), valor)) continue;
      map.setPaintProperty(id, prop, valor as never);
    }
  }
}
