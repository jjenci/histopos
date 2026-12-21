// ─────────────────────────────────────────────────────────────────────────────
// La CLAVE de una ubicación en cable, URL y store (generalización, fase 3, § 0.1): un token
// `prefijo:codigo` que se parte por el PRIMER `:`, porque el código puede llevar dos puntos
// dentro (`pais:entidad:id:12`).
//
//   id:N                una `geo.entidad` por su id: la identidad de una ubicación
//   <esquema>:<codigo>  un código de `geo.entidad_codigo` (`iso_3166_1_alpha3:FRA`, `un_m49:001`)
//   nivel:codigo        un nivel de `indicadores.nivel_esquema` con su código oficial
//
// Si el prefijo es un esquema o un nivel lo decide la BD, no el cliente: aquí solo está la
// FORMA, en un sitio para quien la escribe y quien la lee (`/api/datos`, `/api/ubicaciones`).
// El servidor resuelve el token con `geo.ubicacion_de` (migración 169 de la ingesta), que
// implementa la misma gramática con los mismos patrones; `clave.test.ts` fija que los dos
// aceptan y rechazan lo mismo.
//
// Puro: sin React, sin `lib/db`.
// ─────────────────────────────────────────────────────────────────────────────

/** El prefijo: `[a-z][a-z0-9_]{0,31}`. Mismo texto que el patrón de `geo.ubicacion_de`. */
export const RE_PREFIJO_CLAVE = /^[a-z][a-z0-9_]{0,31}$/;
/** El código: `[A-Za-z0-9_.:-]{1,64}`. Mismo texto que el patrón de `geo.ubicacion_de`. */
export const RE_CODIGO_CLAVE = /^[A-Za-z0-9_.:-]{1,64}$/;
/** El número de `id:N`: hasta 15 cifras, que caben en un `number` sin perder precisión. */
export const RE_ID_CLAVE = /^[0-9]{1,15}$/;
/** El prefijo de la identidad por id. */
export const PREFIJO_ID = "id";

/**
 * Lo que se recorta alrededor del token: espacio, tabulador y saltos de línea, como
 * `btrim(x, E' \t\r\n')` en `geo.ubicacion_de`. No `String.prototype.trim`, que quita también
 * el espacio duro o el tabulador vertical y aceptaría tokens que el servidor no resuelve.
 */
const BORDES = /^[ \t\r\n]+|[ \t\r\n]+$/g;

/** Un token leído: una entidad por su id, o un prefijo (esquema o nivel) con su código. */
export type Clave =
  | { clave: string; id: number }
  | { clave: string; prefijo: string; codigo: string };

/** El token, o `null` si no tiene la forma. `clave` es el texto ya recortado. */
export function leerClave(txt: string): Clave | null {
  const t = txt.replace(BORDES, "");
  const i = t.indexOf(":");
  if (i <= 0 || i === t.length - 1) return null;
  const prefijo = t.slice(0, i);
  const codigo = t.slice(i + 1);
  if (!RE_PREFIJO_CLAVE.test(prefijo) || !RE_CODIGO_CLAVE.test(codigo)) return null;
  if (prefijo === PREFIJO_ID) {
    return RE_ID_CLAVE.test(codigo) ? { clave: t, id: Number(codigo) } : null;
  }
  return { clave: t, prefijo, codigo };
}

/** El token de una ubicación: por su id, o por un prefijo y su código. */
export function escribirClave(u: { id: number } | { prefijo: string; codigo: string }): string {
  return "id" in u ? `${PREFIJO_ID}:${u.id}` : `${u.prefijo}:${u.codigo}`;
}

/** La clave de una entidad por su id (`id:N`), la que sirve `/api/ubicaciones`. */
export function claveDeEntidad(id: number): string {
  return escribirClave({ id });
}

