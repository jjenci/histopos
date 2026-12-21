/**
 * Lo que el dominio electoral aporta a la cinta del tiempo (`Dominio.marcasTiempo`, fase 4 D10):
 * sus convocatorias como marcas, sus hermanas como acompañantes, y, mirando una elección, las reglas
 * del cursor y cómo se nombra cada cosa. Son las reglas de siempre, que hasta D10 vivían en el
 * núcleo detrás del modo «elecciones» de la cinta (`lib/core/ejeTiempo.ts`):
 *
 *  · las marcas son las elecciones de la JURISDICCIÓN de la activa (`useElecciones`), por fecha, y
 *    alargan el eje aunque se mire otra cosa; las hermanas (otra jurisdicción del mismo país: el
 *    Senado del 10N con las generales) acompañan, sin alargarlo ni ser destino de ⏮ ⏭;
 *  · una elección está en vigor hasta la siguiente: los años antes de la primera, atenuados;
 *  · el cursor está en el año de la activa salvo que el usuario lo dejara en otro año en el que la
 *    activa sigue en vigor (2020 y 2021 son la legislatura de 2019);
 *  · mover la cinta a un año elige la elección en vigor ese año, salvo que la activa sea de ese año
 *    (2019 tuvo dos, y las dos son «las de 2019»);
 *  · al entrar en lo electoral desde un año anterior a la primera elección, la cinta va a la
 *    primera; sin la lista aún, espera.
 *
 * Sin React: lo lleva el `Dominio`. La lista llega por `consultaTiempo`, la misma consulta (clave,
 * petición y vigencia) que `useElecciones`: comparten la caché y no hay petición nueva.
 */
import type { QueryClient } from "@tanstack/react-query";
import { textoAnio } from "@/lib/core/historico";
import { eleccionesDeJurisdiccion, jurisdiccionDe, paisDeEleccion } from "@/lib/core/eleccion";
import type { MarcasDominio, TickEje } from "@/lib/core/ejeTiempo";
import { t, type Locale } from "@/lib/i18n";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import type { ConsultaTiempo, CtxMarcasTiempo, CursorCinta, TiempoDominio } from "@/lib/dominios/tipos";
import type { AppState } from "@/lib/store/types";
import type { Eleccion } from "@/lib/types";
import { manifiestoElectoral } from "./manifiesto";
import { CONSULTA_CATALOGO_ELECTORAL, eleccionesDeCatalogo, fetchCatalogoElectoral } from "./catalogo";

const DOMINIO = manifiestoElectoral.id;

/**
 * La lista de elecciones, del catálogo electoral (fase 5, P11; antes, `/api/elections`): la parte que la
 * app ya pide al arrancar (`CONSULTA_CATALOGO_ELECTORAL`, la misma consulta: ni una petición más). La
 * piden `useElecciones` y la cinta, con la misma clave. Sin catálogo (la ruta falla), falla también: no
 * hay elecciones, como cuando fallaban las dos rutas.
 */
export async function fetchElecciones(ctx?: { client?: QueryClient }): Promise<Eleccion[]> {
  const catalogo = ctx?.client ? await ctx.client.ensureQueryData(CONSULTA_CATALOGO_ELECTORAL) : await fetchCatalogoElectoral();
  return eleccionesDeCatalogo(catalogo);
}

/** La consulta de la lista de elecciones: la de `useElecciones` (misma clave, misma vigencia). */
export const CONSULTA_ELECCIONES = {
  queryKey: ["elecciones"],
  queryFn: fetchElecciones,
  staleTime: 5 * 60 * 1000,
} as const satisfies ConsultaTiempo;

/** El año de una elección (de su fecha ISO, sin pasar por `Date` ni por zonas horarias). */
export function anioDeEleccion(e: Pick<Eleccion, "fecha">): number {
  return parseInt(e.fecha.slice(0, 4), 10);
}

/** Elecciones en orden cronológico. */
function cronologicas(elecciones: readonly Eleccion[]): Eleccion[] {
  return [...elecciones].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
}

