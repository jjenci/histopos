/**
 * DE DÓNDE SALE UN DATO ELECTORAL (fase 5, P6c): la fuente de los resultados de una elección, su
 * licencia y su atribución, de la RUTA GENERAL DEL DATO (`/api/datos` con `procedencia=1`), como las de
 * cualquier indicador: la `FuenteDataset` de la edición que sirve los votos (`medidas[].fuentes`). La
 * leen la ficha de linaje de un campo electoral (`CreditosDominio.procedenciaCampo`), los créditos del
 * mapa (`creditos.ts`), la línea de la circunscripción del Inspector y los ⓘ de los paneles. Una
 * consulta por elección, compartida por todos (la misma clave): una petición al cargar el mapa, ninguna
 * más al abrir una ficha.
 *
 *   · QUÉ SE PIDE: los votos de la elección (su jurisdicción, en su fecha) en el primer nivel de su raíz,
 *     reconstruidos de abajo arriba (en España, 19 filas): lo justo para que la respuesta nombre la
 *     edición, sin depender de lo que se mira.
 *   · LA RUTA VIEJA (`/api/procedencia?kind=electoral`), solo donde el resultado tampoco va por la general
 *     (la elección que no se simula, como en `baseProvincial.ts`), si la general no nombra la fuente que
 *     declara el catálogo, o sin la lista de elecciones, la raíz o el catálogo. Y el ÍNDICE de fuentes
 *     por el que se llegó a la primaria (119) sigue saliendo de ella (no entra en P6c): solo se pide si
 *     el catálogo dice que la elección tiene uno (`fuente_indice`), y la ruta decide si se acredita.
 */
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { urlDatos, type PeticionDatos, type RespuestaDatos } from "@/lib/core/datos";
import type { ProcedenciaDominio } from "@/lib/core/linaje";
import { tiempoDeInstante } from "@/lib/core/tiempo";
import { localeDelDocumento } from "@/lib/i18n";
import { errorHttp } from "@/lib/query/errorHttp";
import { consultaJerarquiaMundo, consultaUbicaciones } from "@/lib/query/territorio/nivelServido";
import type { FuenteDataset } from "@/lib/types";
import { capacidadesEleccion } from "./capacidades";
import { periodoDelCatalogo } from "./catalogo";
import { MEDIDA } from "./celdas";
import { EJE } from "./servidor/periodos";
import { CONSULTA_ELECCIONES } from "./tiempo";

/**
 * La fuente de los resultados de una elección y, en las de fuera, el índice de Poliwave por el que se
 * llegó a su fuente primaria (119).
 */
export interface FuenteEleccion {
  fuente: FuenteDataset | null;
  indice?: FuenteDataset | null;
}

/** La procedencia de una elección no cambia mientras la app está abierta. */
const STALE = 60 * 60 * 1000;

async function pedir<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw errorHttp(r.status, url);
  return r.json() as Promise<T>;
}

/** `Promise` de `x`, o `null` si falla. */
const oNulo = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

const urlVieja = (eleccionId: string) => `/api/procedencia?kind=electoral&eleccion=${encodeURIComponent(eleccionId)}`;

/**
 * La petición de la procedencia de una elección a `/api/datos`: sus votos en el primer nivel de su
 * raíz (`nivelDato`), con `completar` y `procedencia=1`. Pura; `null` si la fecha no vale.
 */
export function peticionProcedenciaEleccion(p: {
  jurisdiccion: string | null;
  fecha: string;
  raiz: string;
  cartografia: string;
  nivel: string;
}): PeticionDatos | null {
  const tiempo = tiempoDeInstante(p.fecha);
  if (!tiempo) return null;
  return {
    medidas: [{ indicador: MEDIDA.votos, ...(p.jurisdiccion ? { dimensiones: { [EJE.jurisdiccion]: p.jurisdiccion } } : {}) }],
    ambito: p.raiz,
    cartografia: p.cartografia,
    nivel: p.nivel,
    eje: { tipo: "corte", tiempo },
    completar: true,
    procedencia: true,
  };
}

