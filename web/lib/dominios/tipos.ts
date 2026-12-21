/**
 * Tipos del registro de dominios (docs/nucleo.md § 8). Un dominio es un módulo que se registra
 * en el núcleo y le aporta medidas, lentes, paneles, secciones del Inspector, columnas y
 * plantillas. El núcleo no importa nada de `lib/dominios/`: la frontera la vigilan
 * `eslint.config.mjs` (`no-restricted-imports` en `lib/core/**`) y
 * `lib/dominios/__tests__/fronteraNucleo.test.ts`.
 *
 * Cada dominio tiene tres capas:
 * - `ManifiestoDominio` (`lib/dominios/<id>/manifiesto.ts`): datos sin React. Lo importan el
 *   servidor y `proxy.ts`, que no deben arrastrar componentes.
 * - `Dominio` (`lib/dominios/<id>/index.ts`): el manifiesto más lo que aporta al núcleo (medidas,
 *   lentes, agregador, identidades…). Funciones puras, sin componentes: lo junta el registro
 *   (`registro.ts`), que importa el store para instalar el catálogo antes de sanear nada.
 * - `InterfazDominio` (`lib/dominios/<id>/ui/index.tsx`): lo que aporta a la interfaz, que son
 *   componentes (paneles, huecos). Va aparte porque los componentes importan el store: si el
 *   registro los importara, el store podría crearse —y sanear lo persistido— antes de que hubiera
 *   catálogo, según qué módulo se cargara primero. La junta `interfaz.ts`.
 * Las aportaciones son componentes y funciones puras, nunca hooks.
 */
import type { ComponentType, ReactNode } from "react";
import type { Clasificacion } from "@/lib/clasificacion";
import type { BloqueAgregado, OpcionesAgregado, PiezaMovida } from "@/lib/core/agregado";
import type { AvisoPeriodo } from "@/lib/core/avisoPeriodo";
import type { CursorDominio, MarcasDominio, MarcaTiempo, TickEje } from "@/lib/core/ejeTiempo";
import type { OperacionesDeDominio, OperacionesEscenario, VersionEscenario } from "@/lib/core/escenario";
import type { Fila, MarcaFila } from "@/lib/core/fila";
import type { PresetInspectorDominio } from "@/lib/core/inspectorFields";
import type { DescriptorLente, DescriptorMedida, IdDominio, Lens, QueryMetric, VistaQueOfrece } from "@/lib/core/medida";
import type { CampoKey, Relacion } from "@/lib/core/relaciones";
import type { AportacionFicha, CtxFicha } from "@/lib/core/tooltip";
import type { ClaveI18n, Locale } from "@/lib/i18n";
import type { ProcedenciaDominio } from "@/lib/core/linaje";
import type { PlantillaConsulta } from "@/lib/query/queryTemplates";
import type { FocoFuente } from "@/lib/store/selectors";
import type { AppState, CambioTiempo } from "@/lib/store/types";
import type { FuenteDataset, GeoFeatureCollection } from "@/lib/types";

export type { IdDominio };

/**
 * `beta`: la interfaz marca con la etiqueta «beta» todo lo que aporta el dominio, sin ocultarlo
 * (`EtiquetaBeta`, `components/ui/`, que pregunta `REGISTRO.enBeta`).
 */
export type EstadoDominio = "estable" | "beta";

export interface ManifiestoDominio {
  id: IdDominio;
  /** El nombre del dominio en la interfaz. */
  claveNombre: ClaveI18n;
  estado: EstadoDominio;
  /**
   * Prefijos de ruta de la API que se cierran cuando el dominio está apagado. Un prefijo cierra
   * la ruta y sus subrutas por segmentos: `/api/hist` cierra `/api/hist/…`, no `/api/historia`.
   */
  rutasApi: readonly string[];
}

/**
 * Lo que una aportación pura de un dominio sabe de lo que se mira (sus capacidades, el nombre de
 * la ficha «Dato»): el estado de la app (cada dominio lee lo suyo; el electoral, la elección
 * activa) y el idioma de lo que escriba.
 */
export interface CtxCapacidades {
  estado: Readonly<AppState>;
  locale: Locale;
}

/**
 * Qué se puede hacer con lo que se mira (`Dominio.capacidades`). `simulable`: crear y derivar
 * escenarios y simular sobre ellos; `editable`: editar sus valores. `motivo`: por qué no, si algo
 * no se puede (se ENSEÑA: un control apagado sin explicación es un callejón).
 */
export interface CapacidadesDominio {
  simulable: boolean;
  editable: boolean;
  motivo?: string | null;
}

