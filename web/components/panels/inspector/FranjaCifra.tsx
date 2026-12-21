"use client";

// La franja de la cifra principal del Inspector (§6.4), entre la cabecera y los campos:
//
//   PIB · per cápita · PPA · 2022                rótulo de la expresión, 11 px
//   34 512 int$              ▲ +2,1 % vs 2021    cifra grande + Δ con signo y texto
//   ⓘ FMI WEO 2026-10 · 2022                     BadgeProcedencia fila, en su línea
//   Rango 9.º de 17 · ▁▂▃▅▇                      puesto entre las del mapa y su paso
//
// Presentacional: el panel resuelve el foco, la procedencia y la referencia de la Δ. Lo que
// no hay se dice (sin dato, sin licencia, cargando) en vez de pintar una cifra vacía.

import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/components/ui/cn";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { deltaDe } from "@/lib/core/franjaCifra";
import type { MetricTipo } from "@/lib/core/metrics";

export type EstadoFranja = "valor" | "cargando" | "sinDato" | "bloqueado";

/** La Δ de la cifra frente a otra coordenada del tiempo («vs 2021»). */
export interface DeltaFranja {
  /** El valor de la referencia; el de la cifra es el que se pinta. */
  referencia: number;
  valor: number;
  tipo: MetricTipo;
  /** Cómo se llama la referencia: «2021». */
  nombre: string;
}

/** El puesto de la ubicación entre las del mapa y el paso de la rampa en que cae. */
export interface RangoFranja {
  posicion: number;
  total: number;
  /** Los colores de la mini-rampa, de menos a más (los del mapa). */
  pasos: readonly string[];
  /** Índice en `pasos` del paso en que cae la ubicación. */
  paso: number;
}

export interface FranjaCifraProps {
  /** El dato con su expresión: «PIB · per cápita · PPA». */
  rotulo: string;
  estado: EstadoFranja;
  /** La cifra ya formateada, sin la unidad. */
  valor?: string;
  unidad?: string | null;
  /** Periodo que se pidió: «Sin dato en 2022». */
  periodo?: string | null;
  /** Por qué la licencia no deja componer la cifra. */
  motivo?: string;
  /** El `BadgeProcedencia` fila de la cifra. */
  procedencia?: ReactNode;
  delta?: DeltaFranja | null;
  rango?: RangoFranja | null;
  /** La cifra de un grupo es el agregado de sus ubicaciones: cuántas y con qué regla. */
  grupo?: { ubicaciones: number; regla?: string } | null;
  /** Lo que se cuenta debajo: la traza de una fórmula. */
  detalle?: ReactNode;
  /** Lo que publican las demás fuentes para esta ubicación, con su Δ ya escrita. */
  alternativas?: { fuente: string; texto: string }[];
}

const FLECHA = { sube: "▲", baja: "▼", igual: "=" } as const;

function Delta({ delta }: { delta: DeltaFranja }) {
  const t = useT();
  const locale = useLocale();
  const d = deltaDe(delta.valor, delta.referencia, delta.tipo, locale);
  if (!d) return null;
  const texto =
    d.sentido === "igual"
      ? t("inspector.franja.deltaIgual", { referencia: delta.nombre })
      : t("inspector.franja.delta", { cifra: d.cifra, referencia: delta.nombre });
  return (
    <p
      className="shrink-0 text-xs font-medium num text-fg-muted"
      title={t("inspector.franja.deltaTitulo", { referencia: delta.nombre })}
      data-testid="franja-delta"
      data-sentido={d.sentido}
    >
      {/* La flecha repite el signo: el sentido no depende ni del color ni de ella. */}
      <span aria-hidden className="mr-1">
        {FLECHA[d.sentido]}
      </span>
      {texto}
    </p>
  );
}

