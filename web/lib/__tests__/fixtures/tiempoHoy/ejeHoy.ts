/* eslint-disable @typescript-eslint/ban-ts-comment -- copia tal cual del código de hoy, sin tipos de su época: ver la línea siguiente */
// @ts-nocheck -- los escritores del tiempo de HOY que vivían en hooks (`origin/main` 2c452a46, antes de D8), copiados TAL CUAL como funciones para la prueba diferencial del tiempo único (`lib/__tests__/tiempoDiferencial.test.ts`): `irAAnio`, `irAEleccion` e `irAHermana` de `lib/query/useEjeTiempo.ts`, el cuerpo de los dos efectos de `useLineaTemporalUnica` y `estadoVistaDe` de `lib/vista/useVistaUrl.ts`. Solo cambia de dónde salen los valores del render (`v`) y los setters (`st.getState()`). No se edita.
import { metricaCoropleta } from "@/lib/core/datoActivo";
import { asOfDeAnio } from "./asOfHoy";
import { anioAlCambiarDeMapa, aplicarAnio } from "./ejeTiempoHoy";
import { esPestanaAnalisis } from "@/components/workbench/disposicion";

/** `irAAnio` de `useEjeTiempo` (con el `ctx` y el `dato` del render). */
export function irAAnioHoy(st, v, destino) {
  const { setAsOf, setDato, setEleccionId, setAnioEje } = st.getState();
  const dato = v.dato;
  const ctx = v.ctx;
  const cambio = aplicarAnio(destino, ctx);
  if (cambio.asOf !== undefined) setAsOf(cambio.asOf);
  // Sin coropleta (sin dato, o el resultado) no hay periodo que escribir: acabaría en la URL.
  if (cambio.periodo !== undefined && metricaCoropleta(dato.metrica) !== null) setDato({ periodo: cambio.periodo });
  if (cambio.eleccionId !== undefined) setEleccionId(cambio.eleccionId);
  // El último: cambiar de elección suelta el cursor (`setEleccionId`).
  setAnioEje(cambio.anioEje);
}

/** `irAEleccion` de `useEjeTiempo`. */
export function irAEleccionHoy(st, v, id, anioDeLaEleccion) {
  const { setAsOf, setEleccionId, setAnioEje } = st.getState();
  if (v.mapaConTiempo) setAsOf(asOfDeAnio(anioDeLaEleccion));
  setEleccionId(id);
  setAnioEje(anioDeLaEleccion);
}

/** `irAHermana` de `useEjeTiempo`. */
export function irAHermanaHoy(st, v, e, anioDeLaEleccion) {
  const { setAsOf, elegirEleccion, setAnioEje } = st.getState();
  if (v.mapaConTiempo) setAsOf(asOfDeAnio(anioDeLaEleccion));
  elegirEleccion(e);
  setAnioEje(anioDeLaEleccion);
}

/** El primer efecto de `useLineaTemporalUnica` (con los valores del render `v`). */
export function efectoVistoHoy(st, v) {
  const { anio, anioSabido } = v;
  const vistaUrlPendiente = v.vistaUrlPendiente;
  const pendiente = v.anioPendiente;
  if (vistaUrlPendiente || !anioSabido || pendiente !== null) return false;
  if (st.getState().anioVisto !== anio) {
    st.getState().setAnioVisto(anio);
    return true;
  }
  return false;
}

/** El segundo efecto de `useLineaTemporalUnica`. */
export function efectoPendienteHoy(st, v) {
  const { modo, ejeDeDatos, elecciones } = v;
  const pendiente = v.anioPendiente;
  const hayElecciones = elecciones.length > 0;
  if (pendiente === null) return false;
  // Con el eje de las elecciones, el año se resuelve cuando ya se sabe cuáles hay.
  if (!ejeDeDatos && !hayElecciones) return false;
  st.getState().setAnioPendiente(null);
  irAAnioHoy(st, v, anioAlCambiarDeMapa(pendiente, modo, elecciones));
  return true;
}

/** `estadoVistaDe` de `useVistaUrl`. */
export function estadoVistaDeHoy(s) {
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
    vuelta: s.vuelta ?? 1,
    tier: s.tier ?? 1,
    anioEje: s.anioEje ?? null,
    selectedCodigo: s.selectedCodigo ?? null,
    // El panel solo forma parte de la vista cuando se ve y enseña análisis: el
    // Inspector habla de la ubicación, que el enlace ya lleva.
    panel: s.wbVista !== "mapa" && esPestanaAnalisis(s.wbPanelTab) ? s.wbPanelTab : null,
  };
}
