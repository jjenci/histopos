// ─────────────────────────────────────────────────────────────────────────────
// RELACIONES ENTRE CAMPOS — identidades invertibles entre datos de una ubicación.
//
// Un campo (un escalar de la ubicación: censo, votantes, población, PIB…) no vive
// solo: hay identidades que lo atan a otros. `PIB = población × PIB per cápita`,
// `votantes = censo × participación`, `votantes = válidos + nulos`. Hasta ahora esas
// identidades solo existían implícitas (p. ej. la regla del catálogo agrega el PIB pc como
// media ponderada por población, que ES `Σpib/Σpob`). Aquí pasan a ser explícitas y,
// sobre todo, INVERTIBLES.
//
// El usuario FIJA uno o varios campos como principales y edita otro; el solver
// decide qué campo ABSORBE el cambio y lo recalcula:
//
//     fijar {pib, poblacion} + editar pib   → cambia pib_per_capita
//     fijar {poblacion, pib_per_capita} + editar pib_per_capita → cambia pib
//     fijar los tres + editar cualquiera    → conflicto (nadie puede absorber)
//
// Fuente única del catálogo, al estilo de `indicadores.ts` / `clasificacion/sistema.ts`.
// Respeta la decisión D4 del modelo conceptual: catálogo tipado con un conjunto CERRADO
// de operadores, NO un DSL de fórmulas.
//
// ── Calibración: por qué no hay constantes de unidades cableadas ──────────────
// `pib / poblacion` NO da `pib_per_capita` en las unidades PUBLICADAS: el FMI sirve
// población en millones y PIB en miles de millones US$, mientras el INE sirve personas
// (bug conocido: la unidad cuelga de `indicadores.indicador`, debería colgar de
// `fuente_serie`). Cablear un factor lo ataría a una fuente concreta y el usuario puede
// cambiar de proveedor por dato.
//
// Por eso la relación solo afirma la FORMA (`resultado ∝ a·b`) y la constante se
// CALIBRA por territorio con los valores observados: `k = resultado/(a·b)`. Si el dato
// es coherente, k sale exactamente el factor de unidades; si se cambia de fuente, se
// recalibra sola. Editar el PIB un +10 % sube el PIB pc un +10 %, que es justo lo que
// el usuario espera de un what-if, sean cuales sean las unidades.
//
// `factorEsperado` sí se declara, pero solo lo usa `coherencia()` para DELATAR datos
// que no cuadran; nunca gobierna el cálculo.
// ─────────────────────────────────────────────────────────────────────────────

import type { QueryMetric } from "@/lib/store/types";
import { t, type ClaveI18n, type Locale } from "@/lib/i18n";
import { claveEfectiva, partirClaveEfectiva, type Dimensiones } from "./claveIndicador";
import { catalogo, claveMedida, medidaDeTexto, type CatalogoMedidas } from "./medida";

/**
 * Identidad de un campo relacionable: `indicador:<clave efectiva>` para un indicador, o
 * la clave de la medida (`claveMedida`) para un campo de dominio (`censo`, `votantes`…).
 */
export type CampoKey = string;

/**
 * Lo que el solver y la interfaz saben de un campo de dominio. Lo declara la medida en su
 * descriptor (`DescriptorMedida.campo`): una medida con `campo` es un campo editable de la
 * ubicación, y puede entrar en las identidades que aporte su dominio.
 */
export interface MetaCampo {
  /** Rótulo corto del campo, para mensajes del solver y fórmulas legibles. */
  claveRotulo: ClaveI18n;
  /** Valores admisibles (cerrados); un extremo ausente no acota. */
  min?: number;
  max?: number;
  /**
   * `false`: el campo NO tiene almacenamiento propio, no se guarda como edición porque el
   * pipeline lo recalcula desde sus bases. Si el solver lo mueve, no hay nada que escribir.
   */
  almacenable?: boolean;
}

/** Prefijo de las claves de indicador. */
const PREFIJO_INDICADOR = "indicador:";

/**
 * Clave de un campo, o `null` si esa métrica no puede entrar en una relación.
 *
 * Un indicador entra con su clave EFECTIVA (código + expresión): desde la 098 la
 * densidad es `poblacion` por km², y con el código pelado editarla escribía el
 * override de la población. La expresión por defecto colapsa al código a secas.
 */
