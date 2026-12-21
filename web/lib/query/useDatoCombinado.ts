"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Punto ÚNICO donde el dato activo combina varias fuentes. Sustituye a
// `useIndicadorData` en las tres superficies que resuelven el dato activo —el mapa y
// el Inspector (`useDatoActivo`), la Tabla y la Dispersión (`useSlice`) y las Series
// (`useSerieDato`)—, para que las tres enseñen el mismo valor de la misma fuente en
// cada territorio.
//
// La combinación ocurre ANTES de `enriquecerConIndicadores`: la clave del dato activo
// llega ya con un valor por territorio, así que el emparejamiento por código oficial y
// las ediciones del escenario siguen estando en un solo sitio.
//
// Con una sola fuente (o al nivel Mundo, que solo usa la primaria) devuelve lo mismo
// que `useIndicadorData`, objeto a objeto.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import type { DatoActivo, FuenteElegida } from "@/lib/store/types";
import {
  combinarFuentes,
  estadoFuente,
  fuentesActivas,
  idFuente,
  sustituidaPorOtra,
  type EntradaFuente,
  type EstadoFuente,
} from "@/lib/core/fuentes";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { combinarFlagsDe, esPermisiva, type FlagsLicencia } from "@/lib/core/licencias";
import { NIVEL_MUNDO } from "@/lib/core/sujeto";
import { useIndicadorData, type IndicadorData } from "./useIndicadorData";
import { reqsDeFuentes, useFuentesExtra, type ResultadoFuente } from "./useFuentesExtra";
import type { ResolucionFuente } from "@/lib/core/resolucionFuente";
import type { IndicadorReq } from "./evaluateQuery";
import { useLocale } from "@/lib/i18n/navegacion";
import { t } from "@/lib/i18n";

/** Una fuente de la lista, con lo que ha aportado al nivel pedido. */
export interface FilaCombinacion {
  id: string;
  fuente: FuenteElegida;
  /** 0 = primaria. Decide la trama (`patronDe`). */
  posicion: number;
  estado: EstadoFuente;
  /** Territorios que aportó. */
  recuento: number;
  /** `null` = permisiva o sin respuesta. */
  licencia: FlagsLicencia | null;
  /** Por qué no aporta («no cubre 2023», «esperando el periodo de la fuente principal»…). */
  motivo?: string;
  /**
   * Solo la primaria: el dataset que la SUSTITUYE en el año que se mira (el servidor
   * sirvió otro porque la preferida no llega). Sus territorios llevan el id de la
   * extra de ese dataset si está en la lista; si no, siguen marcados como de la
   * primaria y se nombran por el que de verdad sirve.
   */
  sustituidaPor?: string;
}

export interface ResumenCombinacion {
  /** Clave efectiva del dato activo. */
  clave: string;
  fuentes: FilaCombinacion[];
}

export interface DatoCombinado extends IndicadorData {
  /** `null` = una sola fuente (o no hay indicador activo). */
  combinacion: ResumenCombinacion | null;
}

/** La primaria como entrada de `combinarFuentes`, sacada de los datos agrupados. */
function entradaPrimaria(datos: Omit<IndicadorData, "loading">, clave: string, id: string): EntradaFuente {
  const procedencia = datos.procedenciaByCodigo.get(clave);
  return {
    id,
    valores: datos.byCodigo.get(clave) ?? new Map(),
    ...(procedencia ? { procedencia } : {}),
    licencia: datos.licenciasByCodigo.get(clave) ?? null,
  };
}

/**
 * Sustituye en `datos` la clave `clave` por la combinación de la primaria con las
 * `extras`. Pura. La licencia de la clave pasa a ser la combinada de las fuentes que
 * APORTAN (una que no aporta nada no condiciona lo que se hace con el resto); la de
 * cada territorio, la de su fuente (`fuentesByCodigo`).
 */
