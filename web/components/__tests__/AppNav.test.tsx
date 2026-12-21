import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { forwardRef, type AnchorHTMLAttributes, type ReactNode } from "react";
import { es } from "@/lib/i18n/es";
import { t } from "@/lib/i18n";

// La navegación global (§3.3, D7): la marca abre el menú de la portada y las cuatro apps,
// los atajos `g h/w/e/i/a` llevan a cada una (pero no mientras se escribe), el idioma está apagado con
// su motivo, el tema dice la verdad también fuera del workbench (donde el store no se
// rehidrata y nace en oscuro) y, sin sesión, Ingesta y Administración piden acceso.

const nav = vi.hoisted(() => ({ ruta: "/", push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.ruta,
  useRouter: () => ({ push: nav.push }),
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

import { AppNav, appDeRuta, esCampoDeTexto, enlaceAcceso } from "@/components/shell/AppNav";
import { CabeceraApp } from "@/components/shell/CabeceraApp";

type RespuestaAcceso = { autenticado: boolean; paginasPrivadas?: boolean } | "pendiente" | "falla";
let acceso: RespuestaAcceso = { autenticado: true, paginasPrivadas: true };
const fetchAcceso = vi.fn(async () => {
  if (acceso === "pendiente") return new Promise<never>(() => {});
  if (acceso === "falla") return { ok: false, status: 500, json: async () => ({}) };
  const cuerpo = acceso;
  return { ok: true, status: 200, json: async () => cuerpo };
});

function conConsultas(ui: ReactNode) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={cliente}>{ui}</QueryClientProvider>);
}

const marca = () => screen.getByRole("button", { name: es.appNav.marca });

/** Abre el menú y espera a que el foco entre en él (el gestor de foco lo mueve en diferido). */
async function abrirMenu() {
  fireEvent.click(marca());
  const menu = await screen.findByRole("menu");
  await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
  return menu;
}

const opcionesDe = (menu: HTMLElement) => [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')];

beforeEach(() => {
  nav.ruta = "/";
  nav.push.mockReset();
  acceso = { autenticado: true, paginasPrivadas: true };
  fetchAcceso.mockClear();
  vi.stubGlobal("fetch", fetchAcceso);
  document.documentElement.classList.add("dark");
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.documentElement.classList.remove("dark");
});

describe("appDeRuta", () => {
  it("sitúa cada ruta en su app, y fuera de las cinco es null", () => {
    expect(appDeRuta("/")).toBe("workbench");
    expect(appDeRuta("/inicio")).toBe("inicio");
    expect(appDeRuta("/iniciox")).toBeNull();
    expect(appDeRuta("/explorador")).toBe("explorador");
    expect(appDeRuta("/explorador/entidad:id:7")).toBe("explorador");
    expect(appDeRuta("/ingesta/procesos")).toBe("ingesta");
    expect(appDeRuta("/admin/territorios/fronteras")).toBe("admin");
    expect(appDeRuta("/administrador")).toBeNull();
    expect(appDeRuta("/acceso")).toBeNull();
    expect(appDeRuta(null)).toBeNull();
  });

  it("el enlace de acceso lleva el destino codificado", () => {
    expect(enlaceAcceso("/ingesta/procesos")).toBe("/acceso?destino=%2Fingesta%2Fprocesos");
  });
});

describe("AppNav: la marca es un botón de menú", () => {
  it("no es un enlace: anuncia un menú, cerrado al empezar", () => {
    conConsultas(<AppNav />);
    expect(screen.queryByRole("link", { name: es.appNav.marca })).toBeNull();
    expect(marca().getAttribute("aria-haspopup")).toBe("menu");
    expect(marca().getAttribute("aria-expanded")).toBe("false");
  });

  it("abre la portada y las cuatro apps como enlaces, rotuladas por la marca", async () => {
    conConsultas(<AppNav />);
    const menu = await abrirMenu();
    expect(marca().getAttribute("aria-expanded")).toBe("true");
    expect(menu.getAttribute("aria-labelledby")).toBe(marca().id);
    const href = (nombre: string) => within(menu).getByRole("menuitem", { name: nombre }).getAttribute("href");
    expect(href(es.appNav.apps.inicio.titulo)).toBe("/inicio");
    expect(href(es.appNav.apps.workbench.titulo)).toBe("/");
    expect(href(es.appNav.apps.explorador.titulo)).toBe("/explorador");
    expect(href(es.appNav.apps.ingesta.titulo)).toBe("/ingesta/procesos");
    expect(href(es.appNav.apps.admin.titulo)).toBe("/admin");
  });

  it("marca la app actual con aria-current=page (y solo esa)", async () => {
    nav.ruta = "/explorador/entidad:id:7";
    conConsultas(<AppNav />);
    const menu = await abrirMenu();
    const actuales = within(menu)
      .getAllByRole("menuitem")
      .filter((el) => el.getAttribute("aria-current") === "page");
    expect(actuales.map((el) => el.getAttribute("href"))).toEqual(["/explorador"]);
  });

  it("cada app anuncia su atajo en la descripción", async () => {
    conConsultas(<AppNav />);
    const menu = await abrirMenu();
    const explorador = within(menu).getByRole("menuitem", { name: es.appNav.apps.explorador.titulo });
    expect(explorador.textContent).toContain("g e");
    within(menu).getByRole("menuitem", {
      name: es.appNav.apps.explorador.titulo,
      description: `${es.appNav.apps.explorador.detalle} ${t("appNav.atajo", { teclas: "g e" })}`,
    });
  });

  it("las flechas recorren las opciones", async () => {
    conConsultas(<AppNav />);
    const menu = await abrirMenu();
    const opciones = opcionesDe(menu);
    // Al abrir, el foco va a la primera opción.
    expect(document.activeElement).toBe(opciones[0]);
    fireEvent.keyDown(opciones[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(opciones[1]);
    fireEvent.keyDown(opciones[1], { key: "End" });
    expect(document.activeElement).toBe(opciones.at(-1));
    fireEvent.keyDown(opciones.at(-1)!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(opciones[0]);
  });

  it("volver a la entrada en la que ya se está no navega (no borra la vista del workbench)", async () => {
    nav.ruta = "/";
    conConsultas(<AppNav />);
    const menu = await abrirMenu();
    const workbench = within(menu).getByRole("menuitem", { name: es.appNav.apps.workbench.titulo });
    expect(fireEvent.click(workbench)).toBe(false); // preventDefault
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });
});

describe("AppNav: Idioma", () => {
  it("en español ofrece el inglés, escrito en inglés y con la misma ruta bajo /en", async () => {
    conConsultas(<AppNav />);
    const menu = await abrirMenu();
    const idioma = within(menu).getByRole("menuitem", { name: es.appNav.otroIdioma });
    expect(idioma.getAttribute("href")).toMatch(/^\/en/);
    expect(idioma.getAttribute("hreflang")).toBe("en");
    expect(idioma.getAttribute("lang")).toBe("en");
    expect(idioma.getAttribute("aria-disabled")).toBeNull();
  });
});

describe("AppNav: tema", () => {
  const radio = (menu: HTMLElement, nombre: string) => within(menu).getByRole("menuitemradio", { name: nombre });

  it("fuera del workbench dice el tema real de <html>, no el oscuro con el que nace el store", async () => {
    localStorage.setItem("datamaps-theme", "light");
    document.documentElement.classList.remove("dark");
    conConsultas(<AppNav />);
    const menu = await abrirMenu();
    expect(radio(menu, es.appNav.temaClaro).getAttribute("aria-checked")).toBe("true");
    expect(radio(menu, es.appNav.temaOscuro).getAttribute("aria-checked")).toBe("false");
  });

  it("sin store, cambiarlo lo aplica a <html>, lo guarda y el menú lo refleja", async () => {
    conConsultas(<AppNav />);
    const menu = await abrirMenu();
    fireEvent.click(radio(menu, es.appNav.temaClaro));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("datamaps-theme")).toBe("light");
    await waitFor(() => expect(radio(menu, es.appNav.temaClaro).getAttribute("aria-checked")).toBe("true"));
    // El menú sigue abierto: el cambio se ve al momento.
    expect(screen.getByRole("menu")).toBeTruthy();
  });

  it("en el workbench cambia el tema por el store (fijarTema)", async () => {
    const fijarTema = vi.fn();
    conConsultas(<AppNav fijarTema={fijarTema} />);
    const menu = await abrirMenu();
    fireEvent.click(radio(menu, es.appNav.temaClaro));
    expect(fijarTema).toHaveBeenCalledWith("light");
  });
});

describe("AppNav: sesión", () => {
  it("sin sesión, Ingesta y Administración están deshabilitadas con motivo y ofrecen Acceder", async () => {
    acceso = { autenticado: false, paginasPrivadas: false };
    conConsultas(<AppNav />);
    const menu = await abrirMenu();
    for (const [app, destino] of [
      [es.appNav.apps.ingesta.titulo, "/ingesta/procesos"],
      [es.appNav.apps.admin.titulo, "/admin"],
    ] as const) {
      const opcion = await within(menu).findByRole("menuitem", {
        name: app,
        description: new RegExp(es.appNav.requiereAcceso),
      });
      expect(opcion.getAttribute("aria-disabled")).toBe("true");
      expect(opcion.hasAttribute("href")).toBe(false);
      expect(fireEvent.click(opcion)).toBe(false);
      const acceder = within(menu).getByRole("menuitem", { name: t("appNav.accederA", { app }) });
      expect(acceder.getAttribute("href")).toBe(enlaceAcceso(destino));
    }
    // Las públicas siguen siendo enlaces.
    expect(within(menu).getByRole("menuitem", { name: es.appNav.apps.explorador.titulo }).getAttribute("href")).toBe(
      "/explorador",
    );
    expect(fetchAcceso).toHaveBeenCalledWith("/api/acceso", { cache: "no-store" });
  });

  it("con sesión (o en desarrollo sin token) son enlaces normales", async () => {
    acceso = { autenticado: false, paginasPrivadas: true };
    conConsultas(<AppNav />);
    const menu = await abrirMenu();
    await waitFor(() => expect(fetchAcceso).toHaveBeenCalled());
    await act(async () => {});
    const ingesta = within(menu).getByRole("menuitem", { name: es.appNav.apps.ingesta.titulo });
    expect(ingesta.getAttribute("href")).toBe("/ingesta/procesos");
    expect(ingesta.getAttribute("aria-disabled")).toBeNull();
    expect(within(menu).queryByRole("menuitem", { name: /Acceder/ })).toBeNull();
  });

  it("un servidor sin `paginasPrivadas` se juzga por `autenticado`", async () => {
    acceso = { autenticado: false };
    conConsultas(<AppNav />);
    const menu = await abrirMenu();
    const admin = await within(menu).findByRole("menuitem", {
      name: es.appNav.apps.admin.titulo,
      description: new RegExp(es.appNav.requiereAcceso),
    });
    expect(admin.getAttribute("aria-disabled")).toBe("true");
  });

  it.each(["pendiente", "falla"] as const)("si no se sabe (%s), son enlaces y decide el proxy", async (estado) => {
    acceso = estado;
    conConsultas(<AppNav />);
    const menu = await abrirMenu();
    await waitFor(() => expect(fetchAcceso).toHaveBeenCalled());
    await act(async () => {});
    const ingesta = within(menu).getByRole("menuitem", { name: es.appNav.apps.ingesta.titulo });
    expect(ingesta.getAttribute("href")).toBe("/ingesta/procesos");
    expect(ingesta.getAttribute("aria-disabled")).toBeNull();
  });
});

describe("AppNav: atajos g h/w/e/i/a", () => {
  const pulsar = (destino: Element, key: string, extra: Partial<KeyboardEventInit> = {}) =>
    fireEvent.keyDown(destino, { key, ...extra });

  it("g y luego la letra llevan a cada app", () => {
    nav.ruta = "/explorador";
    conConsultas(<AppNav />);
    for (const [tecla, href] of [
      ["h", "/inicio"],
      ["w", "/"],
      ["i", "/ingesta/procesos"],
      ["a", "/admin"],
    ] as const) {
      pulsar(document.body, "g");
      expect(pulsar(document.body, tecla)).toBe(false); // la tecla se consume
      expect(nav.push).toHaveBeenLastCalledWith(href);
    }
    expect(nav.push).toHaveBeenCalledTimes(4);
  });

  it("ir a la entrada en la que ya se está no navega", () => {
    nav.ruta = "/";
    conConsultas(<AppNav />);
    pulsar(document.body, "g");
    pulsar(document.body, "w");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("no saltan escribiendo en un campo de texto ni en un editable", () => {
    nav.ruta = "/explorador";
    conConsultas(
      <>
        <AppNav />
        <input aria-label="buscar" />
        <textarea aria-label="nota" />
        <div contentEditable suppressContentEditableWarning data-testid="editable">
          <span data-testid="dentro">texto</span>
        </div>
      </>,
    );
    for (const campo of [
      screen.getByRole("textbox", { name: "buscar" }),
      screen.getByRole("textbox", { name: "nota" }),
      screen.getByTestId("dentro"),
    ]) {
      pulsar(campo, "g");
      expect(pulsar(campo, "a")).toBe(true);
    }
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("una g escrita en un campo no deja el atajo armado al salir", () => {
    nav.ruta = "/explorador";
    conConsultas(
      <>
        <AppNav />
        <input aria-label="buscar" />
      </>,
    );
    pulsar(screen.getByRole("textbox", { name: "buscar" }), "g");
    pulsar(document.body, "a");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("no saltan con modificadores, con otra tecla en medio ni pasado el plazo", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    nav.ruta = "/explorador";
    conConsultas(<AppNav />);
    pulsar(document.body, "g", { ctrlKey: true });
    pulsar(document.body, "a");
    pulsar(document.body, "g");
    pulsar(document.body, "a", { metaKey: true });
    pulsar(document.body, "g");
    pulsar(document.body, "x");
    pulsar(document.body, "a");
    pulsar(document.body, "g");
    vi.advanceTimersByTime(2000);
    pulsar(document.body, "a");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("no saltan si otro ya atendió la tecla ni con un diálogo modal abierto", () => {
    nav.ruta = "/explorador";
    conConsultas(
      <>
        <AppNav />
        <div role="dialog" aria-modal="true">
          <button type="button">Cancelar</button>
        </div>
      </>,
    );
    const boton = screen.getByRole("button", { name: "Cancelar" });
    pulsar(boton, "g");
    pulsar(boton, "a");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("esCampoDeTexto distingue los campos de texto de los controles", () => {
    const crear = (html: string) => {
      const div = document.createElement("div");
      div.innerHTML = html;
      return div.firstElementChild!;
    };
    expect(esCampoDeTexto(crear('<input type="search">'))).toBe(true);
    expect(esCampoDeTexto(crear("<input>"))).toBe(true);
    expect(esCampoDeTexto(crear('<input type="checkbox">'))).toBe(false);
    expect(esCampoDeTexto(crear('<input type="range">'))).toBe(false);
    expect(esCampoDeTexto(crear("<select></select>"))).toBe(true);
    expect(esCampoDeTexto(crear('<div role="combobox"></div>'))).toBe(true);
    expect(esCampoDeTexto(crear('<div contenteditable="false"></div>'))).toBe(false);
    expect(esCampoDeTexto(crear("<button></button>"))).toBe(false);
    expect(esCampoDeTexto(null)).toBe(false);
  });
});

describe("CabeceraApp", () => {
  const secciones = [
    { clave: "a", href: "/ingesta/procesos", etiqueta: "Procesos", activa: true },
    { clave: "b", href: "/ingesta/revision", etiqueta: "Revisión", activa: false },
  ];

  it("AppNav, el título como h1 y la subnavegación con aria-current en la activa", () => {
    nav.ruta = "/ingesta/procesos";
    conConsultas(<CabeceraApp titulo="Ingesta" secciones={secciones} etiquetaSecciones="Secciones de Ingesta" />);
    const cabecera = screen.getByRole("banner");
    within(cabecera).getByRole("button", { name: es.appNav.marca });
    expect(within(cabecera).getByRole("heading", { level: 1 }).textContent).toBe("Ingesta");
    const subnav = within(cabecera).getByRole("navigation", { name: "Secciones de Ingesta" });
    expect(within(subnav).getByRole("link", { name: "Procesos" }).getAttribute("aria-current")).toBe("page");
    expect(within(subnav).getByRole("link", { name: "Revisión" }).getAttribute("aria-current")).toBeNull();
  });

  it("sin «← Mapa» ni otros enlaces sueltos a las demás apps", () => {
    conConsultas(<CabeceraApp titulo="Ingesta" secciones={secciones} />);
    const enlaces = within(screen.getByRole("banner")).getAllByRole("link");
    expect(enlaces.map((a) => a.getAttribute("href"))).toEqual(["/ingesta/procesos", "/ingesta/revision"]);
  });

  it("el título baja a párrafo donde la página ya tiene su h1, y las pestañas de estado son botones", () => {
    const alPulsar = vi.fn();
    conConsultas(
      <CabeceraApp
        titulo="Explorador de agentes"
        tituloComoEncabezado={false}
        secciones={[{ clave: "p", etiqueta: "Partidos", activa: false, alPulsar }]}
        acciones={<button type="button">Lanzar</button>}
      />,
    );
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByText("Explorador de agentes").tagName).toBe("P");
    fireEvent.click(screen.getByRole("button", { name: "Partidos" }));
    expect(alPulsar).toHaveBeenCalled();
    screen.getByRole("button", { name: "Lanzar" });
  });
});