export function claveCampo(m: QueryMetric): CampoKey | null {
  if (m.kind === "indicador") return `${PREFIJO_INDICADOR}${claveEfectiva(m.codigo, m.dimensiones)}`;
  return catalogo().medida(m.kind)?.campo ? claveMedida(m) : null;
}

/** Lo que se sabe de un campo de dominio; `null` para un indicador o una clave que no es campo. */
function metaCampo(k: CampoKey): MetaCampo | null {
  const m = medidaDeTexto(k);
  if (!m) return null;
  const meta = catalogo().medida(m.kind)?.campo;
  return meta && claveMedida(m) === k ? meta : null;
}

/** Métrica de una clave de campo (inversa de `claveCampo`), o `null` si no es válida. */
export function metricaDeClave(k: CampoKey): QueryMetric | null {
  if (k.startsWith(PREFIJO_INDICADOR)) {
    const clave = k.slice(PREFIJO_INDICADOR.length);
    if (!clave) return null;
    const { codigo, dimensiones } = partirClaveEfectiva(clave);
    return dimensiones ? { kind: "indicador", codigo, dimensiones: { ...dimensiones } } : { kind: "indicador", codigo };
  }
  return metaCampo(k) ? (medidaDeTexto(k) ?? null) : null;
}

/**
 * Clave EFECTIVA del indicador de un campo (la que indexa `item.indicadores` y los
 * overrides), o `null` si el campo es electoral. Para el código pelado, pásala por
 * `partirClaveEfectiva`.
 */
export function codigoIndicador(k: CampoKey): string | null {
  return k.startsWith(PREFIJO_INDICADOR) ? k.slice(PREFIJO_INDICADOR.length) : null;
}

const ind = (codigo: string, dims?: Dimensiones): CampoKey =>
  `${PREFIJO_INDICADOR}${claveEfectiva(codigo, dims)}`;

// Las expresiones del PIB que entran en identidades (migración 088): desde la fusión
// son `pib` con dimensiones, no códigos. `pib` a secas es su expresión por defecto,
// el total a tipo de cambio de mercado en US$ corrientes.
const PIB_PC: Dimensiones = { normalizacion: "per_capita", conversion: "mercado", precios: "corrientes", moneda: "USD" };
const PIB_PPA: Dimensiones = { normalizacion: "total", conversion: "ppa", precios: "corrientes", moneda: "int$" };
const PIB_PPA_PC: Dimensiones = { normalizacion: "per_capita", conversion: "ppa", precios: "corrientes", moneda: "int$" };
/** La densidad es `poblacion` por km² desde la 098. */
const DENSIDAD: Dimensiones = { normalizacion: "por_km2" };

/** Clave de campo de un código de indicador (inversa de `codigoIndicador`). */
export function claveIndicador(codigo: string): CampoKey {
  return ind(codigo);
}

/**
 * ¿El campo se puede guardar como edición? Uno que el pipeline recalcula desde sus bases
 * (la participación, `votantes/censo`) no: el solver lo mueve pero no hay nada que persistir.
 */
export function esAlmacenable(campo: CampoKey): boolean {
  return metaCampo(campo)?.almacenable !== false;
}

// ── Catálogo ─────────────────────────────────────────────────────────────────

/** Operadores admitidos. Conjunto CERRADO: ambos se invierten en forma cerrada. */
export type Operador = "producto" | "suma";

export interface Relacion {
  id: string;
  /** Identidad en lenguaje humano, en español (el `label` de un conflicto). */
  label: string;
  /** La identidad en el diccionario, para enseñarla en el idioma de la interfaz. */
  claveEtiqueta: ClaveI18n;
  /** `resultado = a · b · k` (producto) o `resultado = a + b + k` (suma). */
  resultado: CampoKey;
  op: Operador;
  operandos: [CampoKey, CampoKey];
  /**
   * Orden de preferencia del campo que ABSORBE el cambio. El solver escoge el primero
   * que esté libre (ni fijado ni recién editado). Debe contener los tres campos.
   */
  prioridad: CampoKey[];
  /**
   * Constante que la identidad debería tener con datos limpios (factor multiplicativo
   * o residuo aditivo). Solo la usa `coherencia()`; el cálculo calibra con el dato real.
   */
  factorEsperado?: number;
}

