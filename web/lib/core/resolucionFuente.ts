/**
 * Qué fuente sirve un dato EN UN AÑO.
 *
 * ── El giro ──────────────────────────────────────────────────────────────────
 * Hasta aquí la fuente se elegía sin mirar el periodo y el periodo se plegaba a
 * ella: pedir 1950 al World Economic Outlook (que arranca en 1980) devolvía un mapa
 * vacío aunque el Banco Mundial o Maddison sí tuvieran 1950, y cambiar de dataset
 * en el Gestor borraba el año para caer en «el último de esa fuente».
 *
 * La línea temporal es ahora UNA y manda ella: se elige un año y es la fuente la
 * que se adapta. La fuente que el usuario escoge a mano deja de ser un filtro y pasa
 * a ser una PREFERENCIA — se usa siempre que cubra el año; si no, se sirve la
 * siguiente por prioridad y se dice. Nunca en silencio: toda sustitución viaja en
 * la respuesta para que la barra del tiempo y la leyenda la pinten.
 *
 * ── Qué decide este módulo y qué no ──────────────────────────────────────────
 * El ORDEN de los candidatos lo trae la BD (`indicadores.orden_fuentes`, 175, que leen
 * la ruta general del dato, `lib/datos/resolver.ts`, y el catálogo; y aún `candidatosFuente`
 * en `lib/queries.ts` para `/api/procedencia`): preferencia declarada, prioridad del
 * dataset, edición vigente, la más reciente y `source_id` como desempate estable. Aquí
 * solo se antepone lo que pide el usuario y se recorre la lista hasta el primero
 * que tenga el año. Es puro para poder probar las reglas sin base de datos.
 */

/** Una edición que publica el indicador pedido, con lo que cubre. */
export interface FuenteCandidata {
  /** Edición (`raw.raw_sources.source_id`). */
  sourceId: string;
  /** Dataset al que pertenece (`indicadores.dataset.codigo`). */
  dataset: string;
  /** Nombre legible del dataset. */
  nombre: string | null;
  vintage: string | null;
  estado: "vigente" | "historico" | "retirado" | null;
  /** La licencia permite servirla (redistribuible y, si el sitio monetiza, comercial). */
  servible: boolean;
  /** Tiene dato del indicador al nivel pedido, en el año que sea. */
  cubreNivel: boolean;
  /** Tiene dato al nivel pedido EN el año pedido. */
  cubreAnio: boolean;
}

/** Lo que la respuesta cuenta de una fuente: lo justo para nombrarla y elegirla. */
export type FuenteResuelta = Pick<
  FuenteCandidata,
  "sourceId" | "dataset" | "nombre" | "vintage" | "servible"
>;

/**
 * Por qué no se sirve la preferida: no llega al año, no publica a ese nivel, o es una
 * edición fijada que ya no está entre las que publican el dato (`no_disponible`:
 * retirada del todo, o sin esa expresión).
 */
export type MotivoSustitucion = "no_cubre_anio" | "no_cubre_nivel" | "no_disponible";

/**
 * Se pidieron las fronteras de la ÉPOCA (`referencia=epoca`, migración 143) y ningún
 * dato de esa expresión existe para el indicador y el nivel: se sirven las de
 * fronteras ACTUALES. Es la misma regla que con las fuentes —lo pedido es una
 * preferencia, y la sustitución se dice—, pero en otro eje: no cambia el proveedor,
 * cambia lo que describe el dato. Por eso va aparte de `sustitucion`.
 */
export interface SustitucionReferencia {
  pedida: "epoca";
  servida: "actual";
}

export interface ResolucionFuente {
  /** El año para el que se ha resuelto. */
  anio: number;
  /** La fuente que sirve el dato. `null` = ninguna tiene ese año. */
  usada: FuenteResuelta | null;
  /** La que se habría usado si cubriera el año: la elegida a mano o la de defecto. */
  preferida: FuenteResuelta | null;
  /**
   * `preferida` la eligió el usuario (dataset o edición fijada), no la política. También
   * cuando fijó una edición que ya no está y se sirve otra: esa sustitución se avisa.
   */
  explicita: boolean;
  /** Presente cuando `usada` no es `preferida`. */
  sustitucion: { de: FuenteResuelta; motivo: MotivoSustitucion } | null;
  /** Otras fuentes con dato ese año, una por dataset, en orden de prioridad. */
  alternativas: FuenteResuelta[];
  /** Ninguna fuente tiene dato ese año a ese nivel. */
  sinDato: boolean;
  /** Presente cuando se pidió `referencia=epoca` y se sirven las fronteras actuales. */
  referencia?: SustitucionReferencia;
}

function resumen(c: FuenteCandidata): FuenteResuelta {
  return { sourceId: c.sourceId, dataset: c.dataset, nombre: c.nombre, vintage: c.vintage, servible: c.servible };
}

/**
 * Orden EFECTIVO: lo que pide el usuario por delante de la política.
 *
 *   1. la edición fijada;
 *   2. las demás ediciones de su dataset — o del dataset pedido —: si la edición
 *      fijada no llega a ese año, lo más parecido a lo que se pidió es otra edición
 *      del mismo informe, no otro proveedor;
 *   3. el resto, en el orden en que llegan.
 */
