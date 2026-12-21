// Copia TAL CUAL de `lib/core/ejeTiempo.ts` antes de D10 (fase 4; `d9edf4cf`, main + D9 + D13b), con los modos del eje
// (`ModoEje`), para la prueba diferencial del tiempo (`tiempoDiferencial.test.ts`): el lado «hoy» arma la cinta, el
// cursor y sus saltos con esto. Solo cambian las rutas de importación. No se edita.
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
 * las MARCAS de lo que existe en cada año: qué fuentes tienen dato del indicador,
 * qué elecciones se celebraron, de qué años hay lindes históricas. El usuario
 * elige un año y cada cosa se adapta a él:
 *
 *   · el dato lo sirve la fuente que lo tenga ese año (`resolucionFuente.ts`);
 *   · el resultado electoral es el de las últimas elecciones celebradas hasta
 *     entonces — el que estaba en vigor ese año;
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

import type { Eleccion, IndicadorCobertura, IndicadorDisponible } from "@/lib/types";
import { contiene, separarDimensiones, type Dimensiones } from "@/lib/core/claveIndicador";
import { anioDeAsOf, asOfDeAnio } from "@/lib/core/asOf";
import { anioMasCercano, EJE_HIST_RESERVA } from "@/lib/core/historico";
import { enRangos, ordenEfectivo } from "@/lib/core/resolucionFuente";
// D11b llevó `anioDePeriodo` a `etiquetaPeriodo.ts` con otro nombre y la misma lectura.
import { anioDeEtiqueta as anioDePeriodo } from "@/lib/core/etiquetaPeriodo";
import { jurisdiccionDe, paisDeEleccion } from "@/lib/core/eleccion";

/** Hueco máximo (en años) entre dos marcas para que el eje siga año a año. */
export const HUECO_MAX = 25;

/**
 * Qué marca la cinta y cómo se mueve el cursor. `periodos`: el eje del núcleo, los años de las
 * fuentes del dato (o el año a secas, sin dato), y el cursor mueve el periodo. `elecciones`: el
 * que impone el dominio que se mira (`Dominio.ejeTiempo`; el electoral), las convocatorias, y el
 * cursor mueve la elección en vigor.
 *
 * Transitorio: lo quita la cinta de varios ejes (fase 4 de la generalización). Mientras, el
 * núcleo solo pregunta si el eje es el suyo (`periodos`), nunca por un dominio.
 */
export type ModoEje = "elecciones" | "periodos";

/** El eje del núcleo: el de las fuentes del dato. Es el de todo lo que no impone otro. */
export const MODO_EJE_NUCLEO = "periodos" satisfies ModoEje;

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

/**
 * La cobertura con la PREFERENCIA del usuario por delante: el dataset o la edición
 * que eligió a mano. Misma regla que aplica el servidor (`ordenEfectivo`).
 */
