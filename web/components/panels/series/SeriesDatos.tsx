"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Series del NÚCLEO: el dato activo (un indicador o una fórmula) a lo largo de sus
// periodos, una línea por SUJETO —el total visible, los grupos y fusiones del
// usuario, la selección, y las ubicaciones que se añadan—. Debajo, la misma serie en
// números (`TablaTiempo`), editable por doble clic: la edición lleva su periodo y pasa
// por el mismo solver que el Inspector; la de un agregado se reparte a sus miembros.
//
// A diferencia de la rama electoral, aquí las series SÍ reflejan el escenario activo:
// cada periodo se compone con las ediciones del escenario para ese periodo.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useRef, useState } from "react";
import { useAppStore } from "@/lib/store";
import { useSujetos } from "@/lib/query/useSujetos";
import { nombreFormula } from "@/lib/core/formula";
import { useSerieDato } from "@/lib/query/useSerieDato";
import { useEdicionCampo } from "@/lib/query/useEdicionCampo";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { compararTexto } from "@/lib/i18n/formato";
import type { ClaveI18n } from "@/lib/i18n";
import { textoDeConflictos, useIndicadoresPintados } from "@/components/panels/pintadoDatos";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import LineChart, { ALTO_GRAFICO, type ChartSerie, type LineVariant } from "@/components/charts/LineChart";
import BarChart from "@/components/charts/BarChart";
import { useAltoGrafico } from "@/components/charts/useAltoGrafico";
import { exportCSV, exportSvgPng } from "@/components/charts/export";
import { filasCsvDeFronteras } from "@/lib/dominios/historico/atribucionFronteras";
import { useFronterasHist } from "@/lib/query/useFronterasHist";
import { Select } from "@/components/ui/Select";
import { cn } from "@/components/ui/cn";
import { Aviso } from "@/components/ui/Aviso";
import TablaTiempo, { type FilaTiempo } from "./TablaTiempo";
import { lineasPorFuente, MAX_SUJETOS_POR_FUENTE } from "./lineasPorFuente";
import { useFuentesNombradas } from "@/lib/query/useFuentesNombradas";
import { fmtCelda } from "@/lib/core/tabla";
import {
  MAX_PERIODOS_SERIE,
  etiquetaPeriodoEn,
  publicaEnNivel,
  soloEnNivel,
  ventanaPorDefecto,
  ventanaRecortada,
} from "@/lib/core/serie";
import { motivoRepartoLabels } from "@/lib/core/repartoEdicion";
import {
  claveSujeto,
  etiquetaSujeto,
  miembrosDeSujeto,
  mismoSujeto,
  NIVEL_MUNDO,
  sujetoDeCodigo,
  type Sujeto,
} from "@/lib/core/sujeto";
import { colorCategoria, colorOtros, useTokens } from "@/lib/ui/tokens";

type ChartTipo = "linea" | "area" | "barras";
const CHART_LABEL: Record<ChartTipo, ClaveI18n> = {
  linea: "panelesDatos.grafico.linea",
  area: "panelesDatos.grafico.area",
  barras: "panelesDatos.grafico.barras",
};
/** `null` = todos los periodos; en el `<select>`, el valor `todos`. */
const VENTANAS: Array<number | null> = [6, 12, 24, null];
/** Valor del selector «Añadir» para el mundo (no es una `clave` del mapa). */
const OPCION_MUNDO = "__mundo__";

const selCls =
  "rounded-md border border-border bg-surface-2 h-7 px-2 text-xs text-fg hover:border-border-strong focus-visible:ring-2 focus-visible:ring-accent/60 focus:outline-none";

