"use client";

// «¿De dónde sale este dato?» — el disparador y la ficha.
//
// El árbol se construye en el cliente con `construirLinaje` a partir del estado que
// ya produjo el número (simulación activa, procedencia territorial, catálogo de
// agregación) y de UNA petición perezosa que trae la fuente y la licencia. Por eso
// el botón se puede poner en cualquier sitio donde se pinte un valor sin encarecer
// el pintado: mientras nadie lo abra, no se pide nada.

import { claveEfectiva } from "@/lib/core/claveIndicador";
import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useVersionesResueltas } from "@/lib/query/useVersionesResueltas";
import { Popover } from "@/components/ui/Popover";
import { construirLinaje, type CtxLinaje } from "@/lib/core/linaje";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { useNombreDeMiembro } from "@/lib/query/useReasignacion";
import { codigoOficial } from "@/lib/core/ambito";
import { baseMetricsOf, type MetricExpr } from "@/lib/core/expr";
import { codigoIndicador, metricaDeClave, type CampoKey } from "@/lib/core/relaciones";
import { dominioDeMedida } from "@/lib/core/dominioActivo";
import {
  useFuentesDeConsulta,
  useProcedenciaIndicador,
  type ReqProcedencia,
} from "@/lib/query/useProcedencia";
import { useConsultaDominio } from "@/lib/query/useCreditos";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import { useFuenteEleccion } from "@/lib/dominios/electoral/procedencia";
import type { Procedencia } from "@/lib/core/procedencia";
import type { SerieProcedencia } from "@/lib/types";
import { etiquetaUnidad } from "@/lib/i18n/catalogo";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { rotuloGuardado } from "@/lib/store/rotulos";
import { FichaFuente } from "./FichaFuente";
import { LinajeNodo } from "./LinajeNodo";
import { useEleccionVista } from "@/lib/dominios/electoral/useEleccionVista";

export interface ProcedenciaProps {
  /** Campo (`CampoKey`) del valor: `indicador:<codigo>` o el kind electoral. */
  campo: CampoKey;
  valor: number | null;
  /** Ubicación a la que pertenece el valor. */
  codigo: string;
  nivel: string;
  /** Procedencia territorial que traía el dato (observado / reconstruido). */
  procedencia?: Procedencia | null;
  variante?: Record<string, string> | null;
  periodo?: string | null;
  /**
   * Periodo que se está MOSTRANDO del dato (el pedido o el que resolvió el servidor).
   * Es el que llevan las ediciones de la simulación; `periodo` es solo el pedido.
   */
  periodoMostrado?: string | null;
  fuente?: string | null;
  dataset?: string | null;
  /** Presente cuando el valor es el agregado de un conjunto de ubicaciones. */
  agregado?: { nivelMiembros: string; nMiembros: number };
  /** Etiqueta accesible del disparador (por defecto, genérica). */
  titulo?: string;
}

/**
 * Ficha del linaje de UN valor en una ubicación. Separada del disparador para que el
 * fetch solo ocurra al abrirse; la reutiliza `BadgeProcedencia`.
 */
