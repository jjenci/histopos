import type { StateCreator } from "zustand";
import type { AppState, Lens, Nivel, ViewSlice } from "./types";
import { codigoOficial } from "@/lib/core/ambito";
import { modoDePeticion } from "@/lib/core/resolucion";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { conSeleccion } from "./selectionSlice";
import { hayUbicacionPorDefecto } from "./selectors";
import { comparacionTrasCambiarEleccion } from "@/lib/core/compare";
import { trasCambiarContexto } from "@/lib/core/escenario";
import { esRepresentacion } from "@/lib/core/puntos";
import { cartografiaDe, codigoCabeEnCartografia, segundaOpinionValida } from "@/lib/core/cartografia";
import { datoParaMapa } from "@/lib/core/referencia";
import { lenteParaFuente, metricaParaLente, vistaParaCartografia } from "@/lib/core/datoActivo";
import { CAPAS_BASE_ACTUAL, CAPAS_BASE_GEOGRAFICO } from "@/lib/map/capasBase";
import { vistaAterrizaje } from "@/lib/core/vistasSistema";
import { tiempoTrasCambiarDeMapa } from "./tiempo";

/**
 * Lo que cambia en la vista al CAMBIAR DE ELECCIÓN, salvo el tiempo (la elección y el cursor los
 * pone el slice del tiempo, `tiempoSlice.ts`, que es quien la cambia).
 */
export function contextoTrasCambiarDeEleccion(s: AppState, id: string): Partial<AppState> {
  // El alcance `local` acota solo lo electoral (ELL-17): las locales pierden sus
  // operaciones electorales (`ops.electoral`, de la elección que se deja) y conservan las
  // ediciones de indicadores; la que se queda vacía se borra. Las globales se quedan
  // enteras (se aplican a todas las elecciones, incl. `activeGlobalVersionId`). La clave la
  // comprueba el tipo: la declara el dominio electoral (`OperacionesDeDominio`). Este
  // slice lo carga el núcleo (`urlVista` lo importa): no importa el dominio.
  const versiones = trasCambiarContexto(s.simVersions, s.activeVersionId, "electoral");
  const vivas = new Set(versiones.simVersions.map((v) => v.id));
  return {
    // Cambiar de elección reinicia el contexto de comparación (escenarios y B
    // temporal son específicos de la elección). El nivel de detalle NO se toca:
    // el usuario se queda mirando al mismo nivel (ccaa/provincia/municipio/...)
    // que tenía antes de cambiar de elección/año.
    // Por circunscripciones (una elección de fuera) el ámbito es el país de la
    // elección, el mismo para todas las de su jurisdicción: se conserva, o la cinta
    // dejaría el mapa un instante fuera de él.
    // Lo mismo con un nivel que bajo la raíz no se pide de una vez (más unidades que el tope del
    // servidor: las secciones de toda España, fase 3, C8): vaciar el drill las pediría todas.
    drillPath:
      s.nivel === "circunscripcion" || modoDePeticion(s.hierarchy.level(s.nivel)?.nUnidades) !== "entera"
        ? s.drillPath
        : [],
    ...conSeleccion(null, s),
    hoveredCodigo: null,
    // La frontera de detalle se reinicia: las fronteras irregulares son del
    // contexto de exploración, no se arrastran entre elecciones. También la
    // guardada de cada nivel: si no, volver a otro nivel resucitaría la de la
    // elección anterior (`alCambiarDeNivel`).
    expandidas: [],
    colapsadas: [],
    fronteraPorNivel: {},
    viewportBbox: null,
    ...versiones,
    // La B de escenario que apuntaba a una simulación borrada se va con ella; una B
    // temporal igual a la nueva elección compararía una cosa consigo misma.
    comparacion: comparacionTrasCambiarEleccion(s.comparacion, id, {
      activa: versiones.activeVersionId,
      vivas,
    }),
  };
}

/**
 * La selección al cambiar de fronteras en el mapa mundial: se va si su código no cabe en la
 * cartografía nueva (`codigoCabeEnCartografia`: los esquemas de códigos que declara). Traducirla
 * por entidad exigiría tener cargada la geometría de la otra fuente en el momento de pulsar;
 * quitarla no afirma nada falso, y dejarla sí.
 */
