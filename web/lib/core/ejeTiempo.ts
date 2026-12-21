/**
 * EL eje del tiempo. Uno solo, para todo.
 *
 * ── Qué había ────────────────────────────────────────────────────────────────
 * Dos cintas que se relevaban según lo que se mirase —una de elecciones, que saltaba
 * de convocatoria en convocatoria, y otra de años, hecha con los periodos del
 * indicador activo— y tres listas de periodos calculadas cada una a su manera (la
 * cinta, el chip «Tiempo» y el Gestor). El tiempo era una propiedad de la FUENTE:
 * cambiar de dato cambiaba el eje, y cambiar de dataset borraba el año.
 *
 * ── Qué hay ──────────────────────────────────────────────────────────────────
 * Un eje de AÑOS, continuo, que no pregunta de dónde sale el dato. Sobre él van
 * las MARCAS de lo que existe en cada año, cada una con su ORIGEN: la medida (qué
 * fuentes tienen dato del indicador) o un dominio (las elecciones que declara el
 * electoral por `Dominio.marcasTiempo`), y aparte de qué años hay lindes históricas.
 * El núcleo no sabe qué es una elección: sin modos (fase 4, D10), lo que se mira
 * decide qué marcas cuentan (`LecturaMarcas`) y, si su dominio lleva el cursor,
 * sus reglas (`CursorDominio`). El usuario elige un año y cada cosa se adapta a él:
 *
 *   · el dato lo sirve la fuente que lo tenga ese año (`resolucionFuente.ts`);
 *   · lo de un dominio, lo que diga él (el electoral: las últimas elecciones
 *     celebradas hasta entonces — las que estaban en vigor ese año);
 *   · el mapa histórico es el de ese año.
 *
 * Un año sin nada se puede seleccionar igual: se ve atenuado y el mapa dice que no
 * hay dato, que es una respuesta y no un error.
 *
 * ── Continuo, pero no dos milenios de vacío ──────────────────────────────────
 * Maddison empieza en el año 1 y el mapa histórico va por siglos hasta 1500. Un eje
 * año a año desde ahí serían dos mil marcas vacías para llegar a las que importan.
 * El eje es continuo desde el primer año a partir del cual las marcas ya no se
 * separan más de `HUECO_MAX`; antes de eso solo están los años que tienen algo, y
 * cada salto se señala (`salto`). La cinta coloca por ÍNDICE, así que los dos tramos
 * conviven sin cambiar la aritmética.
 *
 * Todo puro: lo que queda en `Timeline.tsx` es colocar píxeles.
 */

import type { IndicadorCobertura, IndicadorDisponible } from "@/lib/types";
import { contiene, separarDimensiones, type Dimensiones } from "./claveIndicador";
import { anioDeAsOf, asOfDeAnio } from "./asOf";
import { anioMasCercano, EJE_HIST_RESERVA } from "./historico";
import { enRangos } from "./resolucionFuente";
import { anioDeEtiqueta } from "./etiquetaPeriodo";
import type { IdDominio } from "./medida";

/** Hueco máximo (en años) entre dos marcas para que el eje siga año a año. */
export const HUECO_MAX = 25;

/** Lo que una edición cubre de la celda activa del indicador. */
export interface CoberturaFuente {
  sourceId: string;
  dataset: string;
  estado: IndicadorCobertura["estado"];
  /** Tramos `[desde, hasta]` de años con dato. */
  rangos: [number, number][];
  /** Puesto según la política del servidor (0 = la de defecto). */
  orden: number;
}

/**
 * ¿Una expresión del catálogo es la que el servidor serviría para estas dimensiones?
 * Espejo de `condDimensiones` (`lib/queries.ts`): contención, los ejes cuya ausencia
 * es un valor, y el defecto del indicador para los ejes que no se nombran.
 */
