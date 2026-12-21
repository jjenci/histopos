// ─────────────────────────────────────────────────────────────────────────────
// FÓRMULAS: métricas compuestas por el usuario a partir de indicadores, con un
// conjunto CERRADO de operadores (decisión D4: sin parser, sin texto libre).
//
// Una fórmula es un árbol pequeño de nodos tipados:
//   · un operando de DATO: un indicador con su expresión, su recorte, su fuente y,
//     si se quiere, un periodo fijado («la población de 2020»);
//   · una CONSTANTE con rótulo (×100, ×1.000.000 · M US$ → US$). El rótulo es una
//     etiqueta, no una expresión;
//   · una OPERACIÓN de dos nodos: suma, resta, producto, cociente o «% de».
//
// Por qué así y no un DSL: las mismas razones que la cabecera de `relaciones.ts`.
// Cada operador tiene una regla de TIPO (qué magnitud sale de qué magnitudes) y una
// regla de AGREGACIÓN que se deriva de ella; con texto libre ninguna de las dos se
// podría garantizar.
//
// Cómo se evalúa: cada operando de dato vive en una RANURA propia, su celda de la
// fila (`claveDeRanura(claveOperando(op))`), no en la del indicador. Así
// el PIB de 2008 de un rebase no pisa al PIB de la cinta, y la fuente fijada de un
// operando no pisa la del mapa. La fórmula NUNCA se guarda en el item: se calcula
// al leer (`evaluarFormula`), de modo que el orden queda fijado por construcción:
//
//   observado → ediciones del escenario (también en las ranuras) → fórmula
//
// y en un agregado (CCAA, grupo, total): cada ranura se agrega con su propia regla
// (`agregar()`: el PIB suma, la población suma, un per cápita hace media ponderada)
// y la fórmula se aplica después, Σ PIB / Σ población. Nada suma un per cápita. Las
// ranuras de una fórmula se agregan sobre los MISMOS miembros: los que las traen
// todas (`itemDeFormula`), para que un miembro sin PIB no sume población.
//
// Todo aquí es puro: lo usan `getMetricValue`, la Tabla, el hover y los tests.
// ─────────────────────────────────────────────────────────────────────────────

import type { IndicadorDisponible } from "@/lib/types";
import { celdaDe, claveDeRanura, type Fila } from "./fila";
import type { ClaveMedida } from "./medida";
import { esDerivadoTerritorial, type Procedencia } from "./procedencia";
import { claveEfectiva, hayDimensiones, type Dimensiones } from "./claveIndicador";
import { indicadorAgg } from "./indicadores";
import { combinarFlagsDe, esCopyleft, puedeDerivar, type FlagsLicencia } from "./licencias";
import { etiquetaIndicador } from "./etiquetaIndicador";
import { aniosDeCobertura, coberturaDe, expresionCasa } from "./ejeTiempo";
import { agregadoConjunto, tieneRanurasAgregadas } from "./agregado";
import { memoPorIdioma } from "./porIdioma";
import { t, type Locale } from "@/lib/i18n";
import { conPorcentaje, formatearNumero as formatearNumeroIntl } from "@/lib/i18n/formato";

// ─── Tipos ───────────────────────────────────────────────────────────────────

export type OperadorFormula = "suma" | "resta" | "producto" | "cociente" | "pct_de";

export const OPERADORES: readonly OperadorFormula[] = ["cociente", "producto", "suma", "resta", "pct_de"];

/** Símbolo de cada operador en la etiqueta y en la traza. */
export const SIMBOLO: Record<OperadorFormula, string> = {
  suma: "+",
  resta: "−",
  producto: "×",
  cociente: "/",
  pct_de: "% de",
};

/** Nombre de cada operador en el selector. */
export const nombresOperador = memoPorIdioma((locale): Record<OperadorFormula, string> => ({
  cociente: t("nucleo.formula.operador.cociente", undefined, locale),
  producto: t("nucleo.formula.operador.producto", undefined, locale),
  suma: t("nucleo.formula.operador.suma", undefined, locale),
  resta: t("nucleo.formula.operador.resta", undefined, locale),
  pct_de: t("nucleo.formula.operador.pctDe", undefined, locale),
}));

/**
 * Un indicador como operando. Sin `periodo` = el de la cinta; con él = fijado
 * (deflactar, rebase). `fuente` es un `source_id` (edición fijada), `dataset` el
 * dataset preferido; sin ninguno, la fuente que el servidor resuelva.
 */
export interface OperandoDato {
  tipo: "dato";
  codigo: string;
  dimensiones?: Record<string, string>;
  variante?: Record<string, string>;
  dataset?: string;
  fuente?: string;
  periodo?: string;
}

/** Un número con rótulo (×100, ×1.000.000 · M US$ → US$). */
export interface OperandoConst {
  tipo: "constante";
  valor: number;
  rotulo: string;
}

export interface NodoOp {
  tipo: "op";
  op: OperadorFormula;
  a: NodoFormula;
  b: NodoFormula;
}

export type NodoFormula = OperandoDato | OperandoConst | NodoOp;

/** Cómo se montó la fórmula en el compositor (solo informa a la UI). */
export type PlantillaFormula = "per_capita" | "deflactar" | "rebase" | "porcentaje";

export interface Formula {
  id: string;
  /** Nombre que le da el usuario; vacío = la etiqueta por defecto. */
  nombre: string;
  raiz: NodoFormula;
  plantilla?: PlantillaFormula | null;
}

