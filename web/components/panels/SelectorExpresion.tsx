"use client";

// Selector de la EXPRESIÓN de un indicador por ejes: un desplegable por dimensión
// (normalización, conversión, precios…) en vez de una lista plana de combinaciones.
// Las reglas viven en `lib/core/facetasExpresion.ts`; aquí solo se pintan.
//
// Dos modos:
//   · «filas»  (Gestor de datos): «Eje  [valor ▾]» por fila, el rótulo resultante con
//     su unidad debajo y, si las dimensiones no existen en el catálogo, un aviso.
//   · «inline» (MetricPicker de la Tabla, Consultas, Dispersión): los desplegables en
//     línea, con el nombre del eje en `title`, y un «×» para volver a la de defecto.
//
// Lo que se emite son las dimensiones EXACTAS de una expresión del catálogo, o `null`
// para la automática: el mismo contrato que tenía el desplegable plano.

import { useId, useMemo } from "react";
import { X } from "lucide-react";
import { AUSENTE, elegirExpresion, facetasDe, type ContextoFacetas } from "@/lib/core/facetasExpresion";
import type { Dimensiones } from "@/lib/core/claveIndicador";
import type { IndicadorDisponible, VocabularioDimensiones } from "@/lib/types";
import { Select } from "@/components/ui/Select";
import { cn } from "@/components/ui/cn";
import { Aviso } from "@/components/ui/Aviso";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { etiquetaUnidad } from "@/lib/i18n/catalogo";
import { expresionesPintadas, nombreNivel as nombreDelNivel, vocabularioPintado } from "./pintadoDatos";
import { useAppStore } from "@/lib/store";

// Como los campos del MetricPicker en el que va (Consultas, Tabla, Dispersión). Sin color de
// texto: lo pone cada uso (tenue mientras la expresión es la automática).
const inputCls = "border border-control rounded px-1 py-0.5 bg-surface-1 text-2xs";

export interface SelectorExpresionProps {
  indicador: Pick<IndicadorDisponible, "codigo" | "expresiones" | "expresionDefecto">;
  vocabulario: VocabularioDimensiones;
  /** `null`/`undefined` = automática: el servidor sirve la expresión por defecto. */
  dimensiones: Dimensiones | null | undefined;
  /** Nivel activo: las opciones que no publican en él salen deshabilitadas. */
  nivel?: string | null;
  /** Expresiones que publica la fuente elegida: las demás opciones llevan una nota. */
  publicadas?: ReadonlySet<string> | null;
  /** Nombre de la fuente elegida, para esa nota. */
  nombreFuente?: string | null;
  onChange: (dims: Dimensiones | null) => void;
  modo: "filas" | "inline";
}

