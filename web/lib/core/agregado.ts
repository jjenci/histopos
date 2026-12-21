/**
 * El agregado de un conjunto de filas, visto desde el núcleo (generalización, fase 2, E8).
 *
 * Agregar unas ubicaciones en una (una CCAA desde sus provincias, la nación, un grupo, una
 * fusión, una subregión desde sus países…) son dos cosas que no se mezclan:
 * - Las COLUMNAS GENERALES de la fila (`ValoresFila`, `lib/core/fila.ts`): cada indicador con
 *   la regla de agregación que declara su dato (`indicadorAgg`, que lee el registro de
 *   `lib/core/metaDato.ts`), su procedencia, su licencia y su fuente. Las agrega
 *   `agregarValores`, aquí, sin saber de ningún dominio.
 * - El BLOQUE de cada dominio (el resultado electoral: votos, escaños, participación…). Lo
 *   compone el dominio con su `agregar` (`Dominio.agregar`, `lib/dominios/tipos.ts`), que el registro
 *   pone en el catálogo (`CatalogoMedidas.agregadores`), pero sus CIFRAS las suma el núcleo con la
 *   regla de cada medida (`agregarCifras`, aquí; fase 5, P6a3): el dominio solo dice qué cifras trae
 *   cada fila y recompone lo suyo (las razones con `mediaRecompuesta`, el orden, el ganador). Lo que
 *   cambia el escenario sobre el agregado ya compuesto (un re-reparto) es una operación aparte
 *   (`OperacionAgregado`). El
 *   núcleo no lo importa: inversión de dependencia, como el catálogo de medidas.
 *
 * `agregar()` (`lib/core/ambito.ts`) compone las dos cosas. Con un dominio apagado su bloque no
 * se agrega, y el agregado no lleva sus campos.
 */
import { acumular, acumuladorVacio, cerrar, enLaCifra, type Acumulador, type VarianteCierre } from "./agregacion";
import { claveEfectiva, expresionDefectoDe, partirClaveEfectiva } from "./claveIndicador";
import {
  EditorValores, celdaDe, celdasDeFila, claveDeRanura, conValores, numeroDe, ranuraDeClave,
  type Fila, type ValoresFila,
} from "./fila";
import type { ClaveMedida } from "./medida";
import { FUENTE_MIXTA } from "./fuentes";
import { indicadorAgg } from "./indicadores";
import { combinarFlagsDe, puedeDerivar, type FlagsLicencia } from "./licencias";
import { versionMetaDato, type IndicadorAgg } from "./metaDato";
import { bloqueado, combinarProcedencia, esReconstruido, esRepartido, type Procedencia } from "./procedencia";

// ─── Opciones ────────────────────────────────────────────────────────────────

/** Cobertura de un agregado: de qué nivel salen sus miembros y cuántos existen. */
export interface CoberturaAgregado {
  /**
   * Nivel de los miembros que se están agregando ("provincia", "municipio"…). Al
   * informarlo, el agregado sale ETIQUETADO como valor reconstruido desde ese nivel
   * (ver `lib/core/procedencia.ts`). Ausente (`undefined`) no se emite procedencia:
   * los llamantes históricos no cambian de comportamiento.
   *
   * `null` es distinto de ausente: significa «reconstruido, pero de miembros que
   * MEZCLAN niveles». Sigue emitiendo procedencia —el valor no deja de ser
   * reconstruido por ser mixto— sin afirmar un nivel que no existe.
   */
  nivelMiembros?: string | null;
  /**
   * Cuántos miembros EXISTEN en total (no solo los que traen dato), para poder decir
   * "3 de 5 provincias". Por defecto, los miembros recibidos (cobertura completa de
   * lo conocido).
   */
  nMiembrosTotal?: number;
}

/** Las opciones de un agregado: su identidad, su cobertura y qué es. */
export interface OpcionesAgregado extends CoberturaAgregado {
  id: number;
  clave: string;
  nombre: string;
  /**
   * El agregado es un CONJUNTO superpuesto (un grupo de selección: sus miembros se siguen pintando
   * cada uno con su frontera) y no una unidad territorial (una comunidad, la nación, una fusión).
   * Cada dominio decide qué cambia en su bloque (el electoral: los escaños en juego de un conjunto son
   * los repartidos, no la capacidad de sus miembros). Por defecto, una unidad.
   */
  conjunto?: boolean;
}

