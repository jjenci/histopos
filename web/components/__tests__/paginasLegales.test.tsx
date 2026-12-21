import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { forwardRef, type AnchorHTMLAttributes } from "react";
import { AvisoLegal } from "@/components/legal/AvisoLegal";
import { Privacidad } from "@/components/legal/Privacidad";
import { CondicionesApi } from "@/components/legal/CondicionesApi";
import { LicenciaExports } from "@/components/legal/LicenciaExports";
import { LicenciasYCreditos } from "@/components/legal/LicenciasYCreditos";
import { PENDIENTE, valoresLegalesDeEnv } from "@/lib/core/legal";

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

const completo = valoresLegalesDeEnv({
  DATAMAPS_TITULAR: "Alguien Apellido",
  DATAMAPS_NIF: "00000000T",
  DATAMAPS_DOMICILIO: "Calle Mayor 1",
  DATAMAPS_CONTACTO: "contacto@datamaps.example",
});
const vacio = valoresLegalesDeEnv({});

describe("páginas legales", () => {
  it("cada una tiene su h1 y ninguna cuenta nada del operador que no venga del entorno", () => {
    for (const el of [
      <AvisoLegal key="a" v={completo} />,
      <Privacidad key="p" v={completo} />,
      <CondicionesApi key="c" v={completo} />,
      <LicenciaExports key="l" />,
      <LicenciasYCreditos key="x" v={completo} datos={null} generada="2026-11-04" />,
    ]) {
      const { container, unmount } = render(el);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBeTruthy();
      expect(container.textContent).not.toMatch(/jjenci|github\.com|\/home\/|\b\d{1,3}(\.\d{1,3}){3}\b/);
      unmount();
    }
  });

  it("el aviso legal enseña titular, NIF, domicilio y contacto como enlace de correo", () => {
    render(<AvisoLegal v={completo} />);
    expect(screen.getByText("Alguien Apellido")).toBeTruthy();
    expect(screen.getByText(/00000000T/)).toBeTruthy();
    const correo = screen.getAllByRole("link", { name: "contacto@datamaps.example" })[0];
    expect(correo.getAttribute("href")).toBe("mailto:contacto@datamaps.example");
  });

  it("lo que falta en el entorno se ve como pendiente, no se inventa", () => {
    const { container } = render(<Privacidad v={vacio} />);
    expect(container.textContent).toContain(PENDIENTE);
  });

  it("licencias y créditos: sin BD lo dice; con datos, una fila por fuente con licencia enlazada", () => {
    const { unmount } = render(<LicenciasYCreditos v={completo} datos={null} generada="2026-11-04" />);
    expect(screen.getByText(/no está disponible ahora mismo/)).toBeTruthy();
    unmount();
    render(
      <LicenciasYCreditos
        v={completo}
        generada="2026-11-04"
        datos={{
          fuentes: [
            {
              sourceId: "ine",
              proveedor: "INE",
              nombre: "Padrón",
              licencia: "RISP",
              evidenciaUrl: "https://ine.es/aviso",
              leidaEl: "2026-09-10",
              atribucion: "Elaboración propia con datos del INE",
              urlOficial: "https://ine.es",
              flags: { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" },
            },
          ],
          excepciones: [],
          fronteras: [{ fuente: "geoBoundaries", licencia: "ODbL 1.0", clase: "copyleft", unidades: 141 }],
          historicas: [
            {
              clave: "cliopatria",
              nombre: "Cliopatria",
              atribucion: "Cliopatria, Seshat Global History Databank, v0.2.1, CC BY 4.0",
              licencia: "CC-BY-4.0",
              licenciaUrl: "https://creativecommons.org/licenses/by/4.0/",
              origenUrl: "https://doi.org/10.5281/zenodo.23128623",
              aviso: null,
            },
          ],
        }}
      />,
    );
    expect(screen.getByRole("link", { name: "RISP" }).getAttribute("href")).toBe("https://ine.es/aviso");
    expect(screen.getByText("Elaboración propia con datos del INE")).toBeTruthy();
    expect(screen.getByText("ODbL 1.0")).toBeTruthy();
    expect(screen.getByRole("link", { name: /openstreetmap\.org\/copyright/ })).toBeTruthy();
    // Las fuentes de fronteras históricas, con su atribución literal y su licencia enlazada.
    expect(screen.getByText("Cliopatria, Seshat Global History Databank, v0.2.1, CC BY 4.0")).toBeTruthy();
    expect(screen.getByRole("link", { name: "CC-BY-4.0" }).getAttribute("href")).toBe(
      "https://creativecommons.org/licenses/by/4.0/",
    );
    expect(screen.getByRole("link", { name: "Cliopatria" }).getAttribute("href")).toBe("https://doi.org/10.5281/zenodo.23128623");
  });

  it("la privacidad nombra las dos cookies que existen: la del idioma y la de sesión del operador", () => {
    const { container } = render(<Privacidad v={completo} />);
    expect(container.textContent).toContain("dm-idioma");
    expect(container.textContent).toContain("dm_sesion");
  });

  it("los enlaces internos de un texto legal son rutas de la app", () => {
    render(<AvisoLegal v={completo} />);
    const interno = screen.getAllByRole("link", { name: "Licencias y créditos" })[0];
    expect(interno.getAttribute("href")).toBe("/licencias");
  });
});
