// ─────────────────────────────────────────────────────────────────────────────
// EL TIEMPO DE LA VISTA, con un solo escritor (generalización, fase 4, D8): lo puro.
//
// Antes, «en qué momento está la vista» se escribía desde muchos sitios: `setAsOf`,
// `setAnioEje`, `setEleccionId`, `setDato({ periodo })`, los apuntes de la línea temporal
// (`setAnioVisto`, `setAnioPendiente`) y los `set` sueltos de aplicar un enlace, un escenario o
// una vista. Ahora lo escribe solo el slice del tiempo (`tiempoSlice.ts`, con `setTiempo`) y lo
// que aquí se calcula:
//
//   · `tiempo` (`Tiempo` del núcleo, `lib/core/tiempo.ts`) es donde el usuario dejó la cinta:
//     su año, o sin año = el que derive la vista.
//   · `anioEje` es `tiempo.anio`, derivado: se escribe a la vez y nunca por su cuenta (lo leen el
//     mapa y la lente «Gobierno», que no se tocan en este paso).
//   · `eleccionId`, `asOf` y el periodo del dato (`dato.periodo` y el de cada entrada de la
//     selección) son CACHÉS del tiempo de cada consumidor: la elección que el módulo electoral
//     tiene en vigor, la fecha del mapa con año y el periodo que se pide del dato. Se derivan de la
//     cinta con las reglas de siempre (`aplicarAnio`, `lib/core/ejeTiempo.ts`) cuando su consumidor
//     la sigue, y se QUEDAN como estaban cuando no (la elección mientras se mira un indicador, la
//     fecha del histórico al volver al mapa de hoy, el periodo mientras se mira una elección). Que
//     se queden es lo de hoy y se ve (`docs/nucleo.md` § 4): unificarlas es decisión del dueño.
//   · `anioVisto` (el año que ENSEÑA la cinta) y `anioPendiente` (volver a lo electoral en un año
//     espera a la lista de elecciones) siguen siendo apuntes efímeros: el año que se enseña sale de
//     datos que llegan tarde (el periodo servido con «lo último», las elecciones del eje) y el
//     store no los tiene. Los escribe solo el slice del tiempo; los usa `useLineaTemporalUnica`.
//
// Ningún otro fichero escribe estos campos: lo comprueba `lib/__tests__/tiempoUnico.test.ts`.
// Puro: sin React y sin el store.
// ─────────────────────────────────────────────────────────────────────────────

import type { AppState, QueryMetric, WorkspacePayload } from "./types";
import { TIEMPO_ULTIMO, tiempoDeAnio, type Tiempo } from "@/lib/core/tiempo";
import { sanearAnioEje } from "@/lib/core/ejeTiempo";
import { asOfDeAnio, esAsOfValido } from "@/lib/core/asOf";
import { anioDefectoDe, cartografiaDe } from "@/lib/core/cartografia";
import { dominioDeMedida } from "@/lib/core/dominioActivo";
import type { Representacion } from "@/lib/core/puntos";

/** Los campos del tiempo de la vista: los que solo escribe el slice del tiempo. */
export const CAMPOS_TIEMPO = ["tiempo", "anioEje", "eleccionId", "asOf", "anioVisto", "anioPendiente"] as const;

// ─── La elección por defecto ─────────────────────────────────────────────────

/**
 * Quién sabe cuál es la elección por defecto (la de una vista que no dice ninguna: un enlace sin
 * `el=`, una sesión nueva). Desde la fase 5 (P8a1) no es un literal: la declara el dominio electoral
 * por regla («la última de la jurisdicción por defecto», del catálogo; `electoral/eleccionVista.ts`),
 * que la instala aquí al cargarse. El núcleo no importa dominios (la URL y la vista se leen desde él).
 */
export interface ResolutorEleccionPorDefecto {
  /** La elección por defecto, o `null` si aún no se sabe (el catálogo no ha llegado). */
  resolver(): string | null;
  /** Avisa cuando puede haber cambiado (llega el catálogo). Devuelve cómo dejar de escuchar. */
  suscribir(oyente: () => void): () => void;
}

