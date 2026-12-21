"use client";

// Modelo: el metamodelo mismo. Objetos y tipos de relación, con los Campos de
// cada objeto en su propia página.

import { useState } from "react";
import type { ClaveI18n } from "@/lib/i18n";
import { useT } from "@/lib/i18n/navegacion";
import { ObjetosAdmin } from "@/components/ingesta/modelo/ObjetosAdmin";
import { TiposRelacionAdmin } from "@/components/ingesta/modelo/TiposRelacionAdmin";

type Seccion = "objetos" | "relaciones";

export default function ModeloPage() {
  const t = useT();
  const [seccion, setSeccion] = useState<Seccion>("objetos");

  return (
    <main className="flex-1 overflow-auto p-4 max-w-6xl w-full flex flex-col gap-3">
      <nav className="flex gap-1">
        {(
          [
            ["objetos", "ingestaUi.modelo.objetos"],
            ["relaciones", "ingestaUi.modelo.relaciones"],
          ] as [Seccion, ClaveI18n][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setSeccion(id)}
            className={`text-sm rounded px-3 py-1 cursor-pointer ${
              seccion === id ? "bg-accent text-accent-fg" : "text-fg-subtle hover:bg-surface-2"
            }`}
          >
            {t(label)}
          </button>
        ))}
      </nav>

      {seccion === "objetos" ? <ObjetosAdmin /> : <TiposRelacionAdmin />}
    </main>
  );
}
