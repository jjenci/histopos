"use client";

import { useMemo, useState } from "react";
import { useAmbitoSlice } from "@/lib/query/useSlice";
import { useTerritoryInteraction } from "@/lib/store/useTerritoryInteraction";
import { useSavedMetrics } from "@/lib/query/useSavedMetrics";
import { metricaDelDato } from "@/lib/query/useDatoActivo";
import MetricPicker from "@/components/panels/MetricPicker";
import { FuentesDeMetricas } from "@/components/procedencia/LinajePopover";
import { useAppStore } from "@/lib/store";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { useAltoGrafico } from "@/components/charts/useAltoGrafico";
import ScatterChart, { ALTO_SCATTER, type ScatterPoint } from "@/components/charts/ScatterChart";
import { pearson, fuerzaCorrelacion } from "@/components/charts/stats";
import { baseMetricsOf, exprLabel, exprTipo, type MetricExpr, type MetricRegistry } from "@/lib/core/expr";
import type { MetricTipo } from "@/lib/core/metrics";
import { catalogo, claveMedida, kindsOfrecidosEn, type IdDominio, type QueryMetric } from "@/lib/core/medida";
import { consultaAplicable } from "@/lib/core/dominioActivo";
import { destacadasDe, indicadoresPorOrdenDestacado } from "@/lib/core/destacadas";
import { MEDIDA_INDICADOR } from "@/lib/core/medidasNucleo";
import { claveDimensiones } from "@/lib/core/etiquetaIndicador";
import { publicaEnNivel } from "@/lib/core/serie";
import { useIndicadores } from "@/lib/query/useIndicadores";
import type { IndicadorDisponible, IndicadorExpresion } from "@/lib/types";
import { colorCategoria, colorOtros, useTokens } from "@/lib/ui/tokens";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { formatearFijo, formatearNumero, formatearPorcentaje } from "@/lib/i18n/formato";
import type { ClaveI18n, Locale } from "@/lib/i18n";
import { conMarcas } from "./pintadoDatos";
import { esMedidaCategorica } from "@/lib/core/categoria";

/**
 * Los `kind` que la Dispersión ofrece como ejes mirando el dominio `activo`: los que su
 * descriptor ofrece en la vista `dispersion` (numéricos) y son del núcleo (un indicador) o del
 * dominio activo (con una elección, la participación, el % de un partido…). Además admite
 * métricas guardadas (refs) vía el prop `saved` del picker.
 */
export function kindsDispersion(activo: IdDominio | null): QueryMetric["kind"][] {
  return kindsOfrecidosEn("dispersion").filter((k) => {
    const d = catalogo().medida(k)?.dominio;
    return d === null || d === activo;
  });
}

/** Dónde publica cada indicador: las fichas del catálogo y el nivel que se mira. */
export interface CoberturaEjes {
  fichas: readonly IndicadorDisponible[];
  nivel: string;
}

/** ¿Tiene datos esta expresión en el nivel? */
const publicaEn = (e: IndicadorExpresion, nivel: string): boolean =>
  e.niveles.some((n) => n.nivel === nivel && n.periodos.length > 0);

/** La expresión por defecto de una ficha sin los ejes que no fija (`null`). */
const sinNulos = (d: Readonly<Record<string, string | null>>): Record<string, string> =>
  Object.fromEntries(Object.entries(d).filter((par): par is [string, string] => par[1] !== null));

/** Un indicador como eje, en una expresión (sin ella, a secas). */
const ejeIndicador = (codigo: string, dimensiones?: Readonly<Record<string, string>>): QueryMetric => ({
  kind: MEDIDA_INDICADOR.kind,
  codigo,
  ...(dimensiones && Object.keys(dimensiones).length > 0 ? { dimensiones: { ...dimensiones } } : {}),
});

/**
 * Los indicadores destacados del catálogo (`orden_destacado`) como ejes, por orden de preferencia
 * (quien los usa se queda con el primero de cada indicador). Con la cobertura, primero los que
 * publican en el nivel que se mira: cada indicador en la primera de sus expresiones destacadas
 * (`destacadasDe`), o si no en su expresión por defecto, que tenga datos en el nivel; después, los
 * que solo publican en el nivel en otra expresión (la primera del catálogo que tenga datos: el
 * PIB en euros por provincia). Al final, cada uno en su primera destacada aunque no publique: si
 * ninguno publica, la Dispersión lo dice (`sinValoresEje`). Sin cobertura (el catálogo aún no ha
 * llegado), solo esto último.
 */
