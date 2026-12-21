"use client";

// Los cuatro ejes, en una barra: tiempo, agente (búsqueda y clase), datos
// (fuente e indicador) y relaciones. Se aplican a la lista y a todas las
// facetas a la vez, y viajan en la URL.
//
// En móvil (§8, regla 5) la barra se pliega tras «Filtros (N)»: siete campos de ancho fijo
// eran cuatro filas a 390 px antes del primer resultado. Arranca abierta si hay algún filtro
// puesto (se está filtrando: que se vea con qué) y plegada si no. Los campos ocupan el
// ancho entero por debajo de `sm`.

import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Search, X } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { getTiposRelacion } from "@/lib/agentes/cliente";
import { etiquetaGrupoRelacion, etiquetaTipoRelacion } from "@/lib/agentes/etiquetas";
import { hayFiltros, numFiltros, type FiltrosAgentes } from "@/lib/agentes/filtros";
import type { TipoRelacionAgente } from "@/lib/agentes/tipos";
import { useLocale, useT } from "@/lib/i18n/navegacion";

const CLASES = [
  { valor: "", clave: "explorador.filtros.clases.todas" },
  { valor: "territorio", clave: "explorador.filtros.clases.territorio" },
  { valor: "asentamiento", clave: "explorador.filtros.clases.asentamiento" },
  { valor: "agrupacion", clave: "explorador.filtros.clases.agrupacion" },
] as const;

function Campo({
  label,
  children,
  ancho = "w-32",
}: {
  label: string;
  children: React.ReactNode;
  ancho?: string;
}) {
  return (
    <label className={`flex flex-col gap-0.5 text-2xs uppercase tracking-wide text-fg-subtle max-sm:w-full ${ancho}`}>
      {label}
      {children}
    </label>
  );
}

const INPUT = "border border-border rounded px-1.5 py-1 bg-surface-1 text-fg text-xs normal-case tracking-normal max-sm:min-h-10";

/** Un input que escribe en la URL al soltar (Enter o blur), no en cada tecla:
 *  cada cambio relanza la lista y sus facetas. El padre lo remonta con `key`
 *  cuando el valor de la URL cambia por otro camino (limpiar, enlace). */
function Texto({
  valor,
  onCambio,
  placeholder,
  tipo = "text",
}: {
  valor: string | number | null;
  onCambio: (v: string) => void;
  placeholder?: string;
  tipo?: "text" | "number";
}) {
  const [local, setLocal] = useState(valor == null ? "" : String(valor));
  return (
    <input
      type={tipo}
      className={INPUT}
      value={local}
      placeholder={placeholder}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={() => onCambio(local)}
      onKeyDown={(e) => e.key === "Enter" && onCambio(local)}
    />
  );
}

/** El tipo de relación, de un desplegable con los vocabularios de la BD agrupados por
 *  la parte del modelo que los guarda. Si la lista no llega, vuelve a ser texto libre:
 *  el filtro sigue sirviendo a quien sepa la clave. Un valor de la URL que la lista no
 *  trae (un enlace viejo) se conserva como opción en vez de borrarse en silencio. */
