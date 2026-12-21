import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";

const push = vi.fn();
const replace = vi.fn();
let rutaActual = "/en/admin/partidos";

vi.mock("next/navigation", () => ({
  usePathname: () => rutaActual,
  useRouter: () => ({ push, replace, prefetch: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string | { pathname?: string }; children: React.ReactNode }) => (
    <a href={typeof href === "string" ? href : href.pathname}>{children}</a>
  ),
}));

import { Link, LocaleProvider, usePathname, useRouter, useT } from "@/lib/i18n/navegacion";
import { IdiomaIngles } from "@/lib/i18n/IdiomaIngles";

function Prueba() {
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();
  return (
    <>
      <span data-testid="ruta">{pathname}</span>
      <span data-testid="texto">{t("tiempo.anioAC", { anio: 44 })}</span>
      <Link href="/admin">enlace</Link>
      <Link href="/api/hierarchy">api</Link>
      <Link href={{ pathname: "/explorador" }}>objeto</Link>
      <button onClick={() => router.push("/ingesta/procesos")}>push</button>
      <button onClick={() => router.replace("/en/admin")}>replace</button>
    </>
  );
}

describe("navegación con idioma", () => {
  beforeEach(() => {
    push.mockClear();
    replace.mockClear();
    rutaActual = "/en/admin/partidos";
  });

  it("en inglés: traduce, quita el prefijo al leer la ruta y lo pone al navegar", () => {
    render(
      <IdiomaIngles>
        <Prueba />
      </IdiomaIngles>,
    );
    expect(screen.getByTestId("ruta").textContent).toBe("/admin/partidos");
    expect(screen.getByTestId("texto").textContent).toBe("44 BC");
    expect(screen.getByText("enlace").getAttribute("href")).toBe("/en/admin");
    expect(screen.getByText("objeto").getAttribute("href")).toBe("/en/explorador");
    expect(screen.getByText("api").getAttribute("href")).toBe("/api/hierarchy");
    screen.getByText("push").click();
    screen.getByText("replace").click();
    expect(push).toHaveBeenCalledWith("/en/ingesta/procesos");
    // Idempotente: el destino de /acceso ya puede traer el prefijo.
    expect(replace).toHaveBeenCalledWith("/en/admin");
  });

  it("en español: todo igual que sin envoltorios", () => {
    rutaActual = "/admin/partidos";
    render(
      <LocaleProvider locale="es">
        <Prueba />
      </LocaleProvider>,
    );
    expect(screen.getByTestId("ruta").textContent).toBe("/admin/partidos");
    expect(screen.getByTestId("texto").textContent).toBe("44 a. C.");
    expect(screen.getByText("enlace").getAttribute("href")).toBe("/admin");
    screen.getByText("push").click();
    expect(push).toHaveBeenCalledWith("/ingesta/procesos");
  });

  it("sin proveedor, español", () => {
    rutaActual = "/admin";
    render(<Prueba />);
    expect(screen.getByTestId("texto").textContent).toBe("44 a. C.");
  });
});
