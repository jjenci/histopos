/**
 * El resultado electoral por ubicación (generalización, fase 2, § 1.4; fase 5, P6d): la fila neutra
 * del núcleo (`Fila`, `lib/core/fila.ts`) con el BLOQUE que añade el dominio electoral. No es una copia
 * ni un envoltorio: el resultado ES una fila con el bloque puesto, así que las vistas de 8.000
 * municipios y 36.000 secciones no se duplican para pasar por el núcleo.
 *
 * El bloque va en la RANURA del dominio en la fila: la propiedad con su id (`electoral`), que el núcleo
 * no declara ni lee; la copia con la fila (`{...f}`, `conValores`, la reasignación, el agregado), como
 * cualquier otra propiedad, y cada dominio tiene la suya, así que dos bloques no chocan. Hasta la
 * fase 5 (P6d) el bloque iba en COLUMNAS PLANAS de la fila (`f.partidos`, `f.ganador`…); ya no:
 *  - se lee SOLO con `resultadoDe(fila)` (y lo que sale de él: `esResultado`, `marcaFilaElectoral`);
 *  - se pone, se cambia o se quita SOLO con `conBloqueElectoral` (o, en la fila que compone el núcleo —un
 *    agregado, un padre reasignado—, con el parche de `ranuraElectoral`, que es lo que pone
 *    `conBloqueElectoral`).
 * Lo vigila el trinquete `filaResultado.test.ts`. La forma plana (`ResultadoPlano`) era la de la ruta vieja
 * (`/api/results`), borrada en P11: solo queda en lo grabado de ella (los dorados y fixtures de las
 * pruebas), que se lee con `desdeFilaPlana`.
 */
import type { Fila, MarcaFila } from "@/lib/core/fila";
import type { Procedencia } from "@/lib/core/procedencia";
import type { Eleccion, NivelResultados, Participacion, VotosPartido } from "@/lib/types";

/** Lo que el dominio electoral añade a la fila de una ubicación. */
export interface BloqueElectoral {
  /** Partido más votado (o null si no hay datos). */
  ganador: VotosPartido | null;
  partidos: VotosPartido[];
  participacion: Participacion | null;
  /** Sólo en nivel provincia: escaños asignables al Congreso (LOREG). */
  escanos_circunscripcion?: number;
  /**
   * Procedencia del RESULTADO ELECTORAL de la ubicación: presente y marcado como
   * reconstruido cuando este `ResultadoAmbito` no es un dato propio sino el agregado
   * de sus ubicaciones inferiores (CCAA compuesta de provincias, nación, grupo…).
   */
  procedencia?: Procedencia;
  /**
   * Los votos de esta fila no se pueden sumar con los de otras (tarea 11): con voto
   * limitado (Senado) cada elector vota a varios candidatos, y la suma contaría a la
   * misma persona varias veces. Lo pone quien arma la fila; `agregar()` lo conserva.
   */
  votos_no_aditivos?: true;
  /**
   * Agregado de filas con `votos_no_aditivos`: los escaños están sumados, los votos NO
   * (van a 0, sin porcentaje) y el ganador es el de más escaños.
   */
  votos_sin_sumar?: true;
}

/**
 * El resultado electoral de una ubicación: una fila que puede traer el bloque electoral en su ranura.
 * El tipo es el de la fila: el bloque no se lee de la fila sino con `resultadoDe`.
 */
export type ResultadoAmbito = Fila;

/**
 * La fila como la servía la ruta vieja (`/api/results`, borrada en P11), con el bloque en columnas planas:
 * la de lo grabado de ella (dorados y fixtures de las pruebas), que se lee con `desdeFilaPlana`.
 */
export type ResultadoPlano = Fila & BloqueElectoral;

/**
 * El resultado de cada ubicación de un nivel en una elección, con la forma de siempre (la de la ruta
 * vieja, borrada en la fase 5, P11): lo que dan las consultas del resultado (`baseProvincial.ts`,
 * `circunscripciones.ts`), rehecho de `/api/datos`.
 */
export type ResultadosResponse = {
  eleccion: Eleccion;
  nivel: NivelResultados;
  /** Si nivel='municipio', a qué provincia pertenecen. */
  provincia_codigo?: string;
  /** Si nivel='circunscripcion': vuelta y tier servidos (defecto 1 y 1). */
  vuelta?: number;
  tier?: number;
  items: ResultadoAmbito[];
};

// ─── La ranura ───────────────────────────────────────────────────────────────

/**
 * La ranura del bloque en la fila: la propiedad con el id del dominio (`manifiestoElectoral.id`; lo
 * comprueba un test). Solo la nombran el lector y el escritor de aquí.
 */
const RANURA = "electoral";

/** La fila vista con su ranura (solo aquí). */
type ConRanura = { [RANURA]?: BloqueElectoral };

