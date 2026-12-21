"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Cola de revisión humana: lo que el pipeline no supo colocar.
//
// Se trabaja por patrón (fuente + motivo) y no fila a fila: trescientas series
// que fallan por la misma razón son un problema, no trescientos. Marcar el grupo
// entero es la acción principal.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocale, useT } from "@/lib/i18n/navegacion";
import { Marcado } from "@/components/ingesta/Marcado";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import { CheckCheck, Inbox } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { hace } from "@/lib/ingesta/estado";
import type { GrupoSinMapear, SinMapear } from "@/lib/ingesta/queries/revision";

const KEY = ["ingesta", "revision"];

async function getRevision(source: string | null, reason: string | null) {
  const q = new URLSearchParams();
  if (source) q.set("source", source);
  if (reason) q.set("reason", reason);
  const r = await fetch(`/api/ingesta/revision?${q}`);
  if (!r.ok) throw new Error(mensajeDeError(await r.json().catch(() => ({})), r.status));
  return r.json() as Promise<{ grupos: GrupoSinMapear[]; registros: SinMapear[] }>;
}

export default function RevisionPage() {
  const t = useT();
  const locale = useLocale();
  const qc = useQueryClient();
  const [sel, setSel] = useState<{ source: string; reason: string } | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: [...KEY, sel?.source ?? null, sel?.reason ?? null],
    queryFn: () => getRevision(sel?.source ?? null, sel?.reason ?? null),
  });

  const marcarM = useMutation({
    mutationFn: async (body: unknown) => {
      const r = await fetch("/api/ingesta/revision", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
    onSuccess: () => {
      setSel(null);
      qc.invalidateQueries({ queryKey: KEY });
    },
  });

  if (error) {
    return (
      <main className="flex-1 grid place-items-center p-6">
        <EmptyState title={t("ingestaUi.revision.falloCarga")} hint={(error as Error).message} />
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

  const total = data.grupos.reduce((s, g) => s + g.n, 0);

  return (
    <main className="flex-1 flex min-h-0">
      <aside className="w-80 shrink-0 border-r border-border overflow-y-auto p-3 flex flex-col gap-2">
        <h2 className="text-xs font-medium text-fg-muted">
          {t("ingestaUi.revision.patrones")}
          {total > 0 && <span className="text-warning"> · {total}</span>}
        </h2>

        {data.grupos.length === 0 ? (
          <EmptyState
            compact
            icon={CheckCheck}
            title={t("ingestaUi.revision.nadaPendiente")}
            hint={t("ingestaUi.revision.nadaPendientePista")}
          />
        ) : (
          data.grupos.map((g) => {
            const activo = sel?.source === g.source_id && sel?.reason === g.reason;
            return (
              <button
                key={`${g.source_id}|${g.reason}`}
                type="button"
                onClick={() => setSel({ source: g.source_id, reason: g.reason })}
                className={`text-left rounded border px-2 py-1.5 text-xs cursor-pointer ${
                  activo ? "border-accent bg-accent-soft/40" : "border-border hover:bg-surface-2"
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-fg truncate">{g.source_id}</span>
                  <Badge tono="aviso" className="ml-auto">
                    {g.n}
                  </Badge>
                </div>
                <div className="text-fg-subtle truncate">{g.reason}</div>
              </button>
            );
          })
        )}
      </aside>

      <section className="flex-1 min-w-0 overflow-y-auto p-3">
        {!sel ? (
          <EmptyState
            icon={Inbox}
            title={t("ingestaUi.revision.elige")}
            hint={<Marcado texto={t("ingestaUi.revision.eligePista")} />}
          />
        ) : (
          <>
            <header className="flex items-center gap-2 mb-3">
              <div className="min-w-0">
                <div className="text-sm font-medium text-fg truncate">{sel.reason}</div>
                <Link
                  href={`/ingesta/fuentes/${sel.source}`}
                  className="text-xs font-mono text-accent hover:underline"
                >
                  {sel.source}
                </Link>
              </div>
              <Button
                size="sm"
                variant="primary"
                className="ml-auto"
                disabled={marcarM.isPending}
                onClick={() => marcarM.mutate({ source_id: sel.source, reason: sel.reason })}
              >
                <CheckCheck className="h-3 w-3" />
                {t("ingestaUi.revision.marcar")}
              </Button>
            </header>

            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="text-left text-fg-subtle border-b border-border">
                  <th className="px-2 py-1.5 font-medium">{t("ingestaUi.revision.serie")}</th>
                  <th className="px-2 py-1.5 font-medium">{t("ingestaUi.revision.muestra")}</th>
                  <th className="px-2 py-1.5 font-medium">{t("ingestaUi.revision.detectada")}</th>
                </tr>
              </thead>
              <tbody>
                {data.registros.map((r) => (
                  <tr key={r.id} className="border-b border-border/60">
                    <td className="px-2 py-1 font-mono text-fg">
                      {String(r.raw_pointer?.serie ?? "—")}
                    </td>
                    <td className="px-2 py-1 text-fg-muted truncate max-w-md">
                      {String(r.sample_payload?.nombre ?? "")}
                    </td>
                    <td className="px-2 py-1 text-fg-subtle whitespace-nowrap">
                      {hace(r.created_at, undefined, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
    </main>
  );
}