export function combinarDatos<D extends Omit<IndicadorData, "loading">>(
  datos: D,
  clave: string,
  primariaId: string,
  extras: readonly ResultadoFuente[],
): { datos: D; recuento: Record<string, number>; licencias: Record<string, FlagsLicencia | null> } {
  const entradas = [entradaPrimaria(datos, clave, primariaId), ...extras.map((e) => e.entrada)];
  const c = combinarFuentes(entradas);
  const licencias = Object.fromEntries(entradas.map((e) => [e.id, e.licencia ?? null]));

  const byCodigo = new Map(datos.byCodigo).set(clave, c.valores);
  const procedenciaByCodigo = new Map(datos.procedenciaByCodigo);
  if (c.procedencia.size > 0) procedenciaByCodigo.set(clave, c.procedencia);
  else procedenciaByCodigo.delete(clave);
  const licenciasByCodigo = new Map(datos.licenciasByCodigo);
  const combinada = combinarFlagsDe(entradas.filter((e) => c.recuento[e.id] > 0).map((e) => e.licencia));
  if (combinada && !esPermisiva(combinada)) licenciasByCodigo.set(clave, combinada);
  else licenciasByCodigo.delete(clave);
  const fuentesByCodigo = new Map(datos.fuentesByCodigo ?? []).set(clave, {
    fuente: c.fuente,
    alternativas: c.alternativas,
    licencias,
  });
  return {
    datos: { ...datos, byCodigo, procedenciaByCodigo, licenciasByCodigo, fuentesByCodigo },
    recuento: c.recuento,
    licencias,
  };
}

/**
 * Cómo entra la primaria en la combinación cuando el servidor la SUSTITUYÓ (no llega
 * al año): sus valores se aceptan —es la regla de la línea temporal para la fuente
 * preferida— pero se atribuyen a quien los sirvió. Si esa fuente es también una
 * extra de la lista, la primaria entra con el id de la extra y la extra no se cuenta
 * dos veces. Pura; la usan el mapa y las Series.
 */
export function primariaEfectiva(
  lista: readonly FuenteElegida[],
  res: ResolucionFuente | null | undefined,
  extras: readonly ResultadoFuente[],
): { primariaId: string; extras: ResultadoFuente[]; sustituta: string | null } {
  const sustituta = sustituidaPorOtra(res) ? (res!.usada!.dataset ?? null) : null;
  const igual = sustituta ? lista.slice(1).find((f) => !f.sourceId && f.dataset === sustituta) : undefined;
  const idIgual = igual ? idFuente(igual) : null;
  return {
    primariaId: idIgual ?? idFuente(lista[0]),
    extras: idIgual ? extras.filter((r) => r.id !== idIgual) : [...extras],
    sustituta,
  };
}

/** La clave del dato activo y su petición entre `reqs`, si el dato es un indicador. */
export function reqActivaDe(
  dato: Pick<DatoActivo, "metrica" | "dimensiones">,
  reqs: readonly IndicadorReq[],
): { clave: string; req: IndicadorReq } | null {
  if (dato.metrica?.kind !== "indicador") return null;
  const clave = claveEfectiva(dato.metrica.codigo, dato.dimensiones);
  // Las ranuras de una fórmula no son el dato activo aunque sean el mismo indicador.
  const req = reqs.find((r) => !r.slot && claveEfectiva(r.codigo, r.dimensiones) === clave);
  return req ? { clave, req } : null;
}

/**
 * `useIndicadorData` con las fuentes extra del dato activo combinadas en su clave.
 * Mismo contrato (`reqs` memoizada por el llamante).
 */