/**
 * Las elecciones EN VIGOR un año: las últimas celebradas hasta ese año inclusive.
 * En 2020 son las de noviembre de 2019. `null` antes de las primeras.
 */
export function eleccionVigente(elecciones: readonly Eleccion[], anio: number): Eleccion | null {
  const hasta = cronologicas(elecciones).filter((e) => anioDeEleccion(e) <= anio);
  return hasta[hasta.length - 1] ?? null;
}

/**
 * Las hermanas de una elección: las del mismo país y otra jurisdicción. Con el Congreso
 * activo, el Senado, las europeas y las municipales; con el Senado, el Congreso y las
 * demás. Ninguna mientras no se sabe cuál es la activa.
 */
export function eleccionesHermanas(todas: readonly Eleccion[], activa: Eleccion | null | undefined): Eleccion[] {
  if (!activa) return [];
  const j = jurisdiccionDe(activa);
  const pais = paisDeEleccion(activa);
  if (!pais) return [];
  return todas.filter((e) => jurisdiccionDe(e) !== j && paisDeEleccion(e) === pais);
}

/**
 * Las elecciones de un año juntadas por fecha: «Generales 10N 2019 · Senado 10N 2019».
 * Una línea por fecha, en orden cronológico; las de la cinta delante de sus hermanas.
 */
export function eleccionesPorFecha(tick: { elecciones: readonly Eleccion[]; otras: readonly Eleccion[] }): string[] {
  const por = new Map<string, string[]>();
  for (const e of [...tick.elecciones, ...tick.otras]) por.set(e.fecha, [...(por.get(e.fecha) ?? []), e.denominacion]);
  return [...por.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, ds]) => ds.join(" · "));
}

const SIN_ELECCIONES: Eleccion[] = [];

/** El nombre de una elección, del catálogo traducido. */
const denominacion = (e: Pick<Eleccion, "id" | "denominacion">, locale: Locale) =>
  etiquetaCatalogo("eleccion", e.id, "denominacion", e.denominacion, locale);

/**
 * Las marcas y el cursor del dominio electoral (`Dominio.marcasTiempo`). `respuesta`: la lista de
 * `consultaTiempo` (todas las elecciones; `undefined` mientras no llega); `estado`: la elección
 * activa (`estadoTiempo`).
 */
