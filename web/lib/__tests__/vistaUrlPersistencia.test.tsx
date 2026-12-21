import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { VERSION_LAYOUT } from "@/lib/store/migraciones";

/**
 * El arranque de la vista contra el `localStorage` del usuario. Lo que se prueba es
 * que NADA de lo que pasa al arrancar —un `set()` de un hijo antes de rehidratar,
 * un enlace ajeno, la recarga de la propia URL, un enlace a un escenario— destruye
 * lo que el usuario tenía guardado.
 */

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const CLAVE = "datamaps-layout";
const FUSION = { id: "f1", label: "Fusión 1", color: "#0ea5e9", nivel: "provincia", codigos: ["08", "17"] };
const FUSION_ESCENARIO = { ...FUSION, id: "fe", label: "Del escenario" };

vi.mock("@/lib/query/useEscenarios", () => ({
  cargarEscenario: vi.fn(async (id: string) => {
    // `VIEJO`: uno guardado con una versión anterior de la aplicación (schema 19).
    if (id !== "X" && id !== "VIEJO") throw new Error("no existe");
    return {
      id,
      nombre: `Escenario ${id}`,
      numero: 1,
      payload: { schema: id === "X" ? 20 : 19, vista: { nivel: "ccaa" }, fusiones: [FUSION_ESCENARIO] },
    };
  }),
}));

function sembrar() {
  localStorage.setItem(
    CLAVE,
    JSON.stringify({
      version: VERSION_LAYOUT,
      state: { fusiones: [FUSION], gruposEstilo: "frontera", wbPanelAncho: 600 },
    }),
  );
}

const guardado = () => JSON.parse(localStorage.getItem(CLAVE)!).state;

let root: Root | null = null;

