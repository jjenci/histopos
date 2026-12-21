// Tipos del store de UI/intención (zustand). El estado de servidor (geom/results)
// vive en React Query; los datos derivados, en lib/store/selectors.ts.

import type {
  Eleccion,
  Miembro,
  SelectionGroup,
  UbicacionFusionada,
  UbicacionReasignada,
  UbicacionVirtual,
} from "@/lib/types";
import type { ComparacionGuardada, Comparison } from "@/lib/core/compare";
import type { Tier, Vuelta } from "@/lib/core/eleccion";
import type { Clasificacion } from "@/lib/clasificacion";
import type { ClaseDato, ClasificacionDato } from "@/lib/core/clasesDato";
import type { Hierarchy } from "@/lib/core/hierarchy";
import type { BBox } from "@/lib/core/bbox";
import type { Representacion } from "@/lib/core/puntos";
import type { CapasBase } from "@/lib/map/capasBase";
import type { InspectorItem } from "@/lib/core/inspectorFields";
import type { CampoKey, Conflicto } from "@/lib/core/relaciones";
import type { VersionEscenario, VersionId } from "@/lib/core/escenario";
import type { AccionesEscenarioElectoral } from "@/lib/dominios/electoral/escenarioSlice";
import type { MedidaResultado } from "@/lib/dominios/electoral/resultado";
import type { MotivoReparto } from "@/lib/core/repartoEdicion";
import type { OrigenVista, VistaPaquete } from "@/lib/core/vistas";
import type { Formula } from "@/lib/core/formula";
import type { Tiempo } from "@/lib/core/tiempo";
import type { ContextoEje } from "@/lib/core/ejeTiempo";

// `QueryMetric` y `Lens` viven en el núcleo como uniones ABIERTAS (`lib/core/medida.ts`): el
// núcleo declara sus variantes y cada dominio añade las suyas con `declare module`. Se reexportan
// aquí para no cambiar a sus importadores.
//
// Enganche de las ampliaciones: este fichero reexporta los tipos de los ficheros de dominio que
// amplían las uniones. Es tipo puro (se borra al compilar, el bundle no los importa) y obliga a
// que toda compilación que vea `QueryMetric` o `Lens` por aquí cargue también sus variantes de
// dominio, aunque no parta del `tsconfig` entero. Va aquí y no en el núcleo, que no importa
// dominios; `store/types.ts` no es núcleo y es por donde los ve casi toda la app. Un fichero
// de dominio nuevo con `declare module "@/lib/core/medida"` se engancha aquí también (lo exige
// `lib/dominios/__tests__/unionesAbiertas.test.ts`).
import type { Lens, QueryMetric } from "@/lib/core/medida";
export type { Lens, QueryMetric };
export type { MedidaElectoral } from "@/lib/dominios/electoral/medidas";
export type { LenteElectoral } from "@/lib/dominios/electoral/lentes";
export type { LenteHistorica } from "@/lib/dominios/historico/lentes";
// Igual con la ampliación de `OperacionesDeDominio` (`lib/core/escenario.ts`): las operaciones
// de escenario del dominio electoral y el nombre de siempre de una versión mirando una elección.
export type { OpsElectorales, SimVersion } from "@/lib/dominios/electoral/opsEscenario";

/**
 * Qué EDICIÓN del dataset alimenta el dato. La clave es el `source_id` de siempre
 * (`raw.raw_sources`), no un identificador nuevo: ya viaja en los escenarios
 * guardados y en `/api/indicadores?fuente=`, así que no hay nada que migrar.
 */
export type Vintage =
  | { modo: "vigente" }
  | { modo: "fijado"; sourceId: string };

/**
 * Una fuente de la lista del dato activo (ver `lib/core/fuentes.ts`): un dataset en
 * su edición vigente, o una edición concreta (`sourceId`). Al menos uno de los dos.
 */
export type FuenteElegida = { dataset: string | null; sourceId?: string };

/**
 * EL DATO ACTIVO: qué se mide, con qué recorte, de qué dataset y de qué edición.
 *
 * Es QUÉ se representa por año y ubicación, ortogonal a `Lens` (CÓMO se pinta). Es dueño
 * de variante/periodo/dataset/vintage: la `QueryMetric` que guarda va SIN esos
 * campos y se los inyecta el resolvedor al construir el `IndicadorReq`.
 *
 * (Una `QueryMetric` guardada dentro de una query o de una métrica derivada SÍ
 * lleva los suyos: es un objeto autónomo que el usuario guardó tal cual. Esa es la
 * única excepción, y es deliberada.)
 */
export interface DatoActivo {
  /**
   * Qué se mide. `null` = SIN DATO: el mapa no pinta ninguna medida (el mapa político). El
   * resultado electoral entero es una medida más de su dominio (`{ kind: "resultado" }`), que
   * pintan sus lentes (`lib/core/datoActivo.ts`).
   */
  metrica: QueryMetric | null;
  /** Recorte no territorial (`fuente_serie.metadata`). `null` = lo resuelve el backend. */
  variante: Record<string, string> | null;
  /**
   * EXPRESIÓN pedida (`fuente_serie.dimensiones`, migración 084): qué moneda, a
   * qué precios, con qué año base, y si va per cápita. `null` = la que resuelva
   * el backend, que es lo que pasaba antes de que las dimensiones existieran.
   */
  dimensiones: Record<string, string> | null;
  /**
   * Periodo canónico ('2024', '2024-M12'). `null` = el más reciente con dato. Es el tiempo del dato
   * (la caché del periodo que se le pide): lo escribe el slice del tiempo (`setTiempo`) y las
   * cascadas del dato con el año de la cinta, nunca un componente (`lib/store/tiempo.ts`).
   */
  periodo: string | null;
  /** `indicadores.dataset.codigo` (agrupa ediciones). `null` = el de mayor prioridad. */
  dataset: string | null;
  vintage: Vintage;
  /**
   * Fuentes EXTRA, por orden de prioridad, detrás de la primaria (`dataset` +
   * `vintage`): cada territorio toma la primera que lo cubre. Ausente = una sola
   * fuente, exactamente como antes. Se lee y escribe con `fuentesDe`/`conFuentes`.
   */
  fuentesExtra?: FuenteElegida[];
  /** Color del gradiente cuando se pinta como coropleta. */
  color?: string;
}

// El dato activo de una aplicación recién abierta (`DATO_INICIAL`, sin dato) y la regla que casa
// el dato con la lente viven en el núcleo: `lib/core/datoActivo.ts`.

// ─── Motor de query ──────────────────────────────────────────────────────────
// Qué campo medir en cada territorio: `QueryMetric`, en `lib/core/medida.ts` (reexportada arriba).

/** `en`: el valor pertenece a un conjunto (una medida categórica; fase 6, H5). */
export type QueryOperator = "gt" | "gte" | "lt" | "lte" | "eq" | "neq" | "en";

export interface QueryCondition {
  metric: QueryMetric;
  operator: QueryOperator;
  /** Número para métricas cuantitativas; string para ganador; la lista de valores con `en`. */
  value: number | string | readonly string[];
}

/** Árbol de condiciones. El constructor UI genera `and`/`or` de `leaf`s y `not`s (Fase 2). */
export type QueryNode =
  | { kind: "leaf"; condition: QueryCondition }
  | { kind: "and";  children: QueryNode[] }
  | { kind: "or";   children: QueryNode[] }
  | { kind: "not";  child: QueryNode };

export interface QueryDef {
  id: string;
  label: string;
  /** Árbol de condiciones. */
  root: QueryNode;
  /**
   * El PERIODO al que se ancla la consulta (fase 5, P8a2, ELL-12): el de su dominio, como el periodo de
   * una métrica de indicador; en el electoral, la elección (`eleccion.id`). `null` = el de la vista (lo
   * activo), que es lo que ha valido siempre. Lo guardado antes (schema 20 y 21, consultas de la BD)
   * traía `eleccionId`, y se traduce aquí al leerlo (`leerQueryDef`, `workspaceSlice.ts`).
   */
  periodo: string | null;
  /** null = usa el nivel activo del store. */
  nivel: Nivel | null;
  /** Color hex para el resaltado en el mapa. */
  highlightColor: string;
  /** match: territorios coincidentes en highlightColor, resto gris.
   *  gradient: territorios coincidentes coloreados por intensidad de gradientMetric. */
  mode: "match" | "gradient";
  /** Solo relevante cuando mode==="gradient". null = usa participacion. */
  gradientMetric: QueryMetric | null;
}

