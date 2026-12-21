"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Las peticiones de las fuentes EXTRA del dato activo en el mapa: una por fuente, por el punto único
// (`/api/datos`, fase 4, D12) con la MISMA consulta que `useIndicadorData` (`planDePeticion` y
// `consultaDelPlan`: la pregunta lleva `fuente` o `dataset`), así que una fuente que pasa a ser primaria
// no se vuelve a pedir; lo que el contrato no admite va, como allí, por la ruta vieja. Sin miembros de
// otro nivel, como hasta ahora. Las Series ya no piden por aquí (fase 4, D7): sus fuentes extra son
// medidas de su única petición, y cada una se lee con `resultadoDeFuente`.
//
// No se reutiliza `useIndicadorData`: indexa por clave de indicador, y todas las
// fuentes de un dato comparten clave («gana la última»). Aquí cada respuesta queda
// como una `EntradaFuente` con su estado, lista para `combinarFuentes`.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import type { FuenteElegida } from "@/lib/store/types";
import {
  estadoFuente,
  idFuente,
  motivoSinDato,
  sustituidaPorOtra,
  type EntradaFuente,
  type EstadoFuente,
} from "@/lib/core/fuentes";
import { claveDeEntidad } from "@/lib/core/clave";
import type { Procedencia } from "@/lib/core/procedencia";
import type { FlagsLicencia } from "@/lib/core/licencias";
import {
  aIndicadorResponse,
  claveDeReq,
  consultaDelPlan,
  planDePeticion,
  statusDe,
  type IndicadorResponse,
  useCodigosSuprimidos,
  useDondePedir,
  useNivelDelDato,
} from "./useIndicadorData";
import type { IndicadorReq } from "./evaluateQuery";
import { useLocale } from "@/lib/i18n/navegacion";
import type { Locale } from "@/lib/i18n";

/** Una fuente extra lista para pedirse. */
export interface PeticionFuente {
  id: string;
  fuente: FuenteElegida;
  req: IndicadorReq;
}

export interface ResultadoFuente {
  id: string;
  fuente: FuenteElegida;
  /** Periodo pedido (el de la primaria). */
  periodo: string | null;
  entrada: EntradaFuente;
  estado: EstadoFuente;
  /** Por qué no aporta, si no aporta («no cubre 2023», «no publica a este nivel»). */
  motivo?: string;
}

/**
 * La petición de cada fuente: la del dato activo con la fuente cambiada y el periodo
 * de la primaria (el pedido o el que resolvió el servidor). Sin periodo no se
 * construyen: dos fuentes «en su último año» no son el mismo dato (población por
 * provincia: el INE llega a 2021 y Eurostat a 2025).
 */
export function reqsDeFuentes(
  reqActiva: IndicadorReq,
  fuentes: readonly FuenteElegida[],
  periodo: string | null,
): PeticionFuente[] {
  if (!periodo) return [];
  const { fuente: _f, dataset: _d, ...resto } = reqActiva;
  void _f;
  void _d;
  return fuentes.map((f) => ({
    id: idFuente(f),
    fuente: f,
    // La edición fijada manda sobre el dataset, como en `reqDe`.
    req: { ...resto, periodo, ...(f.sourceId ? { fuente: f.sourceId } : { dataset: f.dataset! }) },
  }));
}

/**
 * De una respuesta a la entrada de `combinarFuentes`. Pura. Si el servidor sirvió OTRA
 * fuente porque la pedida no llega a ese año o nivel (`resolucion`), la entrada va
 * VACÍA: esos valores son de otro proveedor y atribuírselos a esta fuente mentiría
 * territorio a territorio. Su fila dice por qué (`motivoSinDato`).
 */
export function entradaDeRespuesta(id: string, data: IndicadorResponse | undefined): EntradaFuente {
  const valores = new Map<string, number>();
  const procedencia = new Map<string, Procedencia>();
  const items = sustituidaPorOtra(data?.resolucion) ? [] : (data?.items ?? []);
  for (const obs of items) {
    // Por la MISMA clave que la primaria (`agruparRespuestas`): con `entidad=1`, la de su entidad
    // (`id:N`), que es como nombra el mapa a sus unidades (los países desde C3, las comunidades desde
    // C5a, las provincias desde C6a); sin entidad, su código. Por su código, la extra no casaba con
    // ninguna unidad por su clave y no completaba nada. Dos filas de la misma entidad: gana la
    // observada, como allí.
    const porEntidad = obs.entidad_id != null;
    const cod = porEntidad ? claveDeEntidad(obs.entidad_id!) : obs.clave.trim();
    const observada = !obs.procedencia || obs.procedencia.tipo === "observado";
    if (porEntidad && valores.has(cod) && !(observada && procedencia.has(cod))) continue;
    valores.set(cod, obs.valor);
    // Como `agruparRespuestas`: todo lo no observado (reconstruido, repartido) viaja.
    if (!observada) procedencia.set(cod, obs.procedencia!);
    else procedencia.delete(cod);
  }
  const l = data?.licencia;
  const licencia: FlagsLicencia | null = l
    ? {
        redistribuible: l.redistribuible, derivable: l.derivable, comercial: l.comercial,
        copyleft: l.copyleft, clasificacion: l.clasificacion,
      }
    : null;
  return { id, valores, ...(procedencia.size > 0 ? { procedencia } : {}), licencia };
}

