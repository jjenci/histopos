"use client";

// Lo que el dominio electoral pone en el hueco del panel Escenarios (`huecos.escenarios`, UI-47)
// mirando una elección: ANTES del árbol de escenarios, las transformaciones GLOBALES (raíces que
// se aplican a todas las elecciones: swing, trasvases, fusiones de partidos); DESPUÉS de la
// leyenda, las reglas de reparto del escenario seleccionado (método y barrera). El árbol, el
// workspace en BD y el diff son del núcleo y valen para cualquier dato.
//
// Una elección sin regla de reparto modelada (una de fuera, Senado, europeas, municipales) no se
// simula: ni globales ni reglas. El árbol del núcleo apaga «+ Nueva simulación» con el motivo,
// por las capacidades del dominio (`capacidades.ts`).

import { useMemo } from "react";
import { Trash2 } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { conPorcentaje, formatearFijo } from "@/lib/i18n/formato";
import { rotuloGuardado } from "@/lib/store/rotulos";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { APPORTION_METHODS, type ApportionMethod } from "../motor/apportion";
import { opsEfectivas } from "../motor/ops";
import { conMarcas } from "@/components/panels/textosPaneles";
import { etiquetaMetodo } from "./etiquetaMetodo";
import {
  IconBtn,
  NEGRITA,
  SEGMENTO_ACTIVO,
  SEGMENTO_INACTIVO,
  editsSummary,
  rowBtn,
} from "@/components/panels/escenarios/comun";
import type { PropsHuecoEscenarios } from "@/lib/dominios/tipos";
import type { SimVersion } from "../opsEscenario";
import { useCapacidadesEleccion } from "./EleccionSoloLectura";

export default function EscenariosElectoral({ posicion }: PropsHuecoEscenarios) {
  const cap = useCapacidadesEleccion();
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  if (!cap.simulable) return null;
  return posicion === "antes" ? <GlobalScenariosSection /> : <RulesEditor key={`rules-${activeVersionId}`} />;
}

// ── Transformaciones globales (todas las elecciones) ─────────────────────────

function GlobalScenariosSection() {
  const t = useT();
  const locale = useLocale();
  const simVersions = useAppStore((s) => s.simVersions);
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  const setActiveVersion = useAppStore((s) => s.setActiveVersion);
  const activeGlobalVersionId = useAppStore((s) => s.activeGlobalVersionId);
  const setActiveGlobalVersion = useAppStore((s) => s.setActiveGlobalVersion);
  const createGlobalVersion = useAppStore((s) => s.createGlobalVersion);
  const deleteVersion = useAppStore((s) => s.deleteVersion);
  const { confirm, dialog } = useConfirm();

  const globals = useMemo(() => simVersions.filter((v) => v.ambito === "global"), [simVersions]);

  const onDelete = async (v: SimVersion) => {
    if (await confirm({ title: t("paneles.escenarios.global.borrarTitulo", { nombre: v.label }), message: t("paneles.escenarios.global.borrarMensaje"), danger: true, confirmLabel: t("paneles.comun.borrar") })) {
      deleteVersion(v.id);
    }
  };

  // Crear una global la deja seleccionada PARA EDITAR (activeVersionId), de modo que los
  // paneles de edición (Editar, Reparto, reglas) actúen sobre ella al instante.
  const onCreate = () => setActiveVersion(createGlobalVersion());

  return (
    <div className="flex flex-col gap-1">
      {dialog}
      <span className="text-xs font-semibold text-fg-muted uppercase tracking-wide">
        {t("paneles.escenarios.global.titulo")}
      </span>
      <p className="text-2xs text-fg-subtle leading-snug">
        {conMarcas(t("paneles.escenarios.global.ayuda"), NEGRITA)}
      </p>

      {globals.length === 0 && (
        <span className="text-2xs text-fg-subtle">{t("paneles.escenarios.global.ninguna")}</span>
      )}

      {globals.map((v) => {
        const editando = activeVersionId === v.id;
        const aplicada = activeGlobalVersionId === v.id;
        return (
          <div key={v.id} className="flex items-center gap-1">
            <button
              className={`${rowBtn(editando)} flex-1 min-w-0 truncate`}
              aria-pressed={editando}
              onClick={() => setActiveVersion(v.id)}
              title={t("paneles.escenarios.global.editarTitle")}
            >
              {rotuloGuardado(v.label, locale)}
              <span className={`ml-1 text-2xs font-normal ${editando ? "" : "text-fg-subtle"}`}>· {editsSummary(v, t)}</span>
            </button>
            <button
              className={`shrink-0 text-2xs rounded px-1.5 py-1 border transition-colors ${
                aplicada ? SEGMENTO_ACTIVO : SEGMENTO_INACTIVO
              }`}
              aria-pressed={aplicada}
              onClick={() => setActiveGlobalVersion(aplicada ? null : v.id)}
              title={aplicada ? t("paneles.escenarios.global.aplicadaTitle") : t("paneles.escenarios.global.aplicarTitle")}
            >
              {aplicada ? t("paneles.escenarios.global.enTodas") : t("paneles.escenarios.global.aplicar")}
            </button>
            <IconBtn icon={<Trash2 className="h-3.5 w-3.5" />} title={t("paneles.escenarios.global.eliminar")} danger onClick={() => onDelete(v)} />
          </div>
        );
      })}

      <button
        className={`${rowBtn(false)} w-full border-dashed`}
        onClick={onCreate}
      >
        {t("paneles.escenarios.global.nueva")}
      </button>
    </div>
  );
}

