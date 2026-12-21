/** Une clases condicionales sin dependencias externas (estilo clsx mínimo). */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
