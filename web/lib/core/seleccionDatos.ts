// ─────────────────────────────────────────────────────────────────────────────
// La SELECCIÓN DE DATOS ACTIVOS: varios datos elegidos a la vez, uno en el mapa.
//
// El dato que pinta el mapa sigue siendo `dato` (un solo dueño para el mapa, la
// leyenda, el Inspector y la URL). La selección es la lista de la que sale: cada
// entrada es un `DatoActivo` COMPLETO —con su recorte, su expresión, sus fuentes y
// su color— para que volver a uno lo enseñe tal cual se dejó. El periodo, en
// cambio, es común: la línea temporal es una y no es de ningún dato.
//
// Invariante: si `enMapa !== null`, `lista[enMapa]` es (una copia de) `dato`.
// Quien escribe `dato` escribe también esa entrada.
//
// Todo aquí es puro; el slice (`lib/store/contextoSlice.ts`) solo lo cablea.
// ─────────────────────────────────────────────────────────────────────────────

import type { DatoActivo, QueryMetric } from "@/lib/store/types";
import { DATO_INICIAL, metricaCoropleta } from "@/lib/core/datoActivo";
import { catalogo, claveMedida } from "@/lib/core/medida";
import { fuentesDe } from "@/lib/core/fuentes";
import { anioDeEtiqueta } from "@/lib/core/etiquetaPeriodo";

/** Cuántos datos caben en la selección: cada uno es una columna y una petición. */
export const MAX_DATOS_SELECCION = 8;

export interface Seleccion {
  datosSeleccion: DatoActivo[];
  /**
   * Índice del que pinta el mapa; `null` = ninguno de la lista: sin dato, o una medida que
   * pintan las lentes (el resultado electoral), que no es una columna de la selección.
   */
  datoEnMapa: number | null;
}

/**
 * Código del dato de una métrica, para saber si el usuario cambió de dato: la clave de
 * una medida del núcleo (la del indicador sin su expresión, `fx:<id>` para una fórmula)
 * y `null` para las de un dominio, que son todas el mismo dato (el resultado de la
 * elección). Es el ÚNICO criterio: lo usan la cascada de `setDato` y el slice
 * (comparación, fronteras). Solo se compara: su valor no es un código de nada.
 */
export function codigoDe(m: QueryMetric | null): string | null {
  // Una fórmula cuenta como «otro indicador»: sus fuentes y su expresión son las de
  // cada operando, no las del dato que hubiera antes.
  return m && catalogo().medida(m.kind)?.dominio === null ? claveMedida(m, null) : null;
}

/**
 * El año de la línea temporal tal como está ahora. Un indicador o una fórmula lo llevan en su
 * periodo; viniendo de otra cosa (lo electoral, o sin dato) no hay periodo que heredar, pero sí
 * el año en el que el usuario dejó el cursor.
 */
export function anioComun(dato: Pick<DatoActivo, "metrica" | "periodo">, anioEje: number | null): number | null {
  return codigoDe(dato.metrica) === null ? anioEje : anioDeEtiqueta(dato.periodo);
}

/**
 * La cascada de `setDato`: el patch aplicado sobre `prev` y lo que deja de tener
 * sentido, olvidado.
 */
export function aplicarPatchDato(prev: DatoActivo, patch: Partial<DatoActivo>, anioEje: number | null): DatoActivo {
  const siguiente: DatoActivo = { ...prev, ...patch };

  // Cambiar de indicador invalida el recorte: la variante del dato anterior no
  // describe nada en el nuevo (el paro tiene tramos de edad; la población, sexos).
  // El AÑO, en cambio, se conserva: la línea temporal es una y no es del dato, así
  // que quien miraba 1995 sigue en 1995 con el indicador nuevo. Se queda solo el
  // año —un `2024-M03` de una serie mensual no significa nada en una anual— y, si
  // el indicador nuevo no lo publica, el mapa lo dice en vez de saltar al último.
  // Solo se tocan los campos que el propio patch no fija.
  if ("metrica" in patch && codigoDe(patch.metrica ?? null) !== codigoDe(prev.metrica)) {
    if (!("variante" in patch)) siguiente.variante = null;
    if (!("periodo" in patch)) {
      // Quien miraba las elecciones de 2016 y elige el paro quiere el paro de 2016.
      const anio = anioComun(prev, anioEje);
      siguiente.periodo = anio === null ? null : String(anio);
    }
    // Las fuentes son de un indicador: el dataset del paro no publica la renta.
    // Pasar a lo electoral o a sin dato (código `null`) las conserva, como siempre.
    if (codigoDe(patch.metrica ?? null) !== null) {
      if (!("dataset" in patch)) siguiente.dataset = null;
      if (!("vintage" in patch)) siguiente.vintage = { modo: "vigente" };
      if (!("fuentesExtra" in patch)) delete siguiente.fuentesExtra;
    }
    // Tampoco la expresión: «per cápita en USD» era del PIB, y pedírsela a la
    // población deja el mapa sin dato y el selector de expresión en blanco.
    if (!("dimensiones" in patch)) siguiente.dimensiones = null;
  }

  // Cambiar de dataset invalida la edición fijada (es de otro dataset). El periodo
  // NO: antes se borraba porque «el WEO y el INE no cubren los mismos años», que es
  // dejar que la fuente mande sobre el tiempo. Ahora el dataset es una preferencia
  // y el servidor sirve otra fuente —y lo dice— si la elegida no llega a ese año.
  if ("dataset" in patch && patch.dataset !== prev.dataset) {
    if (!("vintage" in patch)) siguiente.vintage = { modo: "vigente" };
  }

  // La lista de fuentes, siempre canónica: sin la primaria repetida, sin
  // duplicados, con tope, y SIN la clave cuando no hay extras (así una sola
  // fuente serializa exactamente como antes). Sin primaria explícita no hay
  // extras: el orden no significaría nada.
  if ("fuentesExtra" in siguiente) {
    const lista = fuentesDe(siguiente);
    if (lista.length > 1) siguiente.fuentesExtra = lista.slice(1);
    else delete siguiente.fuentesExtra;
  }
  return siguiente;
}