export function ordenEfectivo<T extends { sourceId: string; dataset: string }>(
  candidatos: readonly T[],
  pedido: { sourceId?: string | null; dataset?: string | null },
): { orden: T[]; explicita: boolean } {
  const fijada = pedido.sourceId ? candidatos.find((c) => c.sourceId === pedido.sourceId) : undefined;
  const dataset = fijada?.dataset ?? pedido.dataset ?? null;
  const delDataset = dataset ? candidatos.filter((c) => c.dataset === dataset && c !== fijada) : [];
  const resto = candidatos.filter((c) => c !== fijada && !delDataset.includes(c));
  return {
    orden: [...(fijada ? [fijada] : []), ...delDataset, ...resto],
    explicita: !!fijada || delDataset.length > 0,
  };
}

/**
 * Elige la fuente de un año entre los candidatos (ya ordenados por la política).
 *
 * La PREFERIDA —la cabeza del orden efectivo— gana siempre que tenga el año, aunque
 * su licencia no permita servirla: ahí la respuesta correcta es negar (451), no
 * cambiar de proveedor a escondidas. Un sustituto, en cambio, solo puede ser una
 * fuente servible: no se sustituye lo que no llega por algo que no se puede dar.
 */
export function elegirFuente(
  candidatos: readonly FuenteCandidata[],
  pedido: { sourceId?: string | null; dataset?: string | null; anio: number },
): ResolucionFuente {
  const { orden, explicita: pedidaEnOrden } = ordenEfectivo(candidatos, pedido);
  const preferida = orden[0] ?? null;
  const usada =
    preferida?.cubreAnio ? preferida : (orden.find((c) => c.cubreAnio && c.servible) ?? null);
  // La edición fijada no está entre los candidatos: lo que se sirva la sustituye, y se
  // dice. Sin esto, la cabeza de la política salía como si nadie hubiera pedido nada.
  const fijadaAusente =
    !!pedido.sourceId && !candidatos.some((c) => c.sourceId === pedido.sourceId);
  const explicita = pedidaEnOrden || (fijadaAusente && usada !== null);

  const vistos = new Set<string>(usada ? [usada.dataset] : []);
  const alternativas: FuenteResuelta[] = [];
  for (const c of orden) {
    if (!c.cubreAnio || vistos.has(c.dataset)) continue;
    vistos.add(c.dataset);
    alternativas.push(resumen(c));
  }

  return {
    anio: pedido.anio,
    usada: usada ? resumen(usada) : null,
    preferida: preferida ? resumen(preferida) : null,
    explicita,
    sustitucion:
      usada && fijadaAusente
        ? {
            // De la edición que falta solo se sabe lo que se pidió.
            de: {
              sourceId: pedido.sourceId!,
              dataset: pedido.dataset ?? pedido.sourceId!,
              nombre: null,
              vintage: null,
              servible: false,
            },
            motivo: "no_disponible",
          }
        : usada && preferida && usada !== preferida
          ? { de: resumen(preferida), motivo: preferida.cubreNivel ? "no_cubre_anio" : "no_cubre_nivel" }
          : null,
    alternativas,
    sinDato: !usada,
  };
}

/** ¿La petición pide las fronteras de la época? */
export function pideReferenciaEpoca(dims: Record<string, string> | null | undefined): boolean {
  return dims?.referencia === "epoca";
}

/**
 * La expresión que se sirve de verdad para el eje `referencia`. Si se pidió `epoca`
 * y NO hay ninguna serie con esa expresión (`hayEpoca`, para el indicador, el nivel y
 * el resto de ejes), se quita el eje —es decir, `actual`— y se declara la
 * sustitución. Si la serie existe pero no llega al año, aquí no se toca nada: eso es
 * un `no_cubre_anio` de `elegirFuente`, como con cualquier fuente.
 */
export function referenciaAServir(
  dims: Record<string, string> | undefined,
  hayEpoca: boolean,
): { dimensiones: Record<string, string> | undefined; referencia: SustitucionReferencia | null } {
  if (!pideReferenciaEpoca(dims) || hayEpoca) return { dimensiones: dims, referencia: null };
  const { referencia: _fuera, ...resto } = dims!;
  void _fuera;
  return {
    dimensiones: Object.keys(resto).length > 0 ? resto : undefined,
    referencia: { pedida: "epoca", servida: "actual" },
  };
}

/** Comprime años ordenados a tramos contiguos: `[1990,1991,1992,2000]` → `[[1990,1992],[2000,2000]]`. */
export function aRangos(anios: readonly number[]): [number, number][] {
  const rangos: [number, number][] = [];
  for (const a of anios) {
    const ultimo = rangos[rangos.length - 1];
    if (ultimo && a <= ultimo[1] + 1) ultimo[1] = Math.max(ultimo[1], a);
    else rangos.push([a, a]);
  }
  return rangos;
}

/** ¿Cae el año dentro de alguno de los tramos? */
export function enRangos(rangos: readonly (readonly [number, number])[], anio: number): boolean {
  return rangos.some(([d, h]) => anio >= d && anio <= h);
}