// ─────────────────────────────────────────────────────────────────────────────
// La CLAVE de un NIVEL (generalización, fase 3, C2a): `Nivel` (`lib/store/types.ts`) es un dato,
// no una lista cerrada. Tiene dos formas:
//
//   <profundidad>   la declarada en una cartografía, como texto (`"1"`, `"-2"`): la que sirve
//                   `/api/ubicaciones` en `niveles[].clave`
//   <nombre>        el de un nivel que todavía no se ha migrado (el nivel del dato con que
//                   `/api/ubicaciones` sirve los países y la escalera de la raíz, y los dos de
//                   compatibilidad de `lib/core/hierarchy.ts`); tiene la forma de un prefijo de
//                   clave, porque es el `nivel` de `nivel:codigo`
//
// Aquí solo está la FORMA. Que un nivel exista lo dice la jerarquía cargada (`clavesDeNivel`), y
// llega después de leer un enlace: lo confirma `confirmarNivel` (`lib/vista/urlVista.ts`).
// ─────────────────────────────────────────────────────────────────────────────

/** Una profundidad como texto: un entero con signo, de una a tres cifras. */
export const RE_PROFUNDIDAD_NIVEL = /^-?[0-9]{1,3}$/;

/** ¿Tiene `x` la forma de una clave de nivel? No dice si la jerarquía cargada la conoce. */
export function esClaveNivel(x: unknown): x is string {
  return typeof x === "string" && (RE_PROFUNDIDAD_NIVEL.test(x) || RE_PREFIJO_CLAVE.test(x));
}

/**
 * Las claves de nivel que una jerarquía cargada sabe nombrar: las de la jerarquía de
 * `/api/ubicaciones` (`jerarquiaDeUbicaciones`), las de la que el cliente compone con ella (que añade
 * los niveles servidos del país y las circunscripciones) y la de la vista de su raíz como una sola
 * unidad (`raiz.nivelComoUnidad`, que no es un nivel de ninguna). Una vista puede estar en cualquiera.
 * `null` mientras la jerarquía no ha llegado: entonces no se sabe, que no es lo mismo que «ninguna».
 */
export function clavesDeNivel(
  respuesta: { niveles: ReadonlyArray<{ key: string }>; raiz?: { nivelComoUnidad?: string } | null } | undefined,
  compuesta: { levels: ReadonlyArray<{ key: string }> },
): ReadonlySet<string> | null {
  if (!respuesta) return null;
  const claves = new Set([...respuesta.niveles.map((n) => n.key), ...compuesta.levels.map((n) => n.key)]);
  if (respuesta.raiz?.nivelComoUnidad) claves.add(respuesta.raiz.nivelComoUnidad);
  return claves;
}

/**
 * La profundidad de una clave de nivel que la tiene (`"2"` → 2), o `null` si la clave es un
 * nombre (un nivel aún sin migrar: `provincia`, `pais`). Un nivel con profundidad es un nivel
 * SERVIDO: lo que sabe de él el cliente (su etiqueta, sus unidades, su nivel del dato) sale de
 * `/api/ubicaciones` para el ámbito y la cartografía, no de una lista escrita aquí.
 */
export function profundidadDeNivel(nivel: string | null | undefined): number | null {
  return typeof nivel === "string" && RE_PROFUNDIDAD_NIVEL.test(nivel) ? Number(nivel) : null;
}

/** La clave de nivel de una profundidad declarada (`2` → `"2"`). */
export function nivelDeProfundidad(profundidad: number): string {
  return String(profundidad);
}

/**
 * La profundidad declarada del país (§ 0.2 del plan de la fase 3: la escala se ancla en la clase
 * `pais`; subregión −1, región −2, el primer nivel bajo el país 1). Los países del mundo son las
 * unidades de esta profundidad (`/api/geom?nivel=0`, C3) y los niveles servidos los que quedan por
 * debajo.
 */
export const PROFUNDIDAD_PAIS = 0;

/** ¿Es `codigo` la clave de una entidad por su id (`id:N`)? */
export function esClaveEntidad(codigo: string | null | undefined): boolean {
  if (typeof codigo !== "string") return false;
  const c = leerClave(codigo);
  return c !== null && "id" in c;
}
