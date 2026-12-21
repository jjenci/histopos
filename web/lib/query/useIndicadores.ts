"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import type { IndicadorDisponible, VocabularioDimensiones } from "@/lib/types";
import { etiquetaCatalogo, versionCatalogo } from "@/lib/i18n/catalogo";
import { useLocale } from "@/lib/i18n/navegacion";
import type { Locale } from "@/lib/i18n";
import { SIN_VOCABULARIO, codigoDelMapa, consultaCatalogo, consultaFicha } from "./consultaCatalogo";

// La consulta del catálogo vive en `consultaCatalogo.ts` (D11a: la lee también la escalera de la cinta);
// se sigue exportando desde aquí para quien ya la importaba.
export { consultaCatalogo };

/**
 * El nombre de cada dataset en el idioma de la página. `datasetNombre` solo se pinta, nunca se
 * compara: por eso se traduce aquí, una vez, y no en cada sitio que enseña una fuente. El resto
 * del catálogo (nombres, unidades) es identidad y se traduce al pintar. En español, la misma lista.
 */
export function conDatasetsEnIdioma(lista: IndicadorDisponible[], locale: Locale): IndicadorDisponible[] {
  if (locale === "es") return lista;
  return lista.map((i) => ({
    ...i,
    fuentes: i.fuentes?.map((f) =>
      f.dataset && f.datasetNombre
        ? { ...f, datasetNombre: etiquetaCatalogo("dataset", f.dataset, "nombre", f.datasetNombre, locale) }
        : f,
    ),
  }));
}

/**
 * Catálogo de indicadores no electorales disponibles (con variantes y niveles).
 *
 * Dos detalles que no son adorno:
 *
 * - `gcTime: Infinity`. El catálogo entero cuesta segundos y, con el valor por
 *   defecto (5 min), se descartaría de memoria en cuanto ningún componente lo
 *   observara y volvería a pagarse entero. Hoy no pasa solo porque `MapCanvas` y
 *   `FichasVista` no se desmontan nunca: una salvaguarda accidental, no un diseño.
 *
 * - **El indicador de la vista no espera al catálogo.** Quien llega por un enlace
 *   compartido es un navegador frío: sin `dato` en localStorage y sin caché. Es el
 *   único usuario que llega sin nada, y hasta ahora veía el mapa pintado y las
 *   cinco fichas de la cabecera en «cargando» hasta que bajaba el catálogo entero.
 *   Se pide aparte la ficha de ESE indicador (~0,7 s contra ~13 s, medido) y se
 *   fusiona con el catálogo cuando llega. La fusión se hace AL LEER y no sembrando
 *   la caché del catálogo: sembrarla, con `staleTime: Infinity`, le habría dado
 *   datos y el catálogo real no se habría pedido nunca.
 */
export function useIndicadores(): {
  indicadores: IndicadorDisponible[];
  /** El vocabulario de dimensiones (`/api/indicadores`): los textos del selector de expresión. */
  vocabulario: VocabularioDimensiones;
  loading: boolean;
  /**
   * El catálogo ENTERO ya ha llegado. `indicadores` puede llevar antes solo la ficha del
   * indicador del mapa; quien necesite saber qué códigos NO existen (la reconciliación de
   * una vista) tiene que esperar a esto, o daría por inexistente todo lo demás.
   */
  completo: boolean;
  /**
   * Los niveles territoriales que declara el catálogo (`nivelesTerritoriales`, D11a), del entero o de la
   * ficha suelta; `null` si aún no ha llegado ninguno (o un servidor anterior no los manda).
   */
  nivelesTerritoriales?: string[] | null;
} {
  const catalogo = useQuery(consultaCatalogo);
  const locale = useLocale();
  const versionTextos = versionCatalogo();

  const codigo = useAppStore(codigoDelMapa);

  const ficha = useQuery({
    ...consultaFicha(codigo),
    // Solo mientras el catálogo no esté: con él ya en memoria no aporta nada.
    enabled: codigo !== null && catalogo.data === undefined,
  });

  const indicadores = useMemo(() => {
    const base = catalogo.data?.indicadores ?? [];
    const suelta = ficha.data?.indicadores[0];
    const lista = !suelta || base.some((i) => i.codigo === suelta.codigo) ? base : [...base, suelta];
    return conDatasetsEnIdioma(lista, locale);
    // `versionTextos`: el catálogo traducido llega después del primer pintado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogo.data, ficha.data, locale, versionTextos]);

  return {
    indicadores,
    vocabulario: catalogo.data?.vocabulario ?? ficha.data?.vocabulario ?? SIN_VOCABULARIO,
    // Con la ficha del dato de la vista ya se puede rotular: no es «cargando».
    loading: catalogo.isLoading && indicadores.length === 0,
    completo: catalogo.data !== undefined,
    nivelesTerritoriales: catalogo.data?.nivelesTerritoriales ?? ficha.data?.nivelesTerritoriales ?? null,
  };
}

const SIN_FICHAS: IndicadorDisponible[] = [];

/**
 * El catálogo SOLO si hace falta (`activo`): lo usan quienes lo necesitan para una
 * fórmula (el periodo común de sus operandos) y no deben pedir nada cuando no hay
 * fórmula. Comparte la caché con `useIndicadores`; inactivo, lee lo que ya haya.
 */
export function useCatalogoSiHace(activo: boolean): IndicadorDisponible[] {
  const catalogo = useQuery({ ...consultaCatalogo, enabled: activo });
  return catalogo.data?.indicadores ?? SIN_FICHAS;
}