function seleccionTrasCambiarDeFronteras(
  s: AppState,
  fuente: string | null,
): Partial<Pick<AppState, "selectedCodigo" | "seleccion">> {
  if (s.nivel !== "pais" || !s.selectedCodigo || codigoCabeEnCartografia(s.selectedCodigo, fuente)) return {};
  return { selectedCodigo: null, seleccion: null };
}

/**
 * La segunda opinión que vale sobre las fronteras `principal`, o `null`: las dos con fecha y
 * distintas (`segundaOpinionValida`).
 */
export function segundaOpinionDe(
  segunda: string | null | undefined,
  principal: string | null | undefined,
): string | null {
  return segunda && segundaOpinionValida(cartografiaDe(principal), cartografiaDe(segunda)) ? segunda : null;
}

/**
 * El eje `referencia` de los datos al entrar en el mapa histórico o salir de él
 * (`lib/core/referencia.ts`): dentro se piden las series repartidas a las fronteras de
 * la época; fuera, las de fronteras actuales. Se aplica al dato activo y a TODA la
 * selección, para que cambiar de entrada en el Gestor no devuelva otra referencia.
 * Solo depende de las fronteras: cambiar de representación (áreas/puntos) no lo toca.
 */
function referenciaTrasCambiarDeFronteras(
  s: AppState,
  fuente: string | null,
): Partial<Pick<AppState, "dato" | "datosSeleccion">> {
  // Un store compuesto sin el slice de contexto (algunas pruebas) no tiene dato.
  if (!s.dato) return {};
  const dato = datoParaMapa(s.dato, fuente);
  let cambia = false;
  const datosSeleccion = (s.datosSeleccion ?? []).map((d) => {
    const x = datoParaMapa(d, fuente);
    if (x !== d) cambia = true;
    return x;
  });
  return {
    ...(dato !== s.dato ? { dato } : {}),
    ...(cambia ? { datosSeleccion } : {}),
  };
}

/**
 * Lente y nivel de partida: los de la vista de aterrizaje, la vista de sistema marcada
 * `aterrizaje` en `lib/config/vistasSistema.json` («Política»: el mundo por países, sin dato y
 * con el mapa político; decisión de producto, no jerarquía). El nivel NO es el defecto de la
 * URL: un enlace sin `n=` sigue leyéndose por provincias (`urlVista.ts`).
 */
const lenteDeAterrizaje = (): Lens => ({ ...vistaAterrizaje().lens });
const nivelDeAterrizaje = (): Nivel => vistaAterrizaje().nivel;

/**
 * Lo que le pasa al foco al CAMBIAR DE NIVEL (drill arriba/abajo o salto directo).
 *
 * Antes se tiraba todo —selección, hover y frontera— porque «los códigos podrían
 * colisionar entre niveles» (la CCAA "09" es Cataluña y la provincia "09" es Burgos).
 * Ahora la selección lleva su nivel dentro, así que no hay nada que adivinar: SOBREVIVE
 * a la navegación y lo único que cambia es el código con el que se dibuja aquí —el suyo
 * si es de este nivel, el del agregado si es de uno más grueso y la frontera lo colapsa,
 * y ninguno si es de uno más fino, porque entonces no está en pantalla—. Volver la
 * recupera tal cual: entrar en una provincia ya no borra la provincia.
 *
 * La frontera de detalle tampoco se tira: se GUARDA con el nivel en el que se hizo y se
 * recupera al volver a él. Es lo mismo que filtrarla al leerla, sin que ningún lector
 * tenga que enterarse: `expandidas`/`colapsadas` siguen describiendo siempre el nivel
 * que se está mirando.
 *
 * `viewportBbox` SÍ se sigue borrando: `ElectionMap` reemite el viewport al reencuadrar,
 * y uno rancio recalcularía el nivel de detalle contra la vista anterior.
 */
export function alCambiarDeNivel(s: AppState, nivel: string) {
  const fronteraPorNivel = {
    ...s.fronteraPorNivel,
    [s.nivel]: { expandidas: s.expandidas, colapsadas: s.colapsadas },
  };
  const guardada = fronteraPorNivel[nivel] ?? { expandidas: [], colapsadas: [] };
  return {
    hoveredCodigo: null,
    viewportBbox: null,
    fronteraPorNivel,
    ...guardada,
    ...conSeleccion(s.seleccion, { ...s, nivel, colapsadas: guardada.colapsadas }),
  };
}

