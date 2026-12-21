"use client";

/**
 * EL ORDEN EN QUE SE DECIDE LA VISTA AL ARRANCAR, en un solo sitio.
 *
 *   1. Se rehidrata el navegador (`persist`, clave `datamaps-layout`).
 *   2. Si la URL trae vista, MANDA ELLA sobre la pregunta: dato, ámbito, nivel,
 *      periodo, lente y la ubicación abierta.
 *   3. Los muebles siguen siendo del receptor (sección abierta, vista del lienzo,
 *      preajustes del inspector, tema). El enlace no le recoloca la casa. Las únicas
 *      excepciones son el panel de análisis —si lo compartido ES la tabla/series/
 *      scatter, el enlace lo abre, porque si no, no enseña su asunto— y `?vista=`
 *      (tarea 15): una vista con nombre ES la pregunta más su ficha del Inspector y su
 *      pestaña, así que el enlace sí los fija. Con `vista=` Y una pregunta en la URL
 *      (una recarga, o un enlace escrito a mano) manda la pregunta, como con `e=`.
 *   4. Se SUSPENDE lo que el receptor tenga persistido y cambie lo que pinta el
 *      mapa —las ubicaciones fusionadas y las opciones de dibujo—, porque si no,
 *      dos personas verían mapas distintos desde el mismo enlace. Es visible y
 *      reversible: el chip de «enlace compartido» lo deshace.
 *
 * A partir de ahí la URL se mantiene al día con `history.replaceState` (no
 * `router.replace`: remontaría el árbol y el mapa es un singleton).
 *
 * DOS COSAS QUE ESTE ORDEN TIENE QUE GARANTIZAR:
 *
 *   · La suspensión del punto 4 no puede tocar el `localStorage` del receptor: se
 *     hace con la persistencia EN PAUSA (`lib/store/persistencia.ts`), y por eso
 *     «Volver a lo mío» encuentra lo suyo intacto.
 *   · Como la app escribe su propia URL, recargar la pestaña trae parámetros de
 *     vista sin ser un enlace ajeno. Se distingue con una marca en `sessionStorage`
 *     (la última URL que escribió ESTA pestaña): si coincide, es una recarga, y lo
 *     del usuario ni se suspende ni se pisa.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useAppStore } from "@/lib/store";
import { cargarEscenario } from "@/lib/query/useEscenarios";
import { pausarPersistencia, reanudarPersistencia } from "@/lib/store/persistencia";
import { esWorkspaceVigente, SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import { tierDeResultado, vueltaDeResultado } from "@/lib/dominios/electoral/resultado";
import { esPestanaAnalisis } from "@/components/workbench/disposicion";
import type { AppState, WbDrawerTab } from "@/lib/store/types";
import { cartografiaDe, tieneInterpretacion } from "@/lib/core/cartografia";
import { esCodigoHistLegado } from "@/lib/dominios/historico/codigoHist";
import { canonizarSelHist } from "./selHistLegado";
import {
  APLICAR_ENLACE,
  P,
  firmaPregunta,
  firmaPreguntaDe,
  hayPregunta,
  hayVista,
  parcheDeEnlace,
  paramsAVista,
  vistaAParams,
  type EstadoVista,
  type VistaLeida,
} from "./urlVista";
import { resolverVista, VISTA_ANTERIOR } from "./resolverVista";
import { localeDelDocumento, t } from "@/lib/i18n";

export interface EstadoEnlace {
  /** Se está viendo un enlace ajeno, con el dibujo propio en pausa. */
  activo: boolean;
  /** Resolviendo un `?e=` contra la BD. */
  cargando: boolean;
  /** El enlace apuntaba a un escenario que no existe, o la red falló. */
  error: string | null;
  /**
   * El receptor tenía algo suyo guardado que el enlace aparta. Un primer visitante no:
   * no hay «lo mío» al que volver, el enlace es su punto de partida y lo que haga desde
   * ahí se guarda como suyo.
   */
  conLoSuyo: boolean;
}

/** Lee del store solo lo que compone la URL. */
function leerEstadoVista(): EstadoVista {
  return estadoVistaDe(useAppStore.getState());
}

/** Lo que compone la URL, de un estado dado. Pura: la pestaña JSON la usa como
 *  selector para enseñar la URL de la vista sin leer `window.location`. */
