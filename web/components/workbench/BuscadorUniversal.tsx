"use client";

/* @floating-ui expone sus setters de ref (`refs.setFloating`) para usarse durante
   el render: es su API documentada. La regla react-hooks/refs no lo contempla, así
   que se desactiva en este archivo, igual que en `components/ui/Popover.tsx`. */
/* eslint-disable react-hooks/refs */


// La puerta única: ⌘K / Ctrl+K abre un buscador sobre ubicaciones e indicadores y
// lleva la vista a lo elegido.
//
// Antes, llegar a un municipio concreto exigía saber su provincia y bajar por el
// mapa a base de clics; y cambiar de dato, saber en qué sección del sidebar vivía
// el gestor. Lo hallado sale de `/api/ubicaciones?q=` y del catálogo de
// indicadores (`useBuscar`). Una ubicación se abre por su camino servido, en su
// nivel, dentro de su padre y seleccionada (`lib/vista/abrirUbicacion.ts`), con la
// misma regla para cualquier nivel y país (fase 3, C12c); un indicador, con la
// acción de las fichas de la barra (`verDato`).

import { useEffect, useMemo, useRef, useState } from "react";
import { FloatingFocusManager, useFloating } from "@floating-ui/react";
import { Search, MapPin, BarChart3, Loader2 } from "lucide-react";
import { codigoVisible, detalleUbicacion, useBuscar, type ResultadoBusqueda } from "@/lib/query/useBuscar";
import { useAppStore } from "@/lib/store";
import { aplicarVistaDeUbicacion, vistaDeUbicacion } from "@/lib/vista/abrirUbicacion";
import { cn } from "@/components/ui/cn";
import { OBJETIVO_TACTIL } from "@/components/ui/objetivoTactil";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { useLocale, useT } from "@/lib/i18n/navegacion";