export function FichaLinaje(props: ProcedenciaProps) {
  const t = useT();
  const locale = useLocale();
  const { campo, valor, codigo, nivel, procedencia, agregado } = props;
  const periodo = props.periodoMostrado ?? props.periodo ?? null;
  const escenarioActivo = useAppStore((s) => s.escenarioActivo);
  // Misma cadena de escenarios que pintó el número (incluye el global como raíz):
  // recomponerla aquí a mano describía una cadena distinta con un Bloque aplicado.
  const { activeVersion: version, versionsById } = useVersionesResueltas();
  // Lo que el escenario le ha metido o sacado a esta ubicación («Mover a otra …»). Es
  // un ajuste de composición ortogonal al eje de simulación: `construirLinaje` no puede
  // deducirlo de la versión del escenario porque las reasignaciones viven en el workspace, así que
  // se le pasa ya resuelto. Ausente = ninguna la toca, y el árbol no dice nada.
  const { afectados } = useHierarchy();
  const nombreDe = useNombreDeMiembro();
  const reasignacion = useMemo(() => {
    const foco = { nivel, codigo: codigoOficial(codigo) };
    const entradas = afectados.entradasDe(foco);
    const salidas = afectados.salidasDe(foco);
    return entradas.length > 0 || salidas.length > 0 ? { entradas, salidas } : undefined;
  }, [afectados, nivel, codigo]);

  const indicador = codigoIndicador(campo);
  // El nivel del que se pide la ficha: si el valor se reconstruyó desde abajo, la
  // serie que lo sirve vive en ESE nivel, no en el de la ubicación.
  // Un agregado de miembros de niveles MEZCLADOS no tiene un nivel de origen: se cae
  // al de la propia ubicación. En la práctica no se llega a pedir nada —`pedirFicha`
  // excluye lo reconstruido—, pero la petición tiene que ser válida igualmente.
  const nivelSerie =
    procedencia?.tipo === "reconstruido" ? (procedencia.nivelOrigen ?? nivel) : nivel;
  const req = indicador
    ? {
        indicador,
        nivel: nivelSerie,
        codigo,
        variante: props.variante,
        periodo: props.periodo,
        fuente: props.fuente,
        dataset: props.dataset,
      }
    : null;
  // Una ubicación reconstruida no tiene fila propia en ese nivel; se pide la ficha
  // de la serie sin fijar ubicación sería otra consulta, así que de momento solo se
  // pide cuando el dato es observado en su nivel.
  const pedirFicha = !!req && procedencia?.tipo !== "reconstruido";
  const { data, isLoading } = useProcedenciaIndicador(req, pedirFicha);

  // Un campo de un dominio (votos, censo, participación) no tiene serie: de dónde sale lo dice su
  // dominio (`CreditosDominio.procedenciaCampo`), con la misma consulta que sus créditos (la fuente de
  // lo que sirve, por `/api/datos`). Solo se pide cuando el campo lo es.
  const eleccionId = useEleccionVista();
  const metricaDominio = indicador ? null : metricaDeClave(campo);
  const creditosDominio = INTERFAZ.creditos(metricaDominio ? dominioDeMedida(metricaDominio) : null);
  const { respuesta: respuestaDominio, cargando: cargandoDominio } = useConsultaDominio(creditosDominio, { eleccionId });
  const procedenciaDominio = useMemo(
    () => creditosDominio?.procedenciaCampo(respuestaDominio) ?? null,
    [creditosDominio, respuestaDominio],
  );

  const linaje = useMemo(() => {
    const ctx: CtxLinaje = {
      campo,
      valor,
      codigo,
      version,
      periodo,
      versionsById,
      escenario: escenarioActivo,
      procedencia,
      serie: (data?.serie ?? null) as SerieProcedencia | null,
      ...(procedenciaDominio ? { dominio: procedenciaDominio } : {}),
      ...(agregado ? { agregado } : {}),
      ...(reasignacion ? { reasignacion } : {}),
    };
    return construirLinaje(ctx, undefined, locale);
  }, [
    campo, valor, codigo, version, periodo, versionsById, escenarioActivo, procedencia, data,
    agregado, procedenciaDominio, reasignacion, locale,
  ]);

  return (
    <div className="space-y-2">
      <LinajeNodo linaje={linaje} raiz nombreDe={nombreDe} />
      {(isLoading || cargandoDominio) && (
        <p className="text-2xs text-fg-subtle">{t("procedencia.ficha.cargando")}</p>
      )}
      {linaje.version && (
        <p className="border-t border-border pt-1.5 text-2xs text-fg-muted">
          {linaje.version.escenario
            ? t("procedencia.ficha.escenario", {
                nombre: linaje.version.escenario.nombre,
                version: linaje.version.escenario.version,
              })
            : t("procedencia.ficha.simulacion", { nombre: rotuloGuardado(linaje.version.label, locale) })}
          {linaje.version.derivaDe && (
            <span className="text-fg-subtle">
              {t("procedencia.ficha.derivaDe", { nombre: linaje.version.derivaDe })}
            </span>
          )}
        </p>
      )}
    </div>
  );
}

