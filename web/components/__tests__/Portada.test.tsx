import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { es } from "@/lib/i18n/es";
import { en } from "@/lib/i18n/en";
import { t } from "@/lib/i18n";
import { CIFRAS, URL_REPOSITORIO, formatearCifra } from "@/lib/portada/cifras";
import { FUENTES } from "@/lib/portada/fuentes";

// La portada (`/inicio`): un solo h1 con el claim, las dos puertas (mapa y fichas), las cifras
// del README, la ilustración decorativa y, en inglés, los enlaces con su prefijo y el cambio
// de idioma con `<a>` duros.

vi.mock("next/navigation", () => ({
  usePathname: () => "/inicio",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, prefetch: _p, ...rest }: { href: string; children: React.ReactNode; prefetch?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { CuerpoPortada, metadatosPortada } from "@/components/portada/Portada";
import { PiePortada } from "@/components/portada/PiePortada";
import { IdiomaIngles } from "@/lib/i18n/IdiomaIngles";

describe("Portada (es)", () => {
  it("tiene un solo h1 con el claim y las dos puertas", () => {
    render(<CuerpoPortada locale="es" />);
    const h1 = screen.getAllByRole("heading", { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0].textContent).toBe(es.portada.hero.titulo);
    expect(screen.getByRole("link", { name: es.portada.hero.abrirMapa }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: es.portada.hero.explorar }).getAttribute("href")).toBe("/explorador");
  });

  it("enseña las cifras del README formateadas en español", () => {
    render(<CuerpoPortada locale="es" />);
    expect(screen.getByText(formatearCifra(CIFRAS.observaciones, "es"))).toBeTruthy();
    expect(screen.getByText(formatearCifra(CIFRAS.municipios, "es"))).toBeTruthy(); // «8.119», con punto
    expect(screen.getByText(t("portada.cifras.elecciones", { desde: CIFRAS.eleccionesDesde, hasta: CIFRAS.eleccionesHasta }))).toBeTruthy();
  });

  it("la ilustración es decorativa y no hay otra imagen con nombre", () => {
    render(<CuerpoPortada locale="es" />);
    const svg = screen.getByTestId("ilustracion-portada");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryAllByRole("img")).toEqual([]);
  });

  it("las secciones técnicas: fórmula, bloques, código abierto y cada fuente con su enlace", () => {
    render(<CuerpoPortada locale="es" />);
    expect(screen.getByRole("heading", { level: 2, name: es.portada.como.titulo })).toBeTruthy();
    expect(screen.getByText(es.portada.como.formula)).toBeTruthy();
    for (const clave of ["ubicacion", "tiempo", "dato", "escenarios"] as const) {
      expect(screen.getByRole("heading", { level: 3, name: es.portada.como[clave].titulo })).toBeTruthy();
    }
    expect(screen.getByRole("link", { name: es.portada.como.abierto.enlace }).getAttribute("href")).toBe(URL_REPOSITORIO);
    const fuentes = screen.getByRole("heading", { level: 2, name: es.portada.fuentes.titulo }).closest("section")!;
    for (const f of FUENTES) {
      const enlace = within(fuentes).getByRole("link", { name: f.nombre });
      expect(enlace.getAttribute("href")).toBe(f.url);
      expect(enlace.getAttribute("rel")).toContain("noopener");
    }
  });
});

describe("Portada (en)", () => {
  it("traduce y pone el prefijo a los enlaces internos", () => {
    render(
      <IdiomaIngles>
        <CuerpoPortada locale="en" />
      </IdiomaIngles>,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(en.portada.hero.titulo);
    expect(screen.getByRole("link", { name: en.portada.hero.abrirMapa }).getAttribute("href")).toBe("/en");
    expect(screen.getByRole("link", { name: en.portada.hero.explorar }).getAttribute("href")).toBe("/en/explorador");
    expect(screen.getByText(formatearCifra(CIFRAS.observaciones, "en"))).toBeTruthy(); // 554,155
  });

  it("el pie cambia de idioma con enlaces duros y marca el actual", () => {
    render(
      <IdiomaIngles>
        <PiePortada locale="en" />
      </IdiomaIngles>,
    );
    const nav = screen.getByRole("navigation", { name: en.portada.pie.nav });
    const a = (nombre: string) => within(nav).getByRole("link", { name: nombre });
    expect(a(en.portada.pie.es).getAttribute("href")).toBe("/inicio");
    expect(a(en.portada.pie.en).getAttribute("href")).toBe("/en/inicio");
    expect(a(en.portada.pie.en).getAttribute("aria-current")).toBe("page");
    expect(a(en.portada.pie.es).getAttribute("aria-current")).toBeNull();
    expect(a(en.portada.pie.explorador).getAttribute("href")).toBe("/en/explorador");
    expect(a(en.portada.pie.workbench).getAttribute("href")).toBe("/en");
  });
});

describe("metadatosPortada", () => {
  it("título y descripción por idioma, sin canonical ni imagen (estática)", () => {
    const m = metadatosPortada("es");
    expect(m.title).toBe(es.portada.meta.titulo);
    expect(String(m.description)).toContain(formatearCifra(CIFRAS.indicadores, "es"));
    expect(String(m.description).length).toBeLessThanOrEqual(160);
    expect(m.alternates).toBeUndefined();
    expect((m.openGraph as { images?: unknown })?.images).toBeUndefined();
    expect(m.robots).toBeUndefined();
    const mEn = metadatosPortada("en");
    expect(mEn.title).toBe(en.portada.meta.titulo);
    expect(String(mEn.description).length).toBeLessThanOrEqual(160);
  });
});
