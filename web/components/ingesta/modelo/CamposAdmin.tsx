"use client";

// ─────────────────────────────────────────────────────────────────────────────
// CRUD de Campos de un objeto.
//
// En un objeto **mapeado**, `clave`, `columna_fisica` y `tipo` salen
// deshabilitados y además los rechaza la API: el SQL generado se apoya en ellos
// y cambiarlos rompería las consultas sin que nadie se entere. La forma de
// cambiarlos es una migración y luego `meta-sync`.
//
// En un objeto **nativo** se puede todo: no hay tabla que romper, solo claves de
// un documento jsonb.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { Marcado } from "@/components/ingesta/Marcado";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import { useT } from "@/lib/i18n/navegacion";
import type { MetaCampo, MetaObjeto, TipoCampo } from "@/lib/ingesta/tipos";

const TIPOS: TipoCampo[] = [
  "texto", "texto_largo", "entero", "numero", "booleano", "fecha",
  "fecha_hora", "enum", "referencia", "json", "uuid",
];

const inputCls = "border border-border rounded px-1.5 py-1 bg-surface-1 text-fg text-xs";

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(mensajeDeError(j, r.status));
  return j;
}

export function CamposAdmin({ objetoClave }: { objetoClave: string }) {
  const t = useT();
  const qc = useQueryClient();
  const KEY = ["ingesta", "meta", "objeto", objetoClave];
  const [error, setError] = useState<string | null>(null);
  const inv = () => qc.invalidateQueries({ queryKey: KEY });

  const { data, isLoading } = useQuery<{ objeto: MetaObjeto; campos: MetaCampo[] }>({
    queryKey: KEY,
    queryFn: async () => {
      const r = await fetch(`/api/ingesta/meta/objetos/${objetoClave}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
  });

  const patchM = useMutation({
    mutationFn: (v: { id: number; cambios: Record<string, unknown> }) =>
      send(`/api/ingesta/meta/campos/${v.id}`, "PATCH", v.cambios),
    onSuccess: () => {
      setError(null);
      inv();
    },
    onError: (e: Error) => setError(e.message),
  });

  const crearM = useMutation({
    mutationFn: (c: Record<string, unknown>) =>
      send(`/api/ingesta/meta/objetos/${objetoClave}/campos`, "POST", c),
    onSuccess: () => {
      setError(null);
      inv();
    },
    onError: (e: Error) => setError(e.message),
  });

  if (isLoading || !data) return <Spinner />;
  const { objeto, campos } = data;
  const mapeado = objeto.clase === "mapeado";

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <div className="text-sm text-danger bg-danger/10 rounded px-3 py-2 flex justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-fg-subtle hover:text-fg">
            ×
          </button>
        </div>
      )}

      {mapeado ? (
        <p className="text-xs text-fg-muted bg-surface-2 rounded px-3 py-2">
          <Lock className="inline h-3 w-3 mr-1 text-fg-subtle" />
          <Marcado texto={t("ingestaUi.campos.mapeado", { tabla: `${objeto.esquema_fisico}.${objeto.tabla_fisica}` })} />
        </p>
      ) : (
        <NuevoCampo onCrear={(c) => crearM.mutate(c)} />
      )}

      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="text-left text-fg-subtle border-b border-border">
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.campos.clave")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.campos.etiqueta")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.campos.tipo")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.campos.obligatorio")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.campos.soloLectura")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.campos.enListado")}</th>
            <th className="px-2 py-1.5 font-medium" title={t("ingestaUi.campos.publicoAyuda")}>{t("ingestaUi.campos.publico")}</th>
            <th className="px-2 py-1.5 font-medium text-right">{t("ingestaUi.campos.orden")}</th>
          </tr>
        </thead>
        <tbody>
          {campos.map((c) => (
            <FilaCampo
              key={c.id}
              c={c}
              mapeado={mapeado}
              busy={patchM.isPending}
              onCambio={(cambios) => patchM.mutate({ id: c.id, cambios })}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FilaCampo({
  c,
  mapeado,
  busy,
  onCambio,
}: {
  c: MetaCampo;
  mapeado: boolean;
  busy: boolean;
  onCambio: (cambios: Record<string, unknown>) => void;
}) {
  const t = useT();
  const [label, setLabel] = useState(c.label);
  const dirty = label !== c.label;

  return (
    <tr className={`border-b border-border/60 ${c.activo ? "" : "opacity-50"}`}>
      <td className="px-2 py-1 font-mono text-fg-muted">
        {c.clave}
        {!c.activo && (
          <Badge tono="apagado" className="ml-1" title={t("ingestaUi.campos.inactivoAyuda")}>
            {t("ingestaUi.campos.inactivo")}
          </Badge>
        )}
      </td>
      <td className="px-2 py-1">
        <input className={`${inputCls} w-full`} value={label} onChange={(e) => setLabel(e.target.value)} />
        {dirty && (
          <Button size="sm" variant="primary" className="ml-1" disabled={busy}
                  onClick={() => onCambio({ label })}>
            ✓
          </Button>
        )}
      </td>
      <td className="px-2 py-1">
        {/* En un mapeado el tipo lo dicta la columna real: cambiarlo aquí haría
            que el formulario validara contra algo que la BD no acepta. */}
        <span className="text-fg-muted" title={mapeado ? t("ingestaUi.campos.tipoMapeado") : undefined}>
          {t(`ingestaUi.tipoCampo.${c.tipo}`)}
          {mapeado && <Lock className="inline h-2.5 w-2.5 ml-1 text-fg-subtle" />}
        </span>
      </td>
      <td className="px-2 py-1">
        <input type="checkbox" checked={c.requerido} disabled={busy || mapeado}
               title={mapeado ? t("ingestaUi.campos.requeridoMapeado") : undefined}
               onChange={(e) => onCambio({ requerido: e.target.checked })} />
      </td>
      <td className="px-2 py-1">
        <input type="checkbox" checked={c.solo_lectura} disabled={busy}
               onChange={(e) => onCambio({ solo_lectura: e.target.checked })} />
      </td>
      <td className="px-2 py-1">
        <input type="checkbox" checked={c.en_listado} disabled={busy}
               onChange={(e) => onCambio({ en_listado: e.target.checked })} />
      </td>
      <td className="px-2 py-1">
        <input type="checkbox" checked={c.publico} disabled={busy}
               aria-label={t("ingestaUi.campos.publico")} title={t("ingestaUi.campos.publicoAyuda")}
               onChange={(e) => onCambio({ publico: e.target.checked })} />
      </td>
      <td className="px-2 py-1 text-right">
        <input type="number" className={`${inputCls} w-16 text-right`} defaultValue={c.orden}
               disabled={busy}
               onBlur={(e) => {
                 const n = Number(e.target.value);
                 if (n !== c.orden) onCambio({ orden: n });
               }} />
      </td>
    </tr>
  );
}

function NuevoCampo({ onCrear }: { onCrear: (c: Record<string, unknown>) => void }) {
  const t = useT();
  const [clave, setClave] = useState("");
  const [label, setLabel] = useState("");
  const [tipo, setTipo] = useState<TipoCampo>("texto");
  const valido = /^[a-z_][a-z0-9_]*$/.test(clave) && label.trim();

  return (
    <div className="flex items-end gap-2 flex-wrap border border-dashed border-border rounded p-2">
      <label className="flex flex-col gap-0.5 text-xs text-fg-subtle">
        {t("ingestaUi.campos.clave")}
        <input className={`${inputCls} w-40`} value={clave}
               onChange={(e) => setClave(e.target.value.toLowerCase())} placeholder={t("ingestaUi.campos.claveEjemplo")} />
      </label>
      <label className="flex flex-col gap-0.5 text-xs text-fg-subtle flex-1 min-w-32">
        {t("ingestaUi.campos.etiqueta")}
        <input className={inputCls} value={label} onChange={(e) => setLabel(e.target.value)} />
      </label>
      <label className="flex flex-col gap-0.5 text-xs text-fg-subtle">
        {t("ingestaUi.campos.tipo")}
        <select className={inputCls} value={tipo}
                onChange={(e) => setTipo(e.target.value as TipoCampo)}>
          {TIPOS.map((x) => (
            <option key={x} value={x}>{t(`ingestaUi.tipoCampo.${x}`)}</option>
          ))}
        </select>
      </label>
      <Button size="sm" variant="primary" disabled={!valido}
              onClick={() => {
                onCrear({ clave, label: label.trim(), tipo });
                setClave("");
                setLabel("");
              }}>
        {t("ingestaUi.comun.anadir")}
      </Button>
    </div>
  );
}
