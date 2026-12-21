"use client";

import maplibregl, { type Map, type LngLatBoundsLike } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { registrarEspejo, registrarMapa } from "@/lib/map/instancia";
import { ATRIBUCIONES_MAPA } from "@/lib/map/atribucion";
import { TOKENS_POR_DEFECTO, rgbaDe, useTokensMapa, type TokensMapa } from "@/lib/map/tokensMapa";
import { bordePorContraste } from "@/lib/map/bordeContraste";
import { STYLE_URL, esFronteraAdministrativaBase, estiloReserva } from "@/lib/map/estilo";
import { NOMBRE_DE_LA_FEATURE, localeMapLibre } from "@/lib/map/nombresMapa";
import { TextoMarcado } from "@/components/ui/TextoMarcado";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { tintarEstiloBase } from "@/lib/map/tinteBase";
import { pintarGeografiaBase, ponerGeografiaBase } from "@/lib/map/geografiaBase";
import { CAPAS_BASE_ACTUAL, aplicarCapasBase, type CapasBase } from "@/lib/map/capasBase";
import { cargarContextoMundial } from "@/lib/map/contextoMundial";
import { ESTADO_FOCO, instalarModoUbicaciones } from "@/lib/map/modoUbicaciones";
import { crearPulsacionLarga } from "@/lib/map/pulsacionLarga";
import type { GeoFeatureCollection } from "@/lib/types";
import type { Cartografia } from "@/lib/query/territorio/red";
import type { Fila } from "@/lib/core/fila";
import type { GruposEstilo } from "@/lib/store/types";
import type { PatronFuente } from "@/lib/core/fuentes";
import type { MarcaHeredados } from "@/lib/core/categoria";
import { contornosDeGrupos } from "@/lib/core/contorno";
import { expresionesGrupos } from "@/lib/map/capasGrupos";
import { leerAncestros } from "@/lib/core/frontera";
import type { CadenaVisible } from "@/lib/core/zoomNav";
import { cajaDeEncuadre } from "@/lib/core/cajaEncuadre";
import { coloreadoPolitico, type ColoreadoPolitico } from "@/lib/core/coloreadoPolitico";
import { OPACIDAD_BORDE_POLITICO } from "@/lib/core/paletaPolitica";
import {
  expresionAnchoBorde,
  expresionSortKeyBorde,
} from "@/lib/core/estiloFrontera";
import {
  colorearPuntos,
  coloresDeMatch,
  propsDeFeaturePunto,
  type PropsPuntoPintado,
  type PuntosFC,
} from "@/lib/core/puntos";
import { NO_DATA, coloresMatchExpression, oscurecer } from "@/lib/colors";

/** Un grupo listo para pintar: identidad, color y los códigos TAL Y COMO aparecen en la
 *  capa que se está dibujando. Lo compone `MapCanvas`, que sí conoce nivel y jerarquía. */
export interface GrupoDibujado {
  id: string;
  color: string;
  codigos: string[];
}

/**
 * Cómo se colorea el mapa: por la propia geometría (el mapa político) o con los colores que le dan
 * (`coloresOverride`: un dato, una consulta, unas clases, el Gobierno o una lente de un dominio, todos
 * calculados fuera del mapa). El mapa no sabe de qué son (fase 5, P6b: un solo camino de color).
 */
export type MapMode =
  /** Mapa político: el color sale de la propia geometría, no de las filas. */
  | { kind: "politico" }
  /** Los colores de `coloresOverride` (ninguno: todo sin dato). */
  | { kind: "simulado" };

export type ElectionMapProps = {
  /** GeoJSON con las geometrías a pintar. */
  geom: GeoFeatureCollection;
  /**
   * Las filas de la vista (alineadas a `geom` por `clave`): el orden del teclado entre ubicaciones.
   * El color no sale de aquí, sino de `coloresOverride`.
   */
  results: readonly Fila[];
  /** Modo de coloreado. */
  mode: MapMode;
  /** Los colores de cada unidad (clave → color), calculados fuera del mapa: los del modo `simulado`. */
  coloresOverride?: Array<{ clave: string; color: string }> | null;
  /**
   * Tramas de FUENTE (varias fuentes para el dato, `lib/core/fuentes.ts`): los
   * territorios de cada fuente no primaria llevan su trama sobre el color. El color
   * sigue siendo la magnitud. Lo reconstruido no lleva trama (se retiró a petición del
   * usuario): lo marcan la ficha, el Inspector y la Tabla con «≈».
   *
   * Con lo HEREDADO (la lente Gobierno, una medida categórica) llega además su marca
   * (`tipo: "heredado"`, `MarcaHeredados` de `lib/core/categoria.ts`), que no es una trama: el
   * relleno ya trae el tinte y aquí se le pone el contorno discontinuo (`HEREDADO_LAYER`, §4.2.4).
   */
  tramas?: TramaMapa[];
  /** Callback al hacer click en una feature. */
  onClickFeature?: (codigoIne: string) => void;
  /** Callback al pasar el cursor por una feature (puede ser null al salir). El
   *  `punto` son las coordenadas del cursor DENTRO del contenedor del mapa, para
   *  que el shell pueda colocar ahí la ficha de información sin volver a mirar el
   *  evento del DOM. */
  onHoverFeature?: (codigoIne: string | null, punto?: { x: number; y: number }) => void;
  /** clave actualmente seleccionado, para resaltarlo. */
  selectedCodigo?: string | null;
  /** Grupos de selección — se resaltan con el color de cada grupo. */
  /** Grupos YA TRADUCIDOS al espacio de códigos del render (ver `codigosRender`). Este
   *  componente es presentacional y los filtros de MapLibre son planos: aquí no se sabe
   *  qué nivel se está pintando, así que no se puede traducir un miembro a su código. */
  selectionGroups?: GrupoDibujado[];
  /** Si los grupos se dibujan sobre el mapa (por defecto sí). Ocultarlos no los borra. */
  gruposVisibles?: boolean;
  /** Cómo se dibuja un grupo: relleno translúcido por unidad (`relleno`, por defecto) o
   *  solo el perímetro compartido del grupo, sin fondo (`frontera`). */
  gruposEstilo?: GruposEstilo;
  /** Ids de los grupos cuyos miembros YA se pintan con el valor del grupo: su relleno
   *  de identidad se retira (teñiría la coropleta) y su identidad la lleva el borde. */
  gruposPorValor?: string[];
  /** Ctrl+RC sobre una feature: añadir/quitar del grupo activo. */
  onGroupToggle?: (codigoIne: string) => void;
  /** Alt+clic sobre una feature: gesto de frontera de detalle (niveles mixtos).
   *  `collapse` = se pulsó además Mayús (eje fundir con el nivel superior).
   *  `props` = propiedades de la feature (para distinguir base de hijo expandido). */
  onLodGesture?: (
    codigoIne: string,
    opts: { collapse: boolean; props?: Record<string, unknown> },
  ) => void;
  /** Clic derecho SIN Ctrl sobre una feature: abre el menú contextual de la
   *  ubicación. `punto` va en coordenadas del contenedor del mapa (como el hover),
   *  `props` son las propiedades de la feature (distinguen base de hijo desplegado). */
  onContextMenuFeature?: (
    codigoIne: string,
    punto: { x: number; y: number },
    props: Record<string, unknown>,
  ) => void;
  /** Algo que invalida el menú abierto: mover la cámara o pulsar fuera de una unidad. */
  onCerrarMenu?: () => void;
  /** Clic en el mapa fuera de cualquier unidad (mar/fondo). */
  onBackgroundClick?: () => void;
  /** Clave de encuadre: solo se reencuadra la cámara cuando ESTA clave cambia
   *  (navegación: cambio de nivel o de camino de drill). Los cambios de `geom`
   *  por expandir/colapsar/grupos NO mueven la cámara. */
  fitKey?: string;
  /**
   * Adónde mirar si `geom` viene vacía (una fuente histórica sin lindes de esa fecha). Sin
   * lindes no hay de dónde sacar el encuadre, y el mapa se quedaba en el inicial.
   */
  encuadreVacio?: LngLatBoundsLike;
  /** Navegación por zoom (LOD por viewport) activa: al mover/zoom el mapa reporta el
   *  zoom y lo que tiene pintado vía `onViewportChange`. */
  zoomNavEnabled?: boolean;
  /**
   * Reporta el estado del viewport tras cada `moveend` (zoom + pan): el zoom actual, lo que se ve
   * (cada feature pintada con su cadena de antepasados, de la más honda a la unidad de la vista:
   * `CadenaVisible`), los límites del viewport `[oeste, sur, este, norte]` y el zoom al que se
   * encuadró el ámbito (`null` si aún no se ha encuadrado). Lo usa `MapCanvas` para fijar la banda de
   * detalle (frontera) y el bbox de la capa del encuadre.
   */
  onViewportChange?: (
    zoom: number,
    visibles: CadenaVisible[],
    bounds: [number, number, number, number],
    zoomEncuadre: number | null,
  ) => void;
  /**
   * Este mapa es EL mapa: la coordenada A, el que se registra para el export y el que
   * enfoca el teclado. El ESPEJO de una comparación (la B) pasa `false`. Por defecto sí.
   */
  principal?: boolean;
  /** Recibe la instancia de MapLibre al crearla y `null` al destruirla (sincronía de cámaras). */
  onMapa?: (map: Map | null) => void;
  /**
   * Con `false` el mapa solo EMITE hover: sin clic, sin menú contextual, sin gestos de
   * frontera ni control de zoom. Es lo que hace pasivo al espejo: se mira, no se maneja.
   */
  interactivo?: boolean;
  /**
   * Asentamientos que dibujar como puntos, o `null`. Llegan SIN color: el color de cada
   * uno se resuelve aquí contra la misma expresión que pinta las áreas
   * (`coloresDeMatch`), de modo que un punto y el territorio del que hereda no pueden
   * salir de colores distintos en ningún modo de mapa.
   */
  puntos?: PuntosFC | null;
  /**
   * Mapa por asentamientos: el relleno de las áreas se apaga (opacidad 0, no oculto:
   * la navegación por zoom sigue leyendo qué territorios hay en pantalla, y los puntos
   * heredan el color del más pequeño) y manda la capa de puntos.
   */
  soloPuntos?: boolean;
  /** Con `soloPuntos`: si se dibujan las líneas de frontera como referencia. */
  fronterasVisibles?: boolean;
  /**
   * Qué se ve del MAPA BASE además de la geografía (fronteras y nombres de países,
   * ciudades, carreteras de hoy; `lib/map/capasBase.ts`). Por defecto, todo.
   */
  capasBase?: CapasBase;
  /**
   * Fronteras del NIVEL SUPERIOR al que se ve (comunidades sobre provincias, provincias
   * sobre municipios…), ya con las reasignaciones aplicadas, que se dibujan con trazo
   * grueso (`padres-line`). `null`/ausente = sin capa. No participa en el relleno ni en
   * los eventos: es solo línea.
   */
  fronterasSuperiores?: GeoFeatureCollection | null;
  /** Interruptor del usuario para `fronterasSuperiores` (no vacía la capa: la oculta). */
  fronterasSuperioresVisibles?: boolean;
  /**
   * Países del fondo con la geometría efectiva (un país al que se le movió una
   * comunidad, o uno virtual). Sustituye a la capa de contexto mundial mientras llegue;
   * con `null` vuelve a la colección mundial de siempre.
   */
  contextoMundial?: GeoFeatureCollection | null;
  /**
   * La cartografía y el año de los países del fondo (NIV-86): los de la vista cuando la vista los
   * usa; `null` (o sin él), los de defecto de hoy.
   */
  cartografiaContexto?: Cartografia | null;
  /**
   * Aún no se sabe la cartografía del fondo (la vista del enlace no se ha aplicado o la jerarquía no
   * ha llegado): el fondo espera, para no pedir el mundo de defecto y luego el bueno. Va aparte de
   * `cartografiaContexto` porque un `undefined` explícito cae en su valor por defecto.
   */
  contextoEnEspera?: boolean;
  /** Hover sobre un punto (o `null` al salir), en coordenadas del contenedor. */
  onHoverPunto?: (p: PropsPuntoPintado | null, punto?: { x: number; y: number }) => void;
  /** Clic sobre un punto. */
  onClickPunto?: (p: PropsPuntoPintado) => void;
  /**
   * Zoom y límites `[oeste, sur, este, norte]` tras cada movimiento, SIN las guardas de
   * `onViewportChange` (que exige relleno pintado y navegación por zoom): los puntos se
   * piden por encuadre aunque no haya ninguna área visible.
   */
  onVistaPuntos?: (zoom: number, bounds: [number, number, number, number]) => void;
  /**
   * Si un punto sin dato propio toma el color del territorio que lo contiene. Falso
   * cuando el dato es un TOTAL (población, votos…): el de España no es el de Madrid.
   */
  heredarColor?: boolean;
  /** Colores PROPIOS de algunos puntos (código → color): mandan sobre la herencia. */
  coloresPuntos?: ReadonlyMap<string, string> | null;
  /**
   * Qué es una unidad que el modo no colorea. `sin-dato` (por defecto): sin relleno y con
   * borde discontinuo (§4.2.4). `no-cumple`: la consulta resaltada, donde lo que no casa SÍ
   * tiene dato y no cumple; va en `--map-fuera` (el «gris» que dice su leyenda) y sin borde
   * de «sin dato».
   */
  resto?: "sin-dato" | "no-cumple";
  /** La segunda opinión: contornos punteados de otra fuente histórica, sin interacción. */
  segundaOpinion?: GeoFeatureCollection | null;
};