/** Topes: un árbol de profundidad 3 y 4 operandos de dato caben en los 4 créditos. */
export const MAX_PROFUNDIDAD = 3;
export const MAX_OPERANDOS_DATO = 4;
export const MAX_FORMULAS = 20;
export const MAX_NOMBRE_FORMULA = 80;

// ─── Ranuras ─────────────────────────────────────────────────────────────────

/**
 * Separador de la RANURA de un operando (su celda en la fila). `partirClaveEfectiva`
 * ignora todo lo que va detrás, así que la regla de agregación, los pesos y los
 * nombres siguen saliendo del indicador. Ni un código, ni una expresión, ni un
 * periodo llevan `~`.
 */
export const SEP_RANURA = "~";

/**
 * Clave de la ranura de un operando: clave efectiva + fuente + periodo (+ variante).
 * Siempre lleva ranura, aunque sea «auto» y «cinta»: así nunca comparte clave con el
 * dato del mapa ni con un peso, y una edición de ese dato no se cuela dos veces.
 */
export function claveOperando(op: OperandoDato): string {
  const ce = claveEfectiva(op.codigo, op.dimensiones);
  const src = op.fuente ? `src:${op.fuente}` : op.dataset ? `ds:${op.dataset}` : "auto";
  const per = op.periodo ?? "cinta";
  const v = op.variante && Object.keys(op.variante).length > 0
    ? `${SEP_RANURA}v${JSON.stringify(op.variante, Object.keys(op.variante).sort())}`
    : "";
  return `${ce}${SEP_RANURA}${src}${SEP_RANURA}${per}${v}`;
}

/** ¿Es la clave una ranura de operando y no un indicador? */
export function esRanura(clave: string): boolean {
  return clave.includes(SEP_RANURA);
}

/** La clave efectiva del indicador de una ranura (la propia clave si no lo es). */
export function claveBaseDeRanura(clave: string): string {
  const i = clave.indexOf(SEP_RANURA);
  return i < 0 ? clave : clave.slice(0, i);
}

// ─── Recorridos ──────────────────────────────────────────────────────────────

/** Los operandos de dato de un árbol, en orden de lectura (a antes que b). */
export function hojasDato(n: NodoFormula): OperandoDato[] {
  if (n.tipo === "dato") return [n];
  if (n.tipo === "constante") return [];
  return [...hojasDato(n.a), ...hojasDato(n.b)];
}

export function profundidad(n: NodoFormula): number {
  return n.tipo === "op" ? 1 + Math.max(profundidad(n.a), profundidad(n.b)) : 0;
}

// ─── Magnitud y unidades ─────────────────────────────────────────────────────

/**
 * Qué clase de magnitud es un nodo. Gobierna los operadores admitidos y cómo se
 * agrega el resultado:
 *   · extensiva  se suma al juntar territorios (población, PIB);
 *   · intensiva  no se suma (per cápita, tasas): se recompone;
 *   · indice     número índice: no se combina con nada al agregar;
 *   · escalar    una constante.
 */
export type Magnitud = "extensiva" | "intensiva" | "indice" | "escalar";

export function magnitudOperando(op: Pick<OperandoDato, "codigo" | "dimensiones">): Magnitud {
  const agg = indicadorAgg(op.codigo, op.dimensiones);
  if (agg.modo === "suma") return "extensiva";
  if (agg.modo === "media_ponderada") return "intensiva";
  return "indice";
}

/** Unidad de un operando según el catálogo (`null` = no declarada). */
export type UnidadDe = (op: OperandoDato) => string | null;

/** Lo que se sabe del árbol: su magnitud, su unidad y lo que hay que decir. */
export interface TipoFormula {
  magnitud: Magnitud;
  /** Unidad compuesta («M US$ / personas»); `null` si falta alguna. */
  unidad: string | null;
  /** «porcentaje» solo cuando la raíz es un «% de». */
  tipo: "numero" | "porcentaje";
  /** Lo que impide guardar. */
  errores: string[];
  /** Lo que se guarda, pero se dice. */
  avisos: string[];
}

const mismaUnidad = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const conParentesis = (u: string) => (/[×/]/.test(u) ? `(${u})` : u);

