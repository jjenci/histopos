"use client";

// Shell de Datos: el árbol a la izquierda persiste entre objetos, así que
// cambiar de tabla no repinta la navegación ni pierde la posición del scroll.

import { useQuery } from "@tanstack/react-query";
import { ArbolDatos } from "@/components/ingesta/datos/ArbolDatos";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import { useT } from "@/lib/i18n/navegacion";
import { Spinner } from "@/components/ui/Spinner";
import { EmptyState } from "@/components/ui/EmptyState";
import type { MetaObjeto } from "@/lib/ingesta/tipos";

export default function DatosLayout({ children }: { children: React.ReactNode }) {
  const t = useT();
  const { data, isLoading, error } = useQuery<MetaObjeto[]>({
    queryKey: ["ingesta", "meta", "objetos"],
    queryFn: async () => {
      const r = await fetch("/api/ingesta/meta/objetos");
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(mensajeDeError(j, r.status));
      return j;
    },
    staleTime: 60_000,
  });

  if (error) {
    return (
      <main className="flex-1 grid place-items-center p-6">
        <EmptyState
          title={t("ingestaUi.datos.falloMetamodelo")}
          hint={(error as Error).message}
        />
      </main>
    );
  }
  if (isLoading || !data) {
    return (
      <main className="flex-1 grid place-items-center">
        <Spinner />
      </main>
    );
  }

  return (
    <div className="flex-1 flex min-h-0">
      <ArbolDatos objetos={data} />
      {children}
    </div>
  );
}