/**
 * Las identidades del núcleo, entre indicadores. Las de un dominio (las electorales: votantes =
 * censo × participación, votantes = válidos + nulos) las aporta su módulo al catálogo de medidas.
 */
const RELACIONES_NUCLEO: readonly Relacion[] = [
  {
    id: "pib_pc",
    // El `label` es el rótulo en español; para enseñarlo, `etiquetaRelacion(rel, locale)`.
    label: t("nucleo.relaciones.relacion.pibPc"),
    claveEtiqueta: "nucleo.relaciones.relacion.pibPc",
    resultado: ind("pib"),
    op: "producto",
    operandos: [ind("poblacion"), ind("pib", PIB_PC)],
    // La población es el dato más "duro" de los tres: es el último en moverse.
    prioridad: [ind("pib", PIB_PC), ind("pib"), ind("poblacion")],
    // PIB en millones de US$ y población en personas (migración 088) → 1e-6.
    // Medido en la BD: WEO, España 2023, 1.619.949 / (48.628.000 × 33.312,918) =
    // 1,000e-6. Solo se comprueba; el cálculo lo recalibra por territorio.
    factorEsperado: 1e-6,
  },
  {
    id: "pib_ppp_pc",
    label: t("nucleo.relaciones.relacion.pibPppPc"),
    claveEtiqueta: "nucleo.relaciones.relacion.pibPppPc",
    resultado: ind("pib", PIB_PPA),
    op: "producto",
    operandos: [ind("poblacion"), ind("pib", PIB_PPA_PC)],
    prioridad: [ind("pib", PIB_PPA_PC), ind("pib", PIB_PPA), ind("poblacion")],
    factorEsperado: 1e-6,
  },
  {
    id: "densidad",
    label: t("nucleo.relaciones.relacion.densidad"),
    claveEtiqueta: "nucleo.relaciones.relacion.densidad",
    resultado: ind("poblacion"),
    op: "producto",
    operandos: [ind("superficie"), ind("poblacion", DENSIDAD)],
    // Primer operando GEOGRÁFICO del catálogo. La superficie es el dato más duro de
    // los tres (un territorio no cambia de tamaño porque se recuente su padrón), así
    // que es el último en moverse; la densidad, que es la magnitud derivada, absorbe.
    prioridad: [ind("poblacion", DENSIDAD), ind("poblacion"), ind("superficie")],
    // Con las unidades DECLARADAS en el catálogo (personas, km², hab./km²) el factor
    // es 1 exacto, a diferencia de los dos de PIB: superficie y densidad salen del
    // mismo proveedor y comparten denominador —`AG.LND.TOTL.K2` es superficie
    // terrestre y `EN.POP.DNST` son habitantes por km² de superficie TERRESTRE—.
    // Verificado contra la BD (España, Francia y Alemania 2023): k = 1,00000000.
    //
    // La población del WEO, que guardaba MILLONES, se pasó a personas en la 088: el
    // factor es 1 también contra ella (España 2023: 48.352.528 / 499.697,4 = 96,76,
    // la densidad publicada).
    factorEsperado: 1,
  },
];

const deCatalogo = new WeakMap<CatalogoMedidas, readonly Relacion[]>();

/**
 * Todas las identidades: las del núcleo y las de los dominios del catálogo instalado. Sin
 * congelar: `RELACIONES` la expone por un `Proxy`, que no puede presentar como propias
 * propiedades no configurables que su objetivo no tiene.
 */
export function relaciones(): readonly Relacion[] {
  const c = catalogo();
  let todas = deCatalogo.get(c);
  if (!todas) deCatalogo.set(c, (todas = [...RELACIONES_NUCLEO, ...c.relaciones()]));
  return todas;
}

/**
 * @deprecated usa `relaciones()`. Vista viva de las identidades del catálogo instalado, para
 * quien todavía la lee como constante (el Inspector, hasta que pregunte al registro).
 */
export const RELACIONES: readonly Relacion[] = new Proxy([] as Relacion[], {
  get: (_t, p) => Reflect.get(relaciones(), p),
  has: (_t, p) => Reflect.has(relaciones(), p),
  ownKeys: () => Reflect.ownKeys(relaciones()),
  getOwnPropertyDescriptor: (_t, p) => Reflect.getOwnPropertyDescriptor(relaciones(), p),
});

