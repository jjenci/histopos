/**
 * LA VISTA, EN LA URL.
 *
 * Esto NO es un segundo formato de vista: es una PROYECCIÓN del mismo objeto
 * `vista` que ya viaja en el payload del escenario-workspace
 * (`WorkspacePayload["vista"]`, `lib/store/workspaceSlice.ts`). El escenario sigue
 * siendo el formato canónico y completo; la URL lleva solo la pregunta —qué se
 * mide, dónde, cuándo y cómo se pinta— más los dos efímeros que
 * `aplicarWorkspace` descarta a propósito y que un enlace sí necesita (la
 * ubicación abierta y, si toca, la pestaña de análisis del panel de datos).
 *
 * Por qué un subconjunto y no el payload entero:
 *   1. El payload no está acotado en tamaño (los `edits` y los `indicadores` de una
 *      simulación son diccionarios por ubicación: cientos de KB a nivel municipal).
 *   2. Arrastraría las consultas, clasificaciones y simulaciones guardadas del
 *      emisor, que no tienen nada que ver con lo que comparte.
 *   3. Le faltan `selectedCodigo` y el encuadre, que `aplicarWorkspace` anula.
 * El análisis pesado se comparte POR REFERENCIA (`?e=<uuid>&v=<n>`), resuelto con
 * `GET /api/escenarios/:id?v=N` y aplicado con `aplicarWorkspace`.
 *
 * REGLA DE LECTURA, y es la que hace reproducibles los enlaces: si la URL trae
 * CUALQUIER parámetro de vista, lleva la pregunta ENTERA. Un parámetro ausente
 * significa «su valor por defecto», nunca «conserva el tuyo». Sin esta regla, un
 * receptor con `dato` en localStorage vería un dato distinto del que se le enlazó.
 */

import { lenteATexto as lenteATextoCatalogo, lenteDeTexto, medidaATexto, medidaDeTexto, mismaLente } from "@/lib/core/medida";
import { SEP_LISTA_MEDIDA, SEP_MEDIDA, textoInseguro } from "@/lib/core/textoMedida";
import type {
  AppState,
  DatoActivo,
  DrillStep,
  FuenteElegida,
  Lens,
  Nivel,
  OpcionesAplicarWorkspace,
  QueryMetric,
  WbDrawerTab,
  WorkspacePayload,
} from "@/lib/store/types";
import { DATO_INICIAL, coherenciaDatoLente, lenteDelDato } from "@/lib/core/datoActivo";
import { fuentesDe } from "@/lib/core/fuentes";
import { eleccionPorDefecto } from "@/lib/store/tiempo";
import { miembroDeCodigo } from "@/lib/core/codigoRender";
import { esAsOfValido } from "@/lib/core/asOf";
import { cartografiaDe, codigoCabeEnCartografia, segundaOpinionValida } from "@/lib/core/cartografia";
import { nivelAdmiteFuente } from "@/lib/core/vistaHistorica";
import { esRepresentacion, type Representacion } from "@/lib/core/puntos";
import {
  bAGuardada,
  bDeGuardada,
  esBDeDominio,
  nuevaComparacion,
  type Comparison,
  type CompareModo,
  type CoordenadaB,
} from "@/lib/core/compare";
import { sanearTier, sanearVuelta } from "@/lib/core/eleccion";
import { esClaveNivel } from "@/lib/core/clave";
import { sanearAnioEje } from "@/lib/core/ejeTiempo";
import { t, type Locale } from "@/lib/i18n";

/** El bloque `vista` del workspace, tal cual lo define el schema del escenario. */
type VistaWorkspace = NonNullable<WorkspacePayload["vista"]>;

/**
 * Cada campo de `vista` declara aquí si viaja en la URL. Es un `Record` sobre
 * `keyof VistaWorkspace`, así que **añadir un campo al workspace rompe la
 * compilación de este archivo** y obliga a decidir si va o no en el enlace. Ese es
 * el seguro que impide que los dos formatos diverjan con el tiempo.
 *
 * Se exporta a propósito aunque solo se use como tipo: es la tabla que responde
 * «¿qué parte de la vista viaja en un enlace?» sin leer el resto del archivo.
 */
export const CAMPOS_VISTA = {
  eleccionId: "url",
  nivel: "url",
  lens: "url",
  dato: "url",
  autocompletar: "url",
  drillPath: "url",
  expandidas: "url",
  colapsadas: "url",
  modoLibre: "url",
  fuenteFronteras: "url",
  // Los contornos punteados de otra fuente: sin ellos el receptor no ve la discrepancia.
  segundaOpinion: "url",
  // El año del mapa histórico. Es tan pregunta como la fuente: el mismo enlace con
  // `as=1700` y con `as=1900` enseña dos mundos distintos.
  asOf: "url",
  // Por áreas o por puntos: el mismo enlace dibujado de las dos formas son dos mapas.
  representacion: "url",
  fronterasVisibles: "url",
  // El eje de comparación es pregunta: qué se compara con qué. Sin él, el receptor
  // vería UN mapa donde el emisor veía dos.
  comparacion: "url",
  // Vuelta y tier de una elección de fuera (schema 16): la 1.ª y la 2.ª vuelta son dos
  // mapas, como dos elecciones. Desde P8a2 (fase 5) son las coordenadas de la medida del resultado
  // (`resultado`), que la URL dice con los mismos `vu` y `ti` de siempre (y su lectura, sueltos, la
  // traduce `aplicarWorkspace` como lo guardado de antes).
  resultado: "url",
  vuelta: "url",
  tier: "url",
  // Dónde está la cinta del tiempo cuando la coordenada no lo dice sola: 2020 y 2021
  // son la misma legislatura, y con la lente «Gobierno» el año ES la coordenada. Sin
  // él, un enlace (o una recarga) con la cinta en 2021 reabría en otro año. Es el año del
  // cursor (`tiempo.anio`), y `aplicarWorkspace` lo lee como cursor (`tiempoDeVista`).
  anioEje: "url",
  // La selección de datos activos no viaja: el enlace nombra el dato del mapa (con
  // todo su recorte) y el receptor lo encaja en la suya.
  datosSeleccion: "no",
  datoEnMapa: "no",
  // `as const` conserva los literales (sin él, todo valor sería `"url" | "no"` y el
  // mapeo de abajo daría `never`); `satisfies` es quien exige la exhaustividad.
} as const satisfies Record<keyof VistaWorkspace, "url" | "no">;

