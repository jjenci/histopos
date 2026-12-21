/**
 * LA REGLA DE CIERRE de una agregación (generalización, fase 4, decisión 2): cómo sale UNA cifra
 * de los valores de varias ubicaciones, con la regla de agregación de su medida (`IndicadorAgg`,
 * que da `indicadorAgg` desde el registro de `lib/core/metaDato.ts`: es dato de la BD).
 *
 * Se hace en dos tiempos, para que se pueda acumular en un sitio (el SQL del autocompletado, por
 * padre y periodo) y cerrar en otro (el servidor o el cliente):
 *   · `acumular` suma un miembro: Σ v·w y Σ w (solo los que traen peso positivo), Σ v y n;
 *     `combinar` suma lo acumulado de otro conjunto (un hijo reconstruido que sube entero);
 *   · `cerrar` da la cifra: la suma, la media ponderada Σ v·w / Σ w (y, si ningún miembro trae
 *     peso, la media simple Σ v / n), o nada si la medida no se agrega.
 * Una media ponderada no se puede recomponer desde el cociente de un nivel intermedio: por eso
 * suben los acumuladores y se divide una sola vez, arriba del todo.
 *
 * Las tres agregaciones de la app cierran aquí (fase 4, D1b): `combinarRollup`
 * (`lib/core/rollup.ts`, el cierre del servidor sobre los acumuladores del SQL de `completar`),
 * `agregarValores` (`lib/core/agregado.ts`, las columnas generales de un agregado del cliente) y
 * `agregar()` (`lib/core/ambito.ts`: grupos, total del ámbito, padres, fusiones y escenario, que
 * cierra con `agregarValores`). Ninguna tiene ya aritmética propia de cierre; lo que cada una
 * sigue haciendo a su manera está en esta tabla, y en ningún otro sitio:
 *
 *   | Diferencia (hallazgo de D1a)        | Servidor (`combinarRollup` + SQL)             | Cliente (`agregarValores`, `agregar()`)        |
 *   |-------------------------------------|-----------------------------------------------|------------------------------------------------|
 *   | (1) media sin ningún peso           | media simple de las HOJAS: Σ v y n suben      | media simple de los MIEMBROS: un miembro       |
 *   |                                     | enteros por la cadena (`combinar`)            | agregado entra con su cifra (`acumular`)       |
 *   | (2) `n_hijos` de la procedencia     | el del SQL: las hijas con valor, traigan o no | `enLaCifra`: en una media con peso, solo las   |
 *   |                                     | peso (`count(s.scnt)`)                        | que lo traen                                   |
 *   | (3) regla que no es media ponderada | se SUMA, también `no_agregable`               | la de la medida: `no_agregable` no tiene cifra |
 *   |                                     | (`reglaDelRollup`; la ruta no la pide:        |                                                |
 *   |                                     | `esAutocompletable`)                          |                                                |
 *   | (3) `scnt` = 0                      | cierra igual (`VarianteCierre.sinMiembros`):  | no hay cifra                                   |
 *   |                                     | una suma da su `snum`; el SQL no emite esa    |                                                |
 *   |                                     | fila (`HAVING count(s.scnt) > 0`)             |                                                |
 *   | (4) observado + reconstruido        | Σ v·w del SQL: se divide una vez              | v · peso · cobertura del miembro reconstruido: |
 *   |                                     |                                               | difieren en el redondeo (< 1e-12)              |
 *   | (5) licencia no derivable           | el SQL quita esos miembros y reconstruye con  | el agregado entero se omite (`bloqueado`)      |
 *   |                                     | el resto                                      |                                                |
 *   | (6) valor o cifra no finitos        | no hay cifra                                  | entran tal cual: un `NaN` se propaga a la      |
 *   |                                     |                                               | cifra (`VarianteCierre.noFinitos`; hoy no      |
 *   |                                     |                                               | llegan: JSON no los lleva y la BD no tiene)    |
 *
 * Son diferencias REALES de cifras que se ven (la (1) con `renta` y `completar`) y se conservan a
 * propósito: corregirlas es decisión del dueño, no de un refactor. `lib/__tests__/agregacion.test.ts`
 * las deja escritas con su caso, y `lib/__tests__/cierreUnico.test.ts` prueba que las tres dan,
 * bit a bit, lo mismo que antes de cerrar aquí.
 *
 * Los acumuladores se llaman como las columnas del SQL (`wnum`, `wden`, `snum`, `scnt`): son los
 * mismos. `acumular` y `combinar` MODIFICAN el acumulador que reciben (lo devuelven por comodidad):
 * se llaman por miembro y por celda, y una copia por llamada no aporta nada.
 *
 * Puro: sin React, sin BD, sin nombres de indicadores.
 */
