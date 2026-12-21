/**
 * La clave con la que un indicador viaja por el cliente.
 *
 * ── Por qué hace falta ───────────────────────────────────────────────────────
 * `item.indicadores` es un `Record<string, number>` indexado por CÓDIGO, y
 * `useIndicadorData` ya documenta la consecuencia: «si dos métricas piden el
 * mismo `codigo` con distinta variante, gana la última». Mientras cada forma
 * del PIB tenía su propio código eso era una limitación menor. Con un solo
 * `pib` cuya expresión son dimensiones (migración 084), pasaría a significar
 * que NO se puede poner el PIB y el PIB per cápita en la misma tabla.
 *
 * Así que la clave deja de ser el código y pasa a ser (código, dimensiones).
 *
 * ── Por qué `#` y no otro separador ──────────────────────────────────────────
 * `lib/core/overrides.ts` fija `SEP = "@"` para separar código y periodo, con el
 * comentario «un código de indicador nunca lleva `@`». El payload de dimensiones
 * lleva `=` y `,` pero nunca `@`, así que `claveOverride` sigue partiendo por el
 * primer `@` sin ambigüedad: `pib#normalizacion=per_capita@2015` es legible.
 *
 * ── La regla que lo hace retrocompatible ─────────────────────────────────────
 * Sin dimensiones, la clave efectiva ES el código pelado. Por eso ni una sola
 * clave existente cambia, ni en memoria, ni en los escenarios guardados, ni en
 * los overrides: `claveEfectiva("pib") === "pib"`.
 */

import { expresionDefectoRegistrada } from "./metaDato";

/** Expresión controlada de una serie (`fuente_serie.dimensiones`). */
export type Dimensiones = Readonly<Record<string, string>>;

/** ¿Hay alguna dimensión que declarar? */
export function hayDimensiones(dims?: Dimensiones | null): dims is Dimensiones {
  return !!dims && Object.keys(dims).length > 0;
}

/**
 * Clave estable de (código, dimensiones). El orden de las claves NO importa:
 * se ordenan siempre igual, así que dos objetos equivalentes dan la misma
 * cadena y sirven como índice de un `Record`.
 */
export function claveEfectiva(codigo: string, dims?: Dimensiones | null): string {
  if (!hayDimensiones(dims)) return codigo;
  // La expresión por defecto ES el indicador a secas: con la misma clave, pedir
  // «Población» desde un atajo y verla en el Inspector caen en el mismo campo, el
  // mismo override y la misma entrada de caché.
  if (esExpresionDefecto(codigo, dims)) return codigo;
  const pares = Object.keys(dims)
    .sort()
    .map((k) => `${k}=${dims[k]}`)
    .join(",");
  return `${codigo}#${pares}`;
}

/**
 * Deshace `claveEfectiva`. Una clave sin `#` es un código pelado. Lo que va tras un
 * `~` es la RANURA de un operando de fórmula (fuente y periodo, `lib/core/formula.ts`)
 * y se ignora: la ranura es del mismo indicador, con su misma regla de agregación,
 * su peso y su nombre. Ninguna clave efectiva lleva `~`, así que ninguna cambia.
 */
export function partirClaveEfectiva(clave: string): {
  codigo: string;
  dimensiones: Dimensiones | null;
} {
  const r = clave.indexOf("~");
  if (r >= 0) clave = clave.slice(0, r);
  const i = clave.indexOf("#");
  if (i < 0) return { codigo: clave, dimensiones: null };
  const dims: Record<string, string> = {};
  for (const par of clave.slice(i + 1).split(",")) {
    const j = par.indexOf("=");
    if (j > 0) dims[par.slice(0, j)] = par.slice(j + 1);
  }
  return { codigo: clave.slice(0, i), dimensiones: dims };
}

/**
 * ¿Las dimensiones pedidas CONTIENEN a las declaradas? Mismas semánticas que el
 * `@>` de Postgres, que es como se filtran las series en la BD: `{}` casa con
 * todo, y una regla declarada sobre `{normalizacion: per_capita}` aplica a
 * cualquier expresión que lo incluya, diga lo que diga del resto de ejes.
 */
export function contiene(dims: Dimensiones | null | undefined, sub: Dimensiones): boolean {
  const d = dims ?? {};
  return Object.keys(sub).every((k) => d[k] === sub[k]);
}

