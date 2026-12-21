"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Versión de los territorios para el mapa principal. La geometría se cachea dos
// veces: React Query la guarda sin caducidad y el navegador guarda la respuesta
// HTTP una hora (`/api/geom` manda max-age). Cuando /admin/territorios mueve un
// municipio o cambia un contorno, invalidar la consulta no basta —el navegador
// devolvería la respuesta vieja—: la URL tiene que cambiar. Por eso cada URL de
// geometría lleva `gv=<versión>` y, cuando la versión sube, se invalidan las
// consultas de territorio y se vuelven a pedir con la URL nueva. A la versión de
// los territorios se suma la de forma de la API (`lib/core/versionForma.ts`): un
// despliegue que cambia la forma de una respuesta también cambia la URL.
//
// LA MISMA URL EN CADA CARGA (fase 5, P13). La versión llega por la red, y lo que se
// pedía antes de que llegase salía sin `gv=`: según quién ganase la carrera, la misma
// geometría tenía una URL en la primera carga y otra en la recarga, y el navegador la
// volvía a bajar (0,3–1,2 MB) en vez de sacarla de su caché. Ahora:
//
//  · La vigilancia (`useVersionGeo`) pide la versión en su PRIMER RENDER, no en el efecto
//    de su consulta (`arrancarVersionGeo`): los efectos de los hijos —sus consultas—
//    corren antes que los del componente que la monta, así que la petición de la versión
//    salía la última de su tanda. Esa petición de arranque es la primera respuesta de la
//    consulta de la vigilancia: sigue habiendo UNA por carga.
//  · La versión se adopta en cuanto llega esa respuesta, sin esperar al efecto.
//  · Quien pide con `gv=` (`pedirConVersionGeo`) ESPERA a esa primera respuesta si aún
//    está en camino. Deja de esperar, y pide sin `gv=` como antes, si la petición falla o
//    si pasa el tope (`TOPE_ESPERA_VERSION_MS`). Si no hay nada que esperar, pide en el
//    acto, como siempre.
//
// Sin vigilancia montada (los tests, una pantalla que no la monte) no hay petición de
// arranque: no se espera ni se pide nada, y la URL va sin `gv=`.
//
// LA VERSIÓN RECORDADA. Esa espera, por corta que sea, cuesta: en la recarga todo sale de
// la caché del navegador, y la jerarquía, pedida un instante después de lo demás, quedaba
// detrás del render largo que arranca al llegar el catálogo (medido: medio segundo más
// hasta la leyenda). Por eso la última versión que dio el servidor se RECUERDA en el
// navegador (`localStorage`, `CLAVE_VERSION_GEO`) y el módulo nace con ella: con versión
// recordada nadie espera, las peticiones salen en el acto y con la misma URL que la vez
// anterior. La espera queda para la primera visita y para el navegador sin almacenamiento.
// La recordada puede haber quedado vieja (los territorios cambiaron entre dos visitas):
// es una versión «previa» como cualquier otra, y cuando el servidor da la suya, distinta,
// la vigilancia la adopta e invalida: lo pedido con la `gv=` vieja se vuelve a pedir.
// Con el servidor de versión caído, lo recordado sigue valiendo (la URL lleva su `gv=`).
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { VERSION_FORMA_API } from "@/lib/core/versionForma";
import { errorHttp, reintentarSiTransitorio } from "@/lib/query/errorHttp";

/** Donde se recuerda la última versión de los territorios (`localStorage`, como `datamaps-theme`). */
export const CLAVE_VERSION_GEO = "datamaps-version-geo";

/** Una versión de territorios que se puede recordar: un entero positivo. */
const esVersion = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

/**
 * La versión recordada, o 0 si no hay: en el servidor, sin almacenamiento (apagado, roto: lanza al
 * tocarlo) o con algo que no es un entero positivo (otra versión de la app, una mano ajena).
 */
function versionRecordada(): number {
  if (typeof window === "undefined") return 0;
  try {
    const crudo = localStorage.getItem(CLAVE_VERSION_GEO);
    if (crudo === null || !/^[1-9]\d*$/.test(crudo)) return 0;
    const v = Number(crudo);
    return esVersion(v) ? v : 0;
  } catch {
    return 0;
  }
}