export function useDatoCombinado(reqs: IndicadorReq[], nivelOverride?: string): DatoCombinado {
  const locale = useLocale();
  const dato = useAppStore((s) => s.dato);
  const comparacion = useAppStore((s) => s.comparacion);
  const nivelStore = useAppStore((s) => s.nivel);
  const nivel = nivelOverride ?? nivelStore;
  const base = useIndicadorData(reqs, nivelOverride);

  // Contrastando por fuente, la A es la primaria sola (`fuentesActivas`).
  const lista = useMemo(() => fuentesActivas(dato, comparacion), [dato, comparacion]);
  const activa = useMemo(() => reqActivaDe(dato, reqs), [dato, reqs]);
  // El Mundo solo usa la primaria (fuera de alcance), igual que un dato sin extras.
  const combina = lista.length > 1 && !!activa && nivel !== NIVEL_MUNDO;
  const periodo = activa ? (activa.req.periodo ?? base.periodoByCodigo.get(activa.clave) ?? null) : null;

  const peticiones = useMemo(
    () => (combina && activa ? reqsDeFuentes(activa.req, lista.slice(1), periodo) : []),
    [combina, activa, lista, periodo],
  );
  const { resultados, loading: loadingExtra } = useFuentesExtra(peticiones, nivelOverride);

  // Dependencias campo a campo: `base` es un objeto nuevo en cada render, sus mapas no.
  const {
    byCodigo, procedenciaByCodigo, licenciasByCodigo, periodoByCodigo, fuenteResueltaByCodigo,
    errorByCodigo, resolucionByCodigo, loading,
  } = base;
  const combinado = useMemo(() => {
    if (!combina || !activa) return null;
    const datosBase = {
      byCodigo, procedenciaByCodigo, licenciasByCodigo, periodoByCodigo, fuenteResueltaByCodigo, errorByCodigo,
      resolucionByCodigo,
    };
    // La primaria SÍ admite la sustitución del servidor (es lo que hace la línea
    // temporal con la fuente preferida), pero sus valores se atribuyen a quien los
    // sirvió. Si esa fuente es también una extra de la lista, sus territorios llevan
    // el id de la extra y la extra no se cuenta dos veces.
    const { primariaId, extras, sustituta } = primariaEfectiva(
      lista, resolucionByCodigo.get(activa.clave), resultados,
    );
    const { datos, recuento, licencias } = combinarDatos(datosBase, activa.clave, primariaId, extras);
    const status = errorByCodigo?.get(activa.clave);
    const estadoPrimaria = estadoFuente({
      cargando: loading,
      error: status !== undefined,
      status,
      n: byCodigo.get(activa.clave)?.size ?? (loading || status !== undefined ? undefined : 0),
      conVariante: !!activa.req.variante && Object.keys(activa.req.variante).length > 0,
    });
    // Sin periodo (dato en «automático» y la primaria sin responder) las extras no se
    // pueden pedir: no se sabe con qué año. Se dice, en vez de dejarlas «cargando».
    const esperando = periodo === null && !loading;
    const fuentes: FilaCombinacion[] = lista.map((f, posicion) => {
      const id = idFuente(f);
      const r = resultados.find((x) => x.id === id);
      const comun = { id, fuente: f, posicion, recuento: recuento[id] ?? 0, licencia: licencias[id] ?? null };
      if (posicion === 0)
        return { ...comun, estado: estadoPrimaria, ...(sustituta ? { sustituidaPor: sustituta } : {}) };
      if (!r && esperando)
        return { ...comun, estado: "cargando" as const, motivo: t("datos.combinacion.esperandoPeriodo", undefined, locale) };
      return { ...comun, estado: r?.estado ?? ("cargando" as const), ...(r?.motivo ? { motivo: r.motivo } : {}) };
    });
    return { datos, resumen: { clave: activa.clave, fuentes } };
  }, [
    combina, activa, lista, resultados, byCodigo, procedenciaByCodigo, licenciasByCodigo, periodoByCodigo,
    fuenteResueltaByCodigo, errorByCodigo, resolucionByCodigo, loading, periodo, locale,
  ]);

  if (!combinado) return { ...base, combinacion: null };
  // Los miembros de otro nivel (D6b) solo los sirve la primaria: las extras no los piden.
  return { ...combinado.datos, fuera: base.fuera, loading: loading || loadingExtra, combinacion: combinado.resumen };
}
