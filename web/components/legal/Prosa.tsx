// Las piezas de una página legal: columna de lectura, enlaces y los avisos de «pendiente».
// El texto legal es contenido, no cromo de la interfaz: vive en los componentes de esta
// carpeta, en español (la lengua de la ley que lo rige), tal cual lo revise un asesor, y por
// eso estos ficheros no entran en `I18N_MIGRADOS` (docs/i18n.md). En `/en` se sirve el mismo
// texto con un aviso (`legal.soloEspanol`).

import type { ReactNode } from "react";
import { Link } from "@/lib/i18n/navegacion";
import { esCorreo, PENDIENTE } from "@/lib/core/legal";

export function Prosa({ titulo, revisado, children }: { titulo: string; revisado?: string | null; children: ReactNode }) {
  return (
    <article className="prose-legal mx-auto w-full max-w-3xl px-4 py-8 text-sm leading-relaxed text-fg">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">{titulo}</h1>
      {children}
      {revisado && <p className="mt-10 text-xs text-fg-subtle">Última revisión: {revisado}.</p>}
    </article>
  );
}

export function H2({ children }: { children: ReactNode }) {
  return <h2 className="mb-2 mt-8 text-lg font-semibold">{children}</h2>;
}

export function P({ children }: { children: ReactNode }) {
  return <p className="mb-3">{children}</p>;
}

export function Ul({ children }: { children: ReactNode }) {
  return <ul className="mb-3 list-disc space-y-1 pl-5">{children}</ul>;
}

/** Enlace: interno con `Link`, externo en pestaña nueva. */
export function A({ href, children }: { href: string; children: ReactNode }) {
  const externo = /^https?:\/\//.test(href);
  const clase = "text-accent underline-offset-2 hover:underline";
  if (externo) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={clase}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} prefetch={false} className={clase}>
      {children}
    </Link>
  );
}

/** Un valor del titular: si falta, se ve que falta (no se inventa). */
export function Valor({ v }: { v: string }) {
  if (v === PENDIENTE) return <mark className="rounded bg-warning/20 px-1 text-fg">{PENDIENTE}</mark>;
  if (esCorreo(v)) return <A href={`mailto:${v}`}>{v}</A>;
  return <>{v}</>;
}

/** Aviso de borrador: estas páginas no han pasado por un asesor. */
export function AvisoBorrador() {
  return (
    <p className="mb-6 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-fg-muted">
      Texto en revisión: lo redactamos con cuidado, pero no es asesoramiento jurídico y puede cambiar.
    </p>
  );
}
