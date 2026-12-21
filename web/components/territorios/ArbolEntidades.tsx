"use client";

// Columna izquierda: cartografía, fecha, buscador y árbol perezoso de la jerarquía
// de esa cartografía. Un clic abre la entidad; el despliegue pide sus hijos.

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Plus, Search } from "lucide-react";
import { Select } from "@/components/ui/Select";
import { nombreFuente, ordenarFuentes, parseVigencia, textoVigencia, vigenteEn } from "@/lib/core/territorios";
import { formatearNumero } from "@/lib/i18n/formato";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { NodoArbol } from "@/lib/territorios/consulta";
import { useArbol, useBuscar, useFuentes } from "./datos";
import { useTerritorios } from "./contexto";
import { etiquetaTipoEntidad } from "./comun";

export function ArbolEntidades({ onNueva }: { onNueva: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { sel, fuente, cartografias } = useTerritorios();
  const { data: fuentes } = useFuentes(sel.fecha);
  const [q, setQ] = useState("");
  const [deb, setDeb] = useState("");
  useEffect(() => {
    const espera = setTimeout(() => setDeb(q), 250);
    return () => clearTimeout(espera);
  }, [q]);
  const { data: resultados = [], isFetching } = useBuscar(deb);
  // `cartografias` llega en la misma respuesta que `fuentes`: nunca se ordena sin catálogo.
  const fuenteArbol = fuente ?? ordenarFuentes(fuentes?.jerarquia.map((f) => f.fuente_id) ?? [], cartografias)[0] ?? null;
  const { data: raices, isLoading } = useArbol(null, fuenteArbol, sel.fecha);

  return (
    <div className="flex flex-col min-h-0 h-full">
      <div className="flex flex-col gap-2 p-3 border-b border-border">
        <div className="flex items-center gap-2">
          <label className="text-xs text-fg-subtle w-14">{t("territorios.arbol.fuente")}</label>
          <Select
            value={fuenteArbol ?? ""}
            onChange={(e) => sel.setFuente(e.target.value)}
            className="w-full"
            aria-label={t("territorios.arbol.cartografia")}
          >
            {ordenarFuentes(fuentes?.jerarquia.map((f) => f.fuente_id) ?? [], cartografias).map((f) => {
              const aristas = fuentes?.jerarquia.find((x) => x.fuente_id === f)?.aristas;
              return (
                <option key={f} value={f}>
                  {nombreFuente(f, cartografias, locale)} ({aristas === undefined ? undefined : formatearNumero(aristas, undefined, locale)})
                </option>
              );
            })}
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-fg-subtle w-14" htmlFor="fecha-territorios">{t("territorios.arbol.fecha")}</label>
          <input
            id="fecha-territorios"
            type="date"
            value={sel.fecha}
            onChange={(e) => e.target.value && sel.setFecha(e.target.value)}
            className="h-7 rounded-md border border-border bg-surface-2 px-2 text-xs text-fg"
          />
        </div>
        <div className="relative">
          <Search size={12} className="absolute left-2 top-2 text-fg-subtle" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("territorios.arbol.buscar")}
            aria-label={t("territorios.arbol.buscarEtiqueta")}
            className="h-7 w-full rounded-md border border-border bg-surface-2 pl-6 pr-2 text-xs text-fg"
          />
        </div>
        <button onClick={onNueva} className="self-start text-xs text-accent hover:underline inline-flex items-center gap-1">
          <Plus size={12} /> {t("territorios.arbol.nueva")}
        </button>
      </div>

      <div className="flex-1 overflow-auto p-1 text-sm">
        {deb.trim().length >= 2 ? (
          <ul>
            {isFetching && resultados.length === 0 && <li className="px-2 py-1 text-xs text-fg-subtle">{t("territorios.comun.buscando")}</li>}
            {!isFetching && resultados.length === 0 && <li className="px-2 py-1 text-xs text-fg-subtle">{t("territorios.comun.sinResultados")}</li>}
            {resultados.map((r) => (
              <li key={r.id}>
                <button
                  onClick={() => sel.seleccionar(r.id)}
                  className={`w-full text-left rounded px-2 py-1 hover:bg-surface-2 ${sel.entidad === r.id ? "bg-accent-soft" : ""}`}
                >
                  <div className="text-fg truncate">{r.nombre}</div>
                  <div className="text-2xs text-fg-subtle truncate">
                    {r.detalle ?? etiquetaTipoEntidad(r.tipo, t)} · {textoVigencia(parseVigencia(r.vigencia), locale)}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        ) : isLoading ? (
          <p className="px-2 py-1 text-xs text-fg-subtle">{t("territorios.comun.cargando")}</p>
        ) : (
          <ul role="tree" aria-label={t("territorios.arbol.jerarquia")}>
            {raices?.nodos.map((n) => <Nodo key={n.id} nodo={n} fuente={fuenteArbol!} nivel={0} />)}
            {raices?.truncado && <li className="px-2 py-1 text-xs text-fg-subtle">{t("territorios.arbol.truncado")}</li>}
            {raices?.nodos.length === 0 && <li className="px-2 py-1 text-xs text-fg-subtle">{t("territorios.arbol.sinJerarquia")}</li>}
          </ul>
        )}
      </div>
    </div>
  );
}

function Nodo({ nodo, fuente, nivel }: { nodo: NodoArbol; fuente: string; nivel: number }) {
  const t = useT();
  const { sel } = useTerritorios();
  const [abierto, setAbierto] = useState(false);
  const { data, isLoading } = useArbol(nodo.id, fuente, sel.fecha, abierto);
  const activo = sel.entidad === nodo.id;
  const vivo = vigenteEn(parseVigencia(nodo.vigencia), sel.fecha);
  return (
    <li role="treeitem" aria-expanded={nodo.n_hijos > 0 ? abierto : undefined} aria-selected={activo}>
      <div className={`flex items-center rounded ${activo ? "bg-accent-soft" : "hover:bg-surface-2"}`} style={{ paddingLeft: nivel * 12 }}>
        {nodo.n_hijos > 0 ? (
          <button onClick={() => setAbierto(!abierto)} className="p-1 text-fg-subtle hover:text-fg" aria-label={abierto ? t("territorios.arbol.plegar") : t("territorios.arbol.desplegar")}>
            {abierto ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        ) : (
          <span className="w-5" />
        )}
        <button onClick={() => sel.seleccionar(nodo.id)} className={`flex-1 text-left truncate py-0.5 pr-2 ${vivo ? "text-fg" : "text-fg-subtle line-through"}`}>
          {nodo.nombre}
          {nodo.n_hijos > 0 && <span className="text-2xs text-fg-subtle"> · {nodo.n_hijos}</span>}
        </button>
      </div>
      {abierto && (
        <ul role="group">
          {isLoading && <li className="text-xs text-fg-subtle" style={{ paddingLeft: (nivel + 1) * 12 + 20 }}>{t("territorios.comun.cargando")}</li>}
          {data?.nodos.map((n) => <Nodo key={n.id} nodo={n} fuente={fuente} nivel={nivel + 1} />)}
          {data?.truncado && (
            <li className="text-xs text-fg-subtle" style={{ paddingLeft: (nivel + 1) * 12 + 20 }}>{t("territorios.arbol.truncado")}</li>
          )}
        </ul>
      )}
    </li>
  );
}
