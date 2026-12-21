// ─────────────────────────────────────────────────────────────────────────────
// HERENCIA `datasetQueNoAplicaSinFiltro` (generalización, fase 4, D3; el porqué y los casos, en
// `herencia.ts`): lo que HOY servía `/api/indicadores` sin `periodo` con un `dataset` que no tiene
// ninguna edición con la expresión pedida. La ruta vieja no filtraba entonces por fuente
// (`resolverFuente` nulo): `varianteDefecto` y `periodoDefecto` sin fuente, `varianteYPeriodo` con
// `completar`, y por código la serie de menor id de cualquier edición. Aquí solo se DECIDE (la variante,
// el periodo, si se reconstruye y la licencia), con las consultas de entonces; la lectura es la de
// `servirDatos` con un plan `todas` (`leer.ts`, `rollup.ts`). Desde D6a lo decide `servirDatos` para
// cualquier llamante (el adaptador de `/api/indicadores` y el punto único por `/api/datos`), y solo en ese
// caso: el camino normal no paga nada. Se va con el interruptor. Desde D11a la variante y el periodo
// salen del catálogo tipado (`n_obs` y `fechas`, 177), sin consultas a `observacion`.
// ─────────────────────────────────────────────────────────────────────────────

import { contiene } from "@/lib/core/claveIndicador";
import type { MotivoSinCompletar } from "@/lib/core/datos";
import { combinarFlagsDe, type FlagsLicencia } from "@/lib/core/licencias";
import type { SustitucionReferencia } from "@/lib/core/resolucionFuente";
import { compararFechas, type Frecuencia } from "@/lib/core/tiempo";
import { nivelesDebajoDeHoy } from "./herencia";
import { bloqueoDe, puedeReconstruir } from "./licencia";
import { periodoTipado, type PeriodoTipado } from "./periodos";
import {
  casaExpresion,
  metadatasContadas,
  porObservaciones,
  puntuacionTotal,
  type FichaIndicador,
  type PlanLectura,
  type ResueltoEnNivel,
} from "./resolver";

type Textos = Record<string, string>;

/** El orden de las clasificaciones de hoy: la que no consta primero, luego por su texto. */
const ordenClasificacion = (a: string | null, b: string | null) =>
  a === b ? 0 : a === null ? -1 : b === null ? 1 : a < b ? -1 : 1;

/**
 * La licencia de una consulta SIN fuente, como hoy (`getLicenciaDeConsulta` con la fuente nula): las
 * series del indicador (todas, de cualquier expresión) de la clasificación más cerrada (la que no consta
 * primero, luego por su texto). `null` si el indicador no tiene series.
 */
export function flagsSinFuente(ficha: FichaIndicador): FlagsLicencia | null {
  const clasificaciones = [...new Set(ficha.grupos.map((g) => g.flags.clasificacion))].sort(ordenClasificacion);
  if (clasificaciones.length === 0) return null;
  return combinarFlagsDe(ficha.grupos.filter((g) => g.flags.clasificacion === clasificaciones[0]).map((g) => g.flags));
}

/**
 * La variante por defecto SIN fuente (`varianteDefecto` de hoy con la fuente nula): entre las metadatas
 * de TODAS las series del indicador con dato en el nivel (de cualquier expresión), la más «total» y, a
 * igualdad, la de más observaciones (`n_obs`) y la de menor texto.
 */
function varianteSinFuente(ficha: FichaIndicador, nivel: string): Textos | null {
  const filas = metadatasContadas(ficha, (c) => c.nivel === nivel).sort(porObservaciones);
  if (filas.length === 0) return null;
  return [...filas].sort((a, b) => puntuacionTotal(b.metadata) - puntuacionTotal(a.metadata) || b.n - a.n)[0]!.metadata;
}

/**
 * El periodo más reciente SIN fuente (`periodoDefecto` de hoy con la fuente nula): entre los periodos del
 * nivel de todas las ediciones (retiradas incluidas) con la variante y la expresión, el de primer día más
 * tardío y, a igualdad, la mayor etiqueta. Con su primer día (del catálogo).
 */
function periodoSinFuente(ficha: FichaIndicador, nivel: string, variante: Textos, dims: Textos | undefined): PeriodoTipado | null {
  let mejor: PeriodoTipado | null = null;
  for (const c of ficha.catalogo) {
    if (c.nivel !== nivel || !c.frecuencia || !contiene(c.metadata, variante) || !casaExpresion(ficha.indicador, c.dimensiones, dims)) continue;
    for (let i = 0; i < c.periodos.length; i++) {
      const t = periodoTipado(c.periodos[i]!, c.frecuencia, c.fechas[i]);
      if (t && (!mejor || compararFechas(t.inicio, mejor.inicio) > 0 || (t.inicio === mejor.inicio && t.periodo > mejor.periodo))) mejor = t;
    }
  }
  return mejor;
}

