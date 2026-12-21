/**
 * LA FORMA DE `/api/indicadores` DESDE `/api/datos` (generalización, fase 4, D6a). Puro: lo comparten
 * el adaptador de la ruta vieja (`lib/datos/adaptadorIndicadores.ts`) y el punto único del cliente
 * (`useIndicadorData`), que desde D6a pide `/api/datos` y sigue entregando a todo lo de abajo la forma
 * de siempre (`IndicadorResponse`). Así la ruta vieja y el cliente dan, por construcción, el MISMO
 * cuerpo para la misma pregunta: los dos piden `servirDatos` con la petición de `peticionDeIndicadores`
 * (cambia solo dónde: el adaptador adivina el ámbito por el nombre del nivel, el cliente lleva el de su
 * vista) y vuelven la respuesta con `aRespuestaIndicadores`.
 *
 * Lo de HOY que la respuesta del contrato no dice (la licencia que se declaraba, el periodo que se
 * ecoaba sin filas) lo pone `servirDatos` en `MedidaEnNivel.hoy` mientras sus interruptores de
 * herencia sigan encendidos (`lib/datos/herencia.ts`); aquí solo se traduce. Lo que es solo de la
 * forma de la ruta vieja (el `serieId` de cada fila, el orden por código, el eco del nivel, las fuentes
 * de `procedencia=1`) lo pide el adaptador como opción y el cliente no lo usa.
 *
 * LA PREGUNTA: la de `/api/indicadores` (`ConsultaIndicadores`). Su `periodo` es una ETIQUETA
 * (`2024`, `2024-T2`, `2024-M06`, `2024-06-30`): se pide su día (`t`) con su frecuencia en la medida
 * (`tiempoDeEtiqueta`), que con la herencia `etiquetaComoHoy` lee el servidor como la etiqueta de hoy
 * (si la edición elegida no la tiene, el último periodo de su año). Una etiqueta sin año o del año 0 no
 * cabe en el contrato (`null`): solo la ruta vieja la recibe, y la contesta su adaptador.
 *
 * Nada de aquí nombra un indicador, un nivel, una fuente ni un dominio.
 */
import type { FuenteEnUso, LicenciaConsulta } from "@/lib/types";
import { claveDePedida, ubicacionDeFila, type MedidaEnNivel, type MedidaPedida, type PeticionDatos, type RespuestaDatos } from "./datos";
import type { Procedencia } from "./procedencia";
import { referenciaAServir, type ResolucionFuente, type SustitucionReferencia } from "./resolucionFuente";
import { anioDeEtiqueta as anioDelTexto, esEtiquetaDeAnio, esEtiquetaDeDia, FRECUENCIAS_SUBANUALES } from "./etiquetaPeriodo";
import { esAnio, intervaloDePeriodo, tiempoDeAnio, tiempoDePeriodo, type Frecuencia, type Tiempo } from "./tiempo";

type Textos = Record<string, string>;

/** Una pregunta de valores de `/api/indicadores` (la de la ruta, ya validada; o la del cliente). */
export interface ConsultaIndicadores {
  /** El indicador (en la ruta vieja, con el alias ya resuelto). */
  indicador: string;
  /** La expresión pedida (`dim`). */
  dimensiones?: Textos;
  /** El recorte de metadata cruda (`variante`). */
  variante?: Textos;
  /** El nivel tal y como llega: es el eco de la respuesta. */
  nivel: string;
  /** La etiqueta de periodo pedida. */
  periodo?: string;
  fuente?: string;
  dataset?: string;
  completar: boolean;
  procedencia: boolean;
  /** Cada fila con su entidad (`entidad=1`). */
  entidad: boolean;
}

/** Una fila de hoy. El orden de las claves es el de hoy. */
export interface ItemIndicador {
  clave: string;
  entidad_id?: number;
  valor: number;
  serieId?: number;
  procedencia?: Procedencia;
}

/** La respuesta de valores de hoy. El orden de las claves es el de hoy. */
export interface RespuestaIndicadores {
  indicador: string;
  nivel: string;
  periodo: string | null;
  fuente: string | null;
  dataset: string | null;
  items: ItemIndicador[];
  licencia?: LicenciaConsulta;
  fuentes?: FuenteEnUso[];
  resolucion?: ResolucionFuente;
  referencia?: SustitucionReferencia;
}