/** Tipa un árbol con las reglas del conjunto cerrado. Pura. */
export function tiparFormula(raiz: NodoFormula, unidadDe: UnidadDe, locale: Locale = "es"): TipoFormula {
  const errores: string[] = [];
  const avisos: string[] = [];
  const sinUnidad = new Set<string>();

  const visitar = (n: NodoFormula): { magnitud: Magnitud; unidad: string | null; codigo?: string } => {
    if (n.tipo === "constante") return { magnitud: "escalar", unidad: null };
    if (n.tipo === "dato") {
      const u = unidadDe(n);
      if (u === null) sinUnidad.add(n.codigo);
      return { magnitud: magnitudOperando(n), unidad: u, codigo: n.codigo };
    }
    const a = visitar(n.a);
    const b = visitar(n.b);
    const hayIndice = a.magnitud === "indice" || b.magnitud === "indice";
    const conConst = a.magnitud === "escalar" || b.magnitud === "escalar";
    switch (n.op) {
      case "suma":
      case "resta": {
        if (conConst) {
          errores.push(t(n.op === "suma" ? "nucleo.formula.error.constanteSuma" : "nucleo.formula.error.constanteResta", undefined, locale));
          return { magnitud: a.magnitud === "escalar" ? b.magnitud : a.magnitud, unidad: a.unidad ?? b.unidad };
        }
        if (a.unidad && b.unidad && !mismaUnidad(a.unidad, b.unidad)) {
          errores.push(
            t(n.op === "suma" ? "nucleo.formula.error.unidadesSuma" : "nucleo.formula.error.unidadesResta", { a: a.unidad, b: b.unidad }, locale),
          );
        } else if (!hayIndice && a.magnitud !== b.magnitud) {
          errores.push(t(n.op === "suma" ? "nucleo.formula.error.magnitudSuma" : "nucleo.formula.error.magnitudResta", undefined, locale));
        }
        return { magnitud: hayIndice ? "indice" : a.magnitud, unidad: a.unidad ?? b.unidad };
      }
      case "producto": {
        const unidad = componerUnidad(a.unidad, b.unidad, "×", a.magnitud, b.magnitud);
        if (hayIndice) return { magnitud: "indice", unidad };
        if (a.magnitud === "escalar") return { magnitud: b.magnitud, unidad };
        if (b.magnitud === "escalar") return { magnitud: a.magnitud, unidad };
        if (a.magnitud === "extensiva" && b.magnitud === "extensiva") {
          errores.push(t("nucleo.formula.error.productoTotales", undefined, locale));
          return { magnitud: "extensiva", unidad };
        }
        return { magnitud: a.magnitud === "extensiva" || b.magnitud === "extensiva" ? "extensiva" : "intensiva", unidad };
      }
      case "cociente": {
        const unidad = componerUnidad(a.unidad, b.unidad, "/", a.magnitud, b.magnitud);
        if (a.magnitud === "escalar") {
          errores.push(t("nucleo.formula.error.constanteNumerador", undefined, locale));
          return { magnitud: b.magnitud, unidad };
        }
        if (hayIndice) return { magnitud: "indice", unidad };
        if (b.magnitud === "escalar") return { magnitud: a.magnitud, unidad };
        if (a.magnitud === "extensiva" && b.magnitud === "extensiva") return { magnitud: "intensiva", unidad };
        if (a.magnitud === "extensiva" && b.magnitud === "intensiva") return { magnitud: "extensiva", unidad };
        if (a.magnitud === "intensiva" && b.magnitud === "intensiva") return { magnitud: "intensiva", unidad };
        errores.push(t("nucleo.formula.error.perCapitaEntreTotal", undefined, locale));
        return { magnitud: "intensiva", unidad };
      }
      case "pct_de": {
        if (conConst) {
          errores.push(t("nucleo.formula.error.pctConstante", undefined, locale));
          return { magnitud: "intensiva", unidad: "%" };
        }
        const mismoCodigo = !!a.codigo && a.codigo === b.codigo;
        if (!mismoCodigo && a.unidad && b.unidad && !mismaUnidad(a.unidad, b.unidad)) {
          errores.push(t("nucleo.formula.error.pctUnidades", { a: a.unidad, b: b.unidad }, locale));
        }
        return { magnitud: hayIndice ? "indice" : "intensiva", unidad: "%" };
      }
    }
  };

  const r = visitar(raiz);
  if (raiz.tipo !== "op") errores.push(t("nucleo.formula.error.sinOperacion", undefined, locale));
  for (const codigo of sinUnidad) avisos.push(t("nucleo.formula.aviso.unidadNoDeclarada", { codigo }, locale));
  // La unidad compuesta se dice siempre; si ya hay un factor con rótulo en la raíz, se
  // nombra (el rótulo es lo que dice en qué unidad queda), y si no, se sugiere.
  const factor = raiz.tipo === "op" && raiz.op === "producto" && raiz.b.tipo === "constante" ? raiz.b : null;
  if (
    raiz.tipo === "op" &&
    (raiz.op === "cociente" || raiz.op === "producto") &&
    r.unidad &&
    /[×/]/.test(r.unidad)
  ) {
    avisos.push(
      factor
        ? factor.rotulo.trim()
          ? t(
              "nucleo.formula.aviso.unidadesFactorRotulo",
              { unidad: r.unidad, factor: formatearNumero(factor.valor, locale), rotulo: factor.rotulo.trim() },
              locale,
            )
          : t("nucleo.formula.aviso.unidadesFactor", { unidad: r.unidad, factor: formatearNumero(factor.valor, locale) }, locale)
        : t("nucleo.formula.aviso.unidadCompuesta", { unidad: r.unidad }, locale),
    );
  }
  return {
    magnitud: r.magnitud,
    unidad: r.unidad,
    tipo: raiz.tipo === "op" && raiz.op === "pct_de" ? "porcentaje" : "numero",
    errores,
    avisos,
  };
}

function componerUnidad(
  a: string | null,
  b: string | null,
  simbolo: "×" | "/",
  ma: Magnitud,
  mb: Magnitud,
): string | null {
  // La constante no tiene unidad: su rótulo ya dice qué hace.
  if (ma === "escalar") return b;
  if (mb === "escalar") return a;
  if (a === null || b === null) return null;
  // «razón» es una unidad más: se compara con las otras y viaja como dato, no se traduce.
  if (simbolo === "/" && mismaUnidad(a, b)) return "razón";
  return `${conParentesis(a)} ${simbolo} ${conParentesis(b)}`;
}

/** ¿Se agrega? Una fórmula con un índice no tiene agregado. */
export function esAgregable(f: Formula): boolean {
  return !hojasDato(f.raiz).some((op) => magnitudOperando(op) === "indice");
}

// ─── Evaluación ──────────────────────────────────────────────────────────────

/** La clave de la celda de la ranura de un operando (`claveDeRanura` de `claveOperando`). */
function claveCeldaOperando(op: OperandoDato): ClaveMedida {
  return claveDeRanura(claveOperando(op));
}

