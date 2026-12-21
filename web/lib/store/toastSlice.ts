/**
 * La cola de avisos (toasts): «guardado como v3», «enlace copiado», «no se pudo guardar».
 *
 * Es un store de zustand PROPIO y pequeño, no un slice más de `useAppStore`, aunque viva
 * en esta carpeta y se llame así por el plan. Tres razones:
 *
 * - Un aviso no es estado del análisis. No se persiste, no entra en el workspace, ni en el
 *   escenario, ni en la URL. Fuera de `AppState` no hay que acordarse de dejarlo fuera de
 *   `partialize`, de `capturarWorkspace` ni de `resetearTodo`: no puede colarse.
 * - Lo usan pantallas que no son el workbench (Admin, Ingesta). Importar `@/lib/store`
 *   crea el store grande y toca `localStorage` al cargar; para enseñar un aviso no hace
 *   falta nada de eso.
 * - Las pruebas que sustituyen `@/lib/store` por un doble (casi todas las de componentes)
 *   siguen teniendo avisos de verdad, porque este módulo es otro.
 *
 * Se usa desde fuera de React (`avisar(...)` en un `catch`) o como hook
 * (`useToastStore`). Lo pinta `ToastViewport` (`components/ui/Toast.tsx`), montado una
 * sola vez en `app/providers.tsx`.
 */
import { create } from "zustand";

export type TonoAviso = "info" | "ok" | "error";

export interface AccionAviso {
  /** Texto del botón («Reintentar», «Deshacer», «Ver en el mapa»). */
  etiqueta: string;
  /** Se ejecuta al pulsar; después el aviso se cierra solo. */
  alPulsar: () => void;
}

export interface Aviso {
  id: string;
  tono: TonoAviso;
  mensaje: string;
  accion?: AccionAviso;
  /** No caduca: se queda hasta que se cierra. Los de error lo son siempre. */
  persistente?: boolean;
  /**
   * Cuánto dura si caduca solo; por defecto `DURACION_AVISO_MS`. Un «Deshacer» pide más
   * margen (10 s, §6.11): hay que leer el aviso y llegar al botón.
   */
  duracionMs?: number;
  /**
   * Error que acaba de provocar el usuario (guardar, borrar…): se anuncia con
   * `role="alert"`, que interrumpe. Sin esto, todo aviso va por la región `polite`
   * (§9.2: `alert` solo si lo dispara el usuario). Solo tiene efecto con `tono: "error"`.
   */
  alerta?: boolean;
  /**
   * Cambia cada vez que el aviso se (re)publica, aunque el `id` sea el mismo: es lo que
   * reinicia su cuenta atrás. Lo pone el store.
   */
  serie: number;
}

export type AvisoNuevo = Omit<Aviso, "id" | "serie"> & {
  /**
   * Un id fijo hace que el aviso SUSTITUYA al que ya lo tenga en vez de apilarse: copiar
   * tres veces seguidas da un «Enlace copiado», no tres.
   */
  id?: string;
};

/** Como mucho tres a la vez (§5.1): más que eso ya no se lee, tapa el mapa. */
export const MAX_AVISOS = 3;
/** Lo que dura un aviso que no es de error ni persistente. */
export const DURACION_AVISO_MS = 6000;

/** ¿Se queda hasta que alguien lo cierra? */
export function esFijo(a: Pick<Aviso, "tono" | "persistente">): boolean {
  return a.tono === "error" || a.persistente === true;
}

interface ToastState {
  avisos: Aviso[];
  /** Publica un aviso y devuelve su id (para cerrarlo después con `cerrarAviso`). */
  avisar: (aviso: AvisoNuevo) => string;
  cerrarAviso: (id: string) => void;
  limpiarAvisos: () => void;
}

let contador = 0;

/**
 * Quita lo que sobre por arriba de `MAX_AVISOS`. Sale primero el más viejo de los que
 * caducan solos (iba a irse de todas formas); solo si todos son fijos, el más viejo. El
 * recién llegado (el último) no sale nunca: sería publicar algo que nadie llega a ver.
 */
function recortar(avisos: Aviso[]): Aviso[] {
  const lista = [...avisos];
  while (lista.length > MAX_AVISOS) {
    const anteriores = lista.slice(0, -1);
    const i = anteriores.findIndex((a) => !esFijo(a));
    lista.splice(i >= 0 ? i : 0, 1);
  }
  return lista;
}

export const useToastStore = create<ToastState>()((set) => ({
  avisos: [],
  avisar: (nuevo) => {
    contador += 1;
    const id = nuevo.id ?? `aviso-${contador}`;
    const aviso: Aviso = { ...nuevo, id, serie: contador };
    // El que repite id pasa al final (es el más reciente) con la cuenta atrás de cero.
    set((s) => ({ avisos: recortar([...s.avisos.filter((a) => a.id !== id), aviso]) }));
    return id;
  },
  cerrarAviso: (id) => set((s) => ({ avisos: s.avisos.filter((a) => a.id !== id) })),
  limpiarAvisos: () => set({ avisos: [] }),
}));

/** Atajo fuera de React: `avisar({ tono: "ok", mensaje: t("…") })`. */
export const avisar = (aviso: AvisoNuevo): string => useToastStore.getState().avisar(aviso);
export const cerrarAviso = (id: string): void => useToastStore.getState().cerrarAviso(id);
