/* eslint-disable @typescript-eslint/ban-ts-comment -- copia tal cual del código de hoy, sin tipos de su época: ver la línea siguiente */
// @ts-nocheck -- copia TAL CUAL del reductor de hoy (`origin/main` 2c452a46, antes de D8) para la prueba diferencial del tiempo único (`lib/__tests__/tiempoDiferencial.test.ts`); solo cambian las rutas de importación. No se edita.
import type { StateCreator } from "zustand";
import type { AppState, ContextoSlice, DatoActivo, QueryMetric } from "@/lib/store/types";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { comparacionTrasCambiarDato } from "./compareHoy";
import { metricaCoropleta, vistaParaCartografia } from "@/lib/core/datoActivo";
import { dominioDeMedida } from "@/lib/core/dominioActivo";
import { primariaDe } from "@/lib/core/fuentes";
import {
  MAX_DATOS_SELECCION,
  anioComun,
  aplicarPatchDato,
  claveDato,
  codigoDe,
  conPeriodoComun,
  datoNuevo,
  encajarDato,
  quitarDeSeleccion,
} from "@/lib/core/seleccionDatos";
import { datoParaMapa } from "./referenciaHoy";

type CambioDato = Partial<
  Pick<AppState, "dato" | "comparacion" | "datosSeleccion" | "datoEnMapa" | "anioPendiente" | "lens">
>;

/**
 * ¿Mira el dato una medida de un dominio (el resultado electoral, unos votos…)? Es lo que se
 * lee mirando una elección: el núcleo no sabe cuál, solo que no es suya.
 */
function deDominio(m: QueryMetric | null): boolean {
  return m !== null && dominioDeMedida(m) !== null;
}

/**
 * El año de la línea temporal: el que enseña la cinta (`anioVisto`) y, si todavía no
 * lo ha dicho, donde la soltó el usuario. Es el que hereda el dato que se elige.
 */
function anioDeLaCinta(s: AppState): number | null {
  return s.anioVisto ?? s.anioEje;
}

/**
 * Lo que cambia en el store cuando el mapa pasa a pintar `siguiente`: el dato, la lente si
 * deja de casar con él (`lib/core/datoActivo.ts`), y la comparación si deja de tener sentido.
 * La B temporal describe el dato que se miraba: otro indicador (o pasar a lo electoral) la deja
 * sin sentido. Escenario y ámbito no dependen del dato.
 */
function conDato(s: AppState, propuesto: DatoActivo): CambioDato {
  // Sobre las fronteras de ahora: lo que no admiten (el resultado electoral sobre unas
  // históricas) cae a «sin dato», y la lente casa con lo que queda.
  // (Un store compuesto sin el slice de la vista, en algunas pruebas, no tiene lente.)
  const vista = s.lens
    ? vistaParaCartografia(propuesto.metrica, s.lens, s.fuenteFronteras ?? null)
    : { metrica: propuesto.metrica, lens: s.lens };
  const siguiente = vista.metrica === propuesto.metrica ? propuesto : { ...propuesto, metrica: vista.metrica };
  const comparacion = comparacionTrasCambiarDato(s.comparacion, {
    // Una fórmula es «el mismo dato» que ella misma (`fx:<id>`): mover la cinta con
    // una fórmula en el mapa no borra su comparación por periodo o por fuente.
    mismoIndicador:
      codigoDe(siguiente.metrica) !== null && codigoDe(siguiente.metrica) === codigoDe(s.dato.metrica),
    electoral: deDominio(siguiente.metrica),
    primaria: primariaDe(siguiente),
  });
  const cambio: CambioDato =
    comparacion === s.comparacion ? { dato: siguiente } : { dato: siguiente, comparacion };
  if (s.lens && vista.lens !== s.lens) cambio.lens = vista.lens;
  // Pasar a lo electoral desde un indicador o sin dato: la elección tiene que pasar a ser
  // la de ese año, y cuál es eso lo sabe la lista de elecciones, que no vive aquí. Se deja
  // apuntado y lo resuelve `useLineaTemporalUnica`. La línea temporal es una.
  if (s.anioVisto !== null && !deDominio(s.dato.metrica) && deDominio(siguiente.metrica)) {
    cambio.anioPendiente = s.anioVisto;
  }
  return cambio;
}

/**
 * Un dato que ENTRA en el mapa (indicador nuevo o recién elegido) con la referencia
 * de las fronteras que se están mirando: en el mapa histórico, las de la época
 * (`lib/core/referencia.ts`). Solo al entrar: cambiar la expresión de un dato que ya
 * se mira respeta lo que el usuario eligió («fronteras actuales» incluido).
 */
function aLasFronteras(s: AppState, d: DatoActivo): DatoActivo {
  return datoParaMapa(d, s.fuenteFronteras);
}

/**
 * ¿Quitó la cartografía la medida del dato (`conDato`)? Entonces el mapa no pinta ninguna
 * entrada de la selección: la que se pidió espera en la lista.
 */
const cayoPorCartografia = (cambio: CambioDato, propuesto: DatoActivo) => cambio.dato !== propuesto;

/** El mapa pasa a pintar la entrada `i` de `lista`, que ya trae `siguiente` en su sitio. */
function mostrar(s: AppState, lista: DatoActivo[], i: number, siguiente: DatoActivo): CambioDato {
  const cambio = conDato(s, siguiente);
  return {
    ...cambio,
    datosSeleccion: lista.map((x, j) => (j === i ? siguiente : x)),
    datoEnMapa: cayoPorCartografia(cambio, siguiente) ? null : i,
  };
}