/** Valor de una ranura en el item: `null` si falta o si su licencia no deja derivar. */
function valorRanura(item: Fila, op: OperandoDato): number | null {
  const celda = celdaDe(item, claveCeldaOperando(op));
  const v = celda?.v;
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const lic = celda!.licencia;
  // Una fórmula ES una obra derivada: misma regla que `agregar()`.
  if (lic && !puedeDerivar(lic)) return null;
  return v;
}

function aplicar(op: OperadorFormula, a: number, b: number): number | null {
  switch (op) {
    case "suma": return a + b;
    case "resta": return a - b;
    case "producto": return a * b;
    case "cociente": return b !== 0 ? a / b : null;
    case "pct_de": return b !== 0 ? a / b : null;
  }
}

function evaluarNodo(item: Fila, n: NodoFormula): number | null {
  if (n.tipo === "constante") return Number.isFinite(n.valor) ? n.valor : null;
  if (n.tipo === "dato") return valorRanura(item, n);
  const a = evaluarNodo(item, n.a);
  if (a === null) return null;
  const b = evaluarNodo(item, n.b);
  if (b === null) return null;
  const r = aplicar(n.op, a, b);
  return r !== null && Number.isFinite(r) ? r : null;
}

const CLAVES_FORMULA = new WeakMap<NodoFormula, ClaveMedida[]>();

/** Las ranuras distintas de una fórmula, como claves de celda. */
function clavesDeFormula(raiz: NodoFormula): ClaveMedida[] {
  let claves = CLAVES_FORMULA.get(raiz);
  if (!claves) CLAVES_FORMULA.set(raiz, (claves = [...new Set(hojasDato(raiz).map(claveCeldaOperando))]));
  return claves;
}

/**
 * El item tal como lo lee la fórmula. En un agregado, sus operandos salen solo de
 * los miembros que los traen TODOS (`agregadoConjunto`): sumar la población de un
 * miembro sin PIB al denominador de un PIB per cápita lo hunde.
 */
export function itemDeFormula<T extends Fila>(item: T, f: Formula): T {
  return tieneRanurasAgregadas(item) ? agregadoConjunto(item, clavesDeFormula(f.raiz)) : item;
}

/** Valor de la fórmula en un item ya enriquecido (y con las ediciones aplicadas). */
export function evaluarFormula(item: Fila, f: Formula): number | null {
  return evaluarNodo(itemDeFormula(item, f), f.raiz);
}

/**
 * De dónde sale el valor de la fórmula en un item: el origen del primero de sus operandos que no
 * es una observación de la ubicación (un agregado desde abajo, un reparto); si todos lo son,
 * `undefined` (observado). Sobre el mismo conjunto de miembros que el valor (`itemDeFormula`).
 */
export function origenFormula(itemOriginal: Fila, f: Formula): Procedencia | undefined {
  const item = itemDeFormula(itemOriginal, f);
  for (const clave of clavesDeFormula(f.raiz)) {
    const p = celdaDe(item, clave)?.origen;
    if (esDerivadoTerritorial(p)) return p;
  }
  return undefined;
}

/** ¿Alguna ranura del item está vetada por licencia? */
export function bloqueadaPorLicencia(itemOriginal: Fila, f: Formula): boolean {
  const item = itemDeFormula(itemOriginal, f);
  return hojasDato(f.raiz).some((op) => {
    const lic = celdaDe(item, claveCeldaOperando(op))?.licencia;
    return !!lic && !puedeDerivar(lic);
  });
}

// ─── Catálogo: nombres, unidades, cobertura ──────────────────────────────────

type Ficha = Pick<IndicadorDisponible, "codigo" | "nombre" | "expresiones"> &
  Partial<Pick<IndicadorDisponible, "expresionDefecto" | "fuentes" | "unidad" | "cobertura">>;

/** La unidad de un operando según el catálogo: la de su expresión, si no la del indicador. */
export function unidadDesdeCatalogo(fichas: readonly Ficha[]): UnidadDe {
  return (op) => {
    const ficha = fichas.find((f) => f.codigo === op.codigo);
    if (!ficha) return null;
    const ce = claveEfectiva(op.codigo, op.dimensiones);
    const exacta = ficha.expresiones.find((e) => claveEfectiva(op.codigo, e.dimensiones) === ce);
    const casa = exacta ?? ficha.expresiones.find((e) => expresionCasa(e.dimensiones, op.dimensiones, ficha.expresionDefecto));
    return casa?.unidad ?? ficha.unidad ?? null;
  };
}

/** Nombre de la fuente elegida en un operando, si se eligió alguna. */
export function nombreFuenteOperando(op: OperandoDato, ficha: Ficha | undefined): string | null {
  if (!ficha) return op.fuente ?? op.dataset ?? null;
  if (op.fuente) {
    const f = (ficha.fuentes ?? []).find((x) => x.sourceId === op.fuente);
    return f ? (f.datasetNombre ?? f.nombre) + (f.vintage ? ` ${f.vintage}` : "") : op.fuente;
  }
  if (op.dataset) {
    const f = (ficha.fuentes ?? []).find((x) => x.dataset === op.dataset);
    return f?.datasetNombre ?? f?.nombre ?? op.dataset;
  }
  return null;
}

