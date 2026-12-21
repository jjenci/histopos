"use client";

import { Database } from "lucide-react";
import { Marcado } from "@/components/ingesta/Marcado";
import { EmptyState } from "@/components/ui/EmptyState";
import { useT } from "@/lib/i18n/navegacion";

export default function DatosIndex() {
  const t = useT();
  return (
    <main className="flex-1 grid place-items-center p-6">
      <EmptyState
        icon={Database}
        title={t("ingestaUi.datos.elige")}
        hint={<Marcado texto={t("ingestaUi.datos.eligePista")} />}
      />
    </main>
  );
}
