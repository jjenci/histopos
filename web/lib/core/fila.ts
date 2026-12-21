/**
 * La FILA neutra (generalización, fase 2, § 1.3; fase 4, D6c): lo que el núcleo sabe de una
 * ubicación en una vista, sin ningún dominio. Su identidad (`UbicacionFila`) más sus VALORES: una
 * `Celda` por medida (`valores`, por su clave de medida), con el valor y todo lo que se sabe de él
 * (de dónde sale, de qué fuente, con qué licencia, lo que publica cada fuente). Un dominio añade lo
 * suyo a la fila sin que el núcleo lo lea, en la RANURA con su id: el electoral, su bloque en
 * `electoral`, que solo leen `resultadoDe` y su escritor (`lib/dominios/electoral/tipos.ts`, fase 5, P6d).
 *
 * Hasta la fase 4 (D6c) los valores iban en COLUMNAS PLANAS colgadas de la fila (`indicadores`,
 * `indicadoresProcedencia`, `licencias`, `indicadoresFuente`, `indicadoresPorFuente`, una por
 * campo y cada una con sus claves). Ya no existen: una celda se lee SOLO con `celdaDe` (o su valor
 * con `valorDe`), se recorren con `celdasDeFila` y se escriben SOLO con `EditorValores` y
 * `conValores`, aquí. Lo vigila el trinquete `filaValores.test.ts`.
 */
import type { ClaveI18n } from "@/lib/i18n";
import type { Miembro } from "@/lib/types";
import type { FlagsLicencia } from "./licencias";
import { catalogo, type ClaveMedida, type ContextoLectura, type QueryMetric } from "./medida";
import { OBSERVADO, type Procedencia } from "./procedencia";
import type { Categoria } from "./categoria";
import { PREFIJO_INDICADOR, SEP_MEDIDA } from "./textoMedida";

/** Identidad de la ubicación de una fila. La fase 3 la sustituye por la entidad. */
export interface UbicacionFila {
  /** id en la tabla geo correspondiente */
  id: number;
  /**
   * La entidad (`geo.entidad.id`) de la ubicación, como la sirven `/api/results` y
   * `/api/indicadores` en cada fila con `entidad=1` (fase 3, S6): la canónica desde la 171; hasta
   * entonces, la entidad tal cual. Aún no la lee nadie: las filas casan por `clave` hasta
   * que la identidad pase a la entidad (fase 3, bloque B).
   */
  entidad_id?: number;
  clave: string;
  nombre: string;
  /**
   * El código para MOSTRAR de una ubicación que el mapa nombra por su clave (`id:N`: los países
   * desde la fase 3, C3, y las divisiones), con su esquema: el `codigo`/`esquema` de su feature
   * (el ISO-3 de un país). Lo enseñan la ficha, el Inspector y la exportación; no es identidad.
   */
  codigoMostrar?: { esquema: string; codigo: string };
}

/**
 * El ajuste de una fila cuyo valor es el OBSERVADO de la ubicación corregido porque, en el
 * escenario, le han entrado o salido hijos (`core/reasignacion.ts`, `ajustarPorReasignacion`).
 */
export interface AjusteReasignacion {
  entradas: Miembro[];
  salidas: Miembro[];
  /**
   * TODAS las celdas de indicador (sus claves de medida) que el ajuste decidió: las recompuestas
   * Y las que quitó (falta valor o peso en una pieza movida, licencia que no deja derivar).
   * `enriquecerConIndicadores` las respeta: sin esto, una celda quitada volvería a llevar el valor
   * oficial sin ajustar en cuanto un visor re-enriqueciera.
   */
  claves?: ClaveMedida[];
}

/**
 * Lo que se sabe del valor de una medida en una fila: la CELDA. En `Fila.valores` cada campo
 * ausente es «no consta» (el de antes de la fase 4: la clave ausente de su columna plana).
 */