/**
 * Lo que un dominio pone en la fila del agregado: su bloque (los campos que añade a la fila).
 * El núcleo no lo lee; solo lo copia al agregado.
 */
export type BloqueAgregado = object;

/**
 * El agregador de un dominio: el bloque del agregado de unos miembros, o `null` si ninguno trae
 * el bloque del dominio (entonces el agregado no lleva sus campos). Puro.
 */
export type AgregadorDominio = (miembros: readonly Fila[], opts: OpcionesAgregado) => BloqueAgregado | null;

/**
 * Una OPERACIÓN que un dominio aplica a un agregado ya compuesto (generalización, fase 5, P7c): el
 * re-reparto electoral de un grupo o de una fusión «como un distrito único». La construye el dominio con
 * lo que diga el escenario (el modo del grupo y la regla de reparto) y la aplican, sin saber qué es,
 * quien compone grupos (`selectGroupAggregate`) y fusiones (`fusionarUbicaciones`): el agregado de
 * `agregar()` y sus miembros entran, y sale el agregado con el bloque del dominio cambiado (la MISMA
 * fila si no hay nada que cambiar). `conjunto`: el agregado es un conjunto superpuesto (un grupo) y no
 * una unidad territorial (ver `OpcionesAgregado.conjunto`).
 */
export interface OperacionAgregado {
  sobreAgregado<T extends Fila>(agregado: T, miembros: readonly Fila[], o: { conjunto: boolean }): T;
}

/** Una pieza que el escenario mueve de padre, con su signo: `+1` entra en el padre, `−1` sale de él. */
export type PiezaMovida = readonly [pieza: Fila, signo: number];

/**
 * Lo que un dominio pone en el BLOQUE de un padre al que el escenario le quita y le añade piezas (una
 * reasignación: Treviño de Burgos a Álava): su bloque corregido por el delta de las piezas (el
 * electoral: votos y escaños por partido, y participación), o `null` si ni el padre ni las piezas traen
 * el bloque del dominio (no se le fabrica uno vacío). Lo pide `ajustarPorReasignacion`
 * (`lib/core/reasignacion.ts`) sin saber qué es. Puro.
 */
export type AjustadorBloque = (padre: Fila, piezas: readonly PiezaMovida[]) => BloqueAgregado | null;

/**
 * La fila sin el bloque de un dominio (su identidad y sus valores generales); la MISMA fila si no lo
 * trae. Es lo que se le pasa a quien no debe contar lo del dominio dos veces (el delta de un padre cuyo
 * bloque ya ajustó el propio dominio por otra vía).
 */
export type QuitadorBloque = (fila: Fila) => Fila;

// ─── Pesos de los intensivos ─────────────────────────────────────────────────

/**
 * Claves bajo las que puede venir el PESO de un indicador ponderado, por orden.
 *
 * La expresión por defecto de un código se guarda bajo el código pelado
 * (`claveEfectiva`), así que aquí llega igual `exportaciones` pedido a secas que
 * pedido como `{normalizacion: pct_del_pib}`. Pero quien carga los pesos resuelve
 * la regla con lo que se pidió: a secas pide `pib`, con la expresión explícita
 * pide `pib#normalizacion=total`. Mirar solo la primera dejaba el peso sin
 * encontrar y la media caía a simple sin avisar.
 *
 * Exportada para `core/reasignacion.ts`: el ajuste por delta de un intensivo
 * (`ajustarPorReasignacion`) tiene que ponderar con EXACTAMENTE el mismo peso que
 * `agregarValores`, o el padre ajustado y el padre recompuesto discreparían.
 */
