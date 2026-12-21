"use client";

// Selector de QUÉ se ve en el Inspector: las selecciones predeterminadas (Elecciones ·
// Economía y demografía) y el control «+» que añade un campo o una relación (la del núcleo
// o una sección de un dominio encendido). Quitar se hace con la «×» de cada elemento, en la
// propia vista (ver `InspectorView`).

import { useAppStore } from "@/lib/store";
import { useInspectorVista } from "@/lib/hooks/useInspectorVista";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { useIndicadoresPintados } from "@/components/panels/pintadoDatos";
import { Select } from "@/components/ui/Select";
import { metricDescriptors } from "@/lib/core/metrics";
import { kindsOfrecidosEn } from "@/lib/core/medida";
import { inspectorPresets, itemKey, RELACIONES_NUCLEO } from "@/lib/core/inspectorFields";
import type { DescriptorRelacion, InspectorItem } from "@/lib/core/inspectorFields";
import { INTERFAZ, type InterfazRegistrada } from "@/lib/dominios/interfaz";
import type { QueryMetric } from "@/lib/store/types";

/** Una relación que el «+» puede añadir. */
export interface RelacionOfrecida extends DescriptorRelacion {
  id: string;
}

/**
 * Las relaciones del Inspector de este build: la del núcleo y las secciones de los dominios
 * encendidos, por su `orden`.
 */
export function relacionesOfrecidas(
  secciones: Pick<InterfazRegistrada, "secciones"> = INTERFAZ,
): readonly RelacionOfrecida[] {
  return [
    ...Object.entries(RELACIONES_NUCLEO).map(([id, r]) => ({ ...r, id })),
    ...secciones.secciones.map(({ id, claveRotulo, claveDescripcion, orden }) => ({ id, claveRotulo, claveDescripcion, orden })),
  ].sort((a, b) => a.orden - b.orden);
}

export default function InspectorSelector({ items }: { items: InspectorItem[] }) {
  const t = useT();
  const locale = useLocale();
  // El preset marcado es el EFECTIVO: si nadie lo ha fijado a mano, es el del dominio
  // de lo que se está mirando, no el que quedó guardado.
  const { presetId, esPreset } = useInspectorVista();
  const setPreset = useAppStore((s) => s.setInspectorPreset);
  const addItem = useAppStore((s) => s.addInspectorItem);
  const resetItems = useAppStore((s) => s.resetInspectorItems);
  const { indicadores } = useIndicadoresPintados();
  const descriptores = metricDescriptors(locale);

  const presentes = new Set(items.map(itemKey));
  const falta = (it: InspectorItem) => !presentes.has(itemKey(it));

  const añadir = (valor: string) => {
    if (!valor) return;
    if (valor.startsWith("rel:")) {
      addItem({ tipo: "relacion", relacion: valor.slice(4) });
    } else if (valor.startsWith("ind:")) {
      addItem({ tipo: "campo", metrica: { kind: "indicador", codigo: valor.slice(4) } });
    } else if (valor.startsWith("met:")) {
      addItem({ tipo: "campo", metrica: { kind: valor.slice(4) as QueryMetric["kind"] } as QueryMetric });
    }
  };

  // Los campos de dominio que el «+» ofrece (los que su descriptor ofrece en `inspector`: sin
  // parámetros); los indicadores van aparte.
  const electoralesLibres = kindsOfrecidosEn("inspector").filter((k) =>
    falta({ tipo: "campo", metrica: { kind: k } as QueryMetric }),
  );
  const indicadoresLibres = indicadores.filter((i) =>
    falta({ tipo: "campo", metrica: { kind: "indicador", codigo: i.codigo } }),
  );
  const relacionesLibres = relacionesOfrecidas().filter((r) => falta({ tipo: "relacion", relacion: r.id }));
  const sinNada =
    electoralesLibres.length === 0 && indicadoresLibres.length === 0 && relacionesLibres.length === 0;

  return (
    <div className="px-3 py-2 border-b border-border flex flex-col gap-1.5">
      <div className="flex items-center gap-1 flex-wrap">
        {/* Las vistas por defecto se eligen en su menú de la cabecera: aquí solo asoma la
            que está activa, para que se vea de dónde sale la selección. */}
        {inspectorPresets(locale).filter((p) => !p.deVista || p.id === presetId).map((p) => {
          const activo = p.id === presetId;
          return (
            <button
              key={p.id}
              onClick={() => setPreset(p.id)}
              title={p.descripcion}
              aria-pressed={activo}
              className={`text-2xs rounded-md px-1.5 py-0.5 border transition-colors ${
                activo
                  ? "bg-accent text-accent-fg border-accent"
                  : "bg-surface-2 text-fg-muted border-border hover:text-fg hover:border-border-strong"
              }`}
            >
              {p.label}
            </button>
          );
        })}
        {!esPreset && (
          <button
            onClick={resetItems}
            title={t("panelesDatos.inspector.selector.restaurarTitulo")}
            className="text-2xs text-fg-subtle hover:text-fg underline underline-offset-2"
          >
            {t("panelesDatos.inspector.selector.restaurar")}
          </button>
        )}
      </div>
      <Select
        className="w-full"
        value=""
        disabled={sinNada}
        onChange={(e) => añadir(e.target.value)}
        title={t("panelesDatos.inspector.selector.anadirTitulo")}
      >
        <option value="">{sinNada ? t("panelesDatos.inspector.selector.todosAnadidos") : t("panelesDatos.inspector.selector.anadir")}</option>
        {electoralesLibres.length > 0 && (
          <optgroup label={t("panelesDatos.inspector.selector.electorales")}>
            {electoralesLibres.map((k) => (
              <option key={k} value={`met:${k}`}>
                {descriptores[k].optionLabel}
              </option>
            ))}
          </optgroup>
        )}
        {indicadoresLibres.length > 0 && (
          <optgroup label={t("panelesDatos.inspector.selector.datos")}>
            {indicadoresLibres.map((i) => (
              <option key={i.codigo} value={`ind:${i.codigo}`}>
                {i.nombre}
              </option>
            ))}
          </optgroup>
        )}
        {relacionesLibres.length > 0 && (
          <optgroup label={t("panelesDatos.inspector.selector.relaciones")}>
            {relacionesLibres.map((r) => (
              <option key={r.id} value={`rel:${r.id}`} title={t(r.claveDescripcion)}>
                {t(r.claveRotulo)}
              </option>
            ))}
          </optgroup>
        )}
      </Select>
    </div>
  );
}