/**
 * Un dato guardado en la selección, con el periodo de la línea temporal de ahora.
 * Si su periodo propio cae en ese año (un `2024-M03` en 2024) se conserva, que es
 * más fino; si no, se queda el año.
 */
export function conPeriodoComun(d: DatoActivo, anio: number | null): DatoActivo {
  if (anio === null) return d.periodo === null ? d : { ...d, periodo: null };
  if (anioDeEtiqueta(d.periodo) === anio) return d;
  return { ...d, periodo: String(anio) };
}

/** Un dato nuevo para la selección: la métrica pelada, sin recorte, en el año común. */
export function datoNuevo(metrica: QueryMetric, anio: number | null): DatoActivo {
  return { ...DATO_INICIAL, metrica, periodo: anio === null ? null : String(anio) };
}

/**
 * Identidad de un dato para reconocerlo en la selección: la de su métrica
 * (`claveMedida`) con la expresión del dato (el PIB y el PIB per cápita son dos datos
 * distintos). `null` sin métrica.
 */
export function claveDato(d: Pick<DatoActivo, "metrica" | "dimensiones">): string | null {
  return d.metrica ? claveMedida(d.metrica, d.dimensiones) : null;
}

/**
 * Hace que la selección refleje `dato`, que manda. Lo usan quienes escriben el
 * dato sin pasar por las acciones de la selección (cargar un escenario, abrir un
 * enlace, rehidratar):
 * - sin dato, o una medida de lente (el resultado electoral) ⇒ ninguno en el mapa, la lista
 *   intacta;
 * - el dato ya está en la lista (primero el hueco del mapa, luego el primero que
 *   coincida) ⇒ esa entrada pasa a ser el dato;
 * - si no ⇒ se añade al final (sin pasar del tope: cae la más antigua que no es él).
 */
export function encajarDato(lista: readonly DatoActivo[], enMapa: number | null, dato: DatoActivo): Seleccion {
  if (!metricaCoropleta(dato.metrica)) return { datosSeleccion: [...lista], datoEnMapa: null };
  const clave = claveDato(dato);
  const idx =
    enMapa !== null && enMapa < lista.length && claveDato(lista[enMapa]) === clave
      ? enMapa
      : lista.findIndex((d) => claveDato(d) === clave);
  if (idx >= 0) return { datosSeleccion: lista.map((d, i) => (i === idx ? dato : d)), datoEnMapa: idx };
  const nueva = [...lista, dato].slice(-MAX_DATOS_SELECCION);
  return { datosSeleccion: nueva, datoEnMapa: nueva.length - 1 };
}

/**
 * Quita la entrada `i`. Si era la del mapa, el mapa pasa a la vecina (la que ocupa
 * su sitio, o la anterior si era la última) y, con la lista vacía, a ninguno (sin dato).
 */
export function quitarDeSeleccion(lista: readonly DatoActivo[], enMapa: number | null, i: number): Seleccion {
  if (i < 0 || i >= lista.length) return { datosSeleccion: [...lista], datoEnMapa: enMapa };
  const datosSeleccion = lista.filter((_, j) => j !== i);
  let datoEnMapa: number | null;
  if (enMapa === null) datoEnMapa = null;
  else if (enMapa === i) datoEnMapa = datosSeleccion.length === 0 ? null : Math.min(i, datosSeleccion.length - 1);
  else datoEnMapa = enMapa > i ? enMapa - 1 : enMapa;
  return { datosSeleccion, datoEnMapa };
}

/**
 * Valida la selección persistida (localStorage o escenario) y la encaja con el
 * dato, que llega ya saneado. Lo que no se puede leer se descarta entrada a
 * entrada; sin lista utilizable queda solo el dato.
 */
export function sanearSeleccion(
  rawLista: unknown,
  rawEnMapa: unknown,
  dato: DatoActivo,
  sanearDato: (raw: unknown) => DatoActivo | null,
): Seleccion {
  const lista = Array.isArray(rawLista)
    ? rawLista
        .map(sanearDato)
        .filter((d): d is DatoActivo => d !== null && metricaCoropleta(d.metrica) !== null)
        .slice(0, MAX_DATOS_SELECCION)
    : [];
  // El índice solo vale si cabe en lo que sobrevivió al saneado; si no, `encajarDato`
  // busca el dato por su clave.
  const enMapa =
    Array.isArray(rawLista) &&
    lista.length === rawLista.length &&
    typeof rawEnMapa === "number" &&
    Number.isInteger(rawEnMapa) &&
    rawEnMapa >= 0 &&
    rawEnMapa < lista.length
      ? rawEnMapa
      : null;
  return encajarDato(lista, enMapa, dato);
}
