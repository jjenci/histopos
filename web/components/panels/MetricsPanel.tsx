"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Panel de gestión de métricas guardadas (Fase 2, UI del paso 4).
//
// Crea métricas derivadas (base o combinador delta/ratio de dos métricas base),
// las lista con su descripción + vista previa en vivo sobre el territorio
// seleccionado, y permite renombrar/borrar. Persiste vía `useSavedMetrics`
// (saved_view kind='metric'). El motor de resolución es `resolveExpr`.
//
// Desde la reorganización "Data Analyst" no es una sección propia del sidebar:
// se embebe como sección «Métricas» dentro de DatosPanel (quien pone padding y
// scroll), de ahí que el root no tenga h-full/overflow/p-*.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from "react";
import { Pencil, Trash2, Save } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { formatearNumero, formatearPorcentaje } from "@/lib/i18n/formato";
import type { Locale } from "@/lib/i18n";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Spinner } from "@/components/ui/Spinner";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useCrossEleccionData } from "@/lib/query/useCrossEleccionData";
import { eleccionesDeMetricas } from "@/lib/query/evaluateQuery";
import { useSavedMetrics } from "@/lib/query/useSavedMetrics";
import MetricPicker from "@/components/panels/MetricPicker";
import { resolveExpr, exprLabel, exprTipo, baseMetricsOf, isBaseMetric } from "@/lib/core/expr";
import type { MetricExpr, MetricRegistry, SavedMetric } from "@/lib/core/expr";
import type { MetricTipo } from "@/lib/core/metrics";
import type { QueryMetric } from "@/lib/store/types";
import { kindsOfrecidosEn } from "@/lib/core/medida";

// Como en Consultas (PR 24): campos sobre superficie con el borde de control, y la acción
// como la variante `default` de `Button`.
const CAMPO = "border border-control rounded bg-surface-1 text-fg placeholder:text-fg-subtle";
const BOTON_ACCION =
  "border rounded px-2 py-1 text-xs bg-surface-2 text-fg border-border enabled:hover:bg-surface-1 enabled:hover:border-border-strong disabled:opacity-40 disabled:cursor-not-allowed";

type BuilderMode = "base" | "delta" | "ratio";

// Combinadores solo tienen sentido sobre operandos numéricos: los que su descriptor ofrece
// como `operando`.
const kindsOperando = () => kindsOfrecidosEn("operando");

function buildDef(mode: BuilderMode, base: QueryMetric, a: QueryMetric, b: QueryMetric): MetricExpr {
  return mode === "base" ? base : { kind: mode, a, b };
}

function fmtValue(tipo: MetricTipo, v: number | string | null, locale: Locale): string {
  if (v == null) return "—";
  if (typeof v === "string") return v;
  if (tipo === "porcentaje") return formatearPorcentaje(v, locale);
  return formatearNumero(v, undefined, locale);
}