export function expresionCasa(
  deLaSerie: Dimensiones,
  pedidas: Dimensiones | null | undefined,
  defecto: Readonly<Record<string, string | null>> | null | undefined,
): boolean {
  const { contiene: cont, ausentes } = separarDimensiones(pedidas);
  if (!contiene(deLaSerie, cont)) return false;
  if (ausentes.some((eje) => eje in deLaSerie)) return false;
  const nombradas = pedidas ?? {};
  return Object.entries(defecto ?? {}).every(
    ([k, v]) => k in nombradas || (v === null ? !(k in deLaSerie) : deLaSerie[k] === v),
  );
}

/** Une tramos solapados o contiguos. */
export function unirRangos(rangos: [number, number][]): [number, number][] {
  const orden = [...rangos].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [d, h] of orden) {
    const ultimo = out[out.length - 1];
    if (ultimo && d <= ultimo[1] + 1) ultimo[1] = Math.max(ultimo[1], h);
    else out.push([d, h]);
  }
  return out;
}

/**
 * La cobertura de la celda ACTIVA de un indicador: qué años tiene cada edición para
 * el nivel, la variante y la expresión que se están mirando. Una entrada por
 * edición, en el orden de la política.
 *
 * Es la ÚNICA función que decide «qué periodos tiene este dato»: la cinta, el chip
 * «Tiempo» y el Gestor leían cada uno su lista del catálogo (una con la primera
 * variante, otra con la elegida, una con reserva al nivel país y otra sin ella) y
 * no coincidían.
 *
 * Si el nivel que se mira no publica el dato se devuelve la cobertura de los demás
 * niveles DE LA ESCALERA DE LA VISTA (`celda.escalera`): es lo que hay para reconstruir
 * (autocompletado) o lo que la Serie del mundo recorre, y un eje con esos años es mejor
 * que ningún eje. Un nivel de la ficha que no es de la escalera (uno que no es un
 * peldaño territorial de lo que se mira: sus años no se pueden reconstruir aquí) no
 * alarga la cinta (fase 4, D13a). Si ningún nivel de la escalera publica el dato, la
 * reserva queda vacía y la cinta no tiene años de él: es lo que hay, y el mapa dirá que
 * no hay dato. Sin escalera conocida (`escalera: null`: aún no ha llegado o falló la
 * respuesta del mundo o la jerarquía) la reserva es la de antes, la de todos los niveles
 * de la ficha: una escalera a medias quitaría años legítimos. Es un modo degradado: con el
 * mundo caído, un nivel ajeno a toda escalera alarga la cinta.
 */
export function coberturaDe(
  ficha: IndicadorDisponible | null | undefined,
  celda: {
    nivel: string;
    /**
     * Los niveles del dato de la escalera de la vista (`escaleraDeLaVista`,
     * `lib/query/useIndicadorData.ts`): de los que sale la reserva. Obligatoria, para que
     * cada llamante diga lo que tiene: la escalera entera, o `null` = no se sabe (sin
     * filtro, la reserva de siempre). Una lista vacía NO es «no se sabe»: no deja reserva.
     */
    escalera: readonly string[] | null;
    variante?: Record<string, string> | null;
    dimensiones?: Dimensiones | null;
  },
): CoberturaFuente[] {
  const filas = ficha?.cobertura ?? [];
  if (!ficha || filas.length === 0) return [];
  // La variante es metadata CRUDA de cada proveedor: el INE publica la población con
  // `{Sexo: "Total", …}` y Eurostat sin metadata. Exigir la misma clave dejaría fuera
  // a una de las dos. Se hace lo que hace el servidor (`fs.metadata @> variante`): sin
  // variante elegida casan todas, y con ella las series que la contienen.
  const pedida = celda.variante && Object.keys(celda.variante).length > 0 ? celda.variante : null;
  const casaVariante = (clave: string): boolean => {
    if (!pedida) return true;
    try {
      return contiene(JSON.parse(clave) as Dimensiones, pedida);
    } catch {
      return false;
    }
  };
  const expresiones = new Set(
    ficha.expresiones
      .filter((e) => expresionCasa(e.dimensiones, celda.dimensiones, ficha.expresionDefecto))
      .map((e) => e.clave),
  );
  const deLaCelda = filas.filter(
    (f) =>
      casaVariante(f.variante) &&
      // Sin expresiones en la ficha (catálogo viejo o indicador sin dimensiones) no
      // hay nada que recortar.
      (ficha.expresiones.length === 0 || expresiones.has(f.expresion)),
  );
  const delNivel = deLaCelda.filter((f) => f.nivel === celda.nivel);
  const escalera = celda.escalera === null ? null : new Set(celda.escalera);
  const base =
    delNivel.length > 0 ? delNivel : escalera === null ? deLaCelda : deLaCelda.filter((f) => escalera.has(f.nivel));

  const porFuente = new Map<string, CoberturaFuente>();
  for (const f of base) {
    const previa = porFuente.get(f.sourceId);
    if (previa) {
      previa.rangos = unirRangos([...previa.rangos, ...f.rangos]);
      previa.orden = Math.min(previa.orden, f.orden);
    } else {
      porFuente.set(f.sourceId, {
        sourceId: f.sourceId, dataset: f.dataset, estado: f.estado,
        rangos: unirRangos(f.rangos), orden: f.orden,
      });
    }
  }
  return [...porFuente.values()].sort(
    (a, b) => a.orden - b.orden || a.sourceId.localeCompare(b.sourceId),
  );
}