export default function SelectorExpresion({
  indicador,
  vocabulario,
  dimensiones,
  nivel,
  publicadas,
  nombreFuente,
  onChange,
  modo,
}: SelectorExpresionProps) {
  const t = useT();
  const locale = useLocale();
  const id = useId();
  // Identidades iguales; solo cambian los textos que se pintan.
  const vocabularioVisto = vocabularioPintado(vocabulario, locale);
  const expresionesVistas = expresionesPintadas(indicador.expresiones, vocabularioVisto, locale);
  const hierarchy = useAppStore((s) => s.hierarchy);
  const nombreDeNivel = nivel ? nombreDelNivel(nivel, locale, hierarchy) : null;
  const ctx: ContextoFacetas = useMemo(
    () => ({
      // Una ficha sin expresiones (catálogo anterior a la 084) no tiene nada que elegir.
      expresiones: expresionesVistas ?? [],
      vocabulario: vocabularioVisto,
      nivel: nivel ?? null,
      nombreNivel: nombreDeNivel,
      expresionDefecto: indicador.expresionDefecto ?? null,
      publicadas: publicadas ?? null,
      nombreFuente: nombreFuente ?? null,
    }),
    [expresionesVistas, indicador.expresionDefecto, vocabularioVisto, nivel, nombreDeNivel, publicadas, nombreFuente],
  );
  const estado = useMemo(() => facetasDe(ctx, dimensiones ?? null, locale), [ctx, dimensiones, locale]);
  if (estado.facetas.length === 0) return null;

  // Desde dónde se mide la cercanía: lo que se ve (la de defecto en automática).
  const desde = estado.actual?.dimensiones ?? dimensiones ?? null;
  const elegir = (eje: string, valor: string) => {
    const x = elegirExpresion(ctx, desde, eje, valor);
    if (x) onChange({ ...x.dimensiones });
  };

  const opciones = (eje: string) =>
    estado.facetas
      .find((f) => f.eje === eje)!
      .opciones.map((o) => (
        <option key={o.valor} value={o.valor} disabled={!!o.motivo} title={o.motivo ?? o.nota}>
          {o.etiqueta}
          {o.motivo ? ` — ${o.motivo}` : o.nota ? ` — ${o.nota}` : ""}
        </option>
      ));
  const valorActivo = (eje: string) =>
    estado.facetas.find((f) => f.eje === eje)!.opciones.find((o) => o.activa)?.valor ?? AUSENTE;

  if (modo === "inline") {
    return (
      <>
        {estado.facetas.map((f) => (
          <select
            key={f.eje}
            className={cn(inputCls, estado.automatica ? "text-fg-subtle" : "text-fg")}
            value={valorActivo(f.eje)}
            onChange={(e) => elegir(f.eje, e.target.value)}
            title={f.nombre}
            aria-label={f.nombre}
          >
            {opciones(f.eje)}
          </select>
        ))}
        {!estado.automatica && (
          <button
            type="button"
            onClick={() => onChange(null)}
            title={t("panelesDatos.expresion.porDefecto")}
            aria-label={t("panelesDatos.expresion.porDefecto")}
            className="text-fg-subtle hover:text-danger leading-none px-0.5"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </>
    );
  }

  return (
    <fieldset className="space-y-1">
      <legend className="sr-only">{t("panelesDatos.expresion.leyenda")}</legend>
      {estado.facetas.map((f) => (
        <div key={f.eje} className="flex items-center gap-2">
          <label
            htmlFor={`${id}-${f.eje}`}
            title={f.nombre}
            className="w-24 shrink-0 text-2xs text-fg-subtle truncate"
          >
            {f.nombre}
          </label>
          <span className="flex-1 min-w-0 [&>span]:w-full">
            <Select
              id={`${id}-${f.eje}`}
              className={cn("w-full", estado.automatica && "text-fg-subtle")}
              value={valorActivo(f.eje)}
              onChange={(e) => elegir(f.eje, e.target.value)}
            >
              {opciones(f.eje)}
            </Select>
          </span>
        </div>
      ))}
      {estado.actual && (
        <p className="text-2xs text-fg-subtle leading-snug" aria-live="polite">
          {t(estado.automatica ? "panelesDatos.expresion.automaticaCon" : "panelesDatos.expresion.igualA", {
            expresion: estado.actual.label,
          })}
          {estado.actual.unidad ? ` — ${etiquetaUnidad(estado.actual.unidad, locale)}` : ""}
          {!estado.automatica && (
            <>
              {" · "}
              <button type="button" className="underline hover:text-fg" onClick={() => onChange(null)}>
                {t("panelesDatos.expresion.automatica")}
              </button>
            </>
          )}
        </p>
      )}
      {estado.huerfana && (
        <div role="status">
          <Aviso tono="warning" compacto className="leading-snug">
            {t("panelesDatos.expresion.huerfana")}{" "}
            <button type="button" className="underline" onClick={() => onChange(null)}>
              {t("panelesDatos.expresion.volverAutomatica")}
            </button>
          </Aviso>
        </div>
      )}
    </fieldset>
  );
}