/**
 * Lo que un dominio aporta al escenario (`VersionEscenario`, `lib/core/escenario.ts`): lo que el
 * núcleo necesita para contar de dónde viene un valor (`OperacionesEscenario`, que el registro
 * instala en el catálogo) y lo que el slice de versiones le pide al derivar y al editar un campo.
 * Sus operaciones van en `VersionEscenario.ops[id]`; las acciones que las editan, en su módulo.
 */
export interface EscenarioDominio extends OperacionesEscenario {
  /**
   * Lo que una versión derivada hereda de las operaciones de su padre (el electoral: la regla de
   * reparto, con lo demás vacío). Sin ella, nada.
   */
  heredar?(padre: VersionEscenario): Partial<OperacionesDeDominio>;
  /**
   * Escribe en sus operaciones un campo suyo que se acaba de editar (`setCampo`, después del
   * solver): la versión con el valor puesto, o `null` si el campo no se guarda en ellas. `estado`:
   * lo que se mira (el electoral crea sus operaciones en la elección activa si aún no las hay).
   */
  escribirCampo?(
    v: VersionEscenario,
    codigo: string,
    campo: CampoKey,
    valor: number,
    estado: Readonly<AppState>,
  ): VersionEscenario | null;
}

/**
 * Lo que un dominio hace con su BLOQUE cuando el escenario mueve ubicaciones de padre (reasignaciones;
 * generalización, fase 5, P7c). El núcleo compone la jerarquía efectiva, sabe qué piezas entran y salen
 * de cada padre y ajusta por delta los indicadores (`ajustarPorReasignacion`, `lib/core/reasignacion.ts`);
 * lo que es del dominio se lo pide aquí, sin saber qué es. El registro lo pone en el catálogo
 * (`CatalogoMedidas.ajustadoresBloque`, `quitadoresBloque`).
 *
 * Lo demás que una reasignación cambia en un dominio (el electoral: la circunscripción virtual de una
 * provincia virtual, el delta de las circunscripciones y su re-reparto) es suyo de punta a punta: lo
 * resuelve el propio dominio sobre la jerarquía efectiva y las piezas movidas que le da el escenario.
 */
export interface ReasignacionDominio {
  /**
   * El bloque del dominio de `padre` corregido por las piezas que le entran (`+1`) y le salen (`−1`):
   * el electoral, votos y escaños por partido y participación (`AjustadorBloque`, `lib/core/agregado.ts`).
   * `null` si ni el padre ni las piezas traen su bloque.
   */
  ajustarBloque(padre: Fila, piezas: readonly PiezaMovida[]): BloqueAgregado | null;
  /** La fila sin su bloque (la MISMA si no lo trae): para quien no debe contar lo suyo dos veces. */
  sinBloque(fila: Fila): Fila;
}

/**
 * Un dominio registrado. Todo lo que aporta es opcional: un dominio puede ser solo su manifiesto,
 * y la fase 2 de la generalización le va dando medidas, lentes, agregador, identidades… Lo que
 * aporta a la interfaz (paneles, huecos, secciones) va en su `InterfazDominio`.
 */
