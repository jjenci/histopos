"use client";

// La lista de un tipo de agente con los cuatro ejes de filtro en la URL.

import { useQuery } from "@tanstack/react-query";
import { Suspense } from "react";
import { BarraFiltros } from "@/components/explorador/BarraFiltros";
import { ListaAgentes } from "@/components/explorador/ListaAgentes";
import { Spinner } from "@/components/ui/Spinner";
import { getTipos } from "@/lib/agentes/cliente";
import { etiquetaTipoAgente } from "@/lib/agentes/etiquetas";
import { TIPO_ENTIDAD } from "@/lib/agentes/registroCliente";
import { useFiltrosUrl } from "@/lib/agentes/useFiltrosUrl";
import { formatearNumero } from "@/lib/i18n/formato";
import { useLocale, useT } from "@/lib/i18n/navegacion";

function Explorador() {
  const t = useT();
  const locale = useLocale();
  const { tipo, filtros, escribir, limpiar } = useFiltrosUrl();
  const { data: tipos } = useQuery({ queryKey: ["agentes", "tipos"], queryFn: getTipos, staleTime: 5 * 60_000 });
  const actual = tipos?.find((x) => x.clave === tipo);
  // El padre va en otra letra, dentro de la frase: se parte por su marca y no por palabras.
  const [antesPadre, despuesPadre] = t("explorar.lista.dentroDe", { padre: "{padre}" }).split("{padre}");

  return (
    <main className="flex-1 flex flex-col min-h-0">
      <BarraFiltros filtros={filtros} esEntidad={tipo === TIPO_ENTIDAD} onCambio={escribir} onLimpiar={limpiar} />
      <div className="shrink-0 flex items-baseline gap-2 px-3 py-1.5 border-b border-border text-xs">
        <span className="font-semibold text-fg">
          {actual ? etiquetaTipoAgente(actual.clave, "label_plur", actual.label_plur, locale) : tipo}
        </span>
        {actual?.filas_estimadas != null && (
          <span className="text-fg-subtle" title={t("explorar.lista.estimadoTitulo")}>
            {t("explorar.lista.estimado", { n: formatearNumero(actual.filas_estimadas, undefined, locale) })}
          </span>
        )}
        {filtros.padre && (
          <span className="text-fg-muted">
            {antesPadre}
            <span data-dato className="font-mono">
              {filtros.padre}
            </span>
            {despuesPadre}
          </span>
        )}
        <span className="ml-auto text-fg-subtle">
          {actual && etiquetaTipoAgente(actual.clave, "descripcion", actual.descripcion, locale)}
        </span>
      </div>
      <ListaAgentes tipo={tipo} filtros={filtros} />
    </main>
  );
}

export default function ExploradorPage() {
  return (
    <Suspense
      fallback={
        <main className="flex-1 grid place-items-center">
          <Spinner />
        </main>
      }
    >
      <Explorador />
    </Suspense>
  );
}
