"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Log en vivo de un job, por polling con cursor.
//
// No es SSE a propósito: la consulta `WHERE job_id=$1 AND id > $cursor` sobre
// `ix_job_log_cursor` es trivial y sin estado, sobrevive gratis a reconexiones y
// a pestañas dormidas, y no retiene una conexión del pool de 10 por cada pestaña
// abierta. SSE queda anotado como mejora si algún día el volumen lo pide.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { LOG_VACIO, acumular, type EstadoLog, type LineaLog } from "@/lib/ingesta/log";
import { useT } from "@/lib/i18n/navegacion";
import { claseJob, duracion } from "@/lib/ingesta/estado";
import type { JobResumen } from "@/lib/ingesta/tipos";

/** Tope de peticiones encadenadas por refresco (500 líneas cada una). */
const MAX_TANDAS = 400;

async function traer(jobId: number, desde: number) {
  const r = await fetch(`/api/ingesta/jobs/${jobId}/log?desde=${desde}`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<{ lineas: LineaLog[]; cursor: number; hay_mas: boolean }>;
}

export function LogEnVivo({
  job,
  onCancelar,
  cancelando,
}: {
  job: JobResumen;
  onCancelar?: (id: number) => void;
  cancelando?: boolean;
}) {
  const t = useT();
  const qc = useQueryClient();
  const fin = useRef<HTMLDivElement>(null);
  const vivo = job.estado === "running" || job.estado === "claimed";

  // El log acumulado vive en la caché de React Query, no en un `useState`
  // alimentado por un efecto. Dos ventajas concretas: el cursor y las líneas se
  // actualizan en el mismo sitio donde se piden (nada de renders en cascada), y
  // como la clave incluye el id del job, cambiar de job usa otra entrada de
  // caché y el log anterior no se mezcla — sin necesidad de resetear nada.
  const clave = ["ingesta", "job", job.id, "log"] as const;
  const { data: estado = LOG_VACIO } = useQuery<EstadoLog>({
    queryKey: clave,
    queryFn: async () => {
      // El servidor entrega de 500 en 500 y avisa con `hay_mas`: se sigue pidiendo
      // hasta alcanzar el final. Con una sola petición, un job TERMINADO (que ya no
      // se sondea) enseñaba sus primeras 500 líneas y nunca la cola, que es donde
      // está el error o el resumen.
      let acc = qc.getQueryData<EstadoLog>(clave) ?? LOG_VACIO;
      for (let i = 0; i < MAX_TANDAS; i++) {
        const r = await traer(job.id, acc.cursor);
        acc = acumular(acc, r.lineas);
        if (!r.hay_mas || r.lineas.length === 0) break;
      }
      return acc;
    },
    // Mientras corre, un segundo. Terminado, se deja de sondear: seguir
    // preguntando por el log de un job muerto no aporta nada.
    refetchInterval: vivo ? 1000 : false,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    fin.current?.scrollIntoView({ block: "end" });
  }, [estado.lineas.length]);

  return (
    <div className="flex flex-col gap-1 min-h-0 flex-1">
      <div className="flex items-center gap-2 shrink-0 text-xs">
        <span className={`font-medium ${claseJob(job.estado)}`}>{job.estado}</span>
        <span className="font-mono text-fg-muted truncate">{job.comando}</span>
        <span className="text-fg-subtle num">
          {duracion(job.iniciado_en, job.finalizado_en)}
        </span>
        {job.exit_code !== null && (
          <span className="text-fg-subtle">{t("ingestaUi.log.salida", { codigo: job.exit_code })}</span>
        )}
        {vivo && onCancelar && (
          <Button
            size="sm"
            variant="danger"
            className="ml-auto"
            disabled={cancelando}
            onClick={() => onCancelar(job.id)}
          >
            <Ban className="h-3 w-3" />
            {t("ingestaUi.comun.cancelar")}
          </Button>
        )}
      </div>

      <pre className="flex-1 min-h-0 overflow-auto rounded bg-surface-0 border border-border p-2 font-mono text-2xs leading-snug text-fg-muted whitespace-pre-wrap break-words">
        {estado.lineas.length === 0 ? (
          <span className="text-fg-subtle">
            {vivo ? t("ingestaUi.log.esperando") : t("ingestaUi.log.sinSalida")}
          </span>
        ) : (
          estado.lineas.map((l) => (
            <div key={l.id} className={l.stream === "sys" ? "text-fg-subtle italic" : undefined}>
              {l.linea}
            </div>
          ))
        )}
        <div ref={fin} />
      </pre>

      {job.error_resumen && (
        <div className="shrink-0 text-2xs text-danger bg-danger/10 rounded px-2 py-1">
          {job.error_resumen}
        </div>
      )}
    </div>
  );
}