export interface Dominio extends ManifiestoDominio {
  /**
   * Las medidas que aporta, en orden de oferta. Cada descriptor declara `dominio` = el id de
   * este dominio; el registro las junta con las del núcleo en el catálogo (`CatalogoMedidas`).
   */
  medidas?: readonly DescriptorMedida[];
  /**
   * Las lentes que aporta, en orden de oferta. Cada descriptor declara `dominio` = el id de este
   * dominio; el registro las pone en el catálogo detrás de las del núcleo.
   */
  lentes?: readonly DescriptorLente[];
  /**
   * El bloque del dominio en el agregado de unos miembros (`AgregadorDominio`,
   * `lib/core/agregado.ts`): lo compone `agregar()` del núcleo con las columnas generales. `null`
   * si ningún miembro trae el bloque. Recompone su bloque de las cifras que suma el núcleo; lo que el
   * escenario hace después sobre el agregado (un re-reparto) es una operación aparte
   * (`OperacionAgregado`, que construye el dominio).
   */
  agregar?(miembros: readonly Fila[], opts: OpcionesAgregado): BloqueAgregado | null;
  /** Lo que hace con su bloque cuando el escenario mueve ubicaciones (`ReasignacionDominio`). */
  reasignacion?: ReasignacionDominio;
  /**
   * El color y el rótulo con que se señala una fila que trae el bloque del dominio en una lista
   * o una nube de puntos (`marcaDeFila`, `lib/core/fila.ts`). `null` si no trae nada suyo.
   */
  marcaFila?(fila: Fila): MarcaFila | null;
  /**
   * Los ids de las pestañas que registra su interfaz (`InterfazDominio.paneles`), sin React: con
   * ellos el store y el saneado de una vista validan la pestaña persistida
   * (`CatalogoMedidas.pestanas`). Los mismos que los de sus paneles (lo comprueba
   * `registroPaneles.test.tsx`).
   */
  pestanas?: readonly string[];
  /** Sus operaciones de escenario (`EscenarioDominio`); sin ellas, solo edita lo general. */
  escenario?: EscenarioDominio;
  /** Identidades entre campos para el solver de ediciones. */
  relaciones?: readonly Relacion[];
  /**
   * Qué se puede hacer con lo suyo mirándolo (el electoral: una elección sin regla de reparto
   * modelada no se simula ni se edita). Pura; sin ella, todo. La leen los paneles del núcleo con
   * `useCapacidadesDominio` (Escenarios: crear y derivar escenarios).
   */
  capacidades?(ctx: CtxCapacidades): CapacidadesDominio;
  /**
   * Los ids de las secciones del Inspector que registra su interfaz
   * (`InterfazDominio.seccionesInspector`), sin React: con ellos el store y el saneado de una
   * vista validan una selección persistida (`CatalogoMedidas.seccionesInspector`). Los mismos que
   * los de su interfaz (lo comprueba `seccionesInspector.test.tsx`).
   */
  seccionesInspector?: readonly string[];
  /**
   * Sus selecciones predeterminadas del Inspector (datos, sin React): salen delante de las del
   * núcleo mientras el dominio esté encendido (`CatalogoMedidas.presetsInspector`).
   */
  presetsInspector?: readonly PresetInspectorDominio[];
  /**
   * La selección del Inspector cuando lo que se mira es suyo (si nadie eligió otra a mano ni editó
   * la suya); sin ella, la del núcleo (`presetSegunDominio`, `lib/core/inspectorFields.ts`).
   */
  presetInspector?: string;
  /**
   * Por qué uno de sus campos no se edita en esta ubicación (la clave del motivo), o `null` si se
   * edita. `codigo === null`: en un agregado sin ubicación propia (un grupo, una fusión, el total
   * del ámbito), que reparte la edición entre sus miembros (ELL-27). El electoral: sus cifras en
   * un agregado son la suma de sus circunscripciones y se editan en «Editar».
   */
  bloqueoEdicion?(codigo: string | null, campo: CampoKey): ClaveI18n | null;
  /**
   * Qué cartografías son propias del dominio cuando el catálogo no lo declara (`Cartografia.dominio`
   * ausente: una BD antes de la 187). Con él declarado, manda el catálogo; la etiqueta «beta» sale de
   * `Cartografia.dominio`, no de aquí.
   */
  cartografiaPropia?(fuente: string | null): boolean;
  /**
   * La cartografía que APORTA el dominio a la vista (fase 3, C13; `CartografiaDominio`): un nivel
   * que cuelga de unos países mientras se mira lo suyo (el electoral: las circunscripciones de la
   * elección activa), pedido y pintado por el camino general como cualquier otro. Sin ella, ninguna.
   */
  cartografia?: CartografiaDominio;
  /**
   * Las clasificaciones con que arranca toda sesión mientras el dominio está encendido, en su
   * orden y recién construidas (el electoral: la de los partidos por espectro, del sistema, y el
   * pactómetro). La del sistema (`fuente: "sistema"`) no se persiste ni se edita y es la activa
   * de partida (`clasificacionPorDefecto`). Sin ningún dominio que las siembre, la sesión arranca
   * sin ninguna (ELL-28).
   */
  clasificaciones?(): Clasificacion[];
  /**
   * Lo que el lienzo tiene que esperar antes de arrancar en el navegador (`EsperarCartografias`): una
   * promesa que se resuelve (nunca se rechaza) cuando lo tiene, o `null` si no hay nada que esperar.
   * El electoral: su catálogo, que trae las reglas de familia de siglas que se usan síncronas al
   * calcular consultas, bloques y fusiones (fase 5, P10b).
   */
  esperaDeArranque?(): Promise<void> | null;
  /**
   * Lo que trae para sus marcas de la cinta (el electoral: la lista de elecciones). La MISMA consulta
   * que la de quien pida eso por otra vía, para compartir la caché: la cinta no pide nada nuevo.
   * Sin ella, `respuesta` llega `undefined`.
   */
  consultaTiempo?: ConsultaTiempo;
  /**
   * Lo que lee del estado para sus marcas (el electoral: la elección activa). Un valor simple: la
   * cinta se rehace cuando cambia.
   */
  estadoTiempo?(estado: Readonly<AppState>): EstadoTiempo;
  /**
   * Sus marcas en la cinta del tiempo y, cuando lo que se mira es suyo, las reglas del cursor y cómo
   * se nombran (`TiempoDominio`; fase 4, D10). Sin él, el dominio no pone nada en la cinta, y
   * mirándolo el cursor es el del núcleo: el periodo del dato.
   */
  marcasTiempo?(ctx: CtxMarcasTiempo): TiempoDominio;
}

