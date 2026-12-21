"use client";

// ─────────────────────────────────────────────────────────────────────────────
// De un dato a los bytes de los que salió, y de vuelta.
//
// Es la promesa que el esquema hace desde la migración 007 ("si no se puede
// reconstruir el origen de un dato, es un bug") y que hasta ahora solo se podía
// cobrar escribiendo SQL a mano.
//
// Donde no hay linaje se dice. `elections.*` y `geo.*` se cargaron antes de que
// existiera trazabilidad y no tienen snapshot_id: pintar unas migas vacías
// sugeriría que el dato viene de ninguna parte, que es peor que admitir el hueco.
// ─────────────────────────────────────────────────────────────────────────────

import { useQuery } from "@tanstack/react-query";
import { ChevronRight, FileSearch } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import type { ClaveI18n } from "@/lib/i18n";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { Linaje, NodoLinaje } from "@/lib/ingesta/tipos";

const ETIQUETA: Record<NodoLinaje["tipo"], ClaveI18n> = {
  fuente: "ingestaUi.linaje.nodo.fuente",
  documento: "ingestaUi.linaje.nodo.documento",
  snapshot: "ingestaUi.linaje.nodo.snapshot",
  run: "ingestaUi.linaje.nodo.run",
  observacion: "ingestaUi.linaje.nodo.observacion",
};

/**
 * Los rótulos de `detalle` que son palabras (`queries/linaje.ts`). Las claves de esa respuesta son
 * identidad y no cambian; los nombres de columna (`hash`, `http`, `job_id`…) se enseñan tal cual.
 */
const ETIQUETA_DETALLE: Readonly<Record<string, ClaveI18n>> = {
  proveedor: "ingestaUi.linaje.detalle.proveedor",
  licencia: "ingestaUi.linaje.detalle.licencia",
  capturado: "ingestaUi.linaje.detalle.capturado",
  tipo: "ingestaUi.linaje.detalle.tipo",
  comando: "ingestaUi.linaje.detalle.comando",
  muestra: "ingestaUi.linaje.detalle.muestra",
  estado: "ingestaUi.linaje.detalle.estado",
  inicio: "ingestaUi.linaje.detalle.inicio",
  fin: "ingestaUi.linaje.detalle.fin",
  contadores: "ingestaUi.linaje.detalle.contadores",
  valor: "ingestaUi.linaje.detalle.valor",
  unidad: "ingestaUi.linaje.detalle.unidad",
  indicador: "ingestaUi.linaje.detalle.indicador",
  nivel: "ingestaUi.linaje.detalle.nivel",
  atribucion: "ingestaUi.linaje.detalle.atribucion",
};

export function PanelLinaje({
  observacionId,
  sinLinaje,
}: {
  observacionId: string | null;
  /** Motivo por el que este objeto no tiene linaje, si es el caso. */
  sinLinaje?: string;
}) {
  const t = useT();
  const locale = useLocale();
  const { data, isLoading } = useQuery<Linaje>({
    queryKey: ["ingesta", "linaje", observacionId],
    queryFn: async () => {
      const r = await fetch(`/api/ingesta/linaje/observacion/${observacionId}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
    enabled: Boolean(observacionId) && !sinLinaje,
  });

  if (sinLinaje) {
    return (
      <EmptyState
        compact
        icon={FileSearch}
        title={t("ingestaUi.linaje.sinLinaje")}
        hint={sinLinaje}
      />
    );
  }
  if (!observacionId) {
    return <EmptyState compact title={t("ingestaUi.linaje.eligeFila")} />;
  }
  if (isLoading || !data) return <Spinner />;
  if (data.nodos.length === 0) {
    return <EmptyState
        compact
        title={t("ingestaUi.linaje.sinLinaje")}
        hint={data.sin_linaje && mensajeDeError({ error: "not_found", message: data.sin_linaje }, 200, locale)}
      />;
  }

  return (
    <div className="flex flex-col gap-2 overflow-auto">
      <div className="flex items-stretch gap-1 flex-wrap">
        {data.nodos.map((n, i) => (
          <div key={n.id} className="flex items-center gap-1">
            <Tarjeta nodo={n} />
            {i < data.nodos.length - 1 && (
              <ChevronRight className="h-3 w-3 text-fg-subtle shrink-0" aria-hidden />
            )}
          </div>
        ))}
      </div>
      <Consumidores snapshotId={data.nodos.find((n) => n.tipo === "snapshot")?.id ?? null} />
    </div>
  );
}

function Tarjeta({ nodo }: { nodo: NodoLinaje }) {
  const t = useT();
  // El de un run lo compone la consulta con su estado: se recompone para traducirlo.
  const titulo =
    nodo.tipo === "run"
      ? t("ingestaUi.linaje.tituloRun", { estado: String(nodo.detalle.estado) })
      : nodo.titulo;
  return (
    <div className="rounded border border-border bg-surface-1 px-2 py-1.5 min-w-32 max-w-64">
      <div className="text-2xs uppercase tracking-wide text-fg-subtle">
        {t(ETIQUETA[nodo.tipo])}
      </div>
      <div className="text-xs font-medium text-fg truncate" title={titulo}>
        {titulo}
      </div>
      <dl className="mt-1 flex flex-col gap-0.5">
        {Object.entries(nodo.detalle)
          .filter(([, v]) => v !== null && v !== undefined && v !== "")
          .slice(0, 6)
          .map(([k, v]) => (
            <div key={k} className="flex gap-1 text-2xs leading-tight">
              <dt className="text-fg-subtle shrink-0">{ETIQUETA_DETALLE[k] ? t(ETIQUETA_DETALLE[k]) : k}</dt>
              <dd className="text-fg-muted truncate" title={String(v)}>
                {typeof v === "object" ? JSON.stringify(v) : String(v)}
              </dd>
            </div>
          ))}
      </dl>
    </div>
  );
}

/** El camino inverso: qué más salió de esos mismos bytes. */
function Consumidores({ snapshotId }: { snapshotId: string | null }) {
  const t = useT();
  const { data } = useQuery({
    queryKey: ["ingesta", "linaje", "consumidores", snapshotId],
    queryFn: async () => {
      const r = await fetch(`/api/ingesta/linaje/snapshot/${snapshotId}/consumidores`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<{
        total_muestra: number;
        consumidores: { id: string; periodo: string; valor: number | null; serie: string }[];
      }>;
    },
    enabled: Boolean(snapshotId),
  });

  if (!data || data.consumidores.length === 0) return null;

  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-fg-subtle hover:text-fg">
        {data.total_muestra === 100
          ? t("ingestaUi.linaje.otrosMuestra", { n: data.total_muestra })
          : t("ingestaUi.linaje.otros", { n: data.total_muestra })}
      </summary>
      <ul className="mt-1 flex flex-col gap-px max-h-40 overflow-auto">
        {data.consumidores.map((c) => (
          <li key={c.id} className="flex gap-2 text-fg-muted">
            <span className="truncate flex-1">{c.serie}</span>
            <span className="text-fg-subtle">{c.periodo}</span>
            <span className="num">{c.valor ?? "—"}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