export function marcasTiempoElectoral({ respuesta, estado }: CtxMarcasTiempo): TiempoDominio {
  const todas = Array.isArray(respuesta) ? (respuesta as Eleccion[]) : SIN_ELECCIONES;
  const eleccionId = typeof estado === "string" ? estado : null;
  // Las de la jurisdicción activa (`useElecciones`: la misma lista si no hay nada que filtrar).
  const activaDeTodas = todas.find((e) => e.id === eleccionId) ?? null;
  const deJur = eleccionesDeJurisdiccion(todas, jurisdiccionDe(activaDeTodas));
  const elecciones = deJur.length === todas.length ? todas : deJur;
  const hermanas = eleccionesHermanas(todas, activaDeTodas);
  const porId = new Map(todas.map((e) => [e.id, e]));
  const activa = elecciones.find((e) => e.id === eleccionId);

  const marcas: MarcasDominio["marcas"] = [
    ...cronologicas(elecciones).map((e) => ({ anio: anioDeEleccion(e), clave: e.id })),
    ...cronologicas(hermanas).map((e) => ({ anio: anioDeEleccion(e), clave: e.id, acompana: true })),
  ];

  const cursor: CursorCinta = {
    dominio: DOMINIO,
    // `anioEje` solo desempata lo que la elección no distingue: 2020 y 2021 son la misma
    // legislatura, y sin él el cursor volvería a 2019 al soltarlo en 2021. Se le hace caso mientras
    // sea coherente con la elección activa.
    anioDelCursor: (anioEje) => {
      if (anioEje !== null && eleccionVigente(elecciones, anioEje)?.id === eleccionId) return anioEje;
      return activa ? anioDeEleccion(activa) : null;
    },
    // Las que estaban en vigor ese año; si la activa ya es de ese año se conserva (2019 tuvo dos).
    aplicarAnio: (anio) => {
      if (activa && anioDeEleccion(activa) === anio) return {};
      const vigente = eleccionVigente(elecciones, anio);
      return vigente && vigente.id !== eleccionId ? { eleccionId: vigente.id } : {};
    },
    // No hay mapa electoral de 1950: lo más cercano es la primera, no la que estuviera activa.
    anioAlEntrar: (anio) =>
      elecciones.length === 0 ? null : Math.max(anio, Math.min(...elecciones.map(anioDeEleccion))),
    etiquetas: {
      anterior: "timeline.eleccionAnterior",
      siguiente: "timeline.eleccionSiguiente",
      sinAntes: "timeline.motivo.sinEleccionAntes",
      sinDespues: "timeline.motivo.sinEleccionDespues",
    },
    nombreMarca: (clave, locale) => {
      const e = porId.get(clave);
      return e ? denominacion(e, locale) : clave;
    },
    marcaActiva: (clave) => clave === eleccionId,
    // Un punto elige LA SUYA (un año puede tener dos); una hermana cambia de jurisdicción.
    alElegirMarca: (m, anio, mapaConTiempo) => {
      const e = porId.get(m.clave);
      return m.acompana && e
        ? { tipo: "hermana", eleccion: e, anio, mapaConTiempo }
        : { tipo: "eleccion", id: m.clave, anio, mapaConTiempo };
    },
    // Las elecciones celebradas ese año, o cuáles estaban en vigor.
    fichaAnio: (tick: TickEje, locale) => {
      const deAnio = (acompanan: boolean) =>
        tick.marcas
          .filter((m) => m.origen === DOMINIO && !!m.acompana === acompanan)
          .map((m) => porId.get(m.clave))
          .filter((e): e is Eleccion => !!e)
          .map((e) => ({ ...e, denominacion: denominacion(e, locale) }));
      const propias = deAnio(false);
      const otras = deAnio(true);
      if (propias.length > 0 || otras.length > 0) return eleccionesPorFecha({ elecciones: propias, otras });
      const vigente = eleccionVigente(elecciones, tick.anio);
      return [
        vigente
          ? t("timeline.ficha.enVigor", { eleccion: denominacion(vigente, locale) }, locale)
          : t("timeline.ficha.sinEleccionesAun", undefined, locale),
      ];
    },
    // El año y la elección en vigor que se pinta («2021 · Generales noviembre 2019»). El año va
    // delante porque es el valor del control. Antes de esa elección, «sin dato».
    textoCursor: (anio, locale) => {
      const periodo = textoAnio(anio, locale);
      if (!activa || anioDeEleccion(activa) > anio) return { periodo, sinDato: true };
      return { periodo, fuente: denominacion(activa, locale) };
    },
    // El periodo de los avisos del lienzo: la elección activa por su nombre; sin ella, el año.
    rotulo: (anio, locale) => (activa ? denominacion(activa, locale) : textoAnio(anio, locale)),
    // La ficha «Tiempo»: cuál de las elecciones de la jurisdicción. Elegirla es la misma acción que
    // la ficha «Dato»: la vista sigue a la elección.
    fichaTiempo: (locale) => ({
      valor: activa ? denominacion(activa, locale) : (eleccionId ?? ""),
      seleccion: eleccionId ?? "",
      opciones: elecciones.map((e) => ({ valor: e.id, texto: denominacion(e, locale) })),
      vacio: null,
      elegir: (valor: string, s: AppState) => {
        const e = elecciones.find((x) => x.id === valor);
        if (e) s.elegirEleccion(e);
        else s.setTiempo({ tipo: "eleccion", id: valor });
      },
    }),
  };

  return { dominio: DOMINIO, marcas, vigentesHastaLaSiguiente: true, cursor };
}