/**
 * La entrada sin los códigos que el escenario ha dejado sin valor de servidor (CCAA y
 * subregiones reasignadas, ver `codigosSuprimidos`). Hace falta aquí además de en
 * `useIndicadorData`: `combinarFuentes` rellena cada territorio con la primera fuente
 * que lo cubre, así que una extra pedida a nivel CCAA volvería a meter La Rioja con la
 * pertenencia de la base de datos justo después de habérsela quitado a la primaria.
 * Devuelve la MISMA entrada si no quita nada.
 */
function sinSuprimidos(entrada: EntradaFuente, suprimidos: ReadonlySet<string>): EntradaFuente {
  if (suprimidos.size === 0) return entrada;
  let valores: Map<string, number> | null = null;
  let procedencia: Map<string, Procedencia> | null = null;
  for (const c of suprimidos) {
    if (entrada.valores.has(c)) {
      valores ??= new Map(entrada.valores);
      valores.delete(c);
    }
    if (entrada.procedencia?.has(c)) {
      procedencia ??= new Map(entrada.procedencia);
      procedencia.delete(c);
    }
  }
  if (!valores && !procedencia) return entrada;
  return {
    ...entrada,
    valores: valores ?? entrada.valores,
    ...(procedencia ? { procedencia } : {}),
  };
}

export function useFuentesExtra(
  peticiones: readonly PeticionFuente[],
  nivelOverride?: string,
): { resultados: ResultadoFuente[]; loading: boolean } {
  const locale = useLocale();
  const nivelStore = useAppStore((s) => s.nivel);
  const nivel = nivelOverride ?? nivelStore;
  const completar = useAppStore((s) => s.autocompletar);
  const dato = useNivelDelDato(nivel);
  const donde = useDondePedir(dato.nivel);
  const { suprimidos, suprimidosKey } = useCodigosSuprimidos(nivel);
  const qc = useQueryClient();

  const claves = useMemo(() => peticiones.map((p) => claveDeReq(p.req)), [peticiones]);
  const clavesKey = claves.join(",");
  const planes = useMemo(
    () => peticiones.map((p, i) => planDePeticion(p.req, claves[i]!, dato, nivel, completar, donde)),
    [peticiones, claves, dato, nivel, completar, donde],
  );

  const results = useQueries({ queries: planes.map((pl) => consultaDelPlan(pl, qc)) });

  const estadoKey = results.map((r) => `${r.dataUpdatedAt}:${r.errorUpdatedAt}:${r.status}`).join(",");
  const resultados = useMemo(
    () =>
      peticiones.map((p, i): ResultadoFuente => {
        const r = results[i];
        return resultadoDeFuente(p, {
          data: aIndicadorResponse(r?.data, planes[i]!.consulta),
          cargando: !r || r.isLoading,
          error: !!r?.error && !r.data,
          status: statusDe(r?.error),
        }, suprimidos, locale);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clavesKey, estadoKey, completar, suprimidosKey, locale, planes],
  );

  return { resultados, loading: results.some((r) => r.isLoading) };
}

/**
 * El resultado de una fuente extra desde su respuesta (la de su petición, o la de su medida en la petición
 * de una Serie, fase 4, D7) y el estado de la consulta: su entrada para `combinarFuentes`, sin los
 * códigos que el escenario ha dejado sin valor de servidor, su estado y por qué no aporta. Pura.
 */
export function resultadoDeFuente(
  p: PeticionFuente,
  r: { data: IndicadorResponse | undefined; cargando: boolean; error: boolean; status: number | null },
  suprimidos: ReadonlySet<string>,
  locale: Locale,
): ResultadoFuente {
  const entrada = sinSuprimidos(entradaDeRespuesta(p.id, r.data), suprimidos);
  const sustituida = sustituidaPorOtra(r.data?.resolucion);
  const motivo = sustituida || r.data?.resolucion?.sinDato ? motivoSinDato(r.data?.resolucion, locale) : undefined;
  return {
    id: p.id,
    fuente: p.fuente,
    periodo: p.req.periodo ?? null,
    entrada,
    ...(motivo ? { motivo } : {}),
    // Servida por otra fuente: no es «no publica este recorte», es que no llega.
    estado: sustituida ? "sin_dato" : estadoFuente({
      cargando: r.cargando,
      error: r.error,
      status: r.status,
      n: r.data ? entrada.valores.size : undefined,
      conVariante: !!p.req.variante && Object.keys(p.req.variante).length > 0,
    }),
  };
}
