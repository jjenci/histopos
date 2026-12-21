import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { forwardRef, type AnchorHTMLAttributes } from "react";
import { FILTROS_VACIOS } from "@/lib/agentes/filtros";
import { es } from "@/lib/i18n/es";
import { ocultoA } from "./anchoSimulado";

// La ficha de un agente: anclas por faceta y, en su página propia, el índice lateral de
// facetas desde `lg` (§6.9, §8 regla 5).

const FICHA = {
  urn: "entidad:ine_provincia:28",
  tipo: {
    clave: "entidad",
    label_sing: "Entidad",
    label_plur: "Entidades",
    facetas: [
      { clave: "ficha", tipo: "ficha", rol: null, label: "Ficha", descripcion: "", orden: 0 },
      { clave: "poblacion", tipo: "tabla", rol: null, label: "Población", descripcion: "", orden: 1 },
      { clave: "hijas", tipo: "tabla", rol: null, label: "Hijas", descripcion: "", orden: 2 },
    ],
  },
  nombre: "Madrid",
  campos: { tipo: "provincia" },
  codigos: [{ esquema: "ine_provincia", codigo: "28", primario: true, vigencia: "(,)" }],
  niveles: [],
  conteos: { ficha: 1, poblacion: 42, hijas: 179 },
  mapa: null,
  mapaHist: null,
};

vi.mock("@/lib/agentes/cliente", () => ({ getFicha: async () => FICHA }));
vi.mock("@/components/explorador/TablaFaceta", () => ({
  TablaFaceta: ({ faceta }: { faceta: { clave: string } }) => <table data-testid={`tabla-${faceta.clave}`} />,
}));
vi.mock("next/link", () => ({
  default: forwardRef<HTMLAnchorElement, AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>(
    function Enlace({ href, children, ...rest }, ref) {
      return (
        <a ref={ref} href={href} {...rest}>
          {children}
        </a>
      );
    },
  ),
}));

import { FichaAgente } from "@/components/explorador/FichaAgente";

const pintar = (props: Partial<React.ComponentProps<typeof FichaAgente>> = {}) => {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <FichaAgente urn={FICHA.urn} filtros={FILTROS_VACIOS} {...props} />
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  window.location.hash = "";
});
afterEach(cleanup);

describe("FichaAgente", () => {
  it("cada faceta es una sección con su ancla", async () => {
    pintar();
    const poblacion = await screen.findByRole("button", { name: /Población/ });
    expect(poblacion.closest("section")!.id).toBe("poblacion");
    expect(poblacion.className).toContain("max-md:min-h-11");
  });

  it("sin «indice» no hay índice; con él, un enlace por faceta que la abre, oculto hasta lg", async () => {
    pintar();
    await screen.findByRole("button", { name: /Población/ });
    expect(screen.queryByRole("navigation", { name: es.explorador.ficha.indice })).toBeNull();
    cleanup();

    pintar({ indice: true });
    const nav = await screen.findByRole("navigation", { name: es.explorador.ficha.indice });
    expect(ocultoA(nav, 900)).toBe(true);
    expect(ocultoA(nav, 1280)).toBe(false);
    const enlaces = within(nav).getAllByRole("link");
    expect(enlaces.map((a) => a.getAttribute("href"))).toEqual(["#ficha", "#poblacion", "#hijas"]);
    expect(screen.queryByTestId("tabla-poblacion")).toBeNull();
    fireEvent.click(enlaces[1]);
    expect(screen.getByTestId("tabla-poblacion")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Población/ }).getAttribute("aria-expanded")).toBe("true");
  });

  it("llegar con #hijas en la URL abre esa faceta", async () => {
    window.location.hash = "#hijas";
    pintar({ indice: true });
    expect(await screen.findByTestId("tabla-hijas")).toBeTruthy();
  });
});
