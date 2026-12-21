"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Formulario generado desde `meta.campo`.
//
// Valida con **la misma** `objetoAZod` que usa la ruta de API. No es una
// duplicación con suerte: es literalmente la misma función pura, importada por
// los dos lados, así que es imposible que el formulario acepte algo que la API
// rechace o al revés. El cliente da feedback inmediato; la API sigue siendo la
// autoridad.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { Locale } from "@/lib/i18n";
import { formatearNumero } from "@/lib/i18n/formato";
import { etiquetaCatalogo, textoCampo } from "@/lib/i18n/catalogo";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { objetoAZod, esEditable, parsearValor, esErrorParseo } from "@/lib/ingesta/metamodelo";
import type { MetaCampo, MetaObjeto } from "@/lib/ingesta/tipos";

const inputCls = "border border-border rounded px-1.5 py-1 bg-surface-1 text-fg text-sm w-full";

/**
 * El texto inicial de un campo. Un número, con los separadores del idioma: `parsearValor` lo lee
 * con ellos (`1.234` son 1234 en español y 1,234 en inglés), y el `String()` de JS no los lleva.
 */
function textoInicial(c: MetaCampo, v: unknown, locale: Locale): string {
  if (v == null) return "";
  if ((c.tipo === "entero" || c.tipo === "numero") && Number.isFinite(Number(v))) {
    return formatearNumero(Number(v), { useGrouping: false, maximumFractionDigits: 20 }, locale);
  }
  return String(v);
}

export function FormularioRegistro({
  objeto,
  campos,
  inicial = {},
  enviando,
  onGuardar,
  onCancelar,
}: {
  objeto: MetaObjeto;
  campos: MetaCampo[];
  inicial?: Record<string, unknown>;
  enviando: boolean;
  onGuardar: (datos: Record<string, unknown>, claveNatural?: string) => void;
  onCancelar?: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const editables = campos.filter((c) => c.activo && esEditable(objeto, c));
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      editables.map((c) => [c.clave, textoInicial(c, inicial[c.clave], locale)]),
    ),
  );
  const [claveNatural, setClaveNatural] = useState(String(inicial.clave_natural ?? ""));
  const [errores, setErrores] = useState<Record<string, string>>({});

  if (editables.length === 0) {
    return (
      <p className="text-xs text-fg-muted">
        {t("ingestaUi.formulario.sinCampos")}
      </p>
    );
  }

  function enviar() {
    const datos: Record<string, unknown> = {};
    const errs: Record<string, string> = {};

    for (const c of editables) {
      const v = parsearValor(c, valores[c.clave] ?? "", locale);
      if (esErrorParseo(v)) errs[c.clave] = v.error;
      else if (v !== null || !c.requerido) datos[c.clave] = v;
    }

    // Segunda pasada con el zod del metamodelo: `parsearValor` traduce texto a
    // valor, y esto comprueba las reglas (rangos, patrones, enums) exactamente
    // como lo hará la API.
    if (Object.keys(errs).length === 0) {
      const r = objetoAZod(objeto, campos, { locale }).safeParse(datos);
      if (!r.success) {
        for (const issue of r.error.issues) {
          errs[String(issue.path[0] ?? "")] = issue.message;
        }
      }
    }

    setErrores(errs);
    if (Object.keys(errs).length === 0) {
      onGuardar(datos, claveNatural || undefined);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {objeto.clase === "nativo" && (
        <label className="flex flex-col gap-0.5 text-xs text-fg-subtle">
          {t("ingestaUi.formulario.claveNatural")}
          <input
            className={inputCls}
            value={claveNatural}
            onChange={(e) => setClaveNatural(e.target.value)}
            placeholder={t("ingestaUi.formulario.claveNaturalEjemplo")}
          />
        </label>
      )}

      {editables.map((c) => (
        <label key={c.clave} className="flex flex-col gap-0.5 text-xs text-fg-subtle">
          <span>
            {textoCampo(objeto.clave, c, "label", locale)}
            {c.requerido && <span className="text-danger"> *</span>}
            {c.ayuda && <span className="text-fg-subtle"> — {textoCampo(objeto.clave, c, "ayuda", locale)}</span>}
          </span>

          {c.tipo === "booleano" ? (
            <input
              type="checkbox"
              checked={["true", "sí", "si", "1"].includes((valores[c.clave] ?? "").toLowerCase())}
              onChange={(e) => setValores((v) => ({ ...v, [c.clave]: String(e.target.checked) }))}
            />
          ) : c.tipo === "enum" ? (
            <select
              className={inputCls}
              value={valores[c.clave] ?? ""}
              onChange={(e) => setValores((v) => ({ ...v, [c.clave]: e.target.value }))}
            >
              <option value="">—</option>
              {(c.opciones.valores ?? []).map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.label
                    ? etiquetaCatalogo("meta_campo_opcion", `${objeto.clave}/${c.clave}/${o.valor}`, "label", o.label, locale)
                    : o.valor}
                </option>
              ))}
            </select>
          ) : c.tipo === "texto_largo" || c.tipo === "json" ? (
            <textarea
              className={`${inputCls} font-mono`}
              rows={3}
              value={valores[c.clave] ?? ""}
              onChange={(e) => setValores((v) => ({ ...v, [c.clave]: e.target.value }))}
            />
          ) : (
            <input
              className={inputCls}
              // Un número va en texto, no en `type="number"`: `parsearValor` espera los separadores
              // del idioma, y ese control entrega siempre `1.234` con punto decimal.
              type={c.tipo === "fecha" ? "date" : "text"}
              inputMode={c.tipo === "entero" || c.tipo === "numero" ? "decimal" : undefined}
              value={valores[c.clave] ?? ""}
              onChange={(e) => setValores((v) => ({ ...v, [c.clave]: e.target.value }))}
            />
          )}

          {errores[c.clave] && <span className="text-danger">{errores[c.clave]}</span>}
        </label>
      ))}

      <div className="flex gap-2 mt-1">
        <Button size="sm" variant="primary" disabled={enviando} onClick={enviar}>
          {enviando ? t("ingestaUi.comun.guardando") : t("ingestaUi.comun.guardar")}
        </Button>
        {onCancelar && (
          <Button size="sm" variant="ghost" onClick={onCancelar}>
            {t("ingestaUi.comun.cancelar")}
          </Button>
        )}
      </div>
    </div>
  );
}
