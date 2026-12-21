"use client";

import { Layers } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { useT } from "@/lib/i18n/navegacion";
import { Select } from "@/components/ui/Select";
import { Tooltip } from "@/components/ui/Tooltip";
import { opcionGestor } from "@/components/ui/chips";

/**
 * Lo que el dominio electoral pone en el hueco del Gestor de datos (`huecos.gestor`, UI-43) mirando
 * una elección: «Bloques de partidos», la clasificación de partidos en bloques aplicada como
 * transformación global (fusiona los partidos de cada bloque en todas las elecciones).
 */
export default function BloquesGestor() {
  const t = useT();
  const clasificaciones = useAppStore((s) => s.clasificaciones);
  const activeClasificacionId = useAppStore((s) => s.activeClasificacionId);
  const setActiveClasificacion = useAppStore((s) => s.setActiveClasificacion);
  const activeGlobalVersionId = useAppStore((s) => s.activeGlobalVersionId);
  const setActiveGlobalVersion = useAppStore((s) => s.setActiveGlobalVersion);
  const aplicarClasificacionGlobal = useAppStore((s) => s.aplicarClasificacionGlobal);
  const simVersions = useAppStore((s) => s.simVersions);
  const bloqueGlobalActivo = activeGlobalVersionId != null;
  const globalLabel = simVersions.find((v) => v.id === activeGlobalVersionId)?.label ?? null;

  return (
    <section className="space-y-1.5">
      <h2 className="text-2xs font-semibold uppercase tracking-wide text-fg-subtle">
        {t("panelesDatos.gestor.seccion.bloques")}
      </h2>
      <p className="text-2xs text-fg-subtle leading-snug">
        {t("panelesDatos.gestor.bloques.ayuda")}
      </p>
      <Select
        className="w-full"
        value={activeClasificacionId ?? ""}
        onChange={(e) => setActiveClasificacion(e.target.value)}
      >
        {clasificaciones.map((c) => (
          <option key={c.id} value={c.id}>{c.label}</option>
        ))}
      </Select>
      <Tooltip content={t("panelesDatos.gestor.bloques.aplicarAyuda")} placement="right">
        <button
          className={opcionGestor(bloqueGlobalActivo)}
          onClick={() => activeClasificacionId && aplicarClasificacionGlobal(activeClasificacionId)}
          disabled={!activeClasificacionId}
        >
          <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {t("panelesDatos.gestor.bloques.aplicar")}
        </button>
      </Tooltip>
      {bloqueGlobalActivo && (
        <button
          className={`${opcionGestor(false)} text-fg-muted`}
          onClick={() => setActiveGlobalVersion(null)}
        >
          {globalLabel ? t("panelesDatos.gestor.bloques.quitarCon", { bloque: globalLabel }) : t("panelesDatos.gestor.bloques.quitar")}
        </button>
      )}
    </section>
  );
}