const SOURCE_ID = "ambitos";
const FILL_LAYER = "ambitos-fill";
/** Lo que llega en `tramas`: la trama de una fuente o la marca de lo heredado. */
type TramaFuente = { id: string; patron: PatronFuente; codigos: string[] };
type TramaMapa = TramaFuente | MarcaHeredados;
const esHeredado = (t: TramaMapa): t is MarcaHeredados => "tipo" in t && t.tipo === "heredado";

/** Una capa por trama de fuente. */
const PATRONES_FUENTE: PatronFuente[] = ["puntos", "horizontal", "cruz"];
const capaFuente = (p: PatronFuente) => `ambitos-fuente-${p}`;
const imagenFuente = (p: PatronFuente) => `trama-fuente-${p}`;
const LINE_LAYER = "ambitos-line";
/** Borde discontinuo 2-2 de las unidades sin dato (sin relleno), encima de `LINE_LAYER`. */
const SIN_DATO_LAYER = "ambitos-sin-dato-line";
/** Contorno de la unidad bajo el cursor (feature-state `hover`; un filtro no puede leerlo). */
const HOVER_LAYER = "ambitos-hover";
/** Halo bajo el contorno de la selección: la separa de cualquier relleno, claro u oscuro. */
const SELECTED_HALO_LAYER = "ambitos-selected-halo";
const SELECTED_LAYER = "ambitos-selected";
/** Ubicación enfocada con el teclado (modo «Ubicaciones», `lib/map/modoUbicaciones.ts`). */
const FOCO_LAYER = "ambitos-foco";

/** Imagen RGBA en memoria, como la aceptan `addImage` y `updateImage`. */
type ImagenTrama = { width: number; height: number; data: Uint8Array };

/** Transparencia de la tinta de las tramas: deja leer el color de debajo. */
const ALFA_TRAMA = 165;

/** La tinta de las tramas en RGB, de `--map-trama`. Un token que no se entienda cae al
 *  del tema claro: una trama siempre se tiene que pintar. */
function tintaTrama(color: string): [number, number, number] {
  const [r, g, b] = rgbaDe(color) ?? rgbaDe(TOKENS_POR_DEFECTO.claro.trama)!;
  return [r, g, b];
}

/**
 * Tramas de FUENTE: puntos, rayas horizontales y cuadrícula. Se generan como RGBA en
 * memoria (sin <canvas>, para no depender del DOM) y teselan sin costuras. La tinta es
 * `--map-trama`, con transparencia para que el color de debajo se siga leyendo: al
 * cambiar de tema se repinta con `updateImage` (mismo tamaño).
 */
function tramaFuente(patron: PatronFuente, tinta: [number, number, number], size = 10): ImagenTrama {
  const data = new Uint8Array(size * size * 4);
  const pinta = (x: number, y: number) => {
    switch (patron) {
      case "puntos": return x % 5 < 2 && y % 5 < 2;
      case "horizontal": return y % 5 < 1;
      case "cruz": return x % 5 < 1 || y % 5 < 1;
    }
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!pinta(x, y)) continue;
      const i = (y * size + x) * 4;
      data[i] = tinta[0];
      data[i + 1] = tinta[1];
      data[i + 2] = tinta[2];
      data[i + 3] = ALFA_TRAMA;
    }
  }
  return { width: size, height: size, data };
}

/** Tinta con la que están pintadas las tramas de cada mapa (todas pasan por `ponTramas`). */
const tintaDeTramas = new WeakMap<Map, string>();
/** Las imágenes de las tramas de fuente, una por patrón. */
const IMAGENES_TRAMA = PATRONES_FUENTE.map(imagenFuente);

/**
 * Deja las tramas del mapa con la tinta `color`: crea las que falten (las que `setStyle`
 * se llevó) y repinta con `updateImage` las que ya estaban con otra. Idempotente: con la
 * misma tinta no toca nada, así que `apply()` y el efecto del tema la llaman sin más.
 */
function ponTramas(map: Map, color: string) {
  const puesta = tintaDeTramas.get(map);
  if (puesta === color && IMAGENES_TRAMA.every((id) => map.hasImage(id))) return;
  const tinta = tintaTrama(color);
  const imagenes = PATRONES_FUENTE.map((p) => [imagenFuente(p), tramaFuente(p, tinta)] as [string, ImagenTrama]);
  for (const [id, img] of imagenes) {
    if (!map.hasImage(id)) map.addImage(id, img as never, { pixelRatio: 2 });
    else if (puesta !== color) map.updateImage(id, img as never);
  }
  tintaDeTramas.set(map, color);
}

/** Filtro de cada capa de trama de fuente: los códigos de las fuentes con ese patrón. */
function filtrosFuente(tramas: readonly TramaFuente[]) {
  const out = {} as Record<PatronFuente, never>;
  for (const p of PATRONES_FUENTE) {
    const codigos = tramas.filter((t) => t.patron === p).flatMap((t) => t.codigos);
    out[p] = ["in", ["get", "clave"], ["literal", codigos]] as never;
  }
  return out;
}

/** Contorno de lo HEREDADO (lente Gobierno: la unidad toma el mandato de la que la
 *  contiene, §4.2.4): discontinuo 4-2, del color de su gobierno oscurecido, sobre el tinte
 *  de ese color que ya lleva el relleno. ENCIMA de `LINE_LAYER` (debajo, la frontera normal
 *  lo taparía); la capa existe siempre y, sin heredados, su filtro no casa con nada. */
const HEREDADO_LAYER = "ambitos-heredado-line";
const DISCONTINUO_HEREDADO = [4, 2];

// Capa de contexto: fronteras de todos los países del mundo (dataset `world.*`).
// Se pinta POR DEBAJO de los ámbitos electorales (España queda encima).
const WORLD_SOURCE_ID = "world-paises";
const WORLD_FILL_LAYER = "world-paises-fill";
const WORLD_LINE_LAYER = "world-paises-line";
const WORLD_LABEL_LAYER = "world-paises-label";

// Contorno de grupos (estilo "frontera"): una sola fuente GeoJSON con el perímetro
// disuelto de cada grupo y una sola capa `line` coloreada por feature.
const GROUP_OUTLINE_SOURCE = "grupo-contornos";
const GROUP_OUTLINE_LAYER = "grupo-contornos-line";
const FC_VACIA: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

// Frontera gruesa del NIVEL SUPERIOR al que se ve (comunidades sobre provincias,
// provincias sobre municipios…), con la geometría EFECTIVA del escenario. `ambitos-line`
// solo dibuja los anillos del nivel que se ve, y la línea de OSM del mapa base (apagada,
// ver `esFronteraAdministrativaBase`) no sabe de reasignaciones: esta capa es la única
// que enseña dónde quedan las comunidades/provincias tras mover una ubicación.
const PADRES_SOURCE = "padres";
const PADRES_LAYER = "padres-line";
const SEGUNDA_SOURCE = "segunda-opinion";
const SEGUNDA_LAYER = "segunda-opinion-line";

// Rótulos del mapa político: una fuente de PUNTOS derivada (uno por unidad). Un
// `symbol` sobre la fuente de polígonos pondría un rótulo por parte y por tesela.
const ROTULO_SOURCE = "ambitos-rotulos";
const ROTULO_LAYER = "ambitos-rotulo";
/** La única pila de glifos que sirve OpenFreeMap para Positron; la de MapLibre por
 *  defecto (Open Sans / Arial Unicode) devuelve 404 y el rótulo no llega a pintarse. */
const FUENTE_ROTULO = ["Noto Sans Regular"];
/** Etiquetas de país del mapa base: en modo político duplicarían las propias. */
const ETIQUETA_BASE_PAIS = /^label_country/;

// Borde de los ámbitos: el normal y el del mapa político, donde la frontera es el dato.
// El grosor depende del nivel de cada feature (`rango_borde`, ver `lib/core/estiloFrontera.ts`);
// el color y la opacidad normal son de tema (`--map-borde`, `--map-borde-opacidad`).
const BORDE_ANCHO = expresionAnchoBorde(false);
const BORDE_ANCHO_POLITICO = expresionAnchoBorde(true);
const BORDE_OPACIDAD_POLITICO = OPACIDAD_BORDE_POLITICO;
/** «Sin dato»: borde discontinuo 2-2 (§4.2.4), en unidades del ancho de la línea. */
const DISCONTINUO_SIN_DATO = [2, 2];
/** Selección: contorno de 2,5 px sobre un halo de 4,5 px (§4.2.4). */
const SELECCION_ANCHO = 2.5;
const SELECCION_HALO_ANCHO = 4.5;
/** Hover: contorno de 1,5 px en `--fg`, además del realce del relleno. */
const HOVER_ANCHO = 1.5;
/** Foco del teclado: contorno de 2 px en `--map-foco`, discontinuo 3-2 (§4.2.4). */
const FOCO_ANCHO = 2;
const DISCONTINUO_FOCO = [3, 2];

// Asentamientos como puntos: una fuente con el color ya resuelto en cada feature.
const PUNTOS_SOURCE = "asentamientos";
const PUNTOS_LAYER = "asentamientos-circle";
const PUNTOS_ROTULO_LAYER = "asentamientos-rotulo";

/** Opacidad normal del relleno de las áreas (con realce al pasar por encima). */
const FILL_OPACIDAD = ["case", ["boolean", ["feature-state", "hover"], false], 0.95, 0.78];

/** Radio de un punto: crece con el zoom y con la importancia (`rango` bajo). */
const RADIO_PUNTO = [
  "interpolate", ["linear"], ["zoom"],
  2, ["max", 1.5, ["-", 7, ["*", 0.5, ["get", "rango"]]]],
  8, ["max", 2.5, ["-", 10, ["*", 0.55, ["get", "rango"]]]],
  14, ["max", 3.5, ["-", 13, ["*", 0.5, ["get", "rango"]]]],
];
const ES_HEREDADO = ["boolean", ["get", "heredado"], false];
const SIN_DATO = ["boolean", ["get", "sin_dato"], false];
const EN_HOVER = ["boolean", ["feature-state", "hover"], false];
const EN_FOCO = ["boolean", ["feature-state", ESTADO_FOCO], false];

/**
 * Dónde va una línea que debe quedar DEBAJO del hover y de la selección (grupos,
 * contornos, fronteras superiores): bajo la primera de esas capas que
 * exista. Un `beforeId` que no existe no lanza: MapLibre descarta la capa en silencio.
 */
function debajoDeMarcas(map: Map): string | undefined {
  for (const id of [HOVER_LAYER, SELECTED_HALO_LAYER, SELECTED_LAYER]) if (map.getLayer(id)) return id;
  return undefined;
}

/** Filtro que no casa con nada / con todo (lista vacía: como `filtrosFuente`). */
const NINGUNO = ["in", ["get", "clave"], ["literal", []]];
const TODOS = ["!", NINGUNO];

/** Lo que pinta `HEREDADO_LAYER`: las unidades heredadas y el borde de cada una. */
interface PinturaHeredados {
  /** `match` por etiquetas (búsqueda por tabla), o `NINGUNO` sin heredados. */
  filtro: unknown;
  bordes: Array<{ clave: string; color: string }>;
}

function pinturaHeredados(tramas: readonly TramaMapa[] | undefined): PinturaHeredados {
  const bordes = new globalThis.Map<string, string>();
  const codigos = new Set<string>();
  for (const t of tramas ?? []) {
    if (!esHeredado(t)) continue;
    for (const c of t.codigos) codigos.add(c);
    for (const b of t.bordes) bordes.set(b.clave, b.color);
  }
  return {
    // Las etiquetas de una `match` no pueden repetirse ni faltar: van únicas, y sin
    // ninguna el filtro es el que no casa con nada.
    filtro: codigos.size > 0 ? ["match", ["get", "clave"], [...codigos], true, false] : NINGUNO,
    bordes: [...bordes].filter(([c]) => codigos.has(c)).map(([clave, color]) => ({ clave, color })),
  };
}

/**
 * Filtros de las dos capas de borde: la continua (`LINE_LAYER`) para las unidades con
 * color y la discontinua (`SIN_DATO_LAYER`) para las que no lo tienen. `conDato = null` =
 * no hay «sin dato» que marcar: la continua para todas. Es una `match` por etiquetas
 * (búsqueda por tabla en MapLibre), no un `in` lineal sobre miles de códigos; las
 * etiquetas llegan únicas porque salen de las claves de un `Map`.
 */
function filtrosBorde(conDato: readonly string[] | null): { linea: unknown; sinDato: unknown } {
  if (conDato === null) return { linea: null, sinDato: NINGUNO };
  if (conDato.length === 0) return { linea: NINGUNO, sinDato: TODOS };
  return {
    linea: ["match", ["get", "clave"], [...conDato], true, false],
    sinDato: ["match", ["get", "clave"], [...conDato], false, true],
  };
}

/** `paint` de las capas que dependen del tema. Lo usan la creación de cada capa y el
 *  repintado al cambiar de tema, para que no puedan divergir. */
const paintRotulo = (t: TokensMapa) => ({ "text-color": t.etiqueta, "text-halo-color": t.halo });
const paintPuntosBorde = (t: TokensMapa) => ["case", ES_HEREDADO, ["get", "color"], t.borde];