/** La identidad en palabras, en el idioma pedido. */
export function etiquetaRelacion(rel: Pick<Relacion, "id" | "label">, locale: Locale = "es"): string {
  const clave = relaciones().find((r) => r.id === rel.id)?.claveEtiqueta;
  return clave ? t(clave, undefined, locale) : rel.label;
}

/** Los tres campos de una relación, en orden `[resultado, a, b]`. */
export function camposDe(rel: Relacion): [CampoKey, CampoKey, CampoKey] {
  return [rel.resultado, rel.operandos[0], rel.operandos[1]];
}

/** Relaciones en las que participa un campo. */
export function relacionesDe(campo: CampoKey): Relacion[] {
  return relaciones().filter((r) => camposDe(r).includes(campo));
}

/** ¿El campo participa en alguna relación? (la UI le pone candado y lo hace editable) */
export function tieneRelacion(campo: CampoKey): boolean {
  return relacionesDe(campo).length > 0;
}

/**
 * Compañeros de relación de los campos dados (sin ellos mismos). Es lo que hay que
 * CARGAR además de lo pedido para que el solver tenga con qué trabajar: pedir el PIB
 * per cápita sin el PIB y la población deja la relación muda.
 */
export function camposRelacionados(campos: CampoKey[]): CampoKey[] {
  const pedidos = new Set(campos);
  const out = new Set<CampoKey>();
  for (const campo of campos) {
    for (const rel of relacionesDe(campo)) {
      for (const c of camposDe(rel)) if (!pedidos.has(c)) out.add(c);
    }
  }
  return [...out];
}

/** Como `camposRelacionados`, pero devuelve solo códigos de indicador (para cargarlos). */
export function indicadoresRelacionados(codigos: string[]): string[] {
  return camposRelacionados(codigos.map((c) => ind(c)))
    .map(codigoIndicador)
    .filter((c): c is string => c !== null);
}

/**
 * Todos los campos que aparecen en el catálogo. La UI lee sus valores del territorio
 * enfocado y se los pasa al solver, para que la cascada pueda cruzar de una relación a
 * otra (editar la población alcanza a los dos per-cápita).
 */
export function camposDelCatalogo(): CampoKey[] {
  const out = new Set<CampoKey>();
  for (const rel of relaciones()) for (const c of camposDe(rel)) out.add(c);
  return [...out];
}

/**
 * Etiqueta corta de un indicador, para mensajes del solver y tooltips (la de un campo de
 * dominio la declara su medida, `MetaCampo.claveRotulo`).
 */
const LABEL_CAMPO: Record<string, ClaveI18n> = {
  // Los indicadores del catálogo de relaciones. Sin esto la fórmula sale con el
  // código en crudo («= pib / poblacion»), que es lo que el usuario acaba leyendo
  // en la ficha de procedencia. El catálogo es cerrado, así que nombrarlos aquí
  // basta; cualquier otro indicador sigue cayendo a su código.
  [ind("pib")]: "nucleo.relaciones.campo.pib",
  [ind("pib", PIB_PPA)]: "nucleo.relaciones.campo.pibPpa",
  [ind("pib", PIB_PC)]: "nucleo.relaciones.campo.pibPc",
  [ind("pib", PIB_PPA_PC)]: "nucleo.relaciones.campo.pibPpaPc",
  [ind("poblacion")]: "nucleo.relaciones.campo.poblacion",
  [ind("superficie")]: "nucleo.relaciones.campo.superficie",
  [ind("poblacion", DENSIDAD)]: "nucleo.relaciones.campo.densidad",
};

export function campoLabel(campo: CampoKey, locale: Locale = "es"): string {
  const clave = LABEL_CAMPO[campo] ?? metaCampo(campo)?.claveRotulo;
  return clave ? t(clave, undefined, locale) : (codigoIndicador(campo) ?? campo);
}