/** «PIB (FMI WEO)», «Población · estimación histórica @2020». */
export function nombreOperando(op: OperandoDato, fichas: readonly Ficha[], locale: Locale = "es"): string {
  const ficha = fichas.find((f) => f.codigo === op.codigo);
  const base = ficha ? etiquetaIndicador(ficha, op.dimensiones, locale) : op.codigo;
  const fuente = nombreFuenteOperando(op, ficha);
  return `${base}${fuente ? ` (${fuente})` : ""}${op.periodo ? ` @${op.periodo}` : ""}`;
}

/** Etiqueta de un árbol con un nombrador de operandos. */
export function etiquetaNodo(
  n: NodoFormula,
  nombreDe: (op: OperandoDato) => string,
  raiz = true,
  locale: Locale = "es",
): string {
  if (n.tipo === "constante") return n.rotulo.trim() || formatearNumero(n.valor, locale);
  if (n.tipo === "dato") return nombreDe(n);
  const a = etiquetaNodo(n.a, nombreDe, false, locale);
  const b = etiquetaNodo(n.b, nombreDe, false, locale);
  // Un factor cuyo rótulo ya empieza por «×» («×1.000.000 · M US$ → US$») no repite el signo.
  const yaConSigno = n.op === "producto" && n.b.tipo === "constante" && /^[×x*]/.test(n.b.rotulo.trim());
  const texto =
    n.op === "pct_de"
      ? t("nucleo.formula.enPctDe", { a, b }, locale)
      : yaConSigno
        ? `${a} ${b}`
        : `${a} ${SIMBOLO[n.op]} ${b}`;
  return raiz ? texto : `(${texto})`;
}

/** Nombre visible de una fórmula: el del usuario o el que sale de sus operandos. */
export function nombreFormula(f: Formula, fichas: readonly Ficha[] = [], locale: Locale = "es"): string {
  const propio = f.nombre.trim();
  return propio || etiquetaNodo(f.raiz, (op) => nombreOperando(op, fichas, locale), true, locale);
}

/**
 * Los años en los que TODOS los operandos de la cinta tienen dato al nivel pedido
 * (los fijados no cuentan: su año no se mueve). Un operando con edición fijada
 * cuenta solo con esa edición; con dataset preferido o automático, con todas, que es
 * lo que hace el servidor (sirve otra fuente si la preferida no llega).
 *
 * `escalera`: los niveles del dato de la escalera de la vista. Un operando que no se
 * publica al nivel pedido toma los años de los demás niveles de ella, y solo de ellos
 * (`coberturaDe`): la cinta de la fórmula no se alarga con un nivel ajeno a la vista.
 * `null` = no se sabe todavía: la reserva de siempre.
 */
export function aniosComunes(
  f: Formula,
  fichas: readonly Ficha[],
  nivel: string,
  escalera: readonly string[] | null,
): number[] {
  let comun = null as Set<number> | null;
  for (const op of hojasDato(f.raiz)) {
    if (op.periodo) continue;
    const ficha = fichas.find((x) => x.codigo === op.codigo) as IndicadorDisponible | undefined;
    const cob = coberturaDe(ficha, { nivel, escalera, variante: op.variante ?? null, dimensiones: op.dimensiones ?? null })
      .filter((c) => !op.fuente || c.sourceId === op.fuente);
    const anios = new Set(aniosDeCobertura(cob));
    comun = comun === null ? anios : new Set([...comun].filter((a) => anios.has(a)));
  }
  return comun ? [...comun].sort((a, b) => a - b) : [];
}

/** El último año común (el que se mira cuando la cinta no fija ninguno). */
export function periodoComunFormula(
  f: Formula,
  fichas: readonly Ficha[],
  nivel: string,
  escalera: readonly string[] | null,
): string | null {
  const anios = aniosComunes(f, fichas, nivel, escalera);
  return anios.length > 0 ? String(anios[anios.length - 1]) : null;
}

/** Los años comunes como tramos, para la línea temporal. */
export function rangosDeAnios(anios: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const a of anios) {
    const u = out[out.length - 1];
    if (u && a === u[1] + 1) u[1] = a;
    else out.push([a, a]);
  }
  return out;
}

// ─── Traza: «12.345 / 1.234 = 10,0» con sus fuentes ──────────────────────────

const SIEMPRE_AGRUPA = { useGrouping: "always" } as unknown as Intl.NumberFormatOptions;

/** Formato de la traza, que no se come los valores pequeños (un M US$ por persona). */
export function formatearNumero(v: number | null, locale: Locale = "es"): string {
  if (v === null || !Number.isFinite(v)) return "—";
  const abs = Math.abs(v);
  if (abs === 0) return "0";
  // `useGrouping: "always"`: en español un número de cuatro cifras va sin punto
  // (1234), y en una operación «1.234 / 12.345» se leen mal las dos escalas juntas.
  if (abs >= 1000) return formatearNumeroIntl(v, { maximumFractionDigits: 0, ...SIEMPRE_AGRUPA }, locale);
  if (abs >= 1) return formatearNumeroIntl(v, { maximumFractionDigits: 2 }, locale);
  return formatearNumeroIntl(v, { maximumSignificantDigits: 3 }, locale);
}

export interface OperandoTraza {
  /** Su ranura (la clave de su celda en la fila es `claveDeRanura` de ella). */
  clave: string;
  etiqueta: string;
  valor: number | null;
  unidad: string | null;
  /** El periodo que se está mostrando de ESTE operando. */
  periodo: string | null;
  /** Periodo fijado en la fórmula (no se mueve con la cinta). */
  fijo: boolean;
  /** La fuente que de verdad sirvió el valor (no la preferida). */
  fuente: string | null;
  procedencia: Procedencia | null;
  licencia: FlagsLicencia | null;
  /** El valor viene de una edición del escenario. */
  editado: boolean;
}