/**
 * La frecuencia con que se NOMBRA el periodo servido sin filtro: la de su celda (la del catálogo, sin
 * leer la etiqueta), salvo la de un día, que hoy se nombra «semanal» aunque su celda sea diaria (la
 * primera frecuencia que lee la etiqueta de un día; el día es el mismo). Se va con la herencia.
 */
export function frecuenciaComoHoy(f: Frecuencia): Frecuencia {
  return f === "diaria" ? "semanal" : f;
}

/** Lo que entra: la medida en el nivel pedido, ya con la referencia de hoy (`servirDatos`). */
export interface EntradaSinFiltro {
  ficha: FichaIndicador;
  /** La expresión pedida, con la referencia de hoy ya resuelta (sin `epoca` si no hay series así). */
  dimensiones: Textos | undefined;
  referencia: SustitucionReferencia | null;
  /** El recorte de metadata pedido (`variante`), si lo hay. */
  variante: Textos | undefined;
  /** El nivel del dato. */
  nivel: string;
  /** Se pidió `completar` y el nivel está en una escalera de hoy: lo que recibe `servirDatos`. */
  pideCompletar: boolean;
  /** Además el indicador se agrega con esa expresión (`esAutocompletable`). */
  agregable: boolean;
}

/**
 * Lo resuelto SIN filtro de fuente, como hoy, para `servirDatos` (`OpcionesServir.sinFiltroDeFuente`), y
 * el periodo que hoy se ecoaba (`getPeriodoResuelto`: el elegido, haya filas o no).
 *   · La licencia (`flagsSinFuente`) decide: bloqueada con dato, 451 sin fuente; sin dato, nada (el 200
 *     vacío de la decisión C de D3, en vez del 451 de hoy).
 *   · Con `completar` en la escalera de hoy, un indicador que se agrega y una licencia que deja hacer
 *     obras derivadas, se reconstruye: la variante y el periodo del primer nivel de la escalera con
 *     dato, de arriba abajo (`varianteYPeriodo`: la variante pedida filtra, pero el periodo es el de la
 *     de defecto, como hoy). Si no, la variante (la pedida o la de defecto) y su último periodo en el nivel.
 */
export async function resueltoSinFiltroDeFuente(e: EntradaSinFiltro): Promise<{ resuelto: ResueltoEnNivel; periodo: string | null }> {
  const { ficha } = e;
  const indicador = ficha.indicador;
  const flags = flagsSinFuente(ficha);
  const bloqueo = bloqueoDe(flags);
  const reconstruir = e.pideCompletar && e.agregable && puedeReconstruir(flags);

  let variante: Textos | null = null;
  let tipado: PeriodoTipado | null = null;
  if (reconstruir) {
    for (const nivel of [e.nivel, ...(await nivelesDebajoDeHoy(e.nivel))]) {
      const v = varianteSinFuente(ficha, nivel);
      if (!v) continue;
      const p = periodoSinFuente(ficha, nivel, v, e.dimensiones);
      if (p) {
        variante = e.variante ?? v;
        tipado = p;
        break;
      }
    }
  } else {
    variante = e.variante ?? varianteSinFuente(ficha, e.nivel);
    tipado = variante ? periodoSinFuente(ficha, e.nivel, variante, e.dimensiones) : null;
  }

  const periodo = tipado?.periodo ?? null;
  const anio = tipado?.anio ?? null;
  const frecuencia = tipado !== null ? frecuenciaComoHoy(tipado.frecuencia) : null;
  const plan: PlanLectura | null = variante && periodo !== null && anio !== null && frecuencia
    ? {
        sourceId: "",
        todas: true,
        nivelObs: e.nivel,
        variante,
        frecuencia,
        periodos: [periodo],
        fechas: [tipado!.inicio],
        completar: reconstruir,
        anios: [anio],
        flags,
        unidad: null,
      }
    : null;
  const motivo: MotivoSinCompletar = e.agregable ? "licencia" : "no_agregable";
  const resuelto: ResueltoEnNivel = {
    nivel: e.nivel,
    indicador,
    dimensiones: e.dimensiones ?? {},
    dimensionesServidas: e.dimensiones ?? {},
    referencia: e.referencia,
    frecuencia: plan ? frecuencia : null,
    cobertura: [],
    resolucion: {},
    bloqueados: plan && bloqueo !== null ? { [plan.anios[0]!]: bloqueo } : {},
    decididos: plan ? [{ anio: plan.anios[0]!, sourceId: null, flags, bloqueo }] : [],
    haySerie: plan !== null,
    ...(e.pideCompletar ? { completado: reconstruir ? { hecho: true as const } : { hecho: false as const, motivo } } : {}),
    vigente: false,
    planes: plan && bloqueo === null ? [plan] : [],
    anioServido: plan ? plan.anios[0]! : null,
    periodoServido: plan ? periodo : null,
  };
  return { resuelto, periodo };
}