export interface QuerySlice {
  savedQueries: QueryDef[];
  activeQueryId: string | null;
  createQuery: (partial?: Partial<Omit<QueryDef, "id">>) => string;
  deleteQuery: (id: string) => void;
  updateQuery: (id: string, patch: Partial<Omit<QueryDef, "id">>) => void;
  setActiveQuery: (id: string | null) => void;
}

/**
 * La CLAVE de un nivel territorial: un dato, no una lista cerrada (generalización, fase 3, C2a).
 * Es lo que nombra un nivel de la jerarquía cargada (`useHierarchy`): la profundidad declarada en
 * una cartografía, como texto (la que sirve `/api/ubicaciones`), o el nombre de siempre de un
 * nivel que todavía no se ha migrado: el nivel del dato con que `/api/ubicaciones` sirve los países y la
 * escalera de la raíz (`jerarquiaDeUbicaciones`, fase 3, C9b), los dos de compatibilidad de
 * `lib/core/hierarchy.ts`, y los que el cliente compone encima (las divisiones de un país del mundo,
 * por su profundidad, `conNivelesServidos`; las circunscripciones de una elección de fuera,
 * `conCircunscripciones`).
 *
 * Un nivel nuevo de la BD se nombra sin tocar este tipo, la URL ni el escenario. La FORMA de la
 * clave la dice `esClaveNivel` (`lib/core/clave.ts`); que exista, la jerarquía cargada, y lo que
 * llega de fuera antes que ella (un enlace) se confirma al llegar (`confirmarNivel`,
 * `lib/vista/urlVista.ts`).
 */
export type Nivel = string;

/** Un nivel llegado de fuera, por confirmar contra la jerarquía cargada (`ViewSlice.nivelPorConfirmar`). */
export interface NivelPorConfirmar {
  nivel: Nivel;
  /** Con qué nivel se abre la vista si la jerarquía no conoce `nivel`. */
  siNoExiste: Nivel;
}

/** Un paso del camino de drill: la unidad pulsada (su nivel + código oficial). */
export type DrillStep = { nivel: string; codigo: string };

// ─── Versiones (Real + N escenarios con estado independiente) ─────────────────
// La versión del escenario es del núcleo (`VersionEscenario`, `lib/core/escenario.ts`, E18);
// lo electoral va en sus operaciones (`ops.electoral`), y se guarda igual que en memoria
// (`WorkspacePayload.simulaciones`, schema 21).
export type { AlcanceEscenario, BaseEscenario, VersionEscenario, VersionId } from "@/lib/core/escenario";