export function indicadoresComoEje(cobertura?: CoberturaEjes): QueryMetric[] {
  const codigos = indicadoresPorOrdenDestacado();
  const enSuDestacada = codigos.map((c) => ejeIndicador(c, destacadasDe(c)[0]?.dimensiones));
  if (!cobertura || cobertura.fichas.length === 0) return enSuDestacada;
  const { fichas, nivel } = cobertura;
  const fichaDe = (c: string) => fichas.find((f) => f.codigo === c);
  const enDestacadaODefecto = codigos.flatMap((c) => {
    const ficha = fichaDe(c);
    if (!ficha) return [];
    // Un indicador que no declara expresiones publica (o no) por sus variantes.
    if (ficha.expresiones.length === 0) return publicaEnNivel(ficha, nivel) ? [ejeIndicador(c)] : [];
    const opciones = [
      ...destacadasDe(c).map((d) => d.dimensiones),
      ...(ficha.expresionDefecto ? [sinNulos(ficha.expresionDefecto)] : []),
    ];
    for (const dims of opciones) {
      const clave = claveDimensiones(dims);
      const e = ficha.expresiones.find((x) => claveDimensiones(x.dimensiones) === clave);
      if (e && publicaEn(e, nivel)) return [ejeIndicador(c, e.dimensiones)];
    }
    return [];
  });
  const enOtra = codigos.flatMap((c) => {
    const e = fichaDe(c)?.expresiones.find((x) => publicaEn(x, nivel));
    return e ? [ejeIndicador(c, e.dimensiones)] : [];
  });
  return [...enDestacadaODefecto, ...enOtra, ...enSuDestacada];
}

/**
 * Los ejes con que arranca la Dispersión mirando el dominio `activo`, `[X, Y]`: los dos primeros
 * datos numéricos distintos que ofrece, por este orden: los del dominio activo, en el orden del
 * catálogo (con una elección, la participación y el censo); el dato que pinta el mapa, si se
 * ofrece aquí (un indicador); los indicadores destacados del catálogo, cada uno en una expresión
 * que publique en el nivel si la hay (`indicadoresComoEje`); y los del núcleo. Dos expresiones del
 * mismo indicador no cuentan como distintas (el del mapa no vuelve en el otro eje). Sin dos
 * distintos, el mismo en los dos ejes. `null` si no se ofrece ninguno.
 */
