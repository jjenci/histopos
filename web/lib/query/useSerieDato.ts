"use client";

// ─────────────────────────────────────────────────────────────────────────────
// La serie temporal del DATO ACTIVO para unos sujetos: el eje de periodos que publica
// el indicador (catálogo), los valores de TODA la ventana en UNA petición de `/api/datos`
// (fase 4, D7) y, por periodo, la misma composición que hace el resto de la app.
//
// La petición: un rango de años (los de la ventana) con las medidas del dato —el
// indicador con sus pesos, o los operandos de la fórmula— y las fuentes extra que se
// combinan, al nivel del dato de la vista y con los miembros de otro nivel de los grupos
// como ubicaciones sueltas (`u=`), como la del punto único. El Mundo es otro nivel: su
// propia petición, igual. Un operando con periodo fijado (el rebase de 2008) no se mueve
// con el eje: es la petición del punto único de ese periodo (la del mapa).
//
// Cada periodo se lee de esa respuesta con las funciones que leen el corte del mapa
// (`corteDeRespuesta` + `aRespuestaIndicadores`/`respuestaDeFuera`), se agrupa
// (`agruparRespuestas`), se combinan las fuentes (`combinarDatos`), se enriquece la
// estructura territorial y se aplican las ediciones del escenario antes de resolver cada
// sujeto (ubicación, grupo —con sus miembros de otro nivel—, fusión, total) con
// `resolverSujeto`: el mismo valor que el mapa y la Tabla para el mismo periodo.
//
// `itemsBase` es la estructura del ámbito (nombres, códigos, jerarquía), que no
// depende del periodo; lo que varía es el valor de sus celdas. Se vacían antes de
// enriquecer para que un periodo sin dato no herede el valor del periodo activo.
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useMemo } from "react";
import { useQueries, useQuery, type Query } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { useDatoActivo } from "./useDatoActivo";
import { useIndicadores } from "./useIndicadores";
import { useTerritoryData } from "./useTerritoryData";
import {
  agruparRespuestas,
  aIndicadorResponse,
  claveDeReq,
  enriquecerConIndicadores,
  esperaIndicador,
  fetchJSON,
  fueraDe,
  pedirDatosDelPlan,
  pedirVentana,
  planDePeticion,
  reintentarIndicador,
  statusDe,
  suprimirCodigos,
  useCodigosSuprimidos,
  useDondePedir,
  useEscaleraDeLaVista,
  useNivelDatoActivo,
  useNivelDelDato,
  useOverridesIndicador,
  type DatosDelPlan,
  type DatosDeFuera,
  type Donde,
  type EntradaDatos,
  type IndicadorData,
  type IndicadorResponse,
  type NivelDelDato,
} from "./useIndicadorData";
import type { EntradaFuente } from "@/lib/core/fuentes";
import { esPermisiva } from "@/lib/core/licencias";
import { combinarDatos, primariaEfectiva, reqActivaDe } from "./useDatoCombinado";
import { sustituidaPorOtra } from "@/lib/core/fuentes";
import { reqsDeFuentes, resultadoDeFuente, type PeticionFuente, type ResultadoFuente } from "./useFuentesExtra";
import { fuentesActivas, idFuente } from "@/lib/core/fuentes";
import { sinIndicadores } from "./useItemsB";
import { conPeriodoCinta, getMetricValue, type IndicadorReq } from "./evaluateQuery";
import {
  aniosDeLaSerie,
  aniosDeVentana,
  periodosDeLaSerie,
  ventana as ventanaDe,
  ventanaDesde,
  ventanaEnPresupuesto,
  type AniosDelEje,
} from "@/lib/core/serie";
import { aniosComunes } from "@/lib/core/formula";
import { claveDePedida, normalizarPeticion, urlDatos, type MedidaPedida, type PeticionDatos } from "@/lib/core/datos";
import {
  aRespuestaIndicadores,
  respuestaDeFuera,
  type ConsultaIndicadores,
} from "@/lib/core/respuestaIndicadores";
import { corteDeRespuesta } from "./territorio/useCeldas";
import { useFilasDeFuera, useMiembrosDeFuera } from "./territorio/miembrosDeFuera";
import {
  claveSujeto,
  itemMundo,
  NIVEL_MUNDO,
  resolverSujeto,
  type CtxSujetos,
  type Sujeto,
} from "@/lib/core/sujeto";
import type { Fila } from "@/lib/core/fila";
import type { QueryMetric } from "@/lib/store/types";
import { useLocale } from "@/lib/i18n/navegacion";

/** La métrica activa cuando es un indicador. */
export type MetricaIndicador = Extract<QueryMetric, { kind: "indicador" }>;

/** La métrica activa cuando es una fórmula (tarea 10). */
export type MetricaFormula = Extract<QueryMetric, { kind: "formula" }>;