/** La consulta (de React Query) con que un dominio trae lo que necesita para sus marcas de la cinta. */
export type ConsultaTiempo = ConsultaCreditos;

/** Lo que un dominio lee del estado para sus marcas de la cinta (`Dominio.estadoTiempo`). */
export type EstadoTiempo = string | number | boolean | null;

/** Lo que sabe un dominio al dar sus marcas de la cinta (`Dominio.marcasTiempo`). */
export interface CtxMarcasTiempo {
  /** La respuesta de su `consultaTiempo`; `undefined` mientras no llega, si falló o si no tiene. */
  respuesta: unknown;
  /** Lo que lee su `estadoTiempo`; `null` sin él. */
  estado: EstadoTiempo;
}

/**
 * Lo que un dominio pone en la cinta (`Dominio.marcasTiempo`): sus marcas (que alargan el eje mire
 * lo que mire la vista) y su cursor, que el núcleo usa solo cuando lo que se mira es suyo.
 */
export interface TiempoDominio extends MarcasDominio {
  cursor: CursorCinta;
}

/**
 * El cursor de un dominio en la cinta: sus reglas (`CursorDominio`, `lib/core/ejeTiempo.ts`) y cómo
 * se nombra lo suyo en la cinta, su ficha y los avisos. Funciones puras con lo que ya sabe.
 */
export interface CursorCinta extends CursorDominio {
  /** Los nombres de ⏮ ⏭ y por qué se apagan (sin él, los del núcleo: «año con dato»). */
  etiquetas: { anterior: ClaveI18n; siguiente: ClaveI18n; sinAntes: ClaveI18n; sinDespues: ClaveI18n };
  /** El nombre de una marca suya (el `title` de su punto). */
  nombreMarca(clave: string, locale: Locale): string;
  /** Si una marca suya es la que se mira (su punto, más grande y pulsado). */
  marcaActiva(clave: string): boolean;
  /** Lo que hace pulsar el punto de una marca suya, en su año: un cambio del tiempo (`setTiempo`). */
  alElegirMarca(m: MarcaTiempo, anio: number, mapaConTiempo: boolean): CambioTiempo;
  /** Lo que dice la ficha de un año de la cinta, línea a línea, bajo el año. */
  fichaAnio(tick: TickEje, locale: Locale): string[];
  /** El periodo del cursor para el `aria-valuetext` del asa. */
  textoCursor(anio: number, locale: Locale): AvisoPeriodo;
  /** El periodo de los avisos del lienzo (con una elección, su nombre). */
  rotulo(anio: number, locale: Locale): string;
  /** El editor de la ficha «Tiempo». */
  fichaTiempo(locale: Locale): OpcionesTiempo;
}

/**
 * Lo que enseña la ficha «Tiempo» (`FichasVista`): su valor y un desplegable con las opciones, en
 * su orden. Lo configuran el dominio que lleva el cursor o, sin él, los periodos de la medida.
 */
export interface OpcionesTiempo {
  /** El texto de la ficha. */
  valor: string;
  /** La opción elegida del desplegable. */
  seleccion: string;
  opciones: readonly { valor: string; texto: string }[];
  /** Sin opciones, este texto en vez del desplegable; `null` = el desplegable igual. */
  vacio: string | null;
  /** Elegir una opción. */
  elegir(valor: string, estado: AppState): void;
}

/**
 * Lo que la cartografía de un dominio sabe de lo que se mira: el estado de la app (cada dominio lee
 * lo suyo; el electoral, la elección activa, su tier y su país) con la vista de la coordenada que se
 * pinta (su nivel y su camino de drill: la B de una comparación por ubicación tiene los suyos).
 */
export type EstadoCartografia = Readonly<AppState>;

/**
 * La cartografía que aporta un dominio (`Dominio.cartografia`, fase 3, C13). Un nivel de la vista
 * (`nivel`, la clave del enlace) cuyas unidades no están en el árbol del núcleo sino en un recorte
 * del dominio que depende de su coordenada (una elección y su tier): el núcleo lo cuelga de los
 * países que diga `ambitos` (`conNivelAportado`, `lib/core/hierarchy.ts`) y lo pide por el camino
 * general con la cartografía que diga `id` (`/api/geom?ambito=<país>&nivel=<nivelUnidades>
 * &cartografia=<id>`, `lib/core/cartografiaDominio.ts`), que el servidor delega en el lector del
 * dominio (`lib/dominios/servidor.ts`). Con el dominio apagado, el nivel no existe.
 */