export function clavesDePeso(cod: string): string[] {
  // La respuesta depende de la regla y de la expresión por defecto, que salen del registro de
  // metadatos del dato: si cambia (llegan los metadatos tras una primera llamada, o se edita una
  // regla en `/admin`), lo memorizado ya no vale. Sin esto, una llamada anterior a la carga
  // dejaba el indicador «sin peso» para siempre y el agregado caía a media simple sin avisar.
  const version = versionMetaDato();
  if (version !== versionClavesDePeso) {
    CLAVES_DE_PESO.clear();
    versionClavesDePeso = version;
  }
  const memo = CLAVES_DE_PESO.get(cod);
  if (memo) return memo;
  const { codigo, dimensiones } = partirClaveEfectiva(cod);
  const reglas = [indicadorAgg(codigo, dimensiones)];
  const defecto = dimensiones ? null : expresionDefectoDe(codigo);
  if (defecto) {
    const dims = Object.fromEntries(
      Object.entries(defecto).filter((par): par is [string, string] => par[1] !== null),
    );
    reglas.push(indicadorAgg(codigo, dims));
  }
  const claves = reglas.flatMap((a) =>
    a.modo === "media_ponderada" ? [claveEfectiva(a.peso, a.pesoDim)] : [],
  );
  const unicas = [...new Set(claves)];
  CLAVES_DE_PESO.set(cod, unicas);
  return unicas;
}

/**
 * Se pregunta por miembro y por indicador, y la respuesta solo depende de la clave y del
 * registro de metadatos: vale mientras `versionMetaDato()` sea `versionClavesDePeso`.
 */
const CLAVES_DE_PESO = new Map<string, string[]>();
let versionClavesDePeso = -1;

/** `clavesDePeso` como claves de celda (`claveDeRanura`), con la misma memoria. */
export function clavesDePesoEnFila(cod: string): ClaveMedida[] {
  const ranuras = clavesDePeso(cod);
  let enFila = EN_FILA.get(ranuras);
  if (!enFila) EN_FILA.set(ranuras, (enFila = ranuras.map(claveDeRanura)));
  return enFila;
}
const EN_FILA = new WeakMap<string[], ClaveMedida[]>();

// ─── Columnas generales ──────────────────────────────────────────────────────

/**
 * Cómo cierra el cliente (tabla de la cabecera de `lib/core/agregacion.ts`, fila 6): un valor
 * que no es un número finito entra igual en las sumas y la cifra sale tal cual. Hoy no llegan
 * (JSON no los lleva, la BD no tiene y las ediciones se filtran); se conserva lo de siempre.
 */
const VARIANTE_CLIENTE: VarianteCierre = { noFinitos: true };

/** Lo acumulado de una clave y la regla con la que se cierra. */
interface Acumulado {
  acc: Acumulador;
  agg: IndicadorAgg;
}

/**
 * Agrega las celdas de unas filas (`ValoresFila.valores`): lo que el agregado lleva de todos sus
 * miembros, sea cual sea el dominio que se mire. Cada celda de indicador (`ranuraDeClave`):
 * - su valor, según la regla de su dato (`indicadorAgg`): los EXTENSIVOS se suman; los
 *   INTENSIVOS —per cápita, tasas, índices— se promedian ponderando por su peso (población):
 *   Σ(valor·peso)/Σpeso, y si a un miembro le falta el peso, caen a media simple; los
 *   `no_agregable` se omiten;
 * - su licencia: agregar ES una obra derivada. Lo que la licencia de algún miembro no deja
 *   derivar se omite y su origen dice por qué; la licencia del agregado combina las de sus
 *   miembros;
 * - su fuente: la de sus miembros con valor si todos vienen de la misma, y `FUENTE_MIXTA` si no;
 * - su origen: con `nivelMiembros`, cada valor es reconstruido desde ese nivel, con su cobertura
 *   («N de M», y por peso en los ponderados).
 *
 * Lo que publica cada fuente (`Celda.porFuente`) y la marca `reasignacion` no se agregan: son de
 * la observación de cada ubicación. `universo`: los miembros sobre los que se mide la COBERTURA
 * por peso cuando `miembros` es solo un subconjunto de ellos (`agregadoConjunto`).
 *
 * Bit a bit lo de antes de la fase 4 (D6c), cuando cada campo era una columna plana: las mismas
 * sumas en el mismo orden (miembro a miembro, y en cada uno sus celdas con valor en su orden) y
 * las celdas con valor del agregado en el mismo orden (las sumas y luego las medias, cada grupo
 * en el orden en que aparecen).
 */