/**
 * EL LECTOR del bloque electoral de una fila: el bloque, tal cual (sin copiarlo), o `null` si la fila
 * no lo trae (otra medida, un dominio apagado, una ubicación sin resultado).
 */
export function resultadoDe(f: Fila): BloqueElectoral | null {
  return (f as ConRanura)[RANURA] ?? null;
}

/** ¿La fila trae el bloque electoral? (`resultadoDe(f) !== null`.) */
export const esResultado = (f: Fila): boolean => resultadoDe(f) !== null;

/**
 * Lo que se pone en una fila para que lleve el bloque `b`: su ranura. Es lo que un dominio devuelve
 * al núcleo para la fila que compone él (`Dominio.agregar`, `Dominio.reasignacion.ajustarBloque`:
 * `BloqueAgregado`) y lo que pone `conBloqueElectoral`.
 */
export function ranuraElectoral(b: BloqueElectoral): object {
  const out: ConRanura = { [RANURA]: b };
  return out;
}

/**
 * EL ESCRITOR del bloque electoral de una fila: la fila con el bloque `b` (una fila nueva, con todo lo
 * demás igual y la ranura en su sitio) o, con `null`, sin él. La MISMA fila si ya era el suyo (o si no
 * lo trae y se quita).
 */
export function conBloqueElectoral<T extends Fila>(f: T, b: BloqueElectoral | null): T {
  const actual = resultadoDe(f);
  if (actual === b) return f;
  if (b === null) {
    const { [RANURA]: _fuera, ...resto } = f as T & ConRanura;
    void _fuera;
    return resto as T;
  }
  return { ...f, ...ranuraElectoral(b) };
}

/**
 * La fila sin el bloque electoral: su identidad y sus valores generales (una `Fila` neutra). La
 * MISMA fila si no lo trae. Es lo que se le pasa a quien no debe contar sus votos (el delta de un
 * padre cuyos votos ya ajustó la baseline, `ajustarPadresObservados`).
 */
export function sinBloqueElectoral(f: Fila): Fila {
  return conBloqueElectoral(f, null);
}

/**
 * Cómo se señala una fila con resultado en una lista o una nube de puntos: el color y la sigla de
 * su ganador, que se lee «ganó X» (`Dominio.marcaFila`). `null` sin resultado o sin ganador.
 */
export function marcaFilaElectoral(f: Fila): MarcaFila | null {
  const g = resultadoDe(f)?.ganador;
  return g ? { color: g.color, etiqueta: g.sigla, claveRotulo: "graficos.gano" } : null;
}

// ─── El puente de la ruta vieja (hasta P11) ──────────────────────────────────

/** Los campos del bloque, todos (lo comprueba el tipo de abajo). */
const CLAVES_BLOQUE = [
  "ganador", "partidos", "participacion", "escanos_circunscripcion", "procedencia",
  "votos_no_aditivos", "votos_sin_sumar",
] as const satisfies readonly (keyof BloqueElectoral)[];
// Un campo nuevo del bloque que no esté en la lista no compila.
const _clavesCompletas: Exclude<keyof BloqueElectoral, (typeof CLAVES_BLOQUE)[number]> extends never ? true : never = true;
void _clavesCompletas;
const ES_CLAVE_BLOQUE: ReadonlySet<string> = new Set(CLAVES_BLOQUE);

/**
 * Una fila grabada de la ruta vieja (`/api/results`, borrada en P11; el bloque en columnas planas) como fila
 * con el bloque en su ranura, en el sitio de la primera columna del bloque (encima del bloque que ya
 * trajera en su ranura, si trae los dos). Una fila sin ninguna columna del bloque sale igual.
 */
export function desdeFilaPlana(it: Fila | ResultadoPlano): ResultadoAmbito {
  let plana = false;
  for (const k in it) {
    if (ES_CLAVE_BLOQUE.has(k)) {
      plana = true;
      break;
    }
  }
  if (!plana) return it;
  const out: Record<string, unknown> = {};
  let bloque: Record<string, unknown> | null = null;
  const ranura = () => (bloque ??= out[RANURA] = { ...resultadoDe(it) }) as Record<string, unknown>;
  for (const [k, v] of Object.entries(it)) {
    if (ES_CLAVE_BLOQUE.has(k)) ranura()[k] = v;
    else if (k === RANURA) ranura();
    else out[k] = v;
  }
  return out as unknown as ResultadoAmbito;
}

/**
 * La fila como la veía quien la volcaba antes de P6d: el bloque en columnas planas, en el sitio de su
 * ranura. Solo para volcarla en crudo (la pestaña «JSON» del panel de datos), no para leerla.
 */
export function comoFilaPlana(f: Fila): Fila {
  if (resultadoDe(f) === null) return f;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(f)) {
    if (k === RANURA) Object.assign(out, v);
    else out[k] = v;
  }
  return out as unknown as Fila;
}
