import { describe, expect, it } from "vitest";
import { resolverVersiones } from "../query/useVersionesResueltas";
import { versionNueva, type VersionEscenario } from "../core/escenario";

function mkVersion(p: Partial<VersionEscenario> = {}): VersionEscenario {
  return { ...versionNueva("v1", "Sim"), ...p };
}

const local = mkVersion({ id: "loc" });
const derivado = mkVersion({ id: "der", base: { kind: "escenario", parentId: "loc" } });
const global = mkVersion({ id: "glob", label: "Espectro", ambito: "global" });

describe("resolverVersiones", () => {
  it("sin global activo no reescribe nada", () => {
    const { activeVersion, globalVersion, versionsById } = resolverVersiones(
      [local, derivado, global], "loc", null,
    );
    expect(globalVersion).toBeNull();
    expect(activeVersion).toBe(local);
    expect(versionsById.get("loc")).toBe(local);
    expect(versionsById.get("der")).toBe(derivado);
  });

  it("con global activo, el local-raíz cuelga del global", () => {
    const { activeVersion, versionsById } = resolverVersiones(
      [local, derivado, global], "loc", "glob",
    );
    expect(activeVersion?.base).toEqual({ kind: "escenario", parentId: "glob" });
    expect(versionsById.get("loc")?.base).toEqual({ kind: "escenario", parentId: "glob" });
  });

  it("el propio global y los ya derivados no se reescriben", () => {
    const { versionsById } = resolverVersiones([local, derivado, global], "loc", "glob");
    // El global sigue colgando de la elección: es la raíz, no puede colgar de sí mismo.
    expect(versionsById.get("glob")).toBe(global);
    // El derivado ya cuelga de su padre; el global entra por la cadena del padre.
    expect(versionsById.get("der")).toBe(derivado);
  });

  it("Real con global activo ES el global (no identidad)", () => {
    const { activeVersion } = resolverVersiones([local, global], "real", "glob");
    expect(activeVersion).toBe(global);
  });

  it("Real sin global activo es identidad", () => {
    expect(resolverVersiones([local], "real", null).activeVersion).toBeNull();
  });

  it("un id activo inexistente cae a Real (o al global si lo hay)", () => {
    expect(resolverVersiones([local], "fantasma", null).activeVersion).toBeNull();
    expect(resolverVersiones([local, global], "fantasma", "glob").activeVersion).toBe(global);
  });
});