/** Fórmula legible de cómo se obtiene `campo` en `rel` («= PIB / población»). */
export function formulaDe(rel: Relacion, campo: CampoKey, locale: Locale = "es"): string {
  const [res, a, b] = camposDe(rel);
  const L = (c: CampoKey) => campoLabel(c, locale);
  if (campo === res) {
    return rel.op === "producto" ? `= ${L(a)} × ${L(b)}` : `= ${L(a)} + ${L(b)}`;
  }
  const otro = campo === a ? b : a;
  return rel.op === "producto" ? `= ${L(res)} / ${L(otro)}` : `= ${L(res)} − ${L(otro)}`;
}

// ── Dominio de los campos ────────────────────────────────────────────────────

/** Intervalo cerrado de valores que un campo puede tomar; un extremo ausente no acota. */
interface Dominio {
  min?: number;
  max?: number;
}

const NO_NEGATIVO: Dominio = { min: 0 };

/**
 * Dominio de cada indicador del catálogo (el de un campo de dominio lo declara su medida,
 * `MetaCampo.min`/`max`). Todos son magnitudes que no bajan de cero. Con él el solver rechaza
 * un despeje aritméticamente correcto pero imposible (válidos negativos, más votantes que
 * censo) en vez de dejarlo escrito como edición. Un campo sin entrada no se acota.
 */
const DOMINIOS: Record<CampoKey, Dominio> = {
  [ind("pib")]: NO_NEGATIVO,
  [ind("pib", PIB_PPA)]: NO_NEGATIVO,
  [ind("pib", PIB_PC)]: NO_NEGATIVO,
  [ind("pib", PIB_PPA_PC)]: NO_NEGATIVO,
  [ind("poblacion")]: NO_NEGATIVO,
  [ind("superficie")]: NO_NEGATIVO,
  [ind("poblacion", DENSIDAD)]: NO_NEGATIVO,
};

/** ¿`valor` cabe en el dominio de `campo`? Con holgura para el ruido de coma flotante. */
export function enDominio(campo: CampoKey, valor: number): boolean {
  const d: Dominio | null = DOMINIOS[campo] ?? metaCampo(campo);
  if (!d) return true;
  const holgura = TOL * Math.max(Math.abs(valor), 1);
  if (d.min !== undefined && valor < d.min - holgura) return false;
  if (d.max !== undefined && valor > d.max + holgura) return false;
  return true;
}

// ── Solver ───────────────────────────────────────────────────────────────────

export type MotivoConflicto = "sin_absorbente" | "indefinido" | "licencia" | "fuera_de_dominio";

export interface Conflicto {
  relacion: string;
  /** Identidad afectada, ya legible (para el aviso en la UI). */
  label: string;
  motivo: MotivoConflicto;
}

export interface Derivado {
  campo: CampoKey;
  valor: number;
  /** Id de la relación que lo movió. */
  relacion: string;
  /**
   * Los otros dos campos de la identidad y el valor que tenían al despejar. Sin
   * esto no se puede reconstruir de dónde salió el número: el catálogo dice qué
   * relaciones EXISTEN, pero un campo puede pertenecer a varias (`votantes` está
   * en `participacion` y en `escrutinio`) y solo una lo movió, con unos valores
   * concretos que después pueden haber vuelto a cambiar.
   */
  operandos: Record<CampoKey, number>;
  /**
   * Constante calibrada con el dato observado del territorio (factor en
   * `producto`, residuo en `suma`). Es lo que absorbe las diferencias de unidades
   * entre fuentes, así que forma parte del cálculo tanto como los operandos.
   */
  k: number;
  /**
   * Periodo en el que se hizo la edición que lo movió (`null`/ausente = sin
   * periodo, vale para todos: la forma histórica). Es lo que evita que el punto
   * «derivada» de 2015 tiña la celda de 2016 (ver `lib/core/overrides.ts`).
   */
  periodo?: string | null;
}

export interface Solucion {
  /** Estado coherente resultante (incluye el campo editado y los derivados). */
  valores: Record<CampoKey, number>;
  /** Campos que el solver movió, en el orden en que los resolvió. */
  derivados: Derivado[];
  conflictos: Conflicto[];
}

/**
 * Tope de pasadas de propagación. Mismo espíritu que `MAX_DERIVATION_DEPTH` de
 * `resolveScenario`: la cascada es finita por construcción (cada campo se resuelve
 * como mucho una vez), pero el tope evita cualquier sorpresa si el catálogo crece.
 */
