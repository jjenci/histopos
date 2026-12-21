"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Los SUJETOS de Tabla y Series, compuestos desde el store en un único sitio: qué
// grupos, fusiones y selección hay, la jerarquía y el nivel con que se resuelven, el
// reparto del escenario y el nombre del total visible. Las dos vistas consumen esto;
// ninguna compone su propio contexto (que es como divergen).
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useRepartoGrupo } from "@/lib/store/useRepartoGrupo";
import { useHierarchy } from "./useHierarchy";
import { useAmbito } from "./useAmbito";
import { useTerritoryData } from "./useTerritoryData";
import { sujetosPorDefecto, type CtxSujetos, type Sujeto } from "@/lib/core/sujeto";
import { useT } from "@/lib/i18n/navegacion";

export function useSujetos(): { ctx: CtxSujetos; sujetos: Sujeto[] } {
  const t = useT();
  const grupos = useAppStore((s) => s.selectionGroups);
  const gruposVisibles = useAppStore((s) => s.gruposVisibles);
  const fusiones = useAppStore((s) => s.fusiones);
  const fusionesVisibles = useAppStore((s) => s.fusionesVisibles);
  const selectedCodigo = useAppStore((s) => s.selectedCodigo);
  const nivel = useAppStore((s) => s.nivel);
  const { hierarchy } = useHierarchy();
  const { ambito } = useAmbito();
  const { filasNivel, paisItems, ambitoDivision } = useTerritoryData();
  const reparto = useRepartoGrupo();

  // El nombre del total visible: dentro de un drill, la unidad en la que se ha
  // entrado (buscada en las filas que la vista conoce de su nivel, `filasNivel`, o en los países);
  // sin drill, la raíz
  // («España») SOLO si lo que se pinta cuelga de ella. En el nivel de los países la
  // raíz es un item más entre los demás, y llamar «España» a la suma del mundo
  // sería mentir: ahí el total se llama «Total».
  const nombreAmbito = useMemo(() => {
    if (ambito) {
      const it =
        filasNivel(ambito.nivel, { real: true }).find((i) => i.clave === ambito.codigo) ??
        paisItems.find((i) => i.clave === ambito.codigo);
      // Una división del mundo no está en ningún item de contexto: su nombre viene con
      // la colección de sus hijas.
      const division = ambitoDivision?.codigo === ambito.codigo ? ambitoDivision : null;
      return it?.nombre ?? division?.nombre ?? ambito.codigo;
    }
    const raiz = hierarchy.raiz;
    if (raiz && raiz.nivel !== nivel && hierarchy.esDescendiente(nivel, raiz.nivel)) return raiz.nombre;
    return t("datos.comun.total");
  }, [ambito, hierarchy, nivel, filasNivel, paisItems, ambitoDivision, t]);

  const ctx = useMemo<CtxSujetos>(
    () => ({ grupos, fusiones, hierarchy, nivel, reparto, nombreAmbito }),
    [grupos, fusiones, hierarchy, nivel, reparto, nombreAmbito],
  );
  const sujetos = useMemo(
    () => sujetosPorDefecto({ selectedCodigo, grupos, gruposVisibles, fusiones, fusionesVisibles }),
    [selectedCodigo, grupos, gruposVisibles, fusiones, fusionesVisibles],
  );
  return { ctx, sujetos };
}
