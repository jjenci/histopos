import type { PatronFuente } from "@/lib/core/fuentes";

/**
 * Muestra de la trama con la que el mapa marca los territorios de una fuente. La
 * comparten el Gestor y la leyenda para que se lea igual en los dos sitios. La
 * primaria (`patron = null`) va lisa; «sin dato», hueca; lo heredado (lente Gobierno,
 * §4.2.4), un tinte con el contorno discontinuo 4-2: como el mapa, sin trama.
 *
 * La fuente nunca se distingue solo por color: la trama es la señal, y siempre va
 * acompañada del nombre.
 */
export default function MarcaFuente({
  patron,
  vacia = false,
  heredado = false,
  className = "",
}: {
  patron: PatronFuente | null;
  /** Hueca: el «□ sin dato» de la leyenda. */
  vacia?: boolean;
  /** Tinte y contorno discontinuo: lo que toma el gobierno de la unidad superior. */
  heredado?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 12 12"
      aria-hidden
      className={`inline-block h-3 w-3 shrink-0 text-fg-muted ${className}`}
    >
      <rect
        x="0.5" y="0.5" width="11" height="11" rx="1.5"
        fill={vacia ? "none" : patron ? "var(--surface-2)" : "currentColor"}
        // El tinte: la misma tinta, aclarada (como el relleno heredado, que es el color del
        // gobierno aclarado); el contorno, entero y discontinuo 4-2.
        fillOpacity={heredado && !vacia && !patron ? 0.3 : undefined}
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray={heredado ? "4 2" : undefined}
      />
      {patron === "puntos" &&
        [3, 6, 9].flatMap((x) => [3, 6, 9].map((y) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="0.9" fill="currentColor" />
        )))}
      {patron === "horizontal" &&
        [3, 6, 9].map((y) => <line key={y} x1="1" x2="11" y1={y} y2={y} stroke="currentColor" strokeWidth="1" />)}
      {patron === "cruz" && (
        <>
          {[4, 8].map((y) => <line key={`h${y}`} x1="1" x2="11" y1={y} y2={y} stroke="currentColor" strokeWidth="1" />)}
          {[4, 8].map((x) => <line key={`v${x}`} y1="1" y2="11" x1={x} x2={x} stroke="currentColor" strokeWidth="1" />)}
        </>
      )}
    </svg>
  );
}
