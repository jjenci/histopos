// Copia TAL CUAL de `lib/core/asOf.ts` antes de D9 (fase 4; `gen/04-d8` 16b986ac), con las dos listas de
// cartografías con fecha escritas a mano, para las pruebas diferenciales del tiempo (`tiempoDiferencial.test.ts`)
// y de las cartografías (`cartografiasConFecha.test.ts`). No se edita.
/**
 * `asOf`: el año del mapa histórico, como coordenada propia.
 *
 * POR QUÉ NO ES `dato.periodo`. Parece el mismo número y no lo es. `periodo` es el año
 * del DATO: existe solo si hay un indicador activo y solo toma los valores que ese
 * indicador publica. `asOf` es el año del MAPA: existe aunque no haya ningún indicador
 * —se puede mirar el mundo de 1700 sin pintar nada encima— y toma cualquier año del que
 * haya lindes. Atarlos sería decir que no se puede mirar el mundo de 1700 porque el PIB
 * no llega tan atrás, o que no se puede ver el PIB de 2024 porque OHM no tiene ese año.
 *
 * Se mueven JUNTOS cuando pueden (la cinta fija `asOf` y arrastra `periodo` si el
 * indicador publica ese año), que es lo que hace que la coordenada doble no se note.
 *
 * Formato: `YYYY` o `YYYY-MM-DD`, con años de 1 a 4 dígitos y signo opcional (la base
 * tiene lindes desde el año 6). En la URL viaja tal cual lo escribió quien hizo el
 * enlace; hacia la BD siempre sale una fecha completa.
 */

/**
 * La fuente de fronteras HISTÓRICA (`world.source.source_id`).
 *
 * Vive aquí y no en `lib/queries` porque el store y la cinta del tiempo la necesitan, y
 * `lib/queries` arrastra `lib/db` —y con él el cliente de postgres— al bundle del
 * navegador. `queries.ts` la reexporta para quien la use en el servidor.
 */
export const FUENTE_FRONTERAS_HIST = "openhistoricalmap";

/**
 * Las otras fuentes históricas: cada una es una interpretación de `hist.*` (migración
 * 160), con su `source_id` igual a la clave de la interpretación.
 *
 * Es una lista cerrada y no «lo que haya en la BD»: el navegador tiene que saber, sin
 * preguntar, si una `fr=` de la URL es un mapa de un año, porque de eso depende la clave de
 * caché. Una interpretación nueva que no esté aquí no se ofrece, en vez de ofrecerse y
 * servirse como si fuera una cartografía sin fechas. ChronoAtlas no está porque no trae
 * lindes.
 */
export const FUENTES_HIST_INTERPRETACION = ["cliopatria", "cshapes_2_0", "historical_basemaps"] as const;

export type FuenteHistInterpretacion = (typeof FUENTES_HIST_INTERPRETACION)[number];

/**
 * ¿Es una de las fuentes históricas con interpretación propia?
 *
 * No incluye a OHM a propósito. Las reglas que solo valen para ella (el reparto a lindes de
 * la época, la jerarquía, los movidos, los huecos, los datos por `clave`) siguen
 * mirando `FUENTE_FRONTERAS_HIST`: estas capas no casan con ningún indicador.
 */
export function esFuenteHistInterpretacion(
  fuente: string | null | undefined,
): fuente is FuenteHistInterpretacion {
  return (FUENTES_HIST_INTERPRETACION as readonly (string | null | undefined)[]).includes(fuente);
}

/**
 * El prefijo del código de cada interpretación: el esquema que le da `hist.shape_de`, propio de
 * esa fuente (`cliopatria:Roman Empire`, `cshapes_gw:355`, `hbm_name:Rome`).
 */
const PREFIJO_CODIGO: Record<FuenteHistInterpretacion, string> = {
  cliopatria: "cliopatria:",
  cshapes_2_0: "cshapes_gw:",
  historical_basemaps: "hbm_name:",
};

/** ¿Es el código de una unidad de una interpretación? No es un código que reconozca nadie. */
export function esCodigoDeInterpretacion(codigo: string): boolean {
  return Object.values(PREFIJO_CODIGO).some((p) => codigo.startsWith(p));
}

/**
 * ¿Una ubicación seleccionada con este código puede estar en el mapa de esta fuente?
 *
 * Los códigos de una interpretación son solo suyos: `cliopatria:Roman Empire` no existe en OHM,
 * ni `USA` en Cliopatria, aunque hablen de lo mismo. Con uno ajeno, el Inspector no diría «no
 * está seleccionada» sino «esta fuente no tiene esta ubicación», que es falso. Entre OHM y las
 * modernas sí viaja: comparten los ISO-3.
 */
export function seleccionCabeEnFuente(codigo: string, fuente: string | null | undefined): boolean {
  if (esFuenteHistInterpretacion(fuente)) return codigo.startsWith(PREFIJO_CODIGO[fuente]);
  return !esCodigoDeInterpretacion(codigo);
}