export function estadoVistaDe(s: AppState): EstadoVista {
  return {
    eleccionId: s.eleccionId,
    nivel: s.nivel,
    lens: s.lens,
    dato: s.dato,
    autocompletar: s.autocompletar,
    drillPath: s.drillPath,
    expandidas: s.expandidas,
    colapsadas: s.colapsadas,
    modoLibre: s.modoLibre,
    fuenteFronteras: s.fuenteFronteras,
    segundaOpinion: s.segundaOpinion,
    asOf: s.asOf,
    representacion: s.representacion,
    fronterasVisibles: s.fronterasVisibles,
    comparacion: s.comparacion,
    // La vuelta y el tier del resultado que se mira (`vu`, `ti`): los de su medida.
    vuelta: vueltaDeResultado(s.resultado),
    tier: tierDeResultado(s.resultado),
    anioEje: s.anioEje ?? null,
    selectedCodigo: s.selectedCodigo ?? null,
    // El panel solo forma parte de la vista cuando se ve y enseña análisis: el
    // Inspector habla de la ubicación, que el enlace ya lleva.
    panel: s.wbVista !== "mapa" && esPestanaAnalisis(s.wbPanelTab) ? s.wbPanelTab : null,
  };
}

/** Un `?e=` a un escenario guardado con una versión anterior de la aplicación (otro schema). */
class EscenarioAnterior extends Error {}

/** Aplica lo leído de la URL. Un solo `set` por bloque, como `aplicarWorkspace`. */
function aplicarLeida(leida: VistaLeida, suspenderDibujo: boolean) {
  const st = useAppStore.getState();
  st.aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista }, APLICAR_ENLACE);
  useAppStore.setState(parcheDeEnlace(leida, suspenderDibujo));
  abrirPanel(leida);
}

function abrirPanel(leida: VistaLeida) {
  if (!leida.panel) return;
  useAppStore.getState().setWbPanelTab(leida.panel as WbDrawerTab);
}

/**
 * La recarga de la propia pestaña: la URL repone la navegación (nivel, ámbito,
 * elección…), que no se persiste, y lo persistido se queda como estaba.
 * `aplicarWorkspace` vacía las fusiones y las reasignaciones (con sus unidades
 * virtuales) y lee el dato de la URL, que no sabe expresarlos todos; se reponen los
 * del navegador, el dato solo si es el mismo
 * que la URL nombra (otra pestaña pudo cambiar el persistido después).
 */
function aplicarRecarga(leida: VistaLeida) {
  const { fusiones, reasignaciones, virtuales, dato, datosSeleccion, datoEnMapa } =
    useAppStore.getState();
  aplicarLeida(leida, false);
  const tras = leerEstadoVista();
  const mismoDato =
    vistaAParams({ ...tras, dato }).toString() === vistaAParams(tras).toString();
  // El dato va con su selección: la entrada del mapa es el propio dato.
  useAppStore.setState({
    fusiones,
    reasignaciones,
    virtuales,
    ...(mismoDato ? { dato, datosSeleccion, datoEnMapa } : {}),
  });
}

/**
 * Un enlace viejo al mapa histórico (`sel=Q…`, `sel=ohm:…`, y desde la fase 3, C3, `sel=ESP` o
 * `sel=entidad:id:N`) se traduce al código canónico en segundo plano: el mapa nombra cada
 * entidad por su clave (`id:N`), y con el código viejo la selección no resaltaría nada. Se aplica SOLO si la selección
 * sigue siendo la del enlace cuando llega la respuesta (el usuario pudo pulsar otra
 * cosa entretanto); un 404 la deja como estaba. La URL se reescribe sola porque el
 * escritor está suscrito al store.
 */
function traducirSelHistLegado(sigueVivo: () => boolean) {
  const { fuenteFronteras, selectedCodigo, asOf } = useAppStore.getState();
  // Los códigos viejos son de las unidades de la interpretación por defecto: una cartografía con
  // fecha sin interpretación propia.
  const c = cartografiaDe(fuenteFronteras);
  if (!c?.conFecha || tieneInterpretacion(c) || !selectedCodigo) return;
  if (!esCodigoHistLegado(selectedCodigo)) return;
  void canonizarSelHist(selectedCodigo, asOf).then((canonico) => {
    if (!canonico || !sigueVivo()) return;
    const st = useAppStore.getState();
    if (st.selectedCodigo !== selectedCodigo) return;
    st.select(canonico);
  });
}