/** Todos los años con dato de alguna fuente, ordenados. */
export function aniosDeCobertura(cobertura: readonly CoberturaFuente[]): number[] {
  const anios = new Set<number>();
  for (const c of cobertura) for (const [d, h] of c.rangos) for (let a = d; a <= h; a++) anios.add(a);
  return [...anios].sort((a, b) => a - b);
}

/**
 * Los datasets con dato en un año, en orden: el primero es el que se serviría. Una
 * entrada por dataset (dos ediciones del mismo informe no son dos fuentes).
 */
export function fuentesDeAnio(cobertura: readonly CoberturaFuente[], anio: number): string[] {
  const out: string[] = [];
  for (const c of cobertura) {
    if (enRangos(c.rangos, anio) && !out.includes(c.dataset)) out.push(c.dataset);
  }
  return out;
}

// ── Las marcas ───────────────────────────────────────────────────────────────
//
// Cada año del eje dice QUÉ tiene con una lista de marcas, todas con la misma forma. El núcleo no
// sabe de qué es cada una más allá de su origen: la medida que se sirve (su cobertura, del
// catálogo), el año a secas sin medida, o un dominio (lo que declara por `Dominio.marcasTiempo`,
// `lib/dominios/tipos.ts`; el electoral, sus convocatorias). Qué es una marca, a dónde salta la
// flecha y qué año enseña el cursor se calculan sobre ellas (fase 4, D10: antes eran dos modos,
// «elecciones» y «periodos», escritos aquí).

/** El origen de las marcas de la medida que se sirve: una por dataset con dato ese año. */
export const ORIGEN_MEDIDA = "medida";

/**
 * El origen de las marcas del año a secas, sin medida (el mapa político, la lente «Gobierno»): los
 * años con mandatos que pintar, de 1900 —el corte de la medición de la tarea 08— a hoy. Son del
 * núcleo porque marcan igual con el mapa político, que no es de ningún dominio.
 */
export const ORIGEN_ANIO = "anio";

/** De dónde sale una marca: la medida servida, el año a secas o un dominio (su id). */
export type OrigenMarca = typeof ORIGEN_MEDIDA | typeof ORIGEN_ANIO | IdDominio;

/** Algo que hay en un año del eje. */
export interface MarcaTiempo {
  origen: OrigenMarca;
  /** Qué es: el código de la medida, o lo del dominio (una elección: su id). */
  clave: string;
  /** La edición con dato de la medida ese año. Las de un año van en el orden en que se servirían. */
  dataset?: string;
  /**
   * Acompaña sin ser marca: se pinta con las del dominio, pero ni alarga el eje ni es destino de
   * ⏮ ⏭ (las hermanas de una elección: el Senado junto al Congreso del mismo día).
   */
  acompana?: boolean;
}

