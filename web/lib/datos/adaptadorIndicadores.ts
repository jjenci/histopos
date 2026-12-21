// ─────────────────────────────────────────────────────────────────────────────
// EL ADAPTADOR de `/api/indicadores` sobre la ruta general del dato (generalización, fase 4, D3; desde
// D6a, solo traducción de forma). La rama de valores de `/api/indicadores` no resuelve nada por su
// cuenta: traduce la pregunta de hoy a una `PeticionDatos` (`peticionDeIndicadores`, la MISMA que hace
// el punto único del cliente), la sirve `servirDatos` (`servir.ts`, con toda la herencia: lo de hoy,
// `herencia.ts`) y vuelve la respuesta a la forma de hoy (`aRespuestaIndicadores`, la misma función
// pura que usa el cliente: `lib/core/respuestaIndicadores.ts`). Lo único que pone aquí es lo que el
// cliente no pide y la petición de hoy no dice:
//
//   · DÓNDE (`dondeDeNivel`): la pregunta de hoy no tiene ámbito. Un nivel de una escalera
//     (`geo.ambito_cartografia`, sus peldaños y los niveles propios del ámbito) se sirve en el ámbito y
//     la cartografía de esa escalera; cualquier otro, en el ámbito más alto que lo declara en
//     `geo.nivel_local` (la raíz: sin filtro de ámbito, como hoy, que no lo tenía); el que no se declara
//     en ninguna (el del Mundo, o uno que no es del dato), en la raíz. El cliente lleva el de su vista.
//   · LA FORMA: el orden de las filas por código (`ordenPorCodigo`) y el `serieId` de cada fila cuando
//     varias series alimentan la respuesta (`detalleSeries`), para que la misma petición dé el mismo
//     cuerpo y la misma ETag que hoy; el eco del nivel tal cual llegó; con `procedencia=1`, las fuentes
//     de hoy (`getFuentesDeConsulta`, que sigue para `/api/procedencia`; nadie más las pide a esta ruta).
//   · LO QUE NO CABE EN EL CONTRATO: una etiqueta sin año o del año 0 (la coordenada de tiempo no los
//     admite): vacío, con la licencia y la resolución que hoy se declaraban.
//   · Los errores de la petición de `/api/datos` (un indicador que no existe, un 404): vacío, como hoy
//     (`respuestaDeError`). El 451 es el de `licencia.ts`, decidido sobre las series que se sirven: sube
//     como `LicenciaDenegada`; un 503 sube (nunca un 200 vacío, que se cachearía un día).
// Se va con la rama de valores (D12).
// ─────────────────────────────────────────────────────────────────────────────

import { escribirClave } from "@/lib/core/clave";
import { esAutocompletable } from "@/lib/core/indicadores";
import { metaIndicador } from "@/lib/core/metaDato";
import {
  aRespuestaIndicadores,
  leerEtiqueta,
  peticionDeIndicadores,
  respuestaDeError,
  respuestaVacia,
  type ConsultaIndicadores,
  type RespuestaIndicadores,
} from "@/lib/core/respuestaIndicadores";
import { esAnio } from "@/lib/core/tiempo";
import type { FuenteEnUso } from "@/lib/types";
import { getFuentesDeConsulta } from "@/lib/queries";
import { leerEscaleras, type EscaleraDato } from "@/lib/territorios/escaleraDato";
import { leerGeoCatalogo, type GeoCatalogo } from "./contexto";
import { HERENCIA, enEscaleraDeHoy, type Herencia } from "./herencia";
import { edicionDeHoy, licenciaDeEdicion, nivelDelDatoDeHoy, referenciaDeHoy, resolucionSinNivel } from "./hoy";
import { fichaIndicador } from "./resolver";
import { ErrorDatos, servirDatos } from "./servir";

export type { ConsultaIndicadores, ItemIndicador, RespuestaIndicadores } from "@/lib/core/respuestaIndicadores";

type Textos = Record<string, string>;

// ─── Dónde se sirve un nivel ─────────────────────────────────────────────────

/** El ámbito (su entidad), la cartografía y el nivel del dato con que se sirve un `nivel=` de hoy. */
export interface DondeNivel {
  ambito: number;
  cartografia: string;
  nivel: string;
}

