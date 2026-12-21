/**
 * Pulsación larga en táctil: mantener el dedo quieto sobre una ubicación abre su menú de
 * acciones, el mismo que el clic derecho (diseño §8). En iOS no existe el `contextmenu`, y
 * en Android el navegador lo lanza él solo al mantener el dedo y después un `click` al
 * soltarlo, que cerraría el menú recién abierto: de ahí `suprimeHasta`, la marca hasta la
 * que quien instala esto ignora esos eventos sintéticos.
 *
 * Puro (sin MapLibre ni DOM): recibe los puntos y los relojes, para probarse con
 * temporizadores falsos. Quien lo usa le pasa los eventos `touchstart` / `touchmove` /
 * `touchend` / `touchcancel` del mapa.
 */

export interface Punto {
  x: number;
  y: number;
}

export interface OpcionesPulsacionLarga<T> {
  /** Qué hacer al cumplirse: con el punto donde empezó y la carga que llevaba. */
  alDisparar: (punto: Punto, carga: T) => void;
  /** Cuánto hay que mantener el dedo, en ms. */
  duracionMs?: number;
  /** Cuánto puede moverse el dedo sin que deje de ser una pulsación, en px. */
  toleranciaPx?: number;
  /** Cuánto se ignoran, tras disparar, el `contextmenu` y el `click` sintéticos, en ms. */
  supresionMs?: number;
  ahora?: () => number;
  programar?: (fn: () => void, ms: number) => unknown;
  cancelar?: (id: unknown) => void;
}

export const DURACION_PULSACION_MS = 500;
export const TOLERANCIA_PULSACION_PX = 8;
export const SUPRESION_PULSACION_MS = 1000;

export interface PulsacionLarga<T> {
  /** Un dedo se posa en `punto` sobre algo que lleva `carga`. Un segundo dedo cancela. */
  empezar: (punto: Punto, carga: T, dedos?: number) => void;
  /** El dedo se mueve: más de la tolerancia, ya no es una pulsación. */
  mover: (punto: Punto, dedos?: number) => void;
  /** El dedo se levanta antes de tiempo. */
  terminar: () => void;
  cancelar: () => void;
  /** Hasta cuándo (reloj de `ahora`) hay que ignorar `contextmenu` y `click`. */
  suprimeHasta: () => number;
}

export function crearPulsacionLarga<T>({
  alDisparar,
  duracionMs = DURACION_PULSACION_MS,
  toleranciaPx = TOLERANCIA_PULSACION_PX,
  supresionMs = SUPRESION_PULSACION_MS,
  ahora = () => performance.now(),
  programar = (fn, ms) => setTimeout(fn, ms),
  cancelar = (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
}: OpcionesPulsacionLarga<T>): PulsacionLarga<T> {
  let pendiente: { id: unknown; origen: Punto; carga: T } | null = null;
  let supresion = -Infinity;

  const anular = () => {
    if (!pendiente) return;
    cancelar(pendiente.id);
    pendiente = null;
  };

  return {
    empezar(punto, carga, dedos = 1) {
      anular();
      if (dedos !== 1) return;
      const origen = { x: punto.x, y: punto.y };
      const id = programar(() => {
        pendiente = null;
        supresion = ahora() + supresionMs;
        alDisparar(origen, carga);
      }, duracionMs);
      pendiente = { id, origen, carga };
    },
    mover(punto, dedos = 1) {
      if (!pendiente) return;
      const dx = punto.x - pendiente.origen.x;
      const dy = punto.y - pendiente.origen.y;
      if (dedos !== 1 || Math.hypot(dx, dy) > toleranciaPx) anular();
    },
    terminar: anular,
    cancelar: anular,
    suprimeHasta: () => supresion,
  };
}
