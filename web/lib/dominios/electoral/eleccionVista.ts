/**
 * LA ELECCIÓN QUE SE VE (fase 5, P8a1): una sola respuesta a «¿qué elección se ve?», derivada del
 * tiempo de la vista y del catálogo, en vez de cada lector mirando un identificador guardado aparte.
 *
 *  · La elección que se ve es el PERIODO VIGENTE de la jurisdicción activa en el tiempo de la vista
 *    (`vigenteEn`, `lib/core/tiempo.ts`: la última celebrada hasta el año de la cinta), con las reglas
 *    de la cinta de siempre (`tiempo.ts`).
 *  · `eleccionId` sigue en el estado como CACHÉ (se guarda, va en la URL y se lee de lo guardado) y
 *    DESEMPATA lo que el tiempo solo no distingue: la jurisdicción activa es la suya (otra cámara, una
 *    de fuera, una hermana), un cursor sin año lo deriva ella («lo deriva la elección»: se acaba de
 *    elegir), y un año con dos elecciones (2019) es el de la que se eligió.
 *  · Si el tiempo dice otra que la guardada (la cinta se movió mirando un indicador; un enlace con `el=`
 *    y un `ae=` de otra legislatura), HOY se ve la guardada, y así sigue (`ELECCION_GUARDADA_SI_DISCREPA`, en `conservar.ts`)
 *    hasta que el dueño decida que elegir una elección mueva el tiempo (decisión 15, D-5, P8a3).
 *  · La elección por defecto ya no es un literal: es la vigente en «lo último» de la jurisdicción por
 *    defecto (`jurisdiccionDe(null)`), del catálogo; sin él no se sabe (`""`, la caché sin resolver,
 *    que el slice del tiempo rellena al saberse). Se instala en
 *    el store (`instalarEleccionPorDefecto`) porque la URL y la vista, que la usan, son del núcleo.
 *
 * Sin React (el hook, en `useEleccionVista.ts`).
 */
import { jurisdiccionDe } from "@/lib/core/eleccion";
import { TIEMPO_ULTIMO, anioDeFecha, vigenteEn, type Tiempo } from "@/lib/core/tiempo";
import { instalarEleccionPorDefecto } from "@/lib/store/tiempo";
import type { AppState } from "@/lib/store/types";
import { catalogoElectoral, suscribirCatalogoElectoral } from "./catalogo";
import { ELECCION_GUARDADA_SI_DISCREPA } from "./conservar";

/** Lo que la derivación necesita de una elección: su id y su fecha. */
export interface PeriodoFechado {
  id: string;
  fecha: string;
}

/** La elección por defecto de unos periodos (los de la jurisdicción por defecto): la vigente en «lo último». Pura. */
export function eleccionPorDefectoDe(periodos: readonly PeriodoFechado[]): string | null {
  return vigenteEn(periodos, TIEMPO_ULTIMO)?.id ?? null;
}

/** Por qué la elección derivada es la que es. */
export type PorQueEleccion =
  /** La caché sin resolver: la por defecto. */
  | "defecto"
  /** La guardada no está en el catálogo (aún no ha llegado, o no existe): no hay nada con que derivar. */
  | "sinCatalogo"
  /** El cursor no tiene año: el tiempo lo deriva la elección guardada. */
  | "sinAnio"
  /** La vigente en el año de la cinta es la guardada. */
  | "tiempo"
  /** El año de la cinta es el de la guardada, que comparte año con otra (2019 tuvo dos). */
  | "mismoAnio"
  /** El tiempo dice otra: la vigente en su año (`id`), o ninguna antes de la primera. */
  | "discrepa";

export interface EleccionDelTiempo {
  id: string | null;
  por: PorQueEleccion;
}

/**
 * La elección que dice el tiempo `t` entre los `periodos` de la jurisdicción de la `guardada` (la
 * caché), y por qué. La guardada desempata lo que el tiempo no distingue. Pura.
 */
export function eleccionDelTiempo(
  periodos: readonly PeriodoFechado[] | null,
  guardada: string,
  t: Tiempo,
  defecto: string | null,
): EleccionDelTiempo {
  if (guardada === "") return { id: defecto, por: "defecto" };
  const propia = periodos?.find((p) => p.id === guardada);
  if (!periodos || !propia) return { id: guardada, por: "sinCatalogo" };
  if (t.anio === null && t.instante === null) return { id: guardada, por: "sinAnio" };
  const vigente = vigenteEn(periodos, t);
  if (vigente?.id === guardada) return { id: guardada, por: "tiempo" };
  if (t.anio !== null && anioDeFecha(propia.fecha) === t.anio) return { id: guardada, por: "mismoAnio" };
  return { id: vigente?.id ?? null, por: "discrepa" };
}

// ─── Con el catálogo registrado ──────────────────────────────────────────────

/**
 * La elección por defecto, del catálogo (la lista de elecciones también sale de él desde P11). `null` sin
 * él o sin elecciones de la jurisdicción por defecto.
 */
export function eleccionPorDefectoRegistrada(): string | null {
  return eleccionPorDefectoDe(catalogoElectoral()?.jurisdicciones.get(jurisdiccionDe(null))?.periodos ?? []);
}

/** Los periodos de la jurisdicción de una elección, del catálogo; `null` si no la trae (o no ha llegado). */
function periodosDeSuJurisdiccion(id: string): readonly PeriodoFechado[] | null {
  return catalogoElectoral()?.periodos.get(id)?.jurisdiccion.periodos ?? null;
}

/**
 * La elección que se ve en un estado (la función de `useEleccionVista`, para quien lee el estado sin
 * React: acciones del store, funciones del dominio). Un estado sin el slice del tiempo (algunas
 * pruebas) es un cursor sin año.
 */
export function eleccionVistaDe(
  s: Pick<AppState, "eleccionId"> & Partial<Pick<AppState, "tiempo">>,
  guardadaSiDiscrepa: boolean = ELECCION_GUARDADA_SI_DISCREPA,
): string {
  const guardada = s.eleccionId ?? "";
  const t = s.tiempo ?? TIEMPO_ULTIMO;
  // Lo corriente, sin buscar nada: hay una guardada y el cursor no tiene año.
  if (guardada !== "" && t.anio === null && t.instante === null) return guardada;
  const d = eleccionDelTiempo(periodosDeSuJurisdiccion(guardada), guardada, t, eleccionPorDefectoRegistrada());
  if (d.por === "discrepa" && guardadaSiDiscrepa) return guardada;
  return d.id ?? "";
}

// El núcleo (la URL, el estado inicial) pregunta por la elección por defecto: se la declara este dominio.
instalarEleccionPorDefecto({
  resolver: eleccionPorDefectoRegistrada,
  suscribir: suscribirCatalogoElectoral,
});
