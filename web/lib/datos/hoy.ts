// ─────────────────────────────────────────────────────────────────────────────
// LO QUE DECLARABA HOY `/api/indicadores` (generalización, fase 4; D3 lo escribió en su adaptador, D6a
// lo pasa aquí para que lo lea `servirDatos`): la licencia que se nombraba, la edición que hoy fijaba
// un `fuente=` o un `dataset=` sin año, la sustitución de la referencia de la época, la frecuencia de
// la etiqueta de un día y la resolución de un año que nadie cubre. Son las piezas de la HERENCIA
// (`herencia.ts`, cada una detrás de su interruptor): con todos encendidos, `/api/datos` con la
// petición del cliente da lo mismo que daba la ruta vieja; al apagar uno, cambian las dos a la vez.
// Solo en el servidor. Nada de aquí nombra un indicador, un nivel ni una fuente.
// ─────────────────────────────────────────────────────────────────────────────

import { contiene } from "@/lib/core/claveIndicador";
import { combinarFlagsDe, type FlagsLicencia } from "@/lib/core/licencias";
import {
  elegirFuente,
  pideReferenciaEpoca,
  referenciaAServir,
  type ResolucionFuente,
  type SustitucionReferencia,
} from "@/lib/core/resolucionFuente";
import type { Frecuencia } from "@/lib/core/tiempo";
import type { LicenciaConsulta } from "@/lib/types";
import { leerEscaleras, unidadDeLaRaiz } from "@/lib/territorios/escaleraDato";
import { leerGeoCatalogo } from "./contexto";
import { nivelesDebajoDeHoy, ordenDeHoy } from "./herencia";
import { bloqueoDe } from "./licencia";
import { casaExpresion, type FichaIndicador } from "./resolver";
import { flagsSinFuente } from "./sinFiltroDeFuente";

type Textos = Record<string, string>;

/** Los flags de TODAS las series del indicador en una edición (la regla de hoy), o `null` si no tiene. */
export function flagsDeEdicion(ficha: FichaIndicador, sourceId: string): FlagsLicencia | null {
  return combinarFlagsDe(ficha.grupos.filter((g) => g.sourceId === sourceId).map((g) => g.flags));
}

/**
 * La licencia que hoy declaraba una respuesta de una edición (`getLicenciaDeConsulta`): la de todas sus
 * series del indicador o, sin edición (`null`), la de las series del indicador de la clasificación más
 * cerrada, sin fuente. `null` si no hay ninguna serie.
 */
export function licenciaDeEdicion(ficha: FichaIndicador, sourceId: string | null): LicenciaConsulta | null {
  const flags = sourceId !== null ? flagsDeEdicion(ficha, sourceId) : flagsSinFuente(ficha);
  return flags ? { fuente: sourceId, ...flags } : null;
}

/**
 * La edición que hoy resolvía una consulta sin año (`resolverFuente`): la fijada; la primera de su
 * dataset con dato en cualquier nivel; o la primera del orden de hoy con dato en el nivel (sin nivel, en
 * cualquiera). `nivel` nulo = la preferencia comodín (hoy con `completar`).
 */
export async function edicionDeHoy(
  ficha: FichaIndicador,
  dims: Textos | undefined,
  pedido: { fuente?: string; dataset?: string },
  nivel: string | null,
): Promise<string | null> {
  if (pedido.fuente) return pedido.fuente;
  const orden = await ordenDeHoy(ficha.indicador, dims, null, nivel);
  const conDato = (sourceId: string, enNivel: string | null) =>
    ficha.catalogo.some((c) => c.sourceId === sourceId && (enNivel === null || c.nivel === enNivel)
      && casaExpresion(ficha.indicador, c.dimensiones, dims));
  if (pedido.dataset) {
    return orden.find((s) => ficha.ediciones.get(s)?.dataset === pedido.dataset && conDato(s, null)) ?? null;
  }
  return orden.find((s) => conDato(s, nivel)) ?? null;
}

/**
 * La referencia de la época como hoy (la ruta vieja la resolvía antes de todo, `hayExpresion` y
 * `referenciaAServir`): con `referencia=epoca` y ninguna celda del catálogo con esa expresión y esa
 * variante en el nivel (o, si `debajo`, en los de debajo de la escalera de hoy), la expresión sin el eje
 * (las fronteras actuales) y la sustitución. Un indicador sin ficha no tiene ninguna.
 */