function SelectorRelacion({ valor, onCambio }: { valor: string | null; onCambio: (v: string | null) => void }) {
  const t = useT();
  const locale = useLocale();
  const { data: tipos = [], isError } = useQuery({
    queryKey: ["agentes", "tipos-relacion"],
    queryFn: getTiposRelacion,
    staleTime: 5 * 60_000,
  });
  if (isError) {
    return (
      <Texto
        key={String(valor ?? "")}
        valor={valor}
        placeholder={t("explorador.filtros.relacionPlaceholder")}
        onCambio={(v) => onCambio(v || null)}
      />
    );
  }
  const grupos = new Map<string, TipoRelacionAgente[]>();
  for (const tr of tipos) grupos.set(tr.grupo, [...(grupos.get(tr.grupo) ?? []), tr]);
  const desconocido = valor !== null && !tipos.some((tr) => tr.clave === valor);
  return (
    <select className={INPUT} value={valor ?? ""} onChange={(e) => onCambio(e.target.value || null)}>
      <option value="">{t("explorador.filtros.relacionTodas")}</option>
      {desconocido && <option value={valor}>{valor}</option>}
      {[...grupos].map(([grupo, ts]) => (
        <optgroup key={grupo} label={etiquetaGrupoRelacion(grupo, locale)}>
          {ts.map((tr) => (
            <option key={tr.clave} value={tr.clave}>
              {etiquetaTipoRelacion(tr, locale)}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export function BarraFiltros({
  filtros,
  esEntidad,
  onCambio,
  onLimpiar,
}: {
  filtros: FiltrosAgentes;
  esEntidad: boolean;
  onCambio: (c: Partial<FiltrosAgentes>) => void;
  onLimpiar: () => void;
}) {
  const t = useT();
  const anyo = (v: string) => (v.trim() === "" ? null : Number(v));
  const n = numFiltros(filtros);
  // Plegada o no SOLO cuenta por debajo de `sm`: el CSS la enseña siempre desde ahí.
  const [abierta, setAbierta] = useState(() => n > 0);
  const idCampos = useId();
  return (
    <div className="border-b border-border bg-surface-0">
      <button
        type="button"
        aria-expanded={abierta}
        aria-controls={idCampos}
        title={abierta ? t("explorador.filtros.ocultar") : t("explorador.filtros.mostrar")}
        onClick={() => setAbierta((v) => !v)}
        className="sm:hidden flex w-full min-h-11 items-center gap-2 px-3 text-left text-xs font-medium text-fg hover:bg-surface-2/60"
      >
        <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-fg-subtle transition-transform", abierta && "rotate-180")} aria-hidden />
        {n > 0 ? t("explorador.filtros.plegadosN", { n }) : t("explorador.filtros.plegados")}
      </button>
      <div
        id={idCampos}
        className={cn("flex flex-wrap items-end gap-2 px-3 py-2 max-sm:pt-0", !abierta && "max-sm:hidden")}
      >
        <Campo label={t("explorador.filtros.buscar")} ancho="w-52">
          <div className="relative">
            <Search className="absolute left-1.5 top-1.5 h-3 w-3 text-fg-subtle max-sm:top-3.5" aria-hidden />
            <div className="[&>input]:pl-5 [&>input]:w-full">
              <Texto
                key={String(filtros.q ?? "")}
                valor={filtros.q}
                placeholder={t("explorador.filtros.buscarPlaceholder")}
                onCambio={(v) => onCambio({ q: v || null })}
              />
            </div>
          </div>
        </Campo>
        <Campo label={t("explorador.filtros.desde")} ancho="w-24">
          <Texto key={String(filtros.desde ?? "")} tipo="number" valor={filtros.desde} onCambio={(v) => onCambio({ desde: anyo(v) })} />
        </Campo>
        <Campo label={t("explorador.filtros.hasta")} ancho="w-24">
          <Texto key={String(filtros.hasta ?? "")} tipo="number" valor={filtros.hasta} onCambio={(v) => onCambio({ hasta: anyo(v) })} />
        </Campo>
        {esEntidad && (
          <Campo label={t("explorador.filtros.clase")} ancho="w-36">
            <select
              className={INPUT}
              value={filtros.clase ?? ""}
              onChange={(e) => onCambio({ clase: e.target.value || null })}
            >
              {CLASES.map((c) => (
                <option key={c.valor} value={c.valor}>
                  {t(c.clave)}
                </option>
              ))}
            </select>
          </Campo>
        )}
        <Campo label={t("explorador.filtros.fuente")} ancho="w-40">
          <Texto
            key={String(filtros.fuente ?? "")}
            valor={filtros.fuente}
            placeholder={t("explorador.filtros.fuentePlaceholder")}
            onCambio={(v) => onCambio({ fuente: v || null })}
          />
        </Campo>
        <Campo label={t("explorador.filtros.indicador")} ancho="w-36">
          <Texto
            key={String(filtros.indicador ?? "")}
            valor={filtros.indicador}
            placeholder={t("explorador.filtros.indicadorPlaceholder")}
            onCambio={(v) => onCambio({ indicador: v || null })}
          />
        </Campo>
        <Campo label={t("explorador.filtros.relacion")} ancho="w-44">
          <SelectorRelacion valor={filtros.relacion} onCambio={(v) => onCambio({ relacion: v })} />
        </Campo>
        {hayFiltros(filtros) && (
          <Button size="sm" onClick={onLimpiar} title={t("explorador.filtros.limpiarTitulo")}>
            <X className="h-3 w-3" aria-hidden /> {t("explorador.filtros.limpiar")}
          </Button>
        )}
      </div>
    </div>
  );
}
