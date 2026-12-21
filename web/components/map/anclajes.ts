/**
 * Reparto de las esquinas del lienzo. ÚNICO sitio donde se decide dónde se pega
 * cada overlay del mapa.
 *
 * El mapa lleva ya muchas cosas encima —breadcrumb, frontera, navegación por zoom,
 * ficha de hover, grupos, fusiones, avisos, leyenda, el scrubber del
 * tiempo—. Con `absolute` sueltos en cada componente, el siguiente que llegue tapa a
 * otro sin que nadie se entere.
 *
 * El inspector y el análisis (tabla, series, dispersión) ya NO van encima del mapa:
 * viven en el panel de datos, una columna propia a su derecha (ver
 * `components/workbench/PanelDatos.tsx`). El lienzo encoge con él y los overlays se
 * quedan en sus esquinas sin tener que apartarse de nada.
 *
 * OJO: las clases se escriben ENTERAS y a mano. Tailwind no ejecuta el código, lee
 * el fuente: una clase compuesta con `${...}` no llega nunca a la hoja de estilos y
 * el overlay se queda sin `position`, cayendo en la esquina que no es. Costó una
 * captura entenderlo.
 */

/**
 * Centrado sobre el lienzo, sin salirse de él.
 *
 * Cada clase se escribe ENTERA (ver el aviso de arriba): esto es una concatenación
 * de nombres de clase literales, no un nombre compuesto con `${...}`.
 */
const CENTRADO_LIBRE = "left-1/2 -translate-x-1/2 max-w-[calc(100%-1.5rem)]";

/**
 * Ancho máximo de un overlay anclado a un lado, para que no se salga del lienzo. En
 * escritorio casi nunca muerde; a 390 px sí: la fila de niveles («Ver por: Países ·
 * Comunidades · Provincias · Municipios · Secciones censales») medía 92 px más que la
 * pantalla y desbordaba el lienzo entero.
 *
 * Se acompaña de `overflow-x-auto`: recortar sin poder desplazar escondería
 * opciones sin decirlo.
 *
 * Esa fila de niveles ya no existe —se retiró por duplicar la ficha «Granularidad» de
 * la cabecera—, pero la regla sigue viva en las acciones de la ubicación seleccionada,
 * que es el otro overlay ancho anclado a un lado.
 */
export const ANCHO_LIBRE = "max-w-[calc(100%-1.5rem)] overflow-x-auto";

/**
 * El reparto en MÓVIL (por debajo de `sm`, diseño §8). A 390 px el mapa mide unos 390 × 400 y
 * no caben los chips de escritorio: la cinta (`abajoCentro`, a todo el ancho) tapaba
 * «Navegación por zoom» (`abajoIzquierda`) y la leyenda (`abajoDerecha`) se pisaba con la
 * cinta y con la columna derecha. En móvil quedan: el zoom de MapLibre y el ⚙ «Opciones del
 * mapa» (`derecha1`, que reúne los chips retirados) en la columna derecha; solo la cinta
 * abajo; los avisos arriba-centro; y la leyenda fuera del mapa, en la BottomBar plegable.
 *
 * Clases enteras, como todo lo de este fichero: `oculto` lo lleva cada chip de escritorio
 * que se retira; `soloMovil`, lo que solo existe en móvil.
 */
export const EN_MOVIL = { oculto: "max-sm:hidden", soloMovil: "sm:hidden" } as const;

export const ANCLAJE = {
  /** Breadcrumb / frontera / modo libre. */
  arribaIzquierda: "absolute top-3 left-3",
  /** Avisos efímeros centrados arriba. */
  arribaCentro: `absolute top-3 ${CENTRADO_LIBRE}`,
  /** Columna derecha de chips, bajo el control de zoom de MapLibre. */
  derecha1: "absolute top-24 right-3",
  derecha2: "absolute top-36 right-3",
  derecha3: "absolute top-48 right-3",
  /** Selector de la fuente de fronteras (nivel país). */
  derecha4: "absolute top-60 right-3",
  /** Áreas / Asentamientos: cómo se dibuja el mapa. Debajo de todos los anteriores,
      que aparecen y desaparecen según el contexto; este está siempre. */
  derecha5: "absolute top-72 right-3",
  /** «Mapa base»: qué se ve del fondo (solo geografía o también lo actual). Siempre está. */
  derecha6: "absolute top-84 right-3",
  /** Navegación por zoom. */
  abajoIzquierda: "absolute left-3 bottom-3",
  /** El scrubber del tiempo, centrado abajo. */
  abajoCentro: `absolute bottom-3 ${CENTRADO_LIBRE}`,
  /** Acciones sobre la ubicación seleccionada, justo encima de la navegación por zoom.
      Baja de 5.25rem a 3rem al retirarse el selector «Ver por nivel», que ocupaba ese
      escalón: dejarla arriba abría un hueco entre dos chips de la misma columna. */
  abajoIzquierda3: "absolute left-3 bottom-12",
  /** Pistas de gesto, justo encima del scrubber (que ya ocupa el centro de abajo). */
  abajoCentro2: `absolute bottom-15 ${CENTRADO_LIBRE}`,
  /** Leyenda + atribución. Va por encima de la atribución propia de MapLibre, que
      ocupa esa misma esquina y no puede quedar tapada (es una licencia, no un
      adorno): de ahí 2.5rem y no 1rem. */
  abajoDerecha: "absolute right-4 bottom-10",
} as const;
