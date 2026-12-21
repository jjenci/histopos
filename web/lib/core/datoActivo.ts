/**
 * El DATO ACTIVO y su lente (fase 2 de la generalización, decisión 1.1). Qué se mira
 * (`dato.metrica`) y cómo se pinta (`lens`) tienen que casar, y aquí está la única regla:
 *
 * - `metrica: null` es «SIN DATO»: el mapa no pinta ninguna medida. Es el aterrizaje (el mapa
 *   político) y solo admite lentes que no codifican medida (`DescriptorLente.codifica === null`):
 *   el mapa político, la consulta, el Gobierno… Antes `null` era el escenario electoral entero;
 *   ahora lo electoral es una medida explícita de su dominio (`{ kind: "resultado" }`).
 * - Una medida que pintan las lentes (`DescriptorMedida.pintado === "lente"`, el resultado
 *   electoral) se pinta con una de las lentes que la codifican o con una superpuesta (la
 *   consulta); si la vista no trae ninguna, con la suya por defecto (`lenteDefecto`).
 * - Una medida coropleta (un indicador, una fórmula, el % de un partido) la pinta el mapa como
 *   gradiente: la lente no pinta nada, y una que codifique otra medida no significa nada.
 *
 * Todo es puro y pregunta al catálogo por el `kind`: el núcleo no sabe qué dominios hay.
 */
import type { DatoActivo, Lens, QueryMetric } from "@/lib/store/types";
import { catalogo, type DescriptorMedida } from "./medida";
import { cartografiaDe } from "./cartografia";

/** El dato activo de una aplicación recién abierta: sin dato (el mapa político). */
export const DATO_INICIAL: DatoActivo = {
  metrica: null,
  variante: null,
  dimensiones: null,
  periodo: null,
  dataset: null,
  vintage: { modo: "vigente" },
};

/** La lente de «sin dato» y a la que cae la vista cuando la suya no vale. */
const POLITICO: Lens = { kind: "politico" };

/** ¿La vista está sin dato? */
export function esSinDato(dato: Pick<DatoActivo, "metrica">): boolean {
  return dato.metrica === null;
}

/** ¿La pintan las lentes (el resultado electoral) en vez de una coropleta? */
export function pintaPorLente(m: QueryMetric | null): boolean {
  return !!m && catalogo().medida(m.kind)?.pintado === "lente";
}

/**
 * La medida cuyo valor pinta la lente en cada ubicación (`DescriptorLente.valor`: el ganador, la
 * participación), para decirlo con palabras; `null` si no pinta un valor que se pueda decir (el
 * mapa político, el podio, el Gobierno) o si nadie la registra.
 */
export function medidaDeLente(lens: Lens): QueryMetric | null {
  return catalogo().lente(lens.kind)?.valor?.(lens) ?? null;
}

/**
 * La medida que el mapa pinta como coropleta, o `null` (sin dato, o una medida de lente). Es lo
 * que era `dato.metrica` para quien la pintaba, la tabulaba o le pedía valores: con `null` el
 * mapa lo pintaba la lente, y sigue siendo así.
 */
export function metricaCoropleta(m: QueryMetric | null): QueryMetric | null {
  return m && catalogo().medida(m.kind)?.pintado === "coropleta" ? m : null;
}

/** La lente de un `kind` tal como la ofrecen las listas (la primera de sus opciones). */
function lenteDeKind(kind: string | undefined): Lens | null {
  if (!kind) return null;
  const d = catalogo().lente(kind);
  return d?.opciones[0] ?? d?.deTexto(null) ?? null;
}

/**
 * La lente que corresponde al dato si la vista no dice otra: la de su medida si la pintan las
 * lentes (el ganador para el resultado) y, si no, el mapa político. Es el defecto de un enlace
 * sin `l=` y la lente a la que se vuelve al quitar una consulta.
 */
export function lenteDelDato(m: QueryMetric | null): Lens {
  const d = m ? catalogo().medida(m.kind) : null;
  return (d?.pintado === "lente" ? lenteDeKind(d.lenteDefecto) : null) ?? POLITICO;
}

/**
 * La lente que casa con el dato (ver la cabecera). Devuelve el MISMO objeto si ya casa: los
 * selectores del store comparan por referencia.
 */
export function coherenciaDatoLente(m: QueryMetric | null, lens: Lens): Lens {
  const dl = catalogo().lente(lens.kind);
  if (m === null) return dl && dl.codifica === null ? lens : POLITICO;
  if (catalogo().medida(m.kind)?.pintado === "lente") {
    return dl && (dl.codifica === m.kind || dl.superpuesta) ? lens : lenteDelDato(m);
  }
  return dl && dl.codifica === null ? lens : POLITICO;
}

/**
 * La medida que queda al elegir `lens` con `actual` en el mapa:
 * - una lente que codifica una medida la pone si no es la que se mira (elegir «Ganador» es
 *   pedir el resultado electoral);
 * - una que no codifica ninguna quita la medida de lente (el mapa político no pinta el
 *   resultado), pero no la coropleta: retirar un dato es cosa de quien elige la lente;
 * - una superpuesta (la consulta) no toca nada.
 */
