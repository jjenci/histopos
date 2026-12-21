"use client";

// ─────────────────────────────────────────────────────────────────────────────
// CRUD de Objetos.
//
// La regla que ordena esta pantalla: desde aquí solo se **crean** objetos
// nativos. Un objeto mapeado describe una tabla que ya existe, y darlo de alta
// desde el navegador significaría apuntar el constructor de consultas a una
// tabla arbitraria — quien decide qué tablas hay es el repo de migraciones. De
// los mapeados se edita la presentación y el gobierno, nunca la tabla.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { Link, useLocale, useT } from "@/lib/i18n/navegacion";
import { Marcado } from "@/components/ingesta/Marcado";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { compacto } from "@/lib/ingesta/estado";
import { ESQUEMAS_ESCRIBIBLES } from "@/lib/ingesta/metamodelo";
import type { MetaObjeto } from "@/lib/ingesta/tipos";

const KEY = ["ingesta", "meta", "objetos"];
const inputCls = "border border-border rounded px-1.5 py-1 bg-surface-1 text-fg text-sm";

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

export function ObjetosAdmin() {
  const t = useT();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const inv = () => qc.invalidateQueries({ queryKey: KEY });

  const { data: objetos = [], isLoading } = useQuery<MetaObjeto[]>({
    queryKey: KEY,
    queryFn: async () => {
      const r = await fetch("/api/ingesta/meta/objetos");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
  });

  const patchM = useMutation({
    mutationFn: (v: { clave: string; cambios: Record<string, unknown> }) =>
      send(`/api/ingesta/meta/objetos/${v.clave}`, "PATCH", v.cambios),
    onSuccess: () => {
      setError(null);
      inv();
    },
    onError: (e: Error) => setError(e.message),
  });

  const crearM = useMutation({
    mutationFn: (o: Record<string, string>) => send("/api/ingesta/meta/objetos", "POST", o),
    onSuccess: () => {
      setError(null);
      inv();
    },
    onError: (e: Error) => setError(e.message),
  });

  if (isLoading) return <Spinner />;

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

      <NuevoObjeto onCrear={(o) => crearM.mutate(o)} />

      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="text-left text-fg-subtle border-b border-border">
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.objetos.objeto")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.objetos.tabla")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.objetos.gestiona")}</th>
            <th className="px-2 py-1.5 font-medium text-right">{t("ingestaUi.objetos.campos")}</th>
            <th className="px-2 py-1.5 font-medium text-right">{t("ingestaUi.objetos.filas")}</th>
            <th className="px-2 py-1.5 font-medium">{t("ingestaUi.objetos.escribible")}</th>
          </tr>
        </thead>
        <tbody>
          {objetos.map((o) => (
            <Fila
              key={o.clave}
              o={o}
              busy={patchM.isPending}
              onCambio={(cambios) => patchM.mutate({ clave: o.clave, cambios })}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Fila({
  o,
  busy,
  onCambio,
}: {
  o: MetaObjeto;
  busy: boolean;
  onCambio: (cambios: Record<string, unknown>) => void;
}) {
  const t = useT();
  const locale = useLocale();
  // El cuadro edita el original: lo traducido solo se pinta.
  const [draft, setDraft] = useState(o.label_plur);
  const dirty = draft !== o.label_plur;

  // `raw` y `staging` no admiten escritura ni marcando el toggle: la barrera
  // vive en `esEditable`, no en este flag. Se muestra deshabilitado para no
  // ofrecer un botón que no haría nada.
  const puedeEscribirse =
    o.clase === "nativo" ||
    (o.esquema_fisico !== null && ESQUEMAS_ESCRIBIBLES.has(o.esquema_fisico));

  return (
    <tr className="border-b border-border/60">
      <td className="px-2 py-1">
        <Link href={`/ingesta/modelo/${o.clave}`} className="text-fg hover:underline">
          {etiquetaCatalogo("meta_objeto", o.clave, "label_sing", o.label_sing, locale)}
        </Link>
        <div className="text-fg-subtle font-mono text-2xs">{o.clave}</div>
      </td>
      <td className="px-2 py-1 font-mono text-fg-subtle">
        {o.clase === "nativo" ? (
          <Badge tono="acento">{t("ingestaUi.objetos.nativo")}</Badge>
        ) : (
          `${o.esquema_fisico}.${o.tabla_fisica}`
        )}
      </td>
      <td className="px-2 py-1 text-fg-muted">{t(`ingestaUi.objetos.gestor.${o.gestionado_por}`)}</td>
      <td className="px-2 py-1 text-right num text-fg-muted">{o.n_campos ?? "—"}</td>
      <td className="px-2 py-1 text-right num text-fg-subtle">
        {o.filas_estimadas === null ? t("ingestaUi.objetos.sinEstimar") : `~${compacto(o.filas_estimadas, locale)}`}
      </td>
      <td className="px-2 py-1">
        <label
          className="flex items-center gap-1.5"
          title={
            !puedeEscribirse
              ? t("ingestaUi.objetos.noEscribible")
              : o.gestionado_por === "ingesta"
                ? t("ingestaUi.objetos.pisaIngesta")
                : undefined
          }
        >
          <input
            type="checkbox"
            checked={o.editable}
            disabled={busy || !puedeEscribirse}
            onChange={(e) => onCambio({ editable: e.target.checked })}
          />
          {o.editable && o.gestionado_por === "ingesta" && (
            <AlertTriangle className="h-3 w-3 text-warning" />
          )}
        </label>
      </td>
      <td className="px-2 py-1 text-right">
        <input
          className={`${inputCls} w-40`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        {dirty && (
          <Button
            size="sm"
            variant="primary"
            className="ml-1"
            disabled={busy}
            onClick={() => onCambio({ label_plur: draft })}
          >
            {t("ingestaUi.comun.guardar")}
          </Button>
        )}
      </td>
    </tr>
  );
}

function NuevoObjeto({ onCrear }: { onCrear: (o: Record<string, string>) => void }) {
  const t = useT();
  const [clave, setClave] = useState("");
  const [sing, setSing] = useState("");
  const [plur, setPlur] = useState("");
  const valido = /^[a-z][a-z0-9_]*$/.test(clave) && sing.trim() && plur.trim();

  return (
    <div className="flex items-end gap-2 flex-wrap border border-dashed border-border rounded p-2">
      <div className="text-xs text-fg-subtle w-full">
        <Marcado texto={t("ingestaUi.objetos.nuevo")} />
      </div>
      <label className="flex flex-col gap-0.5 text-xs text-fg-subtle">
        {t("ingestaUi.campos.clave")}
        <input
          className={`${inputCls} w-40`}
          value={clave}
          onChange={(e) => setClave(e.target.value.toLowerCase())}
          placeholder={t("ingestaUi.objetos.claveEjemplo")}
        />
      </label>
      <label className="flex flex-col gap-0.5 text-xs text-fg-subtle">
        {t("ingestaUi.objetos.singular")}
        <input className={`${inputCls} w-40`} value={sing} onChange={(e) => setSing(e.target.value)} />
      </label>
      <label className="flex flex-col gap-0.5 text-xs text-fg-subtle">
        {t("ingestaUi.objetos.plural")}
        <input className={`${inputCls} w-40`} value={plur} onChange={(e) => setPlur(e.target.value)} />
      </label>
      <Button
        size="sm"
        variant="primary"
        disabled={!valido}
        onClick={() => {
          onCrear({ clave, label_sing: sing.trim(), label_plur: plur.trim() });
          setClave("");
          setSing("");
          setPlur("");
        }}
      >
        {t("ingestaUi.comun.anadir")}
      </Button>
    </div>
  );
}