export async function referenciaDeHoy(
  ficha: FichaIndicador | null,
  c: { indicador: string; dimensiones?: Textos; variante?: Textos },
  nivel: string,
  debajo: boolean,
): Promise<{ dimensiones: Textos | undefined; referencia: SustitucionReferencia | null }> {
  if (!pideReferenciaEpoca(c.dimensiones)) return { dimensiones: c.dimensiones, referencia: null };
  const niveles = debajo ? [nivel, ...(await nivelesDebajoDeHoy(nivel))] : [nivel];
  const hay = !!ficha && ficha.catalogo.some((x) =>
    niveles.includes(x.nivel) && contiene(x.metadata, c.variante ?? {}) && casaExpresion(c.indicador, x.dimensiones, c.dimensiones));
  return referenciaAServir(c.dimensiones, hay);
}

/**
 * La resolución de hoy de un año que nadie cubre (un nivel sin series, o un año que no existe): `sinDato`,
 * con la preferida del orden de hoy (`nivelPref`: el de la preferencia; nulo, la comodín). Sin edición que
 * cubra el año, si cubren el nivel no cambia nada (solo nombra la sustitución, que no hay).
 */
export async function resolucionSinNivel(
  ficha: FichaIndicador,
  pedido: { fuente?: string; dataset?: string },
  dims: Textos | undefined,
  anio: number,
  referencia: SustitucionReferencia | null,
  nivelPref: string | null,
): Promise<ResolucionFuente | undefined> {
  const orden = await ordenDeHoy(ficha.indicador, dims, pedido.fuente ?? null, nivelPref);
  if (orden.length === 0) return undefined;
  const candidatas = orden.flatMap((sourceId) => {
    const ed = ficha.ediciones.get(sourceId);
    if (!ed) return [];
    const flags = combinarFlagsDe(ficha.grupos
      .filter((g) => g.sourceId === sourceId && casaExpresion(ficha.indicador, g.dimensiones, dims))
      .map((g) => g.flags));
    return [{
      sourceId, dataset: ed.dataset, nombre: ed.nombre, vintage: ed.vintage, estado: ed.estado,
      servible: bloqueoDe(flags) === null, cubreNivel: false, cubreAnio: false,
    }];
  });
  const r = elegirFuente(candidatas, { sourceId: pedido.fuente ?? null, dataset: pedido.dataset ?? null, anio });
  return referencia ? { ...r, referencia } : r;
}

/**
 * La frecuencia de las series de un indicador que tienen la etiqueta de un día (diaria o semanal), en
 * el nivel si la hay ahí, o `null`. Del catálogo: la frecuencia de cada celda (`catalogo_cobertura.
 * frecuencia`, 177).
 */
export function frecuenciaDeDia(ficha: FichaIndicador, etiqueta: string, nivel: string): Frecuencia | null {
  const deCelda = (c: FichaIndicador["catalogo"][number]): Frecuencia | null =>
    c.frecuencia === "diaria" || c.frecuencia === "semanal" ? c.frecuencia : null;
  const conEtiqueta = ficha.catalogo.filter((c) => c.periodos.includes(etiqueta));
  for (const c of [...conEtiqueta.filter((x) => x.nivel === nivel), ...conEtiqueta.filter((x) => x.nivel !== nivel)]) {
    const f = deCelda(c);
    if (f) return f;
  }
  return null;
}

/**
 * Herencia `nivelDeLaRaizComoUnidad`: el nivel con el que se sirve el que pedía el cliente ANTERIOR a
 * D14 para la raíz de una escalera vista como una sola unidad: el nombre de su vista (`unidadDeLaRaiz`,
 * un nivel propio sin series), que se sirve con su nivel del dato. El cliente de D14 ya pide el del dato
 * (se lo declara `/api/ubicaciones`, `AmbitoPropio.nivelDato`). Los demás, tal cual.
 */
export async function nivelDelDatoDeHoy(nivel: string): Promise<string> {
  const [geo, escaleras] = await Promise.all([leerGeoCatalogo(), leerEscaleras()]);
  for (const e of [...escaleras].sort((a, b) => a.ambito - b.ambito)) {
    if (!e.propios.includes(nivel)) continue;
    const u = unidadDeLaRaiz(e.propios, geo.niveles);
    if (u && u.nivel === nivel && u.nivelDato !== nivel) return u.nivelDato;
  }
  return nivel;
}
