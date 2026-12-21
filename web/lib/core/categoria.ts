// ─────────────────────────────────────────────────────────────────────────────
// MEDIDAS CATEGÓRICAS (generalización, fase 6, H5). Una medida cuyo valor no es una cifra sino
// una CATEGORÍA de un diccionario: cada categoría con su valor (la identidad, la que se filtra y
// se compara), su etiqueta (lo que se lee), su sigla, su color y, si la tiene, su grupo.
//
// El diccionario viaja con el dato (`SerieServida.categorias`, `lib/core/datos.ts`): en una serie
// categórica `filas.v` es el ÍNDICE en él, y `celdasDe` entrega cada celda con el valor de su
// categoría (`Celda.v`) y la categoría misma (`Celda.categoria`). Una medida que la sabe sin
// datos la declara en su descriptor (`DescriptorMedida.categorias`). Una celda «heredada» de la
// unidad que la contiene (la regla `heredar`, `lib/core/agregacion.ts`) lleva la procedencia
// `heredado` con la clave de esa unidad (`de`): se pinta con el TINTE de su color y un contorno
// discontinuo (`MarcaHeredados`), como las dependencias del mapa político.
//
// Lo que aquí hay es lo que necesitan el mapa (color por unidad y marca de lo heredado), la
// leyenda (entradas con recuento, en orden estable), la Tabla y la exportación (la etiqueta) y la
// comparación (cambió / igual). Puro: sin React, sin BD y sin literales de ningún dominio.
// ─────────────────────────────────────────────────────────────────────────────

import { oscurecer } from "@/lib/colors";
import { tinteSoberano } from "./colorTinte";
import { catalogo, type ContextoLectura, type QueryMetric } from "./medida";
import { celdaDe, type Celda, type Fila } from "./fila";
import { esHeredado } from "./procedencia";
import type { CompareResult } from "./compare";

/** Una categoría del diccionario de una medida categórica. */
export interface Categoria {
  /** Su identidad: lo que vale la celda (`Celda.v`), lo que se filtra (`en`) y se compara. */
  valor: string;
  /** Lo que se lee (la Tabla, la exportación, la leyenda). */
  etiqueta: string;
  /** El rótulo corto, si lo tiene (la leyenda lo prefiere a la etiqueta). */
  sigla?: string | null;
  /** Con qué se pinta (`#RRGGBB`). */
  color: string;
  /** A qué familia pertenece, si el diccionario las agrupa. */
  grupo?: string | null;
}

/** El diccionario de una medida categórica, en su orden (el que desempata la leyenda). */
export type DiccionarioCategorias = readonly Categoria[];

/**
 * El color de un valor que el diccionario no conoce (hay valor, pero no categoría): gris medio,
 * distinto del «sin dato» (sin relleno) del mapa.
 */
export const COLOR_SIN_CATEGORIA = "#9ca3af";

/**
 * Cuánto se oscurece el color de una categoría para el contorno de lo heredado: con 0,45 el borde
 * pasa de 3:1 contra el tinte en los colores medidos (el de la lente de gobierno).
 */
export const K_BORDE_DE_HEREDADO = 0.45;

const HEX6 = /^#[0-9a-f]{6}$/i;

/** El relleno de una unidad que hereda su categoría: el TINTE de su color (mismo tono, más claro). */
export function rellenoDeHeredado(color: string): string {
  return HEX6.test(color) ? tinteSoberano(color) : color;
}

/** El contorno discontinuo de lo heredado: el color de la categoría, oscurecido. */
export function bordeDeHeredado(color: string): string {
  return HEX6.test(color) ? oscurecer(color, K_BORDE_DE_HEREDADO) : color;
}

/** La categoría de un valor en un diccionario; `null` si no está (o no hay valor). */
export function categoriaDe(dicc: DiccionarioCategorias | null | undefined, valor: string | number | null | undefined): Categoria | null {
  if (valor === null || valor === undefined || !dicc) return null;
  const v = String(valor);
  return dicc.find((c) => c.valor === v) ?? null;
}

/** El color de una categoría; el de «sin categoría» si no la hay. */
export function colorDeCategoria(c: Categoria | null | undefined): string {
  return c?.color ?? COLOR_SIN_CATEGORIA;
}

/** Lo que se lee de una categoría; sin categoría, el valor tal cual (o nada). */
export function etiquetaDeCategoria(c: Categoria | null | undefined, valor?: string | number | null): string {
  return c?.etiqueta ?? (valor === null || valor === undefined ? "" : String(valor));
}

// ─── La medida ───────────────────────────────────────────────────────────────

/** ¿La medida es categórica? (`TipoMedida` `categoria`, el de su `kind` o el de esa medida). */
export function esMedidaCategorica(m: QueryMetric | null | undefined): boolean {
  if (!m) return false;
  const d = catalogo().medida(m.kind);
  return !!d && (d.tipoDe?.(m) ?? d.tipo) === "categoria";
}

