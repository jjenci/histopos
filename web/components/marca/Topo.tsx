import { useId } from "react";
import { TEMA_DEFECTO, type TemaTopo } from "@/lib/marca/topo/elegir";
import { interiorSvgTopo, PROPORCION, VIEWBOX, type Detalle } from "@/lib/marca/topo/svg";

/**
 * El topo: el isotipo de la marca, como SVG en línea.
 *
 * Es un envoltorio fino de `svgTopo` (`lib/marca/topo/svg.ts`), que es donde está el
 * dibujo y de donde salen también el favicon y la tarjeta OG; aquí solo se le da un
 * `id` propio (varios topos en una página no comparten `clipPath`) y la accesibilidad:
 * sin `titulo` es decorativo (`aria-hidden`), con él es una imagen con nombre.
 *
 * Sin tema pinta el de España hoy (`TEMA_DEFECTO`). El que cambia con el ámbito y la
 * cinta es `TopoMarca`, que lee el store y lo pasa por aquí.
 */
/** El alto del isotipo en las cabeceras: cabe en el botón de 32 px con aire. */
export const ALTO_TOPO_CABECERA = 22;

export interface TopoProps {
  tema?: TemaTopo;
  /** Alto en px; el ancho sale de la proporción (160:116). */
  tamano?: number;
  detalle?: Detalle;
  /** Texto accesible ya traducido (`t(...)`). Sin él, decorativo. */
  titulo?: string;
  className?: string;
}

export default function Topo({
  tema = TEMA_DEFECTO,
  tamano,
  detalle = "completo",
  titulo,
  className = "",
}: TopoProps) {
  const id = useId();
  const idPrefijo = `topo${id.replace(/[^A-Za-z0-9_-]/g, "")}`;
  const idTitulo = `${idPrefijo}-titulo`;
  const accesible = !!titulo?.trim();
  return (
    <svg
      viewBox={`${VIEWBOX.x} ${VIEWBOX.y} ${VIEWBOX.ancho} ${VIEWBOX.alto}`}
      width={tamano === undefined ? undefined : tamano * PROPORCION}
      height={tamano}
      className={`inline-block shrink-0 ${className}`}
      role={accesible ? "img" : undefined}
      aria-labelledby={accesible ? idTitulo : undefined}
      aria-hidden={accesible ? undefined : true}
      focusable="false"
      data-epoca={tema.epoca}
      data-region={tema.region}
      data-hallazgo={tema.hallazgo}
      data-gorro={tema.gorro ?? ""}
      data-detalle={detalle}
      // El interior ya trae el `<title>` (escapado) cuando hay título; el `<svg>` lo pone React.
      dangerouslySetInnerHTML={{ __html: interiorSvgTopo(tema, { detalle, idPrefijo, titulo }) }}
    />
  );
}
