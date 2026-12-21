"use client";

import { claveEfectiva } from "@/lib/core/claveIndicador";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { useProxyReasignacionActivo } from "@/lib/query/useProxyReasignacion";
import { componerCreditos } from "@/lib/core/linaje";
import { MAX_FUENTES } from "@/lib/core/fuentes";
import type { FuenteDataset, FuenteEnUso } from "@/lib/types";
import { useFuenteGeom, useFuentesDeConsulta } from "@/lib/query/useProcedencia";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import type { CreditoDominio, CreditosDominio, CtxCreditos } from "@/lib/dominios/tipos";
import type { ResumenCombinacion } from "@/lib/query/useDatoCombinado";
import type { FuenteElegida } from "@/lib/store/types";
import { claveOperando, hojasDato, type Formula } from "@/lib/core/formula";
import { useLocale } from "@/lib/i18n/navegacion";
import { tieneInterpretacion } from "@/lib/core/cartografia";
import { useCartografia } from "@/lib/query/useCartografias";
import { lineasDeFronteras, type CreditoFronteras } from "@/lib/dominios/historico/atribucionFronteras";
import { useFronterasHist } from "@/lib/query/useFronterasHist";
import { useNivelDatoActivo } from "@/lib/query/useIndicadorData";
import { useEleccionVista } from "@/lib/dominios/electoral/useEleccionVista";

/** La petición de créditos de una fuente (la del hook de procedencia). */
type ReqCredito = {
  indicador: string;
  nivel: string;
  variante?: Record<string, string>;
  dimensiones?: Record<string, string> | null;
  periodo: string | null;
  fuente?: string;
  dataset?: string;
};

/**
 * Con varias fuentes: la petición de créditos de cada fuente EXTRA que aporta algo
 * (una que no aporta ningún territorio no está en pantalla y no se acredita), en
 * huecos fijos de `MAX_FUENTES - 1`. Los huecos fijos son a propósito: el número de
 * llamadas a hooks no puede cambiar entre renders.
 */
export function reqsCreditoExtra(
  base: ReqCredito | null,
  combinacion: ResumenCombinacion | null,
): (ReqCredito | null)[] {
  const out: (ReqCredito | null)[] = Array.from({ length: MAX_FUENTES - 1 }, () => null);
  if (!base || !combinacion) return out;
  const { fuente: _f, dataset: _d, ...resto } = base;
  void _f;
  void _d;
  combinacion.fuentes
    .filter((f) => f.posicion > 0 && f.recuento > 0)
    .slice(0, out.length)
    .forEach((f, i) => {
      out[i] = {
        ...resto,
        ...(f.fuente.sourceId ? { fuente: f.fuente.sourceId } : { dataset: f.fuente.dataset ?? undefined }),
      };
    });
  return out;
}

/**
 * Con una FÓRMULA en el mapa: la petición de créditos de CADA operando de dato, en
 * los mismos `MAX_FUENTES` huecos fijos (una fórmula tiene como mucho
 * `MAX_OPERANDOS_DATO` = 4). El resultado de una fórmula se acredita a todas sus
 * fuentes: la licencia del resultado es la unión de las suyas.
 */
export function reqsCreditoFormula(
  f: Formula,
  nivel: string,
  periodoDe: (clave: string) => string | null,
  periodoSobre?: string | null,
): (ReqCredito | null)[] {
  const out: (ReqCredito | null)[] = Array.from({ length: MAX_FUENTES }, () => null);
  hojasDato(f.raiz).slice(0, MAX_FUENTES).forEach((op, i) => {
    out[i] = {
      indicador: claveEfectiva(op.codigo, op.dimensiones),
      nivel,
      ...(op.variante ? { variante: op.variante } : {}),
      dimensiones: op.dimensiones ?? null,
      periodo: op.periodo ?? (periodoSobre !== undefined ? periodoSobre : periodoDe(claveOperando(op))),
      ...(op.fuente ? { fuente: op.fuente } : op.dataset ? { dataset: op.dataset } : {}),
    };
  });
  return out;
}

/** Las fuentes en uso de varias consultas, sin repetir ninguna (por `sourceId`). */
export function unirFuentesEnUso(listas: ReadonlyArray<readonly FuenteEnUso[] | undefined>): FuenteEnUso[] {
  const out: FuenteEnUso[] = [];
  for (const l of listas) for (const f of l ?? []) if (!out.some((x) => x.sourceId === f.sourceId)) out.push(f);
  return out;
}

