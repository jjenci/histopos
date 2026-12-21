// ─────────────────────────────────────────────────────────────────────────────
// Las secciones de Administración (docs/diseno-producto.md §3.2, §6.11): una ruta
// real por pestaña, enlazable y con «atrás» del navegador. Las comparten la cabecera
// (`app/(es)/admin/layout.tsx`) y la ruta de las entidades (`app/(es)/admin/[entidad]/page.tsx`).
//
// Territorios y Huecos tienen carpeta propia en `app/(es)/admin/`: son rutas estáticas y
// Next las resuelve antes que el segmento dinámico `[entidad]`.
// ─────────────────────────────────────────────────────────────────────────────

import type { ClaveI18n } from "@/lib/i18n";

/** Las entidades del CRUD: la lista en `/admin/<entidad>` y el detalle en `/admin/<entidad>/<id>`. */
export const ENTIDADES_ADMIN = ["partidos", "bloques", "grupos", "indicadores"] as const;
export type EntidadAdmin = (typeof ENTIDADES_ADMIN)[number];

export function esEntidadAdmin(valor: string): valor is EntidadAdmin {
  return (ENTIDADES_ADMIN as readonly string[]).includes(valor);
}

/**
 * La forma del id de cada entidad en `/admin/<entidad>/<id>`: lo demás es un 404 sin
 * preguntar a la BD. Si el id tiene forma pero no existe, lo dice el panel de detalle.
 *
 * Bloques e indicadores admiten más que lo que deja dar de alta la API (`[a-z0-9_-]`,
 * `[a-z0-9_]`): los que trajo la ingesta pueden llevar mayúsculas o puntos (códigos del
 * Banco Mundial como `VC.BTL.DETH`), y también hay que poder abrirlos.
 */
const FORMATO_ID: Record<EntidadAdmin, RegExp> = {
  partidos: /^[1-9][0-9]{0,9}$/,
  bloques: /^[A-Za-z0-9._:-]{1,80}$/,
  grupos: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  indicadores: /^[A-Za-z0-9._:-]{1,120}$/,
};

/** El segmento `[id]` tal como llega (Next no lo descodifica), ya descodificado y validado; `null` si no vale. */
export function idDeRuta(entidad: EntidadAdmin, segmento: string): string | null {
  let id: string;
  try {
    id = decodeURIComponent(segmento);
  } catch {
    return null;
  }
  return FORMATO_ID[entidad].test(id) ? id : null;
}

/** Por dónde se entra: `/admin` redirige aquí. */
export const ENTRADA_ADMIN = "/admin/partidos";

/** Las pestañas de la cabecera, en orden. */
export const SECCIONES_ADMIN: readonly { href: string; etiqueta: ClaveI18n }[] = [
  { href: "/admin/partidos", etiqueta: "cabecera.admin.partidos" },
  { href: "/admin/bloques", etiqueta: "cabecera.admin.bloques" },
  { href: "/admin/grupos", etiqueta: "cabecera.admin.grupos" },
  { href: "/admin/indicadores", etiqueta: "cabecera.admin.indicadores" },
  { href: "/admin/territorios", etiqueta: "cabecera.admin.territorios" },
  { href: "/admin/huecos-ohm", etiqueta: "cabecera.admin.huecosOhm" },
];

/** ¿Es la pestaña de esta ruta? También en sus subrutas (`/admin/territorios/fronteras`, `/admin/partidos/12`). */
export function pestanaActiva(href: string, pathname: string | null): boolean {
  if (!pathname) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}