export interface SerieDato {
  /** La métrica activa (un indicador), o `null` si el dato activo no es un indicador. */
  metrica: MetricaIndicador | null;
  /**
   * La métrica activa cuando es una FÓRMULA. Sus valores salen igual que los de un
   * indicador, pero no se editan (se editan sus operandos) y no combina fuentes: cada
   * operando lleva la suya.
   */
  formula?: MetricaFormula | null;
  /** Todos los periodos que publica el indicador al nivel activo, ordenados. */
  periodosTodos: string[];
  /** Los periodos de la ventana que se enseña. */
  periodos: string[];
  /**
   * La ventana pedida no cabía en el presupuesto de celdas del servidor (`TOPE_CELDAS`) y se enseñan
   * solo sus periodos más recientes (`periodos`).
   */
  recortadaPorPresupuesto: boolean;
  /** `claveSujeto → un valor por periodo` (null = sin dato). */
  series: Map<string, Array<number | null>>;
  /** Índice en `periodos` del periodo activo del dato (−1 si no está en la ventana). */
  periodoActivoIdx: number;
  /** La fila de un sujeto en un periodo (para editarlo). */
  itemPor: (periodo: string, sujeto: Sujeto) => Fila | null;
  /** Los items sin fusionar de un periodo (con los que se resuelven los miembros). */
  itemsDe: (periodo: string) => Fila[];
  loading: boolean;
  /**
   * Con `opts.porFuente` y ≥ 2 fuentes: la serie de cada sujeto según cada fuente SOLA,
   * por orden de prioridad. `null` = no se pidió o hay una sola fuente.
   */
  porFuente: SerieFuente[] | null;
}

export interface SerieFuente {
  id: string;
  /** 0 = primaria. Decide el trazo (`trazoDe`). */
  posicion: number;
  /** `claveSujeto → un valor por periodo`. */
  series: Map<string, Array<number | null>>;
}

/**
 * Los datos de UN periodo con la clave activa servida por una sola fuente: la primaria
 * (`entrada = null`, los datos tal cual) o una extra (sus valores, su procedencia y su
 * licencia, que es la que decide si sus agregados se pueden componer). Pura.
 */
export function datosDeFuente<D extends Omit<IndicadorData, "loading">>(
  d0: D,
  clave: string,
  entrada: EntradaFuente | null,
): D {
  if (!entrada) {
    // La primaria sola: si ese periodo lo sirvió OTRA fuente (la preferida no llega),
    // en su línea no hay nada — esa línea dice lo que publica ESTA fuente.
    if (!sustituidaPorOtra(d0.resolucionByCodigo?.get(clave))) return d0;
    return { ...d0, byCodigo: new Map(d0.byCodigo).set(clave, new Map()) };
  }
  const procedenciaByCodigo = new Map(d0.procedenciaByCodigo);
  if (entrada.procedencia && entrada.procedencia.size > 0) procedenciaByCodigo.set(clave, entrada.procedencia);
  else procedenciaByCodigo.delete(clave);
  const licenciasByCodigo = new Map(d0.licenciasByCodigo);
  if (entrada.licencia && !esPermisiva(entrada.licencia)) licenciasByCodigo.set(clave, entrada.licencia);
  else licenciasByCodigo.delete(clave);
  return {
    ...d0,
    byCodigo: new Map(d0.byCodigo).set(clave, entrada.valores),
    procedenciaByCodigo,
    licenciasByCodigo,
  };
}

// ─── La petición de la ventana ───────────────────────────────────────────────

/** La petición de la ventana de una Serie en un nivel (`peticionDeVentana`). */
export interface PeticionVentana {
  /** La clave de la caché: `["datos", url]`, como la del punto único (otra pregunta: otro eje). */
  clave: readonly unknown[];
  /** Lo que se pide (`pedirVentana`), con los miembros de otro nivel. */
  datos: Pick<DatosDelPlan, "url" | "fuera" | "sola" | "urlSola" | "claveSola">;
  /** La pregunta sin su eje: la de otra ventana de lo mismo (la reserva mientras llega la nueva). */
  sinEje: string;
  /** Los años pedidos. */
  anios: { desde: number; hasta: number };
  /** Por cada petición de `reqs` (en su orden), el índice de su medida en la respuesta (−1: no va). */
  medidaDe: number[];
  /** La pregunta de cada petición de `reqs` (la de `/api/indicadores` del punto único), sin periodo. */
  consultas: ConsultaIndicadores[];
}

/** La pregunta sin su eje: con un eje fijo, para comparar dos ventanas de lo mismo. */
const EJE_NEUTRO = { tipo: "rango", desde: 1, hasta: 1 } as const;

/**
 * La petición de la ventana `anios` de unas `reqs` en un nivel: UNA, con una medida por petición distinta (la
 * de la pregunta del punto único, `planDePeticion`, sin su tiempo ni la frecuencia de su etiqueta), en el
 * ámbito y la cartografía del punto único (`donde`) y con los miembros de otro nivel `fuera` como ubicaciones
 * sueltas. `null` si no se sabe aún dónde pedir, si alguna no cabe en el contrato o si pasa de
 * `MAX_MEDIDAS`. Pura.
 */
