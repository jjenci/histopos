"use client";

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { inspectorTieneFichaPorDefecto } from "@/lib/store/selectors";
import type { AppState } from "@/lib/store/types";
import {
  coincideConPreset,
  itemsDePreset,
  presetDelDominioActivo,
  presetSegunDominio,
} from "@/lib/core/inspectorFields";
import type { InspectorItem } from "@/lib/core/inspectorFields";

const SIN_ITEMS: InspectorItem[] = [];

/**
 * ¿Tiene el Inspector algo que enseñar? Una ubicación bajo el cursor o seleccionada, un grupo
 * enfocado (o, en modo libre, uno con miembros) o su ficha por defecto (el ámbito del drill, el
 * agregado de la raíz: `inspectorTieneFichaPorDefecto`, el criterio de `InspectorPanel`). Por
 * países sin nada de eso no hay ficha (el Inspector pide un clic), y sus campos no se piden.
 */
export function inspectorConFoco(
  s: Pick<
    AppState,
    | "hoveredCodigo"
    | "selectedCodigo"
    | "inspectorFocoGrupoId"
    | "modoLibre"
    | "selectionGroups"
    | "nivel"
    | "drillPath"
    | "hierarchy"
  >,
): boolean {
  return (
    s.hoveredCodigo !== null ||
    s.selectedCodigo !== null ||
    s.inspectorFocoGrupoId !== null ||
    (s.modoLibre && s.selectionGroups.some((g) => g.miembros.length > 0)) ||
    inspectorTieneFichaPorDefecto(s)
  );
}

/**
 * Qué enseña el Inspector AHORA. Resuelve, en un solo sitio, la regla de que la
 * selección predeterminada sigue al dominio de lo que se mira (`presetSegunDominio`):
 *
 *   - Si el usuario eligió un preset a mano (`inspectorPresetManual`), manda él.
 *   - Si la selección está EDITADA (añadió o quitó campos), manda ella: cambiar de
 *     dato no puede tirar el trabajo de nadie.
 *   - Si no, la selección es la que aporta el dominio activo (`Dominio.presetInspector`:
 *     mirando una elección, «Elecciones») o, si no aporta ninguna, la del núcleo
 *     («Economía y demografía»: un indicador, sin dato).
 *
 * Los items se memoizan porque `itemsDePreset` devuelve una copia nueva en cada
 * llamada, y aguas abajo se usan como dependencia de varios `useMemo`.
 *
 * La selección no tiene campos (y el Inspector no los pide) mientras:
 *   - el arranque no ha aplicado la vista (`vistaUrlPendiente`): el dato aún no es el
 *     definitivo, y un enlace al resultado electoral pedía antes los indicadores del preset de
 *     «sin dato» que no se iban a enseñar;
 *   - no hay nada enfocado (`inspectorConFoco`): en el aterrizaje, el mundo por países sin
 *     ninguno elegido, no hay ficha que rellenar. Se piden al primer hover o clic.
 * El preset (`presetId`, `esPreset`) se resuelve igual: lo enseña el selector del Inspector.
 */
export function useInspectorVista(): {
  items: InspectorItem[];
  presetId: string;
  esPreset: boolean;
} {
  // El mismo cálculo que las ediciones del store (`seleccionEfectiva`); aquí, con una
  // suscripción rebanada a lo que decide el dominio.
  const presetDominio = useAppStore(presetDelDominioActivo);
  const pendiente = useAppStore((s) => s.vistaUrlPendiente);
  const conFoco = useAppStore(inspectorConFoco);
  const manual = useAppStore((s) => s.inspectorPresetManual);
  const presetGuardado = useAppStore((s) => s.inspectorPresetId);
  const itemsGuardados = useAppStore((s) => s.inspectorItems);

  const esPreset = coincideConPreset(itemsGuardados, presetGuardado);
  const presetId = presetSegunDominio({ presetDominio, presetGuardado, manual, esPreset });

  const items = useMemo(
    () =>
      pendiente || !conFoco
        ? SIN_ITEMS
        : presetId === presetGuardado
          ? itemsGuardados
          : itemsDePreset(presetId),
    [pendiente, conFoco, presetId, presetGuardado, itemsGuardados],
  );

  return { items, presetId, esPreset };
}