export function agregarValores(
  miembros: readonly Fila[],
  opts: CoberturaAgregado,
  universo: readonly Fila[] = miembros,
): ValoresFila {
  // Celdas (población, PIB, renta…) enriquecidas en los miembros. Solo aparecen si algún miembro
  // ya las trae (los paneles de ámbito y el Inspector enriquecen ANTES de agregar). Cada clave se
  // acumula y se cierra con la regla única (`lib/core/agregacion.ts`).
  const acumulados = new Map<ClaveMedida, Acumulado>();
  const pesoTotal = new Map<ClaveMedida, number>();               // Σ peso sobre TODOS los miembros

  // Licencia (Bloque 5): una celda cuya serie no permite derivadas en ALGÚN miembro se omite
  // entera —como `no_agregable`— y su origen dice por qué; sin `licencia` = permisiva. La del
  // agregado es la combinación de las de sus miembros (basta un SA para quedar marcado).
  const licPorCodigo = new Map<ClaveMedida, FlagsLicencia[]>();
  const bloqueadosPorLicencia = new Map<ClaveMedida, string | null>(); // clave → fuente (si consta)
  for (const it of miembros) {
    for (const [cod, celda] of celdasDeFila(it)) {
      const lic = celda.licencia;
      if (lic === undefined || ranuraDeClave(cod) === null) continue;
      (licPorCodigo.get(cod) ?? licPorCodigo.set(cod, []).get(cod)!).push(lic);
      if (!puedeDerivar(lic) && !bloqueadosPorLicencia.has(cod)) {
        bloqueadosPorLicencia.set(cod, null);
      }
    }
  }

  for (const it of universo) {
    // Σ de cada posible peso sobre todos los miembros (tengan o no el indicador
    // ponderado): es el denominador de la COBERTURA, no el de la media.
    for (const [cod, celda] of celdasDeFila(it)) {
      if (typeof celda.v !== "number" || ranuraDeClave(cod) === null) continue;
      pesoTotal.set(cod, (pesoTotal.get(cod) ?? 0) + celda.v);
    }
  }

  for (const it of miembros) {
    for (const [cod, celda] of celdasDeFila(it)) {
      const val = celda.v;
      const ranura = ranuraDeClave(cod);
      if (typeof val !== "number" || ranura === null) continue;
      // La ranura puede ser un código pelado o llevar su expresión
      // (`pib#normalizacion=per_capita`): la regla depende de las dos cosas.
      const agg = indicadorAgg(...Object.values(partirClaveEfectiva(ranura)) as [string, null]);
      // Número índice y demás magnitudes sin sentido al combinarse: se OMITEN del
      // agregado en vez de emitir una cifra inventada. Y lo que la licencia no deja
      // derivar, igual.
      if (agg.modo === "no_agregable" || bloqueadosPorLicencia.has(cod)) continue;
      // El peso con el que entra el miembro: solo en una media ponderada.
      let peso: number | null = null;
      if (agg.modo === "media_ponderada") {
        const clavePeso = clavesDePesoEnFila(ranura).find((k) => numeroDe(it, k) != null);
        const pesoMiembro = clavePeso === undefined ? null : numeroDe(it, clavePeso)!;
        // Un miembro que es a su vez un agregado trae el peso de TODOS sus hijos, pero
        // su media sale solo de los que tenían el valor. Lo que aporta es el peso
        // cubierto: si no, una provincia con renta en el 1 % de su población arrastra
        // la media de la CCAA con el 100 %, y esa cobertura se pierde al subir.
        const proc = celda.origen;
        // Un miembro REPARTIDO (143) solo describe la fracción `cobertura` de su
        // territorio: cuenta igual que la cobertura ponderada de un reconstruido.
        const cubre = esRepartido(proc)
          ? proc.cobertura
          : esReconstruido(proc) ? (proc.coberturaPeso ?? 1) : 1;
        peso = pesoMiembro == null ? null : pesoMiembro * cubre;
      }
      let a = acumulados.get(cod);
      if (!a) acumulados.set(cod, (a = { acc: acumuladorVacio(), agg }));
      acumular(a.acc, val, peso, VARIANTE_CLIENTE);
    }
  }

  // Las sumas primero y luego las medias, cada grupo en el orden en que aparecen: es el orden de
  // las celdas con valor del agregado de siempre.
  const valores = new Map<ClaveMedida, number>();
  for (const modo of ["suma", "media_ponderada"] as const) {
    for (const [cod, { acc, agg }] of acumulados) {
      if (agg.modo !== modo) continue;
      const v = cerrar(acc, agg, VARIANTE_CLIENTE);
      if (v !== null) valores.set(cod, v);
    }
  }

  const out = new EditorValores(undefined);
  const total = Math.max(opts.nMiembrosTotal ?? miembros.length, miembros.length);
  for (const [cod, v] of valores) {
    // Con varias fuentes para un dato: el agregado dice de cuál sale si todos sus
    // miembros con valor vienen de la misma, y `FUENTE_MIXTA` («varias fuentes») si no.
    // Solo cuentan los miembros marcados: un valor editado a mano no es de ninguna.
    const ids = new Set<string>();
    for (const it of miembros) {
      const celda = celdaDe(it, cod);
      const id = celda !== null && celda.v != null ? celda.fuente : undefined;
      if (id) ids.add(id);
    }
    // Origen de cada valor del agregado: por construcción es un valor RECONSTRUIDO respecto al
    // nivel del agregado (sale de sus miembros, no de una observación propia). Un
    // `enriquecerConIndicadores` posterior con el dato directo de esta ubicación lo pisará —valor
    // y origen— y volverá a "observado", que es la regla «el dato directo gana».
    let origen: Procedencia | undefined;
    if (opts.nivelMiembros !== undefined) {
      const ranura = ranuraDeClave(cod)!;
      const { codigo, dimensiones } = partirClaveEfectiva(ranura);
      const agg = indicadorAgg(codigo, dimensiones);
      const den =
        agg.modo === "media_ponderada"
          ? (clavesDePesoEnFila(ranura).map((k) => pesoTotal.get(k) ?? 0).find((t) => t > 0) ?? 0)
          : 0;
      const a = acumulados.get(cod)!;
      const cubierto = a.acc.wden;
      origen = combinarProcedencia({
        nivelMiembros: opts.nivelMiembros,
        // Con media ponderada solo entran los miembros que traen peso: uno con valor
        // y sin peso queda FUERA de la cifra, así que no puede contar como cubierto
        // (antes salía «2 de 2» con la media hecha de uno solo).
        nHijos: enLaCifra(a.acc, a.agg, VARIANTE_CLIENTE),
        nHijosTotal: total,
        ...(den > 0 && cubierto > 0 ? { coberturaPeso: Math.min(cubierto / den, 1) } : {}),
      });
    }
    out.poner(cod, {
      v,
      ...(origen !== undefined ? { origen } : {}),
      ...(ids.size > 0 ? { fuente: ids.size === 1 ? [...ids][0]! : FUENTE_MIXTA } : {}),
    });
  }
  // El hueco por licencia se explica SIEMPRE, se haya pedido procedencia o no: un
  // silencio aquí es justo lo que el Bloque 5 viene a evitar.
  for (const [cod, fuente] of bloqueadosPorLicencia) out.cambiar(cod, { origen: bloqueado({ fuente }) });
  for (const [cod, lista] of licPorCodigo) {
    const lic = combinarFlagsDe(lista);
    if (lic) out.cambiar(cod, { licencia: lic });
  }

  return conValores({}, out.valores());
}