const porTexto = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Dónde se sirve un `nivel=` de hoy (ver la cabecera), o `null` si el nivel no es un nivel del dato
 * (`indicadores.nivel_esquema`) o no hay raíz. El nivel va tal cual: el nombre de la raíz como una
 * unidad lo traduce `servirDatos` (herencia `nivelDeLaRaizComoUnidad`). Pura.
 */
export function dondeDeNivel(nivel: string, geo: GeoCatalogo, escaleras: readonly EscaleraDato[]): DondeNivel | null {
  const n = geo.niveles.get(nivel);
  if (!n) return null;
  for (const e of [...escaleras].sort((a, b) => a.ambito - b.ambito)) {
    if (e.niveles.includes(nivel) || e.propios.includes(nivel)) return { ambito: e.ambito, cartografia: e.cartografia, nivel };
  }
  const base = n.aliasDe ?? nivel;
  // La profundidad del ámbito que declara la fila: la más alta primero (la raíz), luego la cartografía.
  const deAmbito = (l: GeoCatalogo["locales"][number]) => l.profundidad - l.rel;
  const locales = geo.locales
    .filter((l) => l.nivel === base)
    .sort((a, b) => deAmbito(a) - deAmbito(b) || porTexto(a.cartografia, b.cartografia) || a.ambito - b.ambito);
  if (locales[0]) return { ambito: locales[0].ambito, cartografia: locales[0].cartografia, nivel };
  const raiz = dondeDeLaRaiz(geo);
  return raiz ? { ...raiz, nivel } : null;
}

/** La raíz y su primera cartografía (la del primer nivel que declara), o `null` sin raíz. Pura. */
export function dondeDeLaRaiz(geo: GeoCatalogo): { ambito: number; cartografia: string } | null {
  if (geo.raiz === null) return null;
  const deRaiz = geo.locales
    .filter((l) => l.ambito === geo.raiz)
    .sort((a, b) => a.rel - b.rel || porTexto(a.cartografia, b.cartografia));
  return deRaiz[0] ? { ambito: geo.raiz, cartografia: deRaiz[0].cartografia } : null;
}

// ─── La orquestación ─────────────────────────────────────────────────────────

/**
 * Sirve una consulta de valores de hoy con la ruta general (ver la cabecera). Lanza `LicenciaDenegada`
 * (la ruta da el 451 de `licencia.ts`) y los errores de `servirDatos` que no son de la petición (la BD,
 * el turno de las grandes: un 503 sube, nunca se sirve vacío). `herencia`: la de defecto (lo de hoy);
 * los tests la cambian.
 */
export async function servirIndicadores(c: ConsultaIndicadores, herencia: Herencia = HERENCIA): Promise<RespuestaIndicadores> {
  const [geo, escaleras] = await Promise.all([leerGeoCatalogo(), leerEscaleras()]);
  // Un nivel que no es del dato se sirve en la raíz: lo contesta la herencia `nivelSinDatoComoHoy`.
  const donde = dondeDeNivel(c.nivel, geo, escaleras) ?? (() => {
    const raiz = dondeDeLaRaiz(geo);
    return raiz ? { ...raiz, nivel: c.nivel } : null;
  })();
  const peticion = donde
    ? peticionDeIndicadores(c, { ambito: escribirClave({ id: donde.ambito }), cartografia: donde.cartografia, nivel: donde.nivel })
    : null;
  if (!peticion) return noCabe(c, geo, escaleras, herencia);
  let r;
  try {
    r = await servirDatos(peticion, { herencia, detalleSeries: true, ordenPorCodigo: true });
  } catch (e) {
    // Lo que no es de la petición (un 503: la BD, sin metadatos) sube: un 200 vacío se cachearía un día.
    if (e instanceof ErrorDatos && e.estado !== 503) return respuestaDeError(c, e.estado);
    throw e;
  }
  if (!c.procedencia) return aRespuestaIndicadores(r, c, { serieId: true });
  // Las fuentes se piden con el periodo servido (el de la respuesta), como hoy.
  const sin = aRespuestaIndicadores(r, c, { serieId: true });
  const nivelDato = Object.keys(r.medidas[0]?.porNivel ?? {})[0] ?? c.nivel;
  return aRespuestaIndicadores(r, c, {
    serieId: true,
    fuentes: await fuentesComoHoy(c, await dimensionesDeHoy(c, nivelDato, herencia), sin.resolucion, sin.periodo),
  });
}