export interface Celda {
  /**
   * El valor. `null` = la fila no lo tiene, pero consta algo de él: su procedencia (un hueco
   * bloqueado por licencia), su licencia o su fuente. Una celda guardada sin nada no existe.
   */
  v: number | string | null;
  /**
   * De dónde sale: observado, reconstruido desde abajo, repartido, aproximado, bloqueado o
   * heredado de la unidad que la contiene. Ausente = no consta otra cosa (observado;
   * `lib/core/procedencia.ts`).
   */
  origen?: Procedencia;
  /**
   * Solo en una medida categórica (fase 6, H5): la categoría de su valor (`v` es su `valor`), con
   * su etiqueta y su color, tal como la sirvió el dato (`SerieServida.categorias`). Se lee con
   * `categoriaEn` (`lib/core/categoria.ts`).
   */
  categoria?: Categoria;
  /**
   * Con varias fuentes para el dato (`lib/core/fuentes.ts`): la que aportó el valor
   * (`source_id`); `FUENTE_MIXTA` en un agregado de varias. Ausente = una sola fuente (o un valor
   * editado a mano).
   */
  fuente?: string;
  /**
   * Su licencia EFECTIVA, solo cuando no es permisiva del todo (no derivable, no comercial,
   * copyleft, sin clasificar…). Ausente = permisiva con evidencia: así miles de ubicaciones no
   * engordan por lo que no cambia ninguna decisión. Es lo que obedecen `agregar()`, la fusión y
   * el solver de relaciones (Bloque 5).
   */
  licencia?: FlagsLicencia;
  /**
   * Lo que publica CADA fuente donde publican dos o más (id → valor), para enseñar el solape en
   * el tooltip y el Inspector. Solo con varias fuentes.
   */
  porFuente?: Readonly<Record<string, number>>;
}

/** Las celdas de una fila, por clave de medida. */
export type Valores = Readonly<Record<ClaveMedida, Celda>>;

/** Lo que una fila lleva además de su identidad: sus celdas y, si la hay, la marca de su ajuste. */
export interface ValoresFila {
  /**
   * Una celda por medida, por su clave de medida (`claveMedida`; la de un indicador o un operando
   * de fórmula, `claveDeRanura`). Ausente = ninguna: una fila no lleva nunca `valores` vacío.
   * El ORDEN de las celdas con valor es el de llegada de su valor (el de la columna plana de
   * antes): lo recorren el tooltip y el agregado, y `EditorValores` lo mantiene.
   */
  valores?: Valores;
  /**
   * Presente cuando los valores son los OBSERVADOS de la ubicación corregidos porque, en
   * el escenario, le han entrado o salido hijos. Un padre con dato propio (provincia,
   * país) no se puede recomponer desde sus hijos sin perder lo que solo él publica, así
   * que se ajusta por delta; esta marca es lo que deja al linaje y al Inspector decir
   * «ajustado por reasignación (+León, −Burgos)» en vez de presentar la cifra como si
   * fuera la de la fuente. Ausente = no hay ajuste.
   */
  reasignacion?: AjusteReasignacion;
}

/** Una ubicación con sus valores: la fila de todas las vistas. */
export interface Fila extends UbicacionFila, ValoresFila {}

// ─── Claves de las celdas ────────────────────────────────────────────────────

/** Lo que precede a la ranura en la clave de la celda de un indicador: `ind:`. */
const PREFIJO_CELDA_INDICADOR = `${PREFIJO_INDICADOR}${SEP_MEDIDA}`;

/**
 * La clave de la celda de una RANURA de indicador: su clave de medida, `ind:<ranura>`. La ranura
 * es la clave efectiva del indicador (`pib`, `pib#normalizacion=per_capita`), que es la de su
 * medida (`claveMedida`), o la de un operando de fórmula (`claveOperando`, con su fuente y su
 * periodo detrás de `~`).
 */
export function claveDeRanura(ranura: string): ClaveMedida {
  return `${PREFIJO_CELDA_INDICADOR}${ranura}`;
}

/** La ranura de la clave de la celda de un indicador; `null` si la clave no es de un indicador. */
export function ranuraDeClave(clave: ClaveMedida): string | null {
  return clave.startsWith(PREFIJO_CELDA_INDICADOR) ? clave.slice(PREFIJO_CELDA_INDICADOR.length) : null;
}

// ─── Leer ────────────────────────────────────────────────────────────────────

/**
 * La CELDA de una medida en una fila: lo único con que se lee un valor y lo que se sabe de él.
 * - Por su medida (`QueryMetric`): la guardada en la fila si su descriptor la guarda
 *   (`DescriptorMedida.ranura`: un indicador), con o sin valor; la que se calcula al leer (una
 *   fórmula, una medida de dominio), su valor con el origen que diga su descriptor u observado, y
 *   `null` sin valor.
 * - Por su clave (`ClaveMedida`, la de `claveDeRanura`): la guardada, con o sin valor.
 * `null` = la fila no tiene esa celda. La celda guardada se devuelve TAL CUAL (sin copiarla): sin
 * `origen` es «no consta otra cosa» (observado), como antes la clave ausente de su columna.
 */
