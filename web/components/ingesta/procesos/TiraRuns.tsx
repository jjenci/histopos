"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Treinta celdas, una por día. Cabe en una columna de tabla y cuenta la historia
// que un "última ejecución: hace 3 h" no cuenta: si esto falla a menudo, si dejó
// de ejecutarse hace dos semanas, o si nunca ha corrido.
// ─────────────────────────────────────────────────────────────────────────────

import { useLocale, useT } from "@/lib/i18n/navegacion";
import { formatearFecha } from "@/lib/i18n/formato";
import { claseDia } from "@/lib/ingesta/estado";
import type { DiaRuns } from "@/lib/ingesta/tipos";

const DIAS = 30;

function clave(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function TiraRuns({ dias, hasta }: { dias: DiaRuns[]; hasta: string }) {
  const t = useT();
  const locale = useLocale();
  const porDia = new Map(dias.map((d) => [d.dia, d]));
  const fin = new Date(hasta);

  const celdas = Array.from({ length: DIAS }, (_, i) => {
    const fecha = new Date(fin);
    fecha.setDate(fin.getDate() - (DIAS - 1 - i));
    const k = clave(fecha);
    const d = porDia.get(k) ?? { dia: k, publicados: 0, fallidos: 0 };
    return { fecha, d };
  });

  return (
    <div className="flex gap-px" role="img" aria-label={t("ingestaUi.tira.etiqueta", { dias: DIAS })}>
      {celdas.map(({ fecha, d }) => (
        <span
          key={d.dia}
          title={t("ingestaUi.tira.dia", {
            fecha: formatearFecha(fecha, undefined, locale),
            publicados: d.publicados,
            fallidos: d.fallidos,
          })}
          className={`h-4 w-[5px] rounded-[1px] ${claseDia(d)}`}
        />
      ))}
    </div>
  );
}