/** `setPaintProperty` solo si el valor cambia (MapLibre lo ignoraría igual, pero así ni se
 *  le llama) y solo si la capa existe. */
function ponPaint(map: Map, capa: string, prop: string, valor: unknown) {
  if (!map.getLayer(capa)) return;
  if (JSON.stringify(map.getPaintProperty(capa, prop)) === JSON.stringify(valor)) return;
  map.setPaintProperty(capa, prop, valor as never);
}

/**
 * La frontera de las unidades CON relleno y el contorno de hover, elegidos por unidad entre
 * las dos polaridades del tema (`lib/map/bordeContraste.ts`). `inversos` son los códigos
 * cuyo relleno pide `--map-borde-inverso`; sin ninguno, valores planos (una `match` sin
 * pares no es válida y MapLibre descartaría la capa en silencio). El mapa político dibuja
 * la frontera a `BORDE_OPACIDAD_POLITICO` con las dos polaridades: ahí la frontera es el dato.
 * `conRelleno` = cuántas unidades tienen relleno (para la polaridad de `padres-line`).
 */
function paintBordes(inversos: readonly string[], conRelleno: number, t: TokensMapa, politico: boolean) {
  const opacidad = politico ? BORDE_OPACIDAD_POLITICO : t.bordeOpacidad;
  const opacidadInversa = politico ? BORDE_OPACIDAD_POLITICO : t.bordeInversoOpacidad;
  // Las fronteras del nivel superior van por ENCIMA de los rellenos, a lo largo de lindes
  // entre unidades de colores distintos: una sola polaridad para toda la capa, la que pide
  // la mayoría de las unidades con relleno.
  const padres = inversos.length * 2 > conRelleno ? t.bordeInverso : t.borde;
  if (inversos.length === 0) return { color: t.borde as unknown, opacidad: opacidad as unknown, hover: t.fg as unknown, padres };
  const segun = (inverso: unknown, normal: unknown) =>
    inverso === normal ? normal : ["match", ["get", "clave"], [...inversos], inverso, normal];
  return {
    color: segun(t.bordeInverso, t.borde),
    opacidad: segun(opacidadInversa, opacidad),
    // El hover es `--fg`; sobre un relleno que pide la frontera inversa, la inversa (opaca).
    hover: segun(t.bordeInverso, t.fg),
    padres,
  };
}

/**
 * Pone el tema en las capas que ya existan, sin crear ni quitar ninguna. Idempotente:
 * un valor igual al vigente ni se manda. La frontera de las unidades con relleno y el
 * hover no van aquí: dependen también del relleno de cada una (`paintBordes`).
 */
function pintarTokens(map: Map, t: TokensMapa) {
  const pon = (capa: string, prop: string, valor: unknown) => ponPaint(map, capa, prop, valor);
  pon(SIN_DATO_LAYER, "line-color", t.borde);
  pon(SIN_DATO_LAYER, "line-opacity", t.bordeOpacidad);
  pon(SELECTED_HALO_LAYER, "line-color", t.bordeSobre);
  pon(SELECTED_HALO_LAYER, "line-opacity", t.bordeSobreOpacidad);
  pon(SELECTED_LAYER, "line-color", t.seleccion);
  pon(FOCO_LAYER, "line-color", t.foco);
  pon(WORLD_FILL_LAYER, "fill-color", t.fuera);
  pon(WORLD_LINE_LAYER, "line-color", t.borde);
  pon(WORLD_LINE_LAYER, "line-opacity", t.bordeOpacidad);
  pon(WORLD_LABEL_LAYER, "text-color", t.fgMuted);
  pon(WORLD_LABEL_LAYER, "text-halo-color", t.halo);
  for (const capa of [ROTULO_LAYER, PUNTOS_ROTULO_LAYER]) {
    for (const [prop, valor] of Object.entries(paintRotulo(t))) pon(capa, prop, valor);
  }
  pon(PUNTOS_LAYER, "circle-stroke-color", paintPuntosBorde(t));
}

// Dos capas para TODOS los grupos (no dos por grupo): con cientos de grupos, una capa
// por grupo hundía MapLibre. El color y la opacidad viajan en expresiones `match` por
// código. Conservan el prefijo `group-fill-`/`group-line-` del que tira la visibilidad.
const GROUP_FILL_LAYER = "group-fill-all";
const GROUP_LINE_LAYER = "group-line-all";

/**
 * Sincroniza las capas de grupo en el mapa con el array actual de grupos.
 * `porValor` = grupos cuyos miembros ya llevan el color del valor del grupo: se les
 * quita el relleno translúcido de identidad (que falsearía ese color) y se quedan con
 * su borde, que basta para reconocerlos.
 */
function syncGroupLayers(map: Map, groups: GrupoDibujado[], porValor: ReadonlySet<string>) {
  if (!map.getLayer(LINE_LAYER)) return; // capas base aún no inicializadas

  // Restos de cuando había una capa por grupo.
  for (const layer of map.getStyle().layers ?? []) {
    if (
      (layer.id.startsWith("group-fill-") || layer.id.startsWith("group-line-")) &&
      layer.id !== GROUP_FILL_LAYER &&
      layer.id !== GROUP_LINE_LAYER
    ) {
      map.removeLayer(layer.id);
    }
  }

  const { filter, color, opacidad } = expresionesGrupos(groups, porValor);

  if (map.getLayer(GROUP_FILL_LAYER)) {
    map.setFilter(GROUP_FILL_LAYER, filter as never);
    map.setPaintProperty(GROUP_FILL_LAYER, "fill-color", color);
    map.setPaintProperty(GROUP_FILL_LAYER, "fill-opacity", opacidad);
  } else {
    map.addLayer(
      {
        id: GROUP_FILL_LAYER,
        type: "fill",
        source: SOURCE_ID,
        paint: { "fill-color": color as never, "fill-opacity": opacidad as never },
        filter: filter as never,
      },
      LINE_LAYER, // insertar justo debajo de los bordes
    );
  }

  if (map.getLayer(GROUP_LINE_LAYER)) {
    map.setFilter(GROUP_LINE_LAYER, filter as never);
    map.setPaintProperty(GROUP_LINE_LAYER, "line-color", color);
  } else {
    map.addLayer(
      {
        id: GROUP_LINE_LAYER,
        type: "line",
        source: SOURCE_ID,
        paint: { "line-color": color as never, "line-width": 2.5, "line-opacity": 0.9 },
        filter: filter as never,
      },
      debajoDeMarcas(map), // justo debajo del hover y de la selección puntual
    );
  }
}

/**
 * Sincroniza la capa de contornos de grupo (estilo "frontera"). Una única fuente y una
 * única capa para todos los grupos: el color viaja en la feature. Con `fc` vacía la
 * capa sigue existiendo pero no pinta nada.
 */
function syncOutlineLayer(map: Map, fc: GeoJSON.FeatureCollection) {
  if (!map.getLayer(LINE_LAYER)) return; // capas base aún no inicializadas

  const src = map.getSource(GROUP_OUTLINE_SOURCE) as maplibregl.GeoJSONSource | undefined;
  if (src) {
    src.setData(fc);
  } else {
    map.addSource(GROUP_OUTLINE_SOURCE, { type: "geojson", data: fc });
  }

  if (!map.getLayer(GROUP_OUTLINE_LAYER)) {
    map.addLayer(
      {
        id: GROUP_OUTLINE_LAYER,
        type: "line",
        source: GROUP_OUTLINE_SOURCE,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": ["get", "color"],
          // Más grueso que los bordes normales del mapa: el grupo debe leerse como
          // una sola pieza aunque no tenga fondo.
          "line-width": [
            "interpolate", ["linear"], ["zoom"],
            4, 2.2,
            8, 3,
            12, 3.8,
          ],
          "line-opacity": 0.95,
        },
      },
      debajoDeMarcas(map), // justo debajo del hover y de la selección puntual
    );
  }
}

/** `line-color` por código: el contorno de cada unidad heredada (lente Gobierno), con el
 *  color de quien la gobierna. El resto (no casa con nada: la capa solo pinta esas
 *  unidades) es la frontera del tema. Nació para las dependencias del mapa político, que
 *  ya no llevan contorno propio (PR 30). */
function bordeDependenciaExpr(bordes: Array<{ clave: string; color: string }>, resto: string): unknown {
  if (bordes.length === 0) return resto;
  const e: unknown[] = ["match", ["get", "clave"]];
  for (const b of bordes) e.push(b.clave, b.color);
  e.push(resto);
  return e;
}

/**
 * Pone o quita lo que el mapa político añade al coloreado: rótulos propios, bordes
 * marcados, orden de pintado (las unidades pequeñas encima de las que las contienen) y
 * las etiquetas ajenas apagadas. Con `p = null` lo devuelve todo a su estado normal.
 */
function syncPolitico(map: Map, p: ColoreadoPolitico | null, t: TokensMapa, nombres: unknown) {
  if (!map.getLayer(LINE_LAYER)) return; // capas base aún no inicializadas
  const activo = p !== null;

  const datos = p?.rotulos ?? FC_VACIA;
  const src = map.getSource(ROTULO_SOURCE) as maplibregl.GeoJSONSource | undefined;
  if (src) src.setData(datos);
  else if (activo) map.addSource(ROTULO_SOURCE, { type: "geojson", data: datos });

  // Sin `glyphs` (estilo de fallback, sin proveedor de teselas) una capa de texto
  // rompe el estilo entero: el mapa político se queda entonces sin rótulos.
  if (activo && !map.getLayer(ROTULO_LAYER) && map.getStyle().glyphs) {
    map.addLayer({
      id: ROTULO_LAYER,
      type: "symbol",
      source: ROTULO_SOURCE,
      layout: {
        "text-field": nombres as never,
        "text-font": FUENTE_ROTULO,
        "text-size": ["interpolate", ["linear"], ["zoom"], 1, 9, 4, 12, 8, 15],
        "text-max-width": 7,
        "text-padding": 3,
        // Las unidades grandes eligen sitio primero; las pequeñas aparecen al acercarse.
        "symbol-sort-key": ["get", "orden"],
      },
      paint: { ...paintRotulo(t), "text-halo-width": 1.3 },
    });
  }

  // Las dependencias no llevan línea propia: su relleno es de la familia del color de su
  // metrópoli (`colorDependencia`) y las separa la frontera normal.

  // El grosor; la opacidad (y el color) los pone `paintBordes`, que ya sabe si es político.
  map.setPaintProperty(LINE_LAYER, "line-width", (activo ? BORDE_ANCHO_POLITICO : BORDE_ANCHO) as never);

  const orden: unknown[] = ["match", ["get", "clave"]];
  for (const [codigo, puesto] of p?.ordenPintado ?? []) orden.push(codigo, puesto);
  orden.push(0);
  map.setLayoutProperty(FILL_LAYER, "fill-sort-key", activo && orden.length > 3 ? orden : undefined);

  const visibilidad = activo ? "none" : "visible";
  for (const layer of map.getStyle().layers ?? []) {
    if (layer.id === WORLD_LABEL_LAYER || (layer.type === "symbol" && ETIQUETA_BASE_PAIS.test(layer.id))) {
      map.setLayoutProperty(layer.id, "visibility", visibilidad);
    }
  }
}

/**
 * Pone los datos de la capa de puntos y la crea la primera vez que hay algo que pintar.
 * Va ENCIMA de todo (sin `beforeId`): un punto debajo de un relleno no se ve.
 */
function syncPuntos(map: Map, fc: GeoJSON.FeatureCollection, t: TokensMapa) {
  if (!map.getLayer(LINE_LAYER)) return; // capas base aún no inicializadas
  const src = map.getSource(PUNTOS_SOURCE) as maplibregl.GeoJSONSource | undefined;
  if (src) {
    src.setData(fc);
    return;
  }
  if (fc.features.length === 0) return;
  map.addSource(PUNTOS_SOURCE, { type: "geojson", data: fc, promoteId: "clave" });
  map.addLayer({
    id: PUNTOS_LAYER,
    type: "circle",
    source: PUNTOS_SOURCE,
    // Los importantes se pintan encima de los pequeños cuando se pisan.
    layout: { "circle-sort-key": ["-", 0, ["get", "rango"]] as never },
    paint: {
      "circle-radius": RADIO_PUNTO as never,
      "circle-color": ["get", "color"],
      // Dato propio: disco lleno. Heredado: anillo del color sobre un relleno tenue,
      // que avisa de que el valor es de la unidad que lo contiene, no del punto.
      "circle-opacity": ["case", ES_HEREDADO, 0.3, SIN_DATO, 0.75, 0.92] as never,
      "circle-stroke-color": paintPuntosBorde(t) as never,
      "circle-stroke-width": ["case", EN_HOVER, 2.5, ES_HEREDADO, 1.8, 0.6] as never,
      "circle-stroke-opacity": 0.9,
    },
  });
  // Sin `glyphs` (estilo de fallback) una capa de texto rompe el estilo entero.
  if (map.getStyle().glyphs) {
    map.addLayer({
      id: PUNTOS_ROTULO_LAYER,
      type: "symbol",
      source: PUNTOS_SOURCE,
      layout: {
        "text-field": ["get", "nombre"],
        "text-font": FUENTE_ROTULO,
        "text-size": [
          "interpolate", ["linear"], ["zoom"],
          4, ["max", 9, ["-", 14, ["*", 0.5, ["get", "rango"]]]],
          12, ["max", 10, ["-", 16, ["*", 0.4, ["get", "rango"]]]],
        ] as never,
        "text-variable-anchor": ["left", "right", "top", "bottom"],
        "text-radial-offset": 0.7,
        "text-justify": "auto",
        "text-max-width": 8,
        // Los importantes eligen sitio primero; los pequeños aparecen al acercarse,
        // cuando dejan de chocar con los grandes.
        "symbol-sort-key": ["get", "rango"],
      },
      paint: { ...paintRotulo(t), "text-halo-width": 1.3 },
    });
  }
}

