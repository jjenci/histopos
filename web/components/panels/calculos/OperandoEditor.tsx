"use client";

// Un operando de una fórmula: QUÉ indicador (con su expresión y su recorte, el mismo
// editor que la Tabla y las Consultas), de QUÉ fuente y de QUÉ periodo. Sin texto
// libre: todo son desplegables (D4).

import { useMemo } from "react";
import MetricPicker from "@/components/panels/MetricPicker";
import { Select } from "@/components/ui/Select";
import { agruparPorDataset, ofrecidasEnElMapa } from "@/lib/core/fuentes";
import { aniosDeCobertura, coberturaDe } from "@/lib/core/ejeTiempo";
import type { OperandoDato } from "@/lib/core/formula";
import { etiquetaUnidad } from "@/lib/i18n/catalogo";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { useEscaleraDeLaVista } from "@/lib/query/useIndicadorData";
import { useNivelesTerritoriales } from "@/lib/query/consultaCatalogo";
import type { IndicadorDisponible } from "@/lib/types";

export interface OperandoEditorProps {
  etiqueta: string;
  operando: OperandoDato;
  onChange: (op: OperandoDato) => void;
  indicadores: readonly IndicadorDisponible[];
  nivel: string;
  unidad: string | null;
  /** Ofrecer «periodo fijado» (no tiene sentido en el denominador de un rebase). */
  conPeriodo?: boolean;
}

export default function OperandoEditor({
  etiqueta, operando, onChange, indicadores, nivel, unidad, conPeriodo = true,
}: OperandoEditorProps) {
  const t = useT();
  const locale = useLocale();
  const ficha = indicadores.find((i) => i.codigo === operando.codigo);
  // Solo las que publican en algún nivel territorial (o la ya elegida): `ofrecidasEnElMapa` (D14).
  const territoriales = useNivelesTerritoriales();
  const datasets = useMemo(
    () => ofrecidasEnElMapa(agruparPorDataset(ficha?.fuentes ?? []), territoriales, { dataset: operando.dataset, sourceId: operando.fuente }),
    [ficha, territoriales, operando.dataset, operando.fuente],
  );
  // Los años de un operando que no se publica a este nivel salen de los demás niveles de la
  // escalera de la vista, y solo de ellos (`coberturaDe`): los mismos que cuenta la cinta.
  const escalera = useEscaleraDeLaVista();
  const anios = useMemo(() => {
    const cob = coberturaDe(ficha, {
      nivel, escalera, variante: operando.variante ?? null, dimensiones: operando.dimensiones ?? null,
    }).filter((c) => !operando.fuente || c.sourceId === operando.fuente);
    return aniosDeCobertura(cob).reverse();
  }, [ficha, nivel, escalera, operando.variante, operando.dimensiones, operando.fuente]);

  const valorFuente = operando.fuente ? `src:${operando.fuente}` : operando.dataset ? `ds:${operando.dataset}` : "";

  return (
    // `min-w-0`: un fieldset no encoge por debajo de su contenido, y los desplegables
    // del indicador (nombres largos) sacaban el compositor del panel.
    <fieldset className="min-w-0 rounded-md border border-border p-1.5 space-y-1 [&_select]:max-w-full [&>div>span]:max-w-full">
      <legend className="px-1 text-2xs font-semibold uppercase tracking-wide text-fg-subtle">{etiqueta}</legend>
      <MetricPicker
        metric={{
          kind: "indicador",
          codigo: operando.codigo,
          ...(operando.variante ? { variante: operando.variante } : {}),
          ...(operando.dimensiones ? { dimensiones: operando.dimensiones } : {}),
        }}
        kinds={["indicador"]}
        className="min-w-0 [&_select]:max-w-full"
        onChange={(m) => {
          if (m.kind !== "indicador") return;
          // Otro indicador: su fuente y su periodo no significan nada en él.
          if (m.codigo !== operando.codigo) {
            onChange({ tipo: "dato", codigo: m.codigo });
            return;
          }
          const { variante: _v, dimensiones: _d, ...resto } = operando;
          void _v;
          void _d;
          onChange({
            ...resto,
            ...(m.variante ? { variante: m.variante } : {}),
            ...(m.dimensiones && Object.keys(m.dimensiones).length > 0 ? { dimensiones: m.dimensiones } : {}),
          });
        }}
      />
      {ficha && (
        <div className="flex flex-wrap items-center gap-1">
          <Select
            aria-label={t("paneles.calculos.operando.fuenteDe", { etiqueta })}
            value={valorFuente}
            onChange={(e) => {
              const v = e.target.value;
              const { fuente: _f, dataset: _ds, ...resto } = operando;
              void _f;
              void _ds;
              onChange(
                v.startsWith("src:") ? { ...resto, fuente: v.slice(4) }
                : v.startsWith("ds:") ? { ...resto, dataset: v.slice(3) }
                : resto,
              );
            }}
          >
            <option value="">{t("paneles.calculos.operando.automatica")}</option>
            {datasets.map((d) => (
              <optgroup key={d.codigo} label={d.nombre}>
                <option value={`ds:${d.codigo}`}>{t("paneles.calculos.operando.vigente", { nombre: d.nombre })}</option>
                {d.ediciones.length > 1 &&
                  d.ediciones.map((e) => (
                    <option key={e.sourceId} value={`src:${e.sourceId}`}>
                      {e.vintageEstado === "historico"
                        ? t("paneles.calculos.operando.historica", { nombre: d.nombre, edicion: e.vintage ?? e.sourceId })
                        : `${d.nombre} ${e.vintage ?? e.sourceId}`}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Select>
          {conPeriodo && (
            <Select
              aria-label={t("paneles.calculos.operando.periodoDe", { etiqueta })}
              value={operando.periodo ?? ""}
              onChange={(e) => {
                const { periodo: _p, ...resto } = operando;
                void _p;
                onChange(e.target.value ? { ...resto, periodo: e.target.value } : resto);
              }}
            >
              <option value="">{t("paneles.calculos.operando.lineaTemporal")}</option>
              {anios.map((a) => (
                <option key={a} value={String(a)}>{t("paneles.calculos.operando.fijo", { anio: a })}</option>
              ))}
            </Select>
          )}
          <span className="text-2xs text-fg-subtle" title={t("paneles.calculos.operando.unidadCatalogo")}>
            {unidad ? etiquetaUnidad(unidad, locale) : t("paneles.calculos.operando.unidadNoDeclarada")}
          </span>
        </div>
      )}
    </fieldset>
  );
}