// ─── La etiqueta ─────────────────────────────────────────────────────────────

/** Qué tiempo pide un `periodo=` de hoy. */
export type EtiquetaPedida =
  /** Sin `periodo`: lo último. */
  | { tipo: "ultimo" }
  /** Un año (o una etiqueta de un año que no es de ninguna frecuencia: hoy, el último periodo del año). */
  | { tipo: "anio"; anio: number }
  /** Un semestre, un trimestre o un mes. */
  | { tipo: "sub"; anio: number; frecuencia: Frecuencia }
  /** Un día: diaria o semanal, según la serie que tenga la etiqueta (eso lo sabe el servidor). */
  | { tipo: "dia"; anio: number }
  /** No empieza por un año: hoy no se resolvía (vacío). */
  | { tipo: "sinAnio" };

/** La frecuencia con la que viaja la etiqueta de un día: el servidor la lee como «la de la serie que la tiene». */
export const FRECUENCIA_DE_DIA: Frecuencia = "diaria";

/**
 * Lee un `periodo=` de hoy (ver `EtiquetaPedida`). Es una etiqueta que solo llega como TEXTO (la del
 * estado o la de la ruta vieja): su forma la dice la gramática (`lib/core/etiquetaPeriodo.ts`).
 */
export function leerEtiqueta(periodo: string | undefined): EtiquetaPedida {
  if (periodo === undefined) return { tipo: "ultimo" };
  const anio = anioDelTexto(periodo);
  if (anio === null) return { tipo: "sinAnio" };
  if (esEtiquetaDeAnio(periodo)) return { tipo: "anio", anio };
  const sub = FRECUENCIAS_SUBANUALES.find((f) => intervaloDePeriodo(periodo, f) !== null);
  if (sub) return { tipo: "sub", anio, frecuencia: sub };
  if (esEtiquetaDeDia(periodo) && intervaloDePeriodo(periodo, "diaria")) return { tipo: "dia", anio };
  return { tipo: "anio", anio };
}

/** El año de una etiqueta (el de su corte), o `null` sin etiqueta (lo último) o si no lo tiene. */
export function anioDeEtiqueta(e: EtiquetaPedida): number | null {
  return e.tipo === "ultimo" || e.tipo === "sinAnio" ? null : e.anio;
}

/**
 * El tiempo que se pide por una etiqueta y, si es de dentro del año, la frecuencia CON LA QUE SE
 * ESCRIBE (la suya; la de un día viaja como `FRECUENCIA_DE_DIA`): con la herencia `etiquetaComoHoy`,
 * el servidor no la usa para elegir series, sino para saber qué etiqueta se pidió. `null` = no cabe
 * en el contrato (sin año, o el año 0, que la coordenada de tiempo no admite).
 */
export function tiempoDeEtiqueta(e: EtiquetaPedida, periodo: string | undefined): { tiempo: Tiempo; frecuencia?: Frecuencia } | null {
  switch (e.tipo) {
    case "ultimo":
      return { tiempo: { anio: null, instante: null } };
    case "sinAnio":
      return null;
    case "anio":
      return esAnio(e.anio) ? { tiempo: tiempoDeAnio(e.anio) } : null;
    case "sub":
    case "dia": {
      if (!esAnio(e.anio)) return null;
      const f = e.tipo === "sub" ? e.frecuencia : FRECUENCIA_DE_DIA;
      const t = tiempoDePeriodo(periodo!, f);
      return t && t.instante !== null ? { tiempo: t, frecuencia: f } : { tiempo: tiempoDeAnio(e.anio) };
    }
  }
}

/** Dónde se pide: el ámbito (su token), la cartografía y el nivel del dato. */
export interface DondePedir {
  ambito: string;
  cartografia: string;
  nivel: string;
}

/**
 * La petición de `/api/datos` de una pregunta de hoy, en un ámbito y una cartografía. `null` si la
 * pregunta no cabe en el contrato (una etiqueta sin año o del año 0). `procedencia` no viaja: la de
 * `/api/indicadores` es la de su adaptador (`fuentes` como hoy), y el cliente no la pide.
 */