/** Los campos de la vista que la URL sabe expresar. */
export type CampoEnUrl = Exclude<
  {
    // `-?` quita la opcionalidad: sin él las claves opcionales de `vista` arrastran
    // `undefined` a la unión y `Pick` no lo acepta.
    [K in keyof VistaWorkspace]-?: (typeof CAMPOS_VISTA)[K] extends "url" ? K : never;
  }[keyof VistaWorkspace],
  undefined
>;

/** Lo que hace falta leer del store para escribir la URL. */
export interface EstadoVista {
  eleccionId: string;
  nivel: Nivel;
  lens: Lens;
  dato: DatoActivo;
  autocompletar: boolean;
  drillPath: DrillStep[];
  expandidas: string[];
  colapsadas: string[];
  modoLibre: boolean;
  /** Fuente de las fronteras; `null` = la de defecto del nivel. */
  fuenteFronteras: string | null;
  /** La segunda fuente histórica, en punteado. Opcional: quien no la diga, sin ella. */
  segundaOpinion?: string | null;
  /** Año del mapa histórico; `null` = hoy. */
  asOf: string | null;
  /** Mapa por áreas o por asentamientos. */
  representacion: Representacion;
  /** En el mapa de puntos, si se dibujan las líneas de frontera. */
  fronterasVisibles: boolean;
  /** El eje de comparación; `null` = sin comparación. */
  comparacion: Comparison | null;
  /** Vuelta y tier de la elección (1 y 1 salvo en las de fuera). Opcionales: quien no
   *  los diga escribe la vista de siempre. */
  vuelta?: number;
  tier?: number;
  /** El año de la cinta (`anioEje`); `null` o ausente = el que derive la vista. */
  anioEje?: number | null;
  /** Efímero en el workspace, imprescindible en un enlace. */
  selectedCodigo: string | null;
  /** Chrome que el enlace gobierna SOLO si lo trae (ver la decisión de precedencia). */
  panel?: WbDrawerTab | null;
}

