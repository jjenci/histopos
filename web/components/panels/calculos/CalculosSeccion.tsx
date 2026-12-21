"use client";

// «Cálculos» (tarea 10), dentro de Datos: el catálogo de fórmulas del escenario y su
// compositor. Una fórmula guardada es un dato más: se pinta en el mapa, es una
// columna de la Tabla (la selección de datos) y una línea en Series, y viaja con el
// escenario. Conjunto cerrado de operadores, sin texto libre (decisión D4).

import { useState } from "react";
import { Map as MapIcon, Pencil, X } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { useIndicadores } from "@/lib/query/useIndicadores";
import { MAX_FORMULAS, nombreFormula, type Formula } from "@/lib/core/formula";
import ComposerFormula from "./ComposerFormula";
import { Aviso } from "@/components/ui/Aviso";
import { useLocale, useT } from "@/lib/i18n/navegacion";

export default function CalculosSeccion() {
  const t = useT();
  const locale = useLocale();
  const formulas = useAppStore((s) => s.formulas);
  const guardarFormula = useAppStore((s) => s.guardarFormula);
  const borrarFormula = useAppStore((s) => s.borrarFormula);
  const setDato = useAppStore((s) => s.setDato);
  const dato = useAppStore((s) => s.dato);
  const nivel = useAppStore((s) => s.nivel);
  const { indicadores } = useIndicadores();
  // `null` = cerrado; `"nueva"` = componiendo una; un id = editando esa.
  const [editando, setEditando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const enMapa = dato.metrica?.kind === "formula" ? dato.metrica.formula.id : null;
  const pintar = (f: Formula) => setDato({ metrica: { kind: "formula", formula: f } });
  const lleno = formulas.length >= MAX_FORMULAS;

  return (
    <div className="space-y-1.5">
      {formulas.length > 0 && (
        <ul className="space-y-0.5">
          {formulas.map((f) => (
            <li
              key={f.id}
              className={`flex items-center gap-1 rounded px-1 text-xs ${enMapa === f.id ? "bg-accent/10" : ""}`}
            >
              <span className="text-fg-subtle">ƒ</span>
              <span className="flex-1 min-w-0 truncate" title={nombreFormula(f, indicadores, locale)}>
                {nombreFormula(f, indicadores, locale)}
              </span>
              <button
                type="button"
                onClick={() => pintar(f)}
                aria-pressed={enMapa === f.id}
                title={t("paneles.calculos.seccion.pintarTitle")}
                aria-label={t("paneles.calculos.seccion.pintarAria", { nombre: nombreFormula(f, indicadores, locale) })}
                className={`shrink-0 px-0.5 ${enMapa === f.id ? "text-accent" : "text-fg-subtle hover:text-fg"}`}
              >
                <MapIcon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setEditando(f.id)}
                title={t("paneles.calculos.seccion.editar")}
                aria-label={t("paneles.calculos.seccion.editarAria", { nombre: nombreFormula(f, indicadores, locale) })}
                className="shrink-0 px-0.5 text-fg-subtle hover:text-fg"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  borrarFormula(f.id);
                  if (editando === f.id) setEditando(null);
                }}
                title={t("paneles.calculos.seccion.quitarTitle")}
                aria-label={t("paneles.calculos.seccion.borrarAria", { nombre: nombreFormula(f, indicadores, locale) })}
                className="shrink-0 px-0.5 text-fg-subtle hover:text-danger"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {editando ? (
        <ComposerFormula
          key={editando}
          inicial={editando === "nueva" ? undefined : formulas.find((f) => f.id === editando)}
          indicadores={indicadores}
          nivel={nivel}
          onCancelar={() => setEditando(null)}
          onGuardar={(f, verEnMapa) => {
            if (!guardarFormula(f)) {
              setAviso(t("paneles.calculos.seccion.noGuardar", { max: MAX_FORMULAS }));
              return;
            }
            setAviso(null);
            setEditando(null);
            if (verEnMapa) pintar(f);
          }}
          onUsarPublicado={(codigo, dimensiones) => {
            setEditando(null);
            setDato({ metrica: { kind: "indicador", codigo } });
            setDato({ dimensiones });
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => setEditando("nueva")}
          disabled={lleno}
          title={lleno ? t("paneles.calculos.seccion.caben", { max: MAX_FORMULAS }) : t("paneles.calculos.seccion.nuevaTitle")}
          className="w-full text-left text-2xs rounded border border-dashed border-control px-2 py-1 text-fg-muted enabled:hover:bg-surface-2 enabled:hover:text-fg disabled:opacity-40"
        >
          {t("paneles.calculos.seccion.nueva")}
        </button>
      )}
      {aviso && <Aviso tono="danger" compacto>{aviso}</Aviso>}
      <p className="text-2xs text-fg-subtle leading-snug">
        {t("paneles.calculos.seccion.ayuda")}
      </p>
    </div>
  );
}