let resolutor: ResolutorEleccionPorDefecto | null = null;

/** Lo llama el dominio que declara la elección por defecto, al cargarse. */
export function instalarEleccionPorDefecto(r: ResolutorEleccionPorDefecto | null): void {
  resolutor = r;
}

/**
 * La elección por defecto; `""` mientras no se sabe (sin dominio que la declare, o antes de su
 * catálogo). `""` es también la caché `eleccionId` sin resolver: el slice del tiempo la rellena en
 * cuanto se sabe (`tiempoSlice.ts`), y quien pregunta qué elección se ve la resuelve igual.
 */
export function eleccionPorDefecto(): string {
  return resolutor?.resolver() ?? "";
}

/** Escucha hasta que se sepa la elección por defecto. Sin dominio que la declare, nunca avisa. */
export function alCambiarEleccionPorDefecto(oyente: () => void): () => void {
  return resolutor ? resolutor.suscribir(oyente) : () => {};
}

// ─── Lo derivado de `tiempo` ─────────────────────────────────────────────────

/** El cursor de la cinta: `tiempo` y su año (`anioEje`), siempre juntos. */
export function conCursor(t: Tiempo): Pick<AppState, "tiempo" | "anioEje"> {
  return { tiempo: t, anioEje: t.anio };
}

/** El cursor en un año, o sin año (el que derive la vista). */
export function cursorEnAnio(anio: number | null): Pick<AppState, "tiempo" | "anioEje"> {
  return conCursor(anio === null ? TIEMPO_ULTIMO : tiempoDeAnio(anio));
}

/** Una vista con nombre se abre en el año actual: la cinta no se queda donde estaba. */
export const CURSOR_SIN_ANIO: Readonly<Pick<AppState, "tiempo" | "anioEje">> = Object.freeze(cursorEnAnio(null));

/** La fecha del mapa con año que acepta el store: una que no sirve es `null` (hoy). */
export function sanearAsOf(asOf: string | null): string | null {
  return esAsOfValido(asOf) ? asOf : null;
}

// ─── La línea temporal: qué hereda lo que entra ──────────────────────────────

/**
 * El año de la línea temporal: el que enseña la cinta (`anioVisto`) y, si todavía no
 * lo ha dicho, donde la soltó el usuario. Es el que hereda el dato que se elige.
 */
export function anioDeLaCinta(s: Pick<AppState, "anioVisto" | "anioEje">): number | null {
  // `?? null`: un store compuesto sin el slice del tiempo (algunas pruebas) no tiene ninguno.
  return s.anioVisto ?? s.anioEje ?? null;
}

/** ¿Mira el dato una medida de un dominio (el resultado electoral, unos votos…)? */
function deDominio(m: QueryMetric | null): boolean {
  return m !== null && dominioDeMedida(m) !== null;
}

/**
 * Pasar a lo electoral desde un indicador o sin dato: la elección tiene que pasar a ser la de
 * ese año, y cuál es eso lo sabe la lista de elecciones, que no vive en el store. Se deja
 * apuntado y lo resuelve `useLineaTemporalUnica`. La línea temporal es una.
 */
export function pendienteTrasCambiarDeDato(
  s: Pick<AppState, "anioVisto">,
  antes: QueryMetric | null,
  despues: QueryMetric | null,
): Partial<Pick<AppState, "anioPendiente">> {
  const visto = s.anioVisto ?? null;
  return visto !== null && !deDominio(antes) && deDominio(despues) ? { anioPendiente: visto } : {};
}

/** ¿Tiene año el MAPA? Con una cartografía con fecha y con los asentamientos. */
function mapaConTiempo(fuente: string | null, representacion: Representacion): boolean {
  return cartografiaDe(fuente)?.conFecha === true || representacion === "puntos";
}

/**
 * El `asOf` con que abre la cartografía `fuente` si no trae año: el año por defecto que declara
 * (`Cartografia.anioDefecto`); `null` sin fecha.
 */
