"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Ficha de una fuente: lo que es, en qué estado operativo está, qué se ha
// capturado de ella y con qué amparo legal.
//
// Es donde se cierra el gate de licencia: activar una fuente sin licencia
// trazable lo rechaza un CHECK de la BD (migración 007), no esta pantalla. Aquí
// solo se explica qué falta y se ofrece registrar la evidencia.
// ─────────────────────────────────────────────────────────────────────────────

import { use, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocale, useT } from "@/lib/i18n/navegacion";
import { Marcado } from "@/components/ingesta/Marcado";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import { ExternalLink, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { compacto, hace } from "@/lib/ingesta/estado";
import { describirLicencia } from "@/lib/core/linaje";
import { licenciaConfirmada } from "@/lib/core/licencias";
import type { FlagsLicencia } from "@/lib/core/licencias";
import type { FichaFuente } from "@/lib/ingesta/queries/fuentes";
import type { EstadoIngestion } from "@/lib/ingesta/tipos";

// `descartada` no está: no es una decisión de esta pantalla. La escribe
// `catalog-load` desde el CSV, y ponerla aquí ofrecería un botón cuyo efecto
// duraría hasta la siguiente carga del catálogo.
const ESTADOS: EstadoIngestion[] = ["candidate", "active", "paused", "retired"];
const inputCls = "border border-border rounded px-1.5 py-1 bg-surface-1 text-fg text-sm";

export default function FuentePage({ params }: { params: Promise<{ sourceId: string }> }) {
  const { sourceId } = use(params);
  const t = useT();
  const locale = useLocale();
  const qc = useQueryClient();
  const KEY = ["ingesta", "fuente", sourceId];
  const [error, setError] = useState<string | null>(null);

  const { data: f, isLoading } = useQuery({
    queryKey: KEY,
    queryFn: async (): Promise<FichaFuente> => {
      const r = await fetch(`/api/ingesta/fuentes/${sourceId}`);
      if (!r.ok) throw new Error(mensajeDeError(await r.json().catch(() => ({})), r.status));
      return r.json();
    },
  });

  const enviar = async (url: string, method: string, body: unknown) => {
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(mensajeDeError(j, r.status));
    return j;
  };

  const patchM = useMutation({
    mutationFn: (cambios: Record<string, unknown>) =>
      enviar(`/api/ingesta/fuentes/${sourceId}`, "PATCH", cambios),
    onSuccess: () => {
      setError(null);
      qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e: Error) => setError(e.message),
  });

  const evidenciaM = useMutation({
    mutationFn: (ev: Record<string, unknown>) =>
      enviar(`/api/ingesta/fuentes/${sourceId}/evidencia`, "POST", ev),
    onSuccess: () => {
      setError(null);
      qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e: Error) => setError(e.message),
  });

  if (isLoading || !f) {
    return (
      <main className="flex-1 grid place-items-center">
        <Spinner />
      </main>
    );
  }

  return (
    <main className="flex-1 overflow-y-auto p-4 max-w-4xl w-full flex flex-col gap-4">
      <header className="flex items-start gap-3">
        <div className="min-w-0">
          <Link href="/ingesta/procesos" className="text-xs text-fg-subtle hover:text-fg">
            {t("ingestaUi.fuente.volver")}
          </Link>
          <h1 className="text-lg font-semibold text-fg truncate">{f.nombre}</h1>
          <p className="text-xs font-mono text-fg-subtle">{f.source_id}</p>
        </div>
        <a
          href={f.official_url}
          target="_blank"
          rel="noreferrer"
          className="ml-auto text-xs text-accent hover:underline flex items-center gap-1"
        >
          {t("ingestaUi.fuente.oficial")} <ExternalLink className="h-3 w-3" />
        </a>
      </header>

      {error && (
        <div className="text-sm text-danger bg-danger/10 rounded px-3 py-2 flex justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-fg-subtle hover:text-fg">
            ×
          </button>
        </div>
      )}

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        <Dato label={t("ingestaUi.fuente.proveedor")} valor={f.provider} />
        <Dato label={t("ingestaUi.fuente.acceso")} valor={f.access_method ?? "—"} />
        <Dato label={t("ingestaUi.fuente.formato")} valor={f.raw_format ?? "—"} />
        <Dato label={t("ingestaUi.fuente.frecuencia")} valor={f.update_frequency ?? "—"} />
        <Dato label={t("ingestaUi.fuente.nivel")} valor={f.territorial_level ?? "—"} />
        <Dato label={t("ingestaUi.fuente.prioridad")} valor={String(f.prioridad ?? "—")} />
        <Dato
          label={t("ingestaUi.matriz.adaptador")}
          valor={f.tiene_adaptador ? t("ingestaUi.valor.si") : t("ingestaUi.fuente.sinAdaptador")}
        />
        <Dato label={t("ingestaUi.fuente.seriesCatalogadas")} valor={String(f.series_catalogadas)} />
      </section>

      {/* ── Estado operativo ───────────────────────────────────────────── */}
      <section className="rounded-md border border-border bg-surface-1 p-3 flex flex-col gap-2">
        <h2 className="text-sm font-medium text-fg">{t("ingestaUi.fuente.estadoOperativo")}</h2>
        {f.ingestion_status === "descartada" ? (
          <>
            <p className="text-xs text-fg-muted">
              <Marcado texto={t("ingestaUi.fuente.descartada")} />
            </p>
            <p className="text-xs text-fg bg-surface-2 rounded px-2 py-1.5">
              {f.descarte_motivo}
            </p>
          </>
        ) : (
          <>
            <p className="text-xs text-fg-muted">
              <Marcado texto={t("ingestaUi.fuente.decide")} />
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              {ESTADOS.map((e) => (
                <Button
                  key={e}
                  size="sm"
                  active={f.ingestion_status === e}
                  disabled={patchM.isPending}
                  onClick={() => patchM.mutate({ ingestion_status: e })}
                >
                  {e}
                </Button>
              ))}
              {!f.licencia_ok && (
                <Badge tono="error" title={t("ingestaUi.fuente.sinLicenciaAyuda")}>
                  {t("ingestaUi.matriz.sinLicencia")}
                </Badge>
              )}
              {f.licencia_flags.clasificacion === null && (
                <Badge tono="error" title={t("ingestaUi.fuente.sinClasificarAyuda")}>
                  {t("ingestaUi.fuente.sinClasificar")}
                </Badge>
              )}
            </div>
          </>
        )}
      </section>

      {/* ── Licencia y su prueba ───────────────────────────────────────── */}
      <section className="rounded-md border border-border bg-surface-1 p-3 flex flex-col gap-2">
        <h2 className="text-sm font-medium text-fg flex items-center gap-1.5">
          <ShieldCheck className={`h-4 w-4 ${f.licencia_ok ? "text-success" : "text-danger"}`} />
          {t("ingestaUi.fuente.licencia")}
        </h2>
        <LicenciaEditable
          valor={f.licencia}
          disabled={patchM.isPending}
          onGuardar={(licencia) => patchM.mutate({ licencia })}
        />
        <p className="text-xs text-fg-subtle">
          {t(f.atribucion_requerida ? "ingestaUi.fuente.atribucionRequerida" : "ingestaUi.fuente.atribucionNoRequerida")}
        </p>

        <h3 className="text-xs font-medium text-fg-muted mt-2">{t("ingestaUi.fuente.clasificacionEjes")}</h3>
        <ClasificacionLicencia flags={f.licencia_flags} clase={f.licencia_clase} evidenciaId={f.licencia_evidencia_id} texto={f.licencia} />

        <h3 className="text-xs font-medium text-fg-muted mt-2">{t("ingestaUi.fuente.evidencia")}</h3>
        {f.evidencias.length === 0 ? (
          <p className="text-xs text-fg-subtle">
            {t("ingestaUi.fuente.sinEvidencia")}
          </p>
        ) : (
          <ul className="flex flex-col gap-1 text-xs">
            {f.evidencias.map((e) => (
              <li
                key={e.id}
                id={`evidencia-${e.id}`}
                className={`flex items-center gap-2 ${e.id === f.licencia_evidencia_id ? "font-medium text-fg" : ""}`}
              >
                {e.id === f.licencia_evidencia_id && (
                  <Badge tono="ok" title={t("ingestaUi.fuente.respaldaAyuda")}>{t("ingestaUi.fuente.respalda")}</Badge>
                )}
                <a
                  href={e.evidence_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent hover:underline truncate"
                >
                  {e.evidence_url}
                </a>
                <span className="text-fg-subtle whitespace-nowrap ml-auto">
                  {hace(e.observed_at, undefined, locale)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <NuevaEvidencia
          disabled={evidenciaM.isPending}
          onCrear={(ev) => evidenciaM.mutate(ev)}
        />
      </section>

      {/* ── Raw lake ───────────────────────────────────────────────────── */}
      <section className="rounded-md border border-border bg-surface-1 p-3">
        <h2 className="text-sm font-medium text-fg mb-2">
          {t("ingestaUi.fuente.documentos")}
          <span className="text-fg-subtle font-normal">{t("ingestaUi.fuente.documentosMaximo")}</span>
        </h2>
        {f.documentos.length === 0 ? (
          <EmptyState compact title={t("ingestaUi.fuente.nadaCapturado")} />
        ) : (
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="text-left text-fg-subtle border-b border-border">
                <th className="px-2 py-1 font-medium">{t("ingestaUi.fuente.url")}</th>
                <th className="px-2 py-1 font-medium text-right">{t("ingestaUi.fuente.snapshots")}</th>
                <th className="px-2 py-1 font-medium text-right">{t("ingestaUi.fuente.http")}</th>
                <th className="px-2 py-1 font-medium text-right">{t("ingestaUi.fuente.tamano")}</th>
                <th className="px-2 py-1 font-medium text-right">{t("ingestaUi.fuente.capturado")}</th>
              </tr>
            </thead>
            <tbody>
              {f.documentos.map((d) => (
                <tr key={d.id} className="border-b border-border/60">
                  <td className="px-2 py-1 font-mono text-fg-muted truncate max-w-md" title={d.document_url}>
                    {d.document_url}
                  </td>
                  <td className="px-2 py-1 text-right num text-fg-muted">{d.n_snapshots}</td>
                  <td
                    className={`px-2 py-1 text-right num ${
                      d.ultimo_http && d.ultimo_http >= 400 ? "text-danger" : "text-fg-muted"
                    }`}
                  >
                    {d.ultimo_http ?? "—"}
                  </td>
                  <td className="px-2 py-1 text-right num text-fg-subtle">
                    {d.ultimo_tamano ? `${compacto(d.ultimo_tamano, locale)}B` : "—"}
                  </td>
                  <td className="px-2 py-1 text-right num text-fg-subtle whitespace-nowrap">
                    {hace(d.retrieved_at, undefined, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}

function Dato({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="min-w-0">
      <div className="text-fg-subtle">{label}</div>
      <div className="text-fg truncate" title={valor}>
        {valor}
      </div>
    </div>
  );
}

function LicenciaEditable({
  valor,
  disabled,
  onGuardar,
}: {
  valor: string;
  disabled: boolean;
  onGuardar: (v: string) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(valor);
  const dirty = draft !== valor;
  return (
    <div className="flex items-center gap-2">
      <input
        className={`${inputCls} flex-1`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      {dirty && (
        <Button size="sm" variant="primary" disabled={disabled} onClick={() => onGuardar(draft)}>
          {t("ingestaUi.comun.guardar")}
        </Button>
      )}
    </div>
  );
}

function NuevaEvidencia({
  disabled,
  onCrear,
}: {
  disabled: boolean;
  onCrear: (ev: Record<string, unknown>) => void;
}) {
  const t = useT();
  const [url, setUrl] = useState("");
  const [nombre, setNombre] = useState("");
  const valido = /^https?:\/\/.+/.test(url);
  return (
    <div className="flex items-end gap-2 flex-wrap border border-dashed border-border rounded p-2 mt-1">
      <label className="flex flex-col gap-0.5 text-xs text-fg-subtle flex-1 min-w-48">
        {t("ingestaUi.fuente.urlTerminos")}
        <input
          className={inputCls}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t("ingestaUi.fuente.urlTerminosEjemplo")}
        />
      </label>
      <label className="flex flex-col gap-0.5 text-xs text-fg-subtle">
        {t("ingestaUi.fuente.licenciaObservada")}
        <input
          className={`${inputCls} w-40`}
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder={t("ingestaUi.fuente.licenciaObservadaEjemplo")}
        />
      </label>
      <Button
        size="sm"
        variant="primary"
        disabled={!valido || disabled}
        onClick={() => {
          onCrear({ evidence_url: url, license_name: nombre || undefined });
          setUrl("");
          setNombre("");
        }}
      >
        {t("ingestaUi.fuente.registrar")}
      </Button>
    </div>
  );
}

/** Los cuatro ejes de la licencia y de dónde salen. Punto de lectura del CSV, no de edición:
 *  el dueño de estos flags es `catalogs/phase1_spain_sources.csv` vía `catalog-load`. */
function ClasificacionLicencia({
  flags, clase, evidenciaId, texto,
}: { flags: FlagsLicencia; clase: string; evidenciaId: number | null; texto: string }) {
  const t = useT();
  const locale = useLocale();
  if (flags.clasificacion === null) {
    return (
      <p className="text-xs text-fg-muted">
        <Marcado texto={t("ingestaUi.fuente.sinClasificarTexto")} />
      </p>
    );
  }
  const eje = (nombre: string, v: boolean | null) => (
    <span className="inline-flex items-center gap-1">
      <Badge tono={v === true ? "ok" : v === false ? "error" : "aviso"}>
        {v === true ? t("ingestaUi.valor.si") : v === false ? t("ingestaUi.valor.no") : t("ingestaUi.fuente.noConsta")}
      </Badge>
      <span className="text-fg-muted">{nombre}</span>
    </span>
  );
  return (
    <div className="flex flex-col gap-1.5 text-xs" title={describirLicencia(flags, texto, locale)}>
      <div className="flex flex-wrap gap-3">
        {eje(t("ingestaUi.fuente.ejeRedistribuible"), flags.redistribuible)}
        {eje(t("ingestaUi.fuente.ejeDerivable"), flags.derivable)}
        {eje(t("ingestaUi.fuente.ejeComercial"), flags.comercial)}
        {eje(t("ingestaUi.fuente.ejeCopyleft"), flags.copyleft)}
      </div>
      <p className="text-fg-subtle">
        <Marcado
          claseFuerte="text-fg"
          claseEnlace="text-accent hover:underline"
          texto={t(
            !licenciaConfirmada(flags)
              ? "ingestaUi.fuente.clasificacionPorConfirmar"
              : evidenciaId !== null
                ? "ingestaUi.fuente.clasificacionRespaldada"
                : "ingestaUi.fuente.clasificacionSinEvidencia",
            { clasificacion: flags.clasificacion, id: evidenciaId ?? undefined, clase },
          )}
        />
      </p>
    </div>
  );
}
