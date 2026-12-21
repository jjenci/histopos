"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Relaciones de una entidad, en ambos sentidos.
//
// La acción por defecto es **cerrar**, no borrar: la relación existió y sigue
// siendo cierto que existió. Sin eso no se podría responder a "¿a qué provincia
// pertenecía este municipio en 2015?", que es exactamente para lo que
// `relationships` tiene `valid_from`/`valid_to`. Borrar de verdad está, pero
// detrás de una confirmación que dice lo que destruye.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link2, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { Relacion, TipoRelacion } from "@/lib/ingesta/queries/relaciones";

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

export function PanelRelaciones({ entityId }: { entityId: string }) {
  const t = useT();
  const locale = useLocale();
  const qc = useQueryClient();
  const KEY = ["ingesta", "relaciones", entityId];
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const inv = () => qc.invalidateQueries({ queryKey: KEY });

  const { data: relaciones = [] } = useQuery<Relacion[]>({
    queryKey: KEY,
    queryFn: async () => {
      const r = await fetch(`/api/ingesta/relaciones?entity=${entityId}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
  });

  const { data: tipos = [] } = useQuery<TipoRelacion[]>({
    queryKey: ["ingesta", "meta", "relaciones"],
    queryFn: async () => {
      const r = await fetch("/api/ingesta/meta/relaciones");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
  });

  const cerrarM = useMutation({
    mutationFn: (id: string) => send(`/api/ingesta/relaciones/${id}`, "PATCH"),
    onSuccess: () => { setError(null); inv(); },
    onError: (e: Error) => setError(e.message),
  });
  const borrarM = useMutation({
    mutationFn: (id: string) => send(`/api/ingesta/relaciones/${id}`, "DELETE"),
    onSuccess: inv,
    onError: (e: Error) => setError(e.message),
  });

  async function pedirBorrado(id: string) {
    const ok = await confirm({
      title: t("ingestaUi.relaciones.borrarTitulo"),
      danger: true,
      confirmLabel: t("ingestaUi.relaciones.borrarConfirmar"),
      message: t("ingestaUi.relaciones.borrarMensaje"),
    });
    if (ok) borrarM.mutate(id);
  }
  const crearM = useMutation({
    mutationFn: (r: Record<string, unknown>) => send("/api/ingesta/relaciones", "POST", r),
    onSuccess: () => { setError(null); inv(); },
    onError: (e: Error) => setError(e.message),
  });

  const porTipo = new Map<string, Relacion[]>();
  for (const r of relaciones) {
    porTipo.set(r.rel_type, [...(porTipo.get(r.rel_type) ?? []), r]);
  }

  return (
    <div className="flex flex-col gap-2">
      {error && (
        <div className="text-xs text-danger bg-danger/10 rounded px-2 py-1.5">{error}</div>
      )}

      {relaciones.length === 0 ? (
        <EmptyState compact icon={Link2} title={t("ingestaUi.relaciones.vacio")} />
      ) : (
        [...porTipo.entries()].map(([tipo, lista]) => (
          <section key={tipo} className="flex flex-col gap-0.5">
            <h4 className="text-2xs uppercase tracking-wide text-fg-subtle">{tipo}</h4>
            {lista.map((r) => (
              <div key={r.id} className="flex items-center gap-1.5 text-xs">
                <span className="text-fg-subtle w-20 shrink-0 truncate">
                  {etiquetaCatalogo("meta_tipo_relacion", r.rel_type, r.saliente ? "label" : "label_inversa", r.label, locale)}
                </span>
                <span className="text-fg truncate flex-1" title={r.otro_id}>
                  {r.otro_nombre ?? r.otro_id.slice(0, 8)}
                </span>
                <Badge tono="apagado">{r.otro_tipo}</Badge>
                <span className="text-fg-subtle num whitespace-nowrap">
                  {r.valid_from}
                  {r.valid_to ? ` → ${r.valid_to}` : ""}
                </span>
                {r.valid_to === null ? (
                  <button
                    type="button"
                    className="text-fg-subtle hover:text-warning cursor-pointer"
                    title={t("ingestaUi.relaciones.cerrarAyuda")}
                    disabled={cerrarM.isPending}
                    onClick={() => cerrarM.mutate(r.id)}
                  >
                    {t("ingestaUi.relaciones.cerrar")}
                  </button>
                ) : (
                  <Badge tono="apagado">{t("ingestaUi.relaciones.cerrada")}</Badge>
                )}
                <button
                  type="button"
                  className="text-fg-subtle hover:text-danger cursor-pointer"
                  title={t("ingestaUi.relaciones.borrarAyuda")}
                  onClick={() => pedirBorrado(r.id)}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </section>
        ))
      )}

      <NuevaRelacion
        entityId={entityId}
        tipos={tipos.filter((x) => x.activo)}
        disabled={crearM.isPending}
        onCrear={(r) => crearM.mutate(r)}
      />

      {dialog}
    </div>
  );
}

function NuevaRelacion({
  entityId,
  tipos,
  disabled,
  onCrear,
}: {
  entityId: string;
  tipos: TipoRelacion[];
  disabled: boolean;
  onCrear: (r: Record<string, unknown>) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const [tipo, setTipo] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [destino, setDestino] = useState<{ entity_id: string; nombre: string } | null>(null);

  const { data: candidatos = [] } = useQuery({
    queryKey: ["ingesta", "relaciones", "buscar", busqueda],
    queryFn: async () => {
      const r = await fetch(`/api/ingesta/relaciones?q=${encodeURIComponent(busqueda)}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<{ entity_id: string; nombre: string; tipo: string }[]>;
    },
    enabled: busqueda.length >= 2,
  });

  return (
    <div className="flex flex-col gap-1 border border-dashed border-border rounded p-2 mt-1">
      <div className="flex items-end gap-1.5 flex-wrap">
        <select className={inputCls} value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">{t("ingestaUi.relaciones.eligeTipo")}</option>
          {tipos.map((x) => (
            <option key={x.clave} value={x.clave}>
              {etiquetaCatalogo("meta_tipo_relacion", x.clave, "label", x.label, locale)} ({x.cardinalidad})
            </option>
          ))}
        </select>
        <input
          className={`${inputCls} flex-1 min-w-32`}
          value={destino ? destino.nombre : busqueda}
          placeholder={t("ingestaUi.relaciones.buscar")}
          onChange={(e) => {
            setDestino(null);
            setBusqueda(e.target.value);
          }}
        />
        <Button
          size="sm"
          variant="primary"
          disabled={!tipo || !destino || disabled}
          onClick={() => {
            onCrear({ from_entity_id: entityId, to_entity_id: destino!.entity_id, rel_type: tipo });
            setDestino(null);
            setBusqueda("");
            setTipo("");
          }}
        >
          {t("ingestaUi.relaciones.relacionar")}
        </Button>
      </div>

      {!destino && candidatos.length > 0 && (
        <ul className="max-h-32 overflow-auto text-xs">
          {candidatos.map((c) => (
            <li key={c.entity_id}>
              <button
                type="button"
                className="w-full text-left px-1 py-0.5 hover:bg-surface-2 rounded cursor-pointer"
                onClick={() => setDestino(c)}
              >
                <span className="text-fg">{c.nombre}</span>{" "}
                <span className="text-fg-subtle">· {c.tipo}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