export interface CartografiaDominio {
  /** La clave del nivel en la vista. */
  nivel: string;
  claveEtiqueta: ClaveI18n;
  claveEtiquetaPlural: ClaveI18n;
  /** El nivel de sus unidades en su cartografía (el `nivel=` de la petición). */
  nivelUnidades: string;
  /** El de las unidades que contienen a las suyas (su frontera superior); `null` si no tiene. */
  nivelContenedoras: string | null;
  /** De qué países cuelga el nivel con lo que se mira (sus códigos); vacío si de ninguno. Pura. */
  ambitos(estado: EstadoCartografia): readonly string[];
  /** Con qué cartografía se piden sus unidades en la coordenada (`estado`); `null` si con ninguna. Pura. */
  id(estado: EstadoCartografia): string | null;
}

// ─── Lo que un dominio aporta a la interfaz ──────────────────────────────────

/**
 * Dónde vive un panel: el rail de secciones (`rail`) o las pestañas del panel de datos, las de la
 * ubicación seleccionada (`ubicacion`) o las de análisis de toda la vista (`analisis`).
 */
export type ZonaPanel = "rail" | "ubicacion" | "analisis";

/**
 * Las zonas donde un dominio registra paneles: las pestañas de la ubicación. El rail y las
 * pestañas de análisis son del núcleo: el store las conoce por su id (`WbSeccion`,
 * `PESTANAS_ANALISIS`), para validar lo persistido y para el `panel=` del enlace.
 */
export type ZonaPanelDominio = Extract<ZonaPanel, "ubicacion">;

/** El icono de un panel en el rail o en su pestaña. */
export type IconoPanel = ComponentType<{ className?: string }>;

/** Un panel que aporta un dominio: se ve mirando lo de su dominio (`Registro.dominioActivo`). */
export interface PanelDominio {
  /** Su id: la pestaña persistida (`WbDockTab`). Único entre los del núcleo y los de los dominios. */
  id: string;
  /** El título: una clave, porque el registro se evalúa al importarse y aún no hay idioma. */
  claveTitulo: ClaveI18n;
  /** Una línea de qué hace el panel (el tooltip del lanzador). */
  claveBlurb: ClaveI18n;
  icon: IconoPanel;
  zona: ZonaPanelDominio;
  /** Su puesto en la zona, entre los del núcleo y los de los demás dominios (menor, antes). */
  orden: number;
  render: () => ReactNode;
}

/**
 * Lo que un dominio pone en un hueco de un panel del núcleo cuando lo que se mira es suyo: el
 * contenido y, si cambia, el título del panel (el clasificador se llama «Bloques» con una
 * elección y «Clases» con cualquier otro dato). `P`: lo que el panel le pasa al contenido.
 */
export interface HuecoDominio<P extends object = object> {
  Componente: ComponentType<P>;
  /** El título del panel con el hueco ocupado; sin él, el del panel. */
  claveTitulo?: ClaveI18n;
}

/**
 * Lo que el Gestor de datos (`GestorDatosPanel`) admite en su hueco: el contenido va al final, tras
 * «Cómo se colorea el mapa» (el electoral: «Bloques de partidos»).
 */
export interface HuecoGestor extends HuecoDominio {
  /**
   * La ayuda bajo el dato cuando el mapa lo pinta como coropleta, si el dominio tiene algo que
   * añadir (el electoral: cómo volver a sus lentes); sin ella, la del núcleo.
   */
  claveAyudaCoropleta?: ClaveI18n;
}

/**
 * Dónde pinta un dominio su parte del panel Escenarios: `antes` del árbol de escenarios (lo que
 * transforma todo lo suyo: con una elección, las transformaciones globales) o `despues`, tras la
 * leyenda (lo del escenario seleccionado: con una elección, sus reglas de reparto).
 */
export interface PropsHuecoEscenarios {
  posicion: "antes" | "despues";
}

/**
 * Lo que recibe la pieza de un dominio en el diff de un escenario (`InterfazDominio.cambiosEscenario`):
 * la versión cuyo «qué cambié» se enseña.
 */
export interface PropsCambiosEscenario {
  version: VersionEscenario;
}

/**
 * Lo que el panel Escenarios (`EscenariosPanel`) admite en su hueco: sus dos partes y los textos
 * del árbol de escenarios, que nombran lo que un escenario cambia de lo que se mira (con una
 * elección, «simulaciones»). Los del núcleo hablan de ediciones del dato.
 */
