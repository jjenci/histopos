"use client";

// Menú contextual de una ubicación (clic derecho en el mapa).
//
// Hasta ahora las tres acciones sobre una ubicación —desglosarla, agruparla con su
// nivel superior y meterla en un grupo— solo existían como atajo de teclado
// (`Alt+clic`, `Alt+Mayús+clic`, `Ctrl+clic derecho`) y en la barra
// `AccionesUbicacion`, que opera sobre la ubicación SELECCIONADA. El clic derecho
// pelado no hacía nada y dejaba pasar el menú del navegador, que es justo el gesto
// que todo el mundo prueba primero.
//
// Presentacional: no lee el store ni decide nada. Recibe las entradas ya redactadas
// por `lib/core/menuUbicacion.ts` —el mismo cálculo que usa la barra, para que no
// puedan divergir— y avisa de cuál se ha pulsado.

import { useEffect, useLayoutEffect, useRef } from "react";
import { Boxes, Combine, Compass, Layers, ArrowRightLeft, Split } from "lucide-react";
import { cn } from "@/components/ui/cn";
import type { ClaveI18n } from "@/lib/i18n";
import { useT } from "@/lib/i18n/navegacion";
import { posicionFicha, SEPARACION_CURSOR } from "@/lib/core/tooltip";
import type { Punto } from "@/lib/core/tooltip";
import type { AccionMenu, AccionMenuId } from "@/lib/core/menuUbicacion";

const ICONO: Record<AccionMenuId, React.ComponentType<{ className?: string }>> = {
  inferiores: Layers,
  superior: Combine,
  grupo: Boxes,
  reasignar: ArrowRightLeft,
  independizar: Split,
};

// Los atajos siguen vivos: nombrarlos aquí es lo que los enseña.
const ATAJO: Record<AccionMenuId, ClaveI18n | null> = {
  inferiores: "mapa.atajos.inferiores",
  superior: "mapa.atajos.superior",
  grupo: "mapa.atajos.grupo",
  // Tampoco atajo: es estado de la vista y se deshace, pero un gesto que reordena la
  // jerarquía de todas las cifras pide un diálogo, no un Alt + algo.
  reasignar: null,
  // Tampoco: pide el nombre de la unidad nueva en un diálogo.
  independizar: null,
};

export interface MenuUbicacionProps {
  /** Nombre de la ubicación sobre la que se pulsó: el menú actúa sobre ELLA, no
   *  sobre la seleccionada, así que tiene que decirlo. */
  titulo: string;
  subtitulo?: string;
  acciones: AccionMenu[];
  /** Posición del clic, en coordenadas del contenedor del mapa. */
  punto: Punto;
  onAccion: (id: AccionMenuId) => void;
  onCerrar: () => void;
  /** «Ver en el explorador →»: la ruta del agente de esta ubicación, si el mapa
   *  sabe nombrarla por (nivel, código). Es un enlace, no una acción del mapa. */
  enlaceExplorador?: string | null;
}

