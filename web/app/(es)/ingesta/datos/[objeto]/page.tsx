"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Un objeto: su grid y, cuando la fila lo permite, su linaje.
//
// El panel de linaje solo aparece en `observacion`, que es la única tabla
// canónica con `snapshot_id` y `run_id`. En el resto se explica por qué no lo
// hay, en vez de ofrecer un botón que no llevaría a ninguna parte.
// ─────────────────────────────────────────────────────────────────────────────

import { use, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { GridDatos } from "@/components/ingesta/datos/GridDatos";
import { PanelLinaje } from "@/components/ingesta/datos/PanelLinaje";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { Badge } from "@/components/ui/Badge";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { tieneLinaje } from "@/lib/ingesta/metamodelo";
import type { MetaCampo, MetaObjeto } from "@/lib/ingesta/tipos";

export default function ObjetoPage({ params }: { params: Promise<{ objeto: string }> }) {
  const { objeto: clave } = use(params);
  const t = useT();
  const locale = useLocale();
  const [fila, setFila] = useState<Record<string, unknown> | null>(null);

  const { data, isLoading, error } = useQuery<{ objeto: MetaObjeto; campos: MetaCampo[] }>({
    queryKey: ["ingesta", "meta", "objeto", clave],
    queryFn: async () => {
      const r = await fetch(`/api/ingesta/meta/objetos/${clave}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(mensajeDeError(j, r.status));
      return j;
    },
  });

  if (error) {
    return (
      <main className="flex-1 grid place-items-center p-6">
        <EmptyState title={t("ingestaUi.datos.noEncontrado")} hint={(error as Error).message} />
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

  const { objeto, campos } = data;
  // Se deduce del metamodelo (¿hay columna snapshot_id?), no de una lista fija:
  // el día que una migración dé trazabilidad a elections.*, esto se entera solo.
  const conLinaje = tieneLinaje(campos);
  const nombrePlural = etiquetaCatalogo("meta_objeto", objeto.clave, "label_plur", objeto.label_plur, locale);
  const descripcion = etiquetaCatalogo("meta_objeto", objeto.clave, "descripcion", objeto.descripcion, locale);
  const motivoSinLinaje = conLinaje ? undefined : t("ingestaUi.datos.sinSnapshot", { objeto: nombrePlural });

  return (
    <main className="flex-1 flex flex-col min-h-0">
      <header className="shrink-0 flex items-baseline gap-2 px-3 py-2 border-b border-border">
        <h1 className="text-sm font-semibold text-fg">{nombrePlural}</h1>
        <span className="text-2xs font-mono text-fg-subtle">
          {objeto.vista_lectura ??
            (objeto.clase === "nativo"
              ? "meta.registro"
              : `${objeto.esquema_fisico}.${objeto.tabla_fisica}`)}
        </span>
        {objeto.clase === "nativo" && <Badge tono="acento">{t("ingestaUi.objetos.nativo")}</Badge>}
        {objeto.grupo === "bruto" && (
          <Badge tono="apagado" title={t("ingestaUi.datos.brutoAyuda")}>
            {t("ingestaUi.datos.bruto")}
          </Badge>
        )}
        <p className="ml-auto text-xs text-fg-muted truncate max-w-md" title={descripcion}>
          {descripcion}
        </p>
      </header>

      <div className="flex-1 flex min-h-0">
        <GridDatos objeto={objeto} onSeleccionar={setFila} />

        <aside className="w-96 shrink-0 border-l border-border overflow-auto p-3">
          <h2 className="text-xs font-medium text-fg-muted mb-2">{t("ingestaUi.datos.procedencia")}</h2>
          <PanelLinaje
            observacionId={conLinaje && fila ? String(fila.id) : null}
            sinLinaje={motivoSinLinaje}
          />

          {fila && (
            <>
              <h2 className="text-xs font-medium text-fg-muted mt-4 mb-1">{t("ingestaUi.datos.filaCompleta")}</h2>
              <dl className="flex flex-col gap-0.5 text-2xs">
                {Object.entries(fila).map(([k, v]) => (
                  <div key={k} className="flex gap-2">
                    <dt className="text-fg-subtle shrink-0 w-28 truncate">{k}</dt>
                    <dd className="text-fg-muted break-all">
                      {v === null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v)}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}
