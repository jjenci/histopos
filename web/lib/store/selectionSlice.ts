import type { StateCreator } from "zustand";
import type { AppState, SelectionSlice } from "./types";
import type { Hierarchy } from "@/lib/core/hierarchy";
import type { Miembro, SelectionGroup } from "@/lib/types";
import { codigoRender, miembroDeCodigo } from "@/lib/core/codigoRender";
import { t } from "@/lib/i18n";
import { NIVEL_DE_LO_GUARDADO_SIN_NIVEL } from "@/lib/core/ambito";

export const GROUP_COLORS = [
  "#3b82f6", // blue-500
  "#f97316", // orange-500
  "#22c55e", // green-500
  "#a855f7", // purple-500
  "#ec4899", // pink-500
  "#14b8a6", // teal-500
] as const;

/**
 * Tope de grupos. Ya no es «uno por color»: seis se quedaban cortos, y la paleta CICLA
 * (`nextColor`). El tope solo está para que un workspace importado no reviente el mapa.
 */
export const MAX_GROUPS = 1028;

function makeGroupId(): string {
  return Math.random().toString(36).slice(2, 9);
}

function nextColor(groups: SelectionGroup[]): string {
  return GROUP_COLORS[groups.length % GROUP_COLORS.length];
}

const miembroDe = miembroDeCodigo;

/**
 * La selección y su espejo plano, siempre a la vez.
 *
 * `seleccion` es la FUENTE DE VERDAD —lleva el nivel, así que sobrevive a cambiar de
 * nivel— y `selectedCodigo` es el código con el que se dibuja AQUÍ, que es lo único
 * que saben sus consumidores: el filtro de MapLibre compara contra `clave` y las
 * features no tienen propiedad `nivel`, de modo que cualificar el código por nivel
 * dejaría de resaltar sin dar ningún error.
 */
export function conSeleccion(
  seleccion: Miembro | null,
  vista: { nivel: string; hierarchy: Hierarchy; colapsadas: string[] },
): { seleccion: Miembro | null; selectedCodigo: string | null } {
  return { seleccion, selectedCodigo: seleccion ? codigoEnVista(seleccion, vista) : null };
}

/**
 * El código con el que una ubicación se dibuja en la vista actual, o `null` si aquí no
 * se dibuja. Es `codigoRender` con una condición de más: el nombre del agregado de un
 * nivel más grueso sólo existe si la frontera de detalle lo ha COLAPSADO. Si está
 * desplegado, lo que hay en pantalla son sus hijos, y resaltar «la CCAA» resaltaría una
 * feature que no está —o, peor, pondría el menú de acciones de una ubicación fantasma.
 */
function codigoEnVista(
  m: Miembro,
  { nivel, hierarchy, colapsadas }: { nivel: string; hierarchy: Hierarchy; colapsadas: string[] },
): string | null {
  if (m.nivel === nivel) return m.codigo;
  if (!colapsadas.includes(m.codigo)) return null;
  return codigoRender(m, nivel, hierarchy);
}