/** Lo que se saca de una URL: la pregunta, más la referencia al escenario si la hay. */
export interface VistaLeida {
  vista: Pick<VistaWorkspace, CampoEnUrl>;
  selectedCodigo: string | null;
  panel: WbDrawerTab | null;
  escenario: { id: string; version?: number } | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Nombres de los parámetros. Cortos porque la URL se lee y se pega a mano.
// ─────────────────────────────────────────────────────────────────────────────

export const P = {
  dato: "d",
  variante: "var",
  /** Expresión del indicador (migración 084): moneda, precios, año base… */
  dimensiones: "dm",
  periodo: "t",
  dataset: "ds",
  vintage: "fx",
  /**
   * Fuentes EXTRA del dato, por prioridad, detrás de la primaria (`ds`/`fx`):
   * `d:<dataset>` o `v:<source_id>` separadas por `,`. Solo con extras.
   */
  fuentes: "fs",
  color: "c",
  eleccion: "el",
  nivel: "n",
  ambito: "a",
  lente: "l",
  autocompletar: "ac",
  modoLibre: "ml",
  expandidas: "ex",
  colapsadas: "co",
  fronteras: "fr",
  segundaOpinion: "fr2",
  asOf: "as",
  representacion: "rp",
  fronterasVisibles: "fb",
  comparacion: "cmp",
  comparacionModo: "cmm",
  vuelta: "vu",
  tier: "ti",
  /** El año de la cinta del tiempo (`anioEje`), con signo: `ae=-100` es el 100 a. C. */
  anioEje: "ae",
  seleccion: "sel",
  panel: "panel",
  escenario: "e",
  version: "v",
  /**
   * Una VISTA con nombre (tarea 15): `?vista=politica` (una de fábrica, por su slug) o
   * `?vista=<uuid>` (una guardada). No es parte de LA PREGUNTA (`PARAMS_PREGUNTA`): es
   * de dónde sale. Pero SÍ cuenta como parámetro de vista (`hayVista`): un enlace solo
   * con `vista=` tiene que abrirse como un enlace, no como una sesión propia.
   */
  vista: "vista",
} as const;

const TODOS_LOS_PARAMS: string[] = Object.values(P);

const PANELES: WbDrawerTab[] = ["tabla", "series", "scatter"];

/**
 * LECTURA DE ENLACES LEGADOS (NIV-03): un enlace sin `n=` es por provincias. Ya NO es el nivel de
 * aterrizaje (`viewSlice` abre por países, y esa vista escribe `n=pais`): se congela así para que
 * los enlaces compartidos antes de ese cambio sigan enseñando lo mismo. Es un contrato con los
 * enlaces de entonces, no el defecto de nada nuevo: solo lo usan la lectura de `n=` (ausente, sin
 * forma de clave o con un nivel que la jerarquía cargada no conoce, que es lo que hacía la lista
 * blanca) y la escritura, que lo omite.
 */
const NIVEL_DEFECTO: Nivel = "provincia";

/**
 * Cómo se aplica la vista de un enlace (`aplicarWorkspace`): un nivel que la jerarquía cargada no
 * conoce se lee como un enlace sin `n=`, que es lo que hacía la lista blanca de niveles.
 */
export const APLICAR_ENLACE: OpcionesAplicarWorkspace = { nivelSiNoExiste: NIVEL_DEFECTO };

/**
 * El nivel que un enlace pide, resuelto contra sus fronteras: por subregiones con una fuente histórica
 * no hay mapa posible y se abre el mundo de ese año. El ámbito ya no lo cambia: lo que no cabe de una
 * vez (las secciones de toda España) se pide por padres, como cualquier nivel (el tope del servidor,
 * fase 3, C8; antes se abría por municipios, `nivelAdmisible`).
 */
function nivelDeEnlace(pedido: Nivel, fronteras: string | null): Nivel {
  return nivelAdmiteFuente(pedido, fronteras) ? pedido : "pais";
}

/**
 * La segunda opinión que viaja en el enlace (`fr2=`), o `null`: solo si vale sobre esas fronteras
 * (las dos con fecha y distintas, `segundaOpinionValida`). Un `fr2` escrito a mano no deja un estado
 * imposible.
 */
function segundaOpinionDeEnlace(segunda: string | null | undefined, fronteras: string | null | undefined): string | null {
  return segunda && segundaOpinionValida(cartografiaDe(fronteras), cartografiaDe(segunda)) ? segunda : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Métricas. Cada `kind` dice cómo se escribe en su descriptor del catálogo de
// medidas (`aTexto`/`deTexto`, `lib/core/medida.ts`): `:` entre partes, `,` entre
// siglas de un grupo (`pct_votos:PSOE`, `grupo_pct:PSOE,SUMAR`, `ind:pib`). Un
// valor que contuviera cualquiera de los dos haría ambigua la URL, y ese caso se
// declara NO expresable en vez de producir un enlace que se lee mal.
// ─────────────────────────────────────────────────────────────────────────────

const SEP = SEP_MEDIDA;
const SEP_LISTA = SEP_LISTA_MEDIDA;
const inseguro = textoInseguro;

/**
 * Métrica → texto. `null` = no es expresable en una URL, y quien llama debe
 * ofrecer el enlace por escenario en su lugar (una fórmula o un ganador de bloque
 * llevan su árbol o sus grupos dentro).
 *
 * Del `indicador` solo se escribe el código: variante, periodo, dataset y edición
 * son dueños del `DatoActivo` y viajan en sus propios parámetros (así lo documenta
 * `types.ts`: la `QueryMetric` guardada dentro del dato va sin esos campos). El resultado
 * electoral es una medida más (`d=resultado`).
 */
export function metricaATexto(m: QueryMetric | null): string | null {
  if (m === null) return null; // sin dato: se representa con la ausencia de `d`
  return medidaATexto(m);
}

/** Texto → métrica. `undefined` si no se reconoce (una URL editada a mano). */
export function textoAMetrica(txt: string): QueryMetric | null | undefined {
  return medidaDeTexto(txt);
}

// ─────────────────────────────────────────────────────────────────────────────
// Lentes. Cada `kind` dice cómo se escribe en su descriptor del catálogo
// (`aTexto`/`deTexto` de `DescriptorLente`, `lib/core/medida.ts`): el `kind` solo,
// o con sus parámetros tras `:` (`podio:2`).
// ─────────────────────────────────────────────────────────────────────────────

/** Lente → texto. `null` = no expresable (la lente `query` apunta a una consulta local). */
export function lenteATexto(l: Lens): string | null {
  return lenteATextoCatalogo(l);
}

/** Texto → lente. `undefined` si no se reconoce (una URL editada a mano, un dominio apagado). */
export function textoALente(txt: string): Lens | undefined {
  return lenteDeTexto(txt);
}

// ─────────────────────────────────────────────────────────────────────────────
// Comparación: la B, prefijada por su forma. `t:` otra elección · `p:` otro periodo ·
// `esc:` otra simulación · `u:<nivel>:<codigo>` otro ámbito · `f:d:<dataset>` o
// `f:v:<source_id>` otra fuente del mismo dato. El eje se deriva de la B.
// ─────────────────────────────────────────────────────────────────────────────

const MODOS: CompareModo[] = ["delta", "ratio", "flip", "lado_a_lado"];

/** B → texto. `null` = no expresable (un identificador con separador dentro). */
export function coordenadaBATexto(b: CoordenadaB): string | null {
  // Otra elección (la B de tiempo del dominio electoral) viaja en su forma de siempre, la que
  // declara su dominio (`bAGuardada`, fase 5, P8c1): `{ eleccionId, vuelta?, tier? }`. La vuelta y el
  // tier van detrás del id (`t:fr-…:v2:t2`): el id no lleva `:` (se rechaza arriba), así que se parte
  // sin ambigüedad y un enlace viejo se lee igual.
  if (esBDeDominio(b)) {
    const g = bAGuardada(b);
    const id = typeof g.eleccionId === "string" ? g.eleccionId : null;
    return !id || inseguro(id) ? null : `t${SEP}${id}${g.vuelta === 2 ? `${SEP}v2` : ""}${g.tier === 2 ? `${SEP}t2` : ""}`;
  }
  if ("periodo" in b) return inseguro(b.periodo) ? null : `p${SEP}${b.periodo}`;
  if ("versionId" in b) return inseguro(b.versionId) ? null : `esc${SEP}${b.versionId}`;
  if ("fuente" in b) {
    const f = b.fuente;
    if (f.sourceId) return inseguro(f.sourceId) ? null : `f${SEP}v${SEP}${f.sourceId}`;
    return f.dataset && !inseguro(f.dataset) ? `f${SEP}d${SEP}${f.dataset}` : null;
  }
  // El código va al final y el lector parte por el PRIMER separador tras el nivel, así
  // que puede llevar dos puntos dentro (`u:pais:entidad:id:12`). Solo el nivel tiene
  // que ir limpio, y la coma se sigue rechazando por si algún día la B es una lista.
  return inseguro(b.ambito.nivel) || b.ambito.codigo.includes(SEP_LISTA)
    ? null
    : `u${SEP}${b.ambito.nivel}${SEP}${b.ambito.codigo}`;
}

/** Texto → B. `null` si no se reconoce: una URL editada a mano no rompe la vista. */
export function textoACoordenadaB(txt: string): CoordenadaB | null {
  const i = txt.indexOf(SEP);
  if (i <= 0) return null;
  const forma = txt.slice(0, i);
  const resto = txt.slice(i + 1);
  if (!resto) return null;
  if (forma === "t") {
    const [id, ...marcas] = resto.split(SEP);
    if (!id) return null;
    // La forma de siempre de otra elección: la lee su dominio (`bDeGuardada`).
    return bDeGuardada({
      eleccionId: id,
      ...(marcas.includes("v2") ? { vuelta: 2 } : {}),
      ...(marcas.includes("t2") ? { tier: 2 } : {}),
    });
  }
  if (forma === "p") return { periodo: resto };
  if (forma === "esc") return { versionId: resto };
  if (forma === "f") {
    // `d:<dataset>` o `v:<source_id>`; cualquier otra cosa no es una fuente.
    const tipo = resto.slice(0, 2);
    const id = resto.slice(2);
    if (!id || id.includes(SEP)) return null;
    if (tipo === `d${SEP}`) return { fuente: { dataset: id } };
    if (tipo === `v${SEP}`) return { fuente: { dataset: null, sourceId: id } };
    return null;
  }
  if (forma === "u") {
    const j = resto.indexOf(SEP);
    if (j <= 0 || j === resto.length - 1) return null;
    return { ambito: { nivel: resto.slice(0, j), codigo: resto.slice(j + 1) } };
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Ámbito (el camino de drill)
// ─────────────────────────────────────────────────────────────────────────────

/** El camino de drill como viaja en `a=`: `pais:id:281571/1:id:564216`. Exportado para que
 *  quien construye un enlace al mapa desde fuera (la ficha del explorador) escriba el
 *  ámbito con el MISMO formato que lo lee `paramsAVista`. */
export const ambitoATexto = (p: DrillStep[]): string =>
  p.map((d) => `${d.nivel}${SEP}${d.codigo}`).join("/");

function textoAAmbito(txt: string): DrillStep[] {
  return txt
    .split("/")
    .map((paso) => {
      const i = paso.indexOf(SEP);
      if (i <= 0) return null;
      const nivel = paso.slice(0, i);
      const codigo = paso.slice(i + 1);
      return codigo ? { nivel, codigo } : null;
    })
    .filter((d): d is DrillStep => d !== null);
}

const lista = (xs: string[]) => xs.join(SEP_LISTA);
const deLista = (txt: string) => txt.split(SEP_LISTA).filter(Boolean);

// ─────────────────────────────────────────────────────────────────────────────
// Escribir
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Estado → parámetros. Solo se escribe lo que se aparta del valor por defecto, para
 * que la URL de una vista sencilla siga siendo legible. Lo que no se escribe se lee
 * como su defecto, NO como «lo que tuviera el receptor» (ver la cabecera).
 */
export function vistaAParams(e: EstadoVista): URLSearchParams {
  const p = new URLSearchParams();

  const metrica = metricaATexto(e.dato.metrica);
  if (metrica) p.set(P.dato, metrica);
  if (e.dato.variante && Object.keys(e.dato.variante).length > 0)
    p.set(P.variante, JSON.stringify(e.dato.variante));
  if (e.dato.dimensiones && Object.keys(e.dato.dimensiones).length > 0)
    p.set(P.dimensiones, JSON.stringify(e.dato.dimensiones));
  if (e.dato.periodo) p.set(P.periodo, e.dato.periodo);
  if (e.dato.dataset) p.set(P.dataset, e.dato.dataset);
  if (e.dato.vintage.modo === "fijado") p.set(P.vintage, e.dato.vintage.sourceId);
  // Con una sola fuente no se escribe nada: el enlace es el de siempre.
  const extras = fuentesATexto(e.dato.fuentesExtra);
  if (extras) p.set(P.fuentes, extras);
  if (e.dato.color) p.set(P.color, e.dato.color);

  // La elección por defecto no se escribe (la resuelve el dominio por regla: `eleccionPorDefecto`); la
  // caché sin resolver (`""`) tampoco.
  if (e.eleccionId && e.eleccionId !== eleccionPorDefecto()) p.set(P.eleccion, e.eleccionId);
  if (e.nivel !== NIVEL_DEFECTO) p.set(P.nivel, e.nivel);
  // Ausentes = 1: el enlace de una elección de una vuelta y un tier no cambia.
  if (e.vuelta === 2) p.set(P.vuelta, "2");
  if (e.tier === 2) p.set(P.tier, "2");
  // Ausente = el año que derive la vista (la elección, el periodo, el `as`).
  if (e.anioEje != null) p.set(P.anioEje, String(e.anioEje));
  if (e.drillPath.length > 0) p.set(P.ambito, ambitoATexto(e.drillPath));

  // Ausente = la lente del dato (el ganador con el resultado electoral; el mapa político sin
  // dato o con una coropleta).
  const lente = lenteATexto(e.lens);
  if (lente && !mismaLente(e.lens, lenteDelDato(e.dato.metrica))) p.set(P.lente, lente);

  if (!e.autocompletar) p.set(P.autocompletar, "0");
  if (e.modoLibre) p.set(P.modoLibre, "1");
  if (e.expandidas.length > 0) p.set(P.expandidas, lista(e.expandidas));
  if (e.colapsadas.length > 0) p.set(P.colapsadas, lista(e.colapsadas));
  // Ausente = la fuente por defecto del nivel. Se omite en vez de escribir el
  // source_id resuelto para que el enlace siga al defecto y no lo congele.
  if (e.fuenteFronteras) p.set(P.fronteras, e.fuenteFronteras);
  // Solo si vale para esas fronteras: un `fr2` sin mapa histórico no dibuja nada.
  const segunda = segundaOpinionDeEnlace(e.segundaOpinion, e.fuenteFronteras);
  if (segunda) p.set(P.segundaOpinion, segunda);
  // Ausente = hoy. Se escribe aunque la fuente activa no sea la histórica: quien
  // estaba en 1700 y cambió a CGAZ para comparar conserva el año al abrir su enlace.
  if (e.asOf) p.set(P.asOf, e.asOf);
  // Ausente = por áreas. Las fronteras del mapa de puntos solo se escriben si se
  // apagaron, y solo con puntos: por áreas no significan nada.
  if (e.representacion === "puntos") {
    p.set(P.representacion, "puntos");
    if (!e.fronterasVisibles) p.set(P.fronterasVisibles, "0");
  }
  if (e.comparacion) {
    const b = coordenadaBATexto(e.comparacion.b);
    if (b) {
      p.set(P.comparacion, b);
      // El modo por defecto (lado a lado) no ocupa sitio.
      if (e.comparacion.modo !== "lado_a_lado") p.set(P.comparacionModo, e.comparacion.modo);
    }
  }
  if (e.selectedCodigo) p.set(P.seleccion, e.selectedCodigo);
  if (e.panel) p.set(P.panel, e.panel);

  return p;
}

/** Enlace a una versión concreta de un escenario guardado (el nivel 2). */
export function escenarioAParams(id: string, version?: number): URLSearchParams {
  const p = new URLSearchParams();
  p.set(P.escenario, id);
  if (version !== undefined) p.set(P.version, String(version));
  return p;
}

// ─────────────────────────────────────────────────────────────────────────────
// Leer
// ─────────────────────────────────────────────────────────────────────────────

/** ¿Esta URL trae vista? Si no, no se toca nada de lo que el receptor ya tenía. */
export function hayVista(p: URLSearchParams): boolean {
  return TODOS_LOS_PARAMS.some((k) => p.has(k));
}

/**
 * Los parámetros que componen LA PREGUNTA (qué se mide, dónde, cuándo, cómo se
 * pinta). Fuera quedan `sel`/`panel`, que son dónde se está mirando, y `e`/`v`,
 * que son de dónde sale la vista.
 */
const PARAMS_PREGUNTA: string[] = [
  P.dato, P.variante, P.dimensiones, P.periodo, P.dataset, P.vintage, P.fuentes, P.color,
  P.eleccion, P.nivel, P.ambito, P.lente, P.autocompletar, P.modoLibre,
  P.expandidas, P.colapsadas, P.fronteras, P.segundaOpinion, P.asOf, P.representacion, P.fronterasVisibles,
  P.comparacion, P.comparacionModo, P.vuelta, P.tier, P.anioEje,
];

/** La pregunta de una URL en forma comparable: sin `sel`/`panel`/`e`/`v` y en orden fijo. */
export function firmaPregunta(p: URLSearchParams): string {
  return PARAMS_PREGUNTA.filter((k) => p.has(k))
    .map((k) => `${k}=${p.get(k)}`)
    .join("&");
}

/**
 * La pregunta de un estado del store en forma comparable. Es la firma con la que una
 * vista aplicada recuerda cómo quedó (`VistaActiva.firma`): mientras coincida con la de
 * ahora la vista no está «modificada» y la URL puede seguir llevando `vista=`.
 */
export function firmaPreguntaDe(e: EstadoVista): string {
  return firmaPregunta(vistaAParams({ ...e, selectedCodigo: null, panel: null }));
}

/**
 * ¿La URL formula ella misma la pregunta?
 *
 * Importa para los enlaces a un escenario. La regla general —«si hay parámetros de
 * vista, la URL lleva la pregunta entera y lo ausente vuelve al defecto»— es la que
 * hace reproducibles los enlaces cortos, pero aplicada a un `?e=` pelado BORRARÍA
 * la pregunta que trae el propio escenario y dejaría la vista en el dato inicial.
 * Con `?e=` la pregunta la pone el escenario, salvo que el enlace la sobrescriba
 * explícitamente.
 */
export function hayPregunta(p: URLSearchParams): boolean {
  return PARAMS_PREGUNTA.some((k) => p.has(k));
}

/**
 * Las fuentes extra en texto: `d:<dataset>` o, con la edición fijada, `v:<source_id>`
 * (la edición ya identifica su dataset). Una que contuviera `,` haría ambigua la lista
 * y se omite, como las siglas con separador. `null` = no hay nada que escribir.
 */
export function fuentesATexto(lista: readonly FuenteElegida[] | undefined): string | null {
  const partes = (lista ?? [])
    .map((f) => (f.sourceId ? `v:${f.sourceId}` : f.dataset ? `d:${f.dataset}` : null))
    .filter((x): x is string => !!x && !x.includes(","));
  return partes.length > 0 ? partes.join(",") : null;
}

export function textoAFuentes(txt: string | null): FuenteElegida[] {
  if (!txt) return [];
  const out: FuenteElegida[] = [];
  for (const parte of txt.split(",")) {
    const valor = parte.slice(2);
    if (!valor) continue;
    if (parte.startsWith("d:")) out.push({ dataset: valor });
    else if (parte.startsWith("v:")) out.push({ dataset: null, sourceId: valor });
  }
  return out;
}

/** Quita la expresión de la métrica: en el gestor vive en `DatoActivo`, no dentro. */
function metricaSinDimensiones(m: QueryMetric | null): QueryMetric | null {
  if (!m || m.kind !== "indicador" || !m.dimensiones) return m;
  const { dimensiones: _omitida, ...resto } = m;
  return resto;
}

function varianteDeTexto(txt: string | null): Record<string, string> | null {
  if (!txt) return null;
  try {
    const v: unknown = JSON.parse(txt);
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const out: Record<string, string> = {};
    for (const [k, val] of Object.entries(v)) if (typeof val === "string") out[k] = val;
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

/**
 * Parámetros → la pregunta entera. Lo ausente vuelve a su valor por defecto: es lo
 * que garantiza que dos personas con historiales distintos vean lo mismo.
 */
export function paramsAVista(p: URLSearchParams): VistaLeida {
  const idEscenario = p.get(P.escenario);
  const versionCruda = p.get(P.version);
  const version = versionCruda !== null && /^\d+$/.test(versionCruda)
    ? Number(versionCruda)
    : undefined;

  const metricaTxt = p.get(P.dato);
  const metrica = metricaTxt !== null ? textoAMetrica(metricaTxt) : null;

  const vintageFijado = p.get(P.vintage);
  const datasetUrl = p.get(P.dataset) || null;
  const vintageUrl: DatoActivo["vintage"] = vintageFijado
    ? { modo: "fijado", sourceId: vintageFijado }
    : { modo: "vigente" };
  // Las extras pasan por la misma normalización que el workspace: sin primaria
  // explícita, repetidas o por encima del tope, no se conservan.
  const listaFuentes = fuentesDe({
    dataset: datasetUrl,
    vintage: vintageUrl,
    fuentesExtra: textoAFuentes(p.get(P.fuentes)),
  });
  const dato: DatoActivo = {
    // Sin `d=`, sin dato. `undefined` = texto no reconocido (o de un dominio apagado): se
    // cae a sin dato en vez de dejar la vista a medias.
    // La métrica del gestor va SIN recorte (lo dice `types.ts`): la expresión que
    // haya traído el alias sube a `DatoActivo`, junto a `variante` y `periodo`.
    metrica: metrica === undefined ? null : metricaSinDimensiones(metrica),
    variante: varianteDeTexto(p.get(P.variante)),
    // Las dimensiones del parámetro mandan sobre las que traiga el alias: si
    // quien comparte el enlace eligió una expresión, es la suya.
    dimensiones:
      varianteDeTexto(p.get(P.dimensiones)) ??
      ((metrica && metrica.kind === "indicador" && metrica.dimensiones) || null),
    periodo: p.get(P.periodo) || null,
    dataset: datasetUrl,
    vintage: vintageUrl,
    ...(listaFuentes.length > 1 ? { fuentesExtra: listaFuentes.slice(1) } : {}),
    ...(p.get(P.color) ? { color: p.get(P.color) as string } : {}),
  };

  const nivelTxt = p.get(P.nivel);
  const drillPath = textoAAmbito(p.get(P.ambito) ?? "");
  // De `n=` aquí solo se mira la FORMA (NIV-02): el enlace se lee antes de que llegue la
  // jerarquía, que es quien sabe qué niveles hay. Lo que la jerarquía no conozca lo corrige
  // `confirmarNivel` cuando llega (aplicado con `APLICAR_ENLACE`), como la lista blanca de antes.
  const nivel = nivelDeEnlace(esClaveNivel(nivelTxt) ? nivelTxt : NIVEL_DEFECTO, p.get(P.fronteras));
  // Una selección que no es de esa fuente no se trae: no diría «no seleccionada» sino «esta
  // fuente no tiene esta ubicación». Fuera del mapa mundial los códigos no son de la fuente.
  const selEnEnlace = p.get(P.seleccion) || null;
  const selectedCodigo =
    selEnEnlace && nivel === "pais" && !codigoCabeEnCartografia(selEnEnlace, p.get(P.fronteras)) ? null : selEnEnlace;

  // Sin `l=`, la lente del dato. La lente casa con el dato (`coherenciaDatoLente`): sin dato no
  // hay lente que pinte el resultado, y el resultado sin una de sus lentes se pinta con la suya.
  const lenteTxt = p.get(P.lente);
  const lens = coherenciaDatoLente(
    dato.metrica,
    (lenteTxt !== null ? textoALente(lenteTxt) : undefined) ?? lenteDelDato(dato.metrica),
  );

  const cmpTxt = p.get(P.comparacion);
  const coordB = cmpTxt !== null ? textoACoordenadaB(cmpTxt) : null;
  const modoTxt = p.get(P.comparacionModo);
  const modo = modoTxt && (MODOS as string[]).includes(modoTxt) ? (modoTxt as CompareModo) : "lado_a_lado";
  const comparacion = coordB ? nuevaComparacion(coordB, modo) : null;

  const panelTxt = p.get(P.panel);
  const panel = panelTxt && (PANELES as string[]).includes(panelTxt)
    ? (panelTxt as WbDrawerTab)
    : null;

  return {
    vista: {
      // Sin `el=`, la por defecto (`""` si aún no se sabe: la resuelve el slice del tiempo al saberse).
      eleccionId: p.get(P.eleccion) || eleccionPorDefecto(),
      nivel,
      lens,
      dato,
      autocompletar: p.get(P.autocompletar) !== "0",
      drillPath,
      expandidas: deLista(p.get(P.expandidas) ?? ""),
      colapsadas: deLista(p.get(P.colapsadas) ?? ""),
      modoLibre: p.get(P.modoLibre) === "1",
      fuenteFronteras: p.get(P.fronteras) || null,
      // Un `fr2` que no vale (sin mapa histórico, moderno o igual que `fr`) se ignora.
      segundaOpinion: segundaOpinionDeEnlace(p.get(P.segundaOpinion), p.get(P.fronteras)),
      // Un `as` con basura vuelve a `null` (el mapa de hoy) en vez de tumbar el
      // enlace entero: el resto de la pregunta sigue siendo legible.
      asOf: esAsOfValido(p.get(P.asOf)) ? p.get(P.asOf) : null,
      // Un `rp` desconocido dibuja por áreas: es lo que el enlace sabía decir antes.
      representacion: esRepresentacion(p.get(P.representacion))
        ? (p.get(P.representacion) as Representacion)
        : "areas",
      fronterasVisibles: p.get(P.fronterasVisibles) !== "0",
      comparacion,
      // Lo que no sea 2 es 1 (un `vu=3` editado a mano no tumba el enlace).
      vuelta: sanearVuelta(p.get(P.vuelta)),
      tier: sanearTier(p.get(P.tier)),
      // Un `ae` con basura deja el cursor donde lo derive la vista.
      anioEje: sanearAnioEje(p.get(P.anioEje)),
    },
    selectedCodigo,
    panel,
    escenario: idEscenario ? { id: idEscenario, ...(version !== undefined ? { version } : {}) } : null,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// ¿Se puede compartir esta vista con una URL corta?
// ─────────────────────────────────────────────────────────────────────────────

/** Lo que hay en el store y la URL corta NO sabe decir. */
export interface Inexpresable {
  ok: boolean;
  motivos: string[];
}

/**
 * El botón de compartir usa esto para no generar en silencio un enlace que enseña
 * menos de lo que el emisor está viendo: cuando algo no cabe, ofrece guardar la
 * vista como escenario y compartir `?e=&v=` en su lugar.
 */
export function expresableEnUrl(s: {
  dato: DatoActivo;
  lens: Lens;
  selectionGroups: unknown[];
  fusiones: unknown[];
  /** Ubicaciones movidas de padre en el escenario: la URL corta no las expresa. */
  reasignaciones: unknown[];
  activeVersionId: string;
  activeGlobalVersionId: string | null;
  comparacion?: Comparison | null;
}, locale: Locale = "es"): Inexpresable {
  const motivos: string[] = [];
  if (s.dato.metrica?.kind === "formula")
    motivos.push(t("datos.vista.motivos.calculo", undefined, locale));
  else if (s.dato.metrica !== null && metricaATexto(s.dato.metrica) === null)
    motivos.push(t("datos.vista.motivos.ganadorBloque", undefined, locale));
  if (lenteATexto(s.lens) === null)
    motivos.push(t("datos.vista.motivos.consulta", undefined, locale));
  if (s.selectionGroups.length > 0) motivos.push(t("datos.vista.motivos.grupos", undefined, locale));
  if (s.fusiones.length > 0) motivos.push(t("datos.vista.motivos.fusiones", undefined, locale));
  if (s.reasignaciones.length > 0) motivos.push(t("datos.vista.motivos.reasignaciones", undefined, locale));
  if (s.activeVersionId !== "real" || s.activeGlobalVersionId !== null)
    motivos.push(t("datos.vista.motivos.simulacion", undefined, locale));
  // Las simulaciones viven en el payload del escenario, no en la URL: una B de
  // escenario apuntaría a un id que el receptor no tiene.
  if (s.comparacion && "versionId" in s.comparacion.b)
    motivos.push(t("datos.vista.motivos.comparacion", undefined, locale));
  return { ok: motivos.length === 0, motivos };
}

/** El dato de una vista recién abierta, para volver al defecto sin importar el store. */
export const DATO_POR_DEFECTO = DATO_INICIAL;

// ─────────────────────────────────────────────────────────────────────────────
// Precedencia: qué impone un enlace por encima de lo que el receptor tenga
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Valores de fábrica de las opciones de dibujo (`viewSlice`), para la suspensión.
 * Van persistidas en `datamaps-layout` Y cambian lo que pinta el mapa, así que un
 * receptor con fusiones propias vería un mapa distinto desde el mismo enlace.
 */
const DIBUJO_NEUTRO = {
  fusiones: [],
  // Igual que las fusiones: un receptor con Burgos movida a La Rioja vería otra
  // jerarquía desde el mismo enlace. Las virtuales van con ellas (una reasignación
  // puede colgar de una, y sin sus hijos una virtual no es nada).
  reasignaciones: [],
  virtuales: [],
  gruposVisibles: true,
  gruposEstilo: "relleno" as const,
  fusionesVisibles: true,
};

/**
 * Lo que un enlace impone ADEMÁS de su `vista`, que ya aplica `aplicarWorkspace`.
 *
 * `suspenderDibujo` distingue los dos casos: un enlace corto no dice nada de
 * fusiones ni de opciones de dibujo, así que las del receptor se apartan; un
 * enlace a un escenario (`?e=`) SÍ las trae dentro del payload, y ahí pisarlas
 * sería borrar justo lo que el enlace venía a enseñar.
 */
export function parcheDeEnlace(
  leida: Pick<VistaLeida, "selectedCodigo" | "vista">,
  suspenderDibujo: boolean,
) {
  const codigo = leida.selectedCodigo;
  return {
    // `aplicarWorkspace` anula la selección a propósito (es efímera en un
    // escenario); en un enlace es justo lo que hay que reponer. Se repone con su
    // NIVEL —el de la vista del enlace, que es contra el que se escribió el código—,
    // porque es el nivel lo que la hace sobrevivir a navegar después.
    seleccion: codigo ? miembroDeCodigo(codigo, leida.vista.nivel ?? NIVEL_DEFECTO) : null,
    selectedCodigo: codigo,
    ...(suspenderDibujo ? DIBUJO_NEUTRO : {}),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// El nivel de una vista de fuera, contra la jerarquía cargada (NIV-02)
// ─────────────────────────────────────────────────────────────────────────────

/** Lo que `confirmarNivel` lee del store. */
type EstadoNivel = Pick<AppState, "nivel" | "nivelPorConfirmar" | "drillPath" | "fuenteFronteras" | "seleccion">;

/**
 * Confirma el nivel de una vista llegada de fuera (un enlace, un escenario, una vista guardada)
 * contra la jerarquía cargada: `conocidos` son las claves que ella sabe nombrar (`clavesDeNivel`,
 * `lib/core/clave.ts`), o ninguna si su carga falló. Un nivel que conoce se queda; uno que no, se
 * cambia por el `siNoExiste` que dejó quien aplicó la vista: en un enlace, el de un enlace sin
 * `n=` (`APLICAR_ENLACE`), que es lo que hacía la lista blanca de niveles escrita aquí antes de la
 * fase 3; en una vista guardada, el de aterrizaje, que es como la saneaba `sanearVista`. Acaba
 * igual que antes, solo que se decide cuando hay con qué decidirlo y no contra una lista que
 * había que tocar con cada nivel nuevo.
 *
 * Si la vista ya no está en ese nivel (se navegó, o se aplicó otra), no se toca nada. La selección
 * de un enlace se repuso con el nivel que traía (`parcheDeEnlace`): con él se corrige. Devuelve
 * el parche del store, y siempre deja `nivelPorConfirmar` en `null`.
 */
export function confirmarNivel(
  s: EstadoNivel,
  conocidos: ReadonlySet<string>,
  /**
   * El nivel con nombre que la jerarquía da a uno por su profundidad con el ámbito en la rama de la
   * raíz (`n=1` en España: sus comunidades; `n=2` en una comunidad: sus provincias;
   * `nivelBajoLaRaiz`), o `null`. Se mira PRIMERO: la escalera de España no tiene niveles servidos,
   * y una profundidad que la jerarquía conozca por los del mundo no sería la suya (fase 3, C5a).
   */
  alias: (nivel: string, drillPath: EstadoNivel["drillPath"]) => string | null = () => null,
): Pick<AppState, "nivelPorConfirmar"> & Partial<Pick<AppState, "nivel" | "seleccion">> {
  const pedido = s.nivelPorConfirmar;
  if (pedido === null || s.nivel !== pedido.nivel) return { nivelPorConfirmar: null };
  const otro = alias(pedido.nivel, s.drillPath);
  if ((otro === null || !conocidos.has(otro)) && conocidos.has(pedido.nivel)) return { nivelPorConfirmar: null };
  const nivel = otro !== null && conocidos.has(otro)
    ? (otro as Nivel)
    : nivelDeEnlace(pedido.siNoExiste, s.fuenteFronteras);
  const seleccion = s.seleccion && s.seleccion.nivel === pedido.nivel ? { ...s.seleccion, nivel } : s.seleccion;
  return { nivelPorConfirmar: null, nivel, seleccion };
}