import type { AgregacionMedida } from "./medida";
import type { IndicadorAgg } from "./metaDato";
// Solo el tipo: `procedencia.ts` carga el i18n y este módulo es núcleo puro (`datos.test.ts`).
import type { Procedencia } from "./procedencia";

/** Lo acumulado de un conjunto de miembros con valor. */
export interface Acumulador {
  /** Σ valor·peso de los miembros con peso positivo. */
  wnum: number;
  /** Σ peso de los miembros con peso positivo. */
  wden: number;
  /** Σ valor de todos los miembros con valor. */
  snum: number;
  /** Cuántos valores entran en `snum` (con `combinar`, los del otro conjunto también). */
  scnt: number;
  /** Cuántos de ellos traen peso positivo: los que entran en la media ponderada. */
  npeso: number;
}

/** Un acumulador sin nada. */
export function acumuladorVacio(): Acumulador {
  return { wnum: 0, wden: 0, snum: 0, scnt: 0, npeso: 0 };
}

/**
 * Lo que un llamante cierra a su manera (las variantes de la tabla de la cabecera). Sin ella, la
 * regla de siempre.
 */
export interface VarianteCierre {
  /**
   * Cierra aunque `scnt` diga que no hay miembros: la fila del SQL del autocompletado ya es una
   * cifra (`combinarRollup`). Una suma da su `snum`; una media ponderada, Σ v·w / Σ w si hay peso
   * y nada si no.
   */
  sinMiembros?: boolean;
  /**
   * Un valor que no es un número finito (o `null` en tiempo de ejecución) se acumula igual, y la
   * cifra sale aunque no sea finita: lo que hace hoy el cliente (`agregarValores`).
   */
  noFinitos?: boolean;
}

/**
 * Suma un miembro con su `valor` y, si la medida se pondera, su `peso` (el que cubre: en un
 * miembro que es a su vez un agregado, el peso de los suyos que traían valor). Un peso ausente,
 * nulo, cero o negativo no entra en la media ponderada, pero el valor sí entra en la suma y en la
 * media simple de reserva. Un valor que no es un número finito no es un valor: no se suma nada
 * (salvo con `variante.noFinitos`).
 */
export function acumular(
  acc: Acumulador,
  valor: number,
  peso?: number | null,
  variante?: VarianteCierre,
): Acumulador {
  if (!variante?.noFinitos && !Number.isFinite(valor)) return acc;
  if (peso != null && peso > 0) {
    acc.wnum += valor * peso;
    acc.wden += peso;
    acc.npeso += 1;
  }
  acc.snum += valor;
  acc.scnt += 1;
  return acc;
}

/** Suma a `acc` lo acumulado en `otro`, campo a campo (un conjunto que sube entero). */
export function combinar(acc: Acumulador, otro: Readonly<Acumulador>): Acumulador {
  acc.wnum += otro.wnum;
  acc.wden += otro.wden;
  acc.snum += otro.snum;
  acc.scnt += otro.scnt;
  acc.npeso += otro.npeso;
  return acc;
}

/** Lo que `cerrar` lee de un acumulador: las cuatro sumas, que son las columnas del SQL. */
export type Sumas = Readonly<Pick<Acumulador, "wnum" | "wden" | "snum" | "scnt">>;