/** Eje de exploración: lens, nivel territorial, drill-down y hover (el tiempo, en `TiempoSlice`). */
export interface ViewSlice {
  lens: Lens;
  /**
   * El arranque todavía no ha decidido la vista definitiva (rehidratación del
   * navegador + vista que traiga la URL). Efímero: no se persiste ni viaja en el
   * escenario. Lo consume `useTerritoryData` para no pedir datos de un dominio que
   * está a punto de dejar de ser el activo.
   */
  vistaUrlPendiente: boolean;
  /** Lo llama `useVistaUrl` cuando la vista de arranque ya está aplicada. */
  marcarVistaUrlAplicada: () => void;
  /**
   * El año al que la vista mira AHORA (periodo del dato, año de la elección o año de
   * `asOf`; ver `anioDelCursor`), o `null` si no se puede decir. Lo consumen las
   * reasignaciones con rango de fechas para saber cuáles rigen. Efímero: no se
   * persiste ni viaja en el escenario, porque es derivado de lo que se esté pintando.
   * Lo empuja `useSincronizarAnioVigente` (montado una vez en el Workbench).
   */
  anioVigente: number | null;
  /** No-op si el año no cambia (el hook lo llama en cada render que pueda variarlo). */
  setAnioVigente: (anio: number | null) => void;
  /** Autocompletar de abajo a arriba: una ubicación sin dato propio a este nivel lo
   *  recibe agregado de sus ubicaciones inferiores, marcado como reconstruido (ver
   *  `lib/core/procedencia.ts`). Activo por defecto. */
  autocompletar: boolean;
  nivel: Nivel;
  /**
   * El nivel que trajo una vista de fuera (un enlace, un escenario, una vista guardada o de
   * fábrica), mientras la jerarquía cargada no lo confirma, y con qué nivel se abre si no lo
   * conoce. De lo que llega de fuera solo se puede mirar la forma (un enlace se lee antes de que
   * llegue la jerarquía); lo pone `aplicarWorkspace` y lo resuelve `ConfirmarNivel` con
   * `confirmarNivel` (`lib/vista/urlVista.ts`) en cuanto hay jerarquía, o si su carga falla.
   * `null` = nada por confirmar. Efímero: no se persiste ni viaja en el escenario.
   */
  nivelPorConfirmar: NivelPorConfirmar | null;
  /** Camino de drill genérico (raíz→padre actual): los ancestros en los que se ha
   *  entrado, dirigido por la jerarquía del grafo en vez de por campos fijos por
   *  nivel. Cada paso es la unidad pulsada y su nivel. Vacío en la vista por defecto.
   *  Los ancestros concretos (CCAA/provincia activas) se leen con `selectAncestor`. */
  drillPath: DrillStep[];
  /** Resolver de jerarquía (niveles + aristas del grafo). Runtime, no persistido;
   *  lo inyecta el shell cuando la jerarquía carga (`setHierarchy`). Permite que
   *  drillDown/drillUp decidan el nivel inferior/superior sin escalera hardcodeada. */
  hierarchy: Hierarchy;
  hoveredCodigo: string | null;
  /** Frontera de detalle: niveles MIXTOS sobre la vista de toda España (sin ancestros
   *  de drill), en el nivel base actual (provincia o ccaa). `expandidas` = unidades
   *  base mostradas como sus hijos (provincia→municipios, ccaa→provincias);
   *  `colapsadas` = unidades del nivel PADRE (codigo oficial, sin prefijo) mostradas
   *  como un único polígono agregado (solo en base provincia → CCAA). Describen SIEMPRE
   *  el nivel que se está mirando: al navegar se guardan con su nivel y se recupera la
   *  del nivel al que se entra (`fronteraPorNivel`). */
  expandidas: string[];
  colapsadas: string[];
  /** La frontera de detalle de cada nivel por el que se ha pasado. Es memoria de
   *  navegación, no estado compartible: no viaja ni en el enlace ni en el escenario,
   *  que llevan la del nivel de la vista y nada más. */
  fronteraPorNivel: Record<string, { expandidas: string[]; colapsadas: string[] }>;
  /** Recorte del viewport [oeste, sur, este, norte] (redondeado a rejilla) para la banda
   *  de secciones censales: cuando es != null, la navegación por zoom está en el nivel
   *  más bajo y las secciones del rectángulo se cargan/pintan (solo lo visible). null en el
   *  resto de bandas. Se limpia al navegar y con `resetFrontera`. */
  viewportBbox: BBox | null;
  /** Modo libre (paso 4, opción C): cuando está activo y hay grupos de selección, el
   *  mapa muestra SOLO las provincias de esos grupos (ámbitos virtuales yuxtapuestos,
   *  huecos permitidos), en vez de toda España. Solo opera a nivel provincia. */
  modoLibre: boolean;
  /** Modo típico de navegación: al ampliar el mapa se baja en la jerarquía (más
   *  detalle) y al reducir se sube (menos detalle). Interruptor encendido por
   *  defecto; apagarlo restablece el drill manual (breadcrumb/NivelSelector/Alt+clic)
   *  y el reencuadre automático de la cámara. Runtime (no persistido). */
  navegacionZoom: boolean;
  /** Si los grupos de ubicaciones se pintan o no sobre el mapa. Apagarlo NO toca los
   *  grupos (siguen existiendo, y el Inspector/panel siguen dándoles dato): solo deja
   *  de dibujarlos, para ver el coloreado del dato sin nada encima. */
  gruposVisibles: boolean;
  /** Si el mapa dibuja, con trazo grueso, las fronteras del NIVEL SUPERIOR al que se ve
   *  (comunidades sobre la vista de provincias, provincias sobre la de municipios…) en
   *  su versión EFECTIVA, que sigue a las reasignaciones del escenario. Encendido por
   *  defecto. Es mueble, no pregunta: preferencia del navegador, ni viaja en el
   *  escenario ni en la URL. */
  fronterasSuperiores: boolean;
  /** Cómo se dibuja un grupo: `relleno` = color de fondo translúcido en cada unidad
   *  (por defecto); `frontera` = sin fondo, solo el perímetro COMPARTIDO del grupo
   *  (sin divisiones interiores) en el color del grupo remarcado. */
  gruposEstilo: GruposEstilo;
  /** Si las ubicaciones fusionadas se aplican o no sobre el mapa. Apagarlo NO deshace
   *  ninguna fusión: devuelve temporalmente sus miembros al mapa para poder mirarlos
   *  por separado. Gemelo de `gruposVisibles`; preferencia del navegador. */
  fusionesVisibles: boolean;
  /** Ficha de información al pasar el cursor por una ubicación del mapa (hover):
   *  se abre compacta siguiendo al cursor y se FIJA si el cursor se mantiene
   *  quieto sobre la misma ubicación. Interruptor encendido por defecto; runtime
   *  (no persistido), como `navegacionZoom`. */
  fichaHover: boolean;
  /**
   * CÓMO se dibuja el mapa: territorios como áreas (`areas`, por defecto) o
   * asentamientos como puntos (`puntos`). Es ortogonal al modo de color: los puntos se
   * colorean con el mismo dato que pintaría las áreas, propio del asentamiento si lo
   * tiene o heredado del territorio que lo contiene (ver `lib/core/puntos.ts`).
   *
   * Es PREGUNTA, no mueble: el mismo enlace por áreas o por puntos enseña dos mapas.
   * Viaja en la URL (`rp=`) y en el escenario (schema 12).
   */
  representacion: Representacion;
  /** Con `representacion = puntos`: si se dibujan además las líneas de frontera, sin
   *  relleno, como referencia. Por defecto sí. Viaja con la representación. */
  fronterasVisibles: boolean;
  /**
   * Qué se ve del MAPA BASE además de la geografía: fronteras y nombres de países,
   * ciudades, carreteras (`lib/map/capasBase.ts`). Dos selecciones: `mapaBase` para el
   * mapa de hoy (por defecto todo, «actual») y `mapaBaseHist` para la cartografía
   * histórica (por defecto nada, «solo geográfico»: las autovías de hoy en 1914 son
   * anacrónicas). La vigente la da `capasBaseVigentes`; `setCapasBase` escribe en ella,
   * así cada cartografía recuerda la suya. Preferencia del navegador: no viaja en la URL
   * ni en el escenario.
   */
  mapaBase: CapasBase;
  mapaBaseHist: CapasBase;
  /**
   * Fuente de las FRONTERAS que dibuja el mapa (`world.source.source_id`), no del
   * dato que las colorea —eso es `dato`—. `null` = la fuente por defecto del nivel,
   * que resuelve el servidor.
   *
   * Solo el nivel país es multi-fuente hoy: geoBoundaries CGAZ (clipado, 198 países)
   * y Natural Earth (238, incluye entidades sin ISO). No es una preferencia de
   * dibujo como `gruposVisibles`: cambia QUÉ territorios existen en el mapa, así que
   * viaja en el enlace compartido y en el escenario guardado.
   */
  fuenteFronteras: string | null;
  /**
   * La segunda opinión: otra fuente histórica dibujada en contornos punteados sobre la
   * principal, en el mismo año, para ver en qué discrepan. Solo existe con un mapa
   * histórico (`segundaOpinionValida`). Es pregunta: viaja en el enlace (`fr2=`) y en el
   * escenario (schema 19).
   */
  segundaOpinion: string | null;
  /**
   * EL EJE DE COMPARACIÓN (D6, Bloque 3): `null` = sin comparación. La A es implícita
   * —la coordenada activa que ya describen `eleccionId`/`dato.periodo`/
   * `activeVersionId`/`drillPath`—; aquí va solo la B y el modo. Un único eje a la
   * vez. Es PREGUNTA, no mueble: viaja en el enlace y en el escenario (schema 8).
   */
  comparacion: Comparison | null;
  setLens: (lens: Lens) => void;
  setAutocompletar: (v: boolean) => void;
  setHovered: (codigo: string | null) => void;
  /** Inyecta el resolver de jerarquía (lo llama el shell al cargar la jerarquía, `useHierarchy`). */
  setHierarchy: (hierarchy: Hierarchy) => void;
  /** Baja un nivel sobre el `codigo` pulsado: ccaa→provincia (sus provincias) o
   *  provincia→municipio. Acepta el código de la unidad (una comunidad, por su clave `id:N`) o el
   *  de su agregado (`AGG:<nivel>:<codigo>`). */
  drillDown: (codigo: string) => void;
  /** Sube un nivel: municipio→provincia, provincia→ccaa (toda España por CCAA). */
  drillUp: () => void;
  /** Salta a ver CUALQUIER nivel inferior dentro del ámbito actual sin pasos
   *  intermedios (p. ej. desde España ver municipios, o desde una CCAA ver sus
   *  municipios). Fija `nivel` y recorta `drillPath` a los ancestros estrictamente
   *  por encima del nivel objetivo (el más profundo que sobrevive define el ámbito). */
  verNivel: (nivel: Nivel) => void;
  /** Suelta el foco puntual (hover y selección) SIN tocar la vista, para que el Inspector
   *  caiga en la ubicación por defecto del nivel mayor que se observa (ámbito del drill o
   *  raíz). Si esa vista no tiene ubicación por defecto (nivel "Países"), conserva la
   *  última clicada. Lo dispara un clic en el mapa fuera de cualquier unidad (mar/fondo). */
  soltarFoco: () => void;
  /** Frontera de detalle: alterna una provincia entre su polígono y sus municipios. */
  toggleExpandida: (provinciaCodigo: string) => void;
  /** Frontera de detalle: alterna una CCAA entre sus provincias y un polígono único. */
  toggleColapsada: (ccaaCodigo: string) => void;
  /** Reemplaza la frontera completa (p. ej. al aplicar una vista de detalle guardada). */
  setFrontera: (expandidas: string[], colapsadas: string[]) => void;
  /** Fija el bbox del viewport para la banda de secciones (null = fuera de esa banda). */
  setViewportBbox: (bbox: BBox | null) => void;
  /** Vacía la frontera (vuelve a toda España homogénea a nivel provincia). */
  resetFrontera: () => void;
  /** Activa/desactiva el modo libre (aislar los grupos de selección en el mapa). */
  setModoLibre: (on: boolean) => void;
  /** Activa/desactiva el modo típico de navegación por zoom. */
  setNavegacionZoom: (on: boolean) => void;
  /** Muestra u oculta los grupos sobre el mapa (sin borrarlos). */
  setGruposVisibles: (on: boolean) => void;
  setFronterasSuperiores: (on: boolean) => void;
  /** Elige cómo se dibuja un grupo: relleno de fondo o frontera compartida. */
  setGruposEstilo: (estilo: GruposEstilo) => void;
  setFusionesVisibles: (on: boolean) => void;
  /** Activa/desactiva la ficha de información al pasar el cursor por el mapa. */
  setFichaHover: (on: boolean) => void;
  /** Dibuja el mapa por áreas o por asentamientos (puntos). */
  setRepresentacion: (r: Representacion) => void;
  /** En el mapa de puntos: muestra u oculta las líneas de frontera. */
  setFronterasVisibles: (on: boolean) => void;
  /** Cambia lo que se ve del mapa base en la selección vigente (la del presente o la
   *  de la cartografía histórica, según `fuenteFronteras`). */
  setCapasBase: (patch: Partial<CapasBase>) => void;
  /** Elige con qué fuente se dibujan las fronteras (`null` = la de defecto del nivel). */
  setFuenteFronteras: (sourceId: string | null) => void;
  /** Elige la segunda opinión (`null` = ninguna); si no vale para el mapa, queda en `null`. */
  setSegundaOpinion: (sourceId: string | null) => void;
  /** Fija (o sustituye) el eje de comparación. Solo hay uno: el nuevo desplaza al anterior. */
  setComparacion: (c: Comparison | null) => void;
  quitarComparacion: () => void;
}

/**
 * Un cambio del tiempo de la vista: lo que hizo el usuario. `setTiempo` es su único escritor
 * (`lib/store/tiempoSlice.ts`).
 */
