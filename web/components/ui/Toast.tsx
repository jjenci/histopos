"use client";

/**
 * Avisos efímeros (§5.1 Toast): «Guardado como v3», «Enlace copiado», «No se pudo
 * guardar · Reintentar».
 *
 * Anatomía: icono · mensaje · [acción] · ×. Abajo a la derecha, encima de la BottomBar;
 * como mucho tres apilados, el más reciente abajo, pegado a la esquina. La cola vive en
 * `lib/store/toastSlice.ts`; aquí solo se pinta y se decide cuándo se va cada uno.
 *
 * Accesibilidad (§9.2):
 * - UNA sola región `aria-live="polite"`, siempre en el DOM (aunque esté vacía: una
 *   región que aparece con su contenido dentro no se anuncia).
 * - El error que acaba de provocar el usuario lleva además `role="alert"`; el resto se
 *   cuenta cuando el lector termina lo que está diciendo.
 * - No caduca mientras tiene el ratón encima o el foco dentro: no se va a mitad de leerlo.
 * - `F8` lleva el foco al aviso más reciente; `Esc` lo cierra y devuelve el foco a donde
 *   estaba.
 */

import { useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { useT } from "@/lib/i18n/navegacion";
import {
  DURACION_AVISO_MS,
  esFijo,
  useToastStore,
  type Aviso,
  type TonoAviso,
} from "@/lib/store/toastSlice";
import { cn } from "./cn";
import { IconButton } from "./IconButton";

const ICONO: Record<TonoAviso, typeof Info> = { info: Info, ok: CircleCheck, error: CircleAlert };

const COLOR_ICONO: Record<TonoAviso, string> = {
  info: "text-accent",
  ok: "text-success",
  error: "text-danger",
};

function ToastItem({
  aviso,
  alCerrar,
}: {
  aviso: Aviso;
  /** `conFoco`: el foco estaba dentro y hay que dejarlo en algún sitio antes de quitarlo. */
  alCerrar: (id: string, conFoco: boolean) => void;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);
  const [foco, setFoco] = useState(false);
  const pausado = hover || foco;
  const fijo = esFijo(aviso);
  const duracion = aviso.duracionMs ?? DURACION_AVISO_MS;

  // Lo que le queda, para que pausar y reanudar no empiece de cero. Va con la `serie`
  // del aviso: si se vuelve a publicar con el mismo id, la cuenta vuelve a empezar.
  const cuenta = useRef({ serie: aviso.serie, restante: duracion });

  const cerrar = useCallback(() => {
    alCerrar(aviso.id, ref.current?.contains(document.activeElement) ?? false);
  }, [alCerrar, aviso.id]);

  useEffect(() => {
    if (cuenta.current.serie !== aviso.serie) {
      cuenta.current = { serie: aviso.serie, restante: duracion };
    }
    if (fijo || pausado) return;
    const inicio = Date.now();
    const temporizador = setTimeout(cerrar, cuenta.current.restante);
    return () => {
      clearTimeout(temporizador);
      cuenta.current.restante = Math.max(0, cuenta.current.restante - (Date.now() - inicio));
    };
  }, [fijo, pausado, aviso.serie, duracion, cerrar]);

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFoco(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape") return;
    // Que el Esc no cierre además el diálogo o el popover de debajo.
    e.stopPropagation();
    cerrar();
  };

  const Icono = ICONO[aviso.tono];
  const accion = aviso.accion;

  return (
    <div
      ref={ref}
      data-aviso={aviso.id}
      // Enfocable por programa (F8), no en el orden del tabulador.
      tabIndex={-1}
      role={aviso.tono === "error" && aviso.alerta ? "alert" : undefined}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFoco(true)}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      className={cn(
        "pointer-events-auto flex items-start gap-2 rounded-lg border bg-surface-2 py-1.5 pl-3 pr-1.5 shadow-xl",
        "text-xs text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
        aviso.tono === "error" ? "border-danger/50" : "border-border-strong",
      )}
    >
      <Icono className={cn("mt-1.5 h-4 w-4 shrink-0", COLOR_ICONO[aviso.tono])} aria-hidden />
      <p className="min-w-0 flex-1 py-1 leading-snug break-words">{aviso.mensaje}</p>
      {accion && (
        <button
          type="button"
          onClick={() => {
            accion.alPulsar();
            cerrar();
          }}
          className="mt-0.5 shrink-0 rounded-md px-1.5 py-1 font-medium text-accent hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          {accion.etiqueta}
        </button>
      )}
      <IconButton
        size="sm"
        // El tooltip va a z-[1000], por debajo del aviso: no se vería.
        tooltip={false}
        label={t("toast.cerrar")}
        icon={<X className="h-3.5 w-3.5" />}
        onClick={cerrar}
      />
    </div>
  );
}

/** La región de avisos. Una sola por página: va montada en `app/providers.tsx`. */
export function ToastViewport() {
  const t = useT();
  const avisos = useToastStore((s) => s.avisos);
  const cerrarAviso = useToastStore((s) => s.cerrarAviso);
  const region = useRef<HTMLElement>(null);
  // Dónde estaba el foco antes de que F8 lo trajera aquí: adonde vuelve al cerrar.
  const volverA = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "F8") return;
      const items = region.current?.querySelectorAll<HTMLElement>("[data-aviso]");
      const ultimo = items?.[items.length - 1];
      if (!ultimo) return;
      e.preventDefault();
      const activo = document.activeElement;
      if (activo instanceof HTMLElement && !region.current?.contains(activo)) volverA.current = activo;
      ultimo.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const alCerrar = useCallback(
    (id: string, conFoco: boolean) => {
      // El foco no se puede quedar en un nodo que desaparece: se perdería (y en el
      // navegador, con él, el sitio del usuario en la página).
      if (conFoco) {
        const destino = volverA.current;
        volverA.current = null;
        if (destino?.isConnected) destino.focus();
        else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      }
      cerrarAviso(id);
    },
    [cerrarAviso],
  );

  const onBlur = (e: FocusEvent<HTMLElement>) => {
    // Si el usuario sale por su cuenta (Tab, clic fuera), ya no hay adónde volver.
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) volverA.current = null;
  };

  return (
    // TODO(PR 1): `z-[1200]` → `z-toast` cuando los diálogos (`z-[1100]`) pasen a `z-dialogo`.
    <section
      ref={region}
      aria-label={t("toast.region")}
      aria-live="polite"
      onBlur={onBlur}
      className="pointer-events-none fixed bottom-10 right-4 z-[1200] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
    >
      {avisos.map((a) => (
        <ToastItem key={a.id} aviso={a} alCerrar={alCerrar} />
      ))}
    </section>
  );
}