/** Enseña `metrica`: la entrada que ya la tenga (con su recorte) o una nueva al final. */
function ver(s: AppState, metrica: QueryMetric): CambioDato {
  // Una medida de lente (el resultado electoral) no es una entrada de la selección.
  if (!metricaCoropleta(metrica)) {
    return { ...conDato(s, aplicarPatchDato(s.dato, { metrica }, anioDeLaCinta(s))), datoEnMapa: null };
  }
  const anio = anioComun(s.dato, anioDeLaCinta(s));
  // Con la referencia ya puesta: así casa con la entrada de la selección que la lleve.
  const nuevo = aLasFronteras(s, datoNuevo(metrica, anio));
  const i = s.datosSeleccion.findIndex((d) => claveDato(d) === claveDato(nuevo));
  if (i >= 0) return mostrar(s, s.datosSeleccion, i, conPeriodoComun(s.datosSeleccion[i], anio));
  const lista = [...s.datosSeleccion, nuevo].slice(-MAX_DATOS_SELECCION);
  return mostrar(s, lista, lista.length - 1, nuevo);
}

export const createContextoSlice: StateCreator<AppState, [], [], ContextoSlice> = (set) => ({
  dato: DATO_INICIAL,
  datosSeleccion: [],
  datoEnMapa: null,

  setDato: (patch) =>
    set((s) => {
      // Sin dato en la selección (sin dato, o el resultado electoral), elegir un dato es ir a
      // él: el que ya estaba en la selección vuelve con su recorte, y uno nuevo se añade.
      if (s.datoEnMapa === null && metricaCoropleta(patch.metrica ?? null) && Object.keys(patch).length === 1) {
        return ver(s, patch.metrica!);
      }
      const parcheado = aplicarPatchDato(s.dato, patch, anioDeLaCinta(s));
      // Otro indicador entra en el mapa: toma la referencia de las fronteras activas.
      const siguiente =
        codigoDe(parcheado.metrica) !== codigoDe(s.dato.metrica) ? aLasFronteras(s, parcheado) : parcheado;
      // El dato del mapa ES una entrada de la selección: lo que se le cambie (recorte,
      // fuentes, color… o el indicador entero) se queda en ella. Pasar a «sin dato» o al
      // resultado electoral (que no son columnas de la selección) deja la lista como estaba.
      if (!metricaCoropleta(siguiente.metrica)) return { ...conDato(s, siguiente), datoEnMapa: null };
      if (s.datoEnMapa !== null && s.datoEnMapa < s.datosSeleccion.length) {
        return mostrar(s, s.datosSeleccion, s.datoEnMapa, siguiente);
      }
      const cambio = conDato(s, siguiente);
      return {
        ...cambio,
        ...encajarDato(s.datosSeleccion, null, siguiente),
        ...(cayoPorCartografia(cambio, siguiente) ? { datoEnMapa: null } : {}),
      };
    }),

  anadirDatoSeleccion: (metrica) =>
    set((s) => {
      // Con la lista llena no se añade: quitar sin preguntar lo que el usuario
      // eligió sería peor que no dejar añadir (la UI deshabilita el botón).
      if (s.datosSeleccion.length >= MAX_DATOS_SELECCION) return {};
      // Ni una medida de lente (el resultado electoral), que no es una columna de la selección.
      if (!metricaCoropleta(metrica)) return {};
      const nuevo = aLasFronteras(s, datoNuevo(metrica, anioComun(s.dato, anioDeLaCinta(s))));
      const lista = [...s.datosSeleccion, nuevo];
      return mostrar(s, lista, lista.length - 1, nuevo);
    }),

  mostrarDatoSeleccion: (i) =>
    set((s) => {
      const d = s.datosSeleccion[i];
      if (!d || s.datoEnMapa === i) return {};
      return mostrar(s, s.datosSeleccion, i, conPeriodoComun(d, anioComun(s.dato, anioDeLaCinta(s))));
    }),

  elegirDatoSeleccion: (i, patch) =>
    set((s) => {
      const d = s.datosSeleccion[i];
      if (!d) return {};
      // La entrada parte del año común aunque estuviera guardada en otro: es la que
      // va a pintar el mapa.
      const base = s.datoEnMapa === i ? s.dato : conPeriodoComun(d, anioComun(s.dato, anioDeLaCinta(s)));
      const siguiente = aplicarPatchDato(base, patch, anioDeLaCinta(s));
      return mostrar(
        s, s.datosSeleccion, i,
        codigoDe(siguiente.metrica) !== codigoDe(base.metrica) ? aLasFronteras(s, siguiente) : siguiente,
      );
    }),

  quitarDatoSeleccion: (i) =>
    set((s) => {
      if (i < 0 || i >= s.datosSeleccion.length) return {};
      const sel = quitarDeSeleccion(s.datosSeleccion, s.datoEnMapa, i);
      if (s.datoEnMapa !== i) return sel;
      // Era el del mapa: lo pinta la vecina y, si no queda ninguna, el mapa se queda sin dato.
      if (sel.datoEnMapa === null) {
        return { ...conDato(s, aplicarPatchDato(s.dato, { metrica: null }, anioDeLaCinta(s))), ...sel };
      }
      const vecina = conPeriodoComun(sel.datosSeleccion[sel.datoEnMapa], anioComun(s.dato, anioDeLaCinta(s)));
      return mostrar(s, sel.datosSeleccion, sel.datoEnMapa, vecina);
    }),

  verDato: (metrica) => set((s) => ver(s, metrica)),
});