export type CambioTiempo =
  /** La cinta lleva el cursor a un año (con el contexto del eje que se ve: `aplicarAnio`). */
  | { tipo: "cinta"; anio: number; ctx: ContextoEje }
  /**
   * Una elección concreta: con `anio`, la de un punto de la cinta (un año puede tener dos; el
   * cursor se queda en él y el mapa con año se pone en él si `mapaConTiempo`); sin `anio`, la
   * del selector de la ficha o un punto de una Serie (el cursor lo deriva la elección).
   */
  | { tipo: "eleccion"; id: string; anio?: number; mapaConTiempo?: boolean }
  /** Una hermana de la cinta (otra jurisdicción del mismo país), en su año (`elegirEleccion`). */
  | { tipo: "hermana"; eleccion: Eleccion; anio: number; mapaConTiempo: boolean }
  /** La parte del tiempo de `elegirEleccion`: esta elección, y nada pendiente que la cambie. */
  | { tipo: "elegida"; id: string }
  /** El periodo del dato elegido a mano (el Gestor, la ficha «Tiempo», un punto de una Serie). */
  | { tipo: "periodo"; periodo: string | null }
  /** El año que enseña la cinta (solo `useLineaTemporalUnica`). */
  | { tipo: "visto"; anio: number }
  /** El cambio de mapa pendiente ya se ha llevado a su año (solo `useLineaTemporalUnica`). */
  | { tipo: "pendienteResuelto" };

/**
 * EL TIEMPO DE LA VISTA (generalización, fase 4, D8): un único escritor, `setTiempo`. Qué es cada
 * campo y por qué los que no son `tiempo` siguen existiendo, en `lib/store/tiempo.ts`.
 */
export interface TiempoSlice {
  /**
   * Dónde dejó el usuario la cinta: un año, o sin año (`TIEMPO_ULTIMO`) = el que derive la vista
   * (la elección, el periodo del dato, la fecha del mapa). Desempata lo que esas cachés no
   * distinguen —2020 y 2021 son la misma legislatura, la misma elección— para que el cursor se
   * quede donde se soltó, y con la lente «Gobierno» (sin dato) es el tiempo entero. Lo pone sin
   * año elegir una elección. Viaja en el enlace (`ae=`) y en el escenario
   * (`vista.anioEje`, su año: el schema no cambia). No se persiste en el navegador.
   */
  tiempo: Tiempo;
  /** `tiempo.anio`, derivado (lo leen el mapa y la lente «Gobierno»). */
  anioEje: number | null;
  /**
   * La elección EN VIGOR para el módulo electoral: una caché del tiempo, que se deriva de la cinta
   * cuando se mira una elección (`aplicarAnio`) y se queda como estaba mientras se mira otra cosa.
   */
  eleccionId: string;
  /**
   * EL AÑO DEL MAPA (Bloque 4). `null` = hoy, que es lo que dibujan CGAZ y Natural Earth. Solo lo
   * usa un mapa con año (las fronteras históricas; los asentamientos).
   *
   * Es una caché del tiempo como el periodo del dato, y la diferencia importa: `periodo` es el año
   * del DATO —existe solo si hay indicador activo y solo toma los años que ese indicador
   * publica—, mientras que `asOf` es el año del MAPA —se puede mirar el mundo de 1700 sin pintar
   * nada encima, y OHM tiene años que ningún indicador alcanza—. Se mueven juntos cuando pueden:
   * la cinta fija `asOf` y arrastra `periodo` si el indicador activo publica ese año. Es PREGUNTA,
   * no mueble: viaja en el enlace (`as=`) y en el escenario (schema 9).
   */
  asOf: string | null;
  /**
   * EL AÑO QUE ENSEÑA LA CINTA ahora mismo, sea cual sea la caché de la que sale
   * (`anioDelCursor`). Al pasar de un mapa a otro, el que entra se pone en este año en vez de en
   * el suyo. Lo apunta `useLineaTemporalUnica`: el año enseñado sale de datos que llegan tarde
   * (el periodo servido de «lo último», las elecciones del eje), que el store no tiene. Efímero.
   */
  anioVisto: number | null;
  /**
   * Un cambio de mapa que el store no puede resolver solo: volver a lo electoral
   * (desde un indicador o desde un mapa con año) en este año necesita la lista de
   * elecciones para saber cuál estaba en vigor. Lo ponen las acciones del usuario
   * —nunca un enlace ni un escenario, que traen su propio año— y lo consume
   * `useLineaTemporalUnica` llevando la cinta a ese año. Efímero, como `anioVisto`.
   */
  anioPendiente: number | null;
  /** EL ÚNICO ESCRITOR del tiempo de la vista (`CambioTiempo`). */
  setTiempo: (cambio: CambioTiempo) => void;
}

/** Cómo se dibuja un grupo de ubicaciones sobre el mapa. */
export type GruposEstilo = "relleno" | "frontera";

/** Selección persistente (click) + N grupos de selección para comparación. */
export interface SelectionSlice {
  /** LA SELECCIÓN, con su nivel: es lo que sobrevive a cambiar de nivel. */
  seleccion: Miembro | null;
  /** Espejo plano de `seleccion`: el código con el que se dibuja en el nivel ACTUAL, o
   *  `null` si aquí no se dibuja. Lo leen el filtro del mapa y los paneles, que
   *  comparan contra `clave` y no saben de niveles. Se deriva, no se fija. */
  selectedCodigo: string | null;
  selectionGroups: SelectionGroup[];
  activeGroupId: string | null;
  select: (codigo: string | null) => void;
  /** Selecciona un miembro concreto (nivel + código), se esté mirando el nivel que sea.
   *  Si aquí no se dibuja, `selectedCodigo` queda en `null`: no resalta otra cosa. */
  seleccionarMiembro: (miembro: { nivel: string; codigo: string }) => void;
  createGroup: (label?: string) => string;
  deleteGroup: (id: string) => void;
  renameGroup: (id: string, label: string) => void;
  setActiveGroup: (id: string | null) => void;
  /** Ctrl+RC: añade/quita del grupo activo. Si no hay grupo activo, crea uno. */
  toggleInActiveGroup: (codigo: string) => void;
  /** Añade/quita un código en un grupo CONCRETO (× de la lista de miembros). No crea grupos. */
  toggleInGroup: (groupId: string, codigo: string) => void;
  /** Quita un miembro concreto (nivel + código), se esté mirando el nivel que sea. */
  quitarMiembroDeGrupo: (groupId: string, miembro: { nivel: string; codigo: string }) => void;
  /**
   * Cómo obtiene sus escaños el agregado de un grupo: `suma` conserva los ya repartidos
   * por circunscripción (preserva la Σ); `distrito_unico` re-reparte el voto combinado
   * como una sola circunscripción (what-if, no preserva la Σ). Vive en el store —y no en
   * el panel— porque el agregado se pinta en el Inspector y el conmutador en Grupos.
   */
  grupoReparto: "suma" | "distrito_unico";
  setGrupoReparto: (m: "suma" | "distrito_unico") => void;
  clearGroup: (id: string) => void;
  /**
   * Recrea un grupo completo (p. ej. al cargar uno guardado en BD). Devuelve su id.
   *
   * Acepta las dos formas: `miembros` si quien llama ya sabe el nivel de cada uno, y
   * `codigos` a secas para lo guardado antes de este bloque, que se interpreta contra
   * `nivel` (o `provincia`, el defecto histórico de `readAmbitoPayload`).
   */
  restoreGroup: (g: {
    label: string;
    color: string;
    codigos?: string[];
    miembros?: Miembro[];
    nivel?: string;
  }) => string;
}

/**
 * Ubicaciones fusionadas del usuario. Una fusión SUSTITUYE a sus miembros en el mapa y
 * pasa a ser una ubicación más (código propio, ficha, desglose, fila en Tabla/Series).
 * Es estado de ANÁLISIS: viaja en el escenario y se conserva en el navegador.
 */
export interface FusionSlice {
  fusiones: UbicacionFusionada[];
  /** Crea una fusión con los códigos dados. Devuelve su id, o null si no cabe/está vacía. */
  crearFusion: (f: {
    nivel: string;
    codigos: string[];
    label?: string;
    color?: string;
  }) => string | null;
  /** Deshace la fusión: sus miembros vuelven al mapa. */
  borrarFusion: (id: string) => void;
  renombrarFusion: (id: string, label: string) => void;
  setColorFusion: (id: string, color: string) => void;
  /** Saca una ubicación de la fusión; si queda con menos de dos miembros, se deshace. */
  quitarDeFusion: (id: string, codigo: string) => void;
}

/**
 * Ubicaciones reasignadas y unidades virtuales («en ESTE escenario, Burgos pertenece
 * a La Rioja»). Como las fusiones, es estado de ANÁLISIS: viaja en el escenario y se
 * conserva en el navegador. Solo guarda la intención; la validación semántica (nivel
 * del padre, ciclos) es del núcleo puro `lib/core/reasignacion.ts`.
 */
