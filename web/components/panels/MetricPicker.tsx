"use client";

// ─────────────────────────────────────────────────────────────────────────────
// MetricPicker compartido (Fase 2).
//
// Selector dirigido por el catálogo de medidas (`metricDescriptors`): dropdown de kinds base
// (cross agrupados) + editor de su parámetro. El del indicador (indicador, expresión y
// variante) es del núcleo y vive aquí; los de las medidas de un dominio (la sigla, las siglas
// con chips, la elección) los registra su dominio y los pinta `EditorParametro`. Con el prop
// opcional `saved` añade un optgroup "Métricas guardadas" cuyas opciones emiten una referencia
// `{ kind: "ref", metricId }` (MetricExpr).
//
// Opera sobre `MetricExpr`: los consumidores que solo admiten métricas base usan
// `isBaseMetric` para filtrar (no pasan `saved`, así que nunca reciben refs).
// ─────────────────────────────────────────────────────────────────────────────

import { useLocale, useT } from "@/lib/i18n/navegacion";
import { useIndicadoresPintados } from "./pintadoDatos";
import { metricDescriptors, changeKind, getDescriptor } from "@/lib/core/metrics";
import { catalogo } from "@/lib/core/medida";
import { isBaseMetric } from "@/lib/core/expr";
import { claveDimensiones } from "@/lib/core/etiquetaIndicador";
import { porDominio } from "@/lib/dominios/porDominio";
import SelectorExpresion from "./SelectorExpresion";
import EditorParametro from "./EditorParametro";
import { CAMPO_PICKER as CAMPO, INPUT_PICKER as inputCls } from "./campoPicker";
import type { MetricExpr, SavedMetric } from "@/lib/core/expr";
import type { QueryMetric } from "@/lib/store/types";
import { nombreFormula, type Formula } from "@/lib/core/formula";

/**
 * Editor del parámetro de un indicador: select de indicador + (si tiene varias)
 * la EXPRESIÓN por ejes (per cápita, PPA, moneda… — el «tipo de PIB»,
 * `SelectorExpresion`) + (si tiene varias) select de VARIANTE (sexo, saldo…).
 * Son dos ejes ortogonales, los mismos
 * que ofrece el Gestor de datos para el mapa. Lo que el usuario no elige lo
 * resuelve el backend (`expresion_defecto`, variante «total», último periodo).
 */
function IndicadorEditor({
  codigo,
  variante,
  dimensiones,
  onChange,
}: {
  codigo: string;
  variante?: Record<string, string>;
  dimensiones?: Record<string, string>;
  onChange: (cambio: {
    codigo: string;
    variante?: Record<string, string>;
    dimensiones?: Record<string, string>;
  }) => void;
}) {
  const t = useT();
  const { indicadores, vocabulario } = useIndicadoresPintados();
  const ind = indicadores.find((i) => i.codigo === codigo);
  const variantes = ind?.variantes ?? [];
  const varianteActual = variante ? claveDimensiones(variante) : "";
  return (
    <>
      <select
        className={`${CAMPO} ${codigo ? "border-control" : "border-warning"}`}
        value={codigo}
        onChange={(e) => onChange({ codigo: e.target.value })}
        title={t("panelesDatos.picker.indicadorTitulo")}
      >
        <option value="">{t("panelesDatos.picker.indicador")}</option>
        {indicadores.map((i) => (
          <option key={i.codigo} value={i.codigo}>{i.nombre}</option>
        ))}
      </select>
      {ind && (
        // La expresión (per cápita o total, moneda, precios…): un desplegable por eje.
        // Sin nivel: la Tabla y las Consultas no miran uno solo, así que no se
        // deshabilita nada por cobertura.
        <SelectorExpresion
          modo="inline"
          indicador={ind}
          vocabulario={vocabulario}
          dimensiones={dimensiones}
          onChange={(d) => onChange({ codigo, variante, dimensiones: d ? { ...d } : undefined })}
        />
      )}
      {variantes.length > 1 && (
        <select
          className={inputCls}
          value={varianteActual}
          onChange={(e) => {
            const v = variantes.find((x) => x.clave === e.target.value);
            onChange({ codigo, variante: v?.metadata, dimensiones });
          }}
          title={t("panelesDatos.picker.varianteTitulo")}
        >
          <option value="">{t("panelesDatos.picker.porDefecto")}</option>
          {variantes.map((v) => (
            <option key={v.clave} value={v.clave}>{v.label}</option>
          ))}
        </select>
      )}
    </>
  );
}

export interface MetricPickerProps {
  metric: MetricExpr;
  onChange: (m: MetricExpr) => void;
  /** Subconjunto de kinds base a ofrecer; por defecto, todos los del registro. */
  kinds?: readonly QueryMetric["kind"][];
  /** Métricas guardadas a ofrecer como referencias (optgroup). */
  saved?: SavedMetric[];
  /**
   * Fórmulas del catálogo del workspace (sección «Cálculos») a ofrecer (optgroup
   * «Cálculos del escenario»). Emiten `{ kind: "formula", formula }` con la definición
   * dentro. Sin este prop una fórmula ya elegida se sigue enseñando, sola.
   */
  formulas?: Formula[];
  /** Etiqueta corta a la izquierda (p. ej. "X"/"Y" en el scatter). */
  axisLabel?: string;
  className?: string;
  /**
   * Agrupa los kinds simples por dominio: los del núcleo («Indicador…») sueltos, arriba, y los
   * de cada dominio bajo un optgroup con su nombre («Elecciones»), en el orden del registro.
   */
  agruparPorDominio?: boolean;
}

