"use client";

// /admin/territorios: gestión de países y subniveles (Entidades) y de sus contornos
// (Fronteras) sobre el modelo único, con espejo en las tablas que pinta el mapa.
// Rutas reales y selección en la URL (?e=&f=&d=), como /ingesta.

import { Suspense, type ReactNode } from "react";
import { ShellTerritorios } from "@/components/territorios/ShellTerritorios";
import { useT } from "@/lib/i18n/navegacion";

export default function TerritoriosLayout({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <Suspense fallback={<div className="p-4 text-sm text-fg-subtle">{t("territorios.comun.cargando")}</div>}>
      <ShellTerritorios>{children}</ShellTerritorios>
    </Suspense>
  );
}