export interface ReasignacionSlice {
  reasignaciones: UbicacionReasignada[];
  virtuales: UbicacionVirtual[];
  /**
   * Mueve `hijo` bajo `padre` (con rango de años opcional). Devuelve su id, o null si
   * hay tope, es un duplicado, las fechas son inválidas (`desde >= hasta`) o el rango
   * se solapa con otro movimiento del MISMO hijo (rangos disjuntos sí valen).
   */
  crearReasignacion: (r: Omit<UbicacionReasignada, "id">) => string | null;
  /** Deshace el movimiento: el hijo vuelve a su padre base. */
  borrarReasignacion: (id: string) => void;
  /** Cambia el rango de años; rechaza (sin tocar nada) `desde >= hasta` o un solape. */
  setRangoReasignacion: (id: string, desde: number | null, hasta: number | null) => void;
  /** Crea una unidad virtual. Devuelve su id, o null si no caben más. */
  crearVirtual: (v: Omit<UbicacionVirtual, "id" | "color"> & { color?: string }) => string | null;
  renombrarVirtual: (id: string, label: string) => void;
  /**
   * Borra la virtual EN CASCADA: desaparecen las reasignaciones que colgaban de ella
   * (sus hijos vuelven a casa) y las virtuales que colgaban de ella.
   */
  borrarVirtual: (id: string) => void;
  /**
   * Cambia de padre la virtual `id` (`null` = sin padre, solo para el nivel más alto).
   * Mover una virtual es esto y nada más: no hay reasignación con hijo `VIR:`, y no lleva
   * fechas (su vigencia la dan sus hijos). Devuelve false —sin escribir nada— si no
   * existe, si ya cuelga de `padre` o si `padre` es ella misma o una descendiente suya
   * (ciclo). El nivel y la rama del padre los valida la UI con `validarMoverVirtual`.
   */
  moverVirtual: (id: string, padre: Miembro | null) => boolean;
  /**
   * Crea una unidad virtual de nivel `nivel` (colgada de `padre`; `null` en el nivel más
   * alto) y mete en ella cada uno de `hijos`, todo en UNA escritura: los reales con una
   * reasignación cada uno (todas con el mismo tramo de años) y los virtuales (`VIR:x`,
   * anidadas) recolgándolos (`padre` = la nueva; sin fechas). Devuelve el id de la
   * virtual, o null —sin escribir nada— si no caben la virtual o sus reasignaciones, si
   * las fechas no valen, si los hijos no son de un solo nivel o se repiten, si una hija
   * virtual no existe o es de otro nivel, si `padre` cuelga de una de las hijas (ciclo)
   * o si algún hijo real ya tiene un movimiento que se solapa con ese tramo.
   */
  crearVirtualConHijos: (v: {
    nivel: string;
    label: string;
    padre: Miembro | null;
    hijos: Miembro[];
    desde?: number | null;
    hasta?: number | null;
  }) => string | null;
  /**
   * «Independizar»: crea la virtual intermedia (de nivel `nivelIntermedio`, con padre
   * `abuelo`) y la reasignación `hijo` → virtual en una sola escritura. Devuelve el id
   * de la virtual, o null si no cabe.
   */
  independizar: (hijo: Miembro, abuelo: Miembro | null, nivelIntermedio: string, label: string) => string | null;
}

export type Theme = "dark" | "light";

/** Chrome fijo: tema y onboarding. */
export interface UiSlice {
  /** Tema activo (dark-first). Se refleja en la clase `.dark` de <html>. */
  theme: Theme;
  /** Recoge el tema guardado (`datamaps-theme`) tras hidratar; no toca <html>. */
  sincronizarTema: () => void;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  /** Si el usuario ya cerró el panel de bienvenida (persistido). */
  onboardingDismissed: boolean;
  dismissOnboarding: () => void;
  /** Reabre el panel de bienvenida desde la ayuda. */
  showOnboarding: () => void;
  /**
   * En móvil la leyenda no flota sobre el mapa: la BottomBar la pliega y, al tocarla, se
   * despliega como hoja sobre el lienzo (§8). Efímero: no se persiste.
   */
  leyendaMovilAbierta: boolean;
  setLeyendaMovilAbierta: (abierta: boolean) => void;
}

/**
 * Versiones de datos: Real + N escenarios con estado independiente cada uno. Lo general; las
 * acciones de las operaciones de cada dominio van en el suyo (`AccionesEscenarioElectoral`).
 */
export interface VersionsSlice {
  simVersions: VersionEscenario[];
  activeVersionId: VersionId;
  /** Escenario GLOBAL activo (se aplica a todas las elecciones, bajo el local). null =
   *  ninguno. Efímero como el resto de escenarios (no se persiste en localStorage). */
  activeGlobalVersionId: string | null;

  createVersion: (label?: string) => string;
  /** Crea un escenario GLOBAL (ambito="global") y lo deja activo. Devuelve su id. */
  createGlobalVersion: (label?: string) => string;
  /** Fija (o desactiva con null) el escenario global activo. */
  setActiveGlobalVersion: (id: string | null) => void;
  duplicateVersion: (fromId: VersionId, label?: string) => string;
  /** Crea un escenario DERIVADO (base = fromId) con lo propio vacío (cada dominio dice qué hereda). */
  deriveVersion: (fromId: VersionId, label?: string) => string;
  deleteVersion: (id: string) => void;
  renameVersion: (id: string, label: string) => void;
  setActiveVersion: (id: VersionId) => void;

  // ── Relaciones entre campos (ver `lib/core/relaciones.ts`) ─────────────────
  /**
   * Edita un campo de una ubicación y propaga el cambio a sus campos dependientes
   * según las relaciones y los campos fijados. Opera sobre la versión ACTIVA y, si
   * es «Real», crea una simulación al vuelo (editar es simular).
   *
   * `valores` son los valores OBSERVADOS del territorio, indexados por `CampoKey`:
   * los aporta el llamante, que es quien tiene los items ya resueltos. Devuelve los
   * conflictos para que la UI avise (p. ej. estar todo fijado).
   */
  setCampo: (
    codigo: string,
    campo: CampoKey,
    valor: number,
    valores: Record<CampoKey, number>,
    /** Campos cuya serie no permite obras derivadas (Bloque 5): el solver no despeja con ellos. */
    noDerivables?: ReadonlySet<CampoKey>,
    /**
     * Periodo que se estaba mirando al editar: la edición vale SOLO para él
     * (`pib@2015`). Sin periodo, vale para todos (forma histórica). Ver
     * `lib/core/overrides.ts`.
     */
    periodo?: string | null,
  ) => Conflicto[];
  /**
   * Edita el número de un AGREGADO (grupo, fusión, total del ámbito) repartiendo el
   * cambio entre sus miembros con dato, de forma que el agregado recompuesto dé
   * exactamente `valor` (ver `lib/core/repartoEdicion.ts`). Cada miembro pasa por el
   * solver con sus propios `valores`. `motivo` explica por qué NO se escribió nada.
   */
  setCampoAgregado: (args: {
    campo: CampoKey;
    valor: number;
    /** Valor actual del agregado (el que enseñaba la celda). */
    valorActual: number | null;
    periodo: string | null;
    miembros: Array<{
      codigo: string;
      valores: Record<CampoKey, number>;
      noDerivables?: ReadonlySet<CampoKey>;
      /** `false` si el miembro es a su vez un agregado (no tiene override propio). */
      directo: boolean;
    }>;
  }) => { conflictos: Conflicto[]; motivo?: MotivoReparto };
  /** Fija/suelta un campo como principal (crea simulación si se está en «Real»). */
  toggleFijado: (campo: CampoKey) => void;
  /** Quita overrides de campo y fijados de una versión (toda ella o una ubicación). */
  resetCampos: (versionId: string, codigo?: string) => void;
}

/** Clasificaciones de partidos en grupos/bloques (sistema · usuario · pactómetro). */
export interface ClassificationSlice {
  clasificaciones: Clasificacion[];
  activeClasificacionId: string | null;
  setActiveClasificacion: (id: string | null) => void;
  /** Reemplaza la clasificación del sistema (p. ej. con la versión de BD). */
  replaceSistema: (clasif: Clasificacion) => void;
  /** Crea una clasificación vacía (editable) y la deja activa. Devuelve su id. */
  createClasificacion: (label?: string) => string;
  /** Duplica otra (p. ej. la del sistema) como editable del usuario. Devuelve su id. */
  duplicateClasificacion: (fromId: string, label?: string) => string;
  deleteClasificacion: (id: string) => void;
  renameClasificacion: (id: string, label: string) => void;
  addGrupo: (clasifId: string, label: string, color: string) => string;
  removeGrupo: (clasifId: string, grupoId: string) => void;
  updateGrupo: (clasifId: string, grupoId: string, patch: { label?: string; color?: string }) => void;
  /** Asigna una sigla a un grupo (la quita antes de cualquier otro grupo). */
  asignarSigla: (clasifId: string, grupoId: string, sigla: string) => void;
  quitarSigla: (clasifId: string, sigla: string) => void;
  /** Reemplaza por completo las siglas de un grupo (p. ej. el pacto del pactómetro). */
  setGrupoSiglas: (clasifId: string, grupoId: string, siglas: string[]) => void;
}

