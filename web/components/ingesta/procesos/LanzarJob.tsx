"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Diálogo de lanzamiento. El formulario se pinta desde `ops.comando.params`, no
// desde una lista en el cliente: así añadir un comando es una migración y una
// entrada en la lista blanca del worker, sin tocar la UI.
//
// El aviso de "esto escribe en la BD" no es decorativo: `ingest-all-congreso`
// puede estar ocho horas cargando millones de filas, y conviene que quien lo
// pulsa lo sepa antes y no después.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Play, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { Marcado } from "@/components/ingesta/Marcado";
import type { ComandoCatalogo, ParamCatalogo } from "@/lib/ingesta/queries/jobs";

type Valores = Record<string, string | number | boolean>;

/**
 * Lo que se encola es lo que el formulario ENSEÑA: los defectos que se ven en pantalla
 * van como argumentos (antes no se mandaban, y qué se ejecutaba quedaba a lo que el
 * worker supusiera), y un campo vaciado no se manda.
 */
export function conDefectos(params: ParamCatalogo[], valores: Valores): Valores {
  const out: Valores = {};
  for (const p of params) {
    const v = valores[p.nombre] ?? (p.default as Valores[string] | null | undefined);
    if (v !== undefined && v !== null && v !== "") out[p.nombre] = v;
  }
  return out;
}

async function getCatalogo() {
  const r = await fetch("/api/ingesta/comandos");
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<{ comandos: ComandoCatalogo[]; fuentes: string[] }>;
}

const inputCls =
  "border border-border rounded px-1.5 py-1 bg-surface-1 text-fg text-sm min-w-0";

export function LanzarJob({
  abierto,
  comandoInicial,
  argsIniciales,
  onCerrar,
  onLanzar,
  enviando,
  error,
}: {
  abierto: boolean;
  comandoInicial?: string;
  argsIniciales?: Valores;
  onCerrar: () => void;
  onLanzar: (comando: string, args: Valores) => void;
  enviando: boolean;
  error: string | null;
}) {
  const t = useT();
  const locale = useLocale();
  const { data } = useQuery({ queryKey: ["ingesta", "comandos"], queryFn: getCatalogo });
  const [clave, setClave] = useState(comandoInicial ?? "");
  const [valores, setValores] = useState<Valores>(argsIniciales ?? {});

  const comando = useMemo(
    () => data?.comandos.find((c) => c.clave === clave),
    [data, clave],
  );

  const faltan = (comando?.params ?? []).filter(
    (p) => p.requerido && (valores[p.nombre] === undefined || valores[p.nombre] === ""),
  );

  // Escape cierra, como la ✕: el diálogo no atrapa el foco, así que se escucha en la ventana.
  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [abierto, onCerrar]);

  if (!abierto) return null;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-(--velo) p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t("ingestaUi.lanzar.titulo")}
    >
      <div className="w-full max-w-lg rounded-lg border border-border bg-surface-1 shadow-xl">
        <header className="flex items-center gap-2 border-b border-border px-4 py-2.5">
          <h2 className="text-sm font-semibold text-fg">{t("ingestaUi.lanzar.titulo")}</h2>
          <button
            type="button"
            onClick={onCerrar}
            className="ml-auto text-fg-subtle hover:text-fg cursor-pointer"
            aria-label={t("ingestaUi.comun.cerrar")}
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex flex-col gap-3 p-4">
          <label className="flex flex-col gap-1 text-xs text-fg-subtle">
            {t("ingestaUi.lanzar.comando")}
            <select
              className={inputCls}
              value={clave}
              onChange={(e) => {
                setClave(e.target.value);
                setValores({});
              }}
            >
              <option value="">{t("ingestaUi.lanzar.elige")}</option>
              {data?.comandos.map((c) => (
                <option key={c.clave} value={c.clave}>
                  {etiquetaCatalogo("comando", c.clave, "label", c.label, locale)}
                </option>
              ))}
            </select>
          </label>

          {comando && (
            <>
              <p className="text-xs text-fg-muted">
                {etiquetaCatalogo("comando", comando.clave, "descripcion", comando.descripcion ?? "", locale)}
              </p>
              {comando.escribe && (
                <Badge tono="aviso" title={t("ingestaUi.lanzar.escribeAyuda")}>
                  {t("ingestaUi.lanzar.escribe")}
                </Badge>
              )}

              {comando.params.map((p) => (
                <CampoParam
                  key={p.nombre}
                  comando={comando.clave}
                  param={p}
                  fuentes={data?.fuentes ?? []}
                  valor={valores[p.nombre]}
                  onChange={(v) => setValores((prev) => ({ ...prev, [p.nombre]: v }))}
                />
              ))}
            </>
          )}

          {error && (
            <div className="text-xs text-danger bg-danger/10 rounded px-2 py-1.5">{error}</div>
          )}
        </div>

        <footer className="flex items-center gap-2 border-t border-border px-4 py-2.5">
          <span className="text-2xs text-fg-subtle">
            <Marcado texto={t("ingestaUi.lanzar.pie")} />
          </span>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={onCerrar}>
            {t("ingestaUi.comun.cancelar")}
          </Button>
          <Button
            variant="primary"
            size="sm"
            // Encolando no es un «no se puede»: el rótulo ya lo dice y el botón vuelve solo.
            disabled={enviando}
            motivoDeshabilitado={
              !comando
                ? t("ingesta.lanzar.motivo.sinComando")
                : faltan.length > 0
                  ? t("ingesta.lanzar.motivo.faltan", {
                      count: faltan.length,
                      campos: faltan.map((p) => p.nombre).join(", "),
                    })
                  : undefined
            }
            onClick={() => comando && onLanzar(comando.clave, conDefectos(comando.params, valores))}
          >
            <Play className="h-3 w-3 fill-current" />
            {enviando ? t("ingestaUi.lanzar.encolando") : t("ingestaUi.lanzar.encolar")}
          </Button>
        </footer>
      </div>
    </div>
  );
}

