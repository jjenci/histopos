import { describe, expect, it } from "vitest";
import { create } from "zustand";
import { expresionesGrupos } from "@/lib/map/capasGrupos";
import { createSelectionSlice, GROUP_COLORS, MAX_GROUPS } from "@/lib/store/selectionSlice";
import type { AppState } from "@/lib/store/types";

describe("grupos · tope y paleta", () => {
  it("caben al menos 1028 grupos y la paleta cicla", () => {
    expect(MAX_GROUPS).toBeGreaterThanOrEqual(1028);
    // Solo el slice de selección: es lo único que tocan createGroup y compañía.
    const store = create<AppState>()((...a) => createSelectionSlice(...a) as unknown as AppState);
    for (let i = 0; i < MAX_GROUPS; i++) store.getState().createGroup();
    const grupos = store.getState().selectionGroups;
    expect(grupos).toHaveLength(MAX_GROUPS);
    expect(new Set(grupos.map((g) => g.id)).size).toBe(MAX_GROUPS);
    expect(grupos[GROUP_COLORS.length].color).toBe(grupos[0].color);

    // Pasado el tope no se crea ninguno: devuelve el último.
    const ultimo = store.getState().createGroup();
    expect(ultimo).toBe(grupos[grupos.length - 1].id);
    expect(store.getState().selectionGroups).toHaveLength(MAX_GROUPS);
  });
});

describe("map/capasGrupos · expresionesGrupos", () => {
  it("sin grupos no casa nada", () => {
    const e = expresionesGrupos([], new Set());
    expect(e.filter).toEqual(["==", ["get", "clave"], "__none__"]);
  });

  it("un match por código; el último grupo gana y respeta el relleno por valor", () => {
    const e = expresionesGrupos(
      [
        { id: "a", color: "#111111", codigos: ["01", "02"] },
        { id: "b", color: "#222222", codigos: ["02", "03"] },
      ],
      new Set(["b"]),
    );
    expect(e.filter).toEqual(["in", ["get", "clave"], ["literal", ["01", "02", "03"]]]);
    expect(e.color).toEqual([
      "match", ["get", "clave"],
      "01", "#111111", "02", "#222222", "03", "#222222",
      "#000000",
    ]);
    expect(e.opacidad).toEqual(["match", ["get", "clave"], "01", 0.42, "02", 0, "03", 0, 0]);
  });
});
