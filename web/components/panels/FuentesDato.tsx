"use client";

// El bloque «Fuente» del Gestor: de qué dataset (y de qué edición) sale el dato y, si
// se quiere, varias fuentes a la vez por orden de prioridad (`lib/core/fuentes.ts`).
//
// Presentacional: todo llega por props y todo sale por callbacks, así se prueba sin
// store. Con una sola fuente se ve exactamente como antes (los dos selectores) más el
// botón para añadir otra; con varias, una fila por fuente con su prioridad, su trama
// en el mapa, su edición, su licencia y su estado.
//
// Con una fuente elegida, debajo va lo que PUBLICA (`lib/core/expresionesFuente.ts`):
// un chip por expresión con sus años, para pasar a cualquiera de un clic. Así se
// descubre que Maddison da la población como «estimación histórica».

import { useAppStore } from "@/lib/store";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { Select } from "@/components/ui/Select";
import { Tooltip } from "@/components/ui/Tooltip";
import MarcaFuente from "@/components/ui/MarcaFuente";
import { cn } from "@/components/ui/cn";
import { Aviso } from "@/components/ui/Aviso";
import { marcasLicencia, type FlagsLicencia } from "@/lib/core/licencias";
import { CHIP_PULSADO, CHIP_SUELTO } from "@/components/ui/chips";
import { publicaActiva, textoRangos, type ExpresionDeFuente } from "@/lib/core/expresionesFuente";
import type { Dimensiones } from "@/lib/core/claveIndicador";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { etiquetaUnidad } from "@/lib/i18n/catalogo";
import { listaNiveles, nombreNivel } from "./pintadoDatos";
import {
  MAX_FUENTES,
  patronDe,
  textosEstado,
  type DatasetFuente,
  type EstadoFuente,
  type FuenteElegida,
  type OpcionFuente,
} from "@/lib/core/fuentes";

/** Una fuente de la lista, ya resuelta contra el catálogo. */
export interface FilaFuenteVista {
  id: string;
  nombre: string;
  niveles: string[];
  /** Unidad de la expresión activa en esta fuente. */
  unidad: string | null;
  licencia: FlagsLicencia | null;
  /** Ediciones de su dataset (la vigente primero). */
  ediciones: { sourceId: string; etiqueta: string }[];
  /** Edición fijada (`null` = la vigente). */
  edicion: string | null;
  estado?: EstadoFuente;
  /** Por qué no aporta, más preciso que el estado («no cubre 2023»). */
  motivo?: string;
  /** Territorios que aporta al nivel activo. */
  recuento?: number;
}

export interface FuentesDatoProps {
  /** Datasets del indicador (para el modo de una sola fuente). */
  datasets: DatasetFuente[];
  /** Primaria tal como está en el dato (`dataset`/edición fijada). */
  dataset: string | null;
  fijado: string | null;
  /** Con dos o más, se enseña la lista; con menos, los dos selectores de siempre. */
  filas: FilaFuenteVista[];
  /** Candidatas para «Añadir fuente», con su motivo si no se pueden añadir. */
  opciones: OpcionFuente[];
  /** `false` oculta el botón de añadir (nivel Mundo, dato sin alternativas). */
  puedeAnadir: boolean;
  /**
   * Se está contrastando por fuente (eje «fuente»): la A es la primaria sola y las
   * demás de la lista no se combinan. Se dice, en vez de dejarlas mudas.
   */
  pausadas?: boolean;
  /**
   * Expresiones que publica el dataset elegido (modo de una sola fuente). Vacío o
   * ausente = no se enseñan (fuente automática, o indicador con una sola expresión).
   */
  expresiones?: readonly ExpresionDeFuente[];
  /** Nivel activo, para el aviso de que la fuente no publica la expresión activa. */
  nivel?: string;
  /** Datasets que no publican la expresión activa al nivel activo: se dice en su opción. */
  sinExpresion?: ReadonlySet<string>;
  onExpresion?: (dims: Dimensiones) => void;
  onDataset: (codigo: string | null) => void;
  onVintage: (sourceId: string | null) => void;
  onEdicion: (id: string, sourceId: string | null) => void;
  onAnadir: (f: FuenteElegida) => void;
  onQuitar: (id: string) => void;
  onMover: (id: string, delta: -1 | 1) => void;
}

