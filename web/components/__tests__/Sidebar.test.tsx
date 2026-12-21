import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { MEDIDA_RESULTADO } from "@/lib/dominios/electoral/resultado";
import type { Lens, QueryMetric } from "@/lib/store/types";

// El rail del Workbench (§3.4 de `docs/diseno-producto.md`): cinco secciones, y la cuarta se
// rotula según el dominio de lo que se mira. Contra el registro de verdad (fase 2, E11): las
// secciones son los paneles de la zona `rail` (`panelesVisibles`) y el título del clasificador
// lo pone el dominio que rellena su hueco (`tituloDe`); el dominio sale del store
// (`useDominioActivo`), no de un doble.

// El contenido de la sección no es lo que se prueba: se sustituye por una marca.
vi.mock("@/components/panels/registry", async (original) => {
  const m = await original<typeof import("@/components/panels/registry")>();
  return {
    ...m,
    PANEL_REGISTRY: Object.fromEntries(
      Object.entries(m.PANEL_REGISTRY).map(([id, meta]) => [id, { ...meta, render: () => <p>contenido de {id}</p> }]),
    ),
  };
});

import Sidebar from "@/components/workbench/Sidebar";

const INICIAL = useAppStore.getState();

/** Lo que se mira: una elección (el resultado con la lente del ganador) o un indicador. */
function mirar(metrica: QueryMetric, lens: Lens, wbSeccion: string | null = null) {
  useAppStore.setState({ dato: { ...DATO_INICIAL, metrica }, lens, wbSeccion: wbSeccion as never });
}
const unaEleccion = (seccion?: string) => mirar(MEDIDA_RESULTADO, { kind: "ganador" }, seccion);
const unDato = (seccion?: string) => mirar({ kind: "indicador", codigo: "pib" }, { kind: "politico" }, seccion);

const rail = () =>
  within(screen.getByRole("navigation", { name: "Secciones de análisis" }))
    .getAllByRole("button")
    .map((b) => b.getAttribute("aria-label"));

afterEach(() => {
  cleanup();
  useAppStore.setState(INICIAL, true);
});

describe("Sidebar · rail de cinco secciones", () => {
  it("con una elección: Datos, Consultas, Grupos, Bloques y Escenarios (sin Funcionalidades)", () => {
    unaEleccion();
    render(<Sidebar />);
    expect(rail()).toEqual(["Datos activos", "Consultas", "Grupos", "Bloques", "Escenarios"]);
  });

  it("con un dato, el mismo hueco se llama Clases", () => {
    unDato();
    render(<Sidebar />);
    expect(rail()).toEqual(["Datos activos", "Consultas", "Grupos", "Clases", "Escenarios"]);
  });

  it("abierta, la cabecera de la sección también sigue al dominio", () => {
    unDato("clasificador");
    render(<Sidebar />);
    expect(screen.getByText("contenido de clasificador")).toBeTruthy();
    // El nombre sale dos veces: en el botón del rail (abierto, con etiqueta) y en la cabecera.
    expect(screen.getAllByText("Clases")).toHaveLength(2);
    expect(screen.queryByText("Bloques")).toBeNull();
  });

  it("una sección que ya no existe (un estado viejo sin migrar) deja el rail plegado", () => {
    unaEleccion("funcionalidades");
    render(<Sidebar />);
    expect(screen.queryByText(/^contenido de/)).toBeNull();
    expect(rail()).toHaveLength(5);
  });
});