/** Las marcas que aporta un dominio (`Dominio.marcasTiempo`), por año. */
export interface MarcasDominio {
  dominio: IdDominio;
  /**
   * Sus marcas, en el orden en que se pintan (el de las fechas). Las que no acompañan alargan el
   * eje aunque no se mire lo suyo: el rango de la cinta no cambia al cambiar de dato.
   */
  marcas: readonly (Omit<MarcaTiempo, "origen" | "dataset"> & { anio: number })[];
  /**
   * Cada marca vale hasta la siguiente (una elección está en vigor hasta la próxima): mirando lo
   * suyo, un año sin marca propia no está vacío si hay una antes. Sin esto, un año sin marca está
   * vacío (lo atenúa la cinta).
   */
  vigentesHastaLaSiguiente?: boolean;
}

/** Una marca del eje: un año y lo que existe en él. */
export interface TickEje {
  anio: number;
  /**
   * Lo que hay ese año, en este orden: las ediciones de la medida servida (la primera es la que se
   * serviría), el año a secas y, dominio a dominio, sus marcas (las que acompañan, al final).
   */
  marcas: MarcaTiempo[];
  /** Hay lindes del mapa con fecha de ese año (la cartografía, no una medida ni un dominio). */
  historico: boolean;
  /** Entre la marca anterior y esta hay años que el eje no enseña. */
  salto: boolean;
}

export interface EjeTiempo {
  ticks: TickEje[];
  /** Los años del eje, en el orden de `ticks`. */
  anios: number[];
  /** Primer año del tramo continuo (año a año). */
  inicioContinuo: number;
}

/** Los datasets con dato de la medida servida en un tick; el primero es el que se serviría. */
export function fuentesDelTick(tick: Pick<TickEje, "marcas"> | null | undefined): string[] {
  const out: string[] = [];
  for (const m of tick?.marcas ?? []) if (m.origen === ORIGEN_MEDIDA && m.dataset !== undefined) out.push(m.dataset);
  return out;
}

/** Las marcas de un origen en un tick (las de un dominio, para pintarlas). */
export function marcasDe(tick: Pick<TickEje, "marcas">, origen: OrigenMarca): MarcaTiempo[] {
  return tick.marcas.filter((m) => m.origen === origen);
}

/**
 * Construye el eje. Su rango es la unión de todo lo que tiene fecha —cobertura de la medida, las
 * marcas de los dominios, lindes históricas si están activas— más el año en curso, de modo que no
 * cambia al cambiar de fuente: cambian las marcas.
 */