export function metricaParaLente(lens: Lens, actual: QueryMetric | null): QueryMetric | null {
  const dl = catalogo().lente(lens.kind);
  if (!dl || dl.superpuesta) return actual;
  if (dl.codifica === null) return pintaPorLente(actual) ? null : actual;
  if (actual?.kind === dl.codifica) return actual;
  return catalogo().medida(dl.codifica)?.crear(actual) ?? actual;
}

/**
 * La lente que corresponde a una fuente de fronteras: la misma si su descriptor la admite
 * (`admiteCartografia`, `DescriptorLente`) y, si no, el mapa político. Cada lente declara
 * sobre qué cartografías vale: las electorales, no sobre las históricas (sus unidades no casan
 * con ninguna circunscripción); Gobierno, sí con OpenHistoricalMap pero no con una
 * interpretación; el mapa político y la consulta, sobre cualquiera. Una lente que el catálogo no
 * describe no se toca. Devuelve el MISMO objeto si no hay nada que cambiar.
 */
export function lenteParaFuente(lens: Lens, fuente: string | null): Lens {
  const d = catalogo().lente(lens.kind);
  return !d || d.admiteCartografia(cartografiaDe(fuente)) ? lens : POLITICO;
}

/**
 * El dato y la lente que valen sobre la cartografía `fuente`: si la medida no la admite
 * (`DescriptorMedida.admiteCartografia`: toda medida electoral, el resultado o un `%` de votos,
 * sobre fronteras históricas), la vista cae a «sin dato»; si la lente no la admite, al mapa
 * político; y la lente casa con el dato que queda. Es la regla de la incidencia 51 hecha
 * general: ninguna cartografía produce lo de un dominio que no la admite. Quien la aplica a un
 * dato que está en la selección de datos deja `datoEnMapa` en `null` (la entrada espera en la
 * lista). Devuelve los MISMOS objetos si no hay nada que cambiar.
 */
export function vistaParaCartografia(
  m: QueryMetric | null,
  lens: Lens,
  fuente: string | null,
): { metrica: QueryMetric | null; lens: Lens } {
  const metrica = medidaParaCartografia(m, fuente);
  return { metrica, lens: coherenciaDatoLente(metrica, lenteParaFuente(lens, fuente)) };
}

/**
 * La medida que vale sobre la cartografía `fuente`: la misma, o `null` («sin dato») si su
 * descriptor no la admite (`DescriptorMedida.admiteCartografia`). Es la parte de la medida de
 * `vistaParaCartografia`, para quien no tiene lente que casar (las medidas de la vista).
 */
export function medidaParaCartografia(m: QueryMetric | null, fuente: string | null): QueryMetric | null {
  const dm = m ? catalogo().medida(m.kind) : null;
  return dm?.admiteCartografia && !dm.admiteCartografia(cartografiaDe(fuente)) ? null : m;
}

/**
 * Las medidas de lente que se ofrecen como dato sobre la cartografía `fuente` (el «Resultado
 * electoral» de los selectores de dato), en el orden del catálogo. Las aporta cada dominio: con
 * el suyo apagado, no hay ninguna.
 */
export function medidasDeLenteOfrecidas(fuente: string | null): readonly DescriptorMedida[] {
  const c = cartografiaDe(fuente);
  return catalogo()
    .medidas()
    .filter((d) => d.pintado === "lente" && d.ofrecidaEn.has("dato") && (d.admiteCartografia?.(c) ?? true));
}

/**
 * Las medidas de los DOMINIOS que se ofrecen como dato del mapa (una coropleta: la participación,
 * el % de un partido…) sobre la cartografía `fuente`, en el orden del catálogo. Las del núcleo
 * (los indicadores, las fórmulas) las ofrece el selector desde sus catálogos; las de un dominio
 * apagado no están.
 */
export function medidasDeDatoOfrecidas(fuente: string | null): readonly DescriptorMedida[] {
  const c = cartografiaDe(fuente);
  return catalogo()
    .medidas()
    .filter(
      (d) =>
        d.dominio !== null &&
        d.pintado === "coropleta" &&
        d.ofrecidaEn.has("dato") &&
        (d.admiteCartografia?.(c) ?? true),
    );
}

/**
 * La medida que queda al elegir `lens` de una LISTA de lentes (el Gestor, la ficha
 * «Codificación»): la de `metricaParaLente` y, además, una lente que no pinta medida retira la
 * coropleta (con un dato el mapa es su coropleta: elegir el mapa político es dejarlo).
 */
export function metricaAlElegirLente(lens: Lens, actual: QueryMetric | null): QueryMetric | null {
  const dl = catalogo().lente(lens.kind);
  if (dl && !dl.superpuesta && dl.codifica === null && metricaCoropleta(actual)) return null;
  return metricaParaLente(lens, actual);
}
