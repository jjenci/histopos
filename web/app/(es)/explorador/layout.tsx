"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Shell de /explorador: la superficie humana del modelo único de entidades.
//
// Rutas reales, como en /ingesta: `/explorador?tipo=entidad&q=…` es la lista y
// `/explorador/entidad:iso_3166_1_alpha3:ESP` es un agente, enlazable. La nav
// de tipos sale del registro (`meta.objeto` ⋈ `meta.faceta`): un tipo nuevo es
// una fila, no un despliegue. La cabecera es la común (`CabeceraApp`).
// ─────────────────────────────────────────────────────────────────────────────

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useLocale, usePathname, useT } from "@/lib/i18n/navegacion";
import { Suspense } from "react";
import { CabeceraApp, SubNav } from "@/components/shell/CabeceraApp";
import { PieApp } from "@/components/shell/PieApp";
import { getTipos } from "@/lib/agentes/cliente";
import { etiquetaTipoAgente } from "@/lib/agentes/etiquetas";
import { TIPO_DEFECTO } from "@/lib/agentes/useFiltrosUrl";

function NavTipos() {
  const t = useT();
  const locale = useLocale();
  const sp = useSearchParams();
  const pathname = usePathname();
  const { data } = useQuery({ queryKey: ["agentes", "tipos"], queryFn: getTipos, staleTime: 5 * 60_000 });
  const activo = pathname === "/explorador" ? (sp.get("tipo") ?? TIPO_DEFECTO) : null;
  return (
    <SubNav
      etiqueta={t("cabecera.explorador.tipos")}
      className="min-h-8 flex-1"
      secciones={(data ?? []).map((tipo) => ({
        clave: tipo.clave,
        href: `/explorador?tipo=${tipo.clave}`,
        etiqueta: etiquetaTipoAgente(tipo.clave, "label_plur", tipo.label_plur, locale),
        title: etiquetaTipoAgente(tipo.clave, "descripcion", tipo.descripcion, locale),
        activa: activo === tipo.clave,
      }))}
    />
  );
}

export default function ExploradorLayout({ children }: { children: React.ReactNode }) {
  const t = useT();
  // El título de la lista es el h1 de /explorador; en la ficha de un agente (SSR) el h1 es
  // su nombre, así que ahí la cabecera baja a un párrafo y no hay dos h1.
  const esLista = usePathname() === "/explorador";
  return (
    // Alto ACOTADO a la ventana: el `body` es `min-h-full` (crece con el contenido), así
    // que con `flex-1` la lista virtual no tenía techo, medía todas sus filas como
    // visibles y pedía página tras página. Con `h-dvh` el scroll es el de la lista (y el
    // de la ficha de un agente, que tiene el suyo), no el de la página.
    <div className="h-dvh shrink-0 flex flex-col min-h-0 overflow-hidden">
      <CabeceraApp
        titulo={t("cabecera.explorador.titulo")}
        tituloComoEncabezado={esLista}
        subnav={
          <Suspense fallback={<div className="min-h-8 flex-1" />}>
            <NavTipos />
          </Suspense>
        }
      />
      {children}
      <PieApp />
    </div>
  );
}
