"use client";

// Armazón de /admin/territorios: árbol a la izquierda, panel de la pestaña en el
// centro (Entidades / Fronteras) y mapa a la derecha. El árbol y el mapa quedan
// montados al cambiar de pestaña —solo cambia el centro— y la selección viaja en
// la URL, así que pasar de la ficha de una entidad a sus fronteras es un clic. La
// cabecera común (`CabeceraApp`, con la pestaña «Territorios») la pone el layout de
// Administración; aquí solo va la subnavegación Entidades / Fronteras, debajo.

import { useEffect, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useT } from "@/lib/i18n/navegacion";
import { SubNav } from "@/components/shell/CabeceraApp";
import type { ClaveI18n } from "@/lib/i18n";
import { TerritoriosProvider, useTerritorios } from "./contexto";
import { ArbolEntidades } from "./ArbolEntidades";
import { useFuentes } from "./datos";

const MapaTerritorio = dynamic(() => import("./MapaTerritorio"), { ssr: false });

const PESTANAS: { href: string; etiqueta: ClaveI18n }[] = [
  { href: "/admin/territorios", etiqueta: "cabecera.territorios.entidades" },
  { href: "/admin/territorios/fronteras", etiqueta: "cabecera.territorios.fronteras" },
];

export function ShellTerritorios({ children }: { children: ReactNode }) {
  return (
    <TerritoriosProvider>
      <Shell>{children}</Shell>
    </TerritoriosProvider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();
  const { sel, eleccion, setEleccion } = useTerritorios();
  const { data: fuentes } = useFuentes(sel.fecha);

  // Esc cancela el modo «elegir en el mapa».
  useEffect(() => {
    if (!eleccion) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEleccion(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [eleccion, setEleccion]);

  const conQs = (href: string) => (sel.qs ? `${href}?${sel.qs}` : href);
  const nueva = () => {
    const p = new URLSearchParams(sel.qs);
    p.delete("e");
    p.set("nueva", "1");
    router.push(`/admin/territorios?${p.toString()}`);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex shrink-0 items-center border-b border-border bg-surface-1 px-3 py-1">
        <SubNav
          etiqueta={t("cabecera.territorios.pestanas")}
          secciones={PESTANAS.map((s) => ({
            clave: s.href,
            href: conQs(s.href),
            etiqueta: t(s.etiqueta),
            activa: pathname === s.href,
          }))}
        />
      </div>
      {fuentes && !fuentes.disponible && (
        <div role="alert" className="shrink-0 px-4 py-2 text-sm text-warning bg-warning/10 border-b border-warning/30">
          {t("cabecera.territorios.sinMigracion")}
        </div>
      )}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[17rem_minmax(0,1fr)_minmax(0,1fr)]">
        <aside className="min-h-0 border-b lg:border-b-0 lg:border-r border-border max-h-[40vh] lg:max-h-none">
          <ArbolEntidades onNueva={nueva} />
        </aside>
        <main className="min-h-0 overflow-auto p-4">{children}</main>
        <section className="relative min-h-[50vh] lg:min-h-0 border-t lg:border-t-0 lg:border-l border-border">
          <MapaTerritorio />
        </section>
      </div>
    </div>
  );
}