/**
 * Disparador ⓘ: objetivo de 24 × 24 (WCAG 2.5.8) con el glifo a 11 px. El margen
 * vertical negativo deja el área de pulsación entera sin que la línea que lo lleva (una
 * fila de la leyenda, de la Tabla o del Inspector) crezca. Lo comparte `BadgeProcedencia`.
 */
export const TRIGGER =
  "-my-1 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1 text-2xs leading-none text-fg-subtle hover:bg-surface-2 hover:text-accent focus-visible:foco";

/**
 * Botón ⓘ que abre la ficha de procedencia. Discreto a propósito: acompaña a un
 * número, no compite con él.
 */
export function BotonProcedencia(props: ProcedenciaProps) {
  const t = useT();
  return (
    <Popover content={() => <FichaLinaje {...props} />}>
      <button
        type="button"
        aria-label={props.titulo ?? t("procedencia.ficha.deDondeSale", { campo: props.campo })}
        title={t("procedencia.ficha.tituloDato")}
        className={TRIGGER}
      >
        ⓘ
      </button>
    </Popover>
  );
}

/**
 * Créditos en línea de un conjunto de métricas: un ⓘ por indicador implicado. Es el
 * grano de un eje, una serie o una leyenda, donde no hay celda a la que colgar la
 * ficha pero sí una fuente concreta que acreditar.
 */
export function FuentesDeMetricas({
  metricas,
  nivel,
  etiquetaDe,
}: {
  metricas: MetricExpr[];
  nivel: string;
  etiquetaDe?: (m: MetricExpr) => string;
}) {
  const indicadores = metricas.flatMap((m) =>
    baseMetricsOf(m).filter((b) => b.kind === "indicador").map((b) => ({ m, b })),
  );
  if (indicadores.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5">
      {indicadores.map(({ m, b }) => (
        <BotonFuenteDato
          key={claveEfectiva(b.codigo, b.dimensiones)}
          indicador={claveEfectiva(b.codigo, b.dimensiones)}
          nivel={nivel}
          etiqueta={etiquetaDe?.(m)}
          variante={b.variante}
          periodo={b.periodo}
          fuente={b.fuente}
        />
      ))}
    </span>
  );
}

/** Lo que describe la ficha de una serie: el indicador en un nivel, sin fijar ubicación. */
export type PropsFichaSerie = { indicador: string; nivel: string; etiqueta?: string } & Omit<
  ReqProcedencia,
  "indicador" | "nivel" | "codigo"
>;

/**
 * Ficha de las fuentes que alimentan una consulta (sin fijar ubicación): la de una
 * columna, un eje o una leyenda. La reutiliza `BadgeProcedencia`.
 */
