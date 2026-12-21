"use client";

// ─────────────────────────────────────────────────────────────────────────────
// La pantalla del vistazo.
//
// Objetivo duro de diseño: a 1440×900, **sin scroll vertical**, se responde a
// "¿va bien la ingesta?" en dos segundos. Tres bandas de altura fija:
//
//   1. embudo y pulso   — ¿cuánto de lo que conocemos sabemos ingerir?
//   2. matriz de fuentes — ¿cuál va mal?           (ocupa el espacio restante)
//   3. actividad         — ¿qué está pasando ahora?
//
// Todo viene de un único endpoint, así que las tres bandas muestran el mismo
// instante. Con seis refrescos independientes el vistazo mezclaría momentos y
// dejaría de ser fiable justo cuando algo se mueve.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, DatabaseZap, Play } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { ColaJobs } from "@/components/ingesta/procesos/ColaJobs";
import { EmbudoFuentes, type FiltroEmbudo } from "@/components/ingesta/procesos/EmbudoFuentes";
import { LanzarJob } from "@/components/ingesta/procesos/LanzarJob";
import { LogEnVivo } from "@/components/ingesta/procesos/LogEnVivo";
import { MatrizFuentes } from "@/components/ingesta/procesos/MatrizFuentes";
import { TimelineRuns } from "@/components/ingesta/procesos/TimelineRuns";
import {
  KEY_RESUMEN,
  ErrorIngesta,
  useResumenProcesos,
} from "@/lib/ingesta/hooks/useResumenProcesos";
import { Marcado } from "@/components/ingesta/Marcado";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { hace } from "@/lib/ingesta/estado";
import type { JobResumen } from "@/lib/ingesta/tipos";

async function enviar(url: string, method: string, body?: unknown): Promise<unknown> {
  const r = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(mensajeDeError(j, r.status));
  return j;
}

