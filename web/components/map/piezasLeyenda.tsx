/**
 * Las piezas con que se escribe la leyenda del mapa (`MapLegend`): el título de un bloque, la
 * muestra de un color y una nota. Aparte para que las leyendas de las lentes de un dominio
 * (`InterfazDominio.leyendas`) se vean como las del núcleo sin copiarlas.
 */
import type { ReactNode } from "react";

/** El título de un bloque de la leyenda. */
export function TituloLeyenda({ children }: { children: ReactNode }) {
  return <div className="font-semibold uppercase tracking-wide text-2xs text-fg-subtle">{children}</div>;
}

/** La muestra de un color. */
export function MuestraLeyenda({ color }: { color: string }) {
  return (
    <span
      className="inline-block h-3 w-3 rounded-xs border border-border-strong shrink-0"
      style={{ background: color }}
    />
  );
}

/** Una nota, con un anillo delante o sin nada. */
export function NotaLeyenda({ swatch, label }: { swatch: "ring" | "none"; label: string }) {
  return (
    <div className="flex items-start gap-2">
      {swatch === "ring" && (
        <span className="mt-0.5 inline-block h-3 w-3 rounded-xs ring-2 ring-accent shrink-0" />
      )}
      <span className="text-fg-muted leading-snug">{label}</span>
    </div>
  );
}