const MAX_PASADAS = 8;

/** Tolerancia relativa al comprobar si una identidad se sigue cumpliendo. */
const TOL = 1e-9;

/**
 * Constante que hace que los valores OBSERVADOS cumplan la identidad (ver cabecera):
 * factor multiplicativo en `producto`, residuo aditivo en `suma`. `null` si no hay
 * datos suficientes o la calibración sería una división por cero.
 */
function calibrar(rel: Relacion, valores: Record<CampoKey, number>): number | null {
  const [res, a, b] = camposDe(rel);
  const vr = valores[res];
  const va = valores[a];
  const vb = valores[b];
  if (!Number.isFinite(vr) || !Number.isFinite(va) || !Number.isFinite(vb)) return null;
  if (rel.op === "suma") return vr - (va + vb);
  const prod = va * vb;
  if (prod === 0) return null;
  const k = vr / prod;
  return Number.isFinite(k) ? k : null;
}

/** Despeja `campo` en `rel` con la constante `k`. `null` si queda indefinido. */
function despejar(
  rel: Relacion,
  campo: CampoKey,
  valores: Record<CampoKey, number>,
  k: number,
): number | null {
  const [res, a, b] = camposDe(rel);
  const vr = valores[res];
  const va = valores[a];
  const vb = valores[b];
  let out: number;
  if (rel.op === "suma") {
    if (campo === res) out = va + vb + k;
    else if (campo === a) out = vr - vb - k;
    else out = vr - va - k;
  } else {
    if (campo === res) out = va * vb * k;
    else if (campo === a) out = vb * k === 0 ? NaN : vr / (vb * k);
    else out = va * k === 0 ? NaN : vr / (va * k);
  }
  return Number.isFinite(out) ? out : null;
}

/** ¿Se cumple la identidad con la constante `k`? */
function cumple(rel: Relacion, valores: Record<CampoKey, number>, k: number): boolean {
  const esperado = despejar(rel, rel.resultado, valores, k);
  if (esperado === null) return false;
  const real = valores[rel.resultado];
  const escala = Math.max(Math.abs(real), Math.abs(esperado), 1);
  return Math.abs(real - esperado) / escala < TOL;
}

/**
 * Recalcula los campos dependientes tras editar uno, respetando los fijados.
 *
 * `valores` son los valores OBSERVADOS del territorio (antes del cambio): con ellos se
 * calibra cada relación. Un campo ausente hace que su relación se salte —el solver no
 * inventa datos.
 *
 * Reglas:
 *  1. CONOCIDOS = fijados ∪ {campo editado} ∪ los ya resueltos en esta llamada.
 *  2. Por relación afectada, el absorbente es el primero de `prioridad` que esté libre.
 *  3. Sin ningún libre: conflicto `sin_absorbente` — pero solo si la identidad se ha
 *     roto de verdad (fijar todo y editar OTRO campo no molesta a nadie).
 *  4. Propagación a punto fijo: un campo movido vuelve a disparar sus relaciones, de
 *     modo que editar la población mueve los dos per-cápita.
 *  5. Un despeje que deja algún campo de la identidad fuera de su dominio (válidos
 *     negativos, participación por encima de 1) NO se aplica: conflicto
 *     `fuera_de_dominio`. No se recorta: un tope silencioso rompería la identidad.
 */
