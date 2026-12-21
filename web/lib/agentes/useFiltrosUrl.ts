"use client";

// Los filtros del explorador viven en la URL (`?tipo=&q=&anyo=&fuente=…`): un
// enlace reproduce la misma vista. Se escriben con `router.replace` (no hay mapa
// singleton aquí, al contrario que en `lib/vista`).

import { useSearchParams } from "next/navigation";
import { usePathname, useRouter } from "@/lib/i18n/navegacion";
import { useCallback, useMemo } from "react";
import { FILTROS_VACIOS, filtrosAParams, leerFiltros, type FiltrosAgentes } from "./filtros";

export const TIPO_DEFECTO = "entidad";

export function useFiltrosUrl() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  // Memo por el texto de la URL, no por la identidad de `sp` (cambia entre renders).
  const spTexto = sp.toString();
  const filtros = useMemo(() => leerFiltros(new URLSearchParams(spTexto)), [spTexto]);
  const tipo = sp.get("tipo") ?? TIPO_DEFECTO;

  const escribir = useCallback(
    (cambios: Partial<FiltrosAgentes> & { tipo?: string }) => {
      const { tipo: t, ...resto } = cambios;
      const p = filtrosAParams({ ...filtros, ...resto });
      p.set("tipo", t ?? tipo);
      router.replace(`${pathname}?${p}`);
    },
    [filtros, pathname, router, tipo],
  );

  const limpiar = useCallback(() => {
    const p = new URLSearchParams();
    p.set("tipo", tipo);
    router.replace(`${pathname}?${p}`);
  }, [pathname, router, tipo]);

  return { tipo, filtros: filtros ?? FILTROS_VACIOS, escribir, limpiar };
}