// ── Reglas (método + barrera) del escenario activo ───────────────────────────

function RulesEditor() {
  const t = useT();
  const locale = useLocale();
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  const activeVersion = useAppStore((s) =>
    activeVersionId === "real" ? null : s.simVersions.find((v) => v.id === activeVersionId) ?? null,
  );
  const setVersionMethod = useAppStore((s) => s.setVersionMethod);
  const setVersionUmbral = useAppStore((s) => s.setVersionUmbral);

  if (!activeVersion) {
    return (
      <div className="border-t border-border pt-2">
        <span className="text-xs font-semibold text-fg-muted uppercase tracking-wide">{t("paneles.escenarios.reglas.titulo")}</span>
        <p className="text-2xs text-fg-subtle mt-1">
          {t("paneles.escenarios.reglas.realSinReglas")}
        </p>
      </div>
    );
  }

  // La regla del escenario, o la de uno nuevo si aún no tiene operaciones electorales.
  const { method, umbralPct } = opsEfectivas(activeVersion);

  return (
    <div className="border-t border-border pt-2 flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-fg-muted uppercase tracking-wide">
          {t("paneles.escenarios.reglas.tituloDe", { nombre: rotuloGuardado(activeVersion.label, locale) })}
        </span>
        <span className="text-2xs text-fg-subtle">{editsSummary(activeVersion, t)}</span>
      </div>

      <label className="flex flex-col gap-0.5">
        <span className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.comun.metodo")}</span>
        <select
          value={method}
          onChange={(e) => setVersionMethod(activeVersion.id, e.target.value as ApportionMethod)}
          className="rounded border border-control bg-surface-1 text-fg px-2 py-1 text-xs"
        >
          {(Object.keys(APPORTION_METHODS) as ApportionMethod[]).map((k) => (
            <option key={k} value={k}>
              {etiquetaMetodo(k, locale)}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-col gap-0.5">
        <div className="flex items-center justify-between">
          <span className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.comun.barrera")}</span>
          <span className="num text-xs font-semibold">{conPorcentaje(formatearFijo(umbralPct * 100, 1, locale), locale)}</span>
        </div>
        <input
          type="range"
          min={0}
          max={15}
          step={0.5}
          value={umbralPct * 100}
          onChange={(e) => setVersionUmbral(activeVersion.id, parseFloat(e.target.value) / 100)}
          className="w-full"
        />
      </div>
    </div>
  );
}