export function peticionDeVentana(
  reqs: readonly IndicadorReq[],
  anios: { desde: number; hasta: number },
  dato: NivelDelDato,
  nivel: string,
  completar: boolean,
  donde: Donde,
  fuera: readonly string[],
): PeticionVentana | null {
  if (reqs.length === 0 || !donde || donde === "vieja" || dato.nivel === null) return null;
  const medidas: MedidaPedida[] = [];
  const indice = new Map<string, number>();
  const medidaDe: number[] = [];
  const consultas: ConsultaIndicadores[] = [];
  let base: PeticionDatos | null = null;
  for (const req of reqs) {
    const pl = planDePeticion(req, claveDeReq(req), dato, nivel, completar, donde);
    if (!pl.datos) return null;
    base ??= pl.datos.sola;
    const { frecuencia: _f, ...medida } = pl.datos.sola.medidas[0]!;
    void _f;
    const clave = claveDePedida(medida);
    let i = indice.get(clave);
    if (i === undefined) {
      i = medidas.length;
      indice.set(clave, i);
      medidas.push(medida);
    }
    medidaDe.push(i);
    const { periodo: _p, ...consulta } = pl.consulta;
    void _p;
    consultas.push(consulta);
  }
  if (!base || medidas.length > MAX_MEDIDAS_VENTANA) return null;
  // El servidor responde las medidas en el orden de la petición CANÓNICA (`normalizarPeticion`: ordenadas por
  // su texto), no en el de `reqs`: cada petición lee la suya por su posición ahí.
  const b0: PeticionDatos = base;
  const canonica = (m: MedidaPedida) => JSON.stringify(normalizarPeticion({ ...b0, medidas: [m] }).medidas[0]);
  const enOrden = normalizarPeticion({ ...b0, medidas }).medidas;
  const posicion = new Map(enOrden.map((m, k) => [JSON.stringify(m), k]));
  const medidaDeCanonica = medidaDe.map((i) => posicion.get(canonica(medidas[i]!)) ?? -1);
  if (medidaDeCanonica.some((k) => k < 0)) return null;
  const sola: PeticionDatos = { ...b0, medidas: enOrden, eje: { tipo: "rango", desde: anios.desde, hasta: anios.hasta } };
  return {
    ...conEje(sola, fuera, anios),
    sinEje: urlDatos({ ...sola, eje: EJE_NEUTRO }),
    anios,
    medidaDe: medidaDeCanonica,
    consultas,
  };
}

/** Las medidas que admite una petición (`MAX_MEDIDAS` del contrato). */
const MAX_MEDIDAS_VENTANA = 12;

/** La clave y lo que se pide de la pregunta `sola` en los años `anios`, con los miembros `fuera`. */
function conEje(
  sola0: PeticionDatos,
  fuera: readonly string[],
  anios: { desde: number; hasta: number },
): Pick<PeticionVentana, "clave" | "datos"> {
  const sola: PeticionDatos = { ...sola0, eje: { tipo: "rango", desde: anios.desde, hasta: anios.hasta } };
  const p = fuera.length > 0 ? { ...sola, ubicaciones: fuera } : sola;
  const url = urlDatos(p);
  return {
    clave: ["datos", url] as const,
    datos: { url, fuera, sola, urlSola: fuera.length > 0 ? urlDatos(sola) : null, claveSola: urlDatos(sola) },
  };
}

/** De cada respuesta de una ventana: su pregunta sin eje, los años que trae y si son menos de los pedidos. */
const VENTANA_DE = new WeakMap<object, { sinEje: string; desde: number; hasta: number; recortada: boolean }>();

/**
 * Pide la ventana. Si no cabe en el presupuesto de celdas del servidor (400 `demasiadas_celdas`), la pide
 * otra vez sin sus años más antiguos (`ventanaEnPresupuesto`): la Serie enseña los que caben.
 */
async function pedirLaVentana(
  pv: PeticionVentana,
  ventana: readonly string[],
  todos: readonly string[],
  aniosEje: AniosDelEje,
): Promise<EntradaDatos> {
  let r = await pedirVentana(pv.datos);
  let anios = pv.anios;
  if ("error" in r && r.demasiadas) {
    const cabe = aniosDeVentana(
      ventanaEnPresupuesto(ventana, todos, r.demasiadas.estimadas, r.demasiadas.maximo, aniosEje),
      aniosEje,
    );
    if (cabe && cabe.desde > anios.desde) {
      anios = { desde: cabe.desde, hasta: anios.hasta };
      r = await pedirVentana(conEje(pv.datos.sola, pv.datos.fuera, anios).datos);
    }
  }
  VENTANA_DE.set(r, { sinEje: pv.sinEje, ...anios, recortada: anios.desde > pv.anios.desde });
  return r;
}

/** La consulta de React Query de una ventana (o una apagada, sin petición). */
function consultaVentana(
  pv: PeticionVentana | null,
  listo: boolean,
  ventana: readonly string[],
  todos: readonly string[],
  aniosEje: AniosDelEje,
) {
  return {
    queryKey: (pv?.clave ?? ["datos", "serie", "sin-peticion"]) as unknown[],
    queryFn: () => pedirLaVentana(pv!, ventana, todos, aniosEje),
    enabled: !!pv && listo,
    staleTime: Infinity,
    retry: reintentarIndicador,
    retryDelay: esperaIndicador,
    // Mientras llega una ventana nueva (la cinta se mueve), la anterior de lo mismo: sus periodos siguen.
    placeholderData: (prev: EntradaDatos | undefined, prevQuery: Query<EntradaDatos, Error, EntradaDatos, unknown[]> | undefined) =>
      prev && prevQuery && pv && VENTANA_DE.get(prev)?.sinEje === pv.sinEje ? prev : undefined,
  };
}

