import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import SeccionHistoria from "@/lib/dominios/historico/ui/SeccionHistoria";
import { URL_PROCEDIMIENTO_EDITORIAL } from "@/lib/core/territorios";
import { t } from "@/lib/i18n";
import type { FichaEntidadHist as FichaHist } from "@/lib/dominios/historico/fichaEntidad";

afterEach(cleanup);

let ficha: FichaHist | null = null;
vi.mock("@/lib/dominios/historico/useFichaEntidad", () => ({ useFichaEntidad: () => ({ ficha, cargando: false }) }));

const BASE: FichaHist = {
  codigo: "CHL", entidadId: 1, urn: "entidad:id:1", nombre: "Chile", qid: "Q298", alpha3: "CHL",
  tipo: "state", tipoEtiqueta: "Estado", vigenciaDesde: "1818-02-12", vigenciaHasta: null, precision: "day",
  nombres: [], predecesores: [], sucesores: [], mandatos: [], fechaRelaciones: "1899-01-15",
  dependeDe: null, dependencias: [], alianzas: [], fuentes: [], lindeEditorial: null,
};

describe("SeccionHistoria: linde editorial", () => {
  it("sin linde editorial no pinta la fila", () => {
    ficha = BASE;
    render(<SeccionHistoria codigo="CHL" activo />);
    expect(screen.getByTestId("inspector-historia")).toBeDefined();
    expect(screen.queryByTestId("inspector-historia-linde-editorial")).toBeNull();
  });

  it("la cabecera lleva la etiqueta beta del dominio histórico", () => {
    ficha = BASE;
    render(<SeccionHistoria codigo="CHL" activo />);
    const cabecera = screen.getByText(t("panelesDatos.inspector.historia.titulo"));
    expect(cabecera.tagName).toBe("H3");
    expect(within(cabecera).getByText(t("dominios.etiquetaBeta.texto"))).toBeTruthy();
  });

  it("con linde editorial: confianza, nota, estado respecto a OHM y enlace al procedimiento", () => {
    ficha = {
      ...BASE,
      lindeEditorial: {
        clave: "chile_1898_puna", confianza: "probable", nota: "Cosida con la Puna de Atacama",
        fuente: "Editorial", licencia: "CC0-1.0", ohmEstado: "pendiente",
      },
    };
    render(<SeccionHistoria codigo="CHL" activo />);
    const fila = screen.getByTestId("inspector-historia-linde-editorial");
    expect(fila.textContent).toContain("Linde editorial · confianza probable · Cosida con la Puna de Atacama");
    expect(fila.textContent).toContain("pendiente de contribuir a OHM");
    expect(fila.querySelector("a")?.getAttribute("href")).toBe(URL_PROCEDIMIENTO_EDITORIAL);
  });

  it("sin catálogo (nota null) sale sin nota", () => {
    ficha = {
      ...BASE,
      lindeEditorial: { clave: "x", confianza: "doubtful", nota: null, fuente: "Editorial", licencia: "PD", ohmEstado: null },
    };
    render(<SeccionHistoria codigo="CHL" activo />);
    expect(screen.getByTestId("inspector-historia-linde-editorial").textContent).toContain("Linde editorial · confianza dudosa");
  });
});