export function construirEje(entrada: {
  /** Cobertura de la medida servida, ya con la preferencia del usuario por delante. */
  cobertura: readonly CoberturaFuente[];
  /** La clave de la medida servida (la de sus marcas). */
  medida?: string | null;
  /** Las marcas de cada dominio que las declara. */
  dominios?: readonly MarcasDominio[];
  aniosHist: readonly number[];
  historicoActivo: boolean;
  anioActual: number;
  /**
   * El año en el que está el cursor, si se sabe. Entra en el eje aunque no tenga
   * nada: un enlace a 1700 de un dato que empieza en 1800 tiene que enseñar el cursor
   * EN 1700 diciendo «sin dato», no arrimarlo a 1800 y decirlo de un año que sí lo
   * tiene.
   */
  anioCursor?: number | null;
  /** Los años del año a secas (`ORIGEN_ANIO`): sin medida, los de la lente «Gobierno». */
  aniosExtra?: readonly number[];
}): EjeTiempo {
  const { cobertura, historicoActivo, anioActual } = entrada;
  const medida = entrada.medida ?? "";
  const extra = new Set(entrada.aniosExtra ?? []);
  const aniosHist = historicoActivo
    ? (entrada.aniosHist.length > 0 ? entrada.aniosHist : EJE_HIST_RESERVA)
    : [];
  const conDato = aniosDeCobertura(cobertura);
  // Las marcas de los dominios por año: primero las que son marca y después las que acompañan,
  // cada grupo en el orden en que las da el dominio.
  const deDominios = new Map<number, MarcaTiempo[]>();
  const alargan: number[] = [];
  for (const d of entrada.dominios ?? []) {
    for (const acompanan of [false, true]) {
      for (const m of d.marcas) {
        if (!!m.acompana !== acompanan || Number.isNaN(m.anio)) continue;
        if (!acompanan) alargan.push(m.anio);
        const marca: MarcaTiempo = { origen: d.dominio, clave: m.clave, ...(acompanan ? { acompana: true } : {}) };
        deDominios.set(m.anio, [...(deDominios.get(m.anio) ?? []), marca]);
      }
    }
  }
  const hist = new Set(aniosHist);

  const marcas = [
    ...new Set(
      [...conDato, ...alargan, ...aniosHist, ...extra, anioActual, entrada.anioCursor ?? anioActual]
        .filter(Number.isFinite),
    ),
  ].sort((a, b) => a - b);

  // El tramo continuo: hacia atrás desde el final mientras las marcas no se separen.
  let i = marcas.length - 1;
  while (i > 0 && marcas[i] - marcas[i - 1] <= HUECO_MAX) i--;
  const inicioContinuo = marcas[i];
  const fin = marcas[marcas.length - 1];

  const anios = [
    ...marcas.slice(0, i),
    ...Array.from({ length: fin - inicioContinuo + 1 }, (_, k) => inicioContinuo + k),
  ];
  const ticks = anios.map((anio, k): TickEje => ({
    anio,
    marcas: [
      ...fuentesDeAnio(cobertura, anio).map((dataset): MarcaTiempo => ({ origen: ORIGEN_MEDIDA, clave: medida, dataset })),
      ...(extra.has(anio) ? [{ origen: ORIGEN_ANIO, clave: String(anio) }] : []),
      ...(deDominios.get(anio) ?? []),
    ],
    historico: hist.has(anio),
    salto: k > 0 && anio - anios[k - 1] > 1,
  }));
  return { ticks, anios, inicioContinuo };
}

/**
 * Cómo se leen las marcas de la vista: de qué es lo que se mira (`dominio`: el dominio que lleva el
 * cursor, o `null` = la medida servida o el año a secas, del núcleo) y si el mapa tiene fecha.
 */
export interface LecturaMarcas {
  dominio: IdDominio | null;
  mapaConTiempo: boolean;
  /**
   * El primer año del dominio que lleva el cursor si sus marcas valen hasta la siguiente
   * (`MarcasDominio.vigentesHastaLaSiguiente`); `null` si no tiene ninguna; `undefined` si sus
   * marcas no valen más que su año (o no hay dominio).
   */
  vigenteDesde?: number | null;
}

/**
 * La lectura de las marcas para lo que se mira: el dominio que lleva el cursor (con sus marcas,
 * para saber desde cuándo hay algo vigente) o ninguno.
 */
export function lecturaDeMarcas(
  dominio: MarcasDominio | null,
  mapaConTiempo: boolean,
): LecturaMarcas {
  if (!dominio) return { dominio: null, mapaConTiempo };
  const propias = dominio.marcas.filter((m) => !m.acompana);
  return {
    dominio: dominio.dominio,
    mapaConTiempo,
    ...(dominio.vigentesHastaLaSiguiente
      ? { vigenteDesde: propias.length > 0 ? Math.min(...propias.map((m) => m.anio)) : null }
      : {}),
  };
}

/**
 * ¿Cuenta esta marca para lo que se mira? Las de lo que se mira: las del dominio que lleva el
 * cursor o, sin él, las del núcleo (la medida servida y el año a secas). Las que acompañan, nunca.
 */
export function cuentaMarca(m: MarcaTiempo, l: Pick<LecturaMarcas, "dominio">): boolean {
  if (m.acompana) return false;
  return l.dominio === null ? m.origen === ORIGEN_MEDIDA || m.origen === ORIGEN_ANIO : m.origen === l.dominio;
}

/** ¿Hay algo en este año para la cinta? Es lo que salta ⏮ ⏭. Con el mapa con fecha, sus lindes también. */
export function esMarca(tick: TickEje, l: LecturaMarcas): boolean {
  if (l.mapaConTiempo && tick.historico) return true;
  return tick.marcas.some((m) => cuentaMarca(m, l));
}

