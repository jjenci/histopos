"use client";

// ─────────────────────────────────────────────────────────────────────────────
// La lista infinita: `useInfiniteQuery` por cursor + `@tanstack/react-virtual`
// para que 36.000 secciones o 87.000 mesas no vivan en el DOM. Cada fila se
// despliega en su ficha (altura variable: el virtualizador mide cada elemento).
// ─────────────────────────────────────────────────────────────────────────────

import { useInfiniteQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { getLista } from "@/lib/agentes/cliente";
import { etiquetaClaseAgente, etiquetaNivelesAgente, mensajeErrorAgentes, nombreDeResumen } from "@/lib/agentes/etiquetas";
import { filtrosAParams, type FiltrosAgentes } from "@/lib/agentes/filtros";
import { TIPO_ENTIDAD } from "@/lib/agentes/registroCliente";
import type { AgenteResumen } from "@/lib/agentes/tipos";
import { textoRangoAnios } from "@/lib/core/historico";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { FichaAgente } from "./FichaAgente";

/** A cuántas filas del final visible se pide la página siguiente (≈ el `overscan`). */
const MARGEN_SIGUIENTE = 10;

export function ListaAgentes({ tipo, filtros }: { tipo: string; filtros: FiltrosAgentes }) {
  // El virtualizador devuelve funciones que el React Compiler no puede memoizar
  // sin dejar la UI rancia: este componente queda fuera del compilador.
  "use no memo";
  const t = useT();
  const locale = useLocale();
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const padreRef = useRef<HTMLDivElement>(null);

  const { data, error, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["agentes", "lista", tipo, filtros, locale],
    queryFn: ({ pageParam }) => getLista(tipo, filtros, pageParam, locale),
    initialPageParam: null as string | null,
    getNextPageParam: (ultima) => ultima.cursor,
  });

  const filas: AgenteResumen[] = data?.pages.flatMap((p) => p.filas) ?? [];
  const total = hasNextPage ? filas.length + 1 : filas.length;

  const virtualizador = useVirtualizer({
    count: total,
    getScrollElement: () => padreRef.current,
    estimateSize: () => 36,
    overscan: 10,
  });

  const items = virtualizador.getVirtualItems();
  const ultimo = items[items.length - 1];
  // La última fila VISIBLE (sin el `overscan`): es la que dice si se está cerca del final.
  const finVisible = virtualizador.range?.endIndex ?? -1;
  useEffect(() => {
    if (!ultimo || !hasNextPage || isFetchingNextPage) return;
    // Defensa: si el contenedor no tiene un alto acotado (crece con su contenido, más
    // alto que la ventana), el virtualizador ve TODAS las filas como visibles y esto
    // pediría página tras página sin que nadie haga scroll. Así fue en /explorador:
    // 36 páginas en un minuto en reposo.
    const el = padreRef.current;
    if (!el || el.clientHeight > window.innerHeight) return;
    if (finVisible >= filas.length - 1 - MARGEN_SIGUIENTE) fetchNextPage();
  }, [ultimo, finVisible, filas.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Cambiar de tipo o de filtros cierra lo desplegado: las fichas serían de otra lista.
  // Por VALOR, no por identidad: `useSearchParams` puede entregar un objeto nuevo en
  // cada render y con él se cerraba la ficha justo después de abrirla.
  const claveFiltros = filtrosAParams(filtros).toString();
  useEffect(() => setAbiertas(new Set()), [tipo, claveFiltros]);

  if (error) {
    return <EmptyState title={t("explorar.lista.noCargada")} hint={mensajeErrorAgentes(error, locale)} />;
  }
  if (isLoading || !data) {
    return (
      <div className="flex-1 grid place-items-center">
        <Spinner />
      </div>
    );
  }
  if (filas.length === 0) return <EmptyState title={t("explorar.lista.vacia")} />;

  const alternar = (urn: string) =>
    setAbiertas((s) => {
      const n = new Set(s);
      if (n.has(urn)) n.delete(urn);
      else n.add(urn);
      return n;
    });

  return (
    <div ref={padreRef} className="flex-1 overflow-auto min-h-0">
      <div style={{ height: virtualizador.getTotalSize(), position: "relative" }}>
        {items.map((v) => {
          const fila = filas[v.index];
          const abierta = fila ? abiertas.has(fila.urn) : false;
          return (
            <div
              key={v.key}
              data-index={v.index}
              ref={virtualizador.measureElement}
              style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${v.start}px)` }}
              className="border-b border-border/60"
            >
              {!fila ? (
                <div className="px-3 py-2 text-xs text-fg-subtle">{t("explorar.lista.cargandoMas")}</div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => alternar(fila.urn)}
                    aria-expanded={abierta}
                    className={`w-full flex items-center gap-2 px-3 py-2 text-left text-xs hover:bg-surface-2/60 max-md:min-h-11 ${
                      abierta ? "bg-surface-2/40" : ""
                    }`}
                  >
                    {abierta ? (
                      <ChevronDown className="h-3 w-3 text-fg-subtle shrink-0" />
                    ) : (
                      <ChevronRight className="h-3 w-3 text-fg-subtle shrink-0" />
                    )}
                    <span data-dato className="text-fg font-medium truncate">
                      {nombreDeResumen(fila, locale)}
                    </span>
                    {fila.clase && <span className="text-2xs text-fg-subtle">{etiquetaClaseAgente(fila.clase, locale)}</span>}
                    {(() => {
                      // Una entidad, su nivel en cada cartografía en el idioma de la página; el resto, su detalle.
                      const detalle =
                        fila.tipo === TIPO_ENTIDAD && fila.niveles ? etiquetaNivelesAgente(fila.niveles, locale) : fila.detalle;
                      return detalle ? (
                        <span data-dato className="text-fg-muted truncate">
                          {detalle}
                        </span>
                      ) : null;
                    })()}
                    {fila.vigencia && fila.vigencia !== "(,)" && (
                      <span className="ml-auto text-2xs text-fg-subtle whitespace-nowrap" title={fila.vigencia}>
                        {textoRangoAnios(fila.vigencia, locale)}
                      </span>
                    )}
                  </button>
                  {abierta && (
                    <div className="bg-surface-1 border-t border-border/60">
                      <FichaAgente urn={fila.urn} filtros={filtros} abiertaPorDefecto={null} />
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