/**
 * Tras una recarga (o un enlace con pregunta) que lleva `vista=`, la vista vuelve a ser
 * la activa si su pregunta es la de la URL: el menú la marca y el escritor sigue
 * llevando `vista=`. Una de fábrica es síncrona; una guardada espera a la red y solo se
 * repone si nadie ha aplicado otra vista mientras tanto ni la pregunta ha cambiado.
 */
function restaurarVistaActiva(id: string | null, sigueVivo: () => boolean) {
  if (!id) return;
  const firma = firmaPreguntaDe(useAppStore.getState());
  void resolverVista(id).then((r) => {
    if (!r || r === VISTA_ANTERIOR || !sigueVivo()) return;
    const st = useAppStore.getState();
    if (st.vistaActiva || firmaPreguntaDe(st) !== firma) return;
    useAppStore.setState({
      vistaActiva: {
        origen: r.origen,
        id: r.paquete.id,
        nombre: r.paquete.nombre,
        firma,
        paquete: r.paquete,
        reconciliada: false,
      },
    });
  });
}

/** La última URL que escribió esta pestaña (ver la cabecera). */
export const CLAVE_URL_PROPIA = "datamaps-url-propia";

/**
 * ¿Guardó este navegador algo del usuario? Haber cerrado la tarjeta de bienvenida no
 * cuenta (es lo único que conserva «Resetear todo»): no es trabajo que un enlace aparte.
 */
function hayEstadoPropio(): boolean {
  try {
    const crudo = localStorage.getItem("datamaps-layout");
    if (crudo === null) return false;
    const state = (JSON.parse(crudo) as { state?: Record<string, unknown> } | null)?.state;
    return !!state && Object.keys(state).some((k) => k !== "onboardingDismissed");
  } catch {
    return false;
  }
}

function esUrlPropia(params: URLSearchParams): boolean {
  try {
    return sessionStorage.getItem(CLAVE_URL_PROPIA) === params.toString();
  } catch {
    return false;
  }
}

function marcarUrlPropia(query: string) {
  try {
    sessionStorage.setItem(CLAVE_URL_PROPIA, query);
  } catch {
    /* almacenamiento no disponible */
  }
}

