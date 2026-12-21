"use client";

// ─────────────────────────────────────────────────────────────────────────────
// La cola: qué se está ejecutando ahora y qué acaba de terminar.
//
// Muestra también las ejecuciones lanzadas a mano desde la terminal (origen
// `cli`), porque el decorador `@con_job` les abre su propia fila. Si solo se
// vieran las de la cola, habría un carril de trabajo invisible y el panel
// mentiría por omisión.
// ─────────────────────────────────────────────────────────────────────────────

import { Terminal } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { claseJob, duracion, hace, jobVivo } from "@/lib/ingesta/estado";
import type { JobResumen } from "@/lib/ingesta/tipos";

export function ColaJobs({
  activos,
  recientes,
  generadoEn,
  seleccionado,
  onSeleccionar,
}: {
  activos: JobResumen[];
  recientes: JobResumen[];
  generadoEn: string;
  seleccionado: number | null;
  onSeleccionar: (id: number) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const ahora = new Date(generadoEn);
  const todos = [...activos, ...recientes];

  return (
    <div className="flex flex-col gap-1.5 min-h-0">
      <h2 className="text-xs font-medium text-fg-muted shrink-0">
        {t("ingestaUi.cola.titulo")}
        {activos.length > 0 && (
          <span className="ml-1.5 text-accent">{t("ingestaUi.cola.enCurso", { n: activos.length })}</span>
        )}
      </h2>

      {todos.length === 0 ? (
        <EmptyState
          compact
          icon={Terminal}
          title={t("ingestaUi.cola.vacio")}
          hint={t("ingestaUi.cola.vacioPista")}
        />
      ) : (
        <ul className="flex flex-col gap-px overflow-y-auto min-h-0 text-xs">
          {todos.map((j) => (
            <li key={j.id}>
              <button
                type="button"
                onClick={() => onSeleccionar(j.id)}
                className={`w-full text-left rounded px-2 py-1 cursor-pointer transition-colors ${
                  seleccionado === j.id ? "bg-accent-soft/50" : "hover:bg-surface-2"
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`h-1.5 w-1.5 rounded-full bg-current shrink-0 ${claseJob(j.estado)} ${
                      jobVivo(j.estado) ? "animate-pulse" : ""
                    }`}
                    aria-hidden
                  />
                  <span className="font-mono text-fg truncate">{j.comando}</span>
                  {typeof j.args.source === "string" && (
                    <span className="text-fg-subtle truncate">{j.args.source}</span>
                  )}
                  {j.origen === "cron" && (
                    <Badge tono="neutro" title={t("ingestaUi.cola.origenCron")}>
                      {j.origen}
                    </Badge>
                  )}
                  {j.origen === "cli" && (
                    <Badge tono="apagado" title={t("ingestaUi.cola.origenCli")}>
                      {j.origen}
                    </Badge>
                  )}
                  <span className="ml-auto text-fg-subtle whitespace-nowrap num">
                    {jobVivo(j.estado)
                      ? duracion(j.iniciado_en, null)
                      : hace(j.finalizado_en ?? j.creado_en, ahora, locale)}
                  </span>
                </div>
                {j.error_resumen ? (
                  <div className="pl-3 text-danger truncate" title={j.error_resumen}>
                    {j.error_resumen}
                  </div>
                ) : (
                  j.ultima_linea && (
                    <div className="pl-3 text-fg-subtle truncate font-mono text-2xs">
                      {j.ultima_linea}
                    </div>
                  )
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