export default function MetricsPanel() {
  const t = useT();
  const locale = useLocale();
  const { metrics, registry, create, update, remove, loading } = useSavedMetrics();
  const { items } = useTerritoryData();
  const selectedCodigo = useAppStore((s) => s.selectedCodigo);
  const { confirm, dialog } = useConfirm();
  const onDelete = async (m: SavedMetric) => {
    if (await confirm({
      title: t("panelesDatos.metricas.borrarTitulo", { metrica: m.label }),
      message: t("panelesDatos.metricas.borrarMensaje"),
      danger: true,
      confirmLabel: t("panelesDatos.metricas.borrar"),
    })) {
      remove(m.id);
    }
  };

  const [mode, setMode] = useState<BuilderMode>("base");
  // pendiente fase 5: los iniciales siguen siendo electorales y españoles (participación, % de
  // PP y de PSOE; UI-17 en parte, UI-12). Este compositor solo ofrece operandos electorales y se va
  // con el segundo sistema de fórmulas (UI-44), cuando las métricas derivadas sean fórmulas.
  const [base, setBase] = useState<QueryMetric>({ kind: "participacion" });
  const [opA, setOpA] = useState<QueryMetric>({ kind: "pct_votos", sigla: "PP" });
  const [opB, setOpB] = useState<QueryMetric>({ kind: "pct_votos", sigla: "PSOE" });
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);

  const def = useMemo(() => buildDef(mode, base, opA, opB), [mode, base, opA, opB]);

  // Territorio de vista previa: el seleccionado, o el primero disponible.
  const previewItem = useMemo(
    () => items.find((it) => it.clave === selectedCodigo) ?? items[0] ?? null,
    [items, selectedCodigo],
  );

  // Elecciones de referencia de TODAS las métricas (builder + guardadas) para el cross-ctx.
  const refElecciones = useMemo(() => {
    const arr: QueryMetric[] = [...baseMetricsOf(def, registry)];
    for (const m of metrics) arr.push(...baseMetricsOf(m.def, registry));
    return eleccionesDeMetricas(arr);
  }, [def, metrics, registry]);
  const { ctx } = useCrossEleccionData(refElecciones);

  const valueOf = (e: MetricExpr) =>
    previewItem ? resolveExpr(previewItem, e, { registry, ctx }) : null;

  async function onSave() {
    if (!label.trim() || saving) return;
    setSaving(true);
    try {
      await create(label.trim(), def);
      setLabel("");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      {dialog}
      {/* ── Constructor ─────────────────────────────────────────────── */}
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-fg-muted uppercase tracking-wide">{t("panelesDatos.metricas.nueva")}</span>

        <div className="flex items-center gap-1 flex-wrap text-2xs">
          <select
            className={`${CAMPO} px-1 py-0.5 text-2xs`}
            value={mode}
            onChange={(e) => setMode(e.target.value as BuilderMode)}
            title={t("panelesDatos.metricas.tipoTitulo")}
          >
            <option value="base">{t("panelesDatos.metricas.simple")}</option>
            <option value="delta">{t("panelesDatos.metricas.delta")}</option>
            <option value="ratio">{t("panelesDatos.metricas.ratio")}</option>
          </select>
        </div>

        {mode === "base" ? (
          <MetricPicker metric={base} onChange={(m) => { if (isBaseMetric(m)) setBase(m); }} />
        ) : (
          <div className="flex flex-col gap-1">
            <MetricPicker axisLabel="A" metric={opA} onChange={(m) => { if (isBaseMetric(m)) setOpA(m); }} kinds={kindsOperando()} />
            <MetricPicker axisLabel="B" metric={opB} onChange={(m) => { if (isBaseMetric(m)) setOpB(m); }} kinds={kindsOperando()} />
          </div>
        )}

        {/* Vista previa */}
        <div className="text-xs text-fg-muted">
          <span className="text-fg-subtle">{exprLabel(def, registry, locale)}</span>
          {previewItem && (
            <>
              {" · "}
              <span className="text-fg">{previewItem.nombre}</span>
              {": "}
              <span className="font-semibold text-fg num">
                {fmtValue(exprTipo(def, registry), valueOf(def), locale)}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1">
          <input
            className={`${CAMPO} flex-1 px-2 py-1 text-xs`}
            placeholder={t("panelesDatos.metricas.nombre")}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") onSave(); }}
          />
          <button
            className={BOTON_ACCION}
            onClick={onSave}
            disabled={!label.trim() || saving}
          >
            <span className="inline-flex items-center gap-1">
              {saving ? <Spinner className="h-3 w-3" /> : <Save className="h-3 w-3" />} {t("panelesDatos.metricas.guardar")}
            </span>
          </button>
        </div>
      </div>

      {/* ── Listado ─────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-fg-muted uppercase tracking-wide">
          {t("panelesDatos.metricas.guardadas")} {metrics.length > 0 && <span className="num">({metrics.length})</span>}
        </span>
        {loading && <span className="flex items-center gap-1.5 text-2xs text-fg-muted"><Spinner className="h-3 w-3" /> {t("panelesDatos.comun.cargando")}</span>}
        {!loading && metrics.length === 0 && (
          <span className="text-2xs text-fg-subtle">{t("panelesDatos.metricas.vacio")}</span>
        )}
        {metrics.map((m) => (
          <MetricRow
            key={m.id}
            metric={m}
            registry={registry}
            value={fmtValue(exprTipo(m.def, registry), valueOf(m.def), locale)}
            onRename={(label) => update(m.id, label, m.def)}
            onDelete={() => onDelete(m)}
          />
        ))}
      </div>
    </div>
  );
}

function MetricRow({
  metric,
  registry,
  value,
  onRename,
  onDelete,
}: {
  metric: SavedMetric;
  registry: MetricRegistry;
  value: string;
  onRename: (label: string) => void;
  onDelete: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(metric.label);

  const commit = () => {
    const next = draft.trim();
    if (next && next !== metric.label) onRename(next);
    else setDraft(metric.label);
    setEditing(false);
  };

  return (
    <div className="flex items-center gap-1.5 rounded border border-border bg-surface-1 px-2 py-1 text-xs">
      <div className="flex-1 min-w-0">
        {editing ? (
          <input
            autoFocus
            className="w-full rounded border border-focus bg-surface-1 text-fg px-1 py-0.5 text-xs focus:outline-none"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") { setDraft(metric.label); setEditing(false); }
            }}
          />
        ) : (
          <div className="font-medium text-fg truncate" title={exprLabel(metric.def, registry, locale)}>
            {metric.label}
          </div>
        )}
        <div className="text-2xs text-fg-subtle truncate">{exprLabel(metric.def, registry, locale)}</div>
      </div>
      <span className="font-semibold text-fg num shrink-0">{value}</span>
      <button
        className="shrink-0 inline-flex items-center justify-center h-5 w-5 rounded text-fg-subtle hover:text-fg hover:bg-surface-2"
        onClick={() => { setDraft(metric.label); setEditing(true); }}
        title={t("panelesDatos.metricas.renombrar")}
        aria-label={t("panelesDatos.metricas.renombrar")}
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
      <button
        className="shrink-0 inline-flex items-center justify-center h-5 w-5 rounded text-fg-subtle hover:text-danger hover:bg-danger-soft"
        onClick={onDelete}
        title={t("panelesDatos.metricas.eliminar")}
        aria-label={t("panelesDatos.metricas.eliminarAria")}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
