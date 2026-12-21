"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "@/lib/store";
import { CODIGO_SUJETO_AMBITO } from "@/lib/core/sujeto";
import { useTiempoSlice } from "@/lib/query/useTiempoSlice";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { esResultado, resultadoDe } from "@/lib/dominios/electoral/tipos";
import { siglasMasVotadas } from "@/lib/dominios/electoral/tabla";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { normalizeSigla } from "@/lib/clasificacion";
import type { QueryMetric } from "@/lib/store/types";
import LineChart, { ALTO_GRAFICO, type ChartSerie, type LineVariant } from "@/components/charts/LineChart";
import { useAltoGrafico } from "@/components/charts/useAltoGrafico";
import BarChart from "@/components/charts/BarChart";
import { BotonFuenteElectoral } from "@/components/procedencia/LinajePopover";
import { Select } from "@/components/ui/Select";
import { cn } from "@/components/ui/cn";
import { Aviso } from "@/components/ui/Aviso";
import { exportCSV, exportSvgPng } from "@/components/charts/export";
import { colorCategoria, colorOtros, useTokens } from "@/lib/ui/tokens";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { formatearFecha, formatearNumero, formatearPorcentaje } from "@/lib/i18n/formato";
import type { ClaveI18n, Locale } from "@/lib/i18n";
import { conMarcas } from "@/components/panels/pintadoDatos";
import { useEleccionVista } from "../useEleccionVista";

// ─── modos y tipos de gráfico ──────────────────────────────────────────────────

type Modo = "metrica" | "bloques";
type ChartTipo = "linea" | "area" | "apiladas" | "apiladas100" | "barras";

const CHART_LABEL: Record<ChartTipo, ClaveI18n> = {
  linea: "panelesDatos.grafico.linea",
  area: "panelesDatos.grafico.area",
  apiladas: "panelesDatos.grafico.apiladas",
  apiladas100: "panelesDatos.grafico.apiladas100",
  barras: "panelesDatos.grafico.barras",
};

// ─── métricas de la serie ──────────────────────────────────────────────────────

type SeriesKind =
  | "participacion" | "censo" | "escanos_total"
  | "pct_votos" | "votos_abs" | "escanos" | "coalicion_pct";

const SERIES_KINDS: readonly SeriesKind[] = [
  "participacion", "censo", "escanos_total", "pct_votos", "votos_abs", "escanos", "coalicion_pct",
];

type GrupoKind = "grupo_pct" | "grupo_votos" | "grupo_escanos";
const GRUPO_KINDS: readonly GrupoKind[] = ["grupo_pct", "grupo_votos", "grupo_escanos"];

type KindPorPartido = "pct_votos" | "votos_abs" | "escanos";
const PER_PARTIDO = new Set<SeriesKind>(["pct_votos", "votos_abs", "escanos"] satisfies KindPorPartido[]);
const PCT_KINDS = new Set<SeriesKind>(["participacion", "pct_votos", "coalicion_pct"]);
const ABS_KINDS = new Set<SeriesKind>(["censo", "votos_abs"]);

function fmtValue(kind: SeriesKind, v: number, locale: Locale): string {
  if (PCT_KINDS.has(kind)) return formatearPorcentaje(v, locale);
  if (ABS_KINDS.has(kind)) return formatearNumero(v, undefined, locale);
  return String(Math.round(v));
}
function fmtGrupo(kind: GrupoKind, v: number, locale: Locale): string {
  if (kind === "grupo_pct") return formatearPorcentaje(v, locale);
  if (kind === "grupo_votos") return formatearNumero(v, undefined, locale);
  return String(Math.round(v));
}

/**
 * «Ene '23». El mes abreviado del idioma, a tres letras y con mayúscula: `Intl` da «sept» y, según
 * la versión de sus datos, un punto final.
 */