/**
 * `it` sobre su agregado `agg` (una CCAA sobre la suma de sus provincias, en el Inspector): el
 * dato propio, y su origen, pisan al agregado; la fuente, la licencia y lo que publica cada fuente
 * son los de `it`. Los valores, primero los del agregado en su orden y luego los propios que el
 * agregado no tenga: es, celda a celda, lo que hacían las columnas planas antes de la fase 4 (D6c).
 */
export function conAgregadoDeFondo<T extends Fila>(it: T, agg: Fila): T {
  const editor = new EditorValores(undefined);
  const poner = (clave: ClaveMedida) => {
    const a = celdaDe(agg, clave);
    const i = celdaDe(it, clave);
    editor.poner(clave, {
      v: i !== null && i.v !== null ? i.v : (a?.v ?? null),
      origen: i?.origen ?? a?.origen,
      fuente: i?.fuente,
      licencia: i?.licencia,
      porFuente: i?.porFuente,
    });
  };
  for (const [clave, c] of celdasDeFila(agg)) if (c.v !== null) poner(clave);
  for (const [clave, c] of celdasDeFila(it)) if (c.v !== null && editor.celda(clave) === undefined) poner(clave);
  for (const [clave] of celdasDeFila(it)) if (editor.celda(clave) === undefined) poner(clave);
  for (const [clave] of celdasDeFila(agg)) if (editor.celda(clave) === undefined) poner(clave);
  return conValores(it, editor.valores());
}