export function peticionDeIndicadores(c: ConsultaIndicadores, donde: DondePedir): PeticionDatos | null {
  const t = tiempoDeEtiqueta(leerEtiqueta(c.periodo), c.periodo);
  if (!t) return null;
  const medida: MedidaPedida = {
    indicador: c.indicador,
    ...(c.dimensiones && Object.keys(c.dimensiones).length > 0 ? { dimensiones: c.dimensiones } : {}),
    ...(c.variante ? { variante: c.variante } : {}),
    ...(c.fuente ? { fuente: c.fuente } : {}),
    ...(c.dataset ? { dataset: c.dataset } : {}),
    ...(t.frecuencia ? { frecuencia: t.frecuencia } : {}),
  };
  return {
    medidas: [medida],
    ambito: donde.ambito,
    cartografia: donde.cartografia,
    nivel: donde.nivel,
    eje: { tipo: "corte", tiempo: t.tiempo },
    ...(c.completar ? { completar: true } : {}),
  };
}

// ─── La respuesta ────────────────────────────────────────────────────────────

/** Lo que solo pide la ruta vieja (su forma): el `serieId` de cada fila y las fuentes de `procedencia=1`. */
export interface FormaVieja {
  /**
   * Cada fila con el id de su serie cuando varias series alimentan la respuesta (salvo lo reconstruido
   * por la escalera). Necesita la respuesta con una entrada de `series` por serie (`detalleSeries`).
   */
  serieId?: boolean;
  /** Con `procedencia=1`, las fuentes de hoy (`getFuentesDeConsulta`, en el servidor). */
  fuentes?: FuenteEnUso[];
  /**
   * Las ubicaciones sueltas de la petición (`u=`: los miembros de otro nivel de la vista, fase 4, D6b), por
   * su clave (`id:N`). Sus filas son de OTRO nivel y no entran aquí (las lee `respuestaDeFuera`); y si el
   * nivel pedido no está entre los servidos (la raíz como unidad, servida con el nombre de su nivel del
   * dato), el servido es el que no es de ellas.
   */
  fuera?: readonly string[];
}

/** Los niveles servidos de las ubicaciones sueltas `fuera` (por su entidad). */
function nivelesDeFuera(r: RespuestaDatos, fuera: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  if (fuera.size === 0) return out;
  for (const u of r.ubicaciones) if (fuera.has(`id:${u.entidad}`)) out.add(u.nivel);
  return out;
}

/**
 * El nivel del dato servido: el pedido si es una clave de `porNivel`; si no, la única que hay sin contar
 * las de las ubicaciones sueltas (`deFuera`).
 */
function nivelServido(porNivel: Readonly<Record<string, MedidaEnNivel>>, pedido: string, deFuera?: ReadonlySet<string>): string {
  if (porNivel[pedido]) return pedido;
  const claves = Object.keys(porNivel).filter((k) => !deFuera?.has(k));
  return claves.length === 1 ? claves[0]! : pedido;
}

/**
 * La respuesta del contrato en la forma de hoy, para la pregunta `c` (su primera medida en su nivel).
 * Sin `MedidaEnNivel.hoy` (los interruptores apagados), la licencia es la de la serie que sirve la
 * primera fila (o ninguna) y el periodo, el servido.
 */
