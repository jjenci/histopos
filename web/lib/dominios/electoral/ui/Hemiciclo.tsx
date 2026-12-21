"use client";

import { useMemo } from "react";
import { useT } from "@/lib/i18n/navegacion";
import { mayoriaAbsoluta } from "../escanosPublicados";

export type HemicicloItem = {
  sigla: string;
  color: string;
  escanos: number;
};

type Props = {
  items: HemicicloItem[]; // ordenados de izquierda → derecha del arco
  total: number; // escaños totales del hemiciclo (p.ej. 350)
  mayoria?: number; // por defecto floor(total/2)+1
};

// Geometría del SVG (constante, no depende de props). Bajo el centro del arco queda sitio
// para el rótulo de la mayoría a 11 (con su descendente): de ahí los 12 de `H - CY`.
const W = 320;
const H = 176;
const CX = W / 2;
const CY = H - 12;
const R_OUT = 150;
const R_IN = 78;

// Punto en el arco para el ángulo θ (π = izquierda, 0 = derecha, π/2 = arriba).
function pt(r: number, theta: number) {
  return { x: CX + r * Math.cos(theta), y: CY - r * Math.sin(theta) };
}

/**
 * Hemiciclo como semianillo apilado: cada partido ocupa un sector angular
 * proporcional a sus escaños (de izquierda a derecha), con una marca en la
 * línea de mayoría absoluta. SVG puro, sin dependencias.
 *
 * Accesible (§9.2): el SVG es una imagen con el desglose en su `aria-label` («350 escaños:
 * PP 137, PSOE 121…, mayoría 176»), cada sector lleva su `<title>` (el rótulo al pasar el
 * ratón) y al lado va la misma información como tabla, solo para lectores de pantalla.
 */
export default function Hemiciclo({ items, total, mayoria }: Props) {
  const t = useT();
  const may = mayoria ?? mayoriaAbsoluta(total);

  const sectores = useMemo(() => {
    const out: Array<{ sigla: string; color: string; escanos: number; d: string }> = [];
    const denom = total > 0 ? total : 1;
    let acc = 0;
    for (const it of items) {
      if (it.escanos <= 0) continue;
      const a0 = Math.PI - (acc / denom) * Math.PI;
      acc += it.escanos;
      const a1 = Math.PI - (acc / denom) * Math.PI;
      const largeArc = a0 - a1 > Math.PI ? 1 : 0;
      const oo = pt(R_OUT, a0);
      const oe = pt(R_OUT, a1);
      const ie = pt(R_IN, a1);
      const io = pt(R_IN, a0);
      // Exterior: sentido horario (sweep=1). Interior: vuelta (sweep=0).
      const d = [
        `M ${oo.x.toFixed(2)} ${oo.y.toFixed(2)}`,
        `A ${R_OUT} ${R_OUT} 0 ${largeArc} 1 ${oe.x.toFixed(2)} ${oe.y.toFixed(2)}`,
        `L ${ie.x.toFixed(2)} ${ie.y.toFixed(2)}`,
        `A ${R_IN} ${R_IN} 0 ${largeArc} 0 ${io.x.toFixed(2)} ${io.y.toFixed(2)}`,
        "Z",
      ].join(" ");
      out.push({ sigla: it.sigla, color: it.color, escanos: it.escanos, d });
    }
    return out;
  }, [items, total]);

  // Marca de mayoría absoluta.
  const aMay = Math.PI - (may / (total > 0 ? total : 1)) * Math.PI;
  const m0 = pt(R_IN - 6, aMay);
  const m1 = pt(R_OUT + 6, aMay);
  const asignados = items.reduce((s, it) => s + Math.max(0, it.escanos), 0);
  const desglose = sectores.map((s) => `${s.sigla} ${s.escanos}`).join(", ");
  const etiqueta =
    sectores.length === 0
      ? t("hemiciclo.vacio")
      : asignados !== total
        ? t("hemiciclo.resumenParcial", { count: total, asignados, desglose, mayoria: may })
        : t("hemiciclo.resumen", { count: total, desglose, mayoria: may });

  return (
    <>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto"
        role="img"
        aria-label={etiqueta}
      >
        {sectores.length === 0 ? (
          <text x={CX} y={CY - 40} textAnchor="middle" className="fill-current text-fg-subtle text-xs">
            {t("hemiciclo.sinEscanos")}
          </text>
        ) : (
          sectores.map((s, i) => (
            <path key={`${s.sigla}-${i}`} d={s.d} fill={s.color} stroke="currentColor" className="text-surface-1" strokeWidth={1}>
              <title>{t("hemiciclo.sector", { count: s.escanos, sigla: s.sigla })}</title>
            </path>
          ))
        )}
        <line
          x1={m0.x}
          y1={m0.y}
          x2={m1.x}
          y2={m1.y}
          stroke="currentColor"
          strokeWidth={2}
          strokeDasharray="3 2"
          className="text-fg"
        />
        <text x={CX} y={CY - 6} textAnchor="middle" className="fill-current text-fg font-semibold" fontSize="22">
          {asignados}
        </text>
        <text x={CX} y={CY + 9} textAnchor="middle" className="fill-current text-fg-subtle text-2xs">
          {t("hemiciclo.mayoria", { mayoria: may })}
        </text>
      </svg>
      {sectores.length > 0 && (
        <table className="sr-only">
          <caption>{t("hemiciclo.tabla")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("hemiciclo.partido")}</th>
              <th scope="col">{t("hemiciclo.escanos")}</th>
            </tr>
          </thead>
          <tbody>
            {sectores.map((s, i) => (
              <tr key={`${s.sigla}-${i}`}>
                <th scope="row">{s.sigla}</th>
                <td>{s.escanos}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{t("hemiciclo.asignados")}</th>
              <td>{asignados} / {total}</td>
            </tr>
            <tr>
              <th scope="row">{t("hemiciclo.mayoriaAbsoluta")}</th>
              <td>{may}</td>
            </tr>
          </tfoot>
        </table>
      )}
    </>
  );
}
