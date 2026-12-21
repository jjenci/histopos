"use client";

import { X } from "lucide-react";
import { ANCLAJE } from "@/components/map/anclajes";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";
import { useT, type TFn } from "@/lib/i18n/navegacion";

export interface BarraComparacionProps {
  /** «A ⇄ B · Δ métrica +2,3 pp», ya compuesto (`rotuloComparacion`). */
  rotulo: string;
  loading?: boolean;
  /** Se pidió una B y no hay nada que enseñar. */
  sinDato?: boolean;
  /** Cómo se llama la B, para decir de qué no hay dato. */
  nombreB?: string;
  /** Por qué no hay B, si se sabe («no cubre 2023», «esperando el periodo…»). */
  motivo?: string;
  onQuitar: () => void;
}

/** Por qué no hay B, en una frase. Un motivo que es una espera se dice tal cual, sin «sin dato». */
function textoSinDato(t: TFn, nombreB: string | undefined, motivo: string | undefined): string {
  if (motivo?.startsWith(t("mapa.comparacion.prefijoEspera"))) return motivo;
  if (nombreB && motivo) return t("mapa.comparacion.sinDatoEnMotivo", { nombre: nombreB, motivo });
  if (nombreB) return t("mapa.comparacion.sinDatoEn", { nombre: nombreB });
  return motivo ? t("mapa.comparacion.sinDatoMotivo", { motivo }) : t("mapa.comparacion.sinDato");
}

/**
 * La DIFERENCIA, rotulada. Con la comparación activa el mapa se parte en dos y este
 * es el único overlay nuevo: dice qué se compara con qué y cuánto cambia el total.
 * Va centrado arriba (`ANCLAJE.arribaCentro`, clase literal: ver la trampa de
 * Tailwind en `anclajes.ts`) y por encima del resto de chips del lienzo.
 */
export default function BarraComparacion({
  rotulo,
  loading = false,
  sinDato = false,
  nombreB,
  motivo,
  onQuitar,
}: BarraComparacionProps) {
  const t = useT();
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="barra-comparacion"
      className={`${ANCLAJE.arribaCentro} z-40 flex items-center gap-2 rounded-full border border-border-strong bg-surface-1/95 backdrop-blur pl-3 pr-1 py-1 shadow-lg text-xs text-fg`}
    >
      <span className="font-medium truncate">{rotulo}</span>
      {loading && <Spinner className="h-3 w-3 shrink-0" />}
      {!loading && sinDato && (
        <span className="text-fg-muted shrink-0">
          · {textoSinDato(t, nombreB, motivo)}
        </span>
      )}
      <IconButton
        size="sm"
        label={t("mapa.comparacion.quitar")}
        icon={<X className="h-3.5 w-3.5" />}
        onClick={onQuitar}
        tooltip={false}
        className="border-transparent"
      />
    </div>
  );
}