export function resolver(
  valores: Record<CampoKey, number>,
  cambio: { campo: CampoKey; valor: number },
  fijados: CampoKey[] = [],
  /**
   * Campos cuya serie NO permite obras derivadas (Bloque 5). Despejar una identidad
   * con uno de ellos como operando sería derivar de esa serie, así que la relación
   * no se resuelve y queda un conflicto `licencia` que la interfaz enseña.
   */
  noDerivables: ReadonlySet<CampoKey> = new Set(),
): Solucion {
  const out: Record<CampoKey, number> = { ...valores };
  const derivados: Derivado[] = [];
  const conflictos: Conflicto[] = [];

  // Calibración con los valores ORIGINALES: la constante describe el dato observado,
  // no el que estamos a punto de escribir.
  const todas = relaciones();
  const constantes = new Map<string, number>();
  for (const rel of todas) {
    const k = calibrar(rel, valores);
    if (k !== null) constantes.set(rel.id, k);
  }

  out[cambio.campo] = cambio.valor;
  const conocidos = new Set<CampoKey>([...fijados, cambio.campo]);
  let frente = new Set<CampoKey>([cambio.campo]);

  for (let pasada = 0; pasada < MAX_PASADAS && frente.size > 0; pasada++) {
    const siguiente = new Set<CampoKey>();
    for (const rel of todas) {
      const k = constantes.get(rel.id);
      if (k === undefined) continue; // sin datos observados: la relación calla
      const campos = camposDe(rel);
      if (!campos.some((c) => frente.has(c))) continue;
      if (!campos.every((c) => Number.isFinite(out[c]))) continue;

      // Licencia: con un operando no derivable no hay solución posible, y se dice.
      if (campos.some((c) => noDerivables.has(c))) {
        conflictos.push({ relacion: rel.id, label: rel.label, motivo: "licencia" });
        continue;
      }

      const libres = campos.filter((c) => !conocidos.has(c));
      if (libres.length === 0) {
        // Todo fijado: solo es un problema si la edición rompió la identidad.
        if (!cumple(rel, out, k)) {
          conflictos.push({ relacion: rel.id, label: rel.label, motivo: "sin_absorbente" });
        }
        continue;
      }

      const absorbente = rel.prioridad.find((c) => libres.includes(c)) ?? libres[0];
      const nuevo = despejar(rel, absorbente, out, k);
      if (nuevo === null) {
        conflictos.push({ relacion: rel.id, label: rel.label, motivo: "indefinido" });
        continue;
      }
      // Imposible físicamente: ni se escribe ni se propaga. Se mira la identidad
      // entera y no solo el absorbente, porque una participación editada a 1,2
      // despeja unos votantes «válidos» por sí mismos pero mayores que el censo.
      if (
        nuevo !== out[absorbente] &&
        !campos.every((c) => enDominio(c, c === absorbente ? nuevo : out[c]))
      ) {
        conflictos.push({ relacion: rel.id, label: rel.label, motivo: "fuera_de_dominio" });
        continue;
      }
      // Se marca como resuelto aunque el valor no cambie: ya ha ejercido de absorbente
      // y ninguna otra relación debe moverlo en esta misma resolución.
      conocidos.add(absorbente);
      if (nuevo !== out[absorbente]) {
        // Los operandos se capturan ANTES de escribir el resultado: son los
        // valores con los que se despejó, no los del estado final.
        const operandos: Record<CampoKey, number> = {};
        for (const c of campos) if (c !== absorbente) operandos[c] = out[c];
        out[absorbente] = nuevo;
        siguiente.add(absorbente);
        derivados.push({ campo: absorbente, valor: nuevo, relacion: rel.id, operandos, k });
      }
    }
    frente = siguiente;
  }

  return { valores: out, derivados, conflictos };
}

// ── Coherencia del dato observado ────────────────────────────────────────────

export interface Incoherencia {
  relacion: string;
  label: string;
  /** Constante declarada en el catálogo. */
  esperado: number;
  /** Constante que realmente exigen los datos. */
  observado: number;
}

/**
 * Relaciones cuyos datos observados NO cuadran con el `factorEsperado` del catálogo.
 * Es un chequeo de CALIDAD DE DATO, no una precondición del solver (que calibra): sirve
 * para delatar el bug conocido de unidades (el FMI publica población en millones y PIB
 * en miles de millones bajo la misma `unidad_defecto` del indicador).
 */
export function coherencia(
  valores: Record<CampoKey, number>,
  tolRelativa = 0.01,
): Incoherencia[] {
  const out: Incoherencia[] = [];
  for (const rel of relaciones()) {
    if (rel.factorEsperado === undefined) continue;
    const k = calibrar(rel, valores);
    if (k === null) continue;
    const esperado = rel.factorEsperado;
    const escala = Math.max(Math.abs(esperado), Math.abs(k), rel.op === "suma" ? 1 : 0);
    if (Math.abs(k - esperado) / (escala || 1) > tolRelativa) {
      out.push({ relacion: rel.id, label: rel.label, esperado, observado: k });
    }
  }
  return out;
}