export function celdaDe(f: ValoresFila, clave: ClaveMedida): Celda | null;
export function celdaDe(f: Fila, m: QueryMetric | ClaveMedida, ctx?: ContextoLectura): Celda | null;
export function celdaDe(f: Fila | ValoresFila, m: QueryMetric | ClaveMedida, ctx?: ContextoLectura): Celda | null {
  if (typeof m === "string") return f.valores?.[m] ?? null;
  const d = catalogo().medida(m.kind);
  if (!d) return null;
  if (d.ranura) return f.valores?.[d.ranura(m)] ?? null;
  const v = d.leer(f as Fila, m, ctx);
  if (v === null) return null;
  return { v, origen: d.origen?.(f as Fila, m) ?? OBSERVADO };
}

/**
 * El valor de una medida en una fila. Por su medida, lo lee el descriptor de su `kind` en el
 * catálogo (`DescriptorMedida.leer`): un `kind` que nadie registra (su dominio está apagado) no
 * tiene valor. Por su clave, el de su celda (`celdaDe`). `ctx`: lo que la medida necesita leer
 * además de la fila, por id de dominio.
 */
export function valorDe(f: ValoresFila, clave: ClaveMedida): number | string | null;
export function valorDe(f: Fila, m: QueryMetric | ClaveMedida, ctx?: ContextoLectura): number | string | null;
export function valorDe(f: Fila | ValoresFila, m: QueryMetric | ClaveMedida, ctx?: ContextoLectura): number | string | null {
  if (typeof m === "string") return celdaDe(f, m)?.v ?? null;
  return catalogo().medida(m.kind)?.leer(f as Fila, m, ctx) ?? null;
}

/**
 * El valor NUMÉRICO de la celda bajo `clave` (`celdaDe`), o `undefined` si no lo tiene: la lectura
 * de los que operan con las cifras (el agregado, el ajuste por reasignación, las fórmulas, los pesos).
 */
export function numeroDe(f: ValoresFila, clave: ClaveMedida): number | undefined {
  const v = celdaDe(f, clave)?.v;
  return typeof v === "number" ? v : undefined;
}

const SIN_CELDAS: readonly (readonly [ClaveMedida, Celda])[] = Object.freeze([]);

/**
 * Las celdas de una fila, en su orden: para recorrerlas todas (agregar, ajustar, la ficha). Es,
 * con `celdaDe`, el único lector de `valores`.
 */
export function celdasDeFila(f: ValoresFila): readonly (readonly [ClaveMedida, Celda])[] {
  return f.valores ? Object.entries(f.valores) : SIN_CELDAS;
}

/** ¿Tiene la fila alguna celda con valor? (Antes: ¿lleva la columna `indicadores`?) */
export function tieneValores(f: ValoresFila): boolean {
  for (const [, c] of celdasDeFila(f)) if (c.v !== null) return true;
  return false;
}

// ─── Escribir ────────────────────────────────────────────────────────────────

/** ¿No consta nada en la celda? Entonces no se guarda. */
function celdaVacia(c: Celda): boolean {
  return (
    c.v === null && c.origen === undefined && c.fuente === undefined &&
    c.licencia === undefined && c.porFuente === undefined
  );
}

/** La celda que dicen unos campos sobre ninguna (sin los `undefined`); `null` si no consta nada. */
function celdaDeCampos(campos: Partial<Celda>): Celda | null {
  const c: Celda = { v: campos.v ?? null };
  if (campos.origen !== undefined) c.origen = campos.origen;
  if (campos.fuente !== undefined) c.fuente = campos.fuente;
  if (campos.licencia !== undefined) c.licencia = campos.licencia;
  if (campos.porFuente !== undefined) c.porFuente = campos.porFuente;
  return celdaVacia(c) ? null : c;
}

/** Los campos de una celda que pueden faltar. */
const CAMPOS_OPCIONALES = ["origen", "fuente", "licencia", "porFuente"] as const;

/** La celda sin los campos que valen `undefined` (una celda guardada no lleva claves vacías). */
function limpia(c: Celda): Celda {
  let out: Celda | null = null;
  for (const k of CAMPOS_OPCIONALES) {
    if (c[k] === undefined && k in c) {
      out ??= { ...c };
      delete out[k];
    }
  }
  return out ?? c;
}

/**
 * El ÚNICO escritor de las celdas de una fila: parte de las que ya trae (`base`, que no se toca) y
 * copia al primer cambio, así una fila sin cambios conserva su `valores` (y su identidad).
 *
 * Mantiene el orden de las celdas CON VALOR, que es el de llegada de su valor: una celda que gana
 * valor se pone la última (como antes la clave nueva de la columna `indicadores`), una que lo
 * cambia o lo pierde se queda donde estaba. Una celda en la que no consta nada se borra.
 */
export class EditorValores {
  private readonly base: Valores | undefined;
  private out: Record<ClaveMedida, Celda> | null = null;