export function useVistaUrl() {
  const [enlace, setEnlaceBase] = useState<EstadoEnlace>({
    activo: false,
    cargando: false,
    error: null,
    conLoSuyo: true,
  });
  /** Si hay «lo mío» se decide UNA vez, al arrancar; el resto de cambios lo conservan. */
  const setEnlace = useCallback(
    (e: Omit<EstadoEnlace, "conLoSuyo">) => setEnlaceBase((prev) => ({ ...e, conLoSuyo: prev.conLoSuyo })),
    [],
  );
  /** Hasta que el arranque no termina, NADIE escribe la URL. */
  const listo = useRef(false);
  /** Los params cortos tal y como quedaron al resolver un `?e=`. */
  const refEscenario = useRef<{ id: string; version?: number; firma: string } | null>(null);
  const ultimaUrl = useRef<string | null>(null);
  /** Se mira un enlace ajeno: la persistencia está en pausa y la URL no es «propia». */
  const ajeno = useRef(false);
  /** El escritor de la URL (lo define el efecto de abajo); «Volver a lo mío» lo llama. */
  const escribirUrl = useRef<() => void>(() => {});

  // ── Arranque: navegador primero, enlace después ────────────────────────────
  useEffect(() => {
    let vivo = true;
    const params = new URLSearchParams(window.location.search);
    const conVista = hayVista(params);
    const vistaParam = params.get(P.vista);
    // Antes de rehidratar (y antes de que nada escriba): ¿hay algo del usuario guardado?
    const conLoSuyo = hayEstadoPropio();
    // Fin del arranque: a partir de aquí la vista es la definitiva. Además de dejar
    // escribir la URL, LIBERA la carga de datos, que espera a saber qué se va a mirar
    // de verdad (ver `vistaUrlPendiente`).
    const terminar = () => {
      listo.current = true;
      useAppStore.getState().marcarVistaUrlAplicada();
    };

    void (async () => {
      // `rehydrate()` es síncrono con localStorage, pero devuelve promesa si el
      // almacenamiento fuese asíncrono: esperarla mantiene el orden garantizado.
      await Promise.resolve(useAppStore.persist.rehydrate());
      if (!vivo) return;

      if (!conVista) {
        reanudarPersistencia();
        terminar();
        return;
      }

      const leida = paramsAVista(params);
      // Recarga de lo que esta misma pestaña escribió: no es un enlace ajeno.
      const propia = esUrlPropia(params);
      // Un primer visitante no tiene nada que apartar: el enlace pasa a ser lo suyo (se
      // guarda, y su URL es la propia de la pestaña), sin «Volver a lo mío».
      ajeno.current = !propia && conLoSuyo;
      if (!propia) setEnlaceBase((prev) => ({ ...prev, conLoSuyo }));
      // Antes de aplicar nada: lo que sigue sustituye lo del receptor en memoria.
      if (ajeno.current) pausarPersistencia();
      let escenarioCargado = false;

      if (leida.escenario) {
        if (!propia) setEnlace({ activo: true, cargando: true, error: null });
        try {
          const esc = await cargarEscenario(leida.escenario.id, leida.escenario.version);
          if (!vivo) return;
          // Uno guardado con una versión anterior de la aplicación no se abre: el chip del
          // enlace dice por qué (sin pasar por `aplicarWorkspace`, que lo diría en un aviso).
          if (!esWorkspaceVigente(esc.payload)) throw new EscenarioAnterior();
          useAppStore.getState().aplicarWorkspace(esc.payload);
          useAppStore.getState().setEscenarioActivo({
            id: esc.id,
            nombre: esc.nombre,
            version: esc.numero,
          });
          // La pregunta del enlace, SOLO si el enlace trae una DISTINTA de la del
          // escenario. Un `?e=` pelado la toma del escenario, y la URL que la app
          // escribe tras cargarlo repite la suya: reaplicarla desde la URL la
          // degradaría a lo que la URL sabe expresar (adiós a la lente de consulta).
          // Cuando sí es otra, cambia la pregunta y nada más: las fusiones y las
          // reasignaciones son del escenario y `aplicarWorkspace` las vaciaría.
          const delEscenario = firmaPregunta(vistaAParams(leerEstadoVista()));
          if (hayPregunta(params) && firmaPregunta(params) !== delEscenario) {
            const { fusiones, reasignaciones, virtuales } = useAppStore.getState();
            useAppStore.getState().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista }, APLICAR_ENLACE);
            useAppStore.setState({ fusiones, reasignaciones, virtuales });
          }
          // La ubicación abierta y el panel sí se reponen siempre: el escenario no
          // los guarda (`aplicarWorkspace` los anula por efímeros).
          useAppStore.setState(parcheDeEnlace(leida, false));
          abrirPanel(leida);
          escenarioCargado = true;
          if (!propia) setEnlace({ activo: true, cargando: false, error: null });
        } catch (e) {
          if (!vivo) return;
          // Sin escenario, la pregunta que el enlace formula por sí mismo sigue
          // valiendo: se enseña como la de un enlace corto (o como una recarga, si
          // la URL es de esta pestaña) en vez de dejar al receptor en su vista con
          // un aviso que no le dice qué se le quiso enseñar.
          if (hayPregunta(params)) {
            if (propia) aplicarRecarga(leida);
            else aplicarLeida(leida, true);
          }
          setEnlace({
            activo: true,
            cargando: false,
            error: t(
              e instanceof EscenarioAnterior ? "datos.vista.escenarioAnterior" : "datos.vista.enlaceRoto",
              undefined,
              localeDelDocumento(),
            ),
          });
        }
      } else if (vistaParam && !hayPregunta(params)) {
        // Un enlace a una VISTA con nombre, sin pregunta propia: la pregunta, el
        // Inspector y la pestaña salen de la vista. Cuenta como enlace ajeno.
        if (!propia) setEnlace({ activo: true, cargando: true, error: null });
        const resuelta = await resolverVista(vistaParam);
        if (!vivo) return;
        if (resuelta && resuelta !== VISTA_ANTERIOR) {
          useAppStore.getState().aplicarVista(resuelta.paquete, { origen: resuelta.origen });
          // Fusiones y opciones de dibujo del receptor, en pausa como en cualquier enlace. La
          // selección, con el nivel de la vista ya aplicada (no con el de antes de aplicarla).
          const { nivel } = useAppStore.getState();
          useAppStore.setState(parcheDeEnlace({ selectedCodigo: leida.selectedCodigo, vista: { nivel } }, !propia));
          // El Deshacer de una vista recibida por enlace no tiene a qué volver.
          useAppStore.setState({ vistaAnterior: null });
          abrirPanel(leida);
          if (!propia) setEnlace({ activo: true, cargando: false, error: null });
        } else {
          const motivo = resuelta === VISTA_ANTERIOR ? "datos.vista.vistaAnterior" : "datos.vista.vistaBorrada";
          setEnlace({ activo: true, cargando: false, error: t(motivo, undefined, localeDelDocumento()) });
        }
      } else if (propia) {
        aplicarRecarga(leida);
        restaurarVistaActiva(vistaParam, () => vivo);
      } else {
        aplicarLeida(leida, true);
        setEnlace({ activo: true, cargando: false, error: null });
        restaurarVistaActiva(vistaParam, () => vivo);
      }

      // Solo si el escenario cargó: si no, la URL seguiría arrastrando un `e=` muerto.
      refEscenario.current =
        leida.escenario && escenarioCargado
          ? {
              id: leida.escenario.id,
              ...(leida.escenario.version !== undefined ? { version: leida.escenario.version } : {}),
              firma: vistaAParams(leerEstadoVista()).toString(),
            }
          : null;
      // Con un enlace ajeno la persistencia sigue en pausa hasta «Volver a lo mío».
      if (!ajeno.current) reanudarPersistencia();
      terminar();
      traducirSelHistLegado(() => vivo);
    })();

    return () => {
      vivo = false;
    };
  }, [setEnlace]);

  // ── Mantener la URL al día ─────────────────────────────────────────────────
  useEffect(() => {
    const escribir = () => {
      if (!listo.current) return;
      const params = vistaAParams(leerEstadoVista());
      // El `?e=&v=` sobrevive mientras la vista siga siendo exactamente la que
      // cargó ese escenario; en cuanto el usuario toca algo deja de describirla y
      // el enlace pasa a ser el corto.
      const ref = refEscenario.current;
      if (ref && ref.firma === params.toString()) {
        params.set("e", ref.id);
        if (ref.version !== undefined) params.set("v", String(ref.version));
      }
      // Igual con una vista con nombre: `vista=` sobrevive mientras la pregunta siga
      // siendo la que la vista dejó; en cuanto el usuario toca algo, el enlace es el corto.
      const activa = useAppStore.getState().vistaActiva;
      if (activa && activa.firma === firmaPregunta(params)) params.set(P.vista, activa.id);
      const query = params.toString();
      if (query === ultimaUrl.current) return;
      ultimaUrl.current = query;
      if (!ajeno.current) marcarUrlPropia(query);
      window.history.replaceState(
        null,
        "",
        query ? `${window.location.pathname}?${query}` : window.location.pathname,
      );
    };

    escribirUrl.current = escribir;
    // Un `setState` del store por interacción; escribir es barato (comparación de
    // cadenas + replaceState) y así la URL nunca va por detrás de lo que se ve.
    const desuscribir = useAppStore.subscribe(escribir);
    escribir();
    return desuscribir;
  }, []);

  /**
   * Devuelve al receptor lo suyo: su localStorage, y la URL de lo que se ve después.
   * No una URL vacía: la navegación (nivel, ámbito, elección) no se persiste y sigue
   * siendo la del enlace, así que `/` a secas mentiría sobre lo que hay en pantalla
   * —y recargar abriría otra vista—.
   */
  const volverALoMio = useCallback(async () => {
    await Promise.resolve(useAppStore.persist.rehydrate());
    ajeno.current = false;
    reanudarPersistencia();
    refEscenario.current = null;
    ultimaUrl.current = null;
    // La vista aplicada por el enlace no es «lo mío».
    useAppStore.setState({ vistaActiva: null, vistaAnterior: null, avisosVista: [] });
    setEnlace({ activo: false, cargando: false, error: null });
    escribirUrl.current();
  }, [setEnlace]);

  return { enlace, volverALoMio };
}
