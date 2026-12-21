"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Un carril por fuente, una barra por run, posicionada por hora de inicio y
// ancha según su duración. SVG a mano: son unos cientos de rectángulos y no
// justifica traer una librería de gráficos.
//
// Responde a lo que la matriz no puede: *cuándo* pasan las cosas y si se pisan
// entre sí. Un run que dura veinte veces lo normal se ve sin leer un número.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { formatearNumero } from "@/lib/i18n/formato";
import { contadores, duracion } from "@/lib/ingesta/estado";
import type { RunResumen } from "@/lib/ingesta/tipos";
import { EmptyState } from "@/components/ui/EmptyState";
import { Activity } from "lucide-react";

const VENTANAS = { "24 h": 24, "7 d": 168 } as const;
type Ventana = keyof typeof VENTANAS;

const ALTO_CARRIL = 16;
const ANCHO_ETIQUETA = 132;

const COLOR: Record<string, string> = {
  published: "fill-success",
  failed: "fill-danger",
  rejected: "fill-danger",
  running: "fill-accent",
  proposed: "fill-warning",
  validated: "fill-warning",
};

export function TimelineRuns({ runs, generadoEn }: { runs: RunResumen[]; generadoEn: string }) {
  const t = useT();
  const locale = useLocale();
  const [ventana, setVentana] = useState<Ventana>("24 h");
  const fin = new Date(generadoEn).getTime();
  const inicio = fin - VENTANAS[ventana] * 3_600_000;

  const visibles = runs.filter((r) => new Date(r.started_at).getTime() >= inicio);
  const fuentes = [...new Set(visibles.map((r) => r.source_id))].sort();
  const alto = Math.max(fuentes.length * ALTO_CARRIL, ALTO_CARRIL);

  const x = (ms: number) => ((ms - inicio) / (fin - inicio)) * 100;

  return (
    <div className="flex flex-col gap-1.5 min-h-0">
      <div className="flex items-center justify-between shrink-0">
        <h2 className="text-xs font-medium text-fg-muted">{t("ingestaUi.timeline.titulo")}</h2>
        <div className="flex gap-1">
          {(Object.keys(VENTANAS) as Ventana[]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVentana(v)}
              className={`rounded px-1.5 py-0.5 text-2xs cursor-pointer ${
                ventana === v ? "bg-accent text-accent-fg" : "text-fg-subtle hover:bg-surface-2"
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {visibles.length === 0 ? (
        <EmptyState
          compact
          icon={Activity}
          title={t("ingestaUi.timeline.vacio")}
          hint={t("ingestaUi.timeline.vacioPista")}
        />
      ) : (
        <div className="overflow-y-auto min-h-0">
          <svg
            width="100%"
            height={alto}
            role="img"
            aria-label={t("ingestaUi.timeline.etiqueta", { ventana })}
          >
            {fuentes.map((source, i) => (
              <g key={source} transform={`translate(0 ${i * ALTO_CARRIL})`}>
                <text
                  x={0}
                  y={ALTO_CARRIL / 2 + 3}
                  className="fill-fg-subtle text-2xs font-mono"
                >
                  {source.length > 20 ? `${source.slice(0, 19)}…` : source}
                </text>
                {/* SVG anidado: el carril arranca tras la etiqueta (offset en
                    px) y dentro las barras se posicionan en %, que es lo que
                    permite que el gráfico sea fluido sin medir el DOM. */}
                <svg
                  x={ANCHO_ETIQUETA}
                  y={2}
                  width={`calc(100% - ${ANCHO_ETIQUETA}px)`}
                  height={ALTO_CARRIL - 5}
                  preserveAspectRatio="none"
                >
                  <rect width="100%" height="100%" className="fill-surface-2" rx={2} />
                  {visibles
                    .filter((r) => r.source_id === source)
                    .map((r) => {
                      const t0 = new Date(r.started_at).getTime();
                      const t1 = r.finished_at ? new Date(r.finished_at).getTime() : fin;
                      const c = contadores(r.validations);
                      return (
                        <rect
                          key={r.id}
                          x={`${x(t0)}%`}
                          y={0}
                          // Mínimo visible: un run de 200 ms sigue siendo un
                          // hecho que ocurrió, y no verlo es peor que exagerarlo.
                          width={`${Math.max(x(t1) - x(t0), 0.4)}%`}
                          height="100%"
                          rx={2}
                          className={COLOR[r.status] ?? "fill-fg-subtle"}
                        >
                          <title>
                            {t("ingestaUi.timeline.barra", {
                              estado: r.status,
                              duracion: duracion(r.started_at, r.finished_at),
                              publicadas: c.publicadas,
                              sinMapear: c.no_mapeadas,
                              filtradas: c.filtradas,
                              observaciones: formatearNumero(c.observaciones, undefined, locale),
                            })}
                          </title>
                        </rect>
                      );
                    })}
                </svg>
              </g>
            ))}
          </svg>
        </div>
      )}
    </div>
  );
}