export function aRespuestaIndicadores(r: RespuestaDatos, c: ConsultaIndicadores, forma: FormaVieja = {}): RespuestaIndicadores {
  const medida = r.medidas[0];
  const nivelDato = medida ? nivelServido(medida.porNivel, c.nivel, nivelesDeFuera(r, new Set(forma.fuera ?? []))) : c.nivel;
  const enNivel: MedidaEnNivel | undefined = medida?.porNivel[nivelDato];
  // Las filas de la medida en el nivel, en el orden en que llegan, con código.
  const filas: number[] = [];
  for (let i = 0; i < r.filas.s.length; i++) {
    const se = r.series[r.filas.s[i]!];
    const ub = r.ubicaciones[ubicacionDeFila(r.filas, i)];
    if (!se || se.medida !== 0 || !ub || ub.nivel !== nivelDato || !ub.codigo) continue;
    filas.push(i);
  }
  // `serieId` solo cuando varias series alimentan la respuesta, y nunca en lo reconstruido por la escalera.
  let conSerie = false;
  if (forma.serieId && enNivel?.completado?.hecho !== true) {
    const series = new Set<number>();
    for (const i of filas) {
      const s = r.series[r.filas.s[i]!]!.serie;
      if (s !== null) series.add(s);
    }
    conSerie = series.size > 1;
  }
  const items: ItemIndicador[] = filas.map((i) => {
    const ub = r.ubicaciones[ubicacionDeFila(r.filas, i)]!;
    const se = r.series[r.filas.s[i]!]!;
    const o = r.filas.o?.[i];
    return {
      clave: ub.codigo,
      ...(c.entidad ? { entidad_id: ub.entidad } : {}),
      valor: r.filas.v[i]!,
      ...(conSerie && se.serie !== null ? { serieId: se.serie } : {}),
      ...(o ? { procedencia: o } : {}),
    };
  });

  const anio = anioDeEtiqueta(leerEtiqueta(c.periodo));
  const resolucion = anio !== null ? enNivel?.resolucion[anio] : undefined;
  const servido = filas.length > 0 ? (enNivel?.periodoServido ?? null) : null;
  // El periodo: con `periodo`, el servido si alguna edición tiene el año (o el pedido tal cual); sin él,
  // el servido (o el que hoy se ecoaba aunque no hubiera filas).
  const periodo = c.periodo !== undefined
    ? (resolucion?.usada ? (servido ?? c.periodo) : c.periodo)
    : enNivel?.hoy?.periodo !== undefined ? enNivel.hoy.periodo : servido;
  const licencia = enNivel?.hoy?.licencia !== undefined
    ? enNivel.hoy.licencia
    : (() => {
        const primera = filas[0];
        if (primera === undefined) return null;
        const se = r.series[r.filas.s[primera]!]!;
        return { fuente: se.sourceId, ...se.licencia };
      })();
  const referencia = enNivel?.referencia;
  return {
    indicador: medida?.indicador ?? c.indicador,
    nivel: c.nivel,
    periodo,
    fuente: c.fuente ?? null,
    dataset: c.dataset ?? null,
    items,
    ...(licencia ? { licencia } : {}),
    ...(c.procedencia ? { fuentes: forma.fuentes ?? [] } : {}),
    ...(resolucion ? { resolucion } : {}),
    ...(referencia ? { referencia } : {}),
  };
}

/**
 * Lo de las ubicaciones sueltas (`u=`, los miembros de otro nivel de la vista: fase 4, D6b) en la forma de
 * hoy: una fila por miembro con dato, por la clave con que la vista lo nombra (`id:N`, la de `fuera`),
 * cada una servida en SU nivel (su fuente y su periodo). Sin la resolución del año (es la del nivel
 * pedido, la de la respuesta de la vista); el periodo y la licencia, los del nivel de la primera fila.
 * Vacía si no se pidió ninguna. `pedidas`: los miembros con que se pidió `r`, si no son `fuera` (una
 * respuesta de antes que hace de reserva mientras llega la de los miembros nuevos): de ellos sale cuál es
 * el nivel de la vista. Pura.
 */
export function respuestaDeFuera(
  r: RespuestaDatos,
  c: ConsultaIndicadores,
  fuera: readonly string[],
  pedidas: readonly string[] = fuera,
): RespuestaIndicadores {
  const quien = new Set(fuera);
  const medida = r.medidas[0];
  const nivelDato = medida ? nivelServido(medida.porNivel, c.nivel, nivelesDeFuera(r, pedidas === fuera ? quien : new Set(pedidas))) : c.nivel;
  const items: ItemIndicador[] = [];
  let primera: number | null = null;
  if (quien.size > 0) {
    for (let i = 0; i < r.filas.s.length; i++) {
      const se = r.series[r.filas.s[i]!];
      const ub = r.ubicaciones[ubicacionDeFila(r.filas, i)];
      if (!se || se.medida !== 0 || !ub || ub.nivel === nivelDato) continue;
      const clave = `id:${ub.entidad}`;
      if (!quien.has(clave)) continue;
      primera ??= i;
      const o = r.filas.o?.[i];
      items.push({ clave, valor: r.filas.v[i]!, ...(o ? { procedencia: o } : {}) });
    }
  }
  const ub = primera !== null ? r.ubicaciones[ubicacionDeFila(r.filas, primera)] : undefined;
  const enNivel = ub ? medida?.porNivel[ub.nivel] : undefined;
  const licencia = enNivel?.hoy?.licencia !== undefined
    ? enNivel.hoy.licencia
    : primera !== null
      ? (() => {
          const se = r.series[r.filas.s[primera]!]!;
          return { fuente: se.sourceId, ...se.licencia };
        })()
      : null;
  return {
    indicador: medida?.indicador ?? c.indicador,
    nivel: c.nivel,
    periodo: enNivel?.periodoServido ?? null,
    fuente: c.fuente ?? null,
    dataset: c.dataset ?? null,
    items,
    ...(licencia ? { licencia } : {}),
  };
}