/**
 * La expresión que el servidor sirve cuando no se nombra ninguna
 * (`indicadores.indicador.expresion_defecto`, migraciones 097 y siguientes), o `undefined` si
 * el indicador no tiene. Hace falta en el cliente para que `claveEfectiva` trate esa expresión
 * como el código a secas. Sale del registro de metadatos del dato; sin registro, ninguna (la
 * clave lleva entonces la expresión entera, que sigue siendo válida). `null` en un eje = el
 * eje tiene que estar ausente.
 */
export function expresionDefectoDe(codigo: string): Readonly<Record<string, string | null>> | undefined {
  return expresionDefectoRegistrada(codigo);
}

/**
 * ¿Estas dimensiones son EXACTAMENTE la expresión por defecto del indicador? Ni un
 * eje de más ni de menos que los que el defecto nombra con valor (los `null` piden
 * ausencia, así que no cuentan como ejes).
 */
export function esExpresionDefecto(codigo: string, dims: Dimensiones): boolean {
  const defecto = expresionDefectoDe(codigo);
  if (!defecto) return false;
  const conValor = Object.entries(defecto).filter(([, v]) => v !== null);
  if (Object.keys(dims).length !== conValor.length) return false;
  return cumpleDefecto(dims, defecto);
}

/**
 * ¿Una expresión cumple la expresión por defecto de su indicador
 * (`indicador.expresion_defecto`, migración 097)? Cada clave con valor tiene que
 * coincidir, y cada clave a `null` tiene que estar AUSENTE: `poblacion` a secas
 * no es la de 0-14 años. Es el espejo puro de lo que `condDimensiones` exige en SQL.
 */
export function cumpleDefecto(
  dims: Dimensiones | null | undefined,
  defecto: Readonly<Record<string, string | null>> | null | undefined,
): boolean {
  const d = dims ?? {};
  return Object.entries(defecto ?? {}).every(([k, v]) => (v === null ? !(k in d) : d[k] === v));
}

/**
 * Ejes cuya AUSENCIA en una serie es un valor, no «cualquiera» (migraciones 093 y 094).
 *
 * Con `sexo`, una serie sin la clave es de ambos sexos, y esa es la ÚNICA forma
 * de decirlo: la BD no admite `sexo=total`. El problema es que `@>` trata la
 * ausencia en la PETICIÓN como comodín, así que pedir la esperanza de vida «a
 * secas» casaría también con la serie de mujeres. Para estos ejes, no pedirlos
 * (o pedir su valor de ausencia) significa «solo las series SIN la clave».
 */
export const AUSENCIA_DIMENSION: Readonly<Record<string, string>> = {
  sexo: "total",
  // Migración 094: sin la clave, la serie va en la frecuencia PRINCIPAL del
  // indicador (anual para la deuda, mensual para el IPC). Pedirla «a secas» no
  // debe mezclar la deuda trimestral con la anual en el mismo eje de tiempo.
  frecuencia: "principal",
  // Migración 125: sin la clave, la generación (o la capacidad) es la TOTAL de todas
  // las fuentes. Pedirla «a secas» no debe casar con la solar ni con la nuclear.
  fuente_energia: "total",
  // Migración 143: sin la clave, el dato describe las fronteras ACTUALES del país
  // (todo lo cargado a nivel `pais` hasta ahora). `epoca` = repartido a las
  // fronteras del agente en la fecha; `agente` = dato institucional sin geometría
  // propia. Pedir «a secas» no debe mezclar la España de hoy con la de 1500.
  referencia: "actual",
};

/**
 * Parte una petición de dimensiones en lo que se filtra por contención y los ejes
 * que deben estar AUSENTES de la serie. Es la regla que aplican todas las
 * consultas de `lib/queries.ts`; aquí para poder probarla sin BD.
 */
export function separarDimensiones(dims: Dimensiones | null | undefined): {
  contiene: Record<string, string>;
  ausentes: string[];
} {
  const contieneD: Record<string, string> = { ...(dims ?? {}) };
  const ausentes: string[] = [];
  for (const [eje, valorAusencia] of Object.entries(AUSENCIA_DIMENSION)) {
    const pedido = contieneD[eje];
    if (pedido === undefined || pedido === valorAusencia) {
      delete contieneD[eje];
      ausentes.push(eje);
    }
  }
  return { contiene: contieneD, ausentes };
}