export default function ProcesosPage() {
  const t = useT();
  const locale = useLocale();
  const qc = useQueryClient();
  const { data, isLoading, error } = useResumenProcesos();
  const [filtro, setFiltro] = useState<FiltroEmbudo>(null);
  const [jobSel, setJobSel] = useState<number | null>(null);
  const [dialogo, setDialogo] = useState<{ comando?: string; args?: Record<string, string> } | null>(
    null,
  );
  const [errorAccion, setErrorAccion] = useState<string | null>(null);

  const refrescar = () => qc.invalidateQueries({ queryKey: KEY_RESUMEN });

  const lanzarM = useMutation({
    mutationFn: (v: { comando: string; args: Record<string, unknown> }) =>
      enviar("/api/ingesta/jobs", "POST", v),
    onSuccess: (job) => {
      setDialogo(null);
      setErrorAccion(null);
      // Enfoca el job recién creado para que el log aparezca solo: encolar y
      // luego tener que buscarlo en la lista sería un paso de más.
      setJobSel((job as JobResumen).id);
      refrescar();
    },
    onError: (e: Error) => setErrorAccion(e.message),
  });

  const cancelarM = useMutation({
    mutationFn: (id: number) => enviar(`/api/ingesta/jobs/${id}`, "PATCH"),
    onSuccess: refrescar,
    onError: (e: Error) => setErrorAccion(e.message),
  });

  // Sin selección manual, sigue lo que está corriendo: en el caso normal la
  // pantalla ya muestra el log de lo que importa sin tocar nada. Se deriva en
  // render en vez de sincronizarse con un efecto — un efecto aquí solo añadiría
  // un render en cascada para calcular algo que ya se sabe.
  const jobs = useMemo(
    () => [...(data?.jobs_activos ?? []), ...(data?.jobs_recientes ?? [])],
    [data],
  );
  const jobVisible = jobSel ?? data?.jobs_activos[0]?.id ?? null;
  const jobActivo = jobs.find((j) => j.id === jobVisible) ?? null;

  const fuentes = useMemo(() => {
    if (!data) return [];
    switch (filtro) {
      case "con_adaptador":
        return data.fuentes.filter((f) => f.tiene_adaptador);
      case "con_series":
        return data.fuentes.filter((f) => f.series_catalogadas > 0);
      case "sin_mapear":
        return data.fuentes.filter((f) => f.sin_mapear > 0);
      default:
        return data.fuentes;
    }
  }, [data, filtro]);

  if (error) {
    const pendiente = error instanceof ErrorIngesta && error.codigo === "esquema_pendiente";
    return (
      <main className="flex-1 grid place-items-center p-6">
        <EmptyState
          icon={pendiente ? DatabaseZap : AlertTriangle}
          title={pendiente ? t("ingestaUi.procesos.faltanMigraciones") : t("ingestaUi.procesos.falloCarga")}
          hint={pendiente ? <Marcado texto={t("ingestaUi.procesos.faltanMigracionesPista")} /> : error.message}
        />
      </main>
    );
  }

  if (isLoading || !data) {
    return (
      <main className="flex-1 grid place-items-center">
        <Spinner />
      </main>
    );
  }

  return (
    <main className="flex-1 flex flex-col gap-3 p-3 min-h-0 overflow-hidden">
      <EmbudoFuentes
        embudo={data.embudo}
        pulso={data.pulso}
        generadoEn={data.generado_en}
        filtro={filtro}
        onFiltro={setFiltro}
      />

      {/* La matriz se queda con lo que sobra y hace scroll solo ella: las bandas
          de arriba y abajo no se mueven nunca. */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <MatrizFuentes
          fuentes={fuentes}
          generadoEn={data.generado_en}
          onLanzar={(f) =>
            setDialogo({ comando: "series-ingest", args: { source: f.source_id } })
          }
          vigilanciaDisponible={data.vigilancia_disponible}
          // Un job `watch` más en la cola, por el mismo camino que ▸ (validarArgs,
          // dedupe `watch:<fuente>`; un 409 sale en `errorAccion`). `forzar`: comprobar
          // aunque aún no toque.
          onComprobar={(f) =>
            lanzarM.mutate({ comando: "watch", args: { source: f.source_id, forzar: true } })
          }
        />
      </div>

      {errorAccion && (
        <div className="shrink-0 flex justify-between text-xs text-danger bg-danger/10 rounded px-3 py-1.5">
          <span>{errorAccion}</span>
          <button
            onClick={() => setErrorAccion(null)}
            className="text-fg-subtle hover:text-fg cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      <section className="shrink-0 h-48 grid grid-cols-1 lg:grid-cols-5 gap-3 min-h-0">
        <div className="lg:col-span-2 min-h-0 rounded-md border border-border bg-surface-1 p-2 flex flex-col">
          <TimelineRuns runs={data.runs} generadoEn={data.generado_en} />
        </div>
        <div className="lg:col-span-1 min-h-0 rounded-md border border-border bg-surface-1 p-2 flex flex-col">
          <ColaJobs
            activos={data.jobs_activos}
            recientes={data.jobs_recientes}
            generadoEn={data.generado_en}
            seleccionado={jobVisible}
            onSeleccionar={setJobSel}
          />
        </div>
        <div className="lg:col-span-2 min-h-0 rounded-md border border-border bg-surface-1 p-2 flex flex-col">
          {jobActivo ? (
            <LogEnVivo
              job={jobActivo}
              onCancelar={(id) => cancelarM.mutate(id)}
              cancelando={cancelarM.isPending}
            />
          ) : (
            <EmptyState
              compact
              icon={Play}
              title={t("ingestaUi.procesos.sinSeleccion")}
              hint={t("ingestaUi.procesos.sinSeleccionPista")}
            />
          )}
        </div>
      </section>

      <footer className="shrink-0 flex items-center gap-3 text-2xs text-fg-subtle">
        <Button size="sm" variant="primary" onClick={() => setDialogo({})}>
          <Play className="h-3 w-3 fill-current" />
          {t("ingestaUi.procesos.lanzar")}
        </Button>
        <span className="ml-auto">
          {!data.vigilancia_disponible && (
            <span title={t("ingestaUi.procesos.sinVigilanciaAyuda")}>
              {t("ingestaUi.comprobar.noDisponible")}
              {" · "}
            </span>
          )}
          {t("ingestaUi.procesos.actualizado", { hace: hace(data.generado_en, undefined, locale) })}
          {data.jobs_activos.length > 0 && t("ingestaUi.procesos.refrescando")}
        </span>
      </footer>

      {/* Montado solo mientras está abierto: su estado (comando y argumentos) nace de
          ESTE diálogo. Siempre montado, ignoraba el prellenado y reabría con la fuente
          del lanzamiento anterior: «Encolar» ingería otra fuente. */}
      {dialogo !== null && (
      <LanzarJob
        abierto
        comandoInicial={dialogo.comando}
        argsIniciales={dialogo.args}
        onCerrar={() => {
          setDialogo(null);
          setErrorAccion(null);
        }}
        onLanzar={(comando, args) => lanzarM.mutate({ comando, args })}
        enviando={lanzarM.isPending}
        error={errorAccion}
      />
      )}
    </main>
  );
}