export default function SeriesDatos() {
  const t = useT();
  const locale = useLocale();
  const dato = useAppStore((s) => s.dato);
  // El periodo del dato es tiempo de la vista: lo escribe su único escritor (`setTiempo`).
  const setTiempo = useAppStore((s) => s.setTiempo);
  const { indicadores } = useIndicadoresPintados();
  const { ctx, sujetos: sujetosPorDefecto } = useSujetos();
  const { itemsBase } = useTerritoryData();
  const edicion = useEdicionCampo();

  const [extra, setExtra] = useState<Sujeto[]>([]);
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());
  // Cuántos periodos: los que elija el usuario o, sin elegir, los que da el tamaño de la vista
  // (`ventanaPorDefecto`: cada periodo trae el nivel entero).
  const [ventanaElegida, setVentana] = useState<number | null | undefined>(undefined);
  const ventana = ventanaElegida === undefined ? ventanaPorDefecto(itemsBase.length) : ventanaElegida;
  const [chartTipo, setChartTipo] = useState<ChartTipo>("linea");
  const [aviso, setAviso] = useState<string | null>(null);
  // «Una línea por fuente»: solo con ≥ 2 fuentes combinándose (contrastando por fuente
  // la A es la primaria sola, y `useFuentesNombradas` viene vacío).
  const fuentesNombradas = useFuentesNombradas();
  const hayVariasFuentes = fuentesNombradas.length > 1;
  const [unaPorFuente, setUnaPorFuente] = useState(false);
  const porFuenteActivo = unaPorFuente && hayVariasFuentes;
  const chartRef = useRef<HTMLDivElement>(null);
  const altoGrafico = useAltoGrafico(ALTO_GRAFICO);

  // El nivel `mundo` (precios de materias primas): un indicador que SOLO existe ahí no
  // tiene nada en el mapa, así que su serie por defecto es «Mundo» y no el total del
  // nivel pintado (que saldría vacío). Si existe también en otros niveles, «Mundo» se
  // ofrece para añadirlo a mano.
  const codigoActivo = dato.metrica?.kind === "indicador" ? dato.metrica.codigo : null;
  const ficha = useMemo(
    () => (codigoActivo ? (indicadores.find((i) => i.codigo === codigoActivo) ?? null) : null),
    [indicadores, codigoActivo],
  );
  const conMundo = publicaEnNivel(ficha, NIVEL_MUNDO);
  const soloMundo = soloEnNivel(ficha, NIVEL_MUNDO);

  // Los sujetos que se enseñan: los de por defecto (total, grupos, fusiones, selección)
  // más las ubicaciones añadidas a mano, sin repetir y sin los ocultados.
  const sujetos = useMemo(() => {
    const todos: Sujeto[] = soloMundo ? [{ tipo: "mundo" }] : [...sujetosPorDefecto];
    for (const s of extra) if (!todos.some((t) => mismoSujeto(t, s))) todos.push(s);
    return todos;
  }, [sujetosPorDefecto, extra, soloMundo]);
  const visibles = useMemo(() => sujetos.filter((s) => !ocultos.has(claveSujeto(s))), [sujetos, ocultos]);

  const serie = useSerieDato(visibles, ctx, { ventana, porFuente: porFuenteActivo });
  const { metrica, periodos, periodosTodos, series, periodoActivoIdx, itemPor, itemsDe, loading, recortadaPorPresupuesto } = serie;
  // Una fórmula se ve como cualquier dato, pero no se edita: se editan sus operandos.
  const formula = serie.formula ?? null;

  const nombreIndicador = formula
    ? nombreFormula(formula.formula, indicadores, locale)
    : (metrica ? indicadores.find((i) => i.codigo === metrica.codigo)?.nombre : null) ?? metrica?.codigo ?? t("panelesDatos.series.datos.datoDefecto");
  const fmt = (v: number) => fmtCelda("numero", v, locale);

  // Color de cada sujeto: el suyo si lo tiene (grupos y fusiones) y, si no, la paleta
  // categórica del tema (§4.2) por su puesto en la lista ENTERA de sujetos, no en la de
  // visibles: ocultar uno no recolorea a los demás. Orden fijo y sin ciclar: del 9.º en
  // adelante, «Otros».
  const tokens = useTokens();
  const colorDe = (s: Sujeto) => {
    const i = sujetos.findIndex((x) => mismoSujeto(x, s));
    return etiquetaSujeto(s, ctx, itemsBase, locale).color ?? colorCategoria(i, tokens);
  };

  const filas: FilaTiempo[] = useMemo(
    () =>
      visibles.map((s) => ({
        sujeto: s,
        nombre: etiquetaSujeto(s, ctx, itemsBase, locale).nombre,
        color: colorDe(s),
        valores: series.get(claveSujeto(s)) ?? periodos.map(() => null),
      })),
    // `colorDe` deriva de sujetos/ctx/itemsBase/tokens, que ya son deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibles, sujetos, ctx, itemsBase, series, periodos, tokens, locale],
  );
  const porFuenteLineas = useMemo(
    () =>
      porFuenteActivo && serie.porFuente
        ? lineasPorFuente(
            filas,
            serie.porFuente,
            Object.fromEntries(fuentesNombradas.map((f) => [f.id, f.nombre])),
            colorOtros(tokens),
          )
        : null,
    [porFuenteActivo, serie.porFuente, filas, fuentesNombradas, tokens],
  );
  // Con una línea por fuente, el color es el sujeto y el trazo la fuente; si no, una
  // línea por sujeto con el valor combinado (el mismo que el mapa y la tabla).
  const chartSeries: ChartSerie[] =
    porFuenteLineas?.series ?? filas.map((f) => ({ label: f.nombre, color: f.color ?? colorOtros(tokens), values: f.valores }));
  // La tabla y el CSV cuentan lo MISMO que el gráfico: con una línea por fuente, una
  // fila por sujeto y fuente (de solo lectura: lo editable es el valor combinado).
  const filasVista: FilaTiempo[] = useMemo(
    () =>
      porFuenteLineas
        ? porFuenteLineas.filas.map((f) => ({
            sujeto: f.sujeto,
            nombre: f.nombre,
            color: f.color,
            valores: f.valores,
            clave: f.clave,
            soloLectura: t("panelesDatos.series.datos.soloLecturaFuente"),
          }))
        : filas,
    [porFuenteLineas, filas, t],
  );
  const xLabels = periodos.map((p) => etiquetaPeriodoEn(p, locale));
  const hasData = chartSeries.some((s) => s.values.some((v) => v != null));

  // Ubicaciones del ámbito que se pueden añadir (las que no están ya).
  const candidatas = useMemo(
    () =>
      itemsBase
        .filter((it) => !sujetos.some((s) => s.tipo === "ubicacion" && s.codigo === it.clave))
        .map((it) => ({ codigo: it.clave, nombre: it.nombre }))
        .sort((a, b) => compararTexto(a.nombre, b.nombre, locale)),
    [itemsBase, sujetos, locale],
  );
  const mundoPresente = sujetos.some((s) => s.tipo === "mundo");
  const addUbicacion = (codigo: string) => {
    if (!codigo) return;
    setExtra((prev) => [...prev, codigo === OPCION_MUNDO ? { tipo: "mundo" } : sujetoDeCodigo(codigo)]);
  };
  const toggle = (s: Sujeto) =>
    setOcultos((prev) => {
      const k = claveSujeto(s);
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  const quitar = (s: Sujeto) => setExtra((prev) => prev.filter((x) => !mismoSujeto(x, s)));

  // ── Edición ────────────────────────────────────────────────────────────────
  const onEditar = (sujeto: Sujeto, periodo: string, valor: number) => {
    if (!metrica) return;
    const res = edicion.editar({
      sujeto, metrica, valor, periodo, item: itemPor(periodo, sujeto), itemsBase: itemsDe(periodo), ctx,
    });
    if (res.motivo) setAviso(t("panelesDatos.comun.noSeEdito", { motivo: motivoRepartoLabels(locale)[res.motivo] }));
    else if (res.conflictos.length > 0) setAviso(textoDeConflictos(res.conflictos, t, locale));
    else setAviso(null);
  };
  const bloqueoDe = (s: Sujeto) =>
    formula
      ? t("panelesDatos.series.datos.bloqueoFormula")
      : metrica
        ? edicion.bloqueoDe(s, metrica)
        : t("panelesDatos.series.datos.bloqueoSinDato");
  const origenDe = (s: Sujeto, periodo: string) =>
    metrica
      ? edicion.origenDe(
          s, metrica, periodo,
          s.tipo === "ubicacion" ? undefined : miembrosDeSujeto(s, itemsDe(periodo), ctx).map((m) => m.codigo),
        )
      : "real";

  // ── Export ──────────────────────────────────────────────────────────────────
  // Las columnas son los nombres de lo que se ve: con una fuente histórica, los suyos.
  const { creditos: creditosFronteras } = useFronterasHist();
  const onCSV = () =>
    exportCSV(
      "series.csv",
      [t("panelesDatos.series.csv.periodo"), ...filasVista.map((f) => f.nombre)],
      [
        ...filasCsvDeFronteras(creditosFronteras, locale),
        ...periodos.map((p, i) => [p, ...filasVista.map((f) => f.valores[i] ?? "")]),
      ],
    );
  const onPNG = () => exportSvgPng(chartRef.current?.querySelector("svg") ?? null, "series.png");

  const irA = (i: number) => {
    const p = periodos[i];
    if (p) setTiempo({ tipo: "periodo", periodo: p });
  };
  const lineVariant: LineVariant = chartTipo === "area" ? "area" : "line";

  if (!metrica && !formula) {
    return (
      <div className="flex-1 grid place-items-center text-fg-subtle text-xs text-center px-4 h-full">
        {t("panelesDatos.series.datos.elegirIndicador")}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-auto p-3 gap-3 text-sm">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-semibold text-fg-subtle uppercase tracking-wide">
            {t("panelesDatos.series.datos.titulo", { nombre: nombreIndicador })}
          </span>
          <div className="flex gap-1">
            <button onClick={onPNG} disabled={!hasData} className="rounded border border-border px-1.5 py-0.5 text-2xs text-fg-muted hover:border-border-strong disabled:opacity-40">{t("panelesDatos.comun.png")}</button>
            <button onClick={onCSV} disabled={!hasData} className="rounded border border-border px-1.5 py-0.5 text-2xs text-fg-muted hover:border-border-strong disabled:opacity-40">{t("panelesDatos.comun.csv")}</button>
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <Select value="" onChange={(e) => addUbicacion(e.target.value)} className="max-w-[12rem]" aria-label={t("panelesDatos.series.datos.anadirUbicacionAria")}>
            <option value="">{t("panelesDatos.series.datos.anadirUbicacion")}</option>
            {conMundo && !mundoPresente && <option value={OPCION_MUNDO}>{t("panelesDatos.series.datos.mundo")}</option>}
            {!soloMundo && candidatas.map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}
          </Select>
          <select className={selCls} value={ventana ?? "todos"} onChange={(e) => setVentana(e.target.value === "todos" ? null : Number(e.target.value))} title={t("panelesDatos.series.datos.periodosTitulo")} aria-label={t("panelesDatos.series.datos.periodosAria")}>
            {VENTANAS.map((n) => (
              <option key={n ?? "todos"} value={n ?? "todos"}>
                {n === null ? t("panelesDatos.series.datos.todosPeriodos") : t("panelesDatos.series.datos.ultimos", { n })}
              </option>
            ))}
          </select>
          <select className={selCls} value={chartTipo} onChange={(e) => setChartTipo(e.target.value as ChartTipo)} title={t("panelesDatos.grafico.titulo")}>
            {(Object.keys(CHART_LABEL) as ChartTipo[]).map((tipo) => <option key={tipo} value={tipo}>{t(CHART_LABEL[tipo])}</option>)}
          </select>
          {hayVariasFuentes && chartTipo !== "barras" && (
            <label className="flex items-center gap-1 text-2xs text-fg-muted" title={t("panelesDatos.series.datos.unaPorFuenteTitulo")}>
              <input
                type="checkbox"
                checked={unaPorFuente}
                onChange={(e) => setUnaPorFuente(e.target.checked)}
              />
              {t("panelesDatos.series.datos.unaPorFuente")}
            </label>
          )}
          {loading && <span className="text-2xs text-accent">{t("panelesDatos.comun.cargando")}</span>}
        </div>
        {/* Chips de sujetos: clic oculta/enseña; × quita los añadidos a mano */}
        <div className="flex flex-wrap gap-1">
          {sujetos.map((s) => {
            const visible = !ocultos.has(claveSujeto(s));
            const { nombre } = etiquetaSujeto(s, ctx, itemsBase, locale);
            const esExtra = extra.some((x) => mismoSujeto(x, s));
            return (
              <span
                key={claveSujeto(s)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-2xs",
                  visible ? "bg-surface-2 text-fg-muted" : "text-fg-subtle line-through",
                )}
              >
                <button onClick={() => toggle(s)} aria-pressed={visible} className="flex items-center gap-1">
                  <span className={cn("inline-block w-2.5 h-2.5 rounded-full", !visible && "opacity-30")} style={{ background: colorDe(s) }} />
                  {nombre}
                </button>
                {esExtra && <button className="text-fg-subtle hover:text-danger" onClick={() => quitar(s)} title={t("panelesDatos.comun.quitar")}>×</button>}
              </span>
            );
          })}
        </div>
        {porFuenteLineas && porFuenteLineas.recortados > 0 && (
          <div className="text-2xs text-fg-subtle" role="note">
            {t("panelesDatos.series.datos.recortados", { max: MAX_SUJETOS_POR_FUENTE, n: porFuenteLineas.recortados })}
          </div>
        )}
        {(ventanaRecortada(periodosTodos, ventana, dato.periodo) || recortadaPorPresupuesto) && (
          <div className="text-2xs text-fg-subtle" role="note">
            {t("panelesDatos.series.datos.ventana", {
              // Lo que no cabe en el presupuesto de celdas del servidor se recorta igual que lo que pasa del tope.
              max: recortadaPorPresupuesto ? periodos.length : MAX_PERIODOS_SERIE,
              desde: periodos[0],
              hasta: periodos.at(-1) ?? "",
            })}
          </div>
        )}
        {dato.periodo === null && periodos.length > 0 && (
          <div className="text-2xs text-fg-subtle">{t("panelesDatos.series.datos.resaltado")}</div>
        )}
      </div>

      {aviso && (
        <div className="shrink-0 px-3 py-1.5 text-2xs border border-border rounded flex items-start justify-between gap-2">
          <Aviso tono="warning" compacto>{aviso}</Aviso>
          <button onClick={() => setAviso(null)} aria-label={t("panelesDatos.comun.descartarAviso")} className="shrink-0 leading-none px-1 text-fg-muted hover:text-fg">×</button>
        </div>
      )}

      {hasData ? (
        <div ref={chartRef}>
          {chartTipo === "barras" ? (
            <BarChart alto={altoGrafico} titulo={nombreIndicador} xLabels={xLabels} series={chartSeries} format={fmt} highlightX={periodoActivoIdx >= 0 ? periodoActivoIdx : null} onPointClick={irA} />
          ) : (
            <LineChart alto={altoGrafico} titulo={nombreIndicador} xLabels={xLabels} series={chartSeries} format={fmt} variant={lineVariant} highlightX={periodoActivoIdx >= 0 ? periodoActivoIdx : null} onPointClick={irA} />
          )}
        </div>
      ) : (
        <div className="flex-1 grid place-items-center text-fg-subtle text-xs text-center px-4 min-h-24">
          {periodos.length === 0
            ? t("panelesDatos.series.datos.sinPeriodos")
            : loading ? t("panelesDatos.series.datos.cargandoPeriodos") : t("panelesDatos.series.datos.sinDatos")}
        </div>
      )}

      <TablaTiempo
        filas={filasVista}
        periodos={periodos}
        periodoActivoIdx={periodoActivoIdx}
        formato={fmt}
        campo={nombreIndicador}
        onEditar={onEditar}
        bloqueoDe={bloqueoDe}
        origenDe={origenDe}
        onPeriodoClick={irA}
      />
      <p className="text-2xs text-fg-subtle">{t("panelesDatos.series.datos.ayudaEditar")}</p>
    </div>
  );
}