export interface Creditos {
  /** Líneas de crédito ya compuestas, en el orden en que se citan. */
  lineas: string[];
  geom: FuenteDataset | null;
  /**
   * Lo que acredita el dominio que se mira (`InterfazDominio.creditos`): con una elección, la
   * fuente de sus resultados y, en las de fuera, el índice de Poliwave. Sin dominio, nada.
   */
  dominio: readonly CreditoDominio[];
  datos: FuenteEnUso[];
  /**
   * Las fuentes históricas con licencia propia que se están dibujando, incluida la segunda
   * opinión. Sus líneas literales ya van en `lineas`; esto lleva lo demás que hay que
   * enseñar y exportar: licencia, enlaces, avisos e instantánea.
   */
  fronteras: CreditoFronteras[];
}

/** Sin dominio que acredite nada: la consulta apagada (clave y función estables). */
const SIN_CONSULTA = ["creditos", "sinDominio"] as const;
const sinRespuesta = async () => null;
const SIN_CREDITOS: readonly CreditoDominio[] = Object.freeze([]);

/**
 * La respuesta de la consulta con que un dominio acredita lo suyo (`CreditosDominio.consulta`): la de
 * sus créditos y la de la ficha de linaje de un campo suyo, que así comparten la caché (una petición
 * por elección, ni una más al abrir la ficha). Sin dominio o sin nada que pedir, apagada.
 */
export function useConsultaDominio(creditos: CreditosDominio | null, ctx: CtxCreditos) {
  const consulta = creditos?.consulta(ctx) ?? null;
  const q = useQuery<unknown>({
    queryKey: consulta?.queryKey ?? SIN_CONSULTA,
    queryFn: consulta?.queryFn ?? sinRespuesta,
    enabled: consulta !== null,
    ...(consulta?.staleTime !== undefined ? { staleTime: consulta.staleTime } : {}),
  });
  return { consulta, respuesta: q.data, cargando: q.isLoading };
}

/**
 * Las fuentes que están sirviendo lo que hay en pantalla — geometría del nivel,
 * lo del dominio que se mira (la elección activa) y serie del indicador — y sus
 * créditos ya compuestos.
 *
 * Vive en un hook y no en el componente que lo pinta porque `attribution_required`
 * vale `true` por defecto en el catálogo: la atribución tiene que sobrevivir a que
 * se mueva o se retire la barra que la enseñaba. Todas las consultas comparten
 * `queryKey` con las de la ficha de procedencia, así que tenerlo en dos sitios a la
 * vez no cuesta una petición más.
 */
/**
 * `sobre` sustituye la elección, el periodo o la FUENTE de la vista activa: es lo que
 * permite acreditar TAMBIÉN la B de una comparación (otra elección, otro periodo, otra
 * fuente) con las mismas reglas y las mismas consultas cacheadas. Sin él, describe lo
 * que hay en pantalla. Con `fuente`, se acredita esa fuente sola en el periodo de la A.
 */