export interface HuecoEscenarios extends HuecoDominio<PropsHuecoEscenarios> {
  /** El título del árbol de escenarios. */
  claveArbol: ClaveI18n;
  /** La ayuda bajo el título; sin ella, ninguna. */
  claveAyudaArbol?: ClaveI18n;
  /** El botón que crea un escenario. */
  claveNuevo: ClaveI18n;
  /** Lo que dice el diff de un escenario sin cambios (`{base}`: de qué parte). */
  claveSinCambios: ClaveI18n;
}

/**
 * Lo que la barra de la vista (`FichasVista`) admite en el hueco de la ficha «Dato»: el contenido
 * va en su editor, bajo el selector de dato (con una elección, cuál). Y lo que el dominio tiene
 * que decir en las fichas cuando lo que se mira es suyo.
 */
export interface HuecoFichaDato extends HuecoDominio {
  /**
   * El valor de la ficha «Dato» cuando el mapa lo pintan sus lentes (sin coropleta), si no es el
   * del núcleo («Escenario»): con una elección que no se simula, la elección, con su tier y su
   * vuelta si tiene más de uno. `null` = el del núcleo. Pura: lee del estado lo suyo.
   */
  nombreSinCoropleta?(ctx: CtxCapacidades): string | null;
  /**
   * La ayuda de la ficha «Codificación» cuando el mapa pinta el dato como coropleta, si el
   * dominio tiene algo que añadir (el electoral: cómo volver a sus lentes); sin ella, la del
   * núcleo.
   */
  claveAyudaCoropleta?: ClaveI18n;
}

/**
 * Los huecos de los paneles del núcleo donde un dominio puede meter su parte, cada uno con lo que
 * admite. Sin props: `clasificar` y `series` (sustituyen el contenido del núcleo), `grupos` (bajo
 * la barra de grupos: con una elección, cómo se reparten los escaños de un grupo) y `fichaDato`
 * (en el editor de la ficha «Dato», bajo el selector de dato: con una elección, cuál; ver
 * `HuecoFichaDato`).
 */
export interface HuecosDominio {
  gestor: HuecoGestor;
  escenarios: HuecoEscenarios;
  grupos: HuecoDominio;
  clasificar: HuecoDominio;
  series: HuecoDominio;
  fichaDato: HuecoFichaDato;
}

/** Huecos de los paneles del núcleo donde un dominio puede meter su parte. */
export type HuecoPanel = keyof HuecosDominio;

// ─── Lo que un dominio aporta al Inspector ───────────────────────────────────

/** Qué enseña el Inspector: una ubicación del mapa, el ámbito, la raíz, un grupo o una fusión. */
export type FocoInspector = FocoFuente | "fusion";

/**
 * Lo que el Inspector sabe de su foco y les pasa a las secciones de los dominios. Una sección no
 * pregunta al panel: todo lo que necesita está aquí o en el store.
 */
export interface ContextoInspector {
  /** La fila enfocada (con los campos que el Inspector le cargó). */
  fila: Fila;
  foco: FocoInspector;
  /** El nivel de la unidad enfocada (el de su cabecera); `null` en un grupo o una fusión. */
  nivel: string | null;
  /** El nivel que pinta el mapa. */
  nivelVista: string;
  /** La ubicación del mapa bajo el cursor o, si no hay, la seleccionada. */
  codigoMapa: string | null;
  /** La ubicación seleccionada en el mapa (el clic, no el cursor), en `nivelVista`. */
  seleccionado: string | null;
  /** La geometría que pinta el mapa (las propiedades de cada unidad). */
  geom: GeoFeatureCollection | null;
  /**
   * El país de la ficha: el código de la ubicación enfocada si el mapa es de países y es una de
   * ellas; `null` en un grupo, una fusión, una interpretación histórica u otro nivel.
   */
  codigoPais: string | null;
  /**
   * Las unidades del mapa son las de una fuente que no las identifica con entidades (una
   * interpretación histórica): sus códigos no son de nadie más.
   */
  interpretacion: boolean;
  /**
   * La clave de la raíz de la jerarquía (`raiz.codigo`, `id:N`): la de la unidad del foco «raíz» (su
   * fila la lleva desde la fase 3, C9a). Con ella se pide lo que es de su entidad (su Gobierno); `null`
   * o ausente si no se sabe.
   */
  claveRaiz?: string | null;
}

export interface PropsSeccionInspector {
  ctx: ContextoInspector;
}

/**
 * Una sección del Inspector que registra un dominio: un elemento de la selección
 * (`{ tipo: "relacion", relacion: id }`), con su cabecera (el rótulo, la etiqueta «beta» si el
 * dominio lo está y la «×») y su contenido.
 */
