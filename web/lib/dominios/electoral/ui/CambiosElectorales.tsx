"use client";

// Las filas del dominio electoral en el diff de un escenario (`InterfazDominio.cambiosEscenario`,
// E18): lo que cambian las operaciones electorales de la versión frente a su base —swing, votos
// y escaños editados, partidos añadidos, fusionados, ocultos y recoloreados—, debajo de las
// ediciones de indicadores, que pinta el panel. Los partidos de la elección separan los añadidos
// de los recoloreados.

import { useMemo } from "react";
import { Chip, DiffRow } from "@/components/panels/escenarios/comun";
import { formatearNumero } from "@/lib/i18n/formato";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { PropsCambiosEscenario } from "@/lib/dominios/tipos";
import { cambiosElectorales } from "../escenario";
import { usePartidosEleccion } from "../usePartidosEleccion";

export default function CambiosElectorales({ version }: PropsCambiosEscenario) {
  const t = useT();
  const locale = useLocale();
  const partidos = usePartidosEleccion();
  const baselineSiglas = useMemo(() => new Set(partidos.map((p) => p.sigla)), [partidos]);
  const c = useMemo(() => cambiosElectorales(version, baselineSiglas), [version, baselineSiglas]);
  if (c.vacio) return null;
  return (
    <>
      {c.swing.length > 0 && (
        <DiffRow label={t("paneles.escenarios.cambios.swing")}>
          {c.swing.map((s) => (
            <Chip key={s.sigla}>
              {t("paneles.escenarios.cambios.swingChip", { sigla: s.sigla, signo: s.pp > 0 ? "+" : "", pp: formatearNumero(s.pp, undefined, locale) })}
            </Chip>
          ))}
        </DiffRow>
      )}
      {c.votosUnidades.length > 0 && (
        <DiffRow label={t("paneles.escenarios.cambios.votosEditados")}>
          <span>{t("paneles.escenarios.cambios.unidades", { count: c.votosUnidades.length })}</span>
        </DiffRow>
      )}
      {c.escanosUnidades.length > 0 && (
        <DiffRow label={t("paneles.escenarios.cambios.escanosEditados")}>
          <span>{t("paneles.escenarios.cambios.circunscripciones", { count: c.escanosUnidades.length })}</span>
        </DiffRow>
      )}
      {c.anadidos.length > 0 && (
        <DiffRow label={t("paneles.escenarios.cambios.partidosAnadidos")}>
          {c.anadidos.map((s) => <Chip key={s}>{s}</Chip>)}
        </DiffRow>
      )}
      {c.fusiones.length > 0 && (
        <DiffRow label={t("paneles.escenarios.cambios.fusiones")}>
          {c.fusiones.map((f) => (
            <Chip key={f.sigla} title={f.miembros.join(" + ")}>
              {f.miembros.join("+")} → {f.sigla}
            </Chip>
          ))}
        </DiffRow>
      )}
      {c.ocultos.length > 0 && (
        <DiffRow label={t("paneles.escenarios.cambios.ocultos")}>
          {c.ocultos.map((s) => <Chip key={s}>{s}</Chip>)}
        </DiffRow>
      )}
      {c.recoloreados.length > 0 && (
        <DiffRow label={t("paneles.escenarios.cambios.recoloreados")}>
          {c.recoloreados.map((s) => <Chip key={s}>{s}</Chip>)}
        </DiffRow>
      )}
    </>
  );
}
