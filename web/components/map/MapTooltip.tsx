"use client";

import { useLayoutEffect, useRef } from "react";
import { Pin, X } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { TextoMarcado } from "@/components/ui/TextoMarcado";
import { useT } from "@/lib/i18n/navegacion";
import { posicionFicha, RETARDO_FIJADO_MS, SEPARACION_CURSOR } from "@/lib/core/tooltip";
import type { ContenidoFicha, FilaFicha, Punto } from "@/lib/core/tooltip";

export interface MapTooltipProps {
  contenido: ContenidoFicha;
  /** Posición del cursor en coordenadas del contenedor del mapa. */
  punto: Punto;
  /** Fijada: interactiva, quieta y con el detalle desplegado. */
  fijada: boolean;
  onEnter: () => void;
  onLeave: () => void;
  onClose: () => void;
}

/**
 * Ficha de información de la ubicación bajo el cursor. Overlay presentacional:
 * no lee el store ni pide datos — recibe el contenido ya construido
 * (`lib/core/tooltip.ts`) y la mecánica ya resuelta (`useTooltipFijable`).
 *
 * Mientras NO está fijada es transparente al ratón (`pointer-events-none`), o se
 * comería el hover del mapa que la mantiene viva.
 */
export default function MapTooltip({
  contenido,
  punto,
  fijada,
  onEnter,
  onLeave,
  onClose,
}: MapTooltipProps) {
  const t = useT();
  const ref = useRef<HTMLDivElement | null>(null);

  // La colocación se escribe directamente en el nodo tras cada render: depende del
  // tamaño REAL de la ficha (que cambia con el contenido y al desplegarse), y
  // hacerlo en el layout evita que se vea saltar. Sin dependencias a propósito.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const padre = el.offsetParent as HTMLElement | null;
    const contenedor = {
      w: padre?.clientWidth ?? el.offsetWidth,
      h: padre?.clientHeight ?? el.offsetHeight,
    };
    const { x, y } = posicionFicha(punto, { w: el.offsetWidth, h: el.offsetHeight }, contenedor);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  });

  return (
    <div
      ref={ref}
      role="tooltip"
      data-testid="map-tooltip"
      data-fijada={fijada ? "true" : "false"}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      style={{ left: punto.x + SEPARACION_CURSOR, top: punto.y + SEPARACION_CURSOR }}
      className={cn(
        "absolute z-40 w-[260px] overflow-hidden rounded-lg border bg-surface-1/97 backdrop-blur shadow-xl text-xs",
        fijada
          ? "pointer-events-auto border-accent/70 ring-1 ring-accent/30"
          : "pointer-events-none border-border-strong",
      )}
    >
      {/* Cabecera: quién es la ubicación. */}
      <div className="flex items-start gap-2 px-2.5 pt-2 pb-1.5">
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-fg leading-tight">{contenido.titulo}</div>
          <div className="mt-0.5 text-2xs uppercase tracking-wide text-fg-subtle">
            {contenido.subtitulo}
          </div>
        </div>
        {fijada && (
          <button
            onClick={onClose}
            title={t("mapa.ficha.cerrarAyuda")}
            aria-label={t("mapa.ficha.cerrar")}
            className="-mr-1 -mt-0.5 rounded p-1 text-fg-subtle hover:text-fg hover:bg-surface-2 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <Filas filas={contenido.filas} />

      {/* Detalle: solo con la ficha fijada. */}
      {fijada && contenido.extra.length > 0 && (
        <div className="border-t border-border">
          <div className="px-2.5 pt-1.5 text-2xs font-semibold uppercase tracking-wide text-fg-subtle">
            {t("mapa.ficha.detalle")}
          </div>
          <Filas filas={contenido.extra} />
        </div>
      )}

      {contenido.aviso && (
        <div className="border-t border-border px-2.5 py-1.5 text-2xs leading-snug text-fg-muted">
          {contenido.aviso}
        </div>
      )}

      {/* Pie: la mecánica, dicha en voz baja. Mientras no está fijada, la barra
          muestra cuánto falta para que se quede fija. */}
      <div className="border-t border-border px-2.5 py-1 text-2xs text-fg-subtle">
        {fijada ? (
          <span className="flex items-center gap-1">
            <Pin className="h-3 w-3 text-accent" />
            <span>
              <TextoMarcado texto={t("mapa.ficha.fija")} claseNegrita="font-semibold text-fg-muted" />
            </span>
          </span>
        ) : (
          <span>{t("mapa.ficha.mantener")}</span>
        )}
      </div>
      {!fijada && (
        <div className="h-0.5 w-full bg-surface-2">
          <div
            className="h-full bg-accent/70 ficha-progreso"
            style={{ animationDuration: `${RETARDO_FIJADO_MS}ms` }}
          />
        </div>
      )}
    </div>
  );
}

function Filas({ filas }: { filas: FilaFicha[] }) {
  if (filas.length === 0) return null;
  return (
    <div className="px-2.5 pb-1.5 pt-0.5 space-y-1">
      {filas.map((f, i) =>
        f.bloque ? (
          // Una línea larga (la operación de una fórmula): a lo ancho y partiendo, para
          // que el resultado no se corte.
          <div key={`${f.label}-${i}`} className="text-2xs leading-snug">
            <span className="text-2xs text-fg-subtle">{f.label} </span>
            <span className="font-mono num text-fg break-words">{f.valor}</span>
          </div>
        ) : (
        <div
          key={`${f.label}-${i}`}
          className={cn(
            "flex items-baseline gap-2",
            f.destacada && "rounded-md bg-surface-2/70 px-1.5 py-1 -mx-1.5",
          )}
        >
          {f.color && (
            <span
              className="mt-0.5 inline-block h-2.5 w-2.5 shrink-0 rounded-xs border border-border-strong"
              style={{ background: f.color }}
              aria-hidden
            />
          )}
          <span className={cn("min-w-0 flex-1 truncate", f.destacada ? "text-fg" : "text-fg-muted")}>
            {f.label}
            {f.nota && <span className="block truncate text-2xs text-fg-subtle">{f.nota}</span>}
          </span>
          <span
            className={cn(
              "shrink-0 num",
              f.destacada ? "font-semibold text-fg" : "text-fg",
            )}
          >
            {f.valor}
          </span>
        </div>
        ),
      )}
    </div>
  );
}
