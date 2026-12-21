"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Shell de /ingesta: la superficie humana de la tubería de datos.
//
// Rutas reales, no pestañas en `useState` como en /admin: desde el linaje hay
// que poder enlazar a /ingesta/datos/municipio/28079, y una URL que no se puede
// compartir no sirve para diagnosticar nada con otra persona. La cabecera es la
// común (`CabeceraApp`): a las otras apps se va por la marca-menú.
// ─────────────────────────────────────────────────────────────────────────────

import { usePathname, useT } from "@/lib/i18n/navegacion";
import { CabeceraApp, type SeccionCabecera } from "@/components/shell/CabeceraApp";
import type { ClaveI18n } from "@/lib/i18n";
import { SoloEscritorio } from "@/components/ui/SoloEscritorio";

const SECCIONES: { href: string; etiqueta: ClaveI18n }[] = [
  { href: "/ingesta/procesos", etiqueta: "cabecera.ingesta.procesos" },
  { href: "/ingesta/revision", etiqueta: "cabecera.ingesta.revision" },
  { href: "/ingesta/datos", etiqueta: "cabecera.ingesta.datos" },
  { href: "/ingesta/modelo", etiqueta: "cabecera.ingesta.modelo" },
];

export default function IngestaLayout({ children }: { children: React.ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const secciones: SeccionCabecera[] = SECCIONES.map((s) => ({
    clave: s.href,
    href: s.href,
    etiqueta: t(s.etiqueta),
    activa: pathname === s.href || pathname.startsWith(`${s.href}/`),
  }));

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <CabeceraApp
        titulo={t("cabecera.ingesta.titulo")}
        secciones={secciones}
        etiquetaSecciones={t("cabecera.ingesta.secciones")}
      />
      {/* Sin edición por debajo de 1024 px (§8, regla 4): la cabecera sigue, para navegar. */}
      <SoloEscritorio>{children}</SoloEscritorio>
    </div>
  );
}