export const createViewSlice: StateCreator<AppState, [], [], ViewSlice> = (set, get) => ({
  lens: lenteDeAterrizaje(),
  // Arranca en `true` SIEMPRE: el arranque (rehidratar navegador → aplicar la vista
  // de la URL) ocurre en un efecto, así que en los primeros renders el store todavía
  // lleva los valores de aterrizaje. Quien decide qué pedir a la red espera a que
  // `useVistaUrl` diga que la vista ya es la definitiva; si no, abrir en frío el
  // enlace de una coropleta de un indicador pedía igualmente los resultados de la
  // elección por defecto y el baseline del simulador.
  vistaUrlPendiente: true,
  // Sin sincronizar todavía: solo aplican las reasignaciones sin fechas.
  anioVigente: null,
  autocompletar: true,
  nivel: nivelDeAterrizaje(),
  // El de aterrizaje sale de la configuración, no de un enlace: no hay nada que confirmar.
  nivelPorConfirmar: null,
  drillPath: [],
  hierarchy: buildHierarchy(undefined),
  hoveredCodigo: null,
  expandidas: [],
  colapsadas: [],
  fronteraPorNivel: {},
  viewportBbox: null,
  modoLibre: false,
  // Modo típico de navegación: encendido por defecto (decisión de producto). El zoom
  // del mapa ajusta el nivel de detalle por viewport (provincias→municipios→secciones).
  navegacionZoom: true,
  // Dibujo de los grupos sobre el mapa: visibles y con relleno translúcido (como
  // siempre). Son opciones de presentación, no del escenario: viven en el navegador.
  gruposVisibles: true,
  gruposEstilo: "relleno",
  // Frontera gruesa del nivel superior (efectiva): encendida, porque es lo que enseña
  // dónde quedan las provincias/comunidades tras una reasignación. Preferencia del
  // navegador, como los grupos.
  fronterasSuperiores: true,
  fusionesVisibles: true,
  // Ficha de información al pasar el cursor por una ubicación: encendida por
  // defecto (es la lectura básica del mapa). Runtime, como `navegacionZoom`.
  fichaHover: true,
  // Por áreas, como siempre: los puntos son una forma de mirar que se elige.
  representacion: "areas",
  fronterasVisibles: true,
  // Mapa base: el de hoy entero en el presente; solo la geografía con la cartografía
  // histórica (ver `mapaBase` en `types.ts`).
  mapaBase: CAPAS_BASE_ACTUAL,
  mapaBaseHist: CAPAS_BASE_GEOGRAFICO,
  // Fuente de las fronteras: `null` = la de defecto del nivel, que decide el servidor
  // (`geo.cartografia.defecto`). Se guarda el `source_id` elegido y NO el resuelto,
  // para que un enlace con la opción por defecto siga el defecto del día en que se
  // abra en vez de congelar el de hoy.
  fuenteFronteras: null,
  // Una segunda fuente histórica, en contornos punteados: `null` = ninguna.
  segundaOpinion: null,
  comparacion: null,
  marcarVistaUrlAplicada: () => set({ vistaUrlPendiente: false }),

  // La lente y el dato casan (`lib/core/datoActivo.ts`): una que codifica una medida la pone
  // (elegir «Ganador» es pedir el resultado electoral) y el mapa político quita la medida de
  // lente. El dato cambia por su acción, que se ocupa de la selección y de la comparación; la
  // lente elegida se pone después.
  setLens: (lens) => {
    const s = get();
    // Un store compuesto sin el slice de contexto (algunas pruebas) no tiene dato.
    if (!s.dato) return set({ lens });
    const metrica = metricaParaLente(lens, s.dato.metrica);
    if (metrica !== s.dato.metrica) s.setDato({ metrica });
    // Con el dato que haya quedado (sobre fronteras históricas no queda el resultado) y las
    // fronteras de ahora: una lente que no casa con ellos no se pone.
    const despues = get();
    set({ lens: vistaParaCartografia(despues.dato.metrica, lens, despues.fuenteFronteras).lens });
  },
  setAutocompletar: (autocompletar) => set({ autocompletar }),
  setHovered: (codigo) => set({ hoveredCodigo: codigo }),
  // La jerarquía llega tarde (de `/api/ubicaciones`, en un efecto): el espejo plano de la
  // selección se rehace con ella, porque situar un nivel respecto de otro la necesita.
  setHierarchy: (hierarchy) =>
    set((s) => ({ hierarchy, ...conSeleccion(s.seleccion, { ...s, hierarchy }) })),
  // Drill genérico dirigido por la jerarquía del grafo (sin escalera hardcodeada):
  // baja al nivel inferior de `nivel` (`childLevel`) y apila el ancestro pulsado.
  // Acepta el código con o sin prefijo de agregado (`AGG:`).
  //
  // El código va a `childLevel` porque la rama la elige la UNIDAD, no el nivel: desde
  // "Países", España baja a sus comunidades y Francia a sus divisiones.
  drillDown: (codigo) =>
    set((s) => {
      const into = s.hierarchy.childLevel(s.nivel, codigo);
      if (!into) return {};
      return {
        drillPath: [...s.drillPath, { nivel: s.nivel, codigo: codigoOficial(codigo) }],
        nivel: into,
        ...alCambiarDeNivel(s, into),
      };
    }),
  // Sube un nivel: si hay ancestros, desapila el último (vuelve a su nivel); si no,
  // sube al nivel superior de `nivel` (`parentLevel`). Tope = sin padre (no-op).
  drillUp: () =>
    set((s) => {
      if (s.drillPath.length > 0) {
        const last = s.drillPath[s.drillPath.length - 1];
        return {
          drillPath: s.drillPath.slice(0, -1),
          nivel: last.nivel,
          ...alCambiarDeNivel(s, last.nivel),
        };
      }
      const up = s.hierarchy.parentLevel(s.nivel);
      return up ? { nivel: up, ...alCambiarDeNivel(s, up) } : {};
    }),
  // Salto directo a un nivel inferior (o superior) sin pasos intermedios: fija
  // `nivel` y conserva solo los ancestros del drillPath por encima del nivel
  // objetivo (el más profundo que sobrevive = ámbito/scope). Así, desde España se
  // ven municipios de golpe, o desde una CCAA sus municipios, etc.
  verNivel: (target) =>
    set((s) => {
      if (s.hierarchy.level(target) == null) return {};
      // Sobreviven los ancestros de los que el nivel objetivo CUELGA, no los que tienen
      // menos profundidad: con ramas, compartir profundidad ya no significa estar en el
      // mismo camino (`ccaa` y `adm1` están a la misma y no se ven la una a la otra).
      const drillPath = s.drillPath.filter((d) => s.hierarchy.esDescendiente(target, d.nivel));
      // Cualquier ámbito vale: lo que no cabe de una vez lo pide el cargador por padres, o avisa
      // (el tope del servidor, fase 3, C8; antes, las secciones solo desde una provincia o un
      // municipio, `AMBITO_MINIMO_NIVEL`).
      return { nivel: target, drillPath, ...alCambiarDeNivel(s, target) };
    }),
  // Clic en el mapa fuera de cualquier unidad (mar/fondo). NO reinicia la vista: el
  // usuario sigue mirando lo que miraba (nivel, drill y frontera intactos). Solo suelta
  // el foco puntual, de modo que el Inspector caiga solo en la UBICACIÓN POR DEFECTO del
  // nivel de ubicación mayor que se observa (el ámbito del drill —la CCAA o provincia en
  // la que se ha entrado— o, sin drill, la raíz España). Si en esa vista no hay tal
  // ubicación por defecto (nivel raíz "Países"), se CONSERVA la última ubicación clicada
  // en vez de vaciar el panel: hacer clic en el mar no es pedir que se borre el dato.
  soltarFoco: () =>
    set((s) =>
      hayUbicacionPorDefecto(s)
        ? { hoveredCodigo: null, ...conSeleccion(null, s) }
        : { hoveredCodigo: null },
    ),
  // El nivel país (mundo) es un nivel de ubicación más: se entra con `verNivel("pais")`
  // desde el selector "Ver por", como CCAA/provincia/…, y hereda su fuente/tiempo actuales.
  toggleExpandida: (prov) =>
    set((s) => ({
      expandidas: s.expandidas.includes(prov)
        ? s.expandidas.filter((c) => c !== prov)
        : [...s.expandidas, prov],
    })),
  toggleColapsada: (ccaa) =>
    set((s) => ({
      colapsadas: s.colapsadas.includes(ccaa)
        ? s.colapsadas.filter((c) => c !== ccaa)
        : [...s.colapsadas, ccaa],
    })),
  setFrontera: (expandidas, colapsadas) => set({ expandidas, colapsadas }),

  setViewportBbox: (bbox) => set({ viewportBbox: bbox }),
  resetFrontera: () => set({ expandidas: [], colapsadas: [], viewportBbox: null }),
  setModoLibre: (on) => set({ modoLibre: on }),
  setNavegacionZoom: (on) => set({ navegacionZoom: on }),
  setGruposVisibles: (on) => set({ gruposVisibles: on }),
  setFronterasSuperiores: (on) => set({ fronterasSuperiores: on }),
  setGruposEstilo: (gruposEstilo) => set({ gruposEstilo }),
  setFusionesVisibles: (on) => set({ fusionesVisibles: on }),
  // Igualdad estricta antes de escribir: zustand notifica a todos los suscriptores en
  // cada `set`, y el hook que lo alimenta recalcula el año en cada render.
  setAnioVigente: (anio) =>
    set((s) => (s.anioVigente === anio ? s : { anioVigente: anio })),
  setFichaHover: (on) => set({ fichaHover: on }),
  // Cambiar de representación NO toca nivel, foco ni frontera de detalle: es la misma
  // pregunta dibujada de otra forma, y los puntos heredan el color de esas áreas.
  setRepresentacion: (r) =>
    set((s) => {
      const representacion = esRepresentacion(r) ? r : "areas";
      return { representacion, ...tiempoTrasCambiarDeMapa(s, s.fuenteFronteras, representacion) };
    }),
  setFronterasVisibles: (on) => set({ fronterasVisibles: on }),
  setCapasBase: (patch) =>
    set((s) =>
      cartografiaDe(s.fuenteFronteras)?.conFecha === true
        ? { mapaBaseHist: { ...s.mapaBaseHist, ...patch } }
        : { mapaBase: { ...s.mapaBase, ...patch } },
    ),
  // Cambiar de fronteras NO toca el foco ni el drill: es la misma pregunta sobre otro
  // mapa. Si la ubicación seleccionada no existe en la fuente nueva, el mapa deja de
  // dibujarla y el Inspector se queda sin ella, que es la verdad del caso. Con una
  // interpretación es distinto: los códigos son de cada fuente, y hay que soltarla.
  // El año NO es de la fuente: la histórica se abre en el año que enseña la cinta, y
  // volver a una moderna deja la cinta donde estaba (`tiempoTrasCambiarDeMapa`).
  setFuenteFronteras: (sourceId) =>
    set((s) => {
      const referencia = referenciaTrasCambiarDeFronteras(s, sourceId);
      const dato = referencia.dato ?? s.dato;
      // Lo que la cartografía nueva no admite cae a «sin dato» y al mapa político
      // (`vistaParaCartografia`: el resultado electoral sobre fronteras históricas). Al volver a
      // una fuente moderna se queda así: no se guarda lo anterior para restaurarlo.
      const vista = dato
        ? vistaParaCartografia(dato.metrica, s.lens, sourceId)
        : { metrica: null, lens: lenteParaFuente(s.lens, sourceId) };
      return {
        fuenteFronteras: sourceId,
        // Se va con el mapa de un año, y no puede ser la misma fuente que pasa a pintarse.
        segundaOpinion: segundaOpinionDe(s.segundaOpinion, sourceId),
        lens: vista.lens,
        ...tiempoTrasCambiarDeMapa(s, sourceId, s.representacion),
        ...referencia,
        // Si cae la medida, el mapa queda sin dato; si estaba en la selección, la entrada espera
        // en la lista y ninguna se pinta.
        ...(dato && vista.metrica !== dato.metrica
          ? { dato: { ...dato, metrica: vista.metrica }, datoEnMapa: null }
          : {}),
        ...seleccionTrasCambiarDeFronteras(s, sourceId),
      };
    }),
  setSegundaOpinion: (sourceId) =>
    set((s) => ({ segundaOpinion: segundaOpinionDe(sourceId, s.fuenteFronteras) })),
  // Un solo eje activo (D6): fijar uno sustituye al que hubiera.
  setComparacion: (comparacion) => set({ comparacion }),
  quitarComparacion: () => set({ comparacion: null }),
});