export function conPreferencia(
  cobertura: readonly CoberturaFuente[],
  preferencia: { dataset?: string | null; sourceId?: string | null },
): CoberturaFuente[] {
  return ordenEfectivo(cobertura, preferencia).orden;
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

/** El año de una elección (de su fecha ISO, sin pasar por `Date` ni por zonas horarias). */
export function anioDeEleccion(e: Pick<Eleccion, "fecha">): number {
  return parseInt(e.fecha.slice(0, 4), 10);
}

/** Elecciones en orden cronológico. */
function cronologicas(elecciones: readonly Eleccion[]): Eleccion[] {
  return [...elecciones].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
}

/**
 * Las elecciones EN VIGOR un año: las últimas celebradas hasta ese año inclusive.
 * En 2020 son las de noviembre de 2019. `null` antes de las primeras.
 */
export function eleccionVigente(elecciones: readonly Eleccion[], anio: number): Eleccion | null {
  const hasta = cronologicas(elecciones).filter((e) => anioDeEleccion(e) <= anio);
  return hasta[hasta.length - 1] ?? null;
}

/** Una marca del eje: un año y lo que existe en él. */
export interface TickEje {
  anio: number;
  /** Datasets con dato del indicador ese año; el primero es el que se serviría. */
  fuentes: string[];
  /** Elecciones celebradas ese año, en orden cronológico (2019 tiene dos). */
  elecciones: Eleccion[];
  /**
   * Las HERMANAS de ese año (tarea 11): elecciones del mismo país pero de otra
   * jurisdicción (el Senado junto a las generales del 10N, las europeas y municipales
   * del 26M), en orden cronológico. Se pintan junto a las de la cinta y se pueden
   * elegir, pero no son marcas: ni ⏮ ⏭ ni la elección vigente cuentan con ellas.
   */
  otras: Eleccion[];
  /** Hay lindes históricas de ese año. */
  historico: boolean;
  /**
   * Es un año de la lente «Gobierno» (`aniosExtra`): hay mandatos que pintar aunque no
   * haya indicador. Cuenta como marca del eje de periodos.
   */
  gobierno?: boolean;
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

/**
 * Construye el eje. Su rango es la unión de todo lo que tiene fecha —cobertura del
 * indicador, elecciones, lindes históricas si están activas— más el año en curso,
 * de modo que no cambia al cambiar de fuente: cambian las marcas.
 */
export function construirEje(entrada: {
  /** Cobertura de la celda activa, ya con la preferencia del usuario por delante. */
  cobertura: readonly CoberturaFuente[];
  elecciones: readonly Eleccion[];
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
  /** Las hermanas de las elecciones de la cinta (ver `TickEje.otras`). */
  acompanantes?: readonly Eleccion[];
  /**
   * Años que cuentan como marca del eje de periodos sin venir de ningún indicador: los
   * de la lente «Gobierno» (de 1900, el corte de la medición de la tarea 08, a hoy).
   */
  aniosExtra?: readonly number[];
}): EjeTiempo {
  const { cobertura, elecciones, historicoActivo, anioActual } = entrada;
  const extra = new Set(entrada.aniosExtra ?? []);
  const aniosHist = historicoActivo
    ? (entrada.aniosHist.length > 0 ? entrada.aniosHist : EJE_HIST_RESERVA)
    : [];
  const conDato = aniosDeCobertura(cobertura);
  const porAnio = new Map<number, Eleccion[]>();
  for (const e of cronologicas(elecciones)) {
    const a = anioDeEleccion(e);
    if (Number.isNaN(a)) continue;
    porAnio.set(a, [...(porAnio.get(a) ?? []), e]);
  }
  const hist = new Set(aniosHist);
  const otrasPorAnio = new Map<number, Eleccion[]>();
  for (const e of cronologicas(entrada.acompanantes ?? [])) {
    const a = anioDeEleccion(e);
    if (Number.isNaN(a)) continue;
    otrasPorAnio.set(a, [...(otrasPorAnio.get(a) ?? []), e]);
  }

  const marcas = [
    ...new Set(
      [...conDato, ...porAnio.keys(), ...aniosHist, ...extra, anioActual, entrada.anioCursor ?? anioActual]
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
    fuentes: fuentesDeAnio(cobertura, anio),
    elecciones: porAnio.get(anio) ?? [],
    otras: otrasPorAnio.get(anio) ?? [],
    historico: hist.has(anio),
    ...(extra.has(anio) ? { gobierno: true } : {}),
    salto: k > 0 && anio - anios[k - 1] > 1,
  }));
  return { ticks, anios, inicioContinuo };
}

/**
 * Las hermanas de una elección: las del mismo país y otra jurisdicción. Con el Congreso
 * activo, el Senado, las europeas y las municipales; con el Senado, el Congreso y las
 * demás. Ninguna mientras no se sabe cuál es la activa.
 */
export function eleccionesHermanas(todas: readonly Eleccion[], activa: Eleccion | null | undefined): Eleccion[] {
  if (!activa) return [];
  const j = jurisdiccionDe(activa);
  const pais = paisDeEleccion(activa);
  if (!pais) return [];
  return todas.filter((e) => jurisdiccionDe(e) !== j && paisDeEleccion(e) === pais);
}

/**
 * Las elecciones de un año juntadas por fecha: «Generales 10N 2019 · Senado 10N 2019».
 * Una línea por fecha, en orden cronológico; las de la cinta delante de sus hermanas.
 */
export function eleccionesPorFecha(tick: Pick<TickEje, "elecciones" | "otras">): string[] {
  const por = new Map<string, string[]>();
  for (const e of [...tick.elecciones, ...tick.otras]) por.set(e.fecha, [...(por.get(e.fecha) ?? []), e.denominacion]);
  return [...por.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, ds]) => ds.join(" · "));
}

