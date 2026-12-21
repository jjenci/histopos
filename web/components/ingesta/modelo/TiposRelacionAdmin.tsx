"use client";

// ─────────────────────────────────────────────────────────────────────────────
// CRUD del catálogo de tipos de relación.
//
// Antes, `relationships.rel_type` era texto libre: cualquiera podía escribir
// "belongs_to", "pertenece" o "belogs_to" y nada lo impedía. Este catálogo les
// da nombre, sentido inverso y cardinalidad — que es lo que permite a la API
// rechazar una segunda relación `n-1` abierta desde el mismo origen.
//
// La `clave` no se edita: es el `rel_type` que ya llevan escrito las aristas
// existentes, y cambiarla las dejaría huérfanas del catálogo.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { formatearNumero } from "@/lib/i18n/formato";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { TipoRelacion } from "@/lib/ingesta/queries/relaciones";

const KEY = ["ingesta", "meta", "relaciones"];
const inputCls = "border border-border rounded px-1.5 py-1 bg-surface-1 text-fg text-xs";
const CARDINALIDADES = ["1-1", "1-n", "n-1", "n-n"] as const;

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

export function TiposRelacionAdmin() {
  const t = useT();
  const locale = useLocale();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const inv = () => qc.invalidateQueries({ queryKey: KEY });

  const { data: tipos = [], isLoading } = useQuery<TipoRelacion[]>({
    queryKey: KEY,
    queryFn: async () => {
      const r = await fetch("/api/ingesta/meta/relaciones");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
  });

  const patchM = useMutation({
    mutationFn: (v: { id: number; cambios: Record<string, unknown> }) =>
      send(`/api/ingesta/meta/relaciones/${v.id}`, "PATCH", v.cambios),
    onSuccess: () => { setError(null); inv(); },
    onError: (e: Error) => setError(e.message),
  });

  const crearM = useMutation({
    mutationFn: (tipo: Record<string, unknown>) => send("/api/ingesta/meta/relaciones", "POST", tipo),
    onSuccess: () => { setError(null); inv(); },
    onError: (e: Error) => setError(e.message),
  });

  if (isLoading) return <Spinner />;

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <div className="text-sm text-danger bg-danger/10 rounded px-3 py-2 flex justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-fg-subtle hover:text-fg">×</button>
        </div>
      )}

      <NuevoTipo onCrear={(tipo) => crearM.mutate(tipo)} />

      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="text-left text-fg-subtle border-b border-border">
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.campos.clave")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.tiposRelacion.directo")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.tiposRelacion.inverso")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.tiposRelacion.cardinalidad")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.tiposRelacion.temporal")}</th>
            <th className="px-2 py-1.5 font-medium text-right">{t("ingestaUi.tiposRelacion.aristas")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.tiposRelacion.activo")}</th>
          </tr>
        </thead>
        <tbody>
          {tipos.map((tr) => (
            <tr key={tr.id} className={`border-b border-border/60 ${tr.activo ? "" : "opacity-60"}`}>
              <td className="px-2 py-1 font-mono text-fg-muted">{tr.clave}</td>
              <td className="px-2 py-1 text-fg">{etiquetaCatalogo("meta_tipo_relacion", tr.clave, "label", tr.label, locale)}</td>
              <td className="px-2 py-1 text-fg-muted">
                {etiquetaCatalogo("meta_tipo_relacion", tr.clave, "label_inversa", tr.label_inversa, locale)}
              </td>
              <td className="px-2 py-1">
                <select
                  className={inputCls}
                  value={tr.cardinalidad}
                  disabled={patchM.isPending}
                  onChange={(e) => patchM.mutate({ id: tr.id, cambios: { cardinalidad: e.target.value } })}
                >
                  {CARDINALIDADES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </td>
              <td className="px-2 py-1 text-fg-subtle">{t(tr.temporal ? "ingestaUi.valor.si" : "ingestaUi.valor.no")}</td>
              <td className="px-2 py-1 text-right num text-fg-muted">
                {tr.n_aristas ? formatearNumero(tr.n_aristas, undefined, locale) : "—"}
              </td>
              <td className="px-2 py-1">
                <input
                  type="checkbox"
                  checked={tr.activo}
                  disabled={patchM.isPending}
                  title={
                    tr.n_aristas
                      ? t("ingestaUi.tiposRelacion.desactivarAyuda", { n: tr.n_aristas })
                      : undefined
                  }
                  onChange={(e) => patchM.mutate({ id: tr.id, cambios: { activo: e.target.checked } })}
                />
                {!tr.activo && tr.n_aristas ? (
                  <Badge tono="aviso" className="ml-1">{t("ingestaUi.tiposRelacion.conDatos")}</Badge>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NuevoTipo({ onCrear }: { onCrear: (t: Record<string, unknown>) => void }) {
  const t = useT();
  const [clave, setClave] = useState("");
  const [label, setLabel] = useState("");
  const [inversa, setInversa] = useState("");
  const [card, setCard] = useState<string>("n-1");
  const valido = /^[a-z][a-z0-9_]*$/.test(clave) && label.trim() && inversa.trim();

  return (
    <div className="flex items-end gap-2 flex-wrap border border-dashed border-border rounded p-2">
      <label className="flex flex-col gap-0.5 text-xs text-fg-subtle">
        {t("ingestaUi.campos.clave")}
        <input className={`${inputCls} w-36`} value={clave}
               onChange={(e) => setClave(e.target.value.toLowerCase())} placeholder={t("ingestaUi.tiposRelacion.claveEjemplo")} />
      </label>
      <label className="flex flex-col gap-0.5 text-xs text-fg-subtle">
        {t("ingestaUi.tiposRelacion.directo")}
        <input className={`${inputCls} w-32`} value={label}
               onChange={(e) => setLabel(e.target.value)} placeholder={t("ingestaUi.tiposRelacion.directoEjemplo")} />
      </label>
      <label className="flex flex-col gap-0.5 text-xs text-fg-subtle">
        {t("ingestaUi.tiposRelacion.inverso")}
        <input className={`${inputCls} w-32`} value={inversa}
               onChange={(e) => setInversa(e.target.value)} placeholder={t("ingestaUi.tiposRelacion.inversoEjemplo")} />
      </label>
      <label className="flex flex-col gap-0.5 text-xs text-fg-subtle">
        {t("ingestaUi.tiposRelacion.cardinalidad")}
        <select className={inputCls} value={card} onChange={(e) => setCard(e.target.value)}>
          {CARDINALIDADES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </label>
      <Button size="sm" variant="primary" disabled={!valido}
              onClick={() => {
                onCrear({ clave, label: label.trim(), label_inversa: inversa.trim(), cardinalidad: card });
                setClave(""); setLabel(""); setInversa("");
              }}>
        {t("ingestaUi.comun.anadir")}
      </Button>
    </div>
  );
}