export function eleccionLabel(fecha: string, locale: Locale = "es"): string {
  const d = new Date(fecha);
  const mes = formatearFecha(d, { month: "short" }, locale).slice(0, 3);
  return `${mes.charAt(0).toUpperCase()}${mes.slice(1)} '${String(d.getFullYear()).slice(2)}`;
}

function buildMetric(kind: SeriesKind, sigla: string, siglas: string[]): QueryMetric {
  switch (kind) {
    case "pct_votos":
    case "votos_abs":
    case "escanos":
      return { kind, sigla };
    case "coalicion_pct":
      return { kind, siglas };
    default:
      return { kind };
  }
}

const selCls =
  "rounded-md border border-border bg-surface-2 h-7 px-2 text-xs text-fg hover:border-border-strong focus-visible:ring-2 focus-visible:ring-accent/60 focus:outline-none";

// ─── panel ─────────────────────────────────────────────────────────────────────

/**
 * Las Series de una elección: la evolución por elecciones. Es el hueco `series` del dominio
 * electoral (`SeriesPanel` lo pinta mirando una elección; con cualquier otro dato pinta la
 * evolución por periodos, `SeriesDatos`). Las dos se funden en la fase 5 de la generalización.
 */
export default function SeriesElectoral() {
  const t = useT();
  const locale = useLocale();
  const selectedCodigo = useAppStore((s) => s.selectedCodigo);
  const eleccionActiva = useEleccionVista();
  const hayEscenarioActivo = useAppStore((s) => s.activeVersionId !== "real");
  // La elección es tiempo de la vista: la escribe su único escritor (`setTiempo`).
  const setTiempo = useAppStore((s) => s.setTiempo);
  const irAEleccion = (id: string) => setTiempo({ tipo: "eleccion", id });
  const clasificaciones = useAppStore((s) => s.clasificaciones);
  const activeClasificacionId = useAppStore((s) => s.activeClasificacionId);
  const setActiveClasificacion = useAppStore((s) => s.setActiveClasificacion);
  const savedQueries = useAppStore((s) => s.savedQueries);
  // Paleta categórica del tema (§4.2): un color por objeto comparado, en orden fijo y sin
  // ciclar (del 9.º en adelante, «Otros»). Las siglas llevan su color de partido.
  const tokens = useTokens();

  const [modo, setModo] = useState<Modo>("metrica");
  const [chartTipo, setChartTipo] = useState<ChartTipo>("linea");

  // Estado modo «métrica». Las siglas, mientras el usuario no escriba otras, las de los dos
  // partidos más votados de la elección que se mira (antes, «PSOE,PP» escrito a mano: con una
  // elección de fuera la serie salía vacía; UI-17).
  const { itemsBase } = useTerritoryData();
  const masVotados = useMemo(() => siglasMasVotadas(itemsBase.filter(esResultado), 3), [itemsBase]);
  const [kind, setKind] = useState<SeriesKind>("participacion");
  const [siglasEscritas, setSiglasText] = useState<string | null>(null);
  const siglasText = siglasEscritas ?? masVotados.slice(0, 2).join(",");
  const [objetos, setObjetos] = useState<string[]>([CODIGO_SUJETO_AMBITO]);

  // Estado modo «bloques»
  const [grupoKind, setGrupoKind] = useState<GrupoKind>("grupo_pct");
  const [objeto, setObjeto] = useState<string>(CODIGO_SUJETO_AMBITO);
  const [filtroId, setFiltroId] = useState<string>("");
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());

  // Desglose (modo bloques): elección bajo el ratón (transitoria) y elección fijada
  // con clic. El panel inferior muestra los partidos de cada grupo en esa elección.
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [pinIdx, setPinIdx] = useState<number | null>(null);

  const chartRef = useRef<HTMLDivElement>(null);
  // El gráfico crece con el alto del panel de datos (ver `useAltoGrafico`).
  const altoGrafico = useAltoGrafico(ALTO_GRAFICO);

  const clasif = useMemo(
    () => clasificaciones.find((c) => c.id === activeClasificacionId) ?? clasificaciones[0] ?? null,
    [clasificaciones, activeClasificacionId],
  );
  const filtroQuery = useMemo(
    () => savedQueries.find((q) => q.id === filtroId) ?? null,
    [savedQueries, filtroId],
  );

  const { sorted, allIds, loading, getItem, nombreDe, comunidadOpts, provinciaOpts, muniOpt, sujetoOpts, provFiltradas } =
    useTiempoSlice({ filtroNacional: modo === "bloques" ? filtroQuery : null });

  // Al seleccionar un territorio en el mapa, se añade a la comparación (modo métrica).
  useEffect(() => {
    if (!selectedCodigo) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setObjetos((prev) => (prev.includes(selectedCodigo) ? prev : [...prev, selectedCodigo]));
  }, [selectedCodigo]);

  const siglas = useMemo(
    () => siglasText.toUpperCase().split(/[,+]/).map((s) => s.trim()).filter(Boolean),
    [siglasText],
  );
  const multi = objetos.length > 1;

  // ── Series modo «métrica» ──────────────────────────────────────────────────
  const seriesMetrica: ChartSerie[] = useMemo(() => {
    const out: ChartSerie[] = [];
    const colorDeSigla = (codigo: string, sigla: string): string => {
      for (const id of allIds) {
        const it = getItem(id, codigo);
        const p = it ? resultadoDe(it)?.partidos.find((x) => x.sigla === sigla) : undefined;
        if (p) return p.color;
      }
      // Sin el partido en ninguna elección: el neutro de «Otros» (§4.2), no un gris suelto.
      return colorOtros(tokens);
    };
    const valoresDe = (codigo: string, metric: QueryMetric): Array<number | null> =>
      sorted.map((e) => {
        const it = getItem(e.id, codigo);
        if (!it) return null;
        const v = getMetricValue(it, metric);
        return typeof v === "number" ? v : null;
      });

    objetos.forEach((codigo, objIdx) => {
      const objNombre = nombreDe(codigo);
      if (multi) {
        let metric: QueryMetric;
        let suffix = "";
        if (PER_PARTIDO.has(kind)) {
          const sg = siglas[0] ?? masVotados[0] ?? "";
          metric = buildMetric(kind, sg, []);
          suffix = sg;
        } else if (kind === "coalicion_pct") {
          metric = buildMetric(kind, "", siglas);
          suffix = siglas.join("+");
        } else {
          metric = buildMetric(kind, "", []);
        }
        out.push({ label: suffix ? `${objNombre} · ${suffix}` : objNombre, color: colorCategoria(objIdx, tokens), values: valoresDe(codigo, metric) });
      } else if (PER_PARTIDO.has(kind)) {
        (siglas.length ? siglas : masVotados.slice(0, 1)).forEach((sg) => {
          out.push({ label: t(`panelesDatos.series.serie.${kind as KindPorPartido}`, { sigla: sg }), color: colorDeSigla(codigo, sg), values: valoresDe(codigo, buildMetric(kind, sg, [])) });
        });
      } else if (kind === "coalicion_pct") {
        out.push({
          label: siglas.length > 0 ? t("panelesDatos.series.serie.coalicion", { siglas: siglas.join("+") }) : t("panelesDatos.series.tituloKind.coalicion_pct"),
          color: colorCategoria(0, tokens),
          values: valoresDe(codigo, buildMetric(kind, "", siglas)),
        });
      } else {
        out.push({ label: t(`panelesDatos.series.kind.${kind}`), color: colorCategoria(0, tokens), values: valoresDe(codigo, buildMetric(kind, "", [])) });
      }
    });
    return out;
  }, [objetos, multi, kind, siglas, masVotados, sorted, allIds, getItem, nombreDe, tokens, t]);

  // ── Series modo «bloques» ──────────────────────────────────────────────────
  const seriesBloques: ChartSerie[] = useMemo(() => {
    if (!clasif) return [];
    return clasif.grupos
      .filter((g) => !ocultos.has(g.id))
      .map((g) => ({
        label: etiquetaCatalogo("bloque", g.id, "label", g.label, locale),
        color: g.color,
        values: sorted.map((e) => {
          const it = getItem(e.id, objeto);
          if (!it) return null;
          const v = getMetricValue(it, { kind: grupoKind, siglas: g.siglas });
          return typeof v === "number" ? v : null;
        }),
      }));
  }, [clasif, grupoKind, sorted, objeto, getItem, ocultos, locale]);

  const esBloques = modo === "bloques";
  const series = esBloques ? seriesBloques : seriesMetrica;
  const esPct = esBloques ? grupoKind === "grupo_pct" : PCT_KINDS.has(kind);
  const fmt = esBloques ? (v: number) => fmtGrupo(grupoKind, v, locale) : (v: number) => fmtValue(kind, v, locale);
  // Rótulo del dato para el resumen del gráfico (su `figcaption`).
  const tituloGrafico = esBloques ? t(`panelesDatos.series.grupo.${grupoKind}`) : t(`panelesDatos.series.tituloKind.${kind}`);

  const xLabels = useMemo(() => sorted.map((e) => eleccionLabel(e.fecha, locale)), [sorted, locale]);
  const highlightX = sorted.findIndex((e) => e.id === eleccionActiva);
  const hasData = series.length > 0 && series.some((s) => s.values.some((v) => v != null));

  // Índice de la elección a desglosar: fijada (clic) > hover > elección activa.
  const detalleIdx =
    pinIdx != null ? pinIdx : hoverIdx != null ? hoverIdx : highlightX >= 0 ? highlightX : null;

  // Desglose por grupo de la elección seleccionada: para cada grupo visible, los
  // partidos presentes (por sigla normalizada) con sus votos y escaños.
  const desglose = useMemo(() => {
    if (!esBloques || !clasif || detalleIdx == null || detalleIdx < 0 || detalleIdx >= sorted.length) return null;
    const e = sorted[detalleIdx];
    const it = getItem(e.id, objeto);
    // El desglose es del resultado electoral: sin él (un agregado sin bloque) no hay partidos.
    const r = it ? resultadoDe(it) : null;
    if (!r) return null;
    const grupos = clasif.grupos
      .filter((g) => !ocultos.has(g.id))
      .map((g) => {
        const set = new Set(g.siglas.map(normalizeSigla));
        const miembros = r.partidos
          .filter((p) => set.has(normalizeSigla(p.sigla)))
          .map((p) => ({ sigla: p.sigla, color: p.color, votos: p.votos, escanos: p.escanos }))
          .sort((a, b) => b.votos - a.votos);
        return {
          id: g.id,
          label: etiquetaCatalogo("bloque", g.id, "label", g.label, locale),
          color: g.color,
          miembros,
          votos: miembros.reduce((s, p) => s + p.votos, 0),
          escanos: miembros.reduce((s, p) => s + p.escanos, 0),
        };
      });
    return { eleccion: e, objetoNombre: nombreDe(objeto), grupos };
  }, [esBloques, clasif, detalleIdx, sorted, getItem, objeto, ocultos, nombreDe, locale]);

  const visiblesCount = clasif ? clasif.grupos.filter((g) => !ocultos.has(g.id)).length : 0;
  const toggleGrupo = (gid: string) =>
    setOcultos((prev) => {
      const next = new Set(prev);
      if (next.has(gid)) next.delete(gid);
      else next.add(gid);
      return next;
    });

  const addObjeto = (c: string) => setObjetos((prev) => (prev.includes(c) ? prev : [...prev, c]));
  const removeObjeto = (c: string) => setObjetos((prev) => prev.filter((x) => x !== c));

  // ── Export ──────────────────────────────────────────────────────────────────
  const onCSV = () =>
    exportCSV(
      "series.csv",
      [t("panelesDatos.series.csv.eleccion"), t("panelesDatos.series.csv.fecha"), ...series.map((s) => s.label)],
      sorted.map((e, i) => [eleccionLabel(e.fecha, locale), e.fecha, ...series.map((s) => (s.values[i] ?? ""))]),
    );
  const onPNG = () => exportSvgPng(chartRef.current?.querySelector("svg") ?? null, "series.png");

  // Apiladas/100%/barras solo tienen sentido sobre composición no negativa (bloques o
  // varias siglas de un mismo objeto). El gráfico lo soporta igual; se ofrece siempre.
  const lineVariant: LineVariant =
    chartTipo === "area" ? "area" : chartTipo === "apiladas" ? "stacked" : chartTipo === "apiladas100" ? "stacked100" : "line";

  const objetoSelect = (value: string, onChange: (v: string) => void, withAdd?: boolean) => (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className="max-w-[10rem]">
      {withAdd && <option value="">{t("panelesDatos.series.anadirObjeto")}</option>}
      <option value={CODIGO_SUJETO_AMBITO}>{t("panelesDatos.series.objetoTotal", { nombre: nombreDe(CODIGO_SUJETO_AMBITO) })}</option>
      {muniOpt && <option value={muniOpt.codigo}>{muniOpt.nombre}</option>}
      {sujetoOpts.length > 0 && (
        <optgroup label={t("panelesDatos.series.gruposYFusiones")}>
          {sujetoOpts.map((o) => <option key={o.codigo} value={o.codigo}>{o.nombre}</option>)}
        </optgroup>
      )}
      {comunidadOpts.length > 0 && (
        <optgroup label={t("panelesDatos.series.comunidades")}>
          {comunidadOpts.map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}
        </optgroup>
      )}
      {provinciaOpts.length > 0 && (
        <optgroup label={t("panelesDatos.series.provincias")}>
          {provinciaOpts.map((p) => <option key={p.codigo} value={p.codigo}>{p.nombre}</option>)}
        </optgroup>
      )}
    </Select>
  );

  return (
    <div className="flex flex-col h-full overflow-auto p-3 gap-3 text-sm">
      {hayEscenarioActivo && (
        <Aviso tono="warning" compacto className="shrink-0 rounded border border-border px-2.5 py-1">
          {conMarcas(t("panelesDatos.series.avisoReal"), (parte, clave) => <b key={clave}>{parte}</b>)}
        </Aviso>
      )}
      {/* Cabecera: modo + tipo de gráfico + export */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {/* Las series son electorales: su fuente cuelga de la elección, no de una
                serie de indicador. */}
            <BotonFuenteElectoral
              eleccionId={eleccionActiva}
              etiqueta={t("panelesDatos.series.fuenteEtiqueta")}
            />
            {(["metrica", "bloques"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setModo(m)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs transition-colors",
                  modo === m ? "bg-surface-2 text-fg font-medium" : "text-fg-muted hover:text-fg hover:bg-surface-2/60",
                )}
              >
                {m === "metrica" ? t("panelesDatos.series.modoMetrica") : t("panelesDatos.series.modoBloques")}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            <button onClick={onPNG} disabled={!hasData} className="rounded border border-border px-1.5 py-0.5 text-2xs text-fg-muted hover:border-border-strong disabled:opacity-40">{t("panelesDatos.comun.png")}</button>
            <button onClick={onCSV} disabled={!hasData} className="rounded border border-border px-1.5 py-0.5 text-2xs text-fg-muted hover:border-border-strong disabled:opacity-40">{t("panelesDatos.comun.csv")}</button>
          </div>
        </div>

        {/* Controles por modo */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {esBloques ? (
            <>
              <select className={selCls} value={activeClasificacionId ?? ""} onChange={(e) => setActiveClasificacion(e.target.value)} title={t("panelesDatos.series.clasificacionTitulo")}>
                {clasificaciones.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <select className={selCls} value={grupoKind} onChange={(e) => setGrupoKind(e.target.value as GrupoKind)}>
                {GRUPO_KINDS.map((k) => <option key={k} value={k}>{t(`panelesDatos.series.grupo.${k}`)}</option>)}
              </select>
              {objetoSelect(objeto, setObjeto)}
              {objeto === CODIGO_SUJETO_AMBITO && (
                <select className={selCls} value={filtroId} onChange={(e) => setFiltroId(e.target.value)} title={t("panelesDatos.series.filtroTitulo")}>
                  <option value="">{t("panelesDatos.series.sinFiltro")}</option>
                  {savedQueries.map((q) => <option key={q.id} value={q.id}>{t("panelesDatos.series.filtro", { consulta: q.label })}</option>)}
                </select>
              )}
            </>
          ) : (
            <>
              {objetoSelect("", addObjeto, true)}
              <select className={selCls} value={kind} onChange={(e) => setKind(e.target.value as SeriesKind)}>
                {SERIES_KINDS.map((k) => <option key={k} value={k}>{t(`panelesDatos.series.kind.${k}`)}</option>)}
              </select>
              {(PER_PARTIDO.has(kind) || kind === "coalicion_pct") && (
                <input
                  className="rounded-md border border-border bg-surface-1 h-7 px-2 w-32 text-xs uppercase focus-visible:ring-2 focus-visible:ring-accent/60 focus:outline-none"
                  placeholder={kind === "coalicion_pct" ? masVotados.slice(0, 2).join("+") : masVotados.join(",")}
                  value={siglasText}
                  onChange={(e) => setSiglasText(e.target.value.toUpperCase())}
                />
              )}
            </>
          )}
          <select className={selCls} value={chartTipo} onChange={(e) => setChartTipo(e.target.value as ChartTipo)} title={t("panelesDatos.grafico.titulo")}>
            {(Object.keys(CHART_LABEL) as ChartTipo[]).map((tipo) => <option key={tipo} value={tipo}>{t(CHART_LABEL[tipo])}</option>)}
          </select>
        </div>

        {/* Chips de objetos (modo métrica) */}
        {!esBloques && (
          <div className="flex flex-wrap gap-1">
            {objetos.length === 0 && <span className="text-2xs text-accent">{t("panelesDatos.series.anadirParaEmpezar")}</span>}
            {objetos.map((c) => (
              <span key={c} className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2 py-0.5 text-2xs text-fg-muted">
                {nombreDe(c)}
                <button className="text-fg-subtle hover:text-danger" onClick={() => removeObjeto(c)} title={t("panelesDatos.comun.quitar")}>×</button>
              </span>
            ))}
          </div>
        )}

        {/* Toggles de grupo (modo bloques) */}
        {esBloques && clasif && clasif.grupos.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {clasif.grupos.map((g) => {
              const visible = !ocultos.has(g.id);
              return (
                <button
                  key={g.id}
                  onClick={() => toggleGrupo(g.id)}
                  aria-pressed={visible}
                  className={cn(
                    "flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs transition-colors",
                    visible ? "border-border text-fg-muted" : "border-border text-fg-subtle line-through",
                  )}
                >
                  <span className={cn("inline-block w-2.5 h-2.5 rounded-full", !visible && "opacity-30")} style={{ background: g.color }} />
                  {etiquetaCatalogo("bloque", g.id, "label", g.label, locale)}
                </button>
              );
            })}
          </div>
        )}

        {/* Pie de estado */}
        <div className="text-2xs text-fg-subtle">
          {esBloques && objeto === CODIGO_SUJETO_AMBITO && provFiltradas && (
            <span>{t("panelesDatos.series.pieProvincias", { pasan: provFiltradas.pasan, total: provFiltradas.total })}</span>
          )}
          {esBloques && clasif && <span>{t("panelesDatos.series.pieGrupos", { visibles: visiblesCount, total: clasif.grupos.length })}</span>}
          {!esBloques && multi && PER_PARTIDO.has(kind) && siglas.length > 1 && (
            <span>{t("panelesDatos.series.pieComparando", { sigla: siglas[0] })}</span>
          )}
          {loading && <span className="text-accent">{t("panelesDatos.comun.cargando")}</span>}
        </div>
      </div>

      {/* Gráfico */}
      {hasData ? (
        <div ref={chartRef}>
          {chartTipo === "barras" ? (
            <BarChart alto={altoGrafico} titulo={tituloGrafico} xLabels={xLabels} series={series} format={fmt} yMaxCap={esPct ? 1 : undefined} highlightX={highlightX >= 0 ? highlightX : null} onPointClick={(i) => { irAEleccion(sorted[i].id); setPinIdx(i); }} onHoverIndex={setHoverIdx} />
          ) : (
            <LineChart alto={altoGrafico} titulo={tituloGrafico} xLabels={xLabels} series={series} format={fmt} variant={lineVariant} yMaxCap={esPct && lineVariant !== "stacked100" ? 1 : undefined} yMinSpan={esPct ? 0.1 : undefined} highlightX={highlightX >= 0 ? highlightX : null} onPointClick={(i) => { irAEleccion(sorted[i].id); setPinIdx(i); }} onHoverIndex={setHoverIdx} />
          )}
        </div>
      ) : (
        <div className="flex-1 grid place-items-center text-fg-subtle text-xs text-center px-4">
          {esBloques
            ? !clasif || clasif.grupos.length === 0
              ? t("panelesDatos.series.vacio.sinGrupos")
              : visiblesCount === 0
                ? t("panelesDatos.series.vacio.gruposOcultos")
                : loading ? t("panelesDatos.series.vacio.cargandoElecciones") : t("panelesDatos.series.vacio.sinDatosMetrica")
            : objetos.length === 0
              ? t("panelesDatos.series.vacio.anadirObjeto")
              : loading ? t("panelesDatos.series.vacio.cargandoElecciones") : t("panelesDatos.series.vacio.sinDatosObjetos")}
        </div>
      )}

      {/* Desglose por grupo de la elección bajo el ratón / fijada (solo modo bloques) */}
      {esBloques && hasData && desglose && (
        <div className="border-t border-border pt-2 mt-1">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-2xs font-semibold text-fg">
              {eleccionLabel(desglose.eleccion.fecha, locale)} · {desglose.objetoNombre}
            </span>
            {pinIdx != null ? (
              <button
                onClick={() => setPinIdx(null)}
                className="text-2xs text-accent hover:underline underline-offset-2"
                title={t("panelesDatos.series.desglose.soltarTitulo")}
              >
                {t("panelesDatos.series.desglose.fijada")}
              </button>
            ) : (
              <span className="text-2xs text-fg-subtle">{t("panelesDatos.series.desglose.seguir")}</span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {desglose.grupos.map((g) => (
              <div key={g.id} className="rounded border border-border bg-surface-1 p-1.5">
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="flex items-center gap-1 min-w-0">
                    <span className="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={{ background: g.color }} />
                    <span className="text-2xs font-medium truncate text-fg">{g.label}</span>
                  </span>
                  <span className="text-2xs num text-fg-subtle shrink-0">
                    {t("panelesDatos.series.desglose.totales", { votos: formatearNumero(g.votos, undefined, locale), escanos: g.escanos })}
                  </span>
                </div>
                {g.miembros.length === 0 ? (
                  <div className="text-2xs text-fg-subtle px-0.5">{t("panelesDatos.series.desglose.sinPartidos")}</div>
                ) : (
                  <ul className="space-y-0.5">
                    {g.miembros.map((p) => (
                      <li key={p.sigla} className="grid grid-cols-[10px_1fr_auto_auto] items-center gap-1.5 text-2xs">
                        <span className="inline-block w-2 h-2 rounded-xs" style={{ background: p.color }} aria-hidden />
                        <span className="truncate text-fg" title={p.sigla}>{p.sigla}</span>
                        <span className="num text-fg-muted">{formatearNumero(p.votos, undefined, locale)}</span>
                        <span className="num text-fg-subtle w-7 text-right">{p.escanos > 0 ? t("panelesDatos.series.desglose.escanos", { n: p.escanos }) : "—"}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