export default function FuentesDato(p: FuentesDatoProps) {
  const t = useT();
  const locale = useLocale();
  const hierarchy = useAppStore((s) => s.hierarchy);
  const varias = p.filas.length > 1;
  const datasetActivo =
    p.datasets.find((d) => d.codigo === p.dataset) ??
    (p.fijado ? p.datasets.find((d) => d.ediciones.some((e) => e.sourceId === p.fijado)) : undefined);

  return (
    <div className="space-y-1.5">
      {varias && p.pausadas && (
        <p role="note" className="text-2xs leading-snug text-fg-subtle">
          {t("panelesDatos.fuentes.pausadas")}
        </p>
      )}
      {varias ? (
        <ol
          aria-label={t("panelesDatos.fuentes.ordenAria")}
          className={cn("space-y-1", p.pausadas && "opacity-60")}
        >
          {p.filas.map((f, i) => (
            <FilaFuente
              key={f.id}
              fila={f}
              posicion={i}
              total={p.filas.length}
              onEdicion={p.onEdicion}
              onQuitar={p.onQuitar}
              onMover={p.onMover}
            />
          ))}
        </ol>
      ) : (
        <>
          <Tooltip content={t("panelesDatos.fuentes.fuenteAyuda")} placement="right">
            <Select
              className="w-full"
              value={p.dataset ?? ""}
              onChange={(e) => p.onDataset(e.target.value || null)}
            >
              <option value="">{t("panelesDatos.fuentes.fuenteAutomatica")}</option>
              {p.datasets.map((d) => (
                // La unidad va en la etiqueta: la fija la expresión, no el proveedor,
                // y una fuente que publica varias expresiones no tiene una sola.
                <option key={d.codigo} value={d.codigo}>
                  {d.nombre}
                  {listaNiveles(d.niveles, locale, hierarchy) ? ` (${listaNiveles(d.niveles, locale, hierarchy)})` : ""}
                  {d.ediciones[0]?.unidad ? ` · ${etiquetaUnidad(d.ediciones[0].unidad, locale)}` : ""}
                  {/* Las marcas de licencia van en la etiqueta (un <option> no admite
                      insignias): «no derivable», «CC BY-SA», «sin uso comercial»… */}
                  {marcasLicencia(d.ediciones[0]?.licencia, undefined, locale).map((m) => ` · ${m}`).join("")}
                  {/* Habilitada igualmente: elegirla es como se ve qué publica. */}
                  {p.sinExpresion?.has(d.codigo) ? ` · ${t("fuenteDato.opcionSinExpresion")}` : ""}
                </option>
              ))}
            </Select>
          </Tooltip>
          {datasetActivo && p.expresiones && p.expresiones.length > 0 && (
            <PublicaFuente
              fuente={datasetActivo.nombre}
              expresiones={p.expresiones}
              nivel={p.nivel}
              onExpresion={p.onExpresion}
            />
          )}
          {datasetActivo && datasetActivo.ediciones.length > 0 && (
            <Tooltip content={t("panelesDatos.fuentes.edicionAyuda")} placement="right">
              <Select
                className="w-full"
                value={p.fijado ?? ""}
                onChange={(e) => p.onVintage(e.target.value || null)}
              >
                <option value="">{t("panelesDatos.fuentes.edicionVigente")}</option>
                {datasetActivo.ediciones.map((ed) => (
                  <option key={ed.sourceId} value={ed.sourceId}>
                    {ed.vintage ?? ed.sourceId}
                    {ed.vintageEstado && ed.vintageEstado !== "vigente" ? ` · ${t(`panelesDatos.fuentes.vintageEstado.${ed.vintageEstado}`)}` : ""}
                    {ed.vigenteDesde ? ` · ${t("panelesDatos.fuentes.edicionDesde", { fecha: ed.vigenteDesde.slice(0, 10) })}` : ""}
                  </option>
                ))}
              </Select>
            </Tooltip>
          )}
        </>
      )}
      {p.puedeAnadir && p.opciones.length > 0 && (
        <AnadirFuente opciones={p.opciones} lleno={p.filas.length >= MAX_FUENTES} onAnadir={p.onAnadir} />
      )}
    </div>
  );
}

/**
 * «Publica»: las expresiones del dataset elegido, un chip por expresión con sus años.
 * La activa va pulsada; las que no publica en el nivel activo, deshabilitadas con su
 * motivo. Si no publica la activa, se avisa encima.
 */