/** Las lecturas de un periodo ya hechas, por respuesta (la misma respuesta da el mismo objeto). */
const LEIDAS = new WeakMap<object, Map<string, IndicadorResponse>>();

/**
 * Lo de la petición `i` en el periodo `periodo` de la respuesta `x` de una ventana, en la forma de hoy: lo del
 * nivel de la vista (`deFuera = false`) o lo de los miembros de otro nivel (`true`). `undefined` sin respuesta
 * o si la respuesta no trae ese año (la de otra ventana, mientras llega la nueva).
 */
function leerPeriodo(
  x: EntradaDatos | undefined,
  pv: PeticionVentana,
  i: number,
  periodo: string,
  aniosEje: AniosDelEje,
  fuera: readonly string[],
  deFuera: boolean,
): IndicadorResponse | undefined {
  if (!x) return undefined;
  const info = VENTANA_DE.get(x);
  const anio = aniosEje.get(periodo) ?? null;
  if (info && (anio === null || anio < info.desde || anio > info.hasta)) return undefined;
  const c: ConsultaIndicadores = { ...pv.consultas[i]!, periodo };
  if ("error" in x) return deFuera ? undefined : aIndicadorResponse(x, c);
  const medida = pv.medidaDe[i]!;
  const pedidas = fueraDe(x, fuera);
  const k = `${deFuera ? "f" : "n"}|${medida}|${periodo}|${JSON.stringify(c)}|${fuera.join(",")}|${pedidas.join(",")}`;
  let porLectura = LEIDAS.get(x);
  if (!porLectura) LEIDAS.set(x, (porLectura = new Map()));
  let out = porLectura.get(k);
  if (!out) {
    const corte = corteDeRespuesta(x, medida, periodo);
    out = deFuera
      ? respuestaDeFuera(corte, c, fuera, pedidas)
      : aRespuestaIndicadores(corte, c, pedidas.length > 0 ? { fuera: pedidas } : {});
    porLectura.set(k, out);
  }
  return out;
}

/** Una petición sin su periodo (el de cada punto de la serie lo pone `conPeriodoCinta`), si no es fijo. */
function sinPeriodoDeCinta(r: IndicadorReq): IndicadorReq {
  if (r.periodoFijo || r.periodo === undefined) return r;
  const { periodo: _p, ...resto } = r;
  void _p;
  return resto;
}

/** Lo de cada petición en cada periodo por la ruta vieja, por `periodo|i` (`i`, su posición en `reqs`). */
type LecturasViejas = ReadonlyMap<string, IndicadorResponse>;
const SIN_VIEJAS: LecturasViejas = new Map();

/**
 * LA RESERVA DE LA VENTANA: donde el punto único no sabe servir la Serie —`donde` es «vieja» (sin la
 * jerarquía del mundo o la de la vista, o un ámbito propio sin sus niveles) o la pregunta no cabe en una
 * petición— cada periodo se pide por la ruta vieja, como hasta D7 y como lo pide el mapa en ese caso. Sin
 * miembros de otro nivel (la ruta vieja no los trae).
 */
function useVentanaVieja(
  activa: boolean,
  reqs: readonly IndicadorReq[],
  ventana: readonly string[],
  dato: NivelDelDato,
  nivel: string,
  completar: boolean,
): { lecturas: LecturasViejas; cargando: boolean } {
  const planes = useMemo(() => {
    if (!activa) return [];
    return ventana.flatMap((periodo) => reqs.map((r, i) => {
      const req = conPeriodoCinta(r, periodo);
      return { k: `${periodo}|${i}`, pl: planDePeticion(req, claveDeReq(req), dato, nivel, completar, "vieja") };
    }));
  }, [activa, reqs, ventana, dato, nivel, completar]);
  const qs = useQueries({
    queries: planes.map(({ pl }) => ({
      queryKey: pl.vieja.clave as unknown[],
      queryFn: () => fetchJSON<IndicadorResponse>(pl.vieja.url),
      staleTime: Infinity,
      retry: reintentarIndicador,
      retryDelay: esperaIndicador,
    })),
  });
  const clave = qs.map((q) => q.dataUpdatedAt).join(",");
  const lecturas = useMemo(
    () => (planes.length === 0 ? SIN_VIEJAS : new Map(planes.flatMap(({ k }, i) => {
      const d = qs[i]?.data as IndicadorResponse | undefined;
      return d ? [[k, d] as const] : [];
    }))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clave, planes],
  );
  return { lecturas, cargando: qs.some((q) => q.isLoading) };
}

/** El mismo array mientras no cambie su contenido (`clave`). */
function useEstable<T>(valor: T, clave: string): T {
  // `clave` es el contenido de `valor`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => valor, [clave]);
}