/** ¿Hay algo en este año para el eje de la cinta? Es lo que salta ⏮ ⏭. */
export function esMarca(tick: TickEje, modo: ModoEje, historicoActivo: boolean): boolean {
  if (historicoActivo && tick.historico) return true;
  return modo === MODO_EJE_NUCLEO ? tick.fuentes.length > 0 || !!tick.gobierno : tick.elecciones.length > 0;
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

/** Lo que hace falta saber del estado para colocar el cursor o moverlo. */
export interface ContextoEje {
  modo: ModoEje;
  historicoActivo: boolean;
  /** `dato.periodo`: la etiqueta pedida, o `null` = el más reciente. */
  periodo: string | null;
  /** El periodo que el servidor está sirviendo (para cuando `periodo` es `null`). */
  periodoServido?: string | null;
  asOf: string | null;
  elecciones: readonly Eleccion[];
  eleccionId: string | null;
  /** Dónde dejó el cursor el usuario la última vez que lo movió. */
  anioEje: number | null;
  /**
   * Eje de periodos SIN indicador (sin dato, la lente «Gobierno»): no hay periodo que derive el
   * año, así que el cursor es `anioEje` y moverlo no toca `dato.periodo`.
   */
  sinIndicador?: boolean;
}

/**
 * El año que marca el cursor, o `null` si todavía no se sabe (se usa el final del eje).
 *
 * No es un estado aparte que haya que mantener al día: se DERIVA de la coordenada
 * que de verdad gobierna lo que se ve —el año del mapa histórico, el periodo del
 * dato, la elección activa—, de modo que cambiar cualquiera de ellas por otra vía
 * (el Gestor, una Serie, el selector de elecciones, un enlace) mueve el cursor sin
 * que nadie tenga que acordarse de avisarle.
 *
 * `anioEje` solo desempata lo que esas coordenadas no distinguen: 2020 y 2021 son la
 * misma legislatura, y sin él el cursor volvería a 2019 al soltarlo en 2021. Se le
 * hace caso mientras sea coherente con la elección activa.
 */
export function anioDelCursor(ctx: ContextoEje): number | null {
  if (ctx.historicoActivo) {
    const a = anioDeAsOf(ctx.asOf);
    if (a !== null) return a;
  }
  if (ctx.modo === MODO_EJE_NUCLEO) {
    if (ctx.sinIndicador) return ctx.anioEje;
    return anioDePeriodo(ctx.periodo) ?? anioDePeriodo(ctx.periodoServido);
  }
  const activa = ctx.elecciones.find((e) => e.id === ctx.eleccionId);
  if (ctx.anioEje !== null && eleccionVigente(ctx.elecciones, ctx.anioEje)?.id === ctx.eleccionId) {
    return ctx.anioEje;
  }
  return activa ? anioDeEleccion(activa) : null;
}

/**
 * Un `anioEje` leído de fuera (la URL, un escenario guardado): un entero razonable, o
 * `null` (el cursor en el que derive la vista). Acepta el número o su texto.
 */
export function sanearAnioEje(x: unknown): number | null {
  const n = typeof x === "number" ? x : typeof x === "string" && /^-?\d{1,4}$/.test(x) ? Number(x) : NaN;
  return Number.isInteger(n) && Math.abs(n) <= 9999 ? n : null;
}

/** Lo que cambia en el estado al llevar el cursor a un año. */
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
 *  · Dato: el periodo pasa a ser ese año. Si ya se miraba un mes o un trimestre de
 *    ese mismo año se deja como está: mover el cursor dentro del año no debe tirar
 *    la precisión que alguien eligió en una Serie.
 *  · Elecciones: las que estaban en vigor ese año. Si la activa ya es de ese año se
 *    conserva (2019 tuvo dos y las dos son «las de 2019»).
 *  · Mapa histórico: el año del mapa, siempre. Y el dato le acompaña aunque ese año
 *    no lo publique nadie: el mapa lo dirá.
 */
export function aplicarAnio(anio: number, ctx: ContextoEje): CambioDeAnio {
  const cambio: CambioDeAnio = { anioEje: anio };
  if (ctx.historicoActivo && anioDeAsOf(ctx.asOf) !== anio) cambio.asOf = asOfDeAnio(anio);
  if (ctx.modo === MODO_EJE_NUCLEO) {
    if (ctx.sinIndicador) return cambio;
    if (anioDePeriodo(ctx.periodo) !== anio) cambio.periodo = String(anio);
    return cambio;
  }
  const activa = ctx.elecciones.find((e) => e.id === ctx.eleccionId);
  if (activa && anioDeEleccion(activa) === anio) return cambio;
  const vigente = eleccionVigente(ctx.elecciones, anio);
  if (vigente && vigente.id !== ctx.eleccionId) cambio.eleccionId = vigente.id;
  return cambio;
}

/**
 * A qué año se lleva la cinta al cambiar de mapa, viniendo de `anio`. Es el mismo,
 * salvo en lo electoral antes de la primera elección: no hay mapa electoral de 1950,
 * y lo más cercano es la primera, no la que estuviera activa (que suele ser la
 * última).
 */
export function anioAlCambiarDeMapa(
  anio: number,
  modo: ModoEje,
  elecciones: readonly Pick<Eleccion, "fecha">[],
): number {
  if (modo === MODO_EJE_NUCLEO || elecciones.length === 0) return anio;
  return Math.max(anio, Math.min(...elecciones.map(anioDeEleccion)));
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