/** La fuente `sourceId` entre las que nombra una respuesta con `procedencia=1`, sin lo que la respuesta añade. */
export function fuenteDeLaRespuesta(r: RespuestaDatos, sourceId: string): FuenteDataset | null {
  for (const m of r.medidas) {
    const f = m.fuentes?.find((x) => x.sourceId === sourceId);
    if (f) return f;
  }
  return null;
}

/** Por `/api/datos`; `null` = esta elección va por la ruta vieja (ver la cabecera). */
async function porLaRutaDelDato(eleccionId: string, client: QueryClient): Promise<FuenteEleccion | null> {
  const elecciones = await oNulo(client.ensureQueryData(CONSULTA_ELECCIONES));
  const e = (Array.isArray(elecciones) ? elecciones : []).find((x) => x.id === eleccionId) ?? null;
  if (!e?.pais_clave || capacidadesEleccion(e).reparto !== "simulado") return null;
  const periodo = periodoDelCatalogo(eleccionId);
  if (!periodo) return null;
  const indice = periodo.fuente_indice
    ? oNulo(pedir<FuenteEleccion>(urlVieja(eleccionId))).then((x) => x?.indice ?? null)
    : Promise.resolve(null);
  // Sin fuente declarada no hay nada que acreditar (como hoy: la ruta vieja tampoco la encuentra).
  if (!periodo.fuente) {
    const ix = await indice;
    return ix ? { fuente: null, indice: ix } : { fuente: null };
  }
  // La raíz con sus niveles: la deja en la caché la jerarquía del arranque (`consultaJerarquiaMundo`,
  // `ambitosPropios`), así que se espera a ella (ya en vuelo) antes de pedirla: ninguna petición más.
  const locale = localeDelDocumento();
  await oNulo(client.ensureQueryData(consultaJerarquiaMundo(locale)));
  const ub = await oNulo(client.ensureQueryData(consultaUbicaciones(e.pais_clave, null, locale)));
  const nivel = ub?.niveles?.[0]?.nivelDato;
  if (!ub?.cartografia || !nivel) return null;
  const peticion = peticionProcedenciaEleccion({
    jurisdiccion: e.jurisdiccion_id ?? null,
    fecha: e.fecha,
    raiz: e.pais_clave,
    cartografia: ub.cartografia.id,
    nivel,
  });
  if (!peticion) return null;
  const [r, ix] = await Promise.all([oNulo(pedir<RespuestaDatos>(urlDatos(peticion))), indice]);
  const fuente = r ? fuenteDeLaRespuesta(r, periodo.fuente) : null;
  if (!fuente) return null;
  return ix ? { fuente, indice: ix } : { fuente };
}

/**
 * La consulta de la procedencia de una elección: la de los créditos del dominio, la ficha de linaje de
 * un campo electoral y los ⓘ de los paneles, que así comparten la caché. React Query le pasa su
 * cliente; sin él (quien la llame a mano), la ruta vieja.
 */
export function consultaProcedenciaEleccion(eleccionId: string) {
  return {
    queryKey: ["procedencia", "eleccion", eleccionId] as const,
    queryFn: async (ctx?: { client?: QueryClient }): Promise<FuenteEleccion> =>
      (ctx?.client ? await porLaRutaDelDato(eleccionId, ctx.client) : null) ?? pedir<FuenteEleccion>(urlVieja(eleccionId)),
    staleTime: STALE,
  };
}

/** La procedencia de los resultados de una elección (su fuente y, si la tiene, su índice). */
export function useFuenteEleccion(eleccionId: string | null, enabled = true) {
  return useQuery({
    ...consultaProcedenciaEleccion(eleccionId ?? ""),
    enabled: enabled && !!eleccionId,
  });
}

/**
 * Cómo dice la ficha de linaje de dónde sale un campo electoral (votos, censo, participación…): la
 * fuente de la elección, sin serie ni captura (lo electoral no pasa por el raw lake), con los textos de
 * siempre.
 */
export function procedenciaCampoElectoral(respuesta: FuenteEleccion | null | undefined): ProcedenciaDominio {
  return {
    fuente: respuesta?.fuente ?? null,
    claveRotulo: "nucleo.linaje.electoral",
    claveSinFuente: "procedencia.ficha.eleccionSinFuente",
    claveNota: "analisis.linaje.electoralFueraLake",
  };
}
