"use client";

import { useMemo, useState } from "react";
import { useAppStore } from "@/lib/store";
import { useBaseDeEdicion } from "../useSimulacion";
import { APPORTION_METHODS, type ApportionMethod } from "../motor/apportion";
import { simular } from "../motor/swing";
import { opsEfectivas } from "../motor/ops";
import Hemiciclo from "./Hemiciclo";
import { BotonFuenteElectoral } from "@/components/procedencia/LinajePopover";
import { LoadingRow } from "@/components/ui/Spinner";
import { colorOtros, useTokens } from "@/lib/ui/tokens";
import { textoSobre } from "@/lib/ui/textoSobre";
import type { Partido } from "@/lib/types";
import { conPorcentaje, formatearFijo } from "@/lib/i18n/formato";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { RepartoPublicado, useCapacidadesEleccion } from "./EleccionSoloLectura";
import { conMarcas } from "@/components/panels/textosPaneles";
import { etiquetaMetodo } from "./etiquetaMetodo";
import { mayoriaAbsoluta } from "../escanosPublicados";
import { useEleccionVista } from "../useEleccionVista";

/**
 * Panel de reparto: muestra el reparto de escaños de la versión activa.
 * Cuando hay versión de simulación activa, permite ajustar swing, método y barrera.
 * Cuando activeVersionId === "real", muestra el resultado oficial sin controles de edición.
 */
export default function RepartoPanel() {
  // Una elección de fuera no tiene regla de reparto modelada: escaños publicados, en
  // solo lectura (tarea 12). España, como siempre.
  const cap = useCapacidadesEleccion();
  if (!cap.simulable && cap.eleccion) return <RepartoPublicado eleccion={cap.eleccion} motivo={cap.motivo} />;
  return <RepartoSimulado />;
}

