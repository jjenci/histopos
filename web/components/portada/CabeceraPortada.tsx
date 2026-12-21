"use client";

// La cabecera de la portada: la misma `CabeceraApp` que Explorador, Ingesta y Admin (la
// marca-menú lleva a las demás superficies), con «Inicio» como rótulo (no como h1: el h1 es
// el del hero) y el enlace al código a la derecha.

import { Code } from "lucide-react";
import { CabeceraApp } from "@/components/shell/CabeceraApp";
import { useT } from "@/lib/i18n/navegacion";
import { NOMBRE_FORJA, URL_REPOSITORIO } from "@/lib/portada/cifras";

export function CabeceraPortada() {
  const t = useT();
  const github = t("portada.cabecera.github");
  return (
    <CabeceraApp
      titulo={t("portada.cabecera.titulo")}
      tituloComoEncabezado={false}
      acciones={
        <a
          href={URL_REPOSITORIO}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={github}
          className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-fg-muted outline-none hover:bg-surface-2 hover:text-fg focus-visible:foco"
        >
          <Code className="h-4 w-4 shrink-0" aria-hidden />
          <span className="hidden sm:inline">{NOMBRE_FORJA}</span>
        </a>
      }
    />
  );
}
