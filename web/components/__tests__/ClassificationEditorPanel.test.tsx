import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import ClassificationEditorPanel from "@/components/panels/ClassificationEditorPanel";
import { useAppStore } from "@/lib/store";
import { ID_CLASIF_SISTEMA } from "@/lib/clasificacion";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { MEDIDA_RESULTADO } from "@/lib/dominios/electoral/resultado";

// «Clasificar partidos» (el panel «Bloques» del dominio electoral) no sale en el flujo e2e
// `sidebar-secciones`, que abre un dato y por eso enseña «Clases». Aquí se fija, en los dos
// temas, que pinta solo con tokens (PR 27, D5): el aviso de la clasificación del sistema con
// su icono, su salida como acción primaria y el editor de grupos y partidos. Se llega como en la
// app: mirando una elección, el panel pinta el hueco `clasificar` que rellena el dominio
// electoral (fase 2, E11); con un indicador, las Clases del núcleo.
vi.mock("@/lib/query/useTerritoryData", () => ({
  // Los partidos de la elección van en la extensión electoral de la vista.
  useTerritoryData: () => ({
    extensiones: {
      electoral: {
        partidos: [
          { sigla: "PP", color: "var(--cat-1)" },
          { sigla: "PSOE", color: "var(--cat-2)" },
        ],
      },
    },
  }),
}));

/** Paleta cruda de Tailwind o blanco/negro fijos: lo que no cambia con el tema. */
const CRUDO =
  /\b(?:bg|text|border|ring|placeholder)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/;
const crudas = (raiz: HTMLElement) =>
  Array.from(raiz.querySelectorAll("[class]"))
    .map((n) => n.getAttribute("class") ?? "")
    .filter((c) => CRUDO.test(c) || c.includes("dark:"));

const inicial = useAppStore.getState();
beforeEach(() => {
  useAppStore.setState({
    clasificaciones: inicial.clasificaciones,
    activeClasificacionId: ID_CLASIF_SISTEMA,
    // Mirando una elección: el resultado con la lente del ganador.
    dato: { ...DATO_INICIAL, metrica: MEDIDA_RESULTADO },
    lens: { kind: "ganador" },
  });
});
afterEach(() => {
  cleanup();
  document.documentElement.classList.remove("dark");
  useAppStore.setState(inicial, true);
});

describe("ClassificationEditorPanel · Clasificar partidos con tokens (PR 27)", () => {
  it.each([["claro"], ["oscuro"]])("en %s, la del sistema avisa con icono y se duplica para editarla", (tema) => {
    document.documentElement.classList.toggle("dark", tema === "oscuro");
    const { container } = render(<ClassificationEditorPanel />);

    const aviso = screen.getByText(/es del sistema y no se puede editar/);
    expect(aviso.parentElement?.querySelector("svg")).not.toBeNull();
    expect(aviso.parentElement?.className).toContain("text-warning");
    const duplicar = screen.getByRole("button", { name: "Duplicar y editar" });
    expect(duplicar.className).toContain("bg-accent");
    expect(duplicar.className).toContain("text-accent-fg");
    expect(crudas(container)).toEqual([]);

    fireEvent.click(duplicar);
    // La copia es editable: su nombre, sus grupos (con el color, que es un dato) y los partidos.
    // (el desplegable de clasificaciones también la enseña: se busca el campo del nombre)
    expect(screen.getAllByDisplayValue("Espectro (sistema) (copia)").some((el) => el.tagName === "INPUT")).toBe(true);
    expect(screen.queryByText(/es del sistema/)).toBeNull();
    expect(screen.getByRole("button", { name: "+ grupo" })).toBeTruthy();
    expect(screen.getAllByTitle("Eliminar grupo").length).toBeGreaterThan(0);
    expect(screen.getByText("PP")).toBeTruthy();
    expect(screen.getByRole("button", { name: "borrar" }).className).toContain("text-danger");
    expect(crudas(container)).toEqual([]);
    expect(container.innerHTML).not.toContain("text-white");
  });
});