export default function MenuUbicacion({
  titulo,
  subtitulo,
  acciones,
  punto,
  onAccion,
  onCerrar,
  enlaceExplorador = null,
}: MenuUbicacionProps) {
  const t = useT();
  const atajoDe = (id: AccionMenuId) => {
    const clave = ATAJO[id];
    return clave ? t(clave) : "";
  };
  const ref = useRef<HTMLDivElement | null>(null);

  // Misma colocación que la ficha de hover (`MapTooltip`): depende del tamaño real
  // del menú, así que se escribe en el layout y sin dependencias, o se vería saltar.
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

  // El foco entra en la primera entrada utilizable: un menú al que hay que llegar
  // tabulando desde el mapa no se puede usar con teclado. Al cerrarse vuelve a donde
  // estaba (el lienzo, si se abrió con Mayús+F10 desde el modo «Ubicaciones»), salvo que
  // la acción ya lo haya llevado a otra parte (un diálogo).
  useEffect(() => {
    const el = ref.current;
    const previo = document.activeElement;
    el?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    return () => {
      const ahora = document.activeElement;
      const perdido = !ahora || ahora === document.body || !!el?.contains(ahora);
      if (perdido && previo instanceof HTMLElement && previo !== document.body && previo.isConnected) previo.focus();
    };
  }, []);

  // Esc cierra desde donde sea; el resto de cierres (clic, mover el mapa) los
  // reporta MapLibre desde `ElectionMap`.
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCerrar();
      }
    };
    window.addEventListener("keydown", alPulsar, true);
    return () => window.removeEventListener("keydown", alPulsar, true);
  }, [onCerrar]);

  // Flechas / Inicio / Fin entre las entradas utilizables.
  const navegar = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const teclas = ["ArrowDown", "ArrowUp", "Home", "End"];
    if (!teclas.includes(e.key)) return;
    e.preventDefault();
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    if (items.length === 0) return;
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const destino =
      e.key === "Home" ? 0
      : e.key === "End" ? items.length - 1
      : e.key === "ArrowDown" ? (i + 1) % items.length
      : (i - 1 + items.length) % items.length;
    items[destino]?.focus();
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t("mapa.menuUbicacion.nombre", { nombre: titulo })}
      data-testid="menu-ubicacion"
      onKeyDown={navegar}
      // Sin esto, el clic derecho sobre el propio menú abre el del navegador encima.
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: punto.x + SEPARACION_CURSOR, top: punto.y + SEPARACION_CURSOR }}
      className="pointer-events-auto absolute z-50 w-[264px] overflow-hidden rounded-lg border border-border-strong bg-surface-1/97 backdrop-blur shadow-xl text-xs"
    >
      <div className="border-b border-border px-2.5 pt-2 pb-1.5">
        <div className="truncate font-semibold text-fg leading-tight">{titulo}</div>
        {subtitulo && (
          <div className="mt-0.5 text-2xs uppercase tracking-wide text-fg-subtle">{subtitulo}</div>
        )}
      </div>
      <div className="py-1">
        {acciones.map((a) => {
          const Icono = ICONO[a.id];
          return (
            <button
              key={a.id}
              type="button"
              role="menuitem"
              disabled={a.deshabilitada}
              aria-disabled={a.deshabilitada}
              title={a.deshabilitada ? a.motivo : `${a.etiqueta} · ${atajoDe(a.id)}`}
              onClick={() => onAccion(a.id)}
              className={cn(
                // Con el dedo (pulsación larga en móvil, §8), filas de 40 px.
                "flex w-full items-start gap-2 px-2.5 py-1.5 text-left transition-colors max-md:min-h-10",
                a.deshabilitada
                  ? "cursor-not-allowed text-fg-subtle"
                  : "text-fg-muted hover:bg-surface-2 hover:text-fg focus-visible:bg-surface-2 focus-visible:text-fg focus-visible:outline-none",
              )}
            >
              <Icono className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block leading-tight">{a.etiqueta}</span>
                {/* El motivo se PINTA, no se esconde en un tooltip: una entrada
                    apagada sin explicación es un callejón sin salida. */}
                {a.deshabilitada && a.motivo && (
                  <span className="mt-0.5 block text-2xs leading-tight text-fg-subtle/80">
                    {a.motivo}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      {enlaceExplorador && (
        <div className="border-t border-border px-2.5 py-1.5 flex flex-col gap-1">
          <a
            href={enlaceExplorador}
            role="menuitem"
            className="flex items-center gap-2 text-fg-muted hover:text-fg"
            title={t("mapa.menuUbicacion.exploradorAyuda")}
          >
            <Compass className="h-3.5 w-3.5 shrink-0" />
            <span>{t("mapa.menuUbicacion.explorador")}</span>
          </a>
        </div>
      )}
    </div>
  );
}