/** El dominio que aporta un `kind`; `null` = el núcleo (o desconocido). */
const dominioDe = (k: QueryMetric["kind"]) => catalogo().medida(k)?.dominio ?? null;

export default function MetricPicker({ metric, onChange, kinds, saved, formulas, axisLabel, className, agruparPorDominio }: MetricPickerProps) {
  const t = useT();
  const locale = useLocale();
  const descriptores = metricDescriptors(locale);
  // Una fórmula no se elige por su kind (no hay «fórmula vacía»): sale del catálogo.
  const all = (kinds ?? (Object.keys(descriptores) as QueryMetric["kind"][])).filter((k) => k !== "formula");
  const simples = all.filter((k) => !descriptores[k].cross);
  const cross = all.filter((k) => descriptores[k].cross);
  // Agrupados: los del núcleo sueltos arriba y los de cada dominio bajo su nombre.
  const { nucleo: sueltos, grupos } = agruparPorDominio
    ? porDominio(simples, dominioDe)
    : { nucleo: simples, grupos: [] };

  const base = isBaseMetric(metric) ? metric : null;
  const { indicadores: indicadoresCat } = useIndicadoresPintados();
  const selectValue =
    metric.kind === "ref" ? `ref:${metric.metricId}`
    : metric.kind === "formula" ? `fx:${metric.formula.id}`
    : base ? base.kind : "";
  // La fórmula elegida aunque no esté (o ya no esté) en el catálogo que se ofrece.
  const opcionesFormula = [
    ...(formulas ?? []),
    ...(metric.kind === "formula" && !(formulas ?? []).some((f) => f.id === metric.formula.id) ? [metric.formula] : []),
  ];
  // Con `getDescriptor`: una medida de un dominio apagado (las de partida del compositor de
  // métricas, guardadas con él encendido) tiene el descriptor neutro, sin parámetro, en vez de
  // romper el selector.
  const param = base ? getDescriptor(base, locale).param : "none";

  function onSelect(v: string) {
    if (v.startsWith("ref:")) {
      onChange({ kind: "ref", metricId: v.slice(4) });
      return;
    }
    if (v.startsWith("fx:")) {
      const formula = opcionesFormula.find((f) => f.id === v.slice(3));
      if (formula) onChange({ kind: "formula", formula });
      return;
    }
    // Desde una fórmula o una guardada no hay métrica previa: el kind nuevo con sus parámetros
    // por defecto (ningún kind hace de reserva).
    const nueva = changeKind(base, v as QueryMetric["kind"]);
    if (nueva) onChange(nueva);
  }

  return (
    <div className={`flex items-center gap-1 flex-wrap text-2xs ${className ?? ""}`}>
      {axisLabel && <span className="font-mono font-bold text-fg-subtle w-3">{axisLabel}</span>}
      <select className={inputCls} value={selectValue} onChange={(e) => onSelect(e.target.value)}>
        {sueltos.map((k) => (
          <option key={k} value={k}>{descriptores[k].optionLabel}</option>
        ))}
        {grupos.map((g) => (
          <optgroup key={g.id} label={g.claveNombre ? t(g.claveNombre) : g.id}>
            {g.elementos.map((k) => (
              <option key={k} value={k}>{descriptores[k].optionLabel}</option>
            ))}
          </optgroup>
        ))}
        {cross.length > 0 && (
          <optgroup label={t("panelesDatos.picker.comparacion")}>
            {cross.map((k) => (
              <option key={k} value={k}>{descriptores[k].optionLabel}</option>
            ))}
          </optgroup>
        )}
        {opcionesFormula.length > 0 && (
          <optgroup label={t("panelesDatos.picker.calculos")}>
            {opcionesFormula.map((f) => (
              <option key={f.id} value={`fx:${f.id}`}>ƒ {nombreFormula(f, indicadoresCat, locale)}</option>
            ))}
          </optgroup>
        )}
        {saved && saved.length > 0 && (
          <optgroup label={t("panelesDatos.picker.guardadas")}>
            {saved.map((m) => (
              <option key={m.id} value={`ref:${m.id}`}>★ {m.label}</option>
            ))}
          </optgroup>
        )}
      </select>

      {/* El parámetro de una medida de dominio: lo edita lo que registra su dominio. */}
      {base && param !== "indicador" && <EditorParametro medida={base} onChange={onChange} />}

      {base && param === "indicador" && base.kind === "indicador" && (
        <IndicadorEditor
          codigo={base.codigo}
          variante={base.variante}
          dimensiones={base.dimensiones}
          onChange={({ codigo, variante, dimensiones }) =>
            onChange(
              // Otro indicador: métrica nueva (su variante y expresión no significan
              // nada en él). El mismo: se cambia solo el eje tocado y se conserva el
              // resto (periodo, fuente…) que pudiera traer la métrica.
              codigo === base.codigo
                ? ({
                    ...base,
                    ...(variante ? { variante } : { variante: undefined }),
                    ...(dimensiones ? { dimensiones } : { dimensiones: undefined }),
                  } as QueryMetric)
                : ({ kind: "indicador", codigo } as QueryMetric),
            )
          }
        />
      )}
    </div>
  );
}