/** Lo que una medida categórica vale en una fila. */
export interface CategoriaEnFila {
  /** El valor de la celda (la identidad de la categoría). */
  valor: string;
  /** Su categoría; `null` si el diccionario no la conoce. */
  categoria: Categoria | null;
  /** La clave de la unidad de la que hereda; `null` si el valor es suyo. */
  heredadoDe: string | null;
}

/**
 * Lo que vale una medida categórica en una fila: el valor de su celda, la categoría que trae la
 * celda (la del dato servido) o, si no la trae, la del diccionario del descriptor, y de quién la
 * hereda. `null` sin valor.
 */
export function categoriaEn(fila: Fila, m: QueryMetric, ctx?: ContextoLectura): CategoriaEnFila | null {
  const celda = celdaDe(fila, m, ctx);
  return celda ? categoriaDeCelda(celda, () => catalogo().medida(m.kind)?.categorias?.(m) ?? null) : null;
}

/** Lo que vale una celda categórica (`categoriaEn` sin la fila); `null` sin valor. */
export function categoriaDeCelda(
  celda: Pick<Celda, "v" | "origen" | "categoria">,
  diccionario?: () => DiccionarioCategorias | null,
): CategoriaEnFila | null {
  if (celda.v === null || celda.v === undefined) return null;
  const valor = String(celda.v);
  const categoria = celda.categoria ?? categoriaDe(diccionario?.() ?? null, valor);
  return { valor, categoria, heredadoDe: esHeredado(celda.origen) ? celda.origen.de : null };
}

// ─── El mapa ─────────────────────────────────────────────────────────────────

/**
 * Los colores del mapa para una medida categórica (el camino general de color, `coloresOverride`):
 * el de la categoría de cada unidad, su TINTE si la hereda, y el de «sin categoría» si el
 * diccionario no la conoce. Una unidad sin valor no entra: queda sin relleno, «sin dato».
 */
export function coloresCategoricos(
  filas: readonly Fila[],
  m: QueryMetric,
  ctx?: ContextoLectura,
): Array<{ clave: string; color: string }> {
  return coloresDeCategorias(filas.map((f) => [f.clave, categoriaEn(f, m, ctx)] as const));
}

/**
 * Una unidad y lo que vale en ella una medida categórica (`null` sin valor). Es la forma con que se
 * pinta, se marca y se cuenta en la leyenda lo que no llega en las filas de la vista: las celdas que
 * una lente pide por unidad (`DescriptorLente.deUnidades`, fase 6, H7).
 */
export type CategoriaDeUnidad = readonly [clave: string, valor: CategoriaEnFila | null];

/** Los colores del mapa de unas unidades (`coloresCategoricos` sin las filas). */
export function coloresDeCategorias(unidades: Iterable<CategoriaDeUnidad>): Array<{ clave: string; color: string }> {
  const out: Array<{ clave: string; color: string }> = [];
  for (const [clave, c] of unidades) {
    if (!c) continue;
    const color = colorDeCategoria(c.categoria);
    out.push({ clave, color: c.heredadoDe !== null ? rellenoDeHeredado(color) : color });
  }
  return out;
}

/**
 * La marca de lo HEREDADO que pinta el mapa (`HEREDADO_LAYER` de `components/ElectionMap.tsx`): las
 * unidades que toman su valor de la que las contiene y el contorno de cada una. No es una trama: el
 * relleno ya trae el tinte (`coloresCategoricos`); el mapa le pone el contorno discontinuo. Sin
 * heredados, `codigos` y `bordes` vacíos. Es neutra: la usa cualquier medida que herede.
 */
export interface MarcaHeredados {
  tipo: "heredado";
  codigos: string[];
  /** El color del contorno de cada una, por clave. */
  bordes: { clave: string; color: string }[];
}

/** La marca de lo heredado de una medida categórica en unas filas. */
export function marcaHeredados(filas: readonly Fila[], m: QueryMetric, ctx?: ContextoLectura): MarcaHeredados {
  return marcaDeCategorias(filas.map((f) => [f.clave, categoriaEn(f, m, ctx)] as const));
}

/** La marca de lo heredado de unas unidades (`marcaHeredados` sin las filas). */
export function marcaDeCategorias(unidades: Iterable<CategoriaDeUnidad>): MarcaHeredados {
  const codigos: string[] = [];
  const bordes: MarcaHeredados["bordes"] = [];
  for (const [clave, c] of unidades) {
    if (!c || c.heredadoDe === null) continue;
    codigos.push(clave);
    bordes.push({ clave, color: bordeDeHeredado(colorDeCategoria(c.categoria)) });
  }
  return { tipo: "heredado", codigos, bordes };
}

// ─── La leyenda ──────────────────────────────────────────────────────────────