/**
 * La cifra de lo acumulado según la regla de la medida. `null` = no hay cifra: la medida no se
 * agrega, ningún miembro traía valor, o el resultado no es un número finito (con las salvedades
 * de `variante`).
 */
export function cerrar(acc: Sumas, regla: Pick<IndicadorAgg, "modo">, variante?: VarianteCierre): number | null {
  if (acc.scnt <= 0 && !variante?.sinMiembros) return null;
  let v: number;
  if (regla.modo === "suma") v = acc.snum;
  else if (regla.modo === "media_ponderada") {
    if (acc.wden > 0) v = acc.wnum / acc.wden;
    else if (acc.scnt > 0) v = acc.snum / acc.scnt;
    else return null;
  } else return null;
  return variante?.noFinitos || Number.isFinite(v) ? v : null;
}

/**
 * Cuántos valores entran en la cifra que da `cerrar`, para la cobertura («N de M»): en una media
 * ponderada con peso, solo los que lo traen (un miembro con valor y sin peso queda fuera de la
 * cifra); si no, todos. 0 si no hay cifra.
 */
export function enLaCifra(
  acc: Readonly<Acumulador>,
  regla: Pick<IndicadorAgg, "modo">,
  variante?: VarianteCierre,
): number {
  if (cerrar(acc, regla, variante) === null) return 0;
  return regla.modo === "media_ponderada" && acc.wden > 0 ? acc.npeso : acc.scnt;
}

// ─── La regla `heredar` (fase 6, H5) ─────────────────────────────────────────

/**
 * ¿La regla de una medida (`AgregacionMedida`) deja sacar la cifra de un agregado de sus miembros?
 * `no_agregable` no, y `heredar` tampoco: hacia ARRIBA no se agrega (quién gobierna una comunidad
 * no sale de quién gobierna sus provincias); su sentido es hacia abajo (`heredarHaciaAbajo`).
 */
export function agregaHaciaArriba(regla: AgregacionMedida): boolean {
  return regla === "suma" || regla === "recomponer";
}

/** Lo que `heredarHaciaAbajo` necesita de una celda: su valor y su procedencia. */
interface CeldaHeredable {
  v: unknown;
  origen?: Procedencia;
}

/**
 * La regla `heredar` hacia ABAJO: cada unidad de `claves` con valor propio lo conserva; una sin
 * valor toma el de la unidad que la contiene más cercana que lo tenga (`padreDe`, subiendo), con la
 * procedencia `heredado` y la clave de esa unidad (`de`). Una unidad que hereda de otra que a su
 * vez heredaba toma el valor y el `de` del origen: se hereda del que lo tiene propio. Las que no
 * encuentran a nadie no salen. Un ciclo en `padreDe` no cuelga: se corta al volver a una unidad ya
 * vista. Pura: no copia las celdas propias (salen tal cual).
 */
export function heredarHaciaAbajo<C extends CeldaHeredable>(
  claves: Iterable<string>,
  propia: (clave: string) => C | null | undefined,
  padreDe: (clave: string) => string | null | undefined,
): Map<string, C> {
  const out = new Map<string, C>();
  const conValor = (c: C | null | undefined): c is C => !!c && c.v !== null && c.v !== undefined;
  for (const clave of claves) {
    const suya = propia(clave);
    if (conValor(suya)) {
      out.set(clave, suya);
      continue;
    }
    const vistas = new Set([clave]);
    for (let p = padreDe(clave); p != null && !vistas.has(p); p = padreDe(p)) {
      vistas.add(p);
      const delPadre = propia(p);
      if (!conValor(delPadre)) continue;
      // Una celda propia del padre que ya fuera heredada (servida así) conserva su origen.
      const o = delPadre.origen;
      const de = o?.tipo === "heredado" ? o.de : p;
      const origen: Procedencia = { tipo: "heredado", de };
      out.set(clave, { ...delPadre, origen });
      break;
    }
  }
  return out;
}
