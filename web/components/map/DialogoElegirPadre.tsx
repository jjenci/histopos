"use client";

/* Mismo motivo que en `ConfirmDialog`: los setters de ref de @floating-ui son su API
   documentada para usarse durante el render. */
/* eslint-disable react-hooks/refs */

/**
 * La carcasa del diálogo «¿a qué unidad superior pertenece X?», sin saber qué pasa al
 * confirmar. Hoy la usa `useReasignacion` (mover una ubicación o una unidad virtual en el
 * escenario: solo toca el estado del workspace, nunca la base de datos).
 *
 * Aun así aquí NO hay mutaciones, ni store, ni textos de dominio: el título, la ayuda
 * (donde se dice honestamente lo que va a pasar), el hueco `extra` (la casilla de «solo
 * desde el año actual») y los rótulos del botón los pone quien lo usa, para que la carcasa
 * siga sirviendo a cualquier otro «elige una unidad».
 *
 * Con muchas opciones (países, municipios…) un `<select>` de 200 líneas es inservible,
 * así que por encima de `UMBRAL_FILTRO` aparece un campo de filtro por nombre. No hay un
 * combobox en el sistema de diseño y no merece una dependencia nueva para esto.
 */

import { useId, useMemo, useState, type ReactNode } from "react";
import { FloatingPortal, FloatingFocusManager, useFloating } from "@floating-ui/react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { useT } from "@/lib/i18n/navegacion";

/** Por encima de este número de opciones se ofrece filtrar por nombre. */
export const UMBRAL_FILTRO = 60;

export interface OpcionPadre {
  codigo: string;
  nombre: string;
  /** Unidad virtual del escenario: se rotula aparte para no confundirla con una real. */
  virtual?: boolean;
}

export interface DialogoElegirPadreProps {
  titulo: string;
  /** Qué va a pasar al confirmar, dicho con las palabras de quien lo usa. */
  ayuda: ReactNode;
  opciones: OpcionPadre[];
  /** Código elegido; `""` = nada elegido todavía. */
  valor: string;
  onChange: (codigo: string) => void;
  /** Hueco bajo la lista (casillas, fechas…). */
  extra?: ReactNode;
  onConfirmar: () => void;
  onCancelar: () => void;
  /** Hay una operación en curso: el botón se apaga y muestra `etiquetaOcupado`. */
  ocupado?: boolean;
  error?: string | null;
  etiquetaConfirmar?: string;
  etiquetaOcupado?: string;
  /** `aria-label` del selector (lo que se elige, dicho en una frase corta). */
  etiquetaSelector?: string;
}

/** Tildes y mayúsculas no cuentan al filtrar: «leon» tiene que encontrar «León». */
function normalizar(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export default function DialogoElegirPadre({
  titulo,
  ayuda,
  opciones,
  valor,
  onChange,
  extra,
  onConfirmar,
  onCancelar,
  ocupado = false,
  error = null,
  etiquetaConfirmar,
  etiquetaOcupado,
  etiquetaSelector,
}: DialogoElegirPadreProps) {
  const t = useT();
  const idTitulo = useId();
  const { refs, context } = useFloating({ open: true });
  const [filtro, setFiltro] = useState("");

  const conFiltro = opciones.length > UMBRAL_FILTRO;
  const q = normalizar(filtro.trim());
  const visibles = useMemo(() => {
    if (!conFiltro || !q) return opciones;
    // La opción ya elegida se queda aunque el filtro la esconda: si no, el `<select>`
    // controlado se quedaría con un valor sin `<option>` y pintaría «Elige…» con el
    // botón de confirmar encendido.
    return opciones.filter((o) => o.codigo === valor || normalizar(o.nombre).includes(q));
  }, [opciones, conFiltro, q, valor]);

  const reales = visibles.filter((o) => !o.virtual);
  const virtuales = visibles.filter((o) => o.virtual);
  const sinResultados = conFiltro && q !== "" && visibles.every((o) => o.codigo === valor);

  return (
    <FloatingPortal>
      <div
        className="fixed inset-0 z-[1100] flex items-center justify-center bg-(--velo) p-4"
        onClick={onCancelar}
      >
        <FloatingFocusManager context={context} modal initialFocus={0}>
          <div
            ref={refs.setFloating}
            role="dialog"
            aria-modal="true"
            aria-labelledby={idTitulo}
            className="w-full max-w-sm rounded-xl border border-border-strong bg-surface-1 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            // Escape cancela, como el clic fuera. El foco está atrapado dentro (`modal`),
            // así que la tecla llega aquí. En el filtro con texto, Escape lo vacía primero.
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.stopPropagation();
              if (e.target instanceof HTMLInputElement && e.target.type === "search" && filtro) {
                e.preventDefault();
                setFiltro("");
                return;
              }
              onCancelar();
            }}
          >
            <div className="p-4">
              <h2 id={idTitulo} className="text-sm font-semibold text-fg">
                {titulo}
              </h2>
              <p className="mt-1.5 text-xs text-fg-muted leading-relaxed">{ayuda}</p>
              {conFiltro && (
                <input
                  type="search"
                  value={filtro}
                  onChange={(e) => setFiltro(e.target.value)}
                  placeholder={t("mapa.dialogoPadre.filtrarPlaceholder", { n: opciones.length })}
                  aria-label={t("mapa.dialogoPadre.filtrarEtiqueta")}
                  className="mt-3 h-7 w-full rounded-md border border-border bg-surface-2 px-2 text-xs text-fg placeholder:text-fg-subtle hover:border-border-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                />
              )}
              <Select
                className="mt-3 w-full"
                value={valor}
                onChange={(e) => onChange(e.target.value)}
                aria-label={etiquetaSelector ?? t("mapa.dialogoPadre.destino")}
              >
                <option value="">{t("mapa.dialogoPadre.elige")}</option>
                {reales.map((o) => (
                  <option key={o.codigo} value={o.codigo}>
                    {o.nombre}
                  </option>
                ))}
                {virtuales.length > 0 && (
                  <optgroup label={t("mapa.dialogoPadre.virtuales")}>
                    {virtuales.map((o) => (
                      <option key={o.codigo} value={o.codigo}>
                        {o.nombre}
                      </option>
                    ))}
                  </optgroup>
                )}
              </Select>
              {sinResultados && (
                <p className="mt-1.5 text-2xs text-fg-subtle">
                  {t("mapa.dialogoPadre.sinCoincidencias", { filtro: filtro.trim() })}
                </p>
              )}
              {extra && <div className="mt-3">{extra}</div>}
              {error && (
                <p className="mt-2 text-xs text-danger" role="alert">
                  {error}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
              <Button size="sm" variant="ghost" onClick={onCancelar} autoFocus>
                {t("mapa.dialogoPadre.cancelar")}
              </Button>
              <Button size="sm" variant="primary" disabled={!valor || ocupado} onClick={onConfirmar}>
                {ocupado
                  ? (etiquetaOcupado ?? t("mapa.dialogoPadre.guardando"))
                  : (etiquetaConfirmar ?? t("mapa.dialogoPadre.confirmar"))}
              </Button>
            </div>
          </div>
        </FloatingFocusManager>
      </div>
    </FloatingPortal>
  );
}
