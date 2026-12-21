"use client";

// Lo que comparten los paneles de datos para PINTAR en el idioma de la página.
//
// El catálogo (`/api/indicadores`) llega en español y las funciones del núcleo que nombran un
// dato (`nombreMetrica`, `etiquetaIndicador`, `facetasDe`…) leen `nombre`, `label` y el
// vocabulario tal como se los dan. Así que lo que se traduce es lo que reciben: una copia de la
// ficha con esos textos en el idioma, y los códigos, las dimensiones y los metadatos intactos.
// Nada de lo que se compara o se guarda cambia, y en español se devuelve lo mismo que entró.

import { type Hierarchy } from "@/lib/core/hierarchy";
import { listaDeNiveles, nombreDeNivel } from "@/lib/core/nombreNivel";
import type { ReactNode } from "react";
import { type Locale } from "@/lib/i18n";
import { etiquetaCatalogo, etiquetaMetadato, versionCatalogo } from "@/lib/i18n/catalogo";
import { useLocale, type TFn } from "@/lib/i18n/navegacion";
import { useIndicadores } from "@/lib/query/useIndicadores";
import { etiquetaRelacion, type Conflicto } from "@/lib/core/relaciones";
import { rotulosExpresiones, SEPARADOR_ROTULO } from "@/lib/core/rotuloExpresion";
import type { IndicadorDisponible, IndicadorExpresion, VocabularioDimensiones } from "@/lib/types";

/**
 * Una frase del diccionario con partes `**resaltadas**`. Por defecto, en `<strong>`.
 */
export function conMarcas(
  texto: string,
  marca: (parte: string, clave: number) => ReactNode = (parte, clave) => <strong key={clave}>{parte}</strong>,
): ReactNode[] {
  return texto.split("**").map((parte, i) => (i % 2 === 1 ? marca(parte, i) : parte));
}

/** Por qué no se pudo recalcular una edición. Lo dicen igual el Inspector, la Tabla y las Series. */
export function textoDeConflictos(conflictos: readonly Conflicto[], t: TFn, locale: Locale): string {
  const labels = conflictos.map((c) => etiquetaRelacion({ id: c.relacion, label: c.label }, locale)).join("; ");
  if (conflictos.some((c) => c.motivo === "licencia")) return t("panelesDatos.conflictos.licencia", { labels });
  if (conflictos.some((c) => c.motivo === "fuera_de_dominio")) {
    return t("panelesDatos.conflictos.fueraDeDominio", { labels });
  }
  return t("panelesDatos.conflictos.fijados", { labels });
}

/**
 * Una clave de nivel (`provincia`) como se lee en una frase: el nombre declarado (`nombreDeNivel` del
 * núcleo: la jerarquía, también la raíz como una sola unidad; el mundo; el catálogo traducido) o, si
 * nadie lo nombra, la clave tal cual, como siempre (fase 4, D14).
 */
export function nombreNivel(nivel: string, locale: Locale, hierarchy?: Hierarchy | null): string {
  return nombreDeNivel(nivel, { locale, hierarchy }) ?? nivel;
}

/** Los niveles de una fuente en lista: solo los que tienen nombre declarado (`listaDeNiveles`). */
export function listaNiveles(niveles: readonly string[], locale: Locale, hierarchy?: Hierarchy | null): string {
  return listaDeNiveles(niveles, { locale, hierarchy });
}

// ─── Copias traducidas, una por lista, idioma y versión del catálogo ─────────
//
// La identidad de la copia es estable (la memoización de quien la usa sigue valiendo) y cambia
// cuando llega el catálogo traducido, que llega después del primer pintado.

interface Copia<T> {
  locale: Locale;
  version: number;
  base: unknown;
  valor: T;
}

function copiaDe<K extends object, T>(
  cache: WeakMap<K, Copia<T>>,
  clave: K,
  locale: Locale,
  base: unknown,
  calcular: () => T,
): T {
  const version = versionCatalogo();
  const c = cache.get(clave);
  if (c && c.locale === locale && c.version === version && c.base === base) return c.valor;
  const valor = calcular();
  cache.set(clave, { locale, version, base, valor });
  return valor;
}

