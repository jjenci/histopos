import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { forwardRef, type AnchorHTMLAttributes } from "react";
import { es } from "@/lib/i18n/es";
import { PAGINAS_LEGALES } from "@/lib/core/identidad";
import { PieApp } from "@/components/shell/PieApp";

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

describe("PieApp", () => {
  it("enlaza las cinco páginas legales con su título y nombra al titular", () => {
    render(<PieApp titular="Alguien" />);
    const nav = screen.getByRole("navigation", { name: es.pie.legal });
    for (const p of PAGINAS_LEGALES) {
      const enlace = within(nav).getByRole("link", { name: es.legal[p.clave].titulo });
      expect(enlace.getAttribute("href")).toBe(p.ruta);
    }
    expect(screen.getByText(new RegExp(`© ${new Date().getFullYear()} Alguien`))).toBeTruthy();
  });

  it("sin titular, el nombre del producto; nunca una identidad inventada", () => {
    const { container } = render(<PieApp />);
    expect(screen.getByText(new RegExp(es.appNav.marca))).toBeTruthy();
    expect(container.textContent).not.toMatch(/jjenci|github\.com/);
  });
});