/** La expresión servida como hoy (con la referencia de la época sustituida si no hay series así). */
async function dimensionesDeHoy(c: ConsultaIndicadores, nivelDato: string, herencia: Herencia): Promise<Textos | undefined> {
  if (!metaIndicador(c.indicador) || !herencia.referenciaComoHoy) return c.dimensiones;
  const agregable = c.completar && (!herencia.completarSoloEnEscaleraDeHoy || await enEscaleraDeHoy(nivelDato))
    && esAutocompletable(c.indicador, c.dimensiones);
  return (await referenciaDeHoy(await fichaIndicador(c.indicador), c, nivelDato, agregable)).dimensiones;
}

/**
 * Lo que no cabe en el contrato (una etiqueta sin año o del año 0, o una BD sin raíz): vacío, con la
 * licencia y la resolución que hoy se declaraban (un año 0: `sinDato`, nadie lo tiene).
 */
async function noCabe(c: ConsultaIndicadores, geo: GeoCatalogo, escaleras: readonly EscaleraDato[], herencia: Herencia): Promise<RespuestaIndicadores> {
  if (!metaIndicador(c.indicador)) return respuestaDeError(c, 404);
  const ficha = await fichaIndicador(c.indicador);
  const etiqueta = leerEtiqueta(c.periodo);
  const donde = dondeDeNivel(c.nivel, geo, escaleras);
  const nivelDato = donde ? (herencia.nivelDeLaRaizComoUnidad ? await nivelDelDatoDeHoy(donde.nivel) : donde.nivel) : c.nivel;
  const completarHoy = c.completar && donde !== null && (!herencia.completarSoloEnEscaleraDeHoy || await enEscaleraDeHoy(nivelDato));
  const agregable = completarHoy && esAutocompletable(c.indicador, c.dimensiones);
  const { dimensiones: dims, referencia } = await referenciaDeHoy(ficha, c, nivelDato, agregable);
  const anio = etiqueta.tipo !== "ultimo" && etiqueta.tipo !== "sinAnio" ? etiqueta.anio : null;
  const resolucion = anio !== null && !esAnio(anio)
    ? await resolucionSinNivel(ficha, c, dims, anio, referencia, !donde ? c.nivel : agregable ? null : nivelDato)
    : undefined;
  const fuente = resolucion ? (resolucion.usada ?? resolucion.preferida)?.sourceId ?? null : null;
  const sourceId = fuente ?? await edicionDeHoy(ficha, dims, resolucion ? {} : c, c.completar ? null : nivelDato);
  return respuestaVacia(c, { licencia: licenciaDeEdicion(ficha, sourceId), ...(resolucion ? { resolucion } : {}), referencia });
}

/**
 * Las fuentes de `procedencia=1` como hoy (`getFuentesDeConsulta`, que sigue para `/api/procedencia`):
 * las del nivel pedido, sin lo reconstruido, en la edición y el periodo que sirve el año pedido (o, sin
 * él, las de la edición fijada, el dataset o la titular), con todas las series de la variante (no solo
 * las que sirven una fila). Nadie la pide a esta ruta salvo la red de paridad; se va con ella (D12).
 */
async function fuentesComoHoy(
  c: ConsultaIndicadores,
  dims: Textos | undefined,
  resolucion: RespuestaIndicadores["resolucion"],
  periodo: string | null,
): Promise<FuenteEnUso[]> {
  const usada = resolucion?.usada ?? resolucion?.preferida;
  return getFuentesDeConsulta(c.indicador, c.nivel, {
    ...(c.variante ? { variante: c.variante } : {}),
    ...(dims && Object.keys(dims).length > 0 ? { dimensiones: dims } : {}),
    ...(resolucion
      ? { fuente: usada?.sourceId ?? null, periodo }
      : { fuente: c.fuente ?? null, dataset: c.dataset ?? null, ...(c.periodo !== undefined ? { periodo: c.periodo } : {}) }),
  });
}