const copiasVocabulario = new WeakMap<VocabularioDimensiones, Copia<VocabularioDimensiones>>();

/** El vocabulario de dimensiones con sus textos en el idioma. */
export function vocabularioPintado(vocabulario: VocabularioDimensiones, locale: Locale): VocabularioDimensiones {
  if (locale === "es") return vocabulario;
  return copiaDe(copiasVocabulario, vocabulario, locale, null, () =>
    vocabulario.map((eje) => ({
      ...eje,
      nombre: etiquetaCatalogo("dimension", eje.clave, "nombre", eje.nombre, locale),
      // `ausencia` es `ausencia_abrev` y, sin ella, `ausencia`: lo mismo que hace la consulta.
      ausencia: etiquetaCatalogo(
        "dimension",
        eje.clave,
        "ausencia_abrev",
        etiquetaCatalogo("dimension", eje.clave, "ausencia", eje.ausencia, locale),
        locale,
      ),
      valores: eje.valores.map((v) => {
        const clave = `${eje.clave}/${v.valor}`;
        return {
          ...v,
          nombre: etiquetaCatalogo("dimension_valor", clave, "nombre", v.nombre, locale),
          abrev: etiquetaCatalogo("dimension_valor", clave, "abrev", v.abrev, locale),
        };
      }),
    })),
  );
}

const copiasExpresiones = new WeakMap<readonly IndicadorExpresion[], Copia<IndicadorExpresion[]>>();

/** Las expresiones de un indicador, rotuladas otra vez con el vocabulario ya traducido. */
export function expresionesPintadas<L extends readonly IndicadorExpresion[] | undefined>(
  expresiones: L,
  vocabulario: VocabularioDimensiones,
  locale: Locale,
): L {
  // Sin vocabulario los rótulos saldrían de las claves crudas: mejor los que ya traen.
  if (locale === "es" || !expresiones || vocabulario.length === 0) return expresiones;
  const lista: readonly IndicadorExpresion[] = expresiones;
  const copia = copiaDe(copiasExpresiones, lista, locale, vocabulario, () => {
    const rotulos = rotulosExpresiones(lista.map((e) => e.dimensiones), vocabulario, locale);
    return lista.map((e, i) => ({ ...e, label: rotulos[i] }));
  });
  return copia as unknown as L;
}

const copiasIndicadores = new WeakMap<IndicadorDisponible[], Copia<IndicadorDisponible[]>>();

/** El catálogo con nombres, rótulos de expresión y de variante en el idioma. */
export function indicadoresPintados(
  indicadores: IndicadorDisponible[],
  vocabulario: VocabularioDimensiones,
  locale: Locale,
): IndicadorDisponible[] {
  if (locale === "es") return indicadores;
  return copiaDe(copiasIndicadores, indicadores, locale, vocabulario, () => {
    const vocab = vocabularioPintado(vocabulario, locale);
    return indicadores.map((ind) => ({
      ...ind,
      nombre: etiquetaCatalogo("indicador", ind.codigo, "nombre", ind.nombre, locale),
      expresiones: expresionesPintadas(ind.expresiones, vocab, locale),
      // El rótulo de una variante son los valores de su metadata (`labelVariante`).
      variantes: ind.variantes?.map((v) => ({
        ...v,
        label: v.label
          .split(SEPARADOR_ROTULO)
          .map((parte) => etiquetaMetadato(parte, locale))
          .join(SEPARADOR_ROTULO),
      })),
    }));
  });
}

/**
 * `useIndicadores` para pintar: el mismo catálogo, con sus textos en el idioma de la página.
 * Vale también para la lógica, porque códigos, fuentes y dimensiones no cambian; las unidades
 * siguen en español, porque se comparan: se pintan con `etiquetaUnidad`.
 */
export function useIndicadoresPintados(): ReturnType<typeof useIndicadores> {
  const catalogo = useIndicadores();
  const locale = useLocale();
  return {
    ...catalogo,
    indicadores: indicadoresPintados(catalogo.indicadores, catalogo.vocabulario, locale),
    vocabulario: vocabularioPintado(catalogo.vocabulario, locale),
  };
}