export interface TrazaFormula {
  /** «12.345 / 1.234 = 10,0». */
  texto: string;
  resultado: number | null;
  operandos: OperandoTraza[];
  avisos: string[];
  /** Unión de las licencias de los operandos (`null` = todas permisivas). */
  licencia: FlagsLicencia | null;
  /** Algún operando es copyleft: el resultado hereda la obligación. */
  copyleft: boolean;
  /** Algún operando no deja hacer obras derivadas: no hay resultado. */
  bloqueada: boolean;
}

/** Lo que la traza necesita saber de fuera del item. */
export interface MetaTraza {
  nombreDe: (op: OperandoDato) => string;
  unidadDe: UnidadDe;
  /** Periodo mostrado de una ranura. */
  periodoDe?: (clave: string) => string | null | undefined;
  /** Nombre de la fuente que sirvió una ranura. */
  fuenteDe?: (clave: string) => string | null | undefined;
  /** ¿Lleva la ranura una edición del escenario en este item? */
  editadoDe?: (clave: string) => boolean;
}

function textoNodo(item: Fila, n: NodoFormula, locale: Locale, raiz = true): string {
  if (n.tipo === "constante") return formatearNumero(n.valor, locale);
  if (n.tipo === "dato") return formatearNumero(valorRanura(item, n), locale);
  const a = textoNodo(item, n.a, locale, false);
  const b = textoNodo(item, n.b, locale, false);
  const texto = n.op === "pct_de" ? `${a} / ${b}` : `${a} ${SIMBOLO[n.op]} ${b}`;
  return raiz ? texto : `(${texto})`;
}

/**
 * La traza de una fórmula en un item: los valores concretos de cada operando, la
 * operación y el resultado, con la fuente, el periodo y la licencia de cada uno. Se
 * calcula BAJO DEMANDA (hover, fila del Inspector, filas visibles de la Tabla): no se
 * guarda por celda.
 */
export function trazarFormula(
  itemOriginal: Fila,
  f: Formula,
  meta: MetaTraza,
  locale: Locale = "es",
): TrazaFormula {
  const tipo = tiparFormula(f.raiz, meta.unidadDe, locale);
  // Valores, procedencia y licencia del MISMO conjunto de miembros que el resultado.
  const item = itemDeFormula(itemOriginal, f);
  const resultado = evaluarNodo(item, f.raiz);
  const operandos: OperandoTraza[] = hojasDato(f.raiz).map((op) => {
    const clave = claveOperando(op);
    const celda = celdaDe(item, claveDeRanura(clave));
    return {
      clave,
      etiqueta: meta.nombreDe(op),
      valor: valorRanura(item, op),
      unidad: meta.unidadDe(op),
      periodo: meta.periodoDe?.(clave) ?? op.periodo ?? null,
      fijo: !!op.periodo,
      fuente: meta.fuenteDe?.(clave) ?? null,
      procedencia: celda?.origen ?? null,
      licencia: celda?.licencia ?? null,
      editado: meta.editadoDe?.(clave) ?? false,
    };
  });
  const avisos = [...tipo.avisos];
  const periodos = [...new Set(operandos.filter((o) => !o.fijo && o.periodo).map((o) => o.periodo!))];
  if (periodos.length > 1) {
    const lista = periodos.join(t("nucleo.comun.conectorY", undefined, locale));
    avisos.push(t("nucleo.formula.aviso.periodosDistintos", { periodos: lista }, locale));
  }
  const licencia = combinarFlagsDe(operandos.map((o) => o.licencia));
  const bloqueada = operandos.some((o) => o.licencia && !puedeDerivar(o.licencia));
  const resTxt = tipo.tipo === "porcentaje" && resultado !== null
    ? conPorcentaje(formatearNumero(resultado * 100, locale), locale)
    : formatearNumero(resultado, locale);
  return {
    texto: `${textoNodo(item, f.raiz, locale)} = ${bloqueada ? t("nucleo.formula.sinDatoLicencia", undefined, locale) : resTxt}`,
    resultado: bloqueada ? null : resultado,
    operandos,
    avisos,
    licencia,
    copyleft: operandos.some((o) => esCopyleft(o.licencia)),
    bloqueada,
  };
}

// ─── Plantillas del compositor ───────────────────────────────────────────────

export const nombresPlantilla = memoPorIdioma((locale): Record<PlantillaFormula | "libre", string> => ({
  per_capita: t("nucleo.formula.plantilla.perCapita", undefined, locale),
  porcentaje: t("nucleo.formula.plantilla.porcentaje", undefined, locale),
  deflactar: t("nucleo.formula.plantilla.deflactar", undefined, locale),
  rebase: t("nucleo.formula.plantilla.rebase", undefined, locale),
  libre: t("nucleo.formula.plantilla.libre", undefined, locale),
}));

const POBLACION: OperandoDato = { tipo: "dato", codigo: "poblacion" };

/**
 * El árbol de una plantilla. Son composiciones del conjunto cerrado, no operadores
 * nuevos: per cápita y deflactar son cocientes; rebase, un cociente ×100 con el
 * denominador fijado a un año.
 */