/**
 * Clases de valor de un indicador: el «Clasificar» del dominio de datos. Cada
 * clasificación va pegada a la clave de un indicador; el mapa aplica la activa solo
 * si es la del dato que se mira. Ver `lib/core/clasesDato.ts`.
 */
export interface ClasesDatoSlice {
  clasificacionesDato: ClasificacionDato[];
  /** La que pinta el mapa (si es del dato activo); `null` = coropleta continua. */
  clasificacionDatoActivaId: string | null;
  setClasificacionDatoActiva: (id: string | null) => void;
  /** Crea una clasificación para `clave` (con `clases` o tres vacías) y la activa. Devuelve su id. */
  createClasificacionDato: (clave: string, label?: string, clases?: ClaseDato[]) => string;
  deleteClasificacionDato: (id: string) => void;
  renameClasificacionDato: (id: string, label: string) => void;
  /** Reemplaza todas las clases (p. ej. al generarlas por cuantiles). */
  setClasesDato: (id: string, clases: ClaseDato[]) => void;
  /** Añade una clase abierta por arriba y cierra la que lo estaba. Devuelve su id. */
  addClaseDato: (id: string) => string;
  removeClaseDato: (id: string, claseId: string) => void;
  updateClaseDato: (id: string, claseId: string, patch: Partial<Omit<ClaseDato, "id">>) => void;
}

/** El catálogo de fórmulas del workspace (tarea 10). Ver `formulasSlice.ts`. */
export interface FormulasSlice {
  formulas: Formula[];
  /**
   * Añade o reemplaza (por id) una fórmula, saneada, y la propaga al dato y a la
   * selección que la usen. `false` si no es válida o ya no caben más.
   */
  guardarFormula: (f: Formula) => boolean;
  /** La quita del catálogo; un dato que la pinte conserva su copia. */
  borrarFormula: (id: string) => void;
}

// ─── Escenario-workspace ───────────────────────────────────────

/**
 * Snapshot versionable del workspace completo (analysis.escenario_version.payload):
 * TODO el análisis — vista, grupos de ubicaciones, grupos de datos (consultas),
 * clasificaciones propias y simulaciones — copiado POR VALOR (autocontenido).
 * Toda sección es opcional: al aplicar, solo se toca lo presente (salvo lo que se dice
 * en cada campo).
 */
export interface WorkspacePayload {
  /**
   * La versión del payload (`SCHEMA_WORKSPACE`, `workspaceSlice.ts`). Se escribe la 22 y se
   * aplican la 22, la 21 y la 20 (estas dos, traducidas); lo guardado con otra se rechaza con un
   * aviso, sin traducir (generalización, fase 2, E19).
   *
   * 20 = las simulaciones en la forma del núcleo (`VersionEscenario`, con lo de cada dominio en
   * `ops`) y `metrica: null` = sin dato. Las claves de `simulaciones[].indicadores[codigo]`
   * admiten `cod@periodo` (edición de un solo periodo) junto a la pelada `cod` (todos los
   * periodos), y cada `derivados[codigo][]` puede llevar `periodo`.
   * 21 (fase 3, C2a) = los niveles (`vista.nivel`, `drillPath`, miembros) son claves de dato
   * (`Nivel`), no una lista cerrada. La forma es la de la 20 y sus niveles son claves que la 21
   * entiende, así que la 20 se lee como 21. Cuando un nivel se migre a su clave nueva, lo
   * guardado con la vieja lo descarta `reconciliarVista` con un aviso.
   * El tiempo único (fase 4, D8) NO cambia el schema: el cursor de la cinta (`tiempo`) se guarda
   * como siempre en `vista.anioEje` (su año; el cursor no fija días), así que lo que guarda un
   * build con D8 es el mismo JSON que guardaba el de antes y lo sigue abriendo (vuelta atrás).
   * 22 (fase 5, P8a2) = el resultado que se mira es una medida completa (`vista.resultado`: su
   * jurisdicción, su vuelta y su tier) y las consultas se anclan a un periodo (`gruposDatos[].periodo`,
   * antes `eleccionId`). La 20 y la 21 se TRADUCEN al leerlas, sin aviso y sin perder nada: la medida
   * sale de `vista.vuelta`/`vista.tier` y el periodo de `eleccionId`. La 22 sigue escribiendo
   * `vista.vuelta` y `vista.tier` (copia de la medida) para que, en una vuelta atrás, lo guardado sea la
   * forma de la 21 más campos que la 21 ignora: un build anterior lo rechaza por el número (aviso de
   * «versión anterior», sin tocar la fila) y lo abriría igual con solo admitir el 22.
   */
  schema: 20 | 21 | 22;
  /**
   * Una VISTA con nombre (tarea 15) —la pregunta más el preset del Inspector y la pestaña del
   * panel—, guardada en `analysis.escenario` con `tipo = 'vista'` (migración 165). Un payload con
   * `vistaGuardada` y sin `vista` NO es un análisis: se aplica con `aplicarVista` y no vacía las
   * fusiones. Ausente = un escenario.
   */
  vistaGuardada?: VistaPaquete;
  /**
   * Cómo se reparten los escaños de un grupo (suma de sus miembros o distrito único). Cambia
   * las cifras del agregado, así que es análisis y no mueble. Ausente = no se toca.
   */
  grupoReparto?: "suma" | "distrito_unico";
  vista?: {
    eleccionId?: string;
    nivel?: Nivel;
    lens?: Lens;
    /** Ausente = sin dato (el mapa político). */
    dato?: DatoActivo;
    autocompletar?: boolean;
    drillPath?: DrillStep[];
    expandidas?: string[];
    colapsadas?: string[];
    modoLibre?: boolean;
    /** Ausente = la fuente de fronteras por defecto del nivel. */
    fuenteFronteras?: string | null;
    /** Ausente o `null` = sin segunda opinión. */
    segundaOpinion?: string | null;
    /**
     * Ausente o `null` = sin comparación. En su forma GUARDADA (`comparacionAGuardar`): la B de otra
     * elección sigue siendo `{ eleccionId, vuelta?, tier? }`, como la escribía el build anterior
     * (fase 5, P8c1); se lee con `sanearComparacion`.
     */
    comparacion?: ComparacionGuardada | null;
    /** Ausente o `null` = el mapa de hoy (sin fuente histórica). */
    asOf?: string | null;
    /** Ausente = por áreas. */
    representacion?: Representacion;
    /** Ausente = con fronteras. */
    fronterasVisibles?: boolean;
    /** Ausente = la selección que haya, con el dato encajado. */
    datosSeleccion?: DatoActivo[];
    /** Índice en `datosSeleccion` del dato del mapa; `null` = ninguno. */
    datoEnMapa?: number | null;
    /**
     * El resultado que se mira, como medida completa (schema 22). Ausente = el de `vuelta` y `tier`
     * (lo guardado con la 20 y la 21). Manda sobre ellos si los dos están.
     */
    resultado?: MedidaResultado;
    /** Vuelta de la elección (Francia). Ausente = 1. En la 22, copia de `resultado` (vuelta atrás). */
    vuelta?: number;
    /** Tier de la elección (1 distrito, 2 lista). Ausente = 1. En la 22, copia de `resultado`. */
    tier?: number;
    /**
     * El cursor de la cinta (`tiempo.anio`; en la URL, `ae=`). Ausente no toca el que haya;
     * `null` = el que derive la vista. Un `tiempo` que traiga el payload (lo escribía una versión
     * de D8 que no se publicó) no se lee: manda esto, como en un build anterior.
     */
    anioEje?: number | null;
  };
  gruposUbicaciones?: SelectionGroup[];
  activeGroupId?: string | null;
  /** Ubicaciones fusionadas. Ausente = ninguna. */
  fusiones?: UbicacionFusionada[];
  /** Ubicaciones movidas de padre en el escenario. Ausente = ninguna. */
  reasignaciones?: UbicacionReasignada[];
  /** Unidades virtuales a las que apuntan las reasignaciones. Ausente = ninguna. */
  virtuales?: UbicacionVirtual[];
  /** Grupos de datos: consultas/métricas del motor de query. */
  gruposDatos?: QueryDef[];
  activeQueryId?: string | null;
  /** Clasificaciones propias (usuario/pactómetro); la del sistema no se persiste. */
  clasificaciones?: Clasificacion[];
  activeClasificacionId?: string | null;
  /** Clases de valor de indicadores. Ausente = no se tocan las que haya. */
  clasificacionesDato?: ClasificacionDato[];
  clasificacionDatoActivaId?: string | null;
  /** Catálogo de fórmulas. Ausente = no se toca el que haya. */
  formulas?: Formula[];
  /**
   * Las versiones del escenario, como en memoria (`VersionEscenario`); al aplicar se sanean con
   * `sanearVersion` (`lib/core/escenario.ts`), y lo de cada dominio, con su `sanearOps`.
   */
  simulaciones?: VersionEscenario[];
  activeVersionId?: VersionId;
  activeGlobalVersionId?: string | null;
}