export default function BuscadorUniversal() {
  const t = useT();
  const locale = useLocale();
  const [abierto, setAbierto] = useState(false);
  // El contexto que necesita `FloatingFocusManager`: el diálogo se anunciaba
  // `aria-modal` pero el tabulador seguía saliéndose a la página de detrás, y al
  // cerrarlo el foco no volvía a donde estaba.
  const { refs: refsFlotante, context: ctxFlotante } = useFloating({ open: abierto });
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const verDato = useAppStore((s) => s.verDato);
  const hierarchy = useAppStore((s) => s.hierarchy);
  const { data, isFetching } = useBuscar(q);
  // Solo lo que se puede abrir: una ubicación sin nivel en la jerarquía (una región M49) no se ofrece.
  const resultados = useMemo(
    () => (data ?? []).filter((r) => r.tipo === "indicador" || vistaDeUbicacion(hierarchy, r) !== null),
    [data, hierarchy],
  );

  // Abrir SIEMPRE deja el diálogo en blanco: el buscador no es un historial, y
  // reencontrarse lo escrito la vez anterior obliga a borrarlo antes de escribir.
  const abrir = () => {
    setQ("");
    setCursor(0);
    setAbierto(true);
  };
  const cerrar = () => setAbierto(false);

  // ⌘K / Ctrl+K desde cualquier sitio; Esc cierra.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAbierto((v) => {
          if (!v) {
            setQ("");
            setCursor(0);
          }
          return !v;
        });
      } else if (e.key === "Escape") {
        setAbierto(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (abierto) inputRef.current?.focus();
  }, [abierto]);

  const elegir = (r: ResultadoBusqueda) => {
    if (r.tipo === "indicador") {
      // Si ya está entre los datos elegidos, vuelve con su recorte; si no, se añade.
      verDato({ kind: "indicador", codigo: r.codigo });
    } else {
      // Con la jerarquía del momento de elegir (la efectiva, la del store).
      const v = vistaDeUbicacion(useAppStore.getState().hierarchy, r);
      if (v) useAppStore.setState((s) => aplicarVistaDeUbicacion(s, v));
    }
    cerrar();
  };

  return (
    <>
      <button
        type="button"
        // Registrar el disparador como referencia flotante es lo que permite a
        // `FloatingFocusManager` DEVOLVER aquí el foco al cerrar. Sin esto el
        // diálogo atrapaba bien el tabulador pero al pulsar Esc el foco caía al
        // `body`, y quien navega con teclado tenía que recorrerlo todo otra vez.
        ref={refsFlotante.setReference}
        onClick={abrir}
        title={t("workbench.buscador.ayuda")}
        className={`inline-flex items-center gap-2 h-7 rounded-md border border-border bg-surface-2 pl-2 pr-1.5 text-xs text-fg-subtle hover:border-border-strong hover:text-fg transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${OBJETIVO_TACTIL}`}
      >
        <Search className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{t("workbench.buscador.boton")}</span>
        {/* El atajo no sirve en táctil y ocupaba sitio en la fila 1 de la cabecera móvil (§8). */}
        <kbd className="max-sm:hidden rounded border border-border px-1 text-2xs num text-fg-subtle">
          {"⌘K"}
        </kbd>
      </button>

      {abierto && (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center bg-(--velo) pt-[12vh] px-4"
          onClick={cerrar}
        >
          <FloatingFocusManager context={ctxFlotante} modal initialFocus={inputRef}>
          <div
            ref={refsFlotante.setFloating}
            role="dialog"
            aria-modal="true"
            aria-label={t("workbench.buscador.dialogo")}
            className="w-full max-w-lg overflow-hidden rounded-xl border border-border-strong bg-surface-0 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-border px-3">
              <Search className="h-4 w-4 shrink-0 text-fg-subtle" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  // Lo escrito cambia: la selección vuelve al primero, que es el
                  // mejor resultado.
                  setCursor(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setCursor((c) => Math.min(resultados.length - 1, c + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setCursor((c) => Math.max(0, c - 1));
                  } else if (e.key === "Enter" && resultados[cursor]) {
                    e.preventDefault();
                    elegir(resultados[cursor]);
                  }
                }}
                placeholder={t("workbench.buscador.placeholder")}
                aria-label={t("workbench.buscador.queBuscar")}
                className="h-11 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-subtle"
              />
              {isFetching && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-fg-subtle" />}
            </div>

            <ul className="max-h-80 overflow-auto py-1" role="listbox">
              {q.trim().length < 2 ? (
                <Vacio texto={t("workbench.buscador.minimo")} />
              ) : resultados.length === 0 && !isFetching ? (
                <Vacio texto={t("workbench.buscador.nada", { q: q.trim() })} />
              ) : (
                resultados.map((r, i) => {
                  const Icon = r.tipo === "indicador" ? BarChart3 : MapPin;
                  const detalle = r.tipo === "indicador" ? r.detalle : detalleUbicacion(r, locale);
                  return (
                    <li key={`${r.tipo}:${r.tipo === "indicador" ? r.codigo : r.clave}`} role="option" aria-selected={i === cursor}>
                      <button
                        type="button"
                        onMouseEnter={() => setCursor(i)}
                        onClick={() => elegir(r)}
                        className={cn(
                          "flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs",
                          i === cursor ? "bg-surface-2 text-fg" : "text-fg-muted hover:text-fg",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0 text-fg-subtle" />
                        <span className="truncate font-medium text-fg">
                          {r.tipo === "indicador"
                            ? etiquetaCatalogo("indicador", r.codigo, "nombre", r.nombre, locale)
                            : r.nombre}
                        </span>
                        {detalle && (
                          <span className="truncate text-2xs text-fg-subtle">{detalle}</span>
                        )}
                        <span className="ml-auto shrink-0 text-2xs num text-fg-subtle">
                          {codigoVisible(r)}
                        </span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>

            <p className="border-t border-border px-3 py-1.5 text-2xs text-fg-subtle">
              {t("workbench.buscador.teclas")}
            </p>
          </div>
          </FloatingFocusManager>
        </div>
      )}
    </>
  );
}

function Vacio({ texto }: { texto: string }) {
  return <li className="px-3 py-3 text-xs text-fg-subtle">{texto}</li>;
}