export function ejesPorDefecto(
  metricaDato: QueryMetric | null,
  activo: IdDominio | null,
  cobertura?: CoberturaEjes,
): readonly [QueryMetric, QueryMetric] | null {
  const kinds = kindsDispersion(activo);
  const nuevas = (deActivo: boolean) =>
    kinds.flatMap((k) => {
      const d = catalogo().medida(k);
      const esDelActivo = d?.dominio !== null && d?.dominio === activo;
      const m = d && esDelActivo === deActivo ? d.crear(null) : null;
      return m ? [m] : [];
    });
  const candidatas = [
    ...nuevas(true),
    ...(metricaDato && kinds.includes(metricaDato.kind) ? [metricaDato] : []),
    ...(kinds.includes(MEDIDA_INDICADOR.kind) ? indicadoresComoEje(cobertura) : []),
    ...nuevas(false),
  ];
  const vistas = new Set<string>();
  const unicas = candidatas.filter((m) => {
    // Sin la expresión (`dims = null`): el PIB total y el per cápita son el mismo eje de partida.
    const clave = claveMedida(m, null);
    if (vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });
  return unicas.length === 0 ? null : [unicas[0], unicas[1] ?? unicas[0]];
}

/**
 * ¿Se puede pintar este eje mirando el dominio `activo`? Cada medida que lee (las de una
 * métrica guardada, también) tiene que ser del núcleo o del dominio activo (`consultaAplicable`).
 */
function ejeAplicable(m: MetricExpr, activo: IdDominio | null, registry: MetricRegistry): boolean {
  return consultaAplicable(baseMetricsOf(m, registry), activo);
}

function fmtByTipo(tipo: MetricTipo, v: number, locale: Locale): string {
  if (tipo === "porcentaje") return formatearPorcentaje(v, locale);
  if (tipo === "entero") return formatearNumero(v, undefined, locale);
  // Un indicador, un cociente: con sus decimales, que redondear a la unidad los perdía (un PIB
  // per cápita en miles, una tasa entre 0 y 1).
  return formatearNumero(v, { maximumFractionDigits: 2 }, locale);
}

const FUERZA: Record<ReturnType<typeof fuerzaCorrelacion>, ClaveI18n> = {
  fuerte: "panelesDatos.dispersion.fuerza.fuerte",
  moderada: "panelesDatos.dispersion.fuerza.moderada",
  débil: "panelesDatos.dispersion.fuerza.debil",
};

export default function ScatterPanel() {
  const t = useT();
  const locale = useLocale();
  const { metrics: savedMetrics, registry: savedRegistry } = useSavedMetrics();
  const { hoverTerritory, selectTerritory } = useTerritoryInteraction();

  const nivel = useAppStore((s) => s.nivel);
  const metricaDato = useAppStore((s) => s.dato.metrica);
  const dimensionesDato = useAppStore((s) => s.dato.dimensiones);
  const activo = useDominioActivo()?.id ?? null;
  // La nube crece con el alto del panel de datos (ver `useAltoGrafico`).
  const altoGrafico = useAltoGrafico(ALTO_SCATTER);

  // Los ejes: los que elija el usuario mientras se puedan pintar con lo que se mira; si no, los
  // de por defecto (`ejesPorDefecto`). Al volver a donde los eligió, reaparecen.
  // El otro eje, en una expresión con datos en el nivel que se mira (las fichas del catálogo).
  const { indicadores: fichas } = useIndicadores();
  const defecto = useMemo(
    () =>
      ejesPorDefecto(metricaDelDato({ metrica: metricaDato, dimensiones: dimensionesDato }), activo, {
        fichas,
        nivel,
      }),
    [metricaDato, dimensionesDato, activo, fichas, nivel],
  );
  const [elegidos, setElegidos] = useState<{ x: MetricExpr | null; y: MetricExpr | null }>({ x: null, y: null });
  const eje = (m: MetricExpr | null, def: MetricExpr | undefined) =>
    m && ejeAplicable(m, activo, savedRegistry) ? m : def;
  const xMetric = eje(elegidos.x, defecto?.[0]);
  const yMetric = eje(elegidos.y, defecto?.[1]);
  const setXMetric = (x: MetricExpr) => setElegidos((e) => ({ ...e, x }));
  const setYMetric = (y: MetricExpr) => setElegidos((e) => ({ ...e, y }));

  // El panel ya no cablea datos (Fase 6): declara sus dos métricas y recibe el slice
  // resuelto. `valores[0]` = X, `valores[1]` = Y. Sin ejes (nada que ofrecer), ninguna.
  const metricas = useMemo(() => (xMetric && yMetric ? [xMetric, yMetric] : []), [xMetric, yMetric]);
  // Si el dato que se mira es CATEGÓRICO (fase 6, H5), los puntos llevan el color de su categoría:
  // se pide como tercera columna (`valores[2]`, con su categoría en `categorias[2]`). Si no, las dos
  // de siempre (la misma lista).
  const metricaColor = useMemo(() => {
    const m = metricaDelDato({ metrica: metricaDato, dimensiones: dimensionesDato });
    return m && esMedidaCategorica(m) ? m : null;
  }, [metricaDato, dimensionesDato]);
  const metricasSlice = useMemo(
    () => (metricaColor && metricas.length > 0 ? [...metricas, metricaColor] : metricas),
    [metricas, metricaColor],
  );
  const { rows, registry, loading } = useAmbitoSlice(metricasSlice);
  const tokens = useTokens();

  const kinds = kindsDispersion(activo);
  const labelOf = (m: MetricExpr) => exprLabel(m, registry, locale);
  const fmt = (m: MetricExpr, v: number) => fmtByTipo(exprTipo(m, registry), v, locale);

  // Color de cada punto: el de la marca de su fila (`marcaDeFila`: con un resultado electoral,
  // el del partido ganador, color propio de la BD, §4.2). Sin marca en ninguna, la nube es una
  // sola categoría (`--cat-1`); si solo faltan algunas, esas van en «Otros» (neutro), que no se
  // confunde con ninguna marca.
  // Con un dato categórico, manda la categoría de cada punto (su color y su etiqueta); sin ella, «Otros».
  const points = useMemo<ScatterPoint[]>(() => {
    const pares = rows.filter((r) => typeof r.valores[0] === "number" && typeof r.valores[1] === "number");
    if (metricaColor) {
      return pares.map((r) => {
        const cat = r.categorias?.[2] ?? null;
        return {
          codigo: r.clave,
          nombre: r.nombre,
          x: r.valores[0] as number,
          y: r.valores[1] as number,
          color: cat?.color ?? colorOtros(tokens),
          marca: cat?.etiqueta,
        };
      });
    }
    const sinGanador = pares.some((r) => r.color) ? colorOtros(tokens) : colorCategoria(0, tokens);
    return pares.map((r) => ({
      codigo: r.clave,
      nombre: r.nombre,
      x: r.valores[0] as number,
      y: r.valores[1] as number,
      color: r.color ?? sinGanador,
      // Cómo se lee la marca la dice su dominio («· ganó PP»); el gráfico no sabe de qué es.
      marca: r.etiqueta ? (r.claveMarca ? t(r.claveMarca, { etiqueta: r.etiqueta }) : r.etiqueta) : undefined,
    }));
  }, [rows, tokens, locale, t, metricaColor]);

  const r = useMemo(() => pearson(points), [points]);

  // Sin pares, por qué: ningún dato que cruzar, un eje (o los dos) sin valores en este nivel, o
  // valores que no coinciden en ninguna ubicación. Nunca un panel vacío sin explicación.
  const porQueSinPares = (): string => {
    if (!xMetric || !yMetric) return t("panelesDatos.dispersion.sinEjes");
    const conX = rows.some((f) => typeof f.valores[0] === "number");
    const conY = rows.some((f) => typeof f.valores[1] === "number");
    const x = labelOf(xMetric);
    const y = labelOf(yMetric);
    if (!conX && !conY) return t("panelesDatos.dispersion.sinValoresAmbos", { x, y });
    if (!conX || !conY) return t("panelesDatos.dispersion.sinValoresEje", { eje: conX ? y : x });
    return t("panelesDatos.dispersion.sinCoincidencia", { x, y });
  };

  return (
    <div className="flex flex-col h-full overflow-auto p-3 gap-3 text-sm">
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-fg-subtle uppercase tracking-wide">{t("panelesDatos.dispersion.titulo")}</span>
        {xMetric && yMetric && (
          <>
            <MetricPicker axisLabel="Y" metric={yMetric} onChange={setYMetric} kinds={kinds} saved={savedMetrics} />
            <MetricPicker axisLabel="X" metric={xMetric} onChange={setXMetric} kinds={kinds} saved={savedMetrics} />
          </>
        )}
      </div>

      {/* Stats */}
      <div className="flex items-center gap-3 text-xs text-fg-subtle">
        <span>
          {conMarcas(t("panelesDatos.dispersion.puntos", { count: points.length }), (parte, clave) => (
            <span key={clave} className="font-semibold text-fg">{parte}</span>
          ))}
        </span>
        <FuentesDeMetricas
          metricas={[...metricas].reverse()}
          nivel={nivel}
          etiquetaDe={(m) => labelOf(m)}
        />
        {r !== null && (
          <span>
            {t("panelesDatos.dispersion.r")}<span className={`font-semibold ${Math.abs(r) >= 0.5 ? "text-fg" : "text-fg-subtle"}`}>
              {formatearFijo(r, 2, locale)}
            </span>
            <span className="text-fg-subtle ml-1">({t(FUERZA[fuerzaCorrelacion(r)])})</span>
          </span>
        )}
        {loading && <span className="text-accent">{t("panelesDatos.comun.cargando")}</span>}
      </div>

      {points.length > 0 && xMetric && yMetric ? (
        <ScatterChart
          alto={altoGrafico}
          points={points}
          xLabel={labelOf(xMetric)}
          yLabel={labelOf(yMetric)}
          formatX={(v) => fmt(xMetric, v)}
          formatY={(v) => fmt(yMetric, v)}
          regression
          onHover={(codigo) => hoverTerritory(codigo)}
          onSelect={(codigo) => selectTerritory(codigo)}
        />
      ) : (
        <div className="flex-1 grid place-items-center text-fg-subtle text-xs text-center px-4">
          {loading ? t("panelesDatos.dispersion.cargandoDatos") : porQueSinPares()}
        </div>
      )}
    </div>
  );
}
