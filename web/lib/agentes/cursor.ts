// Cursor keyset opaco. Nunca OFFSET: el cursor lleva la última clave vista
// (`nombre`, `id`) y la página siguiente empieza estrictamente después. Se
// codifica en base64url para que viaje limpio en la URL y para que el cliente
// no lo interprete: es del servidor.

export interface ClaveCursor {
  /** Valor de orden (nombre, año, id…); texto para no perder precisión. */
  k: string;
  /** Desempate: la clave primaria. */
  id: string;
}

/**
 * Un cursor que no es uno de los nuestros: 400. Opaco no quiere decir de fiar: viaja en
 * la URL y cualquiera puede escribir `{"k":"a","id":"x"}` en base64url, y sus trozos
 * acababan en la consulta como `NaN` o como una fecha imposible (un 500 con el mensaje
 * de Postgres o de postgres.js dentro).
 */
export class CursorInvalidoError extends Error {}

/** Separador del cursor compuesto (unit separator): no aparece en ningún nombre. */
export const SEP_CURSOR = "\u001f";

export function codificarCursor(c: ClaveCursor): string {
  return Buffer.from(JSON.stringify(c), "utf8").toString("base64url");
}

export function decodificarCursor(s: string | null | undefined): ClaveCursor | null {
  if (!s) return null;
  try {
    const o = JSON.parse(Buffer.from(s, "base64url").toString("utf8"));
    if (typeof o !== "object" || o === null) return null;
    if (typeof o.k !== "string" || typeof o.id !== "string") return null;
    return { k: o.k, id: o.id };
  } catch {
    return null;
  }
}

/** Qué es cada trozo de una clave de orden: texto libre, un año o una fecha. */
export type TrozoCursor = "texto" | "smallint" | "entero" | "fecha";

/** La forma del cursor de una página: los trozos de `k` (por `SEP_CURSOR`) y el `id`. */
export interface FormaCursor {
  k: readonly TrozoCursor[];
  id: "entero" | "texto";
}

const ENTERO = /^-?\d{1,15}$/;
// Lo que da `date::text` con el DateStyle por defecto (ISO): `1833-01-01`, `0044-03-15 BC`,
// y los extremos `-infinity`/`infinity` de las vigencias abiertas.
const FECHA = /^(\d{4,})-(\d{2})-(\d{2})( BC)?$/;

function fechaValida(s: string): boolean {
  if (s === "-infinity" || s === "infinity") return true;
  const m = FECHA.exec(s);
  if (!m) return false;
  const [, y, mo, d, bc] = m;
  // Calendario gregoriano proléptico, como Postgres: el año 1 a. C. es el 0 astronómico.
  const anyo = bc ? 1 - Number(y) : Number(y);
  if (bc && Number(y) === 0) return false;
  const f = new Date(Date.UTC(2000, Number(mo) - 1, Number(d)));
  f.setUTCFullYear(anyo);
  return f.getUTCMonth() === Number(mo) - 1 && f.getUTCDate() === Number(d);
}

function trozoValido(v: string, t: TrozoCursor): boolean {
  switch (t) {
    case "texto":
      return true;
    case "entero":
      return ENTERO.test(v);
    case "smallint":
      return ENTERO.test(v) && Math.abs(Number(v)) <= 32767;
    case "fecha":
      return fechaValida(v);
  }
}

/**
 * Lee y valida el cursor de una página. Ausente → `null` (primera página); presente pero
 * ilegible o con otra forma → `CursorInvalidoError`. Antes uno ilegible devolvía la
 * primera página sin decir nada, que es una forma de paginar en bucle.
 */
export function leerCursor(s: string | null | undefined, forma: FormaCursor): ClaveCursor | null {
  if (!s) return null;
  const c = decodificarCursor(s);
  if (!c) throw new CursorInvalidoError("cursor ilegible");
  const trozos = c.k.split(SEP_CURSOR);
  const kOk =
    trozos.length === forma.k.length && trozos.every((v, i) => trozoValido(v, forma.k[i]!));
  const idOk = forma.id === "texto" || ENTERO.test(c.id);
  if (!kOk || !idOk) throw new CursorInvalidoError("cursor de otra página o manipulado");
  return c;
}
