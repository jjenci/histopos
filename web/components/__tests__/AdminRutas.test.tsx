import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { forwardRef, type AnchorHTMLAttributes, type ReactNode } from "react";
import { existsSync } from "node:fs";
import path from "node:path";
import { es } from "@/lib/i18n/es";

// Administración con rutas reales (§3.2, §6.11): `/admin` entra por Partidos, cada
// entidad tiene su ruta (lo demás es 404), la cabecera es una sola —la del layout, con
// `aria-current` en la pestaña de la ruta, también en sus subrutas— y Territorios y
// Huecos cuelgan de ella sin pintar otra.

const NO_ENCONTRADA = "NEXT_HTTP_ERROR_FALLBACK;404";
const nav = vi.hoisted(() => ({ ruta: "/admin/partidos" }));
const redirect = vi.hoisted(() =>
  vi.fn((destino: string) => {
    throw new Error(`NEXT_REDIRECT;${destino}`);
  }),
);
const notFound = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
  }),
);
vi.mock("next/navigation", () => ({
  usePathname: () => nav.ruta,
  useRouter: () => ({ push: vi.fn() }),
  redirect,
  notFound,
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

// Los cuatro CRUD, de mentira: aquí importa a cuál lleva cada ruta (y con qué id), no lo
// que pintan. La plantilla de verdad se prueba en PlantillaCrud.test.tsx.
type ConId = { id?: string };
vi.mock("@/components/admin/PartidosAdmin", () => ({
  default: ({ id }: ConId) => <div data-testid="admin-partidos" data-id={id ?? ""} />,
}));
vi.mock("@/components/admin/BloquesAdmin", () => ({
  default: ({ id }: ConId) => <div data-testid="admin-bloques" data-id={id ?? ""} />,
}));
vi.mock("@/components/admin/GruposAdmin", () => ({
  default: ({ id }: ConId) => <div data-testid="admin-grupos" data-id={id ?? ""} />,
}));
vi.mock("@/components/admin/IndicadoresAdmin", () => ({
  default: ({ id }: ConId) => <div data-testid="admin-indicadores" data-id={id ?? ""} />,
}));

// Territorios sin BD ni mapa: el armazón de verdad, con su estado y sus piezas pesadas falsas.
vi.mock("@/components/territorios/contexto", () => ({
  TerritoriosProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useTerritorios: () => ({ sel: { qs: "e=5", fecha: "2026-01-01" }, eleccion: null, setEleccion: () => {} }),
}));
vi.mock("@/components/territorios/datos", () => ({ useFuentes: () => ({ data: { disponible: true } }) }));
vi.mock("@/components/territorios/ArbolEntidades", () => ({ ArbolEntidades: () => <div data-testid="arbol" /> }));
vi.mock("next/dynamic", () => ({
  default: () =>
    function MapaFalso() {
      return <div data-testid="mapa" />;
    },
}));

import AdminLayout from "@/app/(es)/admin/layout";
import AdminIndex from "@/app/(es)/admin/page";
import EntidadAdminPage, { generateStaticParams } from "@/app/(es)/admin/[entidad]/page";
import DetalleAdminPage from "@/app/(es)/admin/[entidad]/[id]/page";
import HuecosOhmPage from "@/app/(es)/admin/huecos-ohm/page";
import { ShellTerritorios } from "@/components/territorios/ShellTerritorios";
import {
  ENTIDADES_ADMIN,
  ENTRADA_ADMIN,
  SECCIONES_ADMIN,
  esEntidadAdmin,
  idDeRuta,
  pestanaActiva,
} from "@/components/admin/secciones";
import { decidirAcceso } from "@/lib/core/acceso";

const fetchAcceso = vi.fn(async () => ({
  ok: true,
  status: 200,
  json: async () => ({ autenticado: true, paginasPrivadas: true }),
}));

function enAdmin(ruta: string, contenido: ReactNode) {
  nav.ruta = ruta;
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <AdminLayout>{contenido}</AdminLayout>
    </QueryClientProvider>,
  );
}

const entidad = (valor: string) => EntidadAdminPage({ params: Promise.resolve({ entidad: valor }) });
const detalle = (valor: string, id: string) => DetalleAdminPage({ params: Promise.resolve({ entidad: valor, id }) });
const navAdmin = () => screen.getByRole("navigation", { name: es.cabecera.admin.secciones });
/** Las pestañas marcadas como la página actual, por su texto. */
const actuales = (barra: HTMLElement) =>
  within(barra)
    .getAllByRole("link")
    .filter((a) => a.getAttribute("aria-current") === "page")
    .map((a) => a.textContent);

beforeEach(() => {
  redirect.mockClear();
  notFound.mockClear();
  vi.stubGlobal("fetch", fetchAcceso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("/admin", () => {
  it("redirige a Partidos", () => {
    expect(() => AdminIndex()).toThrow("NEXT_REDIRECT;/admin/partidos");
    expect(redirect).toHaveBeenCalledWith("/admin/partidos");
    expect(ENTRADA_ADMIN).toBe("/admin/partidos");
  });
});

describe("/admin/[entidad]", () => {
  it.each(ENTIDADES_ADMIN.map((e) => [e]))("/admin/%s pinta su admin, y solo ese, dentro de la cabecera", async (e) => {
    enAdmin(`/admin/${e}`, await entidad(e));
    expect(within(screen.getByRole("main")).getByTestId(`admin-${e}`)).toBeTruthy();
    for (const otra of ENTIDADES_ADMIN.filter((o) => o !== e)) expect(screen.queryByTestId(`admin-${otra}`)).toBeNull();
    expect(screen.getAllByRole("banner")).toHaveLength(1);
  });

  it.each([["ubicaciones"], ["territorios"], ["huecos-ohm"], ["Partidos"], ["partidos "], [""]])(
    "«%s» no es una entidad: 404",
    async (valor) => {
      await expect(entidad(valor)).rejects.toThrow(NO_ENCONTRADA);
      expect(notFound).toHaveBeenCalledTimes(1);
    },
  );

  it("el build prerenderiza las cuatro, sin BD", () => {
    expect(generateStaticParams()).toEqual([
      { entidad: "partidos" },
      { entidad: "bloques" },
      { entidad: "grupos" },
      { entidad: "indicadores" },
    ]);
  });
});

describe("/admin/[entidad]/[id]", () => {
  const UUID = "6f1c2b0e-8a7d-4c3b-9e21-5d4f3a2b1c0d";

  it.each([
    ["partidos", "12", "12"],
    ["bloques", "izquierda", "izquierda"],
    ["grupos", UUID, UUID],
    ["indicadores", "paro_juvenil", "paro_juvenil"],
    // Los códigos de la ingesta pueden traer mayúsculas y puntos.
    ["indicadores", "VC.BTL.DETH", "VC.BTL.DETH"],
    // Next no descodifica el segmento: se hace aquí.
    ["indicadores", "paro%5Fjuvenil", "paro_juvenil"],
  ])("/admin/%s/%s abre el detalle de su admin, con el id descodificado", async (e, segmento, id) => {
    enAdmin(`/admin/${e}/${segmento}`, await detalle(e, segmento));
    const admin = within(screen.getByRole("main")).getByTestId(`admin-${e}`);
    expect(admin.getAttribute("data-id")).toBe(id);
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(actuales(navAdmin())).toEqual([es.cabecera.admin[e as "partidos"]]);
  });

  it("sin id, la lista no lleva detalle", async () => {
    enAdmin("/admin/partidos", await entidad("partidos"));
    expect(screen.getByTestId("admin-partidos").getAttribute("data-id")).toBe("");
  });

  it.each([
    ["partidos", "abc"],
    ["partidos", "0"],
    ["partidos", "-3"],
    ["partidos", "1.5"],
    ["grupos", "12"],
    ["bloques", "a%20b"],
    ["indicadores", "a%2Fb"],
    ["indicadores", "%E0%A4%A"],
    ["ubicaciones", "1"],
  ])("/admin/%s/%s: 404", async (e, segmento) => {
    await expect(detalle(e, segmento)).rejects.toThrow(NO_ENCONTRADA);
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it("idDeRuta: cada entidad con su forma de id", () => {
    expect(idDeRuta("partidos", "7")).toBe("7");
    expect(idDeRuta("partidos", "07")).toBeNull();
    expect(idDeRuta("bloques", "centro-izquierda")).toBe("centro-izquierda");
    expect(idDeRuta("grupos", UUID.toUpperCase())).toBe(UUID.toUpperCase());
    expect(idDeRuta("indicadores", "x".repeat(121))).toBeNull();
  });
});

describe("pestañas de la cabecera", () => {
  it("son enlaces a las seis secciones, en orden", () => {
    enAdmin("/admin/partidos", null);
    const enlaces = within(navAdmin()).getAllByRole("link");
    expect(enlaces.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      [es.cabecera.admin.partidos, "/admin/partidos"],
      [es.cabecera.admin.bloques, "/admin/bloques"],
      [es.cabecera.admin.grupos, "/admin/grupos"],
      [es.cabecera.admin.indicadores, "/admin/indicadores"],
      [es.cabecera.admin.territorios, "/admin/territorios"],
      [es.cabecera.admin.huecosOhm, "/admin/huecos-ohm"],
    ]);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(es.cabecera.admin.titulo);
  });

  it.each([
    ["/admin/partidos", es.cabecera.admin.partidos],
    ["/admin/indicadores", es.cabecera.admin.indicadores],
    ["/admin/bloques/7", es.cabecera.admin.bloques],
    ["/admin/territorios", es.cabecera.admin.territorios],
    ["/admin/territorios/fronteras", es.cabecera.admin.territorios],
    ["/admin/huecos-ohm", es.cabecera.admin.huecosOhm],
  ])("en %s, aria-current va solo en «%s»", (ruta, activa) => {
    enAdmin(ruta, null);
    expect(actuales(navAdmin())).toEqual([activa]);
  });

  it("una ruta que solo empieza igual no activa la pestaña", () => {
    expect(pestanaActiva("/admin/grupos", "/admin/grupos")).toBe(true);
    expect(pestanaActiva("/admin/grupos", "/admin/grupos/3")).toBe(true);
    expect(pestanaActiva("/admin/grupos", "/admin/gruposx")).toBe(false);
    expect(pestanaActiva("/admin/grupos", null)).toBe(false);
  });

  it("cada pestaña tiene su ruta: o es una entidad de [entidad] o tiene página estática, nunca las dos", () => {
    const raiz = path.resolve(__dirname, "../../app/(es)/admin");
    for (const { href } of SECCIONES_ADMIN) {
      const segmento = href.replace(/^\/admin\//, "");
      const estatica = existsSync(path.join(raiz, segmento, "page.tsx"));
      expect(esEntidadAdmin(segmento) !== estatica, href).toBe(true);
    }
    expect(SECCIONES_ADMIN.filter((s) => esEntidadAdmin(s.href.replace(/^\/admin\//, "")))).toHaveLength(
      ENTIDADES_ADMIN.length,
    );
  });
});

describe("Territorios y Huecos, sin doble cabecera", () => {
  it("Huecos: una cabecera, un h1 y su contenido en el main", () => {
    enAdmin("/admin/huecos-ohm", <HuecosOhmPage />);
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([es.cabecera.admin.titulo]);
    within(screen.getByRole("main")).getByText("Calcular backlog");
    expect(actuales(navAdmin())).toEqual([es.cabecera.admin.huecosOhm]);
  });

  it("Territorios: una cabecera y, debajo, Entidades / Fronteras con la selección en el enlace", () => {
    enAdmin(
      "/admin/territorios/fronteras",
      <ShellTerritorios>
        <p>centro</p>
      </ShellTerritorios>,
    );
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([es.cabecera.admin.titulo]);
    expect(actuales(navAdmin())).toEqual([es.cabecera.admin.territorios]);

    const vistas = screen.getByRole("navigation", { name: es.cabecera.territorios.pestanas });
    expect(within(screen.getByRole("banner")).queryByRole("navigation", { name: es.cabecera.territorios.pestanas })).toBeNull();
    expect(within(vistas).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      [es.cabecera.territorios.entidades, "/admin/territorios?e=5"],
      [es.cabecera.territorios.fronteras, "/admin/territorios/fronteras?e=5"],
    ]);
    expect(actuales(vistas)).toEqual([es.cabecera.territorios.fronteras]);
    within(screen.getByRole("main")).getByText("centro");
  });
});

describe("la puerta de /admin", () => {
  it.each(["/admin/partidos", "/admin/indicadores", "/admin/territorios/fronteras", "/admin/no-existe"])(
    "sin sesión, %s redirige a /acceso con su destino",
    (pathname) => {
      const d = decidirAcceso({
        metodo: "GET",
        pathname,
        autenticado: false,
        tokenConfigurado: true,
        produccion: true,
        origen: null,
        host: "datamaps.test",
      });
      expect(d).toEqual({ tipo: "redirige", destino: `/acceso?destino=${encodeURIComponent(pathname)}` });
    },
  );
});