/**
 * ¿La cartografía es «el mundo de un año»? OHM y las interpretaciones. Es la pregunta de
 * todo lo que depende de que el mapa tenga fecha: `asOf` obligatorio, clave de caché, cinta
 * del tiempo y año por defecto.
 */
export function esFuenteHistorica(fuente: string | null | undefined): boolean {
  return fuente === FUENTE_FRONTERAS_HIST || esFuenteHistInterpretacion(fuente);
}

/**
 * Cómo vale cada linde en el tiempo. `intervalo`: durante toda su vigencia. `instantanea`:
 * solo en su año, y el mapa enseña la anterior más reciente a la fecha pedida, de modo
 * que hay que decir cuál se está viendo.
 */
export type ModoTemporal = "intervalo" | "instantanea";

/**
 * Lo que una fuente histórica añade a su entrada en el catálogo de fronteras.
 *
 * Vive en este módulo puro porque el catálogo tiene dos tipos, el del servidor
 * (`lib/queries`) y el del cliente (`lib/query/useFuentesFronteras`), y estos campos son la
 * licencia que hay que enseñar: no pueden divergir entre los dos. Son opcionales porque las
 * cartografías modernas no los tienen.
 */
export interface CamposFuenteHistorica {
  /** El mapa es de un año (OHM y las interpretaciones). */
  historica?: boolean;
  /** Clave de la interpretación en `hist.*`; `null` u omitida en OHM y en las modernas. */
  interpretacion?: string | null;
  /** Licencia en SPDX (`CC-BY-4.0`). En estas fuentes `licencia` lleva el mismo texto. */
  licenciaSpdx?: string | null;
  /** Solo la sirve `DATAMAPS_PERMITIR_NO_COMERCIAL=true`; apagada, la fuente no se lista. */
  noComercial?: boolean;
  /** Lo derivado hereda la licencia por una cláusula CC `-SA-`. */
  shareAlike?: boolean;
  /** Lo derivado hereda la licencia (la GPL de Historical Basemaps da `shareAlike` falso). */
  copyleft?: boolean;
  /** Aviso de licencia que acompaña a la atribución; `null` si no hay condiciones. */
  aviso?: string | null;
  modoTemporal?: ModoTemporal;
  /** Dónde está publicada la versión cargada de los datos. */
  origenUrl?: string | null;
  /** Dónde está el código de transformación; lo exige la GPL en lo que se distribuya. */
  codigoUrl?: string | null;
}

/**
 * Año por defecto al elegir la fuente histórica sin decir cuál.
 *
 * 1900 y no «hoy»: con la fuente histórica, «hoy» enseñaría casi el mismo mapa que CGAZ
 * y el usuario no vería qué acaba de elegir. 1900 tiene cobertura alta y un mapa
 * reconociblemente distinto del actual.
 */
export const ANIO_HIST_DEFECTO = "1900";

/** `1700`, `1700-09-20`, `-0044` … Lo que acepta la URL y la API. */
export const RE_AS_OF = /^-?\d{1,4}(-\d{2}-\d{2})?$/;

/**
 * El día con el que se le pregunta a la base cuando solo se dio un año.
 *
 * Mitad de año, no el 1 de enero: un año es un intervalo, y preguntar por su primer día
 * deja fuera todo lo que empezó ese mismo año. Es la misma decisión que toma
 * `hist.cobertura_anual`, y tienen que coincidir o el mapa y su rótulo hablarían de
 * fechas distintas.
 */
export const DIA_DEL_ANIO = "-07-01";

/**
 * El año de un `asOf`, o `null` si no es uno. Negativos incluidos, también en la forma
 * que sale hacia la BD (`0044-07-01 BC`, ver `fechaDeAsOf`).
 */
export function anioDeAsOf(asOf: string | null | undefined): number | null {
  if (asOf?.endsWith(" BC")) {
    const anio = anioDeAsOf(asOf.slice(0, -3));
    return anio === null ? null : -Math.abs(anio);
  }
  if (!asOf || !RE_AS_OF.test(asOf)) return null;
  const signo = asOf.startsWith("-") ? -1 : 1;
  const cuerpo = signo < 0 ? asOf.slice(1) : asOf;
  const n = Number.parseInt(cuerpo.slice(0, 4), 10);
  return Number.isFinite(n) ? signo * n : null;
}

/**
 * `asOf` como fecha completa para la BD, o `null` si no es válido.
 *
 * `1700` → `1700-07-01`; `1700-09-20` se queda como está. Nunca inventa precisión: el
 * día que añade es una convención declarada, no un dato de la fuente.
 *
 * El año sale SIEMPRE con cuatro cifras. Postgres lee `6-07-01` como mes-día-año
 * (6 de julio de 2001) y rechaza `20-07-01`: con el año tal cual lo manda la cinta,
 * los años 1-99 enseñaban el mapa moderno o un 500. Los años negativos van como
 * `… BC`, que es como los escribe Postgres; no existe el año 0. Una fecha imposible
 * (`1700-13-45`) tampoco llega a la BD.
 */