  constructor(base: Valores | undefined) {
    this.base = base;
  }

  /** El escritor de las celdas de `f`, que parte de las que ya trae. */
  static de(f: ValoresFila): EditorValores {
    return new EditorValores(f.valores);
  }

  /** La celda bajo `clave` tal como va quedando. */
  celda(clave: ClaveMedida): Celda | undefined {
    return (this.out ?? this.base)?.[clave];
  }

  /** Pone (o, con `undefined` o vacía, quita) la celda bajo `clave`. */
  poner(clave: ClaveMedida, celda: Celda | undefined): void {
    const c = celda === undefined ? undefined : limpia(celda.v === undefined ? { ...celda, v: null } : celda);
    const previa = this.celda(clave);
    if (c === undefined || celdaVacia(c)) {
      if (previa === undefined) return;
      delete this.copia()[clave];
      return;
    }
    if (c === previa) return;
    const out = this.copia();
    // Una celda que gana valor pasa la última: se saca y se vuelve a poner (si no estaba, ya lo será).
    if (c.v !== null && previa !== undefined && previa.v === null) delete out[clave];
    out[clave] = c;
  }

  /**
   * Cambia unos campos de la celda bajo `clave` (los `undefined`, se quitan). Si ninguno cambia,
   * nada: la celda (y las celdas de la fila) conservan su identidad. «Cambia» es `Object.is`: un `-0`
   * sobre un `0` es un cambio (la columna de antes lo escribía tal cual).
   */
  cambiar(clave: ClaveMedida, campos: Partial<Celda>): void {
    const previa = this.celda(clave);
    if (previa === undefined) {
      // Una celda nueva (el caso de miles de filas al enriquecer): la de los campos, al final; si no
      // consta nada en ella, nada.
      const c = celdaDeCampos(campos);
      if (c !== null) this.copia()[clave] = c;
      return;
    }
    let igual = true;
    for (const k in campos) {
      const campo = k as keyof Celda;
      const actual = previa[campo];
      if (!Object.is(campos[campo], actual) && !(campo === "v" && campos[campo] === undefined && actual === null)) {
        igual = false;
        break;
      }
    }
    if (igual) return;
    // La celda de antes con estos campos encima (`{ ...previa, ...campos }`).
    const nueva = { ...previa } as Record<keyof Celda, unknown>;
    for (const k in campos) nueva[k as keyof Celda] = campos[k as keyof Celda];
    this.poner(clave, nueva as unknown as Celda);
  }

  /** ¿Ha cambiado algo? */
  get cambiado(): boolean {
    return this.out !== null;
  }

  /** Las celdas que quedan: las de partida si nada cambió; `undefined` si no queda ninguna. */
  valores(): Valores | undefined {
    if (this.out === null) return this.base;
    for (const _ in this.out) return this.out;
    return undefined;
  }

  private copia(): Record<ClaveMedida, Celda> {
    return (this.out ??= { ...this.base });
  }
}

/**
 * La fila con estas celdas (sin `valores` si no hay ninguna). La MISMA fila si ya eran las suyas.
 */
export function conValores<T extends ValoresFila>(f: T, valores: Valores | undefined): T {
  if (valores === f.valores) return f;
  if (valores === undefined) {
    const { valores: _fuera, ...resto } = f;
    void _fuera;
    return resto as T;
  }
  return { ...f, valores };
}

/**
 * Cómo se SEÑALA una fila en una lista o una nube de puntos (el chip de la Tabla, el punto de la
 * Dispersión): un color y un rótulo corto. No es un valor de la fila: lo aporta el dominio cuyo
 * bloque trae (`Dominio.marcaFila`; el electoral, el color y la sigla del ganador).
 */
export interface MarcaFila {
  color: string;
  etiqueta: string;
  /**
   * Cómo se lee la marca junto al nombre de la ubicación (la ficha de un punto de la Dispersión):
   * una clave con `{etiqueta}` («· ganó {etiqueta}»). Sin ella, la etiqueta sola.
   */
  claveRotulo?: ClaveI18n;
}

/** La marca que un dominio da a una fila; `null` si la fila no trae nada suyo. */
export type MarcadorDominio = (fila: Fila) => MarcaFila | null;

/**
 * La marca de una fila: la del primer dominio encendido que la señala (`CatalogoMedidas.marcadores`,
 * en el orden del registro). `null` = ninguno: una fila neutra (un país con un indicador) no tiene
 * color ni rótulo propios.
 */
export function marcaDeFila(f: Fila): MarcaFila | null {
  for (const marcar of catalogo().marcadores()) {
    const m = marcar(f);
    if (m) return m;
  }
  return null;
}