/**
 * ¿No hay nada que enseñar este año? Es lo que atenúa la marca. Sin marcas que cuenten; o, si las
 * de lo que se mira valen hasta la siguiente, antes de la primera.
 */
export function anioVacio(tick: TickEje, l: LecturaMarcas): boolean {
  if (l.vigenteDesde !== undefined) return l.vigenteDesde === null || tick.anio < l.vigenteDesde;
  return !tick.marcas.some((m) => cuentaMarca(m, l));
}

/** El año de la siguiente marca en esa dirección, o `null` si no hay más. */
export function siguienteMarca(
  eje: EjeTiempo,
  anio: number,
  dir: 1 | -1,
  marca: (t: TickEje) => boolean,
): number | null {
  const candidatas = eje.ticks.filter((t) => marca(t) && (dir > 0 ? t.anio > anio : t.anio < anio));
  const t = dir > 0 ? candidatas[0] : candidatas[candidatas.length - 1];
  return t?.anio ?? null;
}

/**
 * Las reglas del cursor de un dominio, cuando lo que se mira es suyo (`Dominio.marcasTiempo`): qué
 * coordenada suya mueve la cinta y cómo. El núcleo no sabe cuál es (el electoral: la elección en
 * vigor); le pregunta a estas tres funciones.
 */
export interface CursorDominio {
  dominio: IdDominio;
  /**
   * El año que marca su coordenada, o `null` si todavía no se sabe. `anioEje`: dónde dejó el
   * usuario el cursor la última vez (desempata lo que la coordenada no distingue).
   */
  anioDelCursor(anioEje: number | null): number | null;
  /** Lo que cambia de su coordenada al llevar el cursor a `anio` (solo lo que cambia). */
  aplicarAnio(anio: number): Pick<CambioDeAnio, "eleccionId">;
  /**
   * A qué año se lleva la cinta al entrar en lo suyo viniendo de `anio` (al cambiar de mapa), o
   * `null` si aún no lo puede decir (le falta lo suyo: la lista de elecciones): se espera.
   */
  anioAlEntrar(anio: number): number | null;
}

/** Lo que hace falta saber del estado para colocar el cursor o moverlo. */
export interface ContextoEje {
  historicoActivo: boolean;
  /** `dato.periodo`: la etiqueta pedida, o `null` = el más reciente. */
  periodo: string | null;
  /** El periodo que el servidor está sirviendo (para cuando `periodo` es `null`). */
  periodoServido?: string | null;
  asOf: string | null;
  /** Dónde dejó el cursor el usuario la última vez que lo movió. */
  anioEje: number | null;
  /**
   * Sin medida (sin dato, la lente «Gobierno»): no hay periodo que derive el año, así que el cursor
   * es `anioEje` y moverlo no toca `dato.periodo`.
   */
  sinIndicador?: boolean;
  /**
   * El dominio que lleva el cursor: el de lo que se mira, si declara marcas con sus reglas
   * (`Dominio.marcasTiempo`). Sin él, el cursor es el del núcleo: el periodo del dato.
   */
  dominio: CursorDominio | null;
}

/**
 * El año que marca el cursor, o `null` si todavía no se sabe (se usa el final del eje).
 *
 * No es un estado aparte que haya que mantener al día: se DERIVA de la coordenada
 * que de verdad gobierna lo que se ve —el año del mapa histórico, el periodo del
 * dato, la coordenada del dominio que lleva el cursor—, de modo que cambiar cualquiera
 * de ellas por otra vía (el Gestor, una Serie, el selector de elecciones, un enlace)
 * mueve el cursor sin que nadie tenga que acordarse de avisarle.
 */
export function anioDelCursor(ctx: ContextoEje): number | null {
  if (ctx.historicoActivo) {
    const a = anioDeAsOf(ctx.asOf);
    if (a !== null) return a;
  }
  if (ctx.dominio) return ctx.dominio.anioDelCursor(ctx.anioEje);
  if (ctx.sinIndicador) return ctx.anioEje;
  return anioDeEtiqueta(ctx.periodo) ?? anioDeEtiqueta(ctx.periodoServido);
}