// ─── Las cifras de un bloque de dominio, con la regla de cada medida ─────────

/**
 * Agrega las CIFRAS de unos miembros (fase 5, P6a3): cada miembro da las suyas (clave → número; la
 * clave la pone quien llama: una medida y, si se abre por un eje, su valor) y cada clave se acumula y
 * se cierra con la regla de su medida (`regla(clave)`), con la regla única de `lib/core/agregacion.ts`,
 * la misma de las celdas de cualquier indicador (`agregarValores`) y del servidor:
 *  - `suma`: Σ de los miembros que la traen, miembro a miembro en su orden;
 *  - `media_ponderada`: Σ(valor·peso)/Σpeso con el peso que dé `pesoDe(clave)`, leído en la misma
 *    fila del miembro (si no tiene, la media simple, como en `cerrar`);
 *  - `no_agregable`: no sale (los votos de una jurisdicción de voto limitado, que no se suman).
 * Una clave sale si algún miembro la trae y la regla da cifra. El orden de las claves del resultado es
 * el de su primera aparición. Es lo que suma el BLOQUE de un dominio (el resultado electoral): quien la
 * llama recompone luego lo suyo (las razones con `mediaRecompuesta`, el ganador…).
 */
export function agregarCifras<K>(
  miembros: readonly ReadonlyMap<K, number>[],
  regla: (clave: K) => Pick<IndicadorAgg, "modo">,
  pesoDe?: (clave: K) => K | undefined,
): Map<K, number> {
  const acumulados = new Map<K, Acumulado>();
  for (const m of miembros) {
    for (const [clave, v] of m) {
      let a = acumulados.get(clave);
      if (!a) {
        const agg = regla(clave) as IndicadorAgg;
        acumulados.set(clave, (a = { acc: acumuladorVacio(), agg }));
      }
      if (a.agg.modo === "no_agregable") continue;
      const clavePeso = a.agg.modo === "media_ponderada" ? pesoDe?.(clave) : undefined;
      acumular(a.acc, v, clavePeso === undefined ? null : (m.get(clavePeso) ?? null), VARIANTE_CLIENTE);
    }
  }
  const out = new Map<K, number>();
  for (const [clave, { acc, agg }] of acumulados) {
    const v = cerrar(acc, agg, VARIANTE_CLIENTE);
    if (v !== null) out.set(clave, v);
  }
  return out;
}

/**
 * Una media ponderada cuyo numerador ya está sumado: la RAZÓN de dos medidas que se suman (la
 * participación, votantes/censo; el porcentaje de un partido, sus votos/los válidos). La media
 * ponderada de las razones de los miembros con su denominador de peso es exactamente Σnumerador/Σpeso:
 * se cierra así, con `cerrar` (la regla única), y no promediando las razones, que daría la misma cifra
 * con otro redondeo. Sin peso, 0.
 */
export function mediaRecompuesta(numerador: number, peso: number): number {
  const acc: Acumulador = { ...acumuladorVacio(), wnum: numerador, wden: peso, scnt: 1 };
  return cerrar(acc, { modo: "media_ponderada" }, VARIANTE_CLIENTE) ?? 0;
}

// ─── Fórmulas sobre un agregado: operandos sobre los MISMOS miembros ──────────

/**
 * `agregarValores` agrega cada ranura de una fórmula por separado (`core/formula.ts`).
 * Con cobertura parcial eso mezcla conjuntos distintos: si A trae PIB 100 y
 * población 10 y B solo población 10, Σ PIB / Σ población da 100 / 20 = 5, cuando
 * el único miembro que permite calcular el per cápita dice 10.
 *
 * Regla: los operandos de una fórmula se agregan SOLO sobre los miembros que traen
 * todos sus operandos, y la procedencia (cobertura, «1 de 2 provincias») y la
 * fuente de cada operando salen de ese mismo conjunto. Si ningún miembro los trae
 * todos, la fórmula no tiene valor en el agregado.
 *
 * El agregado no sabe qué fórmulas hay (dos pueden compartir ranura), así que
 * guarda bajo un símbolo sus miembros y con qué se agregó (`recordarBaseRanuras`, lo
 * llama `agregar()`). La clave de símbolo sobrevive a las copias con spread
 * (enriquecer, editar) y no sale en JSON.
 */