function CampoParam({
  param,
  fuentes,
  valor,
  onChange,
  comando,
}: {
  comando: string;
  param: ParamCatalogo;
  fuentes: string[];
  valor: string | number | boolean | undefined;
  onChange: (v: string | number | boolean) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const etiqueta = (
    <>
      {param.nombre}
      {param.requerido && <span className="text-danger"> *</span>}
      {param.ayuda && (
        <span className="text-fg-subtle">
          {" — "}
          {etiquetaCatalogo("comando_param", `${comando}/${param.nombre}`, "ayuda", param.ayuda, locale)}
        </span>
      )}
    </>
  );

  if (param.tipo === "bool") {
    return (
      <label className="flex items-center gap-2 text-xs text-fg-subtle">
        <input
          type="checkbox"
          checked={Boolean(valor ?? param.default ?? false)}
          onChange={(e) => onChange(e.target.checked)}
        />
        {etiqueta}
      </label>
    );
  }

  if (param.tipo === "enum_fuente") {
    return (
      <label className="flex flex-col gap-1 text-xs text-fg-subtle">
        {etiqueta}
        <select
          className={inputCls}
          value={String(valor ?? "")}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{t("ingestaUi.lanzar.elige")}</option>
          {/* Solo fuentes con adaptador: ofrecer las otras sería ofrecer un
              botón que el worker rechaza. */}
          {fuentes.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <label className="flex flex-col gap-1 text-xs text-fg-subtle">
      {etiqueta}
      <input
        className={inputCls}
        type={param.tipo === "int" ? "number" : "text"}
        value={String(valor ?? param.default ?? "")}
        onChange={(e) =>
          // Vacío es «sin valor», no 0: `Number("")` colaba un 0 como año válido.
          onChange(
            param.tipo === "int" && e.target.value !== "" ? Number(e.target.value) : e.target.value,
          )
        }
      />
    </label>
  );
}