/** Recuerda la versión que acaba de dar el servidor; una que no lo es (0: sin versión) borra la recordada. */
function recordar(v: number): void {
  if (typeof window === "undefined") return;
  try {
    if (esVersion(v)) localStorage.setItem(CLAVE_VERSION_GEO, String(v));
    else localStorage.removeItem(CLAVE_VERSION_GEO);
  } catch {
    /* almacenamiento no disponible: la versión vive solo en memoria, y la carga siguiente la espera */
  }
}

// Nace de lo recordado (ver la cabecera): en el navegador, al cargar el módulo; en el servidor, 0.
let versionActual = versionRecordada();

/**
 * Lo más que una petición espera a la primera versión, desde que la PRIMERA se pone a esperar.
 *
 * La respuesta es de unos 300 bytes, sin caché y de una consulta trivial, y se pide antes que
 * nada (en el render): lo normal es que ya esté cuando alguien la necesita, o que tarde un viaje
 * de ida y vuelta. El tope solo corre si el servidor de versión calla mientras lo demás contesta;
 * entonces el mapa arranca este tiempo más tarde, una vez por carga, y se pide sin `gv=` (lo de
 * antes: la caché HTTP puede servir hasta una hora una geometría anterior a un cambio de
 * territorios, y la recarga puede volver a bajarla). Dos segundos cubren un viaje en una red móvil
 * mala sin que la espera se note más que la propia descarga de la geometría en esa red. Cuenta
 * desde la primera que espera, y no desde el arranque, para que un hilo principal ocupado en la
 * hidratación (con la respuesta ya recibida y sin procesar) no lo agote.
 */
export const TOPE_ESPERA_VERSION_MS = 2000;

/** La petición de arranque de la versión (`arrancarVersionGeo`): una por carga. */
interface Arranque {
  peticion: Promise<number>;
  /** La consulta de la vigilancia ya la ha tomado como su primera respuesta. */
  tomada: boolean;
  /** Aún no se sabe: ni ha contestado ni ha vencido el tope. Mientras, `pedirConVersionGeo` espera. */
  abierta: boolean;
  /** Se cumple al cerrarse (nunca falla). */
  fin: Promise<void>;
  cerrar: () => void;
  tope: ReturnType<typeof setTimeout> | null;
}

let arranque: Arranque | null = null;

async function fetchVersion(): Promise<number> {
  const r = await fetch("/api/territorios/version");
  if (!r.ok) throw errorHttp(r.status);
  return (await r.json()).version as number;
}

/**
 * Pide la versión de los territorios ya (una vez por carga; después no hace nada) y la adopta en
 * cuanto llega. La llama la vigilancia en su render (ver la cabecera); en el servidor no pide.
 */
export function arrancarVersionGeo(): void {
  if (arranque || typeof window === "undefined") return;
  let soltar!: () => void;
  const fin = new Promise<void>((r) => (soltar = r));
  const a: Arranque = {
    peticion: fetchVersion(),
    tomada: false,
    abierta: true,
    fin,
    cerrar: () => {
      a.abierta = false;
      if (a.tope !== null) clearTimeout(a.tope);
      a.tope = null;
      soltar();
    },
    tope: null,
  };
  arranque = a;
  a.peticion.then(
    (v) => {
      // La primera solo se adopta (y se recuerda). Si ya hay una —la recordada de otra carga—, no
      // se toca aquí: la vigilancia la compara en su efecto, y si es distinta la adopta e invalida.
      // Adoptarla ya dejaría sin invalidar lo que se pidió con la vieja.
      if (arranque === a && !versionActual && v) {
        versionActual = v;
        recordar(v);
      }
      a.cerrar();
    },
    // Sin versión (la red, un 4xx, un 5xx): quien espera sigue sin `gv=`. El reintento de un fallo
    // pasajero es de la consulta de la vigilancia, que recibe este mismo error.
    () => a.cerrar(),
  );
}

/**
 * Añade `gv=` a una URL de geometría o jerarquía: la versión de los territorios MÁS la versión de forma
 * de la API (`VERSION_FORMA_API`, fase 7, R12), para que un despliegue que cambia la forma de una
 * respuesta no reciba la vieja de la caché HTTP. Sin versión de territorios (nadie la vigila: los
 * tests; el servidor de versión no contesta), la URL no cambia. Es la versión de AHORA: quien pide
 * no la llama, usa `pedirConVersionGeo`, que espera a la primera.
 */