// ─── Vistas (tarea 15) ────────────────────────────────────────────────────────

/** La vista que se aplicó la última vez y de la que cuelga el «(modificada)». */
export interface VistaActiva {
  origen: OrigenVista;
  id: string;
  nombre: string;
  /** La pregunta (`firmaPregunta` de la URL) tal y como quedó al aplicarla. */
  firma: string;
  paquete: VistaPaquete;
  /** Ya contrastada con el catálogo de indicadores. */
  reconciliada: boolean;
}

/** Lo necesario para deshacer un `aplicarVista`: la pregunta y los muebles de antes. */
export interface InstantaneaVista {
  vista: NonNullable<WorkspacePayload["vista"]>;
  fusiones: UbicacionFusionada[];
  reasignaciones: UbicacionReasignada[];
  virtuales: UbicacionVirtual[];
  /** El cursor de la cinta de antes. */
  tiempo: Tiempo;
  inspectorPresetId: string;
  inspectorPresetManual: boolean;
  inspectorItems: InspectorItem[];
  wbPanelTab: WbPanelTab;
  wbVista: WbVista;
  vistaActiva: VistaActiva | null;
}

export interface VistasSlice {
  /** Efímera: ni se persiste ni viaja en el escenario. */
  vistaActiva: VistaActiva | null;
  /** El estado de antes del último `aplicarVista`, para «Deshacer». Efímero. */
  vistaAnterior: InstantaneaVista | null;
  /** Lo que hubo que cambiar al contrastar la vista con el catálogo. Efímero. */
  avisosVista: string[];
  /**
   * Aplica una vista: sustituye la PREGUNTA (como un enlace) y pone el Inspector y la
   * pestaña de la vista. No toca grupos, fusiones, reasignaciones, simulaciones,
   * consultas ni clasificaciones. `reaplicar` repite la vista activa (la reconciliación
   * con el catálogo) sin pisar el «Deshacer».
   */
  aplicarVista: (
    p: VistaPaquete,
    opts?: { origen?: OrigenVista; reconciliada?: boolean; avisos?: string[]; reaplicar?: boolean },
  ) => void;
  /** Vuelve a lo que había antes de aplicar la última vista. */
  deshacerVista: () => void;
  /** Cierra el aviso de «vista aplicada» (y con él la posibilidad de deshacer). */
  descartarAvisoVista: () => void;
}

/** Cómo se aplica un payload según de dónde llega. */
export interface OpcionesAplicarWorkspace {
  /**
   * El nivel con que se abre la vista si la jerarquía cargada no conoce el que trae
   * (`NivelPorConfirmar.siNoExiste`). Ausente = el de la vista de aterrizaje, que es como se
   * sanea una vista guardada; un enlace dice el suyo (`APLICAR_ENLACE`, `lib/vista/urlVista.ts`).
   */
  nivelSiNoExiste?: Nivel;
}

/** Orquesta capturar/aplicar el workspace y recuerda qué escenario de BD está cargado. */
export interface WorkspaceSlice {
  /** Escenario (BD) actualmente cargado — para "guardar versión" encima. Efímero. */
  escenarioActivo: { id: string; nombre: string; version: number } | null;
  setEscenarioActivo: (e: WorkspaceSlice["escenarioActivo"]) => void;
  /** Serializa el estado de análisis actual como payload autocontenido. */
  capturarWorkspace: () => WorkspacePayload;
  /**
   * Hidrata el store desde un payload (secciones presentes). `false` si lo rechaza sin tocar
   * nada: no es un objeto o es de otro schema (lo de una versión anterior de la aplicación), y
   * entonces lo dice con un aviso. Lo que llega de la BD se declara `WorkspacePayload` sin
   * comprobar: la comprobación es esta.
   */
  aplicarWorkspace: (p: WorkspacePayload, opciones?: OpcionesAplicarWorkspace) => boolean;
}

// ─── Workbench (UI "Data Analyst") ──────────────────────────────

/**
 * Secciones del sidebar del workbench, en orden del flujo datos→explorar→analizar→simular→guardar.
 * Son cinco (§3.4 de `docs/diseno-producto.md`): la que fue «funcionalidades» (fusionar y
 * reasignar ubicaciones) vive dentro de Grupos (`comparacion`) como bloque «Unidades del
 * escenario», y un navegador que la tenía abierta abre Grupos (persist v8, `migraciones.ts`).
 */
export type WbSeccion =
  | "datos"
  | "query"
  | "comparacion"
  | "clasificador"
  | "escenarios";
/**
 * Un sitio DENTRO de una sección al que se puede saltar desde fuera de ella. Hoy solo el
 * bloque «Unidades del escenario» de Grupos, al que llevan los atajos del mapa (el chip de
 * fusiones y reasignaciones, «fusionar» el grupo activo).
 */
export type WbAncla = "unidades";
/**
 * Pestañas del panel de datos que hablan de la ubicación (propiedades/contexto): las del núcleo
 * (`inspector`, `json`) y las que registra un dominio encendido (`InterfazDominio.paneles`,
 * `lib/dominios/tipos.ts`; el electoral, Reparto, Pactos y Editar). Abierta a los ids registrados:
 * lo persistido se valida contra ellos (`esPestanaRegistrada`, sin cargar componentes) y la
 * pestaña que se ve se DERIVA de las visibles (`pestanaVisible`).
 */
export type WbDockTab = "inspector" | "json" | (string & {});
/** Pestañas del panel de datos de análisis de toda la vista. */
export type WbDrawerTab = "tabla" | "series" | "scatter";
/** Cualquier pestaña del panel de datos: las dos familias viven en el mismo panel. */
export type WbPanelTab = WbDockTab | WbDrawerTab;
/**
 * Qué enseña el lienzo: solo el mapa, el mapa con el panel de datos a la derecha, o
 * solo el panel de datos. El mapa ya no es intocable: quien está leyendo una tabla
 * larga o una serie puede darle toda la pantalla.
 */
export type WbVista = "mapa" | "dividida" | "datos";

/** Estado de chrome del workbench (persistido desde la fase 5b, persist v3). */
export interface WorkbenchSlice {
  /** Sección abierta del sidebar; null = sidebar plegado a su rail de iconos. */
  wbSeccion: WbSeccion | null;
  wbVista: WbVista;
  /** Pestaña activa del panel de datos. */
  wbPanelTab: WbPanelTab;
  /** Ancho en px del panel de datos en la vista dividida. Lo fija el usuario. */
  wbPanelAncho: number;
  /** Abre una sección (o la pliega si ya estaba abierta). */
  toggleWbSeccion: (s: WbSeccion) => void;
  /**
   * A qué sitio de la sección abierta hay que llevar la vista y el foco, pedido por
   * `setWbSeccion(s, ancla)`. Lo consume la sección al montarse o al cambiar
   * (`soltarWbAncla`). No se persiste: es la respuesta a un clic.
   */
  wbAncla: WbAncla | null;
  /**
   * Abre una sección concreta sin alternar (deep-link desde otros controles) y, con
   * `ancla`, pide además saltar a ese sitio dentro de ella. Sin `ancla` anula la que
   * quedase pendiente.
   */
  setWbSeccion: (s: WbSeccion | null, ancla?: WbAncla) => void;
  /** La sección ya ha llevado la vista al ancla pedida. */
  soltarWbAncla: () => void;
  setWbVista: (v: WbVista) => void;
  /**
   * Enseña una pestaña del panel. Es una petición EXPLÍCITA («ver ficha», la URL, un
   * clic en la pestaña): si la vista era solo mapa, pasa a la dividida para que se vea.
   */
  setWbPanelTab: (t: WbPanelTab) => void;
  /**
   * Reacción a seleccionar una ubicación en el nivel provincia: lleva al Inspector si
   * el panel está en una pestaña de la ubicación. No cambia la vista (respeta «solo
   * mapa») ni saca de una pestaña de análisis: la Tabla y la Dispersión también
   * seleccionan, y saltar al Inspector al pulsar una fila arrancaría al usuario de ella.
   */
  seguirSeleccion: () => void;
  /** Fija el ancho del panel de datos; el slice lo acota a [MIN, MAX]. */
  setWbPanelAncho: (px: number) => void;
}

