"use client";

// Elegir una entidad por nombre o código, o con un clic en el mapa de la sección.
// Los descendientes de la entidad que se mueve no se ofrecen: el servidor los
// rechazaría (ciclo), pero mejor no tentar.

import { useEffect, useState } from "react";
import { MousePointerClick, X } from "lucide-react";
import { textoVigencia, parseVigencia } from "@/lib/core/territorios";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { useBuscar } from "./datos";
import { useTerritorios } from "./contexto";
import { etiquetaTipoEntidad } from "./comun";

export interface EntidadElegida {
  id: number;
  nombre: string;
}

const inputCls = "h-7 w-full rounded-md border border-border bg-surface-2 px-2 text-xs text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60";

export function SelectorEntidad({
  valor,
  onChange,
  excluir,
  etiqueta,
  mensajeMapa,
}: {
  valor: EntidadElegida | null;
  onChange: (e: EntidadElegida | null) => void;
  /** Ids que no se pueden elegir (la propia entidad, por ejemplo). */
  excluir?: ReadonlySet<number>;
  etiqueta: string;
  mensajeMapa?: string;
}) {
  const t = useT();
  const locale = useLocale();
  const [q, setQ] = useState("");
  const [deb, setDeb] = useState("");
  const { eleccion, setEleccion } = useTerritorios();
  useEffect(() => {
    const espera = setTimeout(() => setDeb(q), 250);
    return () => clearTimeout(espera);
  }, [q]);
  const { data: resultados = [], isFetching } = useBuscar(deb);
  const eligiendo = eleccion != null && eleccion.mensaje === (mensajeMapa ?? etiqueta);

  if (valor) {
    return (
      <div className="flex items-center gap-2 text-xs">
        <span className="text-fg-subtle">{t("territorios.selector.conValor", { etiqueta })}</span>
        <span className="font-medium text-fg">{valor.nombre}</span>
        <span className="text-fg-subtle">#{valor.id}</span>
        <button type="button" onClick={() => onChange(null)} className="text-fg-subtle hover:text-fg" aria-label={t("territorios.selector.quitar")}>
          <X size={12} />
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1 text-xs">
      <label className="text-fg-subtle">{etiqueta}</label>
      <div className="flex gap-1">
        <input
          className={inputCls}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("territorios.selector.buscar")}
          aria-label={etiqueta}
        />
        <button
          type="button"
          title={t("territorios.selector.mapaAyuda")}
          aria-pressed={eligiendo}
          onClick={() =>
            setEleccion(
              eligiendo
                ? null
                : {
                    mensaje: mensajeMapa ?? etiqueta,
                    elegir: (id, nombre) => {
                      if (excluir?.has(id)) return;
                      onChange({ id, nombre });
                      setEleccion(null);
                    },
                  },
            )
          }
          className={`h-7 px-2 rounded-md border inline-flex items-center gap-1 ${eligiendo ? "bg-accent text-accent-fg border-accent" : "border-border text-fg-muted hover:text-fg"}`}
        >
          <MousePointerClick size={12} /> {t("territorios.selector.mapa")}
        </button>
      </div>
      {deb.trim().length >= 2 && (
        <ul className="max-h-48 overflow-auto rounded border border-border bg-surface-1">
          {isFetching && resultados.length === 0 && <li className="px-2 py-1 text-fg-subtle">{t("territorios.comun.buscando")}</li>}
          {!isFetching && resultados.length === 0 && <li className="px-2 py-1 text-fg-subtle">{t("territorios.comun.sinResultados")}</li>}
          {resultados.map((r) => {
            const fuera = excluir?.has(r.id) ?? false;
            return (
              <li key={r.id}>
                <button
                  type="button"
                  disabled={fuera}
                  onClick={() => {
                    onChange({ id: r.id, nombre: r.nombre });
                    setQ("");
                  }}
                  className="w-full text-left px-2 py-1 hover:bg-surface-2 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span className="text-fg">{r.nombre}</span>{" "}
                  <span className="text-fg-subtle">· {r.detalle ?? etiquetaTipoEntidad(r.tipo, t)} · {textoVigencia(parseVigencia(r.vigencia), locale)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
