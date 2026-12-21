"use client";

// Panel de datos: la columna a la derecha del mapa que reúne lo que antes eran dos
// overlays sobre él —la tarjeta del inspector (Inspector · Reparto · Pactos · Editar)
// y el cajón inferior de análisis (Tabla · Series · Dispersión)—, con una sola pestaña
// activa. Reutiliza el contenido de los paneles del registry.
//
// Es una columna REAL del layout, no un overlay: el mapa encoge con ella (y MapLibre
// se redimensiona solo, ver `ElectionMap`). En la vista «solo datos» ocupa todo el
// lienzo; en la dividida su ancho lo arrastra el usuario desde el borde izquierdo.
// Por debajo de `lg` (móvil y tablet, §8) la dividida apila: mapa arriba y panel abajo,
// con el 45 % del alto (el mapa conserva ≈ 55 % del lienzo), y la cabecera del panel lleva
// las asas ⌃ ⌄ que lo amplían a «solo datos» o lo pliegan a «solo mapa» (donde lo que queda
// es la tira de pestañas, `AsaPanel`).

import { useRef } from "react";
import { ChevronDown, ChevronUp, ChevronsDown } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { PANEL_REGISTRY } from "@/components/panels/registry";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { IconButton } from "@/components/ui/IconButton";
import { AltoPanelContext } from "@/components/charts/useAltoGrafico";
import { useElementSize } from "@/components/charts/useElementSize";
import { usePointerDrag } from "@/lib/hooks/usePointerDrag";
import { useT } from "@/lib/i18n/navegacion";
import { ANCHO_MIN_PANEL, ANCHO_PANEL, MARGEN_MAPA } from "./disposicion";
import { PestanasPanel, usePestanasPanel } from "./PestanasPanel";

/** Cuánto mueve el ancho cada pulsación de flecha (el arrastre también va con teclado). */
const PASO_TECLADO = 24;

export default function PanelDatos() {
  const t = useT();
  const vista = useAppStore((s) => s.wbVista);
  const setVista = useAppStore((s) => s.setWbVista);
  const ancho = useAppStore((s) => s.wbPanelAncho);
  const setAncho = useAppStore((s) => s.setWbPanelAncho);
  const pestanas = usePestanasPanel();
  const { tab } = pestanas;

  const raizRef = useRef<HTMLElement>(null);
  // Ancho al empezar el gesto: `usePointerDrag` da el delta ACUMULADO desde el origen,
  // así que sumarlo al ancho vivo aceleraría el arrastre a cada movimiento.
  const anchoAlEmpezar = useRef(ancho);
  const [cuerpoRef, { height: altoCuerpo }] = useElementSize<HTMLDivElement>();

  /**
   * Techo del gesto: el ancho del contenedor de mapa + panel menos la franja de mapa
   * que la vista dividida deja ver siempre. Se mide en cada movimiento porque la
   * ventana puede cambiar de tamaño durante el arrastre. Sin contenedor todavía no se
   * acota aquí: ya lo hace `setWbPanelAncho`.
   */
  const techo = () => {
    const contenedor = raizRef.current?.parentElement?.clientWidth;
    if (!contenedor) return Infinity;
    return Math.max(ANCHO_MIN_PANEL, contenedor - MARGEN_MAPA);
  };

  const { onPointerDown } = usePointerDrag({
    onStart: () => {
      anchoAlEmpezar.current = ancho;
    },
    // El tirador está en el borde IZQUIERDO: arrastrar a la izquierda (dx negativo)
    // agranda el panel contra el mapa.
    onMove: (dx) => setAncho(Math.min(techo(), anchoAlEmpezar.current - dx)),
  });

  const onKeyDown = (e: React.KeyboardEvent) => {
    const paso =
      e.key === "ArrowLeft" ? PASO_TECLADO : e.key === "ArrowRight" ? -PASO_TECLADO : null;
    if (paso !== null) {
      e.preventDefault();
      setAncho(Math.min(techo(), ancho + paso));
    } else if (e.key === "Home") {
      e.preventDefault();
      setAncho(ANCHO_MIN_PANEL);
    } else if (e.key === "End") {
      e.preventDefault();
      setAncho(techo());
    }
  };

  const dividida = vista === "dividida";

  return (
    <aside
      ref={raizRef}
      aria-label={t("workbench.panelDatos.nombre")}
      // El ancho de la dividida va en una variable para poder acotarlo en CSS: un valor
      // persistido en una pantalla ancha no puede comerse el mapa en una estrecha. Los
      // 240px de la clase son `MARGEN_MAPA`, escrito a mano porque Tailwind lee el
      // fuente (ver el aviso de `components/map/anclajes.ts`).
      style={{ "--wb-panel-ancho": `${ancho}px` } as React.CSSProperties}
      className={
        "relative flex min-h-0 min-w-0 flex-col bg-surface-0 " +
        (dividida
          ? "h-[45%] w-full shrink-0 border-t border-border lg:h-auto lg:border-t-0 lg:border-l " +
            "lg:w-[min(var(--wb-panel-ancho),calc(100%_-_240px))]"
          : "flex-1")
      }
    >
      {/* Tirador del ancho, solo en la dividida de escritorio (por debajo de `lg` el
          panel va debajo del mapa). `touch-action: none` es obligatorio para que el gesto
          llegue en táctil en vez de convertirse en desplazamiento. */}
      {dividida && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t("workbench.panelDatos.ancho")}
          aria-valuenow={ancho}
          aria-valuemin={ANCHO_MIN_PANEL}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onKeyDown={onKeyDown}
          onDoubleClick={() => setAncho(ANCHO_PANEL)}
          title={t("workbench.panelDatos.arrastrar")}
          className="group absolute inset-y-0 -left-1 z-10 hidden w-2 cursor-col-resize touch-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent lg:block"
        >
          <span className="absolute left-[3px] top-1/2 block h-10 w-0.5 -translate-y-1/2 rounded-full bg-border-strong opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
        </div>
      )}
      <div className="flex shrink-0 items-center border-b border-border">
        <PestanasPanel {...pestanas} className="min-w-0 flex-1" />
        {/* Las asas de la hoja, solo apilada (§8): ⌃ amplía (dividida → datos), ⌄ reduce o
            pliega (datos → dividida → mapa). En «solo mapa» el asa es `AsaPanel`. */}
        <div className="lg:hidden flex shrink-0 items-center gap-0.5 pr-1">
          {dividida ? (
            <IconButton
              size="sm"
              label={t("lienzo.panel.ampliar")}
              icon={<ChevronUp className="h-4 w-4" aria-hidden />}
              tooltip={false}
              onClick={() => setVista("datos")}
            />
          ) : (
            <IconButton
              size="sm"
              label={t("lienzo.panel.reducir")}
              icon={<ChevronDown className="h-4 w-4" aria-hidden />}
              tooltip={false}
              onClick={() => setVista("dividida")}
            />
          )}
          <IconButton
            size="sm"
            label={t("lienzo.panel.plegar")}
            icon={<ChevronsDown className="h-4 w-4" aria-hidden />}
            tooltip={false}
            onClick={() => setVista("mapa")}
          />
        </div>
      </div>
      <div ref={cuerpoRef} className="flex-1 min-h-0 overflow-auto">
        <AltoPanelContext.Provider value={altoCuerpo}>
          <ErrorBoundary que={t(PANEL_REGISTRY[tab].claveTitulo)}>{PANEL_REGISTRY[tab].render()}</ErrorBoundary>
        </AltoPanelContext.Provider>
      </div>
    </aside>
  );
}