const BASE_RANURAS = Symbol("baseRanuras");

interface BaseRanuras {
  miembros: readonly Fila[];
  universo: readonly Fila[];
  opts: CoberturaAgregado;
  /** Valor y procedencia de cada ranura tal como los dejó el agregado. */
  valores: Record<string, number>;
  procedencias: Record<string, Procedencia | undefined>;
}

type ConBase = Fila & { [BASE_RANURAS]?: BaseRanuras };

/** Separador de ranura de `core/formula.ts` (no se importa: formula depende de aquí). */
const SEP_RANURA = "~";

/** Guarda en el agregado sus miembros y con qué se agregó, si trae ranuras de fórmula. */
export function recordarBaseRanuras(
  agregado: Fila,
  miembros: readonly Fila[],
  opts: CoberturaAgregado,
  universo: readonly Fila[],
): void {
  let valores: Record<ClaveMedida, number> | undefined;
  const procedencias: Record<ClaveMedida, Procedencia | undefined> = {};
  for (const [cod, celda] of celdasDeFila(agregado)) {
    if (typeof celda.v !== "number" || !cod.includes(SEP_RANURA)) continue;
    (valores ??= {})[cod] = celda.v;
    procedencias[cod] = celda.origen;
  }
  if (valores) (agregado as ConBase)[BASE_RANURAS] = { miembros, universo, opts, valores, procedencias };
}

/** ¿Es la fila un agregado con ranuras de fórmula que se pueden recomponer juntas? */
export function tieneRanurasAgregadas(item: Fila): boolean {
  return (item as ConBase)[BASE_RANURAS] !== undefined;
}

const MEMO_CONJUNTO = new WeakMap<Fila, Map<string, Fila>>();

/**
 * El agregado visto por una fórmula cuyas ranuras son `claves` (claves de celda): esas celdas
 * recompuestas solo con los miembros que las traen TODAS (ver arriba). Devuelve la propia fila si
 * no es un agregado, si hay una sola ranura (nada que emparejar) o si alguna ranura ya no es la
 * que salió del agregado —el dato directo de la ubicación o una edición del escenario la han
 * pisado—: entonces manda ese valor. De cada celda recompuesta se toman del subconjunto su valor,
 * su origen, su fuente y su licencia; lo que publica cada fuente se queda como estaba.
 */
export function agregadoConjunto<T extends Fila>(item: T, claves: readonly ClaveMedida[]): T {
  const base = (item as ConBase)[BASE_RANURAS];
  if (!base || claves.length < 2) return item;
  const intactas = claves.every(
    (c) => numeroDe(item, c) === base.valores[c] && celdaDe(item, c)?.origen === base.procedencias[c],
  );
  if (!intactas) return item;

  const clave = [...claves].sort().join("\u0000");
  const memo = MEMO_CONJUNTO.get(item);
  const hecho = memo?.get(clave);
  if (hecho) return hecho as T;

  // Un miembro que es a su vez un agregado entra con SU conjunto: «tener todos los
  // operandos» se decide abajo, no con sus sumas sueltas.
  const completos = base.miembros
    .map((m) => agregadoConjunto(m, claves))
    .filter((m) => claves.every((c) => Number.isFinite(numeroDe(m, c))));
  const total = Math.max(base.opts.nMiembrosTotal ?? base.miembros.length, base.miembros.length);
  const sub = completos.length > 0
    ? agregarValores(completos, { ...base.opts, nMiembrosTotal: total }, base.universo)
    : null;
  const subFila: Fila | null = sub ? { id: item.id, clave: item.clave, nombre: item.nombre, ...sub } : null;

  const editor = EditorValores.de(item);
  for (const c of claves) {
    const de = subFila ? celdaDe(subFila, c) : null;
    const propia = editor.celda(c);
    editor.poner(c, {
      ...propia,
      v: typeof de?.v === "number" ? de.v : null,
      origen: de?.origen,
      fuente: de?.fuente,
      licencia: de?.licencia,
    });
  }
  const sinBase: T = { ...item };
  // Sin la base: esta fila ya es la vista conjunta, no se vuelve a recomponer.
  delete (sinBase as ConBase)[BASE_RANURAS];
  const res = conValores(sinBase, editor.valores());
  (memo ?? MEMO_CONJUNTO.set(item, new Map()).get(item)!).set(clave, res);
  return res;
}