function RepartoSimulado() {
  const t = useT();
  const locale = useLocale();
  const base = useBaseDeEdicion();
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  const eleccionId = useEleccionVista();
  const activeVersion = useAppStore((s) =>
    activeVersionId === "real"
      ? null
      : (s.simVersions.find((v) => v.id === activeVersionId) ?? null),
  );
  const setVersionDelta = useAppStore((s) => s.setVersionDelta);
  const resetVersionDeltas = useAppStore((s) => s.resetVersionDeltas);
  const setVersionMethod = useAppStore((s) => s.setVersionMethod);
  const setVersionUmbral = useAppStore((s) => s.setVersionUmbral);
  const addVersionTransferencia = useAppStore((s) => s.addVersionTransferencia);
  const setVersionTransferenciaPct = useAppStore((s) => s.setVersionTransferenciaPct);
  const removeVersionTransferencia = useAppStore((s) => s.removeVersionTransferencia);
  const resetVersionTransferencias = useAppStore((s) => s.resetVersionTransferencias);

  // Las operaciones electorales del escenario (las vacías si aún no tiene: Real, o uno que solo
  // edita indicadores).
  const ops = useMemo(() => opsEfectivas(activeVersion), [activeVersion]);
  const deltas = ops.deltas;
  const transferencias = ops.transferencias;

  // Formulario "nuevo trasvase": siglas origen/destino seleccionadas.
  const [nuevoDesde, setNuevoDesde] = useState("");
  const [nuevoHacia, setNuevoHacia] = useState("");
  const method: ApportionMethod = ops.method;
  const umbralPct = ops.umbralPct;

  const { circunscripciones, partidos } = base;
  // Un partido sin color en la BD toma el neutro de «Otros» (`--fg-subtle`), no un gris
  // fijo que no sigue al tema; el texto encima de una barra se elige por contraste (§4.2).
  const tokens = useTokens();
  const sinColor = colorOtros(tokens);

  // Partidos ordenados por votos nacionales (desc). El top 10 alimenta los
  // sliders de swing; la lista completa, los desplegables de trasvase.
  const partidosOrdenados = useMemo<Partido[]>(() => {
    const tot = new Map<string, number>();
    for (const c of circunscripciones) {
      for (const [k, v] of Object.entries(c.votos_por_partido)) {
        tot.set(k, (tot.get(k) ?? 0) + v);
      }
    }
    const colorBy = new Map(partidos.map((p) => [p.sigla, p.color]));
    return [...tot.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([sigla]) => ({ sigla, color: colorBy.get(sigla) ?? sinColor }));
  }, [circunscripciones, partidos, sinColor]);
  const partidosTop = useMemo<Partido[]>(() => partidosOrdenados.slice(0, 10), [partidosOrdenados]);

  const real = useMemo(
    () => simular(circunscripciones, {}, { method, umbralPct }),
    [circunscripciones, method, umbralPct],
  );
  const sim = useMemo(
    () => simular(circunscripciones, deltas, { method, umbralPct, transferencias }),
    [circunscripciones, deltas, method, umbralPct, transferencias],
  );

  if (base.isLoading || circunscripciones.length === 0) {
    return <LoadingRow label={t("paneles.comun.cargandoSimulador")} />;
  }

  const colorBy = new Map(partidos.map((p) => [p.sigla, p.color]));
  const totalEsc = Object.values(sim.totales).reduce((s, v) => s + v, 0);

  const filas = [...new Set([...Object.keys(sim.totales), ...Object.keys(real.totales)])]
    .map((sigla) => ({
      sigla,
      color: colorBy.get(sigla) ?? sinColor,
      escanos: sim.totales[sigla] ?? 0,
      reales: real.totales[sigla] ?? 0,
    }))
    .filter((f) => f.escanos > 0 || f.reales > 0)
    .sort((a, b) => b.escanos - a.escanos || b.reales - a.reales);
  const maxEsc = filas[0]?.escanos ?? 1;

  const hemi = filas.filter((f) => f.escanos > 0).map((f) => ({
    sigla: f.sigla,
    color: f.color,
    escanos: f.escanos,
  }));

  const totalVotos = Object.values(sim.votosNacional).reduce((s, v) => s + v, 0);
  const votosPerdidos = Object.entries(sim.votosNacional)
    .filter(([k]) => (sim.totales[k] ?? 0) === 0)
    .reduce((s, [, v]) => s + v, 0);
  const pctPerdido = totalVotos > 0 ? (votosPerdidos / totalVotos) * 100 : 0;

  const isReal = activeVersionId === "real";

  return (
    <div className="h-full overflow-y-auto p-3 space-y-4 text-sm">
      {/* Controles de método y barrera (solo en simulación) */}
      {!isReal && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.comun.metodo")}</label>
            <select
              value={method}
              onChange={(e) => setVersionMethod(activeVersionId, e.target.value as ApportionMethod)}
              className="rounded border border-control bg-surface-1 text-fg px-2 py-1 text-xs"
            >
              {(Object.keys(APPORTION_METHODS) as ApportionMethod[]).map((k) => (
                <option key={k} value={k}>
                  {etiquetaMetodo(k, locale)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.comun.barrera")}</label>
              <span className="num text-xs font-semibold">{conPorcentaje(formatearFijo(umbralPct * 100, 1, locale), locale)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={10}
              step={0.5}
              value={umbralPct * 100}
              onChange={(e) => setVersionUmbral(activeVersionId, parseFloat(e.target.value) / 100)}
              className="w-full accent-accent"
            />
          </div>
        </section>
      )}

      {/* Hemiciclo */}
      <section>
        <Hemiciclo items={hemi} total={totalEsc} />
      </section>

      {/* Barras de escaños */}
      <section className="space-y-1.5">
        <div className="flex items-baseline justify-between">
          <h3 className="text-2xs uppercase tracking-wide text-fg-subtle flex items-center gap-1">
            {t("paneles.reparto.escanos")}
            {/* Los escaños de este panel son un REPARTO calculado sobre los votos de
                la elección: la ficha acredita el origen de esos votos. */}
            <BotonFuenteElectoral
              eleccionId={eleccionId}
              etiqueta={t("paneles.reparto.votosPartida")}
            />
          </h3>
          {/* La mayoría de la cámara que se reparte (UI-49), no la del Congreso escrita en el
              texto: con escaños editados u otra cámara, el rótulo mentía. */}
          <span className="text-2xs text-fg-muted">
            {t("paneles.reparto.resumen", { total: totalEsc, mayoria: mayoriaAbsoluta(totalEsc) })}
          </span>
        </div>
        <ul className="space-y-1.5">
          {filas.map((f) => {
            const d = f.escanos - f.reales;
            return (
              <li key={f.sigla} className="grid grid-cols-[48px_1fr_40px] items-center gap-2">
                <span className="text-xs font-medium truncate">{f.sigla}</span>
                <span className="relative block h-5 rounded bg-surface-2 overflow-hidden">
                  {/* La cifra va dos veces en el mismo sitio: sobre la pista, en `fg`, y
                      recortada a la barra, en el texto que contrasta con el color del
                      partido. Se lee entera aunque la barra sea más corta que ella. */}
                  <span className="absolute inset-0 flex items-center pl-1.5 text-2xs font-semibold num text-fg">
                    {f.escanos}
                  </span>
                  <span
                    className="relative block h-full overflow-hidden transition-all duration-300"
                    style={{ width: `${(f.escanos / maxEsc) * 100}%`, background: f.color }}
                  >
                    <span
                      aria-hidden
                      className="absolute inset-y-0 left-0 flex items-center pl-1.5 text-2xs font-semibold num whitespace-nowrap"
                      style={{ color: textoSobre(f.color, tokens) }}
                    >
                      {f.escanos}
                    </span>
                  </span>
                </span>
                <span
                  className={`text-2xs num font-semibold text-right ${
                    d > 0 ? "text-success" : d < 0 ? "text-danger" : "text-fg-subtle"
                  }`}
                  title={t("paneles.reparto.real", { n: f.reales })}
                >
                  {isReal ? "" : d > 0 ? "+" : d < 0 ? "" : "±"}
                  {isReal ? "" : d}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="text-2xs text-fg-muted pt-1">
          {conMarcas(t("paneles.reparto.votoPerdido", { pct: conPorcentaje(formatearFijo(pctPerdido, 1, locale), locale) }), {
            b: (s) => <strong>{s}</strong>,
          })}
        </p>
      </section>

      {/* Sliders de swing (solo en simulación) */}
      {!isReal && (
        <section className="space-y-2 border-t border-border pt-3">
          <div className="flex items-baseline justify-between">
            <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.reparto.ajustar")}</h3>
            <button
              onClick={() => resetVersionDeltas(activeVersionId)}
              className="text-2xs text-fg-muted hover:text-fg underline underline-offset-2"
            >
              {t("paneles.comun.reset")}
            </button>
          </div>
          <ul className="space-y-2">
            {partidosTop.map((p) => {
              const d = deltas[p.sigla] ?? 0;
              return (
                <li key={p.sigla} className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs">
                      <span className="block w-2.5 h-2.5 rounded-xs" style={{ background: p.color }} />
                      <span className="font-medium">{p.sigla}</span>
                    </span>
                    <span
                      className={`num text-2xs font-semibold ${
                        d > 0 ? "text-success" : d < 0 ? "text-danger" : "text-fg-subtle"
                      }`}
                    >
                      {d > 0 ? "+" : ""}
                      {formatearFijo(d, 1, locale)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-10}
                    max={10}
                    step={0.5}
                    value={d}
                    onChange={(e) => setVersionDelta(activeVersionId, p.sigla, parseFloat(e.target.value))}
                    className="w-full accent-accent"
                  />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Trasvase de votos entre partidos (solo en simulación) */}
      {!isReal && (
        <section className="space-y-2 border-t border-border pt-3">
          <div className="flex items-baseline justify-between">
            <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.reparto.moverEntre")}</h3>
            {transferencias.length > 0 && (
              <button
                onClick={() => resetVersionTransferencias(activeVersionId)}
                className="text-2xs text-fg-muted hover:text-fg underline underline-offset-2"
              >
                {t("paneles.comun.reset")}
              </button>
            )}
          </div>

          {transferencias.length > 0 && (
            <ul className="space-y-2">
              {transferencias.map((tr, i) => (
                <li key={i} className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1 min-w-0">
                      <span className="block w-2.5 h-2.5 rounded-xs shrink-0" style={{ background: colorBy.get(tr.desde) ?? sinColor }} />
                      <span className="font-medium truncate">{tr.desde}</span>
                      <span className="text-fg-subtle px-0.5">→</span>
                      <span className="block w-2.5 h-2.5 rounded-xs shrink-0" style={{ background: colorBy.get(tr.hacia) ?? sinColor }} />
                      <span className="font-medium truncate">{tr.hacia}</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span className="num text-2xs font-semibold text-fg-muted">
                        {conPorcentaje(tr.pct.toFixed(0), locale)}
                      </span>
                      <button
                        onClick={() => removeVersionTransferencia(activeVersionId, i)}
                        className="text-fg-subtle hover:text-danger leading-none text-sm"
                        title={t("paneles.comun.eliminarTrasvase")}
                      >
                        ×
                      </button>
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={tr.pct}
                    onChange={(e) => setVersionTransferenciaPct(activeVersionId, i, parseFloat(e.target.value))}
                    className="w-full accent-accent"
                  />
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-center gap-1.5 pt-1">
            <select
              value={nuevoDesde}
              onChange={(e) => setNuevoDesde(e.target.value)}
              className="min-w-0 flex-1 rounded border border-control bg-surface-1 text-fg px-1.5 py-1 text-xs"
            >
              <option value="">{t("paneles.reparto.desde")}</option>
              {partidosOrdenados.map((p) => (
                <option key={p.sigla} value={p.sigla}>{p.sigla}</option>
              ))}
            </select>
            <span className="text-fg-subtle text-xs">→</span>
            <select
              value={nuevoHacia}
              onChange={(e) => setNuevoHacia(e.target.value)}
              className="min-w-0 flex-1 rounded border border-control bg-surface-1 text-fg px-1.5 py-1 text-xs"
            >
              <option value="">{t("paneles.reparto.hacia")}</option>
              {partidosOrdenados.map((p) => (
                <option key={p.sigla} value={p.sigla}>{p.sigla}</option>
              ))}
            </select>
            <button
              disabled={!nuevoDesde || !nuevoHacia || nuevoDesde === nuevoHacia}
              onClick={() => {
                addVersionTransferencia(activeVersionId, nuevoDesde, nuevoHacia, 10);
                setNuevoDesde("");
                setNuevoHacia("");
              }}
              className="rounded bg-accent text-accent-fg px-2 py-1 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
              title={t("paneles.reparto.anadirTrasvase")}
            >
              +
            </button>
          </div>
          <p className="text-2xs text-fg-muted">
            {t("paneles.reparto.ayudaTrasvase")}
          </p>
        </section>
      )}

      {isReal && (
        <p className="text-2xs text-fg-subtle border-t border-border pt-3">
          {t("paneles.reparto.seleccionaSimulacion")}
        </p>
      )}
    </div>
  );
}