/**
 * Un `anioEje` leído de fuera (la URL, un escenario guardado): un entero razonable, o
 * `null` (el cursor en el que derive la vista). Acepta el número o su texto.
 */
export function sanearAnioEje(x: unknown): number | null {
  const n = typeof x === "number" ? x : typeof x === "string" && /^-?\d{1,4}$/.test(x) ? Number(x) : NaN;
  return Number.isInteger(n) && Math.abs(n) <= 9999 ? n : null;
}

/**
 * Lo que cambia en el estado al llevar el cursor a un año. `eleccionId` es la coordenada del
 * dominio que lleva el cursor tal como la guarda hoy el estado (la elección: `tiempoSlice`, fase 4
 * D8); solo la pone su `CursorDominio.aplicarAnio`.
 */
export interface CambioDeAnio {
  anioEje: number;
  periodo?: string;
  asOf?: string;
  eleccionId?: string;
}

/**
 * Lleva el cursor a un año: qué coordenadas hay que tocar. Solo devuelve las que
 * cambian.
 *
 *  · Mapa histórico: el año del mapa, siempre. Y el dato le acompaña aunque ese año
 *    no lo publique nadie: el mapa lo dirá.
 *  · Un dominio que lleva el cursor: lo que diga él (el electoral, las elecciones en
 *    vigor ese año).
 *  · Dato: el periodo pasa a ser ese año. Si ya se miraba un mes o un trimestre de
 *    ese mismo año se deja como está: mover el cursor dentro del año no debe tirar
 *    la precisión que alguien eligió en una Serie.
 */
export function aplicarAnio(anio: number, ctx: ContextoEje): CambioDeAnio {
  const cambio: CambioDeAnio = { anioEje: anio };
  if (ctx.historicoActivo && anioDeAsOf(ctx.asOf) !== anio) cambio.asOf = asOfDeAnio(anio);
  if (ctx.dominio) return { ...cambio, ...ctx.dominio.aplicarAnio(anio) };
  if (ctx.sinIndicador) return cambio;
  if (anioDeEtiqueta(ctx.periodo) !== anio) cambio.periodo = String(anio);
  return cambio;
}

/**
 * A qué año se lleva la cinta al cambiar de mapa, viniendo de `anio`: el mismo, salvo lo que diga
 * el dominio que lleva el cursor (el electoral, antes de la primera elección: no hay mapa electoral
 * de 1950, y lo más cercano es la primera). `null` = el dominio aún no lo sabe: se espera.
 */
export function anioAlCambiarDeMapa(anio: number, dominio: CursorDominio | null): number | null {
  return dominio ? dominio.anioAlEntrar(anio) : anio;
}

/** El año del eje más cercano a uno pedido (empata hacia el menor). */
export function anioEnEje(eje: EjeTiempo, pedido: number): number | null {
  return anioMasCercano(eje.anios, pedido);
}

/** Cuántos colores de fuente hay (`--fuente-1` … `--fuente-8` en `globals.css`). */
export const N_COLORES_FUENTE = 8;

/**
 * El color (1…`N_COLORES_FUENTE`) de un dataset entre los que publican un indicador.
 *
 * Sale de un hash del código y no de la posición en la lista, para que el World
 * Economic Outlook sea del mismo color en el PIB y en la deuda siempre que pueda. Si
 * dos datasets del mismo indicador chocan, el segundo (por orden alfabético, que no
 * depende de cómo llegue la lista) se corre al siguiente libre.
 */
export function colorDeDataset(dataset: string, datasets: readonly string[]): number {
  const hash = (s: string) => {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h % N_COLORES_FUENTE;
  };
  const ocupados = new Set<number>();
  const todos = [...new Set([...datasets, dataset])].sort();
  for (const d of todos) {
    let c = hash(d);
    for (let k = 0; k < N_COLORES_FUENTE && ocupados.has(c); k++) c = (c + 1) % N_COLORES_FUENTE;
    if (d === dataset) return c + 1;
    ocupados.add(c);
  }
  return hash(dataset) + 1;
}