/** Una entrada de la leyenda categórica: una categoría presente y cuántas unidades la llevan. */
export interface EntradaLeyendaCategorica {
  valor: string;
  /** El rótulo: la sigla si la tiene; si no, la etiqueta. */
  rotulo: string;
  /** La etiqueta completa (el título de la entrada). */
  etiqueta: string;
  color: string;
  /** Unidades con esta categoría (propia o heredada). */
  n: number;
  /** De ellas, las que la heredan. */
  heredadas: number;
}

export interface LeyendaCategorica {
  /** Las categorías presentes, de más a menos unidades (desempata el orden del diccionario). */
  entradas: EntradaLeyendaCategorica[];
  /** Unidades con valor que el diccionario no conoce. */
  sinCategoria: number;
  /** Unidades sin valor. */
  sinDato: number;
  /** Unidades que heredan su categoría (de todas las entradas y de «sin categoría»). */
  heredadas: number;
}

/**
 * Lo que dice la leyenda de una medida categórica sobre unas filas: cada categoría presente con su
 * recuento, en orden ESTABLE (más unidades primero; a igualdad, el orden del diccionario del
 * descriptor si lo hay, y si no el rótulo y el valor), «sin categoría», «sin dato» y cuántas
 * heredan.
 */
export function leyendaCategorica(filas: readonly Fila[], m: QueryMetric, ctx?: ContextoLectura): LeyendaCategorica {
  return leyendaDeCategorias(
    filas.map((f) => [f.clave, categoriaEn(f, m, ctx)] as const),
    { diccionario: catalogo().medida(m.kind)?.categorias?.(m) ?? null },
  );
}

/** Lo que cambia la cuenta de la leyenda (`leyendaDeCategorias`). */
export interface OpcionesLeyendaCategorica {
  /** El diccionario de la medida, si lo declara: su orden desempata. */
  diccionario?: DiccionarioCategorias | null;
  /**
   * Valores que, aunque el diccionario los conozca, la leyenda cuenta como «sin categoría conocida»
   * (con su muestra gris y al final, no como una entrada más): el «sin partido» de quien gobierna.
   */
  sinCategoria?: readonly string[];
}

/**
 * La leyenda de unas unidades (`leyendaCategorica` sin las filas). Cada clave cuenta una vez. A igualdad
 * de unidades desempata el orden del diccionario y, después, el rótulo (`localeCompare`) y el valor.
 */
export function leyendaDeCategorias(unidades: Iterable<CategoriaDeUnidad>, o: OpcionesLeyendaCategorica = {}): LeyendaCategorica {
  const porValor = new Map<string, EntradaLeyendaCategorica>();
  const aparte = new Set(o.sinCategoria ?? []);
  const vistas = new Set<string>();
  let sinCategoria = 0;
  let sinDato = 0;
  let heredadas = 0;
  for (const [clave, c] of unidades) {
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    if (!c) {
      sinDato++;
      continue;
    }
    const hereda = c.heredadoDe !== null;
    if (hereda) heredadas++;
    if (!c.categoria || aparte.has(c.valor)) {
      sinCategoria++;
      continue;
    }
    let e = porValor.get(c.valor);
    if (!e) {
      const cat = c.categoria;
      porValor.set(
        c.valor,
        (e = { valor: c.valor, rotulo: cat.sigla || cat.etiqueta, etiqueta: cat.etiqueta, color: cat.color, n: 0, heredadas: 0 }),
      );
    }
    e.n++;
    if (hereda) e.heredadas++;
  }
  const posicion = new Map((o.diccionario ?? []).map((c, i) => [c.valor, i]));
  const enDicc = (v: string) => posicion.get(v) ?? Number.POSITIVE_INFINITY;
  const entradas = [...porValor.values()].sort((a, b) => {
    if (a.n !== b.n) return b.n - a.n;
    const pa = enDicc(a.valor);
    const pb = enDicc(b.valor);
    if (pa !== pb) return pa < pb ? -1 : 1;
    const r = a.rotulo.localeCompare(b.rotulo);
    if (r !== 0) return r;
    return a.valor < b.valor ? -1 : a.valor > b.valor ? 1 : 0;
  });
  return { entradas, sinCategoria, sinDato, heredadas };
}

// ─── Comparación ─────────────────────────────────────────────────────────────

/**
 * Cambió / igual entre dos valores categóricos (`comparar` en modo `flip`, `lib/core/compare.ts`),
 * con las ETIQUETAS en `a` y `b`: `formatCompareResult` dice «Etiqueta A → Etiqueta B». Se compara
 * por el valor (la identidad), no por la etiqueta. Falta alguno → `flip: null`.
 */
export function compararCategorias(a: CategoriaEnFila | null, b: CategoriaEnFila | null): CompareResult {
  const flip = a === null || b === null ? null : a.valor !== b.valor;
  return {
    modo: "flip",
    a: a ? etiquetaDeCategoria(a.categoria, a.valor) : null,
    b: b ? etiquetaDeCategoria(b.categoria, b.valor) : null,
    diff: null,
    flip,
  };
}
