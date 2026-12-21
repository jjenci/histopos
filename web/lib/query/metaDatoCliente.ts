/**
 * Segundo intento de los metadatos del dato en el navegador (`lib/core/metaDato.ts`).
 *
 * Lo normal es que el script de arranque (`/api/indicadores?meta=js`, `app/raiz.tsx`) haya
 * dejado el bloque antes del bundle. Si falló (la BD tardó más que el tope, la red se cortó),
 * el registro está vacío y nada se agrega, no se traducen alias ni hay atajos. El catálogo
 * completo trae el mismo bloque, pero tarda segundos y solo se pide cuando hace falta: esto lo
 * vuelve a pedir solo, pequeño (`?meta=1`), al montar la app.
 *
 * El bloque trae también las cartografías con fecha (`lib/core/cartografias.ts`, fase 4, D9), de
 * las que depende el estado inicial de una `fr=` y la fecha que se pide: sin ellas (el script falló,
 * o llegó uno anterior a D9 de la caché) también se pide, y el mapa espera a tenerlas
 * (`EsperarCartografias`, con `esperarCartografias`): si `?meta=1` falla también (el servidor arrancó
 * con la BD lenta y las dos chocan con el mismo tope), se vuelve a pedir con una espera que crece
 * (1, 2, 4, 8 s y luego cada 10 s) hasta que conteste. Una respuesta buena acaba la espera aunque no
 * traiga la lista (sin tablas de cartografía, `[]`): no se pide en bucle. Una sola petición a la vez
 * aunque la pidan los dos.
 */
import { metaDatoDe, metaDatoRegistrado, registrarMetaDato } from "@/lib/core/metaDato";
import { cartografiasRegistradas } from "@/lib/core/cartografias";

export const URL_META = "/api/indicadores?meta=1";

let enCurso: Promise<boolean> | null = null;
let esperando: Promise<void> | null = null;
/** Llegó un bloque bueno de `?meta=1` (con lista o sin ella): no se vuelve a esperar. */
let respondido = false;

/** ¿Falta algo del bloque que solo trae el arranque o `?meta=1`? */
export function faltaBloqueDeArranque(): boolean {
  return !metaDatoRegistrado() || !cartografiasRegistradas();
}

/** ¿Contestó ya `?meta=1` con un bloque bueno? Si contestó sin la lista, no hay más que esperar. */
export function bloqueDeArranqueRespondido(): boolean {
  return respondido;
}

/** Pide el bloque si falta. `true` si al acabar hay bloque. Nunca lanza. Una petición a la vez. */
export function pedirMetaDatoSiFalta(pedir: typeof fetch = fetch): Promise<boolean> {
  if (!faltaBloqueDeArranque()) return Promise.resolve(true);
  enCurso ??= (async () => {
    try {
      const r = await pedir(URL_META);
      if (!r.ok) return false;
      const meta = metaDatoDe(await r.json());
      if (!meta) return false;
      // Si mientras tanto llegó el catálogo con el mismo bloque, registrarlo otra vez no cuenta.
      registrarMetaDato(meta);
      respondido = true;
      return true;
    } catch {
      return false;
    } finally {
      enCurso = null;
    }
  })();
  return enCurso;
}

/** Lo que se espera antes del intento `n` (el primero, el 1, sale sin esperar): 1, 2, 4, 8 y luego 10 s. */
export function esperaAntesDelIntento(n: number): number {
  return n <= 1 ? 0 : Math.min(1000 * 2 ** (n - 2), 10_000);
}

const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Pide `?meta=1` hasta tener la lista de cartografías o una respuesta buena sin ella, con la espera de
 * `esperaAntesDelIntento` entre fallos. Nunca lanza. Una sola espera a la vez.
 */
export function esperarCartografias(pedir: typeof fetch = fetch, esperar: (ms: number) => Promise<void> = dormir): Promise<void> {
  esperando ??= (async () => {
    for (let n = 1; !cartografiasRegistradas() && !respondido; n++) {
      if (n > 1) await esperar(esperaAntesDelIntento(n));
      await pedirMetaDatoSiFalta(pedir);
    }
  })().finally(() => {
    esperando = null;
  });
  return esperando;
}

/** Solo para tests: vuelve al estado de una página recién abierta. */
export function olvidarRespuestaDeArranque(): void {
  respondido = false;
}