export function arbolDePlantilla(
  plantilla: PlantillaFormula,
  a: OperandoDato,
  b: OperandoDato | null,
  anioBase: string | null,
): NodoFormula {
  switch (plantilla) {
    case "per_capita":
      return { tipo: "op", op: "cociente", a, b: b ?? POBLACION };
    case "porcentaje":
      return { tipo: "op", op: "pct_de", a, b: b ?? a };
    case "deflactar": {
      const indice = b ?? a;
      const base: NodoFormula = anioBase
        ? { ...indice, periodo: anioBase }
        : { tipo: "constante", valor: 100, rotulo: "×100" };
      return { tipo: "op", op: "producto", a: { tipo: "op", op: "cociente", a, b: indice }, b: base };
    }
    case "rebase":
      return {
        tipo: "op",
        op: "producto",
        a: { tipo: "op", op: "cociente", a, b: { ...a, periodo: anioBase ?? "2015" } },
        // El rótulo se guarda en la fórmula (workspace, URL): es dato del árbol, no se traduce.
        b: { tipo: "constante", valor: 100, rotulo: "índice 100" },
      };
  }
}

/** Lo que edita el compositor: una plantilla (o «libre»), sus operandos y un factor. */
export interface EstadoCompositor {
  plantilla: PlantillaFormula | "libre";
  a: OperandoDato;
  /** B: la población del per cápita, el índice de deflactar, el total del «% de»… */
  b: OperandoDato | null;
  /** Solo en «libre». */
  op: OperadorFormula;
  /** Deflactar y rebase: el año al que se fija el denominador. */
  anioBase: string | null;
  /** Constante opcional que multiplica el resultado (×1.000.000 · M US$ → US$). */
  factor: OperandoConst | null;
}

/** El árbol que sale del compositor. */
export function montarArbol(e: EstadoCompositor): NodoFormula {
  const nucleo: NodoFormula =
    e.plantilla === "libre"
      ? { tipo: "op", op: e.op, a: e.a, b: e.b ?? e.a }
      : arbolDePlantilla(e.plantilla, e.a, e.b, e.anioBase);
  return e.factor ? { tipo: "op", op: "producto", a: nucleo, b: e.factor } : nucleo;
}

const esDato = (n: NodoFormula): n is OperandoDato => n.tipo === "dato";

function leerPlantilla(n: NodoFormula, p: PlantillaFormula | "libre"): Omit<EstadoCompositor, "factor"> | null {
  if (n.tipo !== "op") return null;
  const sinB = { b: null, op: "cociente" as OperadorFormula, anioBase: null };
  switch (p) {
    case "libre":
      return esDato(n.a) && esDato(n.b) ? { plantilla: p, a: n.a, b: n.b, op: n.op, anioBase: null } : null;
    case "per_capita":
      return n.op === "cociente" && esDato(n.a) && esDato(n.b) ? { ...sinB, plantilla: p, a: n.a, b: n.b } : null;
    case "porcentaje":
      return n.op === "pct_de" && esDato(n.a) && esDato(n.b) ? { ...sinB, plantilla: p, a: n.a, b: n.b, op: "pct_de" } : null;
    case "deflactar": {
      if (n.op !== "producto" || n.a.tipo !== "op" || n.a.op !== "cociente") return null;
      const { a, b: indice } = n.a;
      if (!esDato(a) || !esDato(indice)) return null;
      if (esDato(n.b) && n.b.codigo === indice.codigo && n.b.periodo) {
        return { ...sinB, plantilla: p, a, b: indice, anioBase: n.b.periodo };
      }
      return n.b.tipo === "constante" && n.b.valor === 100 ? { ...sinB, plantilla: p, a, b: indice } : null;
    }
    case "rebase": {
      if (n.op !== "producto" || n.a.tipo !== "op" || n.a.op !== "cociente") return null;
      const { a, b: fijo } = n.a;
      if (!esDato(a) || !esDato(fijo) || !fijo.periodo || fijo.codigo !== a.codigo) return null;
      return n.b.tipo === "constante" && n.b.valor === 100 ? { ...sinB, plantilla: p, a, anioBase: fijo.periodo } : null;
    }
  }
}

/**
 * Inversa de `montarArbol`, para editar una fórmula guardada. `null` si el árbol no
 * tiene ninguna de las formas que el compositor sabe montar (un payload editado a
 * mano): entonces solo se puede renombrar o borrar.
 */
export function desmontarArbol(raiz: NodoFormula, plantilla?: PlantillaFormula | "libre" | null): EstadoCompositor | null {
  const orden: (PlantillaFormula | "libre")[] = [
    ...(plantilla ? [plantilla] : []),
    "rebase", "deflactar", "per_capita", "porcentaje", "libre",
  ];
  const probar = (n: NodoFormula): Omit<EstadoCompositor, "factor"> | null => {
    for (const p of orden) {
      const r = leerPlantilla(n, p);
      if (r) return r;
    }
    return null;
  };
  const directo = probar(raiz);
  if (directo) return { ...directo, factor: null };
  if (raiz.tipo === "op" && raiz.op === "producto" && raiz.b.tipo === "constante") {
    const r = probar(raiz.a);
    if (r) return { ...r, factor: raiz.b };
  }
  return null;
}

/**
 * «Ya existe publicado»: la expresión de la ingesta que hace lo mismo que la
 * plantilla (el per cápita, los precios constantes). Mejor que una fórmula propia:
 * es editable con el solver y su fuente la calcula con su propia población.
 */
