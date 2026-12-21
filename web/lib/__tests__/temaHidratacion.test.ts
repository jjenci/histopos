import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El tema guardado no puede entrar en el store al crearlo, solo tras hidratar. El
 * servidor pinta siempre oscuro; si el primer render del cliente sale con el tema
 * claro, React aborta la hidratación (#418), rehace la raíz y devuelve <html> a
 * `dark`: el tema claro se perdía al recargar el workbench (ver `lib/store/uiSlice.ts`).
 */
describe("tema · se recoge tras hidratar, no al crear el store", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
    vi.resetModules();
  });

  it("con el tema claro guardado, el store nace oscuro y pasa a claro al rehidratar", async () => {
    localStorage.setItem("datamaps-theme", "light");
    const { useAppStore } = await import("@/lib/store");
    expect(useAppStore.getState().theme).toBe("dark");
    await Promise.resolve(useAppStore.persist.rehydrate());
    expect(useAppStore.getState().theme).toBe("light");
  });

  it("sin tema guardado sigue oscuro tras rehidratar", async () => {
    const { useAppStore } = await import("@/lib/store");
    await Promise.resolve(useAppStore.persist.rehydrate());
    expect(useAppStore.getState().theme).toBe("dark");
  });

  it("recoger el tema no toca la clase de <html>: eso lo hace el script de layout.tsx", async () => {
    localStorage.setItem("datamaps-theme", "light");
    document.documentElement.className = "dark"; // marca: si el store la tocase, se notaría
    const { useAppStore } = await import("@/lib/store");
    await Promise.resolve(useAppStore.persist.rehydrate());
    expect(useAppStore.getState().theme).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("datamaps-theme")).toBe("light");
  });
});