function Rango({ rango }: { rango: RangoFranja }) {
  const t = useT();
  return (
    <div
      className="flex items-center gap-2 text-xs text-fg-muted"
      title={t("inspector.franja.rangoTitulo", { total: rango.total })}
      data-testid="franja-rango"
    >
      <span className="num">
        {t("inspector.franja.rango", { posicion: rango.posicion, total: rango.total })}
      </span>
      <span
        role="img"
        aria-label={t("inspector.franja.pasoRampa", { paso: rango.paso + 1, pasos: rango.pasos.length })}
        className="flex items-end gap-px"
      >
        {rango.pasos.map((color, i) => (
          <span
            key={i}
            data-marcado={i === rango.paso ? "" : undefined}
            className={cn(
              "block w-3 rounded-xs",
              // El paso de la ubicación sale más alto y con borde: no solo por su color.
              i === rango.paso ? "h-3.5 ring-1 ring-fg" : "h-2",
            )}
            style={{ background: color }}
          />
        ))}
      </span>
    </div>
  );
}

function Cifra({ estado, valor, unidad, periodo, motivo }: FranjaCifraProps) {
  const t = useT();
  if (estado === "cargando") {
    return (
      <div role="status" aria-label={t("inspector.franja.cargando")} className="py-0.5">
        <Skeleton className="h-6 w-36" />
      </div>
    );
  }
  if (estado === "bloqueado") {
    return (
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-medium text-fg">
          <Lock aria-hidden className="h-3.5 w-3.5 shrink-0 text-warning" />
          {t("inspector.franja.bloqueado")}
        </p>
        {motivo && <p className="mt-0.5 text-2xs leading-snug text-fg-muted">{motivo}</p>}
      </div>
    );
  }
  if (estado === "sinDato" || !valor) {
    return (
      <p className="text-sm text-fg-muted">
        {periodo ? t("inspector.franja.sinDatoEn", { periodo }) : t("inspector.franja.sinDato")}
      </p>
    );
  }
  const completa = unidad ? `${valor} ${unidad}` : valor;
  return (
    <p
      className="min-w-0 truncate text-num-xl font-semibold num text-fg"
      title={completa}
      data-testid="franja-cifra"
    >
      {valor}
      {unidad && (
        // Separada por un espacio fino (U+202F) y apagada: se lee el número, no la unidad.
        <span className="text-sm font-medium text-fg-muted">{` ${unidad}`}</span>
      )}
    </p>
  );
}

export default function FranjaCifra(props: FranjaCifraProps) {
  const t = useT();
  const { rotulo, estado, procedencia, delta, rango, grupo, detalle, alternativas } = props;
  const conValor = estado === "valor";
  return (
    <section
      aria-label={t("inspector.franja.nombre", { rotulo })}
      aria-busy={estado === "cargando" || undefined}
      className="shrink-0 space-y-1 border-b border-border px-4 py-3"
      data-testid="inspector-franja"
      data-estado={estado}
    >
      <p className="truncate text-2xs text-fg-muted" title={rotulo}>
        {rotulo}
      </p>
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <Cifra {...props} />
        {conValor && delta && <Delta delta={delta} />}
      </div>
      {conValor && grupo && (
        <p className="text-xs text-fg-muted" title={grupo.regla ? t("inspector.franja.grupoRegla", { regla: grupo.regla }) : undefined}>
          {t("inspector.franja.grupo", { count: grupo.ubicaciones })}
        </p>
      )}
      {procedencia && <div className="flex min-w-0">{procedencia}</div>}
      {conValor && rango && <Rango rango={rango} />}
      {detalle}
      {alternativas && alternativas.length > 0 && (
        // Lo que publican las demás fuentes (ux-workbench, «varias fuentes»): la ficha del
        // badge cuenta la que sirvió la cifra, no estas.
        <div className="space-y-0.5 pt-1 text-2xs text-fg-muted" data-testid="inspector-fuentes">
          <p className="text-fg-subtle">{t("inspector.franja.otrasFuentes")}</p>
          {alternativas.map((a) => (
            <div key={a.fuente} className="flex justify-between gap-2">
              <span className="truncate">{a.fuente}</span>
              <span className="shrink-0 num">{a.texto}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
