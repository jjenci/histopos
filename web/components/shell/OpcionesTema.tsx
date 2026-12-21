"use client";

// El tema dentro de un menú: lo ofrecen la marca-menú (`AppNav`, §3.3) y el ⋯ de la
// cabecera del workbench (§5.3). Los dos leen y cambian lo mismo: lo que pinta `<html>`.

import { useId, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { useT } from "@/lib/i18n/navegacion";
import { suscribirTema, temaDelDocumento, type Tema } from "@/lib/tema";

const leerTemaServidor = (): Tema => "dark";

/**
 * El tema que se VE. La verdad es `<html>`: lo pinta el script antiparpadeo antes del primer
 * paint y el workbench lo cambia desde su store. En el servidor, oscuro (el HTML nace `dark`).
 */
export function useTemaDocumento(): Tema {
  return useSyncExternalStore(suscribirTema, temaDelDocumento, leerTemaServidor);
}

/** Dos opciones de radio que no cierran el menú: el cambio se ve al momento. */
export function OpcionesTema({ tema, fijarTema }: { tema: Tema; fijarTema: (tema: Tema) => void }) {
  const t = useT();
  const id = useId();
  return (
    <div role="group" aria-labelledby={`${id}-tema`} className="flex items-center gap-1 px-2 py-1">
      <span id={`${id}-tema`} role="presentation" className="mr-auto text-xs text-fg-muted">
        {t("appNav.tema")}
      </span>
      {(["dark", "light"] as const).map((valor) => {
        const marcado = tema === valor;
        const Icono = valor === "dark" ? Moon : Sun;
        return (
          <button
            key={valor}
            type="button"
            role="menuitemradio"
            aria-checked={marcado}
            onClick={() => fijarTema(valor)}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs outline-none focus-visible:foco",
              marcado ? "bg-accent-soft text-fg" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
            )}
          >
            <Icono className="h-3.5 w-3.5" aria-hidden />
            {valor === "dark" ? t("appNav.temaOscuro") : t("appNav.temaClaro")}
          </button>
        );
      })}
    </div>
  );
}