export function fechaDeAsOf(asOf: string | null | undefined): string | null {
  const m = asOf ? /^(-?)(\d{1,4})(?:-(\d{2})-(\d{2}))?$/.exec(asOf) : null;
  if (!m) return null;
  const anio = Number(m[2]);
  if (anio === 0) return null;
  const fecha = `${String(anio).padStart(4, "0")}-${m[3] ?? "07"}-${m[4] ?? "01"}`;
  if (!esFechaReal(fecha)) return null;
  return m[1] ? `${fecha} BC` : fecha;
}

/** ¿`YYYY-MM-DD` nombra un día que existe? (`2024-13-45` casa con el patrón y no existe.) */
export function esFechaReal(fecha: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const d = new Date(`${fecha}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fecha;
}

/**
 * Una fecha de `fechaDeAsOf` tal como la entiende Postgres.
 *
 * Postgres no acepta años con signo: `-0044-07-01` tumba la consulta con un error de
 * sintaxis de fecha. Hay que darle `0044-07-01 BC`.
 *
 * El año del MAPA negativo es un año antes de Cristo tal cual: `-44` es el 44 a. C.,
 * que es como lo rotula la cinta (`textoAnio`). No hay año 0 en esa cuenta; si llega,
 * se lee como el 1 a. C. Las fuentes que fechan en numeración astronómica (Wikidata,
 * OHM) se convierten en la ingesta, que guarda fechas completas, no este año.
 *
 * `fechaDeAsOf` ya escribe los años negativos como `… BC`; esa forma también se lee,
 * para acotarla igual (un `-9999` del enlace sería `9999-07-01 BC`, fuera de rango).
 */
export function fechaPostgres(fecha: string): string {
  const m = /^(-?)(\d{1,4})(-\d{2}-\d{2})( BC)?$/.exec(fecha);
  if (!m) return fecha;
  const anio = Number.parseInt(m[2], 10) * (m[1] || m[4] ? -1 : 1);
  if (anio >= 1) return `${String(anio).padStart(4, "0")}${m[3]}`;
  // Postgres no guarda fechas anteriores al 4713 a. C.: se acota antes de preguntar.
  return `${String(Math.min(4700, Math.max(1, -anio))).padStart(4, "0")}${m[3]} BC`;
}

/** Un año suelto como `asOf` (lo que hace la cinta al moverse). */
export function asOfDeAnio(anio: number): string {
  return String(Math.trunc(anio));
}

/**
 * ¿Este `asOf` sirve? Lo usan la URL y el escenario para tirar basura sin romperse.
 *
 * Por `fechaDeAsOf` y no solo por el patrón: `0` casa con `RE_AS_OF` y no es ninguna fecha,
 * así que un `as=0` entraba en el estado y `/api/geom` lo rechazaba con un 400. Las fuentes
 * que llegan a la antigüedad hacen que la cinta cruce ese año.
 */
export function esAsOfValido(asOf: unknown): asOf is string {
  return typeof asOf === "string" && fechaDeAsOf(asOf) !== null;
}

/**
 * El año que de verdad afecta a la geometría pedida.
 *
 * Es `null` con cualquier fuente que no sea histórica, y esa es la gracia: con CGAZ
 * o Natural Earth la respuesta del servidor NO depende del año, así que meterlo en la
 * clave de caché partiría el caché en trozos idénticos y volvería a pedir el mismo mapa
 * cada vez que alguien mueve la cinta con una fuente moderna puesta.
 */
export function asOfEfectivo(
  fuente: string | null | undefined,
  asOf: string | null | undefined,
): string | null {
  if (!esFuenteHistorica(fuente)) return null;
  return esAsOfValido(asOf) ? asOf : null;
}

/**
 * La clave de caché de una geometría del mapa mundial.
 *
 * Existe como función y no como literal repetido en once sitios porque es LA trampa del
 * bloque: las geometrías se cachean con `staleTime: Infinity`, así que una clave a la
 * que le falte el año sirve el mapa del año anterior para siempre y sin ningún error.
 * Al ser una función, un test puede comprobarlo sin montar jsdom.
 */
export function claveGeom(
  partes: readonly (string | null)[],
  fuente: string | null | undefined,
  asOf: string | null | undefined,
): (string | null)[] {
  return [...partes, fuente ?? null, asOfEfectivo(fuente, asOf)];
}

/** El trozo de query string del año, vacío cuando no aplica. */
export function asOfQS(
  fuente: string | null | undefined,
  asOf: string | null | undefined,
): string {
  const efectivo = asOfEfectivo(fuente, asOf);
  return efectivo ? `&asOf=${encodeURIComponent(efectivo)}` : "";
}