export interface SeccionInspector {
  claveRotulo: ClaveI18n;
  /** Qué enseña: el título de su opción en el «+ añadir». */
  claveDescripcion: ClaveI18n;
  /** Su puesto en el «+ añadir», entre las del núcleo y las de los demás dominios (menor, antes). */
  orden: number;
  /**
   * ¿Tiene algo que decir de esta ubicación? Si no, la sección se pinta con su cabecera y «No
   * aplica a esta ubicación», sin montar su componente (que no pide nada). Sin `aplica`, aplica
   * siempre: el componente dice él mismo por qué no hay nada.
   */
  aplica?(nivel: string | null, fila: Fila): boolean;
  /** Una cifra junto al rótulo (el total de escaños); `null`, nada. */
  resumen?(fila: Fila): string | null;
  Componente: ComponentType<PropsSeccionInspector>;
}

/** Una nota del dominio sobre la fila enfocada, encima de la ficha (los votos no sumables del Senado). */
export interface NotaInspector {
  /** El nombre accesible de la nota. */
  claveRotulo: ClaveI18n;
  claveTexto: ClaveI18n;
}

// ─── Tabla, Consultas y selectores de medida ─────────────────────────────────

/**
 * Lo que una aportación a una lista de filas sabe de lo que se mira: en qué lista va (`vista`:
 * las columnas de la Tabla o las de las coincidencias de una consulta), el nivel y las filas de
 * la vista (`itemsBase`).
 */
export interface CtxFilas {
  vista: Extract<VistaQueOfrece, "tabla" | "consulta">;
  nivel: string;
  filas: readonly Fila[];
}

/**
 * Lo que recibe una acción de columna: con qué añadir columnas a la Tabla y la clase de los
 * botones de al lado («+ columna»), para verse como ellos.
 */
export interface PropsAccionTabla {
  anadir(columnas: readonly QueryMetric[]): void;
  className: string;
}

/** Un botón junto a «+ columna» de la Tabla que añade columnas (el electoral: «+ bloques»). */
export interface AccionTabla {
  id: string;
  Componente: ComponentType<PropsAccionTabla>;
}

/** Lo que un dominio aporta a la Tabla y a la tabla de coincidencias de una consulta. */
export interface TablaDominio {
  /**
   * Las columnas con que abre una lista de filas mirando lo del dominio (`ctx.vista`): en la
   * Tabla, detrás de las de la selección de datos y sin repetirlas; en las coincidencias, delante
   * de lo que se mira y de lo que lee la consulta. Sin dominio activo no hay ninguna.
   */
  columnasPartida(ctx: CtxFilas): readonly QueryMetric[];
  /** Botones que añaden columnas, junto a «+ columna». */
  acciones?: readonly AccionTabla[];
  /**
   * El ⓘ de cabecera de una columna que lee medidas del dominio: de dónde salen (con una
   * elección, sus resultados). El de un indicador lo pone el núcleo.
   */
  ProcedenciaColumna?: ComponentType<{ etiqueta: string }>;
}

/** Lo que una plantilla de consulta sabe de lo que se mira. */
export interface CtxConsulta {
  /** La medida del mapa, con su expresión; `null` = sin coropleta (sin dato, o la de una lente). */
  medida: QueryMetric | null;
  /** Su nombre en el catálogo, si lo tiene. */
  nombre?: string;
  locale: Locale;
}

/**
 * Lo que recibe el editor del parámetro de una medida (`DescriptorMedida.param`): la medida y
 * con qué cambiarla. `variante`: en la línea de un selector de medida (`linea`, por defecto) o
 * a lo ancho, debajo del selector de dato del Gestor y de la ficha «Dato» (`bloque`).
 */
export interface EditorParametroProps {
  medida: QueryMetric;
  onChange(m: QueryMetric): void;
  variante?: "linea" | "bloque";
}

// ─── Ficha de hover, leyenda, avisos y créditos ──────────────────────────────

/**
 * Lo que recibe la pieza de la leyenda de una lente: la lente (con sus parámetros: el puesto del
 * podio) y las filas que pinta el mapa (los ganadores presentes).
 */
export interface PropsLeyendaLente {
  lente: Lens;
  filas: readonly Fila[];
}

/**
 * Lo que una aportación a los créditos sabe de lo que se acredita: la elección de la coordenada,
 * la de la vista o la de la B de una comparación (`CoordenadaB`, `lib/core/compare.ts`).
 * Transitorio: la coordenada de tiempo se generaliza con la cinta de varios ejes (fase 4).
 */
export interface CtxCreditos {
  eleccionId: string | null;
}