export function useCreditos(sobre?: {
  eleccionId?: string;
  periodo?: string | null;
  fuente?: FuenteElegida;
}): Creditos {
  // El nivel del DATO (el de un nivel servido es su `nivelDato`, fase 3 C2b): pregunta al catálogo.
  const nivel = useNivelDatoActivo();
  const eleccionActiva = useEleccionVista();
  const eleccionId = sobre?.eleccionId ?? eleccionActiva;
  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);

  // La atribución describe el dato que se está viendo de verdad: misma edición y
  // mismo periodo que resolvió el punto único, no una reconstrucción a mano.
  const { reqProcedencia, combinacion, periodoDe, metrica } = useDatoActivo();
  const periodoSobre = sobre?.periodo;
  const fuenteSobre = sobre?.fuente;
  const formula = metrica?.kind === "formula" ? metrica.formula : null;
  const reqsFormula = useMemo(
    () => (formula ? reqsCreditoFormula(formula, nivel, periodoDe, periodoSobre) : null),
    [formula, nivel, periodoDe, periodoSobre],
  );
  const reqSerie = useMemo(() => {
    if (reqsFormula) return reqsFormula[0];
    if (!reqProcedencia) return null;
    const indicador = claveEfectiva(reqProcedencia.codigo, reqProcedencia.dimensiones);
    const base = {
      indicador,
      nivel,
      variante: reqProcedencia.variante,
      // Sin la expresión se acreditaba la de defecto: el PIB per cápita de
      // Maddison citaba al WEO, que es quien publica el PIB «a secas».
      dimensiones: reqProcedencia.dimensiones,
      periodo: periodoSobre !== undefined ? periodoSobre : (reqProcedencia.periodo ?? null),
    };
    if (fuenteSobre)
      return {
        ...base,
        periodo: base.periodo ?? periodoDe(indicador),
        ...(fuenteSobre.sourceId ? { fuente: fuenteSobre.sourceId } : { dataset: fuenteSobre.dataset ?? undefined }),
      };
    return { ...base, fuente: reqProcedencia.fuente, dataset: reqProcedencia.dataset };
  }, [reqsFormula, reqProcedencia, nivel, periodoSobre, fuenteSobre, periodoDe]);
  // Las extras se piden con el periodo que se ve (el de la primaria), igual que sus valores.
  // Acreditando una fuente B concreta, no hay extras: la B es esa fuente sola.
  const reqsExtra = useMemo(() => {
    // Una fórmula: los huecos de las extras son sus otros operandos.
    if (reqsFormula) return reqsFormula.slice(1);
    if (!reqSerie || fuenteSobre) return reqsCreditoExtra(null, null);
    const periodo = reqSerie.periodo ?? periodoDe(reqSerie.indicador);
    return reqsCreditoExtra({ ...reqSerie, periodo }, combinacion);
  }, [reqsFormula, reqSerie, combinacion, periodoDe, fuenteSobre]);

  const locale = useLocale();
  // Una interpretación se acredita por la geometría que dibuja (su `credito`, con el texto literal que
  // fija la fuente) y, mientras llega, por el catálogo: no tiene ficha en el registro de lindes del
  // mundo. Se pregunta por capacidad (con fecha y con interpretación propia), no por su nombre.
  const { creditos: creditosFronteras } = useFronterasHist();
  const cartografia = useCartografia(fuenteFronteras);
  const conInterpretacion = cartografia?.conFecha === true && tieneInterpretacion(cartografia);
  const geomPropia = !(nivel === "pais" && conInterpretacion);
  // En otro nivel una interpretación guardada no dibuja nada: las geometrías son las del nivel.
  const fuenteDelNivel = conInterpretacion ? null : fuenteFronteras;
  const { data: geom } = useFuenteGeom(nivel, fuenteDelNivel, geomPropia, eleccionId);
  // Lo del dominio que se mira lo acredita él (`InterfazDominio.creditos`): dice qué pedir y qué
  // citar con la respuesta. Mirando un indicador o sin dato no hay ninguno, y nada se pide.
  const creditosDominio = INTERFAZ.creditos(useDominioActivo()?.id ?? null);
  const { consulta: consultaDominio, respuesta: respuestaDominio } = useConsultaDominio(creditosDominio, { eleccionId });
  const deDominio = useMemo(
    () =>
      creditosDominio && consultaDominio && respuestaDominio !== undefined
        ? creditosDominio.creditos(respuestaDominio, locale)
        : SIN_CREDITOS,
    [creditosDominio, consultaDominio, respuestaDominio, locale],
  );
  const { data: datos } = useFuentesDeConsulta(reqSerie);
  // Huecos fijos (MAX_FUENTES - 1 = 3): uno por fuente extra, apagado si no hay.
  const { data: extra1 } = useFuentesDeConsulta(reqsExtra[0]);
  const { data: extra2 } = useFuentesDeConsulta(reqsExtra[1]);
  const { data: extra3 } = useFuentesDeConsulta(reqsExtra[2]);
  // Con algo APROXIMADO en el escenario (una comunidad que se va de España), el proxy
  // también está en pantalla: su fuente se acredita (Eurostat). Sin reasignaciones, apagado.
  const proxyReasig = useProxyReasignacionActivo();
  const reqProxy = useMemo(
    () => (proxyReasig && !fuenteSobre && periodoSobre === undefined ? proxyReasig.credito : null),
    [proxyReasig, fuenteSobre, periodoSobre],
  );
  const { data: deProxy } = useFuentesDeConsulta(reqProxy);

  const fuentesDato = useMemo(
    () =>
      extra1 || extra2 || extra3 || deProxy
        ? unirFuentesEnUso([datos?.fuentes, extra1?.fuentes, extra2?.fuentes, extra3?.fuentes, deProxy?.fuentes])
        : (datos?.fuentes ?? []),
    [datos, extra1, extra2, extra3, deProxy],
  );

  return useMemo(
    () => ({
      lineas: [
        ...lineasDeFronteras(creditosFronteras),
        ...componerCreditos(
          {
            geom: geomPropia ? geom?.fuente : null,
            dominio: deDominio.flatMap((c) => (c.linea ? [c.linea] : [])),
            fuentes: fuentesDato,
          },
          locale,
        ),
      ],
      geom: geomPropia ? (geom?.fuente ?? null) : null,
      dominio: deDominio,
      datos: fuentesDato,
      fronteras: creditosFronteras,
    }),
    [geom, geomPropia, deDominio, fuentesDato, locale, creditosFronteras],
  );
}
