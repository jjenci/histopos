// `ConfirmarNivel` (fase 3, C2a, NIV-02): el nivel de una vista llegada de fuera se confirma contra
// la jerarquía cargada cuando la hay, o en cuanto su carga falla. La regla está en `confirmarNivel`
// (`urlVista.test.ts`); aquí, que el componente espera a la jerarquía, que con ella ya cargada
// confirma al aplicar, y que un fallo de la carga no deja nada pendiente.

import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import { vistaSistema } from "@/lib/core/vistasSistema";
import { APLICAR_ENLACE } from "@/lib/vista/urlVista";
import ConfirmarNivel from "@/lib/vista/ConfirmarNivel";
import { CLAVES_CARGADAS } from "./_nivelesCargados";

const jerarquia = vi.hoisted(() => ({
  clavesNivel: null as ReadonlySet<string> | null,
  errorJerarquia: false,
}));
vi.mock("@/lib/query/useHierarchy", () => ({ useHierarchy: () => jerarquia }));

const INICIAL = useAppStore.getState();
afterEach(() => {
  useAppStore.setState(INICIAL, true);
  jerarquia.clavesNivel = null;
  jerarquia.errorJerarquia = false;
});

const s = () => useAppStore.getState();

/** El store como lo deja un enlace leído (`APLICAR_ENLACE`), antes de que llegue la jerarquía. */
function trasEnlace(nivel: string) {
  s().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel } }, APLICAR_ENLACE);
  useAppStore.setState({ seleccion: { nivel, codigo: "08" }, selectedCodigo: "08" });
}

describe("ConfirmarNivel", () => {
  it("sin jerarquía no decide nada; cuando llega, uno que no nombra se lee como un enlace sin `n=`", () => {
    trasEnlace("planeta");
    const { rerender } = render(<ConfirmarNivel />);
    expect(s()).toMatchObject({ nivel: "planeta", nivelPorConfirmar: { nivel: "planeta", siNoExiste: "provincia" } });

    jerarquia.clavesNivel = CLAVES_CARGADAS;
    act(() => rerender(<ConfirmarNivel />));
    expect(s()).toMatchObject({
      nivel: "provincia",
      nivelPorConfirmar: null,
      seleccion: { nivel: "provincia", codigo: "08" },
      selectedCodigo: "08",
    });
  });

  it("uno que la jerarquía nombra se queda, y solo se suelta la marca", () => {
    jerarquia.clavesNivel = CLAVES_CARGADAS;
    render(<ConfirmarNivel />);
    // Un nivel servido (fase 3, C2b: las divisiones, por su profundidad).
    act(() => trasEnlace("2"));
    expect(s()).toMatchObject({ nivel: "2", nivelPorConfirmar: null });
  });

  it("un nivel de la forma vieja (`adm2`, antes de C2b) ya no lo nombra la jerarquía: se lee como un enlace sin `n=`", () => {
    jerarquia.clavesNivel = CLAVES_CARGADAS;
    render(<ConfirmarNivel />);
    act(() => trasEnlace("adm2"));
    expect(s()).toMatchObject({ nivel: "provincia", nivelPorConfirmar: null });
  });

  it("si la carga de la jerarquía falla, lo pendiente se resuelve como un nivel que no conoce", () => {
    trasEnlace("planeta");
    const { rerender } = render(<ConfirmarNivel />);
    expect(s().nivel).toBe("planeta");
    jerarquia.errorJerarquia = true;
    act(() => rerender(<ConfirmarNivel />));
    expect(s()).toMatchObject({ nivel: "provincia", nivelPorConfirmar: null });
  });

  it("una vista guardada con un nivel inventado, con la jerarquía ya cargada, abre al momento por el de aterrizaje", () => {
    jerarquia.clavesNivel = CLAVES_CARGADAS;
    render(<ConfirmarNivel />);
    act(() => s().aplicarVista({ ...vistaSistema("general")!, nivel: "planeta" }));
    expect(s()).toMatchObject({ nivel: "pais", nivelPorConfirmar: null });
    // Y una con un nivel que existe, intacta.
    act(() => s().aplicarVista({ ...vistaSistema("general")!, nivel: "ccaa" }));
    expect(s()).toMatchObject({ nivel: "ccaa", nivelPorConfirmar: null });
  });

  it("sin nada por confirmar no toca el store", () => {
    jerarquia.clavesNivel = new Set<string>();
    useAppStore.setState({ nivel: "comarca", nivelPorConfirmar: null });
    render(<ConfirmarNivel />);
    expect(s().nivel).toBe("comarca");
  });
});