/**
 * Pone los datos de la capa de fronteras del nivel superior y la crea si falta. Va
 * justo DEBAJO de la selección puntual (y por encima de los bordes y contornos de grupo
 * que se crearon antes): una línea gruesa oscura que no tapa el resaltado.
 *
 * `visible` es el interruptor del usuario; en el mapa por puntos manda además
 * `fronteras`, como con las demás líneas (ver `syncRepresentacion`). Sin datos (`null`:
 * interruptor apagado, o aún sin geometría) la capa sigue existiendo pero vacía, así que
 * no hay que recrearla al volver a encenderla ni al cambiar de estilo.
 */
function syncPadresLayer(
  map: Map,
  fc: GeoJSON.FeatureCollection | null | undefined,
  visible: boolean,
  soloPuntos: boolean,
  fronteras: boolean,
  color: string,
) {
  if (!map.getLayer(SELECTED_LAYER)) return; // capas base aún no inicializadas

  const datos = fc ?? FC_VACIA;
  const src = map.getSource(PADRES_SOURCE) as maplibregl.GeoJSONSource | undefined;
  if (src) src.setData(datos);
  else map.addSource(PADRES_SOURCE, { type: "geojson", data: datos });

  if (!map.getLayer(PADRES_LAYER)) {
    map.addLayer(
      {
        id: PADRES_LAYER,
        type: "line",
        source: PADRES_SOURCE,
        layout: { "line-join": "round" },
        paint: {
          "line-color": color,
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, 1.2, 8, 2, 12, 2.8],
          "line-opacity": 0.9,
        },
      },
      debajoDeMarcas(map),
    );
  }
  map.setLayoutProperty(
    PADRES_LAYER,
    "visibility",
    visible && (!soloPuntos || fronteras) ? "visible" : "none",
  );
}

/**
 * La segunda opinión: los contornos de otra fuente histórica, punteados, sin relleno y sobre
 * la capa principal. Es una línea suelta y no entra en ninguna capa de las que el mapa
 * consulta al pasar el cursor o pulsar, así que no se puede seleccionar ni tiene datos. Como
 * las fronteras superiores, sin datos existe vacía: reaparece sola tras un cambio de estilo.
 */
export function syncSegundaOpinion(map: Map, fc: GeoJSON.FeatureCollection | null | undefined, color: string) {
  if (!map.getLayer(SELECTED_LAYER)) return; // capas base aún no inicializadas

  const datos = fc ?? FC_VACIA;
  const src = map.getSource(SEGUNDA_SOURCE) as maplibregl.GeoJSONSource | undefined;
  if (src) src.setData(datos);
  else map.addSource(SEGUNDA_SOURCE, { type: "geojson", data: datos });

  if (!map.getLayer(SEGUNDA_LAYER)) {
    map.addLayer(
      {
        id: SEGUNDA_LAYER,
        type: "line",
        source: SEGUNDA_SOURCE,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": color,
          "line-width": ["interpolate", ["linear"], ["zoom"], 2, 1.2, 8, 2],
          "line-opacity": 0.95,
          "line-dasharray": [0.5, 2.5],
        },
      },
      debajoDeMarcas(map),
    );
  }
}

/**
 * Apaga las divisiones administrativas internas del mapa base (ver
 * `esFronteraAdministrativaBase`). Idempotente: solo toca las que aún están visibles, así
 * que puede llamarse tras cada carga o cambio de estilo sin provocar más `styledata`. El
 * estilo de reserva no trae ninguna y esto no hace nada.
 */
function ocultarFronterasBase(map: Map) {
  for (const layer of map.getStyle()?.layers ?? []) {
    if (!esFronteraAdministrativaBase(layer.id)) continue;
    if (map.getLayoutProperty(layer.id, "visibility") === "none") continue;
    map.setLayoutProperty(layer.id, "visibility", "none");
  }
}

/**
 * Apaga o enciende lo que el mapa por áreas añade y el de puntos no quiere: rellenos,
 * trama, selección, grupos, rótulos políticos y el gris de los países de fondo. Las
 * líneas de frontera siguen a `fronteras`. Se llama cada vez que aparecen capas nuevas
 * (grupos, mundo), porque nacen visibles.
 *
 * `padres` es el interruptor de las fronteras del nivel superior: si está apagado, esa
 * capa no se enciende aunque las demás líneas sí (por eso no basta con `lineas`).
 */
function syncRepresentacion(map: Map, soloPuntos: boolean, fronteras: boolean, padres = true) {
  if (!map.getLayer(FILL_LAYER)) return;
  map.setPaintProperty(FILL_LAYER, "fill-opacity", (soloPuntos ? 0 : FILL_OPACIDAD) as never);
  const relleno = soloPuntos ? "none" : "visible";
  const lineas = !soloPuntos || fronteras ? "visible" : "none";
  for (const layer of map.getStyle().layers ?? []) {
    const id = layer.id;
    if (
      id === SELECTED_LAYER ||
      id === SELECTED_HALO_LAYER ||
      id === HOVER_LAYER ||
      id === FOCO_LAYER ||
      id === HEREDADO_LAYER ||
      id === ROTULO_LAYER ||
      id === WORLD_FILL_LAYER ||
      id.startsWith("group-fill-")
    ) {
      map.setLayoutProperty(id, "visibility", relleno);
    } else if (id === PADRES_LAYER) {
      map.setLayoutProperty(id, "visibility", padres ? lineas : "none");
    } else if (
      id === LINE_LAYER ||
      id === SIN_DATO_LAYER ||
      id === WORLD_LINE_LAYER ||
      id === GROUP_OUTLINE_LAYER ||
      id.startsWith("group-line-")
    ) {
      map.setLayoutProperty(id, "visibility", lineas);
    }
  }
}