/**
 * La consulta (de React Query) con que un dominio trae las fuentes de lo suyo en pantalla. La
 * misma clave que la de quien pida esas fuentes por otra vía, para compartir la caché.
 */
export interface ConsultaCreditos {
  queryKey: readonly unknown[];
  queryFn: () => Promise<unknown>;
  staleTime?: number;
}

/** Una fuente que acredita un dominio: su línea en los créditos y su ficha en el popover. */
export interface CreditoDominio {
  /** La línea con que se cita («Resultados: …»); `null` = su licencia no exige citarla. */
  linea: string | null;
  /** Su ficha completa en el popover de los créditos; `null` = solo la línea (un índice). */
  fuente: FuenteDataset | null;
  /** El encabezado de su ficha en el popover. */
  claveTitulo: ClaveI18n;
}

/**
 * Los créditos de lo que un dominio pone en pantalla (`useCreditos`): qué pedir y, con la
 * respuesta, qué citar. Funciones puras: quien las llama hace la petición.
 */
export interface CreditosDominio {
  /** Qué pedir para acreditar lo suyo; `null` = nada que acreditar (sin elección). */
  consulta(ctx: CtxCreditos): ConsultaCreditos | null;
  /** Sus créditos con la respuesta de la consulta, en el orden en que se citan. */
  creditos(respuesta: unknown, locale: Locale): readonly CreditoDominio[];
  /**
   * De dónde sale un campo suyo en la ficha de linaje (`construirLinaje`), con la respuesta de la misma
   * consulta (`undefined` mientras no llega o sin consulta): su fuente y sus textos.
   */
  procedenciaCampo(respuesta: unknown): ProcedenciaDominio;
}

/**
 * Lo que un dominio aporta a la interfaz: componentes, aparte de `Dominio` (ver la cabecera). Lo
 * exporta `lib/dominios/<id>/ui/index.tsx` y lo junta `lib/dominios/interfaz.ts` con el registro:
 * un dominio apagado no aporta paneles ni huecos.
 */
export interface InterfazDominio {
  /** El id del dominio (`ManifiestoDominio.id`). */
  id: IdDominio;
  paneles?: readonly PanelDominio[];
  huecos?: Partial<HuecosDominio>;
  /**
   * Sus secciones del Inspector, por id (los de `Dominio.seccionesInspector`): se pintan cuando
   * la selección las lleva, mire lo que mire el mapa.
   */
  seccionesInspector?: Readonly<Record<string, SeccionInspector>>;
  /**
   * Lo que enseña siempre de la ubicación enfocada, encima de los campos y fuera de la selección
   * (el histórico: quién la gobierna en la fecha del mapa y su ficha de `hist.*`).
   */
  fichaInspector?: ComponentType<PropsSeccionInspector>;
  /** Sus notas sobre la fila enfocada, encima de la ficha. */
  notasInspector?(fila: Fila): readonly NotaInspector[];
  /**
   * Las columnas que añade a las listas de ubicaciones (inferiores, miembros de un grupo, piezas
   * de una fusión) cuando lo que se mira es suyo: medidas, una columna cada una.
   */
  columnasLista?: readonly QueryMetric[];
  editoresParametro?: Readonly<Record<string, ComponentType<EditorParametroProps>>>;
  /** Lo que aporta a la Tabla y a las coincidencias de una consulta mirando lo suyo. */
  tabla?: TablaDominio;
  /** Las plantillas de consulta que ofrece mirando lo suyo. */
  plantillasConsulta?(ctx: CtxConsulta): readonly PlantillaConsulta[];
  /**
   * Lo que pone en la ficha de hover del mapa mirando lo suyo, para una fila (`construirFicha`,
   * `lib/core/tooltip.ts`, lo compone con el dato, la comparación, la vigencia y los
   * indicadores); `null` si la fila no trae nada suyo.
   */
  ficha?(fila: Fila, ctx: CtxFicha): AportacionFicha | null;
  /**
   * Las piezas de la leyenda de sus lentes, por `kind` de lente: lo que enseña la leyenda cuando
   * el mapa lo pinta una de ellas (sin coropleta ni consulta encima).
   */
  leyendas?: Readonly<Record<string, ComponentType<PropsLeyendaLente>>>;
  /** Los créditos de lo suyo mientras se mira (la fuente de los resultados de la elección). */
  creditos?: CreditosDominio;
  /**
   * Sus filas en el diff de un escenario (`<li>` de `DiffRow`, `components/panels/escenarios/comun.tsx`):
   * lo que cambian sus operaciones de la versión, mire lo que mire el mapa. Que no cambien nada
   * lo dice `Dominio.escenario.sinCambios`.
   */
  cambiosEscenario?: ComponentType<PropsCambiosEscenario>;
}