export function publicadoEquivalente(
  plantilla: PlantillaFormula,
  a: OperandoDato,
  fichas: readonly Ficha[],
): { codigo: string; dimensiones: Dimensiones } | null {
  const objetivo = plantilla === "per_capita" ? { normalizacion: "per_capita" }
    : plantilla === "deflactar" ? { precios: "constantes" }
    : null;
  if (!objetivo) return null;
  const ficha = fichas.find((f) => f.codigo === a.codigo);
  if (!ficha) return null;
  const propias = { ...(ficha.expresionDefecto ?? {}), ...(a.dimensiones ?? {}) };
  const deseadas = Object.fromEntries(
    Object.entries({ ...propias, ...objetivo }).filter((p): p is [string, string] => p[1] !== null),
  );
  // Primero la que solo cambia ese eje; si no, cualquiera que lo tenga.
  const exacta = ficha.expresiones.find((e) =>
    Object.keys(deseadas).every((k) => e.dimensiones[k] === deseadas[k]) &&
    Object.keys(e.dimensiones).every((k) => k in deseadas || k === "anyo_base"),
  );
  const alguna = exacta ?? ficha.expresiones.find((e) =>
    Object.entries(objetivo).every(([k, v]) => e.dimensiones[k] === v),
  );
  return alguna ? { codigo: a.codigo, dimensiones: alguna.dimensiones } : null;
}

// ─── Saneo (localStorage, escenario guardado) ────────────────────────────────

const CARACTERES_PROHIBIDOS = /[~@#]/;

const esTextoLimpio = (x: unknown, max = 200): x is string =>
  typeof x === "string" && x.length > 0 && x.length <= max && !CARACTERES_PROHIBIDOS.test(x);

function sanearRegistro(x: unknown): Record<string, string> | undefined | null {
  if (x === undefined || x === null) return undefined;
  if (typeof x !== "object" || Array.isArray(x)) return null;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
    if (typeof v !== "string" || CARACTERES_PROHIBIDOS.test(k) || CARACTERES_PROHIBIDOS.test(v) || k.includes(",") || v.includes(",")) {
      return null;
    }
    out[k] = v;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanearNodo(raw: unknown, nivel: number, cuenta: { datos: number }): NodoFormula | null {
  if (!raw || typeof raw !== "object" || nivel > MAX_PROFUNDIDAD) return null;
  const n = raw as Record<string, unknown>;
  if (n.tipo === "constante") {
    if (typeof n.valor !== "number" || !Number.isFinite(n.valor)) return null;
    const rotulo = typeof n.rotulo === "string" ? n.rotulo.slice(0, 60) : "";
    return { tipo: "constante", valor: n.valor, rotulo };
  }
  if (n.tipo === "dato") {
    if (!esTextoLimpio(n.codigo, 80)) return null;
    if (++cuenta.datos > MAX_OPERANDOS_DATO) return null;
    const dimensiones = sanearRegistro(n.dimensiones);
    const variante = sanearRegistro(n.variante);
    if (dimensiones === null || variante === null) return null;
    const op: OperandoDato = { tipo: "dato", codigo: n.codigo };
    if (dimensiones && hayDimensiones(dimensiones)) op.dimensiones = dimensiones;
    if (variante) op.variante = variante;
    if (n.dataset !== undefined) {
      if (!esTextoLimpio(n.dataset)) return null;
      op.dataset = n.dataset;
    }
    if (n.fuente !== undefined) {
      if (!esTextoLimpio(n.fuente)) return null;
      op.fuente = n.fuente;
    }
    if (n.periodo !== undefined) {
      if (typeof n.periodo !== "string" || !/^-?\d{1,4}(-[A-Z]\d{1,2})?$/.test(n.periodo)) return null;
      op.periodo = n.periodo;
    }
    return op;
  }
  if (n.tipo === "op") {
    if (typeof n.op !== "string" || !(OPERADORES as readonly string[]).includes(n.op)) return null;
    const a = sanearNodo(n.a, nivel + 1, cuenta);
    const b = a ? sanearNodo(n.b, nivel + 1, cuenta) : null;
    return a && b ? { tipo: "op", op: n.op as OperadorFormula, a, b } : null;
  }
  return null;
}

const PLANTILLAS: readonly PlantillaFormula[] = ["per_capita", "deflactar", "rebase", "porcentaje"];

/**
 * Valida una fórmula persistida (localStorage, escenario, un build más nuevo): el
 * árbol, los topes, las constantes finitas y los caracteres de las claves. `null` si
 * no es utilizable. Las reglas de TIPO no se comprueban aquí: dependen del catálogo,
 * y una fórmula guardada no deja de existir porque el catálogo cambie.
 */
export function sanearFormula(raw: unknown): Formula | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!esTextoLimpio(r.id, 40)) return null;
  const raiz = sanearNodo(r.raiz, 1, { datos: 0 });
  if (!raiz || raiz.tipo !== "op") return null;
  const nombre = typeof r.nombre === "string" ? r.nombre.slice(0, MAX_NOMBRE_FORMULA) : "";
  const plantilla = typeof r.plantilla === "string" && (PLANTILLAS as readonly string[]).includes(r.plantilla)
    ? (r.plantilla as PlantillaFormula)
    : null;
  return { id: r.id, nombre, raiz, ...(plantilla ? { plantilla } : {}) };
}

/** Lista saneada, sin ids repetidos y con tope. */
export function sanearFormulas(raw: unknown): Formula[] {
  if (!Array.isArray(raw)) return [];
  const vistos = new Set<string>();
  const out: Formula[] = [];
  for (const x of raw) {
    const f = sanearFormula(x);
    if (!f || vistos.has(f.id)) continue;
    vistos.add(f.id);
    out.push(f);
    if (out.length >= MAX_FORMULAS) break;
  }
  return out;
}

/** Id nuevo para una fórmula (sin `~ @ #`). */
export function idFormula(): string {
  return `fx${Math.random().toString(36).slice(2, 10)}`;
}