/** Monta el provider con un hijo que hace `set()` en su efecto, como `MapCanvas`. */
async function arrancar(search: string) {
  window.history.replaceState(null, "", search ? `/?${search}` : "/");
  vi.resetModules();
  const { useAppStore } = await import("@/lib/store");
  const { VistaUrlProvider, useEnlaceCompartido } = await import("@/lib/vista/VistaUrlProvider");
  const { buildHierarchy } = await import("@/lib/core/hierarchy");

  const ctx: { actual: ReturnType<typeof useEnlaceCompartido> | null } = { actual: null };
  function Hijo() {
    const setHierarchy = useAppStore((s) => s.setHierarchy);
    const valor = useEnlaceCompartido();
    useEffect(() => {
      ctx.actual = valor;
    });
    useEffect(() => {
      setHierarchy(buildHierarchy(undefined));
    }, [setHierarchy]);
    return null;
  }

  root = createRoot(document.createElement("div"));
  await act(async () => {
    root!.render(React.createElement(VistaUrlProvider, null, React.createElement(Hijo)));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  return { useAppStore, ctx };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  sembrar();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

describe("arranque de la vista · lo persistido sobrevive", () => {
  it("un set() anterior a la rehidratación no pisa el localStorage", async () => {
    const { useAppStore } = await arrancar("");
    expect(guardado().fusiones).toEqual([FUSION]);
    expect(useAppStore.getState().fusiones).toEqual([FUSION]);
    expect(useAppStore.getState().gruposEstilo).toBe("frontera");
    expect(useAppStore.getState().wbPanelAncho).toBe(600);
  });

  it("tras arrancar, los cambios del usuario sí se guardan", async () => {
    const { useAppStore } = await arrancar("");
    act(() => useAppStore.setState({ gruposEstilo: "relleno" }));
    expect(guardado().gruposEstilo).toBe("relleno");
    expect(guardado().fusiones).toEqual([FUSION]);
  });

  it("un enlace ajeno suspende lo propio en memoria, no en el localStorage", async () => {
    const { useAppStore, ctx } = await arrancar("n=ccaa");
    expect(ctx.actual!.enlace.activo).toBe(true);
    expect(useAppStore.getState().nivel).toBe("ccaa");
    expect(useAppStore.getState().fusiones).toEqual([]);
    expect(guardado().fusiones).toEqual([FUSION]);
    expect(guardado().gruposEstilo).toBe("frontera");

    await act(async () => {
      await ctx.actual!.volverALoMio();
    });
    expect(useAppStore.getState().fusiones).toEqual([FUSION]);
    expect(useAppStore.getState().gruposEstilo).toBe("frontera");
    expect(guardado().fusiones).toEqual([FUSION]);
  });

  it("«Volver a lo mío» deja en la URL lo que se ve, no una `/` vacía", async () => {
    const { useAppStore, ctx } = await arrancar("n=municipio&d=resultado&l=participacion&sel=28079");
    expect(ctx.actual!.enlace.conLoSuyo).toBe(true);
    await act(async () => {
      await ctx.actual!.volverALoMio();
    });
    // La navegación no se persiste: sigue siendo la del enlace, y la URL lo dice.
    expect(useAppStore.getState().nivel).toBe("municipio");
    const url = new URLSearchParams(window.location.search);
    expect(url.get("n")).toBe("municipio");
    expect(url.get("l")).toBe("participacion");
    expect(url.get("sel")).toBe("28079");
    // Y ya es la URL propia de la pestaña: recargarla no es un enlace ajeno.
    expect(sessionStorage.getItem("datamaps-url-propia")).toBe(url.toString());
    expect(ctx.actual!.enlace.activo).toBe(false);
  });

  it("un primer visitante (nada guardado) no tiene «lo mío»: el enlace pasa a ser lo suyo", async () => {
    localStorage.clear();
    const { useAppStore, ctx } = await arrancar("n=ccaa");
    expect(ctx.actual!.enlace.activo).toBe(true);
    expect(ctx.actual!.enlace.conLoSuyo).toBe(false);
    expect(useAppStore.getState().nivel).toBe("ccaa");
    // Lo que haga desde aquí se guarda, y la URL que escribe es la propia de la pestaña.
    act(() => useAppStore.setState({ gruposEstilo: "frontera", nivel: "municipio" }));
    expect(guardado().gruposEstilo).toBe("frontera");
    expect(sessionStorage.getItem("datamaps-url-propia")).toContain("n=municipio");
  });

  it("haber cerrado solo la bienvenida no cuenta como «lo mío»", async () => {
    localStorage.setItem(CLAVE, JSON.stringify({ version: VERSION_LAYOUT, state: { onboardingDismissed: true } }));
    const { ctx } = await arrancar("n=ccaa");
    expect(ctx.actual!.enlace.conLoSuyo).toBe(false);
  });

  it("recargar la URL que escribió esta pestaña no es un enlace ajeno", async () => {
    sessionStorage.setItem("datamaps-url-propia", "n=ccaa");
    const { useAppStore, ctx } = await arrancar("n=ccaa");
    expect(ctx.actual!.enlace.activo).toBe(false);
    expect(useAppStore.getState().nivel).toBe("ccaa");
    expect(useAppStore.getState().fusiones).toEqual([FUSION]);
    expect(useAppStore.getState().gruposEstilo).toBe("frontera");
    expect(guardado().fusiones).toEqual([FUSION]);
  });

  it("la pestaña marca como propia la URL que escribe, salvo viendo un enlace ajeno", async () => {
    const propio = await arrancar("");
    act(() => propio.useAppStore.setState({ nivel: "ccaa" }));
    // Sin dato y con el mapa político (el aterrizaje): la lente es la de defecto, no se escribe.
    expect(window.location.search).toBe("?n=ccaa");
    expect(sessionStorage.getItem("datamaps-url-propia")).toBe("n=ccaa");

    await act(async () => root?.unmount());
    sessionStorage.clear();
    const ajeno = await arrancar("n=ccaa");
    act(() => ajeno.useAppStore.setState({ nivel: "provincia" }));
    expect(sessionStorage.getItem("datamaps-url-propia")).toBeNull();
  });
});

describe("arranque de la vista · enlaces a un escenario", () => {
  it("reabrir la URL que la app escribe tras cargarlo conserva sus fusiones", async () => {
    const { useAppStore } = await arrancar("n=ccaa&e=X&v=1");
    expect(useAppStore.getState().nivel).toBe("ccaa");
    expect(useAppStore.getState().fusiones).toEqual([FUSION_ESCENARIO]);
    expect(window.location.search).toContain("e=X");
    expect(guardado().fusiones).toEqual([FUSION]);
  });

  it("una pregunta distinta cambia la pregunta, no las fusiones del escenario", async () => {
    const { useAppStore } = await arrancar("n=municipio&e=X&v=1");
    expect(useAppStore.getState().nivel).toBe("municipio");
    expect(useAppStore.getState().fusiones).toEqual([FUSION_ESCENARIO]);
  });

  it("si el escenario no existe, la URL no arrastra su id", async () => {
    const { useAppStore, ctx } = await arrancar("e=NOPE");
    expect(ctx.actual!.enlace.error).not.toBeNull();
    act(() => useAppStore.setState({ nivel: "ccaa" }));
    expect(window.location.search).not.toContain("e=NOPE");
  });

  it("si el escenario no existe, se enseña la pregunta que el propio enlace trae", async () => {
    const { useAppStore, ctx } = await arrancar("n=ccaa&d=censo&e=NOPE");
    expect(ctx.actual!.enlace.error).not.toBeNull();
    expect(ctx.actual!.enlace.activo).toBe(true);
    expect(useAppStore.getState().nivel).toBe("ccaa");
    expect(useAppStore.getState().dato.metrica).toEqual({ kind: "censo" });
    // Como un enlace corto: lo del receptor se aparta en memoria y nada más.
    expect(useAppStore.getState().fusiones).toEqual([]);
    expect(guardado().fusiones).toEqual([FUSION]);
    expect(window.location.search).not.toContain("e=NOPE");
  });

  it("uno de una versión anterior no se abre: el chip lo dice, y vale la pregunta del enlace", async () => {
    const { useAppStore, ctx } = await arrancar("n=municipio&e=VIEJO&v=1");
    expect(ctx.actual!.enlace.error).toContain("versión anterior");
    expect(useAppStore.getState().nivel).toBe("municipio");
    // Nada del escenario: ni sus fusiones ni su id en la URL ni como escenario activo.
    expect(useAppStore.getState().fusiones).toEqual([]);
    expect(useAppStore.getState().escenarioActivo).toBeNull();
    expect(window.location.search).not.toContain("e=VIEJO");
    expect(guardado().fusiones).toEqual([FUSION]);
  });

  it("si no existe y el enlace no trae pregunta, la vista del receptor no se toca", async () => {
    const { useAppStore, ctx } = await arrancar("e=NOPE");
    expect(ctx.actual!.enlace.error).not.toBeNull();
    expect(useAppStore.getState().nivel).toBe("pais");
    expect(useAppStore.getState().fusiones).toEqual([FUSION]);
  });
});

describe("«Volver a lo mío» · la clasificación del sistema", () => {
  it("conserva la que ya se cargó de la BD en vez de volver a la de fábrica", async () => {
    const { ID_CLASIF_SISTEMA } = await import("@/lib/clasificacion");
    const { useAppStore, ctx } = await arrancar("n=ccaa");
    const sistema = () =>
      useAppStore.getState().clasificaciones.find((c) => c.id === ID_CLASIF_SISTEMA)!;
    const deBd = { ...sistema(), label: "Sistema (BD)", grupos: sistema().grupos.slice(0, 1) };
    act(() => useAppStore.getState().replaceSistema(deBd));

    await act(async () => {
      await ctx.actual!.volverALoMio();
    });
    expect(sistema().label).toBe("Sistema (BD)");
    expect(sistema().grupos).toEqual(deBd.grupos);
    // Y lo demás sí vuelve a ser lo del navegador.
    expect(useAppStore.getState().fusiones).toEqual([FUSION]);
  });
});
