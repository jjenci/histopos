"use client";

/* @floating-ui expone sus setters de ref (`refs.setFloating`) para usarse durante
   el render: es su API documentada. La regla react-hooks/refs no lo contempla, así
   que se desactiva en este archivo, igual que en `components/ui/Popover.tsx`. */
/* eslint-disable react-hooks/refs */


import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { FloatingPortal, FloatingFocusManager, useFloating } from "@floating-ui/react";
import { useT } from "@/lib/i18n/navegacion";
import { Button } from "./Button";

/** Lo que el navegador ya activa por su cuenta (un `click`) al pulsar Enter encima. */
const ACTIVABLE_CON_ENTER = 'button, a[href], [role="button"], [role="link"]';

interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Estilo peligroso para el botón de confirmar (borrados). */
  danger?: boolean;
}

interface PendingState extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

/**
 * Confirmación imperativa. Uso:
 *   const { confirm, dialog } = useConfirm();
 *   if (await confirm({ title: "¿Borrar?", danger: true })) { ... }
 *   return (<>… {dialog}</>);
 */
export function useConfirm() {
  const t = useT();
  const [pending, setPending] = useState<PendingState | null>(null);
  const idTitulo = useId();
  // `useFloating` se usa AQUÍ solo por su contexto: es lo que necesita
  // `FloatingFocusManager` para atrapar el tabulador y devolver el foco al
  // cerrar. Antes el diálogo era `aria-modal` pero el tabulador se escapaba a la
  // página de detrás, que es la mitad del problema que `aria-modal` promete.
  const { refs, context } = useFloating({ open: pending !== null });
  const botonConfirmar = useRef<HTMLButtonElement>(null);

  const confirm = useCallback(
    (opts: ConfirmOptions) =>
      new Promise<boolean>((resolve) => setPending({ ...opts, resolve })),
    [],
  );

  const close = useCallback((ok: boolean) => {
    setPending((p) => {
      p?.resolve(ok);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close(false);
        return;
      }
      if (e.key !== "Enter" || e.isComposing) return;
      // Enter sobre un botón del diálogo lo activa el navegador: «Cancelar» cancela
      // con su propio `onClick`. Confirmar también aquí era el bug: el `keydown`
      // llegaba antes que el `click` y resolvía `true` con el foco en «Cancelar».
      const activable = document.activeElement?.closest(ACTIVABLE_CON_ENTER);
      if (
        activable &&
        activable !== botonConfirmar.current &&
        refs.floating.current?.contains(activable)
      ) {
        return;
      }
      // Confirmar (con el foco en su botón o fuera de los botones) se resuelve aquí,
      // y se cancela la activación nativa: si no, el navegador haría además `click`
      // en el botón enfocado, o, cerrado ya este diálogo, en el que reciba el foco
      // (el «Cancelar» de un diálogo que se abra a continuación).
      e.preventDefault();
      close(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, close, refs]);

  const dialog = pending ? (
    <FloatingPortal>
      <div
        className="fixed inset-0 z-[1100] flex items-center justify-center bg-(--velo) p-4"
        onClick={() => close(false)}
      >
        {/* `role="dialog"` va en la CAJA, no en el fondo: el fondo es un telón, no
            el diálogo, y anunciarlo como tal hacía que el lector de pantalla
            describiera el diálogo como si empezara en el borde de la pantalla. */}
        <FloatingFocusManager context={context} modal initialFocus={0}>
          <div
            ref={refs.setFloating}
            role="dialog"
            aria-modal="true"
            aria-labelledby={idTitulo}
            className="w-full max-w-sm rounded-xl border border-border-strong bg-surface-1 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
          <div className="p-4">
            <h2 id={idTitulo} className="text-sm font-semibold text-fg">{pending.title}</h2>
            {pending.message && (
              // `div`, no `p`: el mensaje es un ReactNode y puede traer listas o bloques
              // (la previsualización de /admin/territorios), que un <p> no admite.
              <div className="mt-1.5 text-xs text-fg-muted leading-relaxed">{pending.message}</div>
            )}
          </div>
          <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
            <Button size="sm" variant="ghost" onClick={() => close(false)} autoFocus>
              {pending.cancelLabel ?? t("workbench.confirmar.cancelar")}
            </Button>
            <Button
              ref={botonConfirmar}
              size="sm"
              variant={pending.danger ? "danger" : "primary"}
              onClick={() => close(true)}
            >
              {pending.confirmLabel ?? t("workbench.confirmar.confirmar")}
            </Button>
          </div>
          </div>
        </FloatingFocusManager>
      </div>
    </FloatingPortal>
  ) : null;

  return { confirm, dialog };
}