/**
 * SIN SERIE EN EL NIVEL (D6a): la respuesta de una medida que no tiene ninguna serie en el nivel (ni,
 * con `completar`, debajo) en el año `de`, vuelta la de OTRO año `a` sin preguntar al servidor. Sin serie
 * no hay nada que el año cambie: ni filas, ni periodo, ni edición (la resolución de un año que nadie
 * cubre es `sinDato`, con la preferida del orden, que no depende del año: `elegirFuente`), ni licencia;
 * solo el año de su `resolucion`. Es lo que evita las peticiones vacías del Inspector (los campos que el
 * municipio no publica) cada vez que se mueve el año. `null` si la respuesta no es eso (alguna fila,
 * alguna medida o algún nivel con otro estado) o no es de un año. `pedida` (sin la frecuencia de la
 * etiqueta, que aquí no cuenta) es la de la nueva pregunta.
 */
export function sinSerieEnOtroAnio(r: RespuestaDatos, de: number, a: number, pedida: MedidaPedida): RespuestaDatos | null {
  if (r.filas.s.length > 0 || r.medidas.length !== 1) return null;
  const m = r.medidas[0]!;
  const niveles = Object.entries(m.porNivel);
  if (niveles.length === 0 || niveles.some(([, n]) => n.estado !== "sin_serie_en_nivel")) return null;
  const porNivel = Object.fromEntries(niveles.map(([nivel, n]) => {
    const res = n.resolucion[de];
    return [nivel, { ...n, resolucion: res ? { [a]: { ...res, anio: a } } : {} }];
  }));
  return { ...r, medidas: [{ ...m, clave: claveDePedida(pedida), pedida, porNivel }] };
}

/**
 * Una respuesta sin filas, como la de hoy para lo que no se puede servir. `licencia`, `resolucion` y
 * `referencia` las da quien sabe (el adaptador, con la ficha del indicador); sin ellas, nada.
 */
export function respuestaVacia(
  c: ConsultaIndicadores,
  extra: { licencia?: LicenciaConsulta | null; resolucion?: ResolucionFuente; referencia?: SustitucionReferencia | null } = {},
): RespuestaIndicadores {
  return {
    indicador: c.indicador,
    nivel: c.nivel,
    periodo: c.periodo ?? null,
    fuente: c.fuente ?? null,
    dataset: c.dataset ?? null,
    items: [],
    ...(extra.licencia ? { licencia: extra.licencia } : {}),
    ...(c.procedencia ? { fuentes: [] } : {}),
    ...(extra.resolucion ? { resolucion: extra.resolucion } : {}),
    ...(extra.referencia ? { referencia: extra.referencia } : {}),
  };
}

/**
 * Lo que hoy respondía la ruta vieja cuando `/api/datos` contesta un error de la petición (no un 503
 * ni un 451, que suben tal cual): vacío. Un 404 es el de un indicador que no existe: hoy, vacío y sin
 * licencia, con la sustitución de la referencia de la época dicha igual (ninguna serie la tiene).
 */
export function respuestaDeError(c: ConsultaIndicadores, estado: number): RespuestaIndicadores {
  return respuestaVacia(c, estado === 404 ? { referencia: referenciaAServir(c.dimensiones, false).referencia } : {});
}