export function useSerieDato(
  sujetos: Sujeto[],
  ctx: CtxSujetos,
  opts: {
    ventana: number | null;
    /** Calcula además una serie por fuente (`porFuente`); solo con ≥ 2 fuentes. */
    porFuente?: boolean;
  },
): SerieDato {
  const locale = useLocale();
  const dato = useAppStore((s) => s.dato);
  const comparacion = useAppStore((s) => s.comparacion);
  const nivelVista = useAppStore((s) => s.nivel);
  const completar = useAppStore((s) => s.autocompletar);
  // El nivel del DATO (el de un nivel servido es su `nivelDato`, fase 3 C2b): pregunta al catálogo.
  const nivel = useNivelDatoActivo();
  const escalera = useEscaleraDeLaVista();
  const { reqs: reqsCinta, metrica: metricaActiva } = useDatoActivo();
  const { indicadores } = useIndicadores();
  const { itemsBase, loading: vistaCargando, error: vistaError } = useTerritoryData();
  // Mientras la vista no tiene aún ninguna fila, no se pide: la ventana por defecto depende de cuántas
  // tiene (`ventanaPorDefecto`), y pedir la corta para pedir enseguida la larga serían dos peticiones.
  const esperaVista = vistaCargando && !vistaError && itemsBase.length === 0;
  const overrides = useOverridesIndicador();

  // Por su contenido: mover la cinta da otra métrica igual, y con ella no se recalculan las líneas.
  const metricaEstable = useEstable(metricaActiva, JSON.stringify(metricaActiva ?? null));
  const metrica: MetricaIndicador | null = metricaEstable?.kind === "indicador" ? metricaEstable : null;
  const formula: MetricaFormula | null = metricaEstable?.kind === "formula" ? metricaEstable : null;
  // Lo que se lee en cada periodo: el indicador o la fórmula.
  const metricaValor: QueryMetric | null = metrica ?? formula;
  const codigo = metrica?.codigo ?? (formula ? "fx" : null);

  // Las peticiones del dato sin el periodo de la cinta (cada punto pone el suyo): mover la cinta no cambia
  // la Serie si no cambia su ventana.
  const reqsSinCinta = useMemo(() => (codigo ? reqsCinta.map(sinPeriodoDeCinta) : SIN_REQS), [codigo, reqsCinta]);
  const reqs = useEstable(reqsSinCinta, JSON.stringify(reqsSinCinta));

  const ficha = useMemo(
    () => (codigo ? (indicadores.find((i) => i.codigo === codigo) ?? null) : null),
    [indicadores, codigo],
  );
  // El mundo (nivel `mundo`, sin geometría) solo se pide si hay un sujeto «Mundo» a la
  // vista; sus periodos se unen a los del nivel pintado para que compartan eje.
  const hayMundo = sujetos.some((s) => s.tipo === "mundo");
  // El eje y el año de cada periodo (el del catálogo): con él, la ventana se pide como un rango de años.
  const ejeCalc = useMemo((): { periodos: string[]; anios: AniosDelEje } => {
    // Una fórmula: los años en los que TODOS sus operandos de la cinta tienen dato.
    if (formula) {
      const comunes = aniosComunes(formula.formula, indicadores, nivel, escalera);
      return { periodos: comunes.map(String), anios: new Map(comunes.map((a) => [String(a), a])) };
    }
    const nivelMundo = hayMundo ? NIVEL_MUNDO : null;
    return {
      periodos: periodosDeLaSerie(ficha, dato.variante, nivel, nivelMundo),
      anios: aniosDeLaSerie(ficha, dato.variante, nivel, nivelMundo),
    };
  }, [ficha, dato.variante, nivel, hayMundo, formula, indicadores, escalera]);
  // Por su contenido (el eje sale de sus periodos con su año, en el orden en que llegan): mover la cinta
  // no cambia la Serie.
  const claveEje = useMemo(() => JSON.stringify([...ejeCalc.anios]), [ejeCalc]);
  const periodosTodos = useEstable(ejeCalc.periodos, claveEje);
  const aniosEje = useEstable(ejeCalc.anios, claveEje);
  const ventanaCalc = useMemo(
    () => ventanaDe(periodosTodos, opts.ventana, dato.periodo),
    [periodosTodos, opts.ventana, dato.periodo],
  );
  const ventana = useEstable(ventanaCalc, ventanaCalc.join("\n"));
  const anios = useMemo(() => aniosDeVentana(ventana, aniosEje), [ventana, aniosEje]);

  // Las fuentes extra del dato (como en el mapa, `combinarDatos`): medidas de la MISMA petición. El Mundo
  // solo usa la primaria.
  const listaCalc = useMemo(() => fuentesActivas(dato, comparacion), [dato, comparacion]);
  const lista = useEstable(listaCalc, JSON.stringify(listaCalc));
  const claveActiva = JSON.stringify([dato.metrica, dato.dimensiones]);
  const activa = useMemo(
    () => (codigo ? reqActivaDe({ metrica: dato.metrica, dimensiones: dato.dimensiones }, reqs) : null),
    // `dato.metrica` y `dato.dimensiones` por su contenido (`claveActiva`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [codigo, reqs, claveActiva],
  );
  const extras = useMemo<PeticionFuente[]>(
    () => (activa && lista.length > 1 && ventana.length > 0 ? reqsDeFuentes(activa.req, lista.slice(1), ventana.at(-1)!) : SIN_EXTRAS),
    [activa, lista, ventana],
  );

  // ── La petición del nivel: las medidas que se mueven con el eje y las fuentes extra ──
  const datoNivel = useNivelDelDato(nivelVista);
  const donde = useDondePedir(datoNivel.nivel);
  const deFuera = useMiembrosDeFuera();
  const fuera = deFuera.claves;
  const movibles = useMemo(() => reqs.filter((r) => !r.periodoFijo), [reqs]);
  const pv = useMemo(
    () => anios
      ? peticionDeVentana([...movibles, ...extras.map((e) => sinPeriodoDeCinta(e.req))], anios, datoNivel, nivelVista, completar, donde, fuera)
      : null,
    [anios, movibles, extras, datoNivel, nivelVista, completar, donde, fuera],
  );
  const qNivel = useQuery(consultaVentana(pv, deFuera.listo && !esperaVista, ventana, periodosTodos, aniosEje));
  const reqsVentana = useMemo(() => [...movibles, ...extras.map((e) => sinPeriodoDeCinta(e.req))], [movibles, extras]);
  const viejaNivel = useVentanaVieja(
    !esperaVista && ventana.length > 0 && donde !== null && (donde === "vieja" || (reqsVentana.length > 0 && !pv)),
    reqsVentana, ventana, datoNivel, nivelVista, completar,
  );

  // ── La del Mundo (otro nivel), sin fuentes extra ni miembros de otro nivel ──
  const datoMundo = useNivelDelDato(NIVEL_MUNDO);
  const dondeMundo = useDondePedir(datoMundo.nivel);
  const pvMundo = useMemo(
    () => (anios && hayMundo && !formula ? peticionDeVentana(movibles, anios, datoMundo, NIVEL_MUNDO, completar, dondeMundo, SIN_FUERA) : null),
    [anios, hayMundo, formula, movibles, datoMundo, completar, dondeMundo],
  );
  const qMundo = useQuery(consultaVentana(pvMundo, !esperaVista, ventana, periodosTodos, aniosEje));
  const viejaMundo = useVentanaVieja(
    hayMundo && !formula && !esperaVista && ventana.length > 0 && dondeMundo !== null
      && (dondeMundo === "vieja" || (movibles.length > 0 && !pvMundo)),
    movibles, ventana, datoMundo, NIVEL_MUNDO, completar,
  );

  // ── Los operandos con periodo fijo: la petición del punto único de ese periodo ──
  const fijos = useMemo(() => reqs.filter((r) => r.periodoFijo), [reqs]);
  const planesFijos = useMemo(
    () => fijos.map((r) => planDePeticion(r, claveDeReq(r), datoNivel, nivelVista, completar, donde, fuera, deFuera.listo)),
    [fijos, datoNivel, nivelVista, completar, donde, fuera, deFuera.listo],
  );
  const qFijos = useQueries({
    queries: planesFijos.map((pl) => ({
      // Sin pregunta del punto único (`donde` «vieja» o fuera del contrato), la ruta vieja, como el mapa.
      queryKey: (pl.datos?.clave ?? (donde === null ? ["datos", "serie", "sin-peticion"] : pl.vieja.clave)) as unknown[],
      queryFn: (): Promise<EntradaDatos | IndicadorResponse> =>
        pl.datos ? pedirDatosDelPlan(pl.datos) : fetchJSON<IndicadorResponse>(pl.vieja.url),
      enabled: (!!pl.datos || donde !== null) && pl.listo,
      staleTime: Infinity,
      retry: reintentarIndicador,
      retryDelay: esperaIndicador,
    })),
  });
  const fijosKey = qFijos.map((q) => q.dataUpdatedAt).join(",");
  const respuestasFijas = useMemo(
    () => new Map(fijos.map((r, i) => {
      const x = qFijos[i]?.data as EntradaDatos | IndicadorResponse | undefined;
      const pl = planesFijos[i]!;
      return [r, aIndicadorResponse(x, pl.consulta, fueraDe(x, fuera))] as const;
    })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fijosKey, fijos, planesFijos, fuera],
  );

  const cargando = (q: { isFetching: boolean; isPlaceholderData: boolean; data: unknown }) =>
    q.isFetching && (q.isPlaceholderData || q.data === undefined);
  const loading = (esperaVista && (!!pv || !!pvMundo)) || cargando(qNivel) || cargando(qMundo) || qFijos.some((q) => q.isLoading)
    || viejaNivel.cargando || viejaMundo.cargando;

  // La ventana que se enseña: la pedida o, si no cabía en el presupuesto de celdas, sus periodos que caben.
  const xNivel = qNivel.data;
  const recorte = xNivel && !qNivel.isPlaceholderData ? VENTANA_DE.get(xNivel) : undefined;
  const recortadaPorPresupuesto = !!recorte?.recortada;
  const periodosCalc = useMemo(
    () => (recorte?.recortada ? ventanaDesde(ventana, recorte.desde, aniosEje) : ventana),
    [ventana, recorte, aniosEje],
  );
  const periodos = useEstable(periodosCalc, periodosCalc.join("\n"));

  // ── Cada periodo, como lo lee el mapa ──
  const { suprimidos, suprimidosKey } = useCodigosSuprimidos(nivelVista);
  const { suprimidos: suprimidosMundo, suprimidosKey: suprimidosMundoKey } = useCodigosSuprimidos(NIVEL_MUNDO);
  const errorNivel = !!qNivel.error && !xNivel;
  const statusNivel = statusDe(qNivel.error);
  const porPeriodo = useMemo(() => {
    const out = new Map<string, Omit<IndicadorData, "loading">>();
    if (!pv && fijos.length === 0 && viejaNivel.lecturas.size === 0) return out;
    for (const periodo of periodos) {
      const reqsPeriodo = reqs.map((r) => conPeriodoCinta(r, periodo));
      let j = 0;
      const datas = reqs.map((r) => {
        if (r.periodoFijo) return respuestasFijas.get(r);
        const i = j++;
        return pv ? leerPeriodo(xNivel, pv, i, periodo, aniosEje, fuera, false) : viejaNivel.lecturas.get(`${periodo}|${i}`);
      });
      if (datas.every((d) => d === undefined)) continue;
      out.set(periodo, suprimirCodigos(agruparRespuestas(reqsPeriodo, datas), suprimidos));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodos, aniosEje, reqs, pv, xNivel, respuestasFijas, fuera, suprimidosKey, viejaNivel.lecturas]);
  // Lo de los miembros de otro nivel de cada periodo (solo cuentan en los grupos, como en el mapa y la Tabla).
  const porPeriodoFuera = useMemo(() => {
    const out = new Map<string, DatosDeFuera>();
    if (!pv || fuera.length === 0) return out;
    for (const periodo of periodos) {
      const reqsPeriodo = movibles.map((r) => conPeriodoCinta(r, periodo));
      const datas = movibles.map((_r, i) => leerPeriodo(xNivel, pv, i, periodo, aniosEje, fuera, true));
      if (datas.every((d) => d === undefined)) continue;
      const { byCodigo, procedenciaByCodigo, licenciasByCodigo, periodoByCodigo } = agruparRespuestas(reqsPeriodo, datas);
      out.set(periodo, { byCodigo, procedenciaByCodigo, licenciasByCodigo, periodoByCodigo });
    }
    return out;
  }, [periodos, aniosEje, movibles, pv, xNivel, fuera]);
  const extrasPorPeriodo = useMemo(() => {
    const out = new Map<string, ResultadoFuente[]>();
    if ((!pv && viejaNivel.lecturas.size === 0) || extras.length === 0) return out;
    for (const periodo of periodos) {
      out.set(periodo, extras.map((e, k) => {
        const i = movibles.length + k;
        const data = pv ? leerPeriodo(xNivel, pv, i, periodo, aniosEje, fuera, false) : viejaNivel.lecturas.get(`${periodo}|${i}`);
        return resultadoDeFuente(
          { ...e, req: { ...e.req, periodo } },
          { data, cargando: pv ? !xNivel : data === undefined, error: pv ? errorNivel : false, status: pv ? statusNivel : null },
          suprimidos,
          locale,
        );
      }));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodos, aniosEje, extras, pv, xNivel, movibles, fuera, errorNivel, statusNivel, suprimidosKey, locale, viejaNivel.lecturas]);

  const base = useMemo(() => sinIndicadores(itemsBase), [itemsBase]);
  const itemsPorPeriodo = useMemo(() => {
    const out = new Map<string, Fila[]>();
    for (const [periodo, d0] of porPeriodo) {
      let d = d0;
      if (activa && lista.length > 1) {
        // La misma regla que el mapa con una primaria sustituida (`primariaEfectiva`).
        const p = primariaEfectiva(lista, d0.resolucionByCodigo?.get(activa.clave), extrasPorPeriodo.get(periodo) ?? []);
        d = combinarDatos(d0, activa.clave, p.primariaId, p.extras).datos;
      }
      out.set(
        periodo,
        enriquecerConIndicadores(
          base, d.byCodigo, overrides, d.procedenciaByCodigo, d.licenciasByCodigo, d.periodoByCodigo,
          d.fuentesByCodigo,
        ),
      );
    }
    return out;
  }, [porPeriodo, base, overrides, extrasPorPeriodo, activa, lista]);

  // La base de los GRUPOS de cada periodo: los items más los miembros de otro nivel con su dato (como en el
  // mapa y en la Tabla). El total del ámbito es el de sus ubicaciones.
  const filasFuera = useFilasDeFuera();
  const gruposPorPeriodo = useMemo(() => {
    const out = new Map<string, Fila[]>();
    if (filasFuera.length === 0) return out;
    for (const [periodo, items] of itemsPorPeriodo) {
      const f = porPeriodoFuera.get(periodo);
      if (!f) continue;
      const conDato = enriquecerConIndicadores(
        filasFuera, f.byCodigo, overrides, f.procedenciaByCodigo, f.licenciasByCodigo, f.periodoByCodigo,
      );
      out.set(periodo, [...items, ...conDato]);
    }
    return out;
  }, [filasFuera, itemsPorPeriodo, porPeriodoFuera, overrides]);

  // «Una línea por fuente»: la serie de cada sujeto según CADA fuente sola, con los
  // mismos datos ya pedidos para combinar (ninguna petición más). Sin las ediciones
  // del escenario: estas líneas cuentan lo que publica cada fuente, no la simulación.
  const porFuente = useMemo<SerieFuente[] | null>(() => {
    if (!opts.porFuente || !activa || lista.length < 2 || !metrica) return null;
    return lista.map((f, posicion) => {
      const id = idFuente(f);
      const itemsDeFuente = new Map<string, Fila[]>();
      for (const [periodo, d0] of porPeriodo) {
        const entrada = posicion === 0 ? null : (extrasPorPeriodo.get(periodo)?.find((r) => r.id === id)?.entrada ?? null);
        if (posicion > 0 && !entrada) continue;
        const d = datosDeFuente(d0, activa.clave, entrada);
        itemsDeFuente.set(
          periodo,
          enriquecerConIndicadores(base, d.byCodigo, undefined, d.procedenciaByCodigo, d.licenciasByCodigo, d.periodoByCodigo),
        );
      }
      const series = new Map<string, Array<number | null>>();
      for (const s of sujetos) {
        series.set(
          claveSujeto(s),
          periodos.map((p) => {
            const items = itemsDeFuente.get(p);
            if (!items || s.tipo === "mundo") return null;
            const item = resolverSujeto(s, items, ctx);
            const v = item ? getMetricValue(item, metrica) : null;
            return typeof v === "number" && Number.isFinite(v) ? v : null;
          }),
        );
      }
      return { id, posicion, series };
    });
  }, [opts.porFuente, activa, lista, metrica, porPeriodo, extrasPorPeriodo, base, sujetos, periodos, ctx]);

  // El item del mundo va APARTE de los del nivel: no es una fila del mapa, y metido
  // entre ellos lo sumarían el total y cualquier grupo. Solo lo resuelve «Mundo».
  const xMundo = qMundo.data;
  const mundoPorPeriodo = useMemo(() => {
    const out = new Map<string, Fila>();
    if (!pvMundo && viejaMundo.lecturas.size === 0) return out;
    for (const periodo of periodos) {
      const reqsPeriodo = movibles.map((r) => conPeriodoCinta(r, periodo));
      const datas = movibles.map((_r, i) =>
        pvMundo ? leerPeriodo(xMundo, pvMundo, i, periodo, aniosEje, SIN_FUERA, false) : viejaMundo.lecturas.get(`${periodo}|${i}`),
      );
      if (datas.every((d) => d === undefined)) continue;
      const d = suprimirCodigos(agruparRespuestas(reqsPeriodo, datas), suprimidosMundo);
      const [mundo] = enriquecerConIndicadores(
        [itemMundo(locale)], d.byCodigo, undefined, d.procedenciaByCodigo, d.licenciasByCodigo, d.periodoByCodigo,
      );
      out.set(periodo, mundo);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pvMundo, xMundo, periodos, aniosEje, movibles, locale, suprimidosMundoKey, viejaMundo.lecturas]);

  const itemsDe = useCallback((periodo: string) => itemsPorPeriodo.get(periodo) ?? SIN_ITEMS, [itemsPorPeriodo]);
  const itemPor = useCallback(
    (periodo: string, sujeto: Sujeto) =>
      sujeto.tipo === "mundo"
        ? (mundoPorPeriodo.get(periodo) ?? null)
        : resolverSujeto(
            sujeto,
            sujeto.tipo === "grupo" ? (gruposPorPeriodo.get(periodo) ?? itemsDe(periodo)) : itemsDe(periodo),
            ctx,
          ),
    [itemsDe, ctx, mundoPorPeriodo, gruposPorPeriodo],
  );

  const series = useMemo(() => {
    const out = new Map<string, Array<number | null>>();
    for (const s of sujetos) {
      out.set(
        claveSujeto(s),
        periodos.map((p) => {
          const item = metricaValor ? itemPor(p, s) : null;
          const v = item && metricaValor ? getMetricValue(item, metricaValor) : null;
          return typeof v === "number" && Number.isFinite(v) ? v : null;
        }),
      );
    }
    return out;
  }, [sujetos, periodos, metricaValor, itemPor]);

  // Sin periodo fijado el mapa enseña el más reciente: es el que se resalta.
  const periodoActivo = dato.periodo ?? periodosTodos[periodosTodos.length - 1] ?? null;
  const periodoActivoIdx = periodoActivo ? periodos.indexOf(periodoActivo) : -1;

  return {
    metrica, formula, periodosTodos, periodos, recortadaPorPresupuesto, series, periodoActivoIdx, itemPor, itemsDe,
    loading, porFuente,
  };
}

const SIN_REQS: IndicadorReq[] = [];

const SIN_EXTRAS: PeticionFuente[] = [];

const SIN_FUERA: readonly string[] = [];

const SIN_ITEMS: Fila[] = [];