function PublicaFuente({
  fuente,
  expresiones,
  nivel,
  onExpresion,
}: {
  fuente: string;
  expresiones: readonly ExpresionDeFuente[];
  nivel?: string;
  onExpresion?: (dims: Dimensiones) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const hierarchy = useAppStore((s) => s.hierarchy);
  const avisar = !publicaActiva(expresiones) && !!nivel && expresiones.some((x) => x.enNivel);
  return (
    <div className="space-y-1">
      {avisar && (
        <div role="status">
          <Aviso tono="warning" compacto className="leading-snug">
            {t("fuenteDato.noPublicaActiva", { fuente, nivel: nivel ? nombreNivel(nivel, locale, hierarchy) : nivel })}
          </Aviso>
        </div>
      )}
      <div className="flex items-start gap-2">
        <span className="w-14 shrink-0 pt-1 text-2xs text-fg-subtle">{t("fuenteDato.publica")}</span>
        <div role="group" aria-label={t("fuenteDato.publicaGrupo", { fuente })} className="flex min-w-0 flex-1 flex-wrap gap-1">
          {expresiones.map((x) => {
            const anios = textoRangos(x.rangos, locale);
            const motivo = x.enNivel ? undefined : t("fuenteDato.noPublicaNivel", { nivel: nivel ? nombreNivel(nivel, locale, hierarchy) : "" });
            return (
              <button
                key={x.expresion.clave}
                type="button"
                aria-pressed={x.activa && x.enNivel}
                disabled={!!motivo}
                title={motivo ?? t("fuenteDato.verExpresion", { expresion: x.expresion.label, fuente })}
                onClick={() => onExpresion?.({ ...x.expresion.dimensiones })}
                className={cn(
                  "rounded px-2 py-1 text-left text-2xs border transition-colors disabled:opacity-40 disabled:cursor-not-allowed",
                  x.activa && x.enNivel ? CHIP_PULSADO : CHIP_SUELTO,
                )}
              >
                {x.expresion.label || x.expresion.clave}
                {anios && <span className="num opacity-80">{` · ${anios}`}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function FilaFuente({
  fila: f,
  posicion,
  total,
  onEdicion,
  onQuitar,
  onMover,
}: {
  fila: FilaFuenteVista;
  posicion: number;
  total: number;
  onEdicion: FuentesDatoProps["onEdicion"];
  onQuitar: FuentesDatoProps["onQuitar"];
  onMover: FuentesDatoProps["onMover"];
}) {
  const t = useT();
  const locale = useLocale();
  const hierarchy = useAppStore((s) => s.hierarchy);
  const marcas = marcasLicencia(f.licencia, undefined, locale);
  const estado = f.motivo ?? (f.estado && f.estado !== "ok" ? textosEstado(locale)[f.estado] : null);
  return (
    <li
      aria-label={`${posicion + 1}. ${f.nombre}`}
      className="rounded-md border border-border bg-surface-1 px-2 py-1.5 text-xs space-y-1"
    >
      <div className="flex items-center gap-1.5">
        <span className="w-3 text-right font-semibold num text-fg-subtle">{posicion + 1}</span>
        <MarcaFuente patron={patronDe(posicion)} />
        <span className="min-w-0 flex-1 truncate font-medium text-fg" title={f.nombre}>{f.nombre}</span>
        {f.recuento != null && f.estado === "ok" && (
          <span className="num text-fg-subtle" title={t("panelesDatos.fuentes.recuentoTitulo")}>{f.recuento}</span>
        )}
        <BotonFila etiqueta={t("panelesDatos.fuentes.subir", { fuente: f.nombre })} disabled={posicion === 0} onClick={() => onMover(f.id, -1)}>
          <ArrowUp className="h-3 w-3" />
        </BotonFila>
        <BotonFila etiqueta={t("panelesDatos.fuentes.bajar", { fuente: f.nombre })} disabled={posicion === total - 1} onClick={() => onMover(f.id, 1)}>
          <ArrowDown className="h-3 w-3" />
        </BotonFila>
        <BotonFila etiqueta={t("panelesDatos.fuentes.quitar", { fuente: f.nombre })} onClick={() => onQuitar(f.id)}>
          <X className="h-3 w-3" />
        </BotonFila>
      </div>
      <div className="pl-[1.375rem] text-2xs text-fg-subtle">
        {listaNiveles(f.niveles, locale, hierarchy)}
        {f.unidad ? ` · ${etiquetaUnidad(f.unidad, locale)}` : ""}
        {marcas.map((m) => ` · ${m}`).join("")}
        {posicion === 0 && ` · ${t("panelesDatos.fuentes.principal")}`}
      </div>
      {estado && (
        // Bloqueada o con error es un aviso (con su icono: el estado no va solo en color);
        // lo demás («sin dato en este periodo», «cargando…») es una nota.
        <div role="status" className="pl-[1.375rem]">
          {f.estado === "bloqueada" || f.estado === "error" ? (
            <Aviso tono="warning" compacto>{estado}</Aviso>
          ) : (
            <span className="text-2xs text-fg-subtle">{estado}</span>
          )}
        </div>
      )}
      {f.ediciones.length > 1 && (
        <div className="pl-[1.375rem]">
          <Select
            aria-label={t("panelesDatos.fuentes.edicionDe", { fuente: f.nombre })}
            className="w-full"
            value={f.edicion ?? ""}
            onChange={(e) => onEdicion(f.id, e.target.value || null)}
          >
            <option value="">{t("panelesDatos.fuentes.edicionVigente")}</option>
            {f.ediciones.map((ed) => (
              <option key={ed.sourceId} value={ed.sourceId}>{ed.etiqueta}</option>
            ))}
          </Select>
        </div>
      )}
    </li>
  );
}

function BotonFila({
  etiqueta,
  disabled,
  onClick,
  children,
}: {
  etiqueta: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      title={etiqueta}
      disabled={disabled}
      onClick={onClick}
      className="rounded p-0.5 text-fg-subtle hover:bg-surface-2 hover:text-fg disabled:opacity-30 disabled:cursor-not-allowed"
    >
      {children}
    </button>
  );
}

/** «+ Añadir fuente»: el patrón listbox de `FuenteFronterasSelector`. */
function AnadirFuente({
  opciones,
  lleno,
  onAnadir,
}: {
  opciones: OpcionFuente[];
  lleno: boolean;
  onAnadir: (f: FuenteElegida) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const hierarchy = useAppStore((s) => s.hierarchy);
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [abierto]);

  return (
    <div ref={caja} className="relative text-xs">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        disabled={lleno}
        aria-expanded={abierto}
        aria-haspopup="listbox"
        title={
          lleno
            ? t("panelesDatos.fuentes.maximo", { max: MAX_FUENTES })
            : t("panelesDatos.fuentes.anadirAyuda")
        }
        className="flex items-center gap-1 rounded-md px-1.5 py-1 text-fg-muted hover:bg-surface-2 hover:text-fg disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <Plus className="h-3 w-3" aria-hidden />
        {t("panelesDatos.fuentes.anadir")}
      </button>
      {abierto && (
        <ul
          role="listbox"
          aria-label={t("panelesDatos.fuentes.anadiblesAria")}
          className="absolute left-0 z-30 mt-1 w-72 max-w-[80vw] overflow-hidden rounded-lg border border-border-strong bg-surface-1/98 backdrop-blur shadow-xl"
        >
          {opciones.map((o) => {
            const deshabilitada = !!o.motivo;
            const marcas = marcasLicencia(o.licencia, undefined, locale);
            return (
              <li key={o.fuente.sourceId ?? o.fuente.dataset} role="option" aria-selected={false} aria-disabled={deshabilitada}>
                <button
                  type="button"
                  disabled={deshabilitada}
                  onClick={() => {
                    onAnadir(o.fuente);
                    setAbierto(false);
                  }}
                  className={cn(
                    "flex w-full flex-col items-start px-2.5 py-2 text-left transition-colors",
                    deshabilitada ? "cursor-not-allowed opacity-60" : "hover:bg-surface-2",
                  )}
                >
                  <span className="font-medium text-fg">{o.nombre}</span>
                  <span className="text-2xs text-fg-subtle">
                    {listaNiveles(o.niveles, locale, hierarchy)}
                    {o.unidad ? ` · ${etiquetaUnidad(o.unidad, locale)}` : ""}
                    {marcas.map((m) => ` · ${m}`).join("")}
                  </span>
                  {o.motivo && <span className="text-2xs text-fg-subtle italic">{o.motivo}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