export default function ElectionMap({
  geom,
  results,
  mode,
  coloresOverride,
  tramas,
  onClickFeature,
  onHoverFeature,
  selectedCodigo,
  selectionGroups,
  gruposVisibles = true,
  gruposEstilo = "relleno",
  gruposPorValor,
  onGroupToggle,
  onLodGesture,
  onContextMenuFeature,
  onCerrarMenu,
  onBackgroundClick,
  fitKey,
  encuadreVacio,
  zoomNavEnabled,
  onViewportChange,
  principal = true,
  onMapa,
  interactivo = true,
  puntos = null,
  soloPuntos = false,
  fronterasVisibles = true,
  capasBase = CAPAS_BASE_ACTUAL,
  fronterasSuperiores = null,
  fronterasSuperioresVisibles = true,
  contextoMundial = null,
  cartografiaContexto = null,
  contextoEnEspera = false,
  onHoverPunto,
  onClickPunto,
  onVistaPuntos,
  heredarColor = true,
  coloresPuntos = null,
  resto = "sin-dato",
  segundaOpinion = null,
}: ElectionMapProps) {
  const t = useT();
  const locale = useLocale();
  // El cliente de React Query si lo hay, sin exigirlo (`useQueryClient` lanzaría fuera
  // del provider): solo sirve para compartir la caché de la capa de contexto mundial.
  const queryClient = useContext(QueryClientContext);
  // Los colores del tema (`--map-*`…) ya resueltos: MapLibre no lee `var()`. Cambian con
  // la clase `.dark` de `<html>` y el efecto `[tokens]` los repinta sin re-crear capas.
  const tokens = useTokensMapa();
  const tokensRef = useRef(tokens);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const hoveredRef = useRef<string | null>(null);
  // Última clave de encuadre ya aplicada, para no reencuadrar en cada cambio de geom.
  const lastFitKeyRef = useRef<string | null>(null);
  // El zoom al que se encuadró el ámbito la última vez (el ancla de la navegación por zoom).
  const zoomEncuadreRef = useRef<number | null>(null);
  // El ENCUADRE VIGENTE: los límites del último encuadre automático mientras nadie ha movido la cámara
  // (`null` después). Si el contenedor cambia de tamaño entretanto (se maqueta un panel, aparece la
  // cinta), se vuelve a encuadrar a esos límites: el encuadre final depende solo del tamaño final del
  // lienzo, no de cuándo se montó (fase 3, C11, ronda 1: a 1440 px aterrizaba a veces a z 4,63 en vez
  // de 4,7). Y si ya se ha encuadrado una vez en esta instancia (el primero, sin animar).
  const encuadreVigenteRef = useRef<LngLatBoundsLike | null>(null);
  const encuadradoRef = useRef(false);
  // Emite el estado del viewport (zoom + provincias visibles); se rellena en el init.
  const emitViewportRef = useRef<(() => void) | null>(null);
  // Emite el encuadre para pedir los puntos; se rellena en el init.
  const emitVistaPuntosRef = useRef<(() => void) | null>(null);
  // Punto bajo el cursor (feature-state de la fuente de puntos).
  const puntoHoverRef = useRef<string | null>(null);
  // Instancia a la que ya se le registraron los eventos de la capa de puntos.
  const puntosConEventosRef = useRef<Map | null>(null);
  // Si WebGL no está disponible (p. ej. navegador sin aceleración), el mapa no
  // puede inicializarse. Degradamos con elegancia en vez de tumbar el cockpit.
  const [glError, setGlError] = useState(false);
  // Sube cuando el estilo base se sustituye por el de fallback: `setStyle` se lleva
  // por delante las fuentes y capas que este componente hubiera añadido ya, y los
  // efectos que las ponen (mundo, ámbitos) tienen que volver a correr.
  const [estiloEpoca, setEstiloEpoca] = useState(0);
  // Mapa al que ya se le registraron las interacciones. Los manejadores cuelgan del
  // MAPA, no del estilo: sobreviven a un `setStyle`, y registrarlos otra vez al
  // reponer las capas disparaba cada clic dos veces.
  const interaccionesDeRef = useRef<Map | null>(null);

  // Refs so event listeners always call the latest callbacks without re-registering.
  const onClickRef = useRef(onClickFeature);
  const onHoverRef = useRef(onHoverFeature);
  const onGroupToggleRef = useRef(onGroupToggle);
  const onLodGestureRef = useRef(onLodGesture);
  const onContextMenuRef = useRef(onContextMenuFeature);
  const onCerrarMenuRef = useRef(onCerrarMenu);
  const onBackgroundRef = useRef(onBackgroundClick);
  const onViewportRef = useRef(onViewportChange);
  const onHoverPuntoRef = useRef(onHoverPunto);
  const onClickPuntoRef = useRef(onClickPunto);
  const onVistaPuntosRef = useRef(onVistaPuntos);
  const soloPuntosRef = useRef(soloPuntos);
  const fronterasVisiblesRef = useRef(fronterasVisibles);
  const capasBaseRef = useRef(capasBase);
  const fronterasSuperioresRef = useRef(fronterasSuperiores);
  const segundaOpinionRef = useRef(segundaOpinion);
  const fronterasSuperioresVisiblesRef = useRef(fronterasSuperioresVisibles);
  const contextoMundialRef = useRef(contextoMundial);
  // Qué colección del mundo pinta el fondo: la de la cartografía, el año y el idioma de la vista.
  const contextoListo = !contextoEnEspera;
  const claveContexto = JSON.stringify([cartografiaContexto?.fuente ?? null, cartografiaContexto?.asOf ?? null, locale]);
  const cartografiaContextoRef = useRef(cartografiaContexto);
  const contextoAplicadoRef = useRef(claveContexto);
  // Si la fuente del mundo lleva hoy la geometría efectiva (y no la colección de siempre).
  const mundialEfectivoRef = useRef(false);
  const onMapaRef = useRef(onMapa);
  const interactivoRef = useRef(interactivo);
  // Flag del modo navegación por zoom, leído por el listener sin re-registrarlo.
  const zoomNavRef = useRef(zoomNavEnabled);
  // Grupos que se pintan con RELLENO: ninguno si están ocultos o si el estilo es
  // "frontera" (ahí el grupo es solo su perímetro, sin fondo ni bordes por unidad).
  const gruposRelleno = useMemo(
    () => (gruposVisibles && gruposEstilo === "relleno" ? (selectionGroups ?? []) : []),
    [gruposVisibles, gruposEstilo, selectionGroups],
  );
  const gruposPorValorKey = (gruposPorValor ?? []).join(",");
  const gruposSinRelleno = useMemo(
    () => new Set(gruposPorValor ?? []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gruposPorValorKey],
  );
  // Perímetro compartido de cada grupo (estilo "frontera"), disuelto sobre la geometría
  // que se está pintando: sin divisiones interiores y en el color del grupo remarcado.
  const contornos = useMemo(() => {
    if (!gruposVisibles || gruposEstilo !== "frontera") return FC_VACIA;
    return contornosDeGrupos(
      geom,
      (selectionGroups ?? []).map((g) => ({
        id: g.id,
        color: oscurecer(g.color, 0.28),
        codigos: g.codigos,
      })),
    );
  }, [geom, selectionGroups, gruposVisibles, gruposEstilo]);

  // Refs para acceder a lo anterior desde el efecto de geom sin re-ejecutarlo.
  const selectionGroupsRef = useRef(gruposRelleno);
  const gruposSinRellenoRef = useRef(gruposSinRelleno);
  const contornosRef = useRef(contornos);
  const selectedCodigoRef = useRef(selectedCodigo);
  // Mapa político: depende SOLO de la geometría y del tema (en oscuro, su paleta oscura),
  // así que se calcula aquí. El espejo de una comparación pinta otra geometría y se
  // colorea solo, sin que nadie se lo pase. Cambiar de tema da otros colores (y repinta
  // `fill-color`) sin recalcular la vecindad, que se recuerda por geometría.
  const temaMapa = tokens.tema;
  const politico = useMemo(
    () => (mode.kind === "politico" ? coloreadoPolitico(geom, { tema: temaMapa }) : null),
    [geom, mode.kind, temaMapa],
  );
  const politicoRef = useRef(politico);
  const localeRef = useRef(locale);
  // Lo que se pinta, para el teclado (que se engancha una vez y lee siempre lo vigente).
  const geomRef = useRef(geom);
  const resultsRef = useRef(results);
  // Mantener los refs con los últimos valores tras cada commit (antes de que los
  // efectos posteriores —geom— los lean), sin re-registrar listeners ni re-ejecutar.
  useEffect(() => {
    onClickRef.current = onClickFeature;
    onHoverRef.current = onHoverFeature;
    onGroupToggleRef.current = onGroupToggle;
    onLodGestureRef.current = onLodGesture;
    onContextMenuRef.current = onContextMenuFeature;
    onCerrarMenuRef.current = onCerrarMenu;
    onBackgroundRef.current = onBackgroundClick;
    onViewportRef.current = onViewportChange;
    onHoverPuntoRef.current = onHoverPunto;
    onClickPuntoRef.current = onClickPunto;
    onVistaPuntosRef.current = onVistaPuntos;
    soloPuntosRef.current = soloPuntos;
    fronterasVisiblesRef.current = fronterasVisibles;
    capasBaseRef.current = capasBase;
    fronterasSuperioresRef.current = fronterasSuperiores;
    segundaOpinionRef.current = segundaOpinion;
    fronterasSuperioresVisiblesRef.current = fronterasSuperioresVisibles;
    contextoMundialRef.current = contextoMundial;
    cartografiaContextoRef.current = cartografiaContexto;
    onMapaRef.current = onMapa;
    interactivoRef.current = interactivo;
    zoomNavRef.current = zoomNavEnabled;
    selectionGroupsRef.current = gruposRelleno;
    gruposSinRellenoRef.current = gruposSinRelleno;
    contornosRef.current = contornos;
    selectedCodigoRef.current = selectedCodigo;
    politicoRef.current = politico;
    tokensRef.current = tokens;
    geomRef.current = geom;
    resultsRef.current = results;
  });

  // Lo que el modo no colorea: «sin dato» (sin relleno) o, en la consulta resaltada,
  // «no cumple» en el gris de contexto del tema.
  const colorResto = resto === "no-cumple" ? tokens.fuera : NO_DATA;
  const fillColorExpr = useMemo(() => {
    // Exhaustivo a propósito: un modo nuevo sin expresión propia debe salir sin color, no
    // disfrazado de otro (la reserva fue un día el partido ganador, el sesgo más difícil de ver).
    switch (mode.kind) {
      case "politico":
        return coloresMatchExpression(politico?.colores ?? [], colorResto);
      case "simulado":
        return coloresMatchExpression(coloresOverride ?? [], colorResto);
    }
  }, [mode, coloresOverride, politico, colorResto]);
  // Ref del color: el efecto de geometría solo lo usa para el `addLayer` inicial, así no
  // depende de `fillColorExpr` y NO re-sube toda la geometría en cada cambio de color/lente.
  const fillColorExprRef = useRef(fillColorExpr);
  useEffect(() => {
    fillColorExprRef.current = fillColorExpr;
  }, [fillColorExpr]);

  // Los puntos con su color: el propio si lo hay y, si se puede heredar, el de la
  // MISMA expresión que pintaría las áreas.
  const puntosPintados = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!puntos || puntos.features.length === 0) return FC_VACIA;
    const colores = coloresDeMatch(fillColorExpr);
    for (const [codigo, color] of coloresPuntos ?? []) colores.set(codigo, color);
    return colorearPuntos(puntos, colores, heredarColor) as GeoJSON.FeatureCollection;
  }, [puntos, fillColorExpr, coloresPuntos, heredarColor]);
  const puntosPintadosRef = useRef(puntosPintados);

  // «Sin dato»: las unidades que la expresión de color no nombra (o nombra sin relleno).
  // Su borde pasa de la capa continua a la discontinua. Nada que marcar con la consulta
  // («no cumple» sí tiene relleno) ni con el mapa por puntos (el relleno no se ve).
  const filtrosDeBorde = useMemo(() => {
    if (resto === "no-cumple" || soloPuntos) return filtrosBorde(null);
    const conDato: string[] = [];
    for (const [codigo, color] of coloresDeMatch(fillColorExpr)) if (color !== NO_DATA) conDato.push(codigo);
    return filtrosBorde(conDato);
  }, [fillColorExpr, resto, soloPuntos]);
  const filtrosDeBordeRef = useRef(filtrosDeBorde);

  // Frontera por contraste: los códigos cuyo relleno pide la frontera de polaridad
  // contraria (`--map-borde-inverso`). Se decide una vez por COLOR (una coropleta repite
  // pocos; una rampa, miles de códigos con cientos de colores) y sigue a los colores y al
  // tema. Con el mapa por puntos el relleno no se ve: la frontera normal para todas.
  const politicoActivo = politico !== null;
  const pinturaBorde = useMemo(() => {
    const inversos: string[] = [];
    let conRelleno = 0;
    if (!soloPuntos) {
      const opacidadFija = politicoActivo ? BORDE_OPACIDAD_POLITICO : undefined;
      const porColor = new globalThis.Map<string, boolean>();
      for (const [codigo, color] of coloresDeMatch(fillColorExpr)) {
        if (color !== NO_DATA) conRelleno++;
        let inverso = porColor.get(color);
        if (inverso === undefined) {
          inverso = bordePorContraste(color, tokens, opacidadFija) === "inverso";
          porColor.set(color, inverso);
        }
        if (inverso) inversos.push(codigo);
      }
    }
    return paintBordes(inversos, conRelleno, tokens, politicoActivo);
  }, [fillColorExpr, tokens, politicoActivo, soloPuntos]);
  const pinturaBordeRef = useRef(pinturaBorde);
  // Antes que el efecto de la geometría: si `apply()` crea las capas en este mismo commit,
  // ya nacen con la frontera vigente. Si existen, se repintan (como `fill-color`, basta con
  // que la capa exista: tras un `setStyle` no existe y `apply()` la repone).
  useEffect(() => {
    pinturaBordeRef.current = pinturaBorde;
    const map = mapRef.current;
    if (!map) return;
    ponPaint(map, LINE_LAYER, "line-color", pinturaBorde.color);
    ponPaint(map, LINE_LAYER, "line-opacity", pinturaBorde.opacidad);
    ponPaint(map, HOVER_LAYER, "line-color", pinturaBorde.hover);
    ponPaint(map, PADRES_LAYER, "line-color", pinturaBorde.padres);
    ponPaint(map, SEGUNDA_LAYER, "line-color", pinturaBorde.padres);
  }, [pinturaBorde]);

  const tramasKey = (tramas ?? [])
    .map((t) => (esHeredado(t) ? "" : `${t.patron}:${t.codigos.join(",")}`))
    .join("|");
  const filtroFuente = useMemo(
    () => filtrosFuente((tramas ?? []).filter((t): t is TramaFuente => !esHeredado(t))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tramasKey],
  );
  const filtroFuenteRef = useRef(filtroFuente);
  useEffect(() => {
    filtroFuenteRef.current = filtroFuente;
    const map = mapRef.current;
    for (const p of PATRONES_FUENTE) {
      if (map?.getLayer(capaFuente(p))) map.setFilter(capaFuente(p), filtroFuente[p]);
    }
  }, [filtroFuente]);
  // Lo heredado (lente Gobierno): qué unidades y el borde de cada una. Sigue a los datos;
  // el resto de la `match` del color es la frontera del tema, que repinta el efecto `[tokens]`.
  const heredadosKey = (tramas ?? [])
    .filter(esHeredado)
    .map((t) => t.bordes.map((b) => `${b.clave}=${b.color}`).join(",") + `|${t.codigos.join(",")}`)
    .join(";");
  const heredados = useMemo(
    () => pinturaHeredados(tramas),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [heredadosKey],
  );
  const heredadosRef = useRef(heredados);
  useEffect(() => {
    heredadosRef.current = heredados;
    const map = mapRef.current;
    if (!map?.getLayer(HEREDADO_LAYER)) return;
    map.setFilter(HEREDADO_LAYER, heredados.filtro as never);
    ponPaint(map, HEREDADO_LAYER, "line-color", bordeDependenciaExpr(heredados.bordes, tokensRef.current.borde));
  }, [heredados]);

  // ── Inicialización del mapa (una sola vez) ─────────────────────────────────
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    let map: Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: STYLE_URL,
        // Nace mirando lo que pinta (la caja de su geometría: la del ámbito de la vista) o, sin lindes, a
        // donde le digan; el primer encuadre de `fitKey` es ese mismo, sin animar (fase 3, C11: antes, la
        // caja de España escrita aquí).
        bounds: cajaDeEncuadre(geom) ?? encuadreVacio,
        fitBoundsOptions: { padding: 40 },
        // La atribución del mapa base va explícita (`lib/map/atribucion.ts`): no depende de lo que
        // declare el estilo del proveedor.
        attributionControl: { compact: true, customAttribution: [...ATRIBUCIONES_MAPA] },
        // Una coropleta no se gira ni se inclina: con dos dedos (y sin brújula que lo
        // deshaga) el mapa quedaba torcido sin querer (§8). Zoom y desplazamiento, sí.
        dragRotate: false,
        touchPitch: false,
        locale: localeMapLibre(localeRef.current),
      });
      map.touchZoomRotate.disableRotation();
    } catch (err) {
      console.error("No se pudo inicializar MapLibre (¿WebGL no disponible?):", err);
      // Camino de error puntual (no sincronización de estado en cada render).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setGlError(true);
      return;
    }
    mapRef.current = map;
    // Para que el export del PNG pueda leer el canvas ya pintado desde fuera del
    // árbol del mapa. Solo lectura: el pintado sigue siendo de este componente.
    if (principal) registrarMapa(map);
    else registrarEspejo(map);
    onMapaRef.current?.(map);
    // El espejo no lleva control de zoom: se mueve con el principal.
    if (interactivo) {
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    }
    // Teclado entre ubicaciones (§9.3, punto 2), solo en EL mapa: el espejo no se maneja.
    // Las acciones son las del ratón: clic, Ctrl + clic derecho y el menú contextual.
    const soltarTeclado =
      principal && interactivo
        ? instalarModoUbicaciones(map, {
            fuente: SOURCE_ID,
            geom: () => geomRef.current,
            resultados: () => resultsRef.current,
            seleccionada: () => selectedCodigoRef.current,
            disponible: () => !soloPuntosRef.current,
            seleccionar: (codigo) => onClickRef.current?.(codigo),
            alternarGrupo: (codigo) => onGroupToggleRef.current?.(codigo),
            abrirMenu: (codigo, punto, props) => onContextMenuRef.current?.(codigo, punto, props),
          })
        : null;

    // ── Navegación por zoom (LOD por viewport): tras cada mover/zoom, reporta el zoom y lo que se ve.
    // `MapCanvas` traduce eso a la banda de detalle (frontera): acercarse despliega lo que se está
    // mirando, alejarse lo agrupa. De cada feature pintada en el viewport va su cadena: ella (con su
    // nivel, `nivel_hijo`, si es una unidad desplegada) y los antepasados que estampa la composición
    // (`ancestros`), hasta la unidad de la vista de la que cuelga; sin cadena, una desplegada dice su
    // `padre` (fase 3, C7, C8 y C11: antes, solo la provincia, como un código de 2 dígitos o su clave).
    const emitViewport = () => {
      if (!zoomNavRef.current || !onViewportRef.current) return;
      // No decidir la banda de detalle hasta que la capa exista y HAYA features pintadas:
      // en el arranque el mapa aún no ha renderizado (y el zoom inicial puede no estar
      // asentado), y emitir entonces fijaría una frontera equivocada (mapa en blanco hasta
      // mover). El aterrizaje se queda en el estado por defecto (la vista homogénea);
      // la banda se ajusta en el primer `moveend`/gesto real.
      if (!map.getLayer(FILL_LAYER)) return;
      const rendered = map.queryRenderedFeatures({ layers: [FILL_LAYER] });
      if (rendered.length === 0) return;
      const zoom = map.getZoom();
      const vistas = new Set<string>();
      const cadenas: CadenaVisible[] = [];
      for (const f of rendered) {
        const p = f.properties as { clave?: string; nivel_hijo?: string; padre?: string };
        if (typeof p.clave !== "string" || vistas.has(p.clave)) continue;
        vistas.add(p.clave);
        const nivelHijo = typeof p.nivel_hijo === "string" ? p.nivel_hijo : null;
        const antepasados = leerAncestros(f.properties);
        const cadena: Array<{ nivel: string | null; codigo: string }> = [{ nivel: nivelHijo, codigo: p.clave }, ...antepasados];
        if (antepasados.length === 0 && nivelHijo && typeof p.padre === "string") cadena.push({ nivel: null, codigo: p.padre });
        cadenas.push(cadena);
      }
      const b = map.getBounds();
      const bounds: [number, number, number, number] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
      onViewportRef.current(zoom, cadenas, bounds, zoomEncuadreRef.current);
    };
    emitViewportRef.current = emitViewport;
    const emitVistaPuntos = () => {
      if (!onVistaPuntosRef.current) return;
      const b = map.getBounds();
      onVistaPuntosRef.current(map.getZoom(), [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
    };
    emitVistaPuntosRef.current = emitVistaPuntos;
    // Debounce de moveend: agrupa la ráfaga de eventos de un gesto (zoom/pan continuo).
    let moveTimer: ReturnType<typeof setTimeout> | null = null;
    const handleMoveEnd = () => {
      if (moveTimer) clearTimeout(moveTimer);
      moveTimer = setTimeout(() => {
        emitViewport();
        emitVistaPuntos();
      }, 150);
    };
    map.on("moveend", handleMoveEnd);

    // Mover o ampliar el mapa desplaza el territorio bajo el cursor: lo que el
    // shell esté mostrando del hover (Inspector, ficha de información) deja de
    // corresponder a lo que hay debajo, así que se anuncia la salida.
    //
    // Si lo mueve el usuario (el evento trae el suyo: ratón, rueda, teclado, el control de zoom), el
    // encuadre deja de ser el automático y un cambio de tamaño ya no lo rehace.
    const handleMoveStart = (e?: { originalEvent?: unknown }) => {
      onHoverRef.current?.(null);
      onHoverPuntoRef.current?.(null);
      if (e?.originalEvent) encuadreVigenteRef.current = null;
    };
    const soltarEncuadre = (e?: { originalEvent?: unknown }) => {
      if (e?.originalEvent) encuadreVigenteRef.current = null;
    };
    map.on("dragstart", handleMoveStart);
    map.on("zoomstart", handleMoveStart);
    map.on("rotatestart", soltarEncuadre);
    map.on("pitchstart", soltarEncuadre);

    // Si el proveedor de tiles no responde, carga el estilo fallback para que
    // los datos electorales se muestren igualmente sobre fondo neutro.
    //
    // Sólo mientras el estilo base no haya cargado NUNCA: después, `isStyleLoaded()` es
    // falso durante cualquier repintado, y un 404 suelto de una tesela o de un glifo al
    // mover la cámara (p. ej. al encuadrar una subregión) cambiaba el estilo entero a
    // mitad de una actualización de pintura, y MapLibre reventaba en `updateTransitions`.
    let estiloBaseCargado = false;
    // El mapa base con el tema vigente (`lib/map/tinteBase.ts`) en cuanto su estilo está listo
    // (`style.load`, también el de reserva), antes de que lleguen las teselas: con solo `load`,
    // que llega con el primer pintado completo, en oscuro se veía antes el Positron claro. Los
    // cambios de tema los lleva el efecto `[tokens]`.
    //
    // En el mismo momento se le añade la geografía (relieve, coberturas, picos:
    // `lib/map/geografiaBase.ts`), que Positron no trae, y se aplica lo que el usuario quiere
    // ver de lo humano (`capasBase`), para que el mapa no asome un instante con todo.
    const tintarBase = () => {
      ponerGeografiaBase(map, tokensRef.current);
      tintarEstiloBase(map, tokensRef.current);
      ocultarFronterasBase(map);
      aplicarCapasBase(map, capasBaseRef.current);
    };
    map.on("style.load", tintarBase);
    const handleLoad = () => {
      estiloBaseCargado = true;
      // Las divisiones internas de OSM (Positron `boundary_3`) no siguen al escenario y
      // contradecirían las fronteras efectivas que dibuja `padres-line`: se apagan.
      ocultarFronterasBase(map);
      tintarBase();
    };
    map.once("load", handleLoad);
    // Una sola vez: tras el cambio el estilo vuelve a estar «sin cargar» mientras se
    // reponen las capas, y un segundo error (los de las teselas llegan en ráfaga) las
    // volvía a borrar.
    let fallbackPuesto = false;
    const handleError = () => {
      if (estiloBaseCargado || fallbackPuesto || map.isStyleLoaded()) return;
      fallbackPuesto = true;
      map.setStyle(estiloReserva(tokensRef.current.fondo));
      // El mundo y los ámbitos pueden estar ya puestos (el estilo admite capas antes
      // de `load`) y `setStyle` los acaba de quitar: que sus efectos los repongan.
      setEstiloEpoca((n) => n + 1);
    };
    map.on("error", handleError);

    return () => {
      soltarTeclado?.();
      if (moveTimer) clearTimeout(moveTimer);
      emitViewportRef.current = null;
      emitVistaPuntosRef.current = null;
      puntosConEventosRef.current = null;
      puntoHoverRef.current = null;
      map.off("moveend", handleMoveEnd);
      map.off("dragstart", handleMoveStart);
      map.off("zoomstart", handleMoveStart);
      map.off("rotatestart", soltarEncuadre);
      map.off("pitchstart", soltarEncuadre);
      map.off("error", handleError);
      map.off("load", handleLoad);
      map.off("style.load", tintarBase);
      map.remove();
      mapRef.current = null;
      // Una instancia nueva no tiene ningún encuadre aplicado: sin esto, al remontar (el
      // StrictMode de desarrollo lo hace siempre) el mapa nuevo nacía con los límites de
      // España y el efecto de encuadre creía que su `fitKey` ya estaba puesta.
      lastFitKeyRef.current = null;
      encuadreVigenteRef.current = null;
      encuadradoRef.current = false;
      if (principal) registrarMapa(null);
      else registrarEspejo(null);
      onMapaRef.current?.(null);
    };
    // `principal` e `interactivo` se fijan al montar: cambiarlos exige remontar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Redibuja al cambiar el tamaño del contenedor (p. ej. al ensanchar el panel de datos) ─
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    // Oculto (vista «solo datos») mide 0×0: redimensionar a nada dejaría un lienzo
    // WebGL vacío que no aporta. Al volver a verse vuelve a cambiar y se redimensiona.
    // Mientras el encuadre siga siendo el automático (nadie ha movido la cámara), se rehace con el tamaño
    // nuevo, sin animar: así no depende de si el lienzo se midió antes o después de maquetarse lo demás.
    const ro = new ResizeObserver(() => {
      const map = mapRef.current;
      if (!map || el.clientWidth <= 0 || el.clientHeight <= 0) return;
      map.resize();
      const vigente = encuadreVigenteRef.current;
      if (vigente) zoomEncuadreRef.current = encuadrarMapa(map, vigente, false);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ── Capa de contexto: fronteras de todos los países del mundo (una sola vez) ─
  // Dataset `world.*` (independiente del modelo electoral). Se añade por debajo de
  // los ámbitos electorales, de modo que España (coropleta) siempre queda encima.
  // Funciona también con el estilo de fallback (sin tiles): el mundo se ve igual.
  useEffect(() => {
    let cancelled = false;

    // Sin saber aún la cartografía del fondo, no se pide ninguno (ver `cartografiaContexto`).
    if (!contextoListo) return;
    const run = async () => {
      const map = mapRef.current;
      if (!map || map.getSource(WORLD_SOURCE_ID)) return;
      contextoAplicadoRef.current = claveContexto;
      // Descarga compartida entre instancias (ver `lib/map/contextoMundial.ts`): con la
      // comparación activa hay dos mapas y el mundo se pide una sola vez, y se guarda en
      // la misma entrada de React Query que el nivel país del pipeline.
      const fc = await cargarContextoMundial(queryClient, cartografiaContextoRef.current ?? undefined, localeRef.current);
      if (!fc) return; // sin capa de contexto; los ámbitos electorales funcionan igual
      if (cancelled) return;

      const addLayers = () => {
        if (cancelled || !mapRef.current) return;
        const m = mapRef.current;
        if (m.getSource(WORLD_SOURCE_ID)) return;
        // Si ya llegó la geometría efectiva (países reasignados), nace con ella; si no,
        // con la colección mundial de siempre.
        const efectivo = contextoMundialRef.current;
        mundialEfectivoRef.current = efectivo !== null;
        m.addSource(WORLD_SOURCE_ID, {
          type: "geojson",
          data: (efectivo ?? fc) as unknown as GeoJSON.FeatureCollection,
          promoteId: "clave",
        });
        // Si la capa electoral ya existe, insertamos DEBAJO de ella (beforeId).
        const beforeId = m.getLayer(FILL_LAYER) ? FILL_LAYER : undefined;
        m.addLayer(
          {
            id: WORLD_FILL_LAYER,
            type: "fill",
            source: WORLD_SOURCE_ID,
            paint: { "fill-color": tokensRef.current.fuera, "fill-opacity": 0.35 },
          },
          beforeId,
        );
        m.addLayer(
          {
            id: WORLD_LINE_LAYER,
            type: "line",
            source: WORLD_SOURCE_ID,
            paint: {
              "line-color": tokensRef.current.borde,
              "line-width": [
                "interpolate", ["linear"], ["zoom"],
                1, 0.3,
                4, 0.7,
                8, 1.2,
              ],
              "line-opacity": tokensRef.current.bordeOpacidad,
            },
          },
          beforeId,
        );
        m.addLayer(
          {
            id: WORLD_LABEL_LAYER,
            type: "symbol",
            source: WORLD_SOURCE_ID,
            layout: {
              // El nombre de la feature, ya en el idioma de la página (fase 3, C4: lo traduce el servidor).
              "text-field": NOMBRE_DE_LA_FEATURE,
              // Sin `text-font` MapLibre pide su pila por defecto (Open Sans + Arial
              // Unicode), que el estilo no sirve: 404 y un aviso por glifo.
              "text-font": FUENTE_ROTULO,
              "text-size": [
                "interpolate", ["linear"], ["zoom"],
                2, 9,
                5, 13,
              ],
              "text-transform": "uppercase",
              "text-letter-spacing": 0.05,
              // Esta capa puede llegar después de que el mapa político apague las
              // etiquetas ajenas: nace ya apagada si está activo.
              visibility: politicoRef.current ? "none" : "visible",
            },
            paint: {
              "text-color": tokensRef.current.fgMuted,
              "text-halo-color": tokensRef.current.halo,
              "text-halo-width": 1.2,
              "text-opacity": [
                "interpolate", ["linear"], ["zoom"],
                2, 0.9,
                6, 0.2,
                8, 0,
              ],
            },
          },
          beforeId,
        );
        // Nacen visibles: si el mapa ya está por puntos, el gris de fondo sobra.
        syncRepresentacion(m, soloPuntosRef.current, fronterasVisiblesRef.current, fronterasSuperioresVisiblesRef.current);
      };

      if (map.isStyleLoaded()) addLayers();
      else map.once("styledata", addLayers);
    };

    // Reintenta hasta que el mapa exista (init es asíncrono).
    const map = mapRef.current;
    if (map) void run();
    else {
      const t = setInterval(() => {
        if (mapRef.current) {
          clearInterval(t);
          void run();
        }
      }, 100);
      return () => {
        cancelled = true;
        clearInterval(t);
      };
    }

    return () => {
      cancelled = true;
    };
    // `claveContexto` solo se apunta: los cambios de cartografía los aplica el efecto de abajo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estiloEpoca, queryClient, contextoListo]);

  // ── Contexto mundial efectivo ─────────────────────────────────────────────
  // La capa de contexto de arriba nace cruda (la colección mundial de siempre) y no
  // sabría de un país al que se le movió una comunidad o de uno virtual. Cuando llega la
  // geometría efectiva se vuelca en la misma fuente (`promoteId` intacto: solo cambian
  // los datos) y, al desaparecer el motivo, se repone la colección mundial. Solo se
  // repone si antes se sustituyó, para no volver a subir 2,2 MB en cada montaje. Si la
  // fuente aún no existe (el mundo se está descargando, o se perdió con el estilo de
  // reserva), la crea el efecto de arriba leyendo `contextoMundialRef`.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const poner = (fc: GeoFeatureCollection | null) => {
      const src = map.getSource(WORLD_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
      if (src && fc) src.setData(fc as unknown as GeoJSON.FeatureCollection);
    };
    if (contextoMundial) {
      mundialEfectivoRef.current = true;
      poner(contextoMundial);
      return;
    }
    // Sin sustituto: la colección del mundo de la cartografía de la vista, si no es la que ya está.
    if (!contextoListo) return;
    if (!mundialEfectivoRef.current && contextoAplicadoRef.current === claveContexto) return;
    mundialEfectivoRef.current = false;
    contextoAplicadoRef.current = claveContexto;
    let cancelled = false;
    void cargarContextoMundial(queryClient, cartografiaContexto ?? undefined, locale).then((fc) => {
      if (!cancelled) poner(fc);
    });
    return () => {
      cancelled = true;
    };
    // `claveContexto` resume `cartografiaContexto` y `locale`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextoMundial, queryClient, claveContexto, contextoListo]);

  // Las capas cuyo golpe cuenta como «hay algo bajo el clic»: el relleno por áreas, los
  // puntos por asentamientos (el relleno invisible no es algo).
  const capasGolpe = useCallback(
    (map: Map): string[] =>
      soloPuntosRef.current
        ? map.getLayer(PUNTOS_LAYER) ? [PUNTOS_LAYER] : []
        : [FILL_LAYER],
    [],
  );

  // Eventos de la capa de puntos: una vez por instancia, en cuanto la capa existe.
  // Solo lee refs, así que es estable.
  const registrarEventosPuntos = useCallback((map: Map) => {
    if (puntosConEventosRef.current === map || !map.getLayer(PUNTOS_LAYER)) return;
    puntosConEventosRef.current = map;
    const soltarHover = () => {
      if (puntoHoverRef.current) {
        map.setFeatureState({ source: PUNTOS_SOURCE, id: puntoHoverRef.current }, { hover: false });
      }
      puntoHoverRef.current = null;
    };
    map.on("mousemove", PUNTOS_LAYER, (e) => {
      const f = e.features?.[0];
      if (!f) return;
      const p = propsDeFeaturePunto(f.properties as Record<string, unknown>);
      if (puntoHoverRef.current !== p.clave) soltarHover();
      puntoHoverRef.current = p.clave;
      map.setFeatureState({ source: PUNTOS_SOURCE, id: p.clave }, { hover: true });
      map.getCanvas().style.cursor = "pointer";
      onHoverPuntoRef.current?.(p, { x: e.point.x, y: e.point.y });
    });
    map.on("mouseleave", PUNTOS_LAYER, () => {
      soltarHover();
      map.getCanvas().style.cursor = "";
      onHoverPuntoRef.current?.(null);
    });
    map.on("click", PUNTOS_LAYER, (e) => {
      if (!interactivoRef.current) return;
      const f = e.features?.[0];
      if (!f) return;
      onClickPuntoRef.current?.(propsDeFeaturePunto(f.properties as Record<string, unknown>));
    });
  }, []);

  // ── Carga / actualiza la capa de ámbitos cuando cambia el GeoJSON ──────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const apply = () => {
      const src = map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
      if (src) {
        src.setData(geom as unknown as GeoJSON.FeatureCollection);
        // Con la fuente puesta y la capa de relleno en su sitio no hay nada más que
        // hacer. Pero la fuente puede existir SIN sus capas: MapLibre valida cada
        // `addLayer` y, si una expresión de pintura no le vale, la descarta en silencio
        // (fire('error'), no throw). Salir aquí dejaba el mapa sin relleno para siempre
        // —contornos a la vista, pero sin hover, clic ni menú—. Si falta, se repone.
        if (map.getLayer(FILL_LAYER)) return;
      } else {
        map.addSource(SOURCE_ID, {
          type: "geojson",
          data: geom as unknown as GeoJSON.FeatureCollection,
          promoteId: "clave",
        });
      }
      if (!map.getLayer(FILL_LAYER)) {
        map.addLayer({
          id: FILL_LAYER,
          type: "fill",
          source: SOURCE_ID,
          paint: {
            "fill-color": fillColorExprRef.current as never,
            "fill-opacity": FILL_OPACIDAD as never,
          },
        });
      }
      const t = tokensRef.current;
      // Las imágenes antes que las capas que las referencian, con la tinta del tema.
      ponTramas(map, t.trama);
      // Tramas de fuente, encima del color y debajo de los contornos.
      for (const p of PATRONES_FUENTE) {
        if (map.getLayer(capaFuente(p))) continue;
        map.addLayer({
          id: capaFuente(p),
          type: "fill",
          source: SOURCE_ID,
          paint: { "fill-pattern": imagenFuente(p), "fill-opacity": 0.9 },
          filter: filtroFuenteRef.current[p],
        });
      }
      // Bordes: continuo para lo que tiene color y discontinuo para «sin dato». Si alguna
      // falta y otra posterior ya existe (una que MapLibre descartó en un intento anterior),
      // se repone en su sitio, no encima de todo.
      const filtros = filtrosDeBordeRef.current;
      if (!map.getLayer(LINE_LAYER)) map.addLayer({
        id: LINE_LAYER,
        type: "line",
        source: SOURCE_ID,
        // Lo fino (rango alto) encima de lo grueso.
        layout: { "line-sort-key": expresionSortKeyBorde() as never },
        paint: {
          "line-color": pinturaBordeRef.current.color as never,
          "line-width": BORDE_ANCHO as never,
          "line-opacity": pinturaBordeRef.current.opacidad as never,
        },
        ...(filtros.linea ? { filter: filtros.linea as never } : {}),
      }, map.getLayer(SIN_DATO_LAYER) ? SIN_DATO_LAYER : debajoDeMarcas(map));
      if (!map.getLayer(SIN_DATO_LAYER)) map.addLayer({
        id: SIN_DATO_LAYER,
        type: "line",
        source: SOURCE_ID,
        layout: { "line-sort-key": expresionSortKeyBorde() as never },
        paint: {
          "line-color": t.borde,
          "line-width": BORDE_ANCHO as never,
          "line-opacity": t.bordeOpacidad,
          "line-dasharray": DISCONTINUO_SIN_DATO,
        },
        filter: filtros.sinDato as never,
      }, debajoDeMarcas(map));
      // Contorno de lo heredado, sobre las dos fronteras y bajo el hover y la selección.
      // Siempre existe: sin heredados, su filtro no casa con nada y su color es la frontera.
      if (!map.getLayer(HEREDADO_LAYER)) map.addLayer({
        id: HEREDADO_LAYER,
        type: "line",
        source: SOURCE_ID,
        layout: { "line-join": "round", "line-sort-key": expresionSortKeyBorde() as never },
        paint: {
          "line-color": bordeDependenciaExpr(heredadosRef.current.bordes, t.borde) as never,
          "line-width": BORDE_ANCHO_POLITICO as never,
          "line-dasharray": DISCONTINUO_HEREDADO,
        },
        filter: heredadosRef.current.filtro as never,
      }, debajoDeMarcas(map));
      // Hover: contorno en `--fg` de la unidad con feature-state `hover`. Un filtro no
      // puede leer el feature-state, así que la capa cubre todas y solo la opacidad lo
      // hace visible (sin re-trocear la geometría en cada movimiento del ratón).
      if (!map.getLayer(HOVER_LAYER)) map.addLayer({
        id: HOVER_LAYER,
        type: "line",
        source: SOURCE_ID,
        layout: { "line-join": "round" },
        paint: {
          "line-color": pinturaBordeRef.current.hover as never,
          "line-width": HOVER_ANCHO,
          "line-opacity": ["case", EN_HOVER, 1, 0] as never,
        },
      }, map.getLayer(SELECTED_HALO_LAYER) ? SELECTED_HALO_LAYER : map.getLayer(SELECTED_LAYER) ? SELECTED_LAYER : undefined);
      // Selección: contorno `--map-seleccion` sobre un halo `--map-borde-sobre`, con lo que
      // YA esté seleccionado: la capa puede crearse después de la selección (el segundo
      // mapa de una comparación, un enlace con `sel=`), y el efecto que la resalta solo
      // corre cuando la selección cambia.
      const filtroSeleccion = ["==", ["get", "clave"], selectedCodigoRef.current ?? "__none__"];
      if (!map.getLayer(SELECTED_HALO_LAYER)) map.addLayer({
        id: SELECTED_HALO_LAYER,
        type: "line",
        source: SOURCE_ID,
        layout: { "line-join": "round" },
        paint: { "line-color": t.bordeSobre, "line-width": SELECCION_HALO_ANCHO, "line-opacity": t.bordeSobreOpacidad },
        filter: filtroSeleccion as never,
      }, map.getLayer(SELECTED_LAYER) ? SELECTED_LAYER : undefined);
      if (!map.getLayer(SELECTED_LAYER)) map.addLayer({
        id: SELECTED_LAYER,
        type: "line",
        source: SOURCE_ID,
        layout: { "line-join": "round" },
        paint: { "line-color": t.seleccion, "line-width": SELECCION_ANCHO },
        filter: filtroSeleccion as never,
      });
      // Foco del teclado: ENCIMA de la selección, distinto de ella (discontinuo y en
      // `--map-foco`); sobre la seleccionada, sus huecos dejan ver las dos. Por feature-state,
      // como el hover: la capa cubre todas y solo la opacidad la hace visible.
      if (!map.getLayer(FOCO_LAYER)) map.addLayer({
        id: FOCO_LAYER,
        type: "line",
        source: SOURCE_ID,
        layout: { "line-join": "round" },
        paint: {
          "line-color": t.foco,
          "line-width": FOCO_ANCHO,
          "line-dasharray": DISCONTINUO_FOCO,
          "line-opacity": ["case", EN_FOCO, 1, 0] as never,
        },
      });

      // Fronteras del nivel superior: tras la selección puntual (es su `beforeId`) y antes
      // de que `syncRepresentacion` decida su visibilidad.
      syncPadresLayer(
        map,
        fronterasSuperioresRef.current as unknown as GeoJSON.FeatureCollection | null,
        fronterasSuperioresVisiblesRef.current,
        soloPuntosRef.current,
        fronterasVisiblesRef.current,
        pinturaBordeRef.current.padres,
      );
      syncSegundaOpinion(
        map,
        segundaOpinionRef.current as unknown as GeoJSON.FeatureCollection | null,
        pinturaBordeRef.current.padres,
      );

      // Inicializar capas de grupo con los grupos que ya existan al cargar
      syncGroupLayers(map, selectionGroupsRef.current, gruposSinRellenoRef.current);
      syncOutlineLayer(map, contornosRef.current);
      if (politicoRef.current) syncPolitico(map, politicoRef.current, t, NOMBRE_DE_LA_FEATURE);
      syncPuntos(map, puntosPintadosRef.current, t);
      registrarEventosPuntos(map);
      syncRepresentacion(map, soloPuntosRef.current, fronterasVisiblesRef.current, fronterasSuperioresVisiblesRef.current);

      // ── Interacciones ── (una vez por mapa: ver `interaccionesDeRef`)
      // Con el mapa por puntos el relleno sigue ahí (a opacidad 0, para la navegación
      // por zoom), pero no se toca: los gestos son de los puntos.
      if (interaccionesDeRef.current === map) return;
      interaccionesDeRef.current = map;
      map.on("mousemove", FILL_LAYER, (e) => {
        if (soloPuntosRef.current) return;
        const f = e.features?.[0];
        if (!f) return;
        const codigo = (f.properties as { clave: string }).clave;
        if (hoveredRef.current && hoveredRef.current !== codigo) {
          map.setFeatureState(
            { source: SOURCE_ID, id: hoveredRef.current },
            { hover: false },
          );
        }
        hoveredRef.current = codigo;
        map.setFeatureState({ source: SOURCE_ID, id: codigo }, { hover: true });
        map.getCanvas().style.cursor = "pointer";
        onHoverRef.current?.(codigo, { x: e.point.x, y: e.point.y });
      });
      map.on("mouseleave", FILL_LAYER, () => {
        if (hoveredRef.current) {
          map.setFeatureState(
            { source: SOURCE_ID, id: hoveredRef.current },
            { hover: false },
          );
        }
        hoveredRef.current = null;
        map.getCanvas().style.cursor = "";
        onHoverRef.current?.(null);
      });
      // Pulsación larga en táctil (§8): mantener el dedo sobre una ubicación abre su menú,
      // el mismo que el clic derecho. Android lanza además su `contextmenu` nativo y un
      // `click` al soltar: mientras dure `suprimeHasta()` se ignoran los dos.
      const pulsacion = crearPulsacionLarga<{ codigo: string; props: Record<string, unknown> }>({
        alDisparar: (punto, { codigo, props }) => onContextMenuRef.current?.(codigo, punto, props),
      });
      const suprimido = () => performance.now() < pulsacion.suprimeHasta();
      map.on("touchstart", FILL_LAYER, (e) => {
        if (!interactivoRef.current || soloPuntosRef.current) return;
        const f = e.features?.[0];
        if (!f) return;
        pulsacion.empezar(
          { x: e.point.x, y: e.point.y },
          { codigo: (f.properties as { clave: string }).clave, props: f.properties as Record<string, unknown> },
          e.originalEvent.touches.length,
        );
      });
      map.on("touchmove", (e) => pulsacion.mover({ x: e.point.x, y: e.point.y }, e.originalEvent.touches.length));
      map.on("touchend", () => pulsacion.terminar());
      map.on("touchcancel", () => pulsacion.cancelar());
      map.on("movestart", () => pulsacion.cancelar());
      map.on("click", FILL_LAYER, (e) => {
        if (!interactivoRef.current || soloPuntosRef.current || suprimido()) return;
        const f = e.features?.[0];
        if (!f) return;
        const codigo = (f.properties as { clave: string }).clave;
        // Alt+clic = gesto de frontera de detalle (no selección). Mayús alterna el eje
        // colapsar-CCAA. Sin Alt: selección normal.
        if (e.originalEvent.altKey) {
          e.preventDefault();
          onLodGestureRef.current?.(codigo, {
            collapse: e.originalEvent.shiftKey,
            props: f.properties as Record<string, unknown>,
          });
          return;
        }
        onClickRef.current?.(codigo);
      });
      map.on("contextmenu", FILL_LAYER, (e) => {
        if (suprimido()) {
          e.originalEvent.preventDefault();
          return;
        }
        if (!interactivoRef.current || soloPuntosRef.current) return;
        const f = e.features?.[0];
        if (!f) return;
        const codigo = (f.properties as { clave: string }).clave;
        // Ctrl + clic derecho sigue siendo el atajo directo al grupo activo: quien lo
        // tenga en los dedos no debe encontrarse un menú donde antes había una acción.
        if (e.originalEvent.ctrlKey) {
          e.preventDefault();
          onGroupToggleRef.current?.(codigo);
          return;
        }
        // Clic derecho pelado: menú contextual de la ubicación. Hay que frenar el
        // evento DOM además del de MapLibre —`e.preventDefault()` no llega al
        // navegador— o el menú nativo se abre encima del nuestro.
        e.preventDefault();
        e.originalEvent.preventDefault();
        onContextMenuRef.current?.(
          codigo,
          { x: e.point.x, y: e.point.y },
          f.properties as Record<string, unknown>,
        );
      });
      // Clic derecho en el fondo (mar/zona sin unidad): no hay ubicación sobre la que
      // actuar, así que solo cierra el menú que hubiera abierto.
      map.on("contextmenu", (e) => {
        if (suprimido()) {
          e.originalEvent.preventDefault();
          return;
        }
        if (!interactivoRef.current || e.originalEvent.ctrlKey) return;
        const hits = map.queryRenderedFeatures(e.point, { layers: capasGolpe(map) });
        if (hits.length === 0) {
          e.originalEvent.preventDefault();
          onCerrarMenuRef.current?.();
        }
      });
      // Mover la cámara despega el menú de la ubicación a la que apunta: se cierra.
      map.on("movestart", () => onCerrarMenuRef.current?.());
      // Clic en el fondo (mar/zona sin unidad): si bajo el punto no hay ninguna
      // feature de ámbito, es un clic "en vacío" → soltar el foco puntual (la vista
      // no se toca; el destino lo decide el shell).
      // El handler por capa de arriba ya atiende los clics sobre unidades; aquí solo
      // actuamos cuando el clic NO impacta el relleno de ámbitos.
      map.on("click", (e) => {
        if (!interactivoRef.current || suprimido()) return;
        // Cualquier clic izquierdo cierra el menú, caiga donde caiga.
        onCerrarMenuRef.current?.();
        if (e.originalEvent.altKey || e.originalEvent.ctrlKey) return;
        const hits = map.queryRenderedFeatures(e.point, { layers: capasGolpe(map) });
        if (hits.length === 0) onBackgroundRef.current?.();
      });
    };

    if (map.isStyleLoaded()) {
      apply();
      return;
    }

    // El estilo puede estar OCUPADO justo cuando llega una geometría nueva (tiles del
    // basemap, glifos, una capa recién añadida). Aquí había `map.once("load", apply)`,
    // y ese evento ya ocurrió al arrancar: no vuelve a dispararse nunca, así que la
    // actualización se perdía EN SILENCIO y el mapa se quedaba con la anterior — el
    // «hueco blanco» al desglosar, que se venía anotando como carrera intermitente.
    // `styledata` e `idle` sí se emiten cada vez que el estilo avanza: se reintenta
    // hasta que esté listo, y se suelta al desmontar o en cuanto llega otra geometría
    // más nueva (así una tardía no pisa a la vigente).
    const reintenta = () => {
      if (!map.isStyleLoaded()) return;
      soltar();
      apply();
    };
    const soltar = () => {
      map.off("styledata", reintenta);
      map.off("idle", reintenta);
    };
    map.on("styledata", reintenta);
    map.on("idle", reintenta);
    return soltar;
    // Solo re-ejecuta al cambiar la GEOMETRÍA; el color lo actualiza el efecto separado
    // de `fillColorExpr` (setPaintProperty), sin re-subir toda la FeatureCollection.
    // …y al caer al estilo de fallback, que borra la fuente y las capas ya puestas
    // (los puntos incluidos: `syncPuntos` los repone). Las dos funciones son estables
    // (solo leen refs).
  }, [geom, estiloEpoca, capasGolpe, registrarEventosPuntos]);

  // ── Actualiza colores cuando cambia el modo o los resultados ───────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer(FILL_LAYER)) return;
    map.setPaintProperty(FILL_LAYER, "fill-color", fillColorExpr as never);
  }, [fillColorExpr]);

  // ── Qué unidades llevan el borde de «sin dato» (sigue a los colores) ──────────
  // En el mismo commit que el color: MapLibre junta las dos recargas de la fuente en una.
  useEffect(() => {
    filtrosDeBordeRef.current = filtrosDeBorde;
    const map = mapRef.current;
    if (!map) return;
    if (map.getLayer(LINE_LAYER)) map.setFilter(LINE_LAYER, filtrosDeBorde.linea as never);
    if (map.getLayer(SIN_DATO_LAYER)) map.setFilter(SIN_DATO_LAYER, filtrosDeBorde.sinDato as never);
  }, [filtrosDeBorde]);

  // ── Tema: repinta con los tokens nuevos las capas que ya existen ───────────────
  // También las del mapa base (`tintarEstiloBase`: oscuro en oscuro, Positron en claro).
  // Sin crear ni quitar capas (las que nazcan después ya leen `tokensRef`). Nunca a mitad
  // de un cambio de estilo: un `setPaintProperty` concurrente con `setStyle` es lo que
  // hacía reventar a MapLibre en `updateTransitions`. Si el estilo está ocupado se espera,
  // como la geometría, a que `styledata`/`idle` lo den por cargado.
  useEffect(() => {
    tokensRef.current = tokens;
    const map = mapRef.current;
    if (!map) return;
    const aplicar = () => {
      pintarTokens(map, tokens);
      ponPaint(map, HEREDADO_LAYER, "line-color", bordeDependenciaExpr(heredadosRef.current.bordes, tokens.borde));
      tintarEstiloBase(map, tokens);
      pintarGeografiaBase(map, tokens);
      // Las tramas, si ya existen (si no, las crea `apply()` con la tinta vigente).
      if (IMAGENES_TRAMA.some((id) => map.hasImage(id))) ponTramas(map, tokens.trama);
    };
    if (map.isStyleLoaded()) {
      aplicar();
      return;
    }
    const reintenta = () => {
      if (!map.isStyleLoaded()) return;
      soltar();
      aplicar();
    };
    const soltar = () => {
      map.off("styledata", reintenta);
      map.off("idle", reintenta);
    };
    map.on("styledata", reintenta);
    map.on("idle", reintenta);
    return soltar;
  }, [tokens]);

  // ── Mapa base: qué se ve de lo humano (fronteras, ciudades, carreteras) ─────
  // Mismo cuidado que el tema: nunca a mitad de un cambio de estilo.
  useEffect(() => {
    capasBaseRef.current = capasBase;
    const map = mapRef.current;
    if (!map) return;
    if (map.isStyleLoaded()) {
      aplicarCapasBase(map, capasBase);
      return;
    }
    const reintenta = () => {
      if (!map.isStyleLoaded()) return;
      soltar();
      aplicarCapasBase(map, capasBaseRef.current);
    };
    const soltar = () => {
      map.off("styledata", reintenta);
      map.off("idle", reintenta);
    };
    map.on("styledata", reintenta);
    map.on("idle", reintenta);
    return soltar;
  }, [capasBase]);

  // ── Puntos: datos y color ──────────────────────────────────────────────────
  useEffect(() => {
    puntosPintadosRef.current = puntosPintados;
    const map = mapRef.current;
    if (!map) return;
    syncPuntos(map, puntosPintados, tokensRef.current);
    registrarEventosPuntos(map);
  }, [puntosPintados, registrarEventosPuntos]);

  // ── Por áreas o por puntos ─────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    syncRepresentacion(map, soloPuntos, fronterasVisibles, fronterasSuperioresVisiblesRef.current);
  }, [soloPuntos, fronterasVisibles]);

  // ── Fronteras del nivel superior (efectivas) y mapa base ───────────────────
  // Datos o interruptor nuevos. Si las capas base aún no existen no hace nada: `apply()`
  // de la geometría pone la capa leyendo los refs. `estiloEpoca` la repone tras el estilo
  // de reserva (que se lleva fuentes y capas) y vuelve a apagar las divisiones de OSM si
  // el estilo trae alguna.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    syncPadresLayer(
      map,
      fronterasSuperiores as unknown as GeoJSON.FeatureCollection | null,
      fronterasSuperioresVisibles,
      soloPuntosRef.current,
      fronterasVisiblesRef.current,
      pinturaBordeRef.current.padres,
    );
    if (map.isStyleLoaded()) ocultarFronterasBase(map);
  }, [fronterasSuperiores, fronterasSuperioresVisibles, estiloEpoca]);

  // Igual que las fronteras superiores: `estiloEpoca` la repone tras un cambio de estilo.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    syncSegundaOpinion(map, segundaOpinion as unknown as GeoJSON.FeatureCollection | null, pinturaBordeRef.current.padres);
  }, [segundaOpinion, estiloEpoca]);

  // Al pasar a puntos se pide el encuadre de inmediato, sin esperar a que se mueva.
  useEffect(() => {
    if (soloPuntos) emitVistaPuntosRef.current?.();
  }, [soloPuntos]);

  // ── Mapa político: rótulos, bordes y orden de pintado ──────────────────────
  // También al SALIR (`politico` pasa a null): lo devuelve todo a su estado normal.
  const politicoAplicadoRef = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // Nada que deshacer si nunca se activó: no se tocan capas en el caso base.
    if (!politico && !politicoAplicadoRef.current) return;
    syncPolitico(map, politico, tokensRef.current, NOMBRE_DE_LA_FEATURE);
    // Los rótulos pueden nacer aquí, visibles: con el mapa por puntos sobran.
    syncRepresentacion(map, soloPuntosRef.current, fronterasVisiblesRef.current, fronterasSuperioresVisiblesRef.current);
    politicoAplicadoRef.current = politico !== null;
  }, [politico]);

  // ── Resalta el ámbito seleccionado ─────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const filtro = ["==", ["get", "clave"], selectedCodigo ?? "__none__"];
    for (const capa of [SELECTED_HALO_LAYER, SELECTED_LAYER]) {
      if (map.getLayer(capa)) map.setFilter(capa, filtro as never);
    }
  }, [selectedCodigo]);

  // ── Sincroniza el dibujo de los grupos (relleno y/o contorno) ───────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    syncGroupLayers(map, gruposRelleno, gruposSinRelleno);
    syncOutlineLayer(map, contornos);
    // Las capas de grupo recién creadas nacen visibles.
    syncRepresentacion(map, soloPuntosRef.current, fronterasVisiblesRef.current, fronterasSuperioresVisiblesRef.current);
  }, [gruposRelleno, gruposSinRelleno, contornos]);

  // ── Encuadra el mapa SOLO al navegar (cambio de `fitKey`), no en cada cambio
  // de `geom`. Así expandir/colapsar una unidad o tocar grupos no mueve la cámara;
  // el drill (bajar/subir nivel) y el cambio de ámbito sí reencuadran. Si la geom
  // del nuevo destino aún no ha llegado (sin bounds), se reintenta cuando llegue
  // (no se marca la clave como aplicada hasta encuadrar). Sin `fitKey`, se mantiene
  // el comportamiento previo (encuadre en cada cambio de geom). ─────────────────
  // El primero de cada instancia no se anima: el mapa ya nace con esos límites (un solo encuadre, el
  // mismo siempre); los de después (navegar) sí.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (fitKey !== undefined && fitKey === lastFitKeyRef.current) return;
    const bounds = cajaDeEncuadre(geom) ?? encuadreVacio;
    if (bounds) {
      encuadreVigenteRef.current = bounds;
      zoomEncuadreRef.current = encuadrarMapa(map, bounds, encuadradoRef.current);
      encuadradoRef.current = true;
      lastFitKeyRef.current = fitKey ?? null;
    }
  }, [geom, fitKey, encuadreVacio]);

  // ── Al activar la navegación por zoom (o al cambiar el callback), emite el estado
  // del viewport una vez para aplicar de inmediato el nivel de detalle actual (sin
  // esperar a que el usuario mueva el mapa). ──────────────────────────────────────
  useEffect(() => {
    if (zoomNavEnabled) emitViewportRef.current?.();
  }, [zoomNavEnabled]);

  if (glError) {
    return (
      <div className="w-full h-full grid place-items-center p-6 text-center">
        <p className="max-w-xs text-sm text-fg-muted leading-relaxed">
          <TextoMarcado texto={t("mapa.errorWebgl")} />
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="w-full h-full"
      // Quien busque «el» canvas (el foco del teclado, una verificación) distingue así
      // el principal del espejo.
      data-mapa={principal ? "principal" : "espejo"}
    />
  );
}

/**
 * Encuadra unos límites (con 40 px de margen; animado o no) y devuelve el zoom de ese encuadre, el que
 * calcula `fitBounds` (el ancla de la navegación por zoom, `anclarAlEncuadre`), sin esperar a que acabe
 * la animación.
 */
function encuadrarMapa(map: Map, bounds: LngLatBoundsLike, animar: boolean): number | null {
  const zoom = map.cameraForBounds(bounds, { padding: 40 })?.zoom ?? null;
  map.fitBounds(bounds, { padding: 40, duration: animar ? 800 : 0 });
  return zoom;
}