function conVersionGeo(url: string): string {
  if (!versionActual) return url;
  return `${url}${url.includes("?") ? "&" : "?"}gv=${versionActual + VERSION_FORMA_API}`;
}

/**
 * `fetch` de una URL de geometría o jerarquía con su `gv=` (`conVersionGeo`). Si no hay versión y la
 * primera de la carga está en camino, la ESPERA (hasta `TOPE_ESPERA_VERSION_MS`) antes de pedir: así
 * la URL es la misma en la primera carga y en la recarga (ver la cabecera). Si no hay nada que esperar
 * (hay versión: la recordada o la que ya llegó; o nadie la vigila), `fetch` sale en el acto, sin ceder
 * el turno: una espera, aunque fuese de una microtarea, dejaría pasar delante el render síncrono que
 * React tenga pendiente.
 */
export function pedirConVersionGeo(url: string): Promise<Response> {
  const a = arranque;
  if (versionActual || !a?.abierta) return fetch(conVersionGeo(url));
  a.tope ??= setTimeout(a.cerrar, TOPE_ESPERA_VERSION_MS);
  return a.fin.then(() => fetch(conVersionGeo(url)));
}

/**
 * Claves de React Query que dependen de la forma o la jerarquía de los territorios. `ubicaciones`:
 * las unidades y los niveles de `/api/ubicaciones` (también la lista de las subregiones, fase 3, C4,
 * la de las comunidades, C5b: ya no hay `/api/ccaa`, y la jerarquía entera, C9b: ya no hay
 * `/api/hierarchy`).
 */
export const CLAVES_TERRITORIO = ["geom", "ubicaciones"] as const;

/** Para tests: la versión vigente del módulo. */
export function versionGeoActual(): number {
  return versionActual;
}

/** Para tests: el módulo como recién cargado en un navegador que no recuerda nada (borra lo recordado). */
export function reiniciarVersionGeo(): void {
  recordar(0);
  recargarVersionGeo();
}

/**
 * Para tests: una carga nueva de la página en el mismo navegador. Sin petición de arranque y con la
 * versión que haya recordada, que es como nace el módulo.
 */
export function recargarVersionGeo(): void {
  arranque?.cerrar();
  arranque = null;
  versionActual = versionRecordada();
}

/**
 * Aplica una versión recibida del servidor, y la recuerda. La primera solo se adopta (lo ya
 * cargado es de esa versión o anterior a cualquier cambio de esta sesión); una distinta de la
 * que había —de una respuesta anterior o recordada de otra carga— invalida. Devuelve si hay
 * que invalidar.
 */
export function adoptarVersionGeo(v: number): boolean {
  const previa = versionActual;
  versionActual = v;
  recordar(v);
  return previa !== 0 && previa !== v;
}

/**
 * La versión para la consulta de la vigilancia: la primera vez, la respuesta de la petición de
 * arranque (no se pide dos veces en una carga); después —un reintento, la vuelta a la pestaña—,
 * una petición nueva.
 */
function versionParaLaVigilancia(): Promise<number> {
  if (arranque && !arranque.tomada) {
    arranque.tomada = true;
    return arranque.peticion;
  }
  return fetchVersion();
}

/** Monta la vigilancia de la versión (una vez, en el shell del mapa). Re-consulta al volver a la pestaña. */
export function useVersionGeo(): void {
  const qc = useQueryClient();
  // En el render, antes de que ningún hijo pida nada: quien ponga `gv=` espera a esta respuesta.
  arrancarVersionGeo();
  const { data } = useQuery({
    queryKey: ["territorios-version"],
    queryFn: versionParaLaVigilancia,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    // Un 5xx pasajero se reintenta (fase 7, R10): sin versión, las URLs se piden sin `gv=` y la caché
    // HTTP puede servir geometría de antes de un cambio de territorios.
    retry: reintentarSiTransitorio,
  });
  useEffect(() => {
    if (data == null) return;
    if (adoptarVersionGeo(data)) {
      for (const k of CLAVES_TERRITORIO) void qc.invalidateQueries({ queryKey: [k] });
    }
  }, [data, qc]);
}