function asOfPorDefecto(fuente: string | null): string | null {
  const anio = anioDefectoDe(cartografiaDe(fuente));
  return anio === null ? null : asOfDeAnio(anio);
}

/**
 * Lo que cambia al pasar a un mapa con año o al dejarlo. La línea temporal es UNA:
 * el mapa que entra se pone en el año que enseña la cinta en vez de en el suyo.
 *
 *  · Entrar: `asOf` pasa a ser el año de la cinta. Sin él (la cinta aún no ha
 *    dicho nada) se queda el que hubiera, y la fuente histórica, que sin año no
 *    dibuja (la API da 400), cae en su año por defecto (`asOfPorDefecto`).
 *  · Salir: manda otra vez el dato o la elección, que se tienen que poner en ese
 *    año. Cuál es la elección de ese año lo sabe la lista de elecciones, así que se
 *    deja apuntado en `anioPendiente` y lo resuelve `useLineaTemporalUnica`.
 */
export function tiempoTrasCambiarDeMapa(
  s: Pick<AppState, "fuenteFronteras" | "representacion" | "anioVisto" | "asOf">,
  fuente: string | null,
  representacion: Representacion,
): Partial<Pick<AppState, "asOf" | "anioPendiente">> {
  const antes = mapaConTiempo(s.fuenteFronteras, s.representacion);
  const despues = mapaConTiempo(fuente, representacion);
  // `?? null`: un store compuesto sin el slice del tiempo (algunas pruebas) no tiene el apunte.
  const visto = s.anioVisto ?? null;
  const defecto = asOfPorDefecto(fuente);
  if (!antes && despues) {
    if (visto !== null) return { asOf: asOfDeAnio(visto) };
    return defecto !== null && !s.asOf ? { asOf: defecto } : {};
  }
  if (antes && !despues) return visto !== null ? { anioPendiente: visto } : {};
  // De puntos a la histórica: el mapa ya tenía año, salvo el «hoy» de los puntos.
  if (defecto !== null && !s.asOf) {
    return { asOf: visto !== null ? asOfDeAnio(visto) : defecto };
  }
  return {};
}

// ─── Una vista de fuera ──────────────────────────────────────────────────────

/** Lo que trae una vista del tiempo. */
export type TiempoDeVista = Partial<Pick<AppState, "eleccionId" | "asOf" | "tiempo" | "anioEje">>;

/**
 * El tiempo de una vista que se aplica (un enlace, un escenario, una vista guardada): la
 * elección, la fecha del mapa y el cursor que trae. El periodo va dentro de su dato.
 *
 *  · La elección, solo si la trae.
 *  · La fecha del mapa, SIEMPRE: sin ella, `null` (hoy). Dejar la que hubiera en pantalla
 *    enseñaría el mapa de 1700 con un escenario que se guardó sobre el mundo actual. Con una
 *    fuente histórica no hay «hoy» que poner: `/api/geom` exige año y sin él se abría la
 *    pantalla de error, en un enlace a medio escribir o con un `as=` que no es una fecha.
 *  · El cursor, solo si la vista lo dice (un enlace siempre lo dice): `anioEje`, su año, que es lo
 *    que se guarda (el schema no cambia con D8: lo guardado lo sigue abriendo el build anterior).
 *    Ausente deja la cinta como estaba. Un `vista.tiempo` no se lee nunca (ni válido ni mal
 *    formado): manda `anioEje`, como en el build anterior, que lo ignora.
 */
export function tiempoDeVista(
  v: NonNullable<WorkspacePayload["vista"]>,
  fuenteFronteras: string | null,
): TiempoDeVista {
  const out: TiempoDeVista = {};
  if (typeof v.eleccionId === "string") out.eleccionId = v.eleccionId;
  out.asOf = esAsOfValido(v.asOf) ? v.asOf : asOfPorDefecto(fuenteFronteras);
  if (v.anioEje !== undefined) Object.assign(out, cursorEnAnio(sanearAnioEje(v.anioEje)));
  return out;
}