export function FichaSerieDato(props: PropsFichaSerie) {
  const t = useT();
  const locale = useLocale();
  const { data, isLoading } = useFuentesDeConsulta({
    indicador: props.indicador,
    nivel: props.nivel,
    variante: props.variante,
    periodo: props.periodo,
    fuente: props.fuente,
    dataset: props.dataset,
  });
  const fuentes = data?.fuentes ?? [];
  return (
    <div className="space-y-2">
      {props.etiqueta && <p className="font-semibold">{props.etiqueta}</p>}
      {isLoading && <p className="text-2xs text-fg-subtle">{t("procedencia.ficha.cargando")}</p>}
      {!isLoading && fuentes.length === 0 && (
        <p className="text-2xs text-fg-subtle">{t("procedencia.ficha.sinFuenteNivel")}</p>
      )}
      {fuentes.map((f, i) => (
        <div key={f.sourceId} className={i > 0 ? "border-t border-border pt-2" : undefined}>
          <FichaFuente fuente={f} />
          <p className="text-2xs text-fg-subtle">
            {f.periodo && t("procedencia.ficha.periodo", { periodo: f.periodo })}
            {f.unidad && ` · ${etiquetaUnidad(f.unidad, locale)}`}
            {/* Que sean muchas series no es un detalle interno: explica por qué la
                ficha habla de la fuente y no de «la» serie. */}
            {f.nSeries > 1 && ` · ${t("procedencia.ficha.nSeries", { count: f.nSeries })}`}
          </p>
        </div>
      ))}
      <p className="border-t border-border pt-1.5 text-2xs text-fg-subtle">
        {t("procedencia.ficha.serieEnInspector")}
      </p>
    </div>
  );
}

/**
 * Botón ⓘ para datos ELECTORALES, que no son series de indicador: su fuente cuelga
 * de la elección (`elections.eleccion.source_id`). El texto dice explícitamente de
 * qué elección se está informando, porque un gráfico puede pintar varias.
 */
export function BotonFuenteElectoral({
  eleccionId,
  etiqueta,
}: {
  eleccionId: string | null;
  etiqueta?: string;
}) {
  const t = useT();
  return (
    <Popover content={() => <FichaElectoral eleccionId={eleccionId} etiqueta={etiqueta} />}>
      <button
        type="button"
        aria-label={t("procedencia.ficha.fuenteElectoral")}
        title={t("procedencia.ficha.tituloResultados")}
        className={TRIGGER}
      >
        ⓘ
      </button>
    </Popover>
  );
}

/** Ficha de la fuente de una elección. La reutiliza `BadgeProcedencia`. */
export function FichaElectoral({
  eleccionId,
  etiqueta,
}: {
  eleccionId: string | null;
  etiqueta?: string;
}) {
  const t = useT();
  const { data, isLoading } = useFuenteEleccion(eleccionId);
  return (
    <div className="space-y-2">
      <p className="font-semibold">{etiqueta ?? t("procedencia.ficha.resultadosElectorales")}</p>
      {isLoading && <p className="text-2xs text-fg-subtle">{t("procedencia.ficha.cargando")}</p>}
      {!isLoading && !data?.fuente && (
        <p className="text-2xs text-fg-subtle">{t("procedencia.ficha.eleccionSinFuente")}</p>
      )}
      {data?.fuente && <FichaFuente fuente={data.fuente} />}
      <p className="border-t border-border pt-1.5 text-2xs text-fg-subtle">
        {t("procedencia.ficha.electoralSinCaptura")}
      </p>
    </div>
  );
}

/**
 * Botón ⓘ para una COLUMNA, una leyenda o un eje: describe la serie que sirve ese
 * dato, sin atarse a una ubicación. Es el grano correcto donde un ⓘ por celda sería
 * ruido (una tabla tiene miles) o directamente no cabe (la leyenda del mapa).
 */
export function BotonFuenteDato({
  indicador,
  nivel,
  etiqueta,
  variante,
  periodo,
  fuente,
  dataset,
}: PropsFichaSerie) {
  const t = useT();
  return (
    <Popover
      content={() => (
        <FichaSerieDato
          indicador={indicador}
          nivel={nivel}
          etiqueta={etiqueta}
          variante={variante}
          periodo={periodo}
          fuente={fuente}
          dataset={dataset}
        />
      )}
    >
      <button
        type="button"
        aria-label={t("procedencia.ficha.fuenteDe", { etiqueta: etiqueta ?? indicador })}
        title={t("procedencia.ficha.tituloDatos")}
        className={TRIGGER}
        onClick={(e) => e.stopPropagation()}
      >
        ⓘ
      </button>
    </Popover>
  );
}
