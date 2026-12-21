// Conmutadores en forma de chip del Gestor de datos (expresión automática, atajos, lo
// que publica una fuente), como en Consultas y Grupos (PRs 24 y 25): lo pulsado en
// acento lleno; lo demás, sobre superficie con borde de control.
export const CHIP_PULSADO = "bg-accent text-accent-fg border-accent";
export const CHIP_SUELTO = "bg-surface-1 text-fg-muted border-control hover:bg-surface-2 hover:text-fg";

/**
 * Una opción a lo ancho del Gestor de datos (una lente, «Completar», aplicar un bloque de
 * partidos): la pulsada en acento lleno; las demás, sobre superficie. La comparten el Gestor y lo
 * que los dominios pintan en su hueco.
 */
export function opcionGestor(active: boolean): string {
  const base =
    "w-full flex items-center gap-2 text-left text-xs rounded-md px-2 py-1.5 border transition-colors disabled:opacity-40 disabled:cursor-not-allowed";
  return active
    ? `${base} bg-accent text-accent-fg border-accent`
    : `${base} bg-surface-2 text-fg border-border hover:border-border-strong`;
}