// ─── Inspector configurable (campos y relaciones de la ubicación) ─────────────

/** Qué muestra el Inspector; los presets y el tipo `InspectorItem` viven en `lib/core/inspectorFields`. */
export interface InspectorSlice {
  /** Selección predeterminada de partida (id de `INSPECTOR_PRESETS`). */
  inspectorPresetId: string;
  /**
   * `true` en cuanto el usuario elige una selección predeterminada a mano. Mientras
   * sea `false`, la selección SIGUE AL DOMINIO activo (`presetInspector`, `useInspectorVista`):
   * mirar población abre el retrato socioeconómico sin que nadie tenga que pulsar
   * nada. Una vez elegida a mano, manda el usuario y no se le vuelve a mover.
   */
  inspectorPresetManual: boolean;
  /** Selección efectiva: campos y relaciones que se pintan, en orden. */
  inspectorItems: InspectorItem[];
  /**
   * Grupo de ubicaciones FIJADO en el Inspector: se trata como la ubicación enfocada y
   * ni el hover ni la selección del mapa lo pisan (se suelta con «× soltar», con el chip
   * o borrando el grupo). Es un campo aparte de `activeGroupId` a propósito: ese significa
   * «grupo destino del Ctrl+clic derecho» y lo escriben el mapa y el panel de consultas,
   * que no deberían secuestrar el Inspector. Efímero: no se persiste ni viaja en el
   * escenario, igual que `selectedCodigo`.
   */
  inspectorFocoGrupoId: string | null;
  setInspectorFocoGrupo: (id: string | null) => void;
  /** Carga una selección predeterminada (descarta la edición en curso). */
  setInspectorPreset: (id: string) => void;
  /** Añade un campo/relación al final (no-op si ya estaba). */
  addInspectorItem: (item: InspectorItem) => void;
  removeInspectorItem: (index: number) => void;
  /** Vuelve a dejar la selección tal cual la define el preset activo. */
  resetInspectorItems: () => void;
  inspectorEsPreset: () => boolean;
}

/**
 * El GESTOR DE DATOS ACTIVOS: dueño de qué dato se está viendo y de qué edición
 * del dataset sale. Lo que no vive aquí es porque ya tenía dueño: el escenario en
 * `VersionsSlice`, la navegación (nivel, drill, elección) en `ViewSlice`.
 */
export interface ContextoSlice {
  dato: DatoActivo;
  /**
   * Único mutador del dato activo, con las cascadas que antes estaban dispersas:
   * cambiar de indicador olvida variante y periodo (los de otro indicador no
   * significan nada), y cambiar de dataset olvida la edición fijada y el periodo
   * (dos ediciones no cubren los mismos años).
   */
  setDato: (patch: Partial<DatoActivo>) => void;
  /**
   * La SELECCIÓN DE DATOS ACTIVOS (`lib/core/seleccionDatos.ts`): los datos que el
   * usuario tiene elegidos, cada uno con su recorte. Uno, `datoEnMapa`, es el que
   * pinta el mapa y es `dato`; `null` = ninguna: sin dato, o una medida que pintan las
   * lentes (el resultado electoral), que no es una columna de la selección. `setDato`
   * escribe también en su entrada.
   */
  datosSeleccion: DatoActivo[];
  datoEnMapa: number | null;
  /** Añade un dato nuevo (sin recorte, en el año común) y lo pone en el mapa. */
  anadirDatoSeleccion: (metrica: QueryMetric) => void;
  /** Pone en el mapa la entrada `i`, tal como se dejó (salvo el periodo, que es común). */
  mostrarDatoSeleccion: (i: number) => void;
  /**
   * Cambia la entrada `i` con la misma cascada que `setDato` (otra métrica olvida su
   * recorte; la misma con otra expresión, no) y la pone en el mapa.
   */
  elegirDatoSeleccion: (i: number, patch: Partial<DatoActivo>) => void;
  /** Quita la entrada `i`; si era la del mapa, pinta la vecina (o el escenario). */
  quitarDatoSeleccion: (i: number) => void;
  /** Lleva el mapa a `metrica`: la entrada que ya la tenga o una nueva. */
  verDato: (metrica: QueryMetric) => void;
}

/**
 * La elección de FUERA de España en la vista (tarea 12): vuelta y tier, que son
 * coordenadas de la pregunta (viajan en el enlace y en el escenario), y el país y la fila
 * de la elección activa, que son derivados y efímeros.
 *
 * La acción de elegir elección se apoya en el slice del tiempo (`setTiempo`), que es quien cambia
 * la elección y reinicia el contexto (las operaciones electorales de las simulaciones locales, la
 * frontera, la comparación).
 */
export interface EleccionSlice {
  /**
   * EL RESULTADO ELECTORAL QUE SE MIRA, como medida completa (fase 5, P8a2): su jurisdicción, su
   * vuelta (Francia tiene dos) y su nivel de lista (tier: 1 distrito que elige, 2 lista —Zweitstimme,
   * plurinominali—). Lo que no dice es el defecto de hoy (`lib/dominios/electoral/resultado.ts`): sin
   * jurisdicción, la de `eleccionId`. Es la coordenada de la pregunta (viaja en el enlace como `vu`/`ti`
   * y en lo guardado como `vista.resultado`); `dato.metrica` de kind `resultado` la nombra sin repetirla.
   */
  resultado: MedidaResultado;
  /**
   * DERIVADOS de `resultado` (su vuelta y su tier, ya resueltos): se quedan para los lectores que todavía
   * los leen sueltos (las circunscripciones, la comparación). Solo se escriben junto a la medida
   * (`parcheResultado`), nunca a mano.
   */
  readonly vuelta: Vuelta;
  readonly tier: Tier;
  /**
   * Los códigos del país de la elección activa cuando es de fuera (ISO-3 del mapa e
   * ISO-2), o `null` con una elección española o mientras no se sabe. Es lo que abre la
   * rama `circunscripcion` de la jerarquía (`conCircunscripciones`). Derivado de la
   * elección: ni se persiste ni viaja; lo fijan `elegirEleccion` y
   * `sincronizarEleccion` (el efecto que mira la lista de elecciones).
   */
  paisEleccion: string[] | null;
  /**
   * La fila de la elección activa (`/api/elections`), cuando ya se conoce. Derivada y
   * efímera, como `paisEleccion`: con ella el dominio electoral dice qué se puede hacer con
   * lo que se mira (`Dominio.capacidades`, `lib/dominios/electoral/capacidades.ts`) sin tener
   * que pedir la lista. `null` = aún no se sabe, que se trata como lo de siempre (España,
   * simulable).
   */
  eleccionActiva: Eleccion | null;
  /** Cambia la vuelta del resultado que se mira (y su derivado `vuelta`). */
  setVuelta: (v: Vuelta) => void;
  /** Cambia el tier del resultado que se mira (y su derivado `tier`). */
  setTier: (t: Tier) => void;
  /**
   * El usuario ELIGE una elección (el selector del dominio electoral, la cinta del tiempo, «Ver
   * en el mapa» del Inspector): el mapa pasa al resultado electoral si no miraba ya una medida
   * electoral, la elección (`setTiempo`) y la vista que le corresponde (`vistaParaEleccion` forzada: una
   * de fuera se mira en sus circunscripciones; volver a España devuelve a las provincias).
   * Cambiar de jurisdicción quita la comparación: la B era de otro país.
   */
  elegirEleccion: (e: Eleccion) => void;
  /**
   * La fila de la elección activa ha llegado (o ha cambiado): fija `paisEleccion` y
   * corrige, una sola vez, la vista que no cuadra con ella (un enlace o un escenario
   * con una elección de fuera y un nivel español). No-op si no hay nada que cambiar.
   */
  sincronizarEleccion: (e: Eleccion | null) => void;
}

export type AppState = ViewSlice &
  TiempoSlice &
  EleccionSlice &
  ContextoSlice &
  SelectionSlice &
  FusionSlice &
  ReasignacionSlice &
  UiSlice &
  VersionsSlice &
  AccionesEscenarioElectoral &
  QuerySlice &
  ClassificationSlice &
  ClasesDatoSlice &
  FormulasSlice &
  WorkspaceSlice &
  WorkbenchSlice &
  InspectorSlice &
  VistasSlice;
