"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Administración (CRUD de datos persistentes), fuera del cockpit de exploración.
// Una ruta real por sección (§3.2): la pestaña activa sale de la URL, se puede
// enlazar y el «atrás» del navegador funciona. La cabecera es la común
// (`CabeceraApp`) y la pinta solo este layout: las páginas de dentro no ponen otra.
// La puerta (`proxy.ts`) cubre `/admin` y todo lo que cuelga de ella.
// ─────────────────────────────────────────────────────────────────────────────

import type { ReactNode } from "react";
import { usePathname, useT } from "@/lib/i18n/navegacion";
import { CabeceraApp, type SeccionCabecera } from "@/components/shell/CabeceraApp";
import { SECCIONES_ADMIN, pestanaActiva } from "@/components/admin/secciones";
import { SoloEscritorio } from "@/components/ui/SoloEscritorio";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const secciones: SeccionCabecera[] = SECCIONES_ADMIN.map((s) => ({
    clave: s.href,
    href: s.href,
    etiqueta: t(s.etiqueta),
    activa: pestanaActiva(s.href, pathname),
  }));

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <CabeceraApp
        titulo={t("cabecera.admin.titulo")}
        secciones={secciones}
        etiquetaSecciones={t("cabecera.admin.secciones")}
      />
      {/* Sin edición por debajo de 1024 px (§8, regla 4): la cabecera sigue, para navegar. */}
      <SoloEscritorio>{children}</SoloEscritorio>
    </div>
  );
}
