"use client";

/**
 * Lo que el dominio electoral aporta a la Tabla y a las coincidencias de una consulta
 * (`TablaDominio`, `lib/dominios/tipos.ts`): sus columnas de partida (`../tabla.ts`), el botón
 * «+ bloques» (UI-08: antes se pintaba siempre, también mirando un indicador, y añadía columnas
 * vacías) y el ⓘ de cabecera de una columna electoral, que cuenta de qué elección salen sus
 * cifras.
 */
import { BadgeProcedencia } from "@/components/procedencia/BadgeProcedencia";
import type { QueryMetric } from "@/lib/core/medida";
import type { PropsAccionTabla, TablaDominio } from "@/lib/dominios/tipos";
import { useT } from "@/lib/i18n/navegacion";
import { useAppStore } from "@/lib/store";
import { columnasPartidaElectorales } from "../tabla";
import { useEleccionVista } from "../useEleccionVista";

/**
 * «+ bloques»: añade el ganador de bloque y los escaños (reales) de cada grupo de la clasificación
 * de partidos activa.
 */
function AccionBloques({ anadir, className }: PropsAccionTabla) {
  const t = useT();
  const clasificaciones = useAppStore((s) => s.clasificaciones);
  const activeClasificacionId = useAppStore((s) => s.activeClasificacionId);
  const alPulsar = () => {
    const clasif = clasificaciones.find((c) => c.id === activeClasificacionId);
    if (!clasif || clasif.grupos.length === 0) return;
    const grupos = clasif.grupos.map((g) => ({ label: g.label, color: g.color, siglas: g.siglas }));
    anadir([
      { kind: "ganador_bloque", grupos },
      ...clasif.grupos.map((g): QueryMetric => ({ kind: "grupo_escanos", siglas: g.siglas })),
    ]);
  };
  return (
    <button onClick={alPulsar} title={t("panelesDatos.tabla.anadirBloquesTitulo")} className={className}>
      {t("panelesDatos.tabla.anadirBloques")}
    </button>
  );
}

/** El ⓘ de una columna electoral: la ficha de la elección que se mira. */
function ProcedenciaColumnaElectoral({ etiqueta }: { etiqueta: string }) {
  const eleccionId = useEleccionVista();
  return (
    <BadgeProcedencia
      variante="cabecera"
      className="shrink-0"
      etiqueta={etiqueta}
      ficha={{ tipo: "electoral", eleccionId, etiqueta }}
    />
  );
}

export const TABLA_ELECTORAL: TablaDominio = {
  columnasPartida: columnasPartidaElectorales,
  acciones: [{ id: "bloques", Componente: AccionBloques }],
  ProcedenciaColumna: ProcedenciaColumnaElectoral,
};
