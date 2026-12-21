"use client";

/**
 * Los editores de los parámetros de las medidas electorales (`InterfazDominio.editoresParametro`,
 * por `DescriptorMedida.param`): la sigla de un partido, las de una coalición o un grupo y la
 * elección con que se compara. Vivían cableados en el `MetricPicker` del núcleo (`param ===
 * "sigla"`…), y el selector de partido de «% de voto» estaba repetido en el Gestor y en la ficha
 * «Dato»; ahora los registra el dominio y los pinta `EditorParametro`
 * (`components/panels/EditorParametro.tsx`) allí donde se elija una medida suya.
 */
import { useState, type ComponentType } from "react";
import { Select } from "@/components/ui/Select";
import { CAMPO_PICKER, INPUT_PICKER } from "@/components/panels/campoPicker";
import type { EditorParametroProps } from "@/lib/dominios/tipos";
import type { QueryMetric } from "@/lib/core/medida";
import { useElecciones } from "@/lib/dominios/electoral/useElecciones";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { usePartidosEleccion } from "../usePartidosEleccion";
import { periodoDeCruzada } from "../comparacion";

/** La medida cruzada con otro periodo (en su forma de ahora: sin el `eleccionId` de lo guardado antes). */
function conPeriodo(m: QueryMetric, periodo: string): QueryMetric {
  const { eleccionId: _antes, ...resto } = m as QueryMetric & { eleccionId?: unknown };
  void _antes;
  return { ...resto, periodo } as QueryMetric;
}

/** Los parámetros electorales de una medida, si los lleva. */
const sigla = (m: QueryMetric) => (m as { sigla?: string }).sigla ?? "";
const siglas = (m: QueryMetric) => (m as { siglas?: string[] }).siglas ?? [];
/** El periodo (la elección) de una medida cruzada; la guardada antes de P8c1 lo dice en `eleccionId`. */
const periodoDe = (m: QueryMetric) => periodoDeCruzada(m);

/** La sigla a mano, en la línea de un selector de medida. */
function EntradaSigla({ medida, onChange }: EditorParametroProps) {
  const t = useT();
  return (
    <input
      className={`${INPUT_PICKER} w-12 uppercase`}
      placeholder={t("panelesDatos.picker.sigla")}
      value={sigla(medida)}
      onChange={(e) => onChange({ ...medida, sigla: e.target.value.toUpperCase() } as QueryMetric)}
    />
  );
}

/** La sigla de entre los partidos de la elección que se mira, a lo ancho (Gestor, ficha «Dato»). */
function SelectorPartido({ medida, onChange }: EditorParametroProps) {
  const partidos = usePartidosEleccion();
  return (
    <Select
      className="w-full"
      value={sigla(medida)}
      onChange={(e) => onChange({ ...medida, sigla: e.target.value } as QueryMetric)}
    >
      {partidos.map((p) => (
        <option key={p.sigla} value={p.sigla}>{p.sigla}</option>
      ))}
    </Select>
  );
}

/** La sigla de un partido: a mano en un selector de medida, de una lista a lo ancho. */
function EditorSigla(p: EditorParametroProps) {
  return p.variante === "bloque" ? <SelectorPartido {...p} /> : <EntradaSigla {...p} />;
}

/** Las siglas de una coalición o un grupo, con chips. Añade con Enter, espacio o coma, o al salir. */
function EditorSiglas({ medida, onChange }: EditorParametroProps) {
  const t = useT();
  const [draft, setDraft] = useState("");
  const actuales = siglas(medida);
  const cambiar = (next: string[]) => onChange({ ...medida, siglas: next } as QueryMetric);
  const commit = () => {
    if (draft.trim()) { cambiar([...actuales, draft.trim()]); setDraft(""); }
  };
  return (
    <div className="flex items-center gap-1 flex-wrap">
      {actuales.map((s, i) => (
        <span
          key={i}
          className="flex items-center gap-0.5 border border-border bg-surface-2 rounded px-1.5 py-0.5 text-2xs font-medium text-fg"
        >
          {s}
          <button
            onClick={() => cambiar(actuales.filter((_, j) => j !== i))}
            className="text-fg-subtle hover:text-danger ml-0.5 leading-none"
          >×</button>
        </span>
      ))}
      <input
        className={`${INPUT_PICKER} w-16 uppercase border-dashed`}
        placeholder={t("panelesDatos.picker.sigla")}
        value={draft}
        onChange={(e) => setDraft(e.target.value.toUpperCase())}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " " || e.key === ",") && draft.trim()) {
            e.preventDefault();
            commit();
          }
        }}
        onBlur={commit}
      />
    </div>
  );
}

/** La elección con que se compara: la que falta por elegir lleva el borde de aviso. */
function EditorEleccion({ medida, onChange }: EditorParametroProps) {
  const t = useT();
  const locale = useLocale();
  const { elecciones } = useElecciones();
  const valor = periodoDe(medida);
  return (
    <select
      className={`${CAMPO_PICKER} ${valor ? "border-control" : "border-warning"}`}
      value={valor}
      onChange={(e) => onChange(conPeriodo(medida, e.target.value))}
      title={t("panelesDatos.picker.eleccionTitulo")}
    >
      <option value="">{t("panelesDatos.picker.eleccion")}</option>
      {elecciones.map((e) => (
        <option key={e.id} value={e.id}>{etiquetaCatalogo("eleccion", e.id, "denominacion", e.denominacion, locale)}</option>
      ))}
    </select>
  );
}

/** La sigla y la elección con que se compara (el Δ del % de un partido). */
function EditorSiglaEleccion(p: EditorParametroProps) {
  return (
    <>
      <EditorSigla {...p} />
      <EditorEleccion {...p} />
    </>
  );
}

/** Los editores, por el `param` de los descriptores electorales (`descriptores.ts`). */
export const EDITORES_ELECTORALES: Readonly<Record<string, ComponentType<EditorParametroProps>>> = {
  sigla: EditorSigla,
  siglas: EditorSiglas,
  eleccion: EditorEleccion,
  sigla_eleccion: EditorSiglaEleccion,
};