export const createSelectionSlice: StateCreator<AppState, [], [], SelectionSlice> = (set, get) => ({
  seleccion: null,
  selectedCodigo: null,
  selectionGroups: [],
  activeGroupId: null,
  grupoReparto: "suma",

  select: (codigo) => set((s) => conSeleccion(codigo ? miembroDe(codigo, s.nivel) : null, s)),

  // Selección desde una LISTA que ya sabe de qué nivel es cada fila. `select` lee el
  // código contra el nivel en pantalla, y el de un miembro de otro nivel nombra ahí a
  // otra ubicación (provincia «09» Burgos, CCAA «09» Cataluña).
  seleccionarMiembro: (miembro) =>
    set((s) => conSeleccion({ nivel: miembro.nivel, codigo: miembro.codigo }, s)),

  setGrupoReparto: (m) => set({ grupoReparto: m }),

  createGroup: (label) => {
    const groups = get().selectionGroups;
    if (groups.length >= MAX_GROUPS) return groups[groups.length - 1].id;
    const id = makeGroupId();
    const newGroup: SelectionGroup = {
      id,
      label: label ?? t("datos.rotulos.grupoN", { n: groups.length + 1 }),
      color: nextColor(groups),
      miembros: [],
      };
    set({ selectionGroups: [...groups, newGroup], activeGroupId: id });
    return id;
  },

  deleteGroup: (id) =>
    set((s) => ({
      selectionGroups: s.selectionGroups.filter((g) => g.id !== id),
      activeGroupId:
        s.activeGroupId === id
          ? (s.selectionGroups.find((g) => g.id !== id)?.id ?? null)
          : s.activeGroupId,
      // El Inspector no puede quedarse fijado en un grupo que ya no existe.
      inspectorFocoGrupoId:
        s.inspectorFocoGrupoId === id ? null : s.inspectorFocoGrupoId,
    })),

  renameGroup: (id, label) =>
    set((s) => ({
      selectionGroups: s.selectionGroups.map((g) => (g.id === id ? { ...g, label } : g)),
    })),

  setActiveGroup: (id) => set({ activeGroupId: id }),

  // El alta/baja se decide sobre el MIEMBRO (nivel + código), no sobre el código a
  // secas: la provincia «09» es Burgos y la CCAA «09» es Cataluña, y cuando esto miraba
  // el espejo plano, añadir la segunda quitaba la primera.
  toggleInGroup: (groupId, codigo) =>
    set((s) => ({
      selectionGroups: s.selectionGroups.map((g) => {
        if (g.id !== groupId) return g;
        const m = miembroDe(codigo, s.nivel);
        const i = g.miembros.findIndex((x) => x.nivel === m.nivel && x.codigo === m.codigo);
        return {
          ...g,
          miembros:
            i >= 0 ? g.miembros.filter((_, j) => j !== i) : [...g.miembros, m],
        };
      }),
    })),

  // Baja desde la LISTA del grupo. No pasa por `toggleInGroup` porque ese interpreta el
  // código contra el nivel que se está mirando: quitar Burgos (provincia 09) desde la
  // vista de CCAA no lo quitaba y además añadía Cataluña (CCAA 09).
  quitarMiembroDeGrupo: (groupId, miembro) =>
    set((s) => ({
      selectionGroups: s.selectionGroups.map((g) =>
        g.id !== groupId
          ? g
          : {
              ...g,
              miembros: g.miembros.filter(
                (x) => !(x.nivel === miembro.nivel && x.codigo === miembro.codigo),
              ),
            },
      ),
    })),

  // Ctrl+RC en el mapa. Su única responsabilidad propia es AUTO-CREAR el grupo destino
  // cuando no hay ninguno activo; el alta/baja del código la hace `toggleInGroup`.
  toggleInActiveGroup: (codigo) => {
    const s = get();
    const activo =
      s.activeGroupId && s.selectionGroups.some((g) => g.id === s.activeGroupId)
        ? s.activeGroupId
        : null;
    if (!activo && s.selectionGroups.length >= MAX_GROUPS) return;
    const id = activo ?? get().createGroup();
    get().toggleInGroup(id, codigo);
  },

  clearGroup: (id) =>
    set((s) => ({
      selectionGroups: s.selectionGroups.map((g) =>
        g.id === id ? { ...g, miembros: [] } : g,
      ),
    })),

  restoreGroup: (g) => {
    const groups = get().selectionGroups;
    if (groups.length >= MAX_GROUPS) return groups[groups.length - 1]?.id ?? "";
    const id = makeGroupId();
    // Un grupo guardado antes de este bloque sólo trae códigos: se interpretan contra
    // el nivel que venga en el payload y, a falta de él, contra el de lo guardado sin nivel
    // (`NIVEL_DE_LO_GUARDADO_SIN_NIVEL`), el defecto de `readAmbitoPayload` desde la Fase 4.
    const miembros = Array.isArray(g.miembros)
      ? g.miembros.filter((m) => m && typeof m.nivel === "string" && typeof m.codigo === "string")
      : [];
    const codigos = Array.isArray(g.codigos) ? g.codigos : [];
    const newGroup: SelectionGroup = {
      id,
      label: g.label,
      color: g.color || nextColor(groups),
      miembros:
        miembros.length > 0 ? miembros : codigos.map((c) => miembroDe(c, g.nivel ?? NIVEL_DE_LO_GUARDADO_SIN_NIVEL)),
    };
    set({ selectionGroups: [...groups, newGroup], activeGroupId: id });
    return id;
  },
});
