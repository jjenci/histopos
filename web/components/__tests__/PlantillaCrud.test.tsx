import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { forwardRef, type AnchorHTMLAttributes, type MouseEvent, type ReactElement } from "react";
import { es } from "@/lib/i18n/es";
import { t } from "@/lib/i18n";
import { useToastStore } from "@/lib/store/toastSlice";
import { ToastViewport } from "@/components/ui/Toast";
import type {
  BloqueAdmin,
  EspectroVigente,
  IndicadorCatalogo,
  PartidoAdmin,
  SavedView,
  VocabularioDimensiones,
} from "@/lib/types";

// La plantilla CRUD de Administración (§6.11) con sus cuatro entidades de verdad: lista
// con búsqueda en `?q=` y orden en `?orden=`, «Nuevo», detalle en la ruta, validación al
// salir del campo, «Guardar» con motivo, borrar con impacto y confirmación, avisos al
// guardar (con «Deshacer») y el contraste del color elegido. La API es un doble en memoria
// detrás de `fetch`: lo que se guarda vuelve en la siguiente lectura.

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(window.location.search),
  usePathname: () => window.location.pathname,
}));
vi.mock("next/link", () => ({
  default: forwardRef<
    HTMLAnchorElement,
    AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; scroll?: boolean; prefetch?: boolean }
  >(function Enlace(props, ref) {
    const { href, children, onClick } = props;
    // `scroll` y `prefetch` son de Next: un <a> no los entiende.
    const resto = Object.fromEntries(
      Object.entries(props).filter(([k]) => !["href", "children", "onClick", "scroll", "prefetch"].includes(k)),
    ) as AnchorHTMLAttributes<HTMLAnchorElement>;
    return (
      <a
        ref={ref}
        href={href}
        {...resto}
        onClick={(e: MouseEvent<HTMLAnchorElement>) => {
          onClick?.(e);
          e.preventDefault();
          router.push(href);
        }}
      >
        {children}
      </a>
    );
  }),
}));

import PartidosAdmin from "@/components/admin/PartidosAdmin";
import BloquesAdmin from "@/components/admin/BloquesAdmin";
import GruposAdmin from "@/components/admin/GruposAdmin";
import IndicadoresAdmin from "@/components/admin/IndicadoresAdmin";
import { DURACION_DESHACER_MS, enumerar, normalizarBusqueda } from "@/components/admin/PlantillaCrud";
import { CONTRASTE_MINIMO_COLOR, contrasteEnTemas } from "@/components/admin/contrasteColor";

// ── La API de mentira ────────────────────────────────────────────────────────

type Peticion = { url: string; method: string; body?: unknown };
type Respuesta = { status?: number; body?: unknown };
let peticiones: Peticion[] = [];
let manejar: (p: Peticion) => Respuesta | undefined = () => undefined;

const escrituras = () => peticiones.filter((p) => p.method !== "GET");

beforeEach(() => {
  peticiones = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const p: Peticion = {
        url: String(url),
        method: init?.method ?? "GET",
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
      peticiones.push(p);
      const r = manejar(p) ?? { status: 404, body: { error: "not_found" } };
      const status = r.status ?? 200;
      return { ok: status >= 200 && status < 300, status, json: async () => r.body ?? { ok: true } };
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  router.push.mockReset();
  router.replace.mockReset();
  act(() => useToastStore.getState().limpiarAvisos());
  document.documentElement.classList.remove("dark");
  window.history.replaceState(null, "", "/");
});

const PARTIDOS: PartidoAdmin[] = [
  { id: 1, sigla: "PSOE", nombre: "Partido Socialista Obrero Español", color_hex: "#e30613", canonico_id: 1 },
  { id: 2, sigla: "PP", nombre: "Partido Popular", color_hex: "#1d84ce", canonico_id: 2 },
  { id: 3, sigla: "PSC", nombre: "Partit dels Socialistes de Catalunya", color_hex: "#f5f5f5", canonico_id: 1 },
  { id: 4, sigla: "CDS", nombre: "Centro Democrático y Social", color_hex: "verde", canonico_id: 4 },
];

function apiPartidos(opciones: { fallaPatch?: string } = {}) {
  let datos = PARTIDOS.map((p) => ({ ...p }));
  manejar = ({ url, method, body }) => {
    if (url === "/api/admin/partidos" && method === "GET") return { body: datos };
    if (url === "/api/admin/partidos" && method === "POST") {
      const b = body as Omit<PartidoAdmin, "id" | "canonico_id"> & { canonico_id: number | null };
      const nuevo = { ...b, id: 99, canonico_id: b.canonico_id ?? 99 };
      datos = [...datos, nuevo];
      return { status: 201, body: nuevo };
    }
    const m = /^\/api\/admin\/partidos\/(\d+)$/.exec(url);
    if (m && method === "PATCH") {
      if (opciones.fallaPatch) return { status: 409, body: { error: "conflict", message: opciones.fallaPatch } };
      datos = datos.map((p) => (p.id === Number(m[1]) ? { ...p, ...(body as object) } : p));
      return { body: datos.find((p) => p.id === Number(m[1])) };
    }
    if (m && method === "DELETE") {
      datos = datos.filter((p) => p.id !== Number(m[1]));
      return { body: { ok: true } };
    }
    return undefined;
  };
}

function montar(ui: ReactElement, ruta: string) {
  window.history.replaceState(null, "", ruta);
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const envolver = (el: ReactElement) => (
    <QueryClientProvider client={cliente}>
      {el}
      <ToastViewport />
    </QueryClientProvider>
  );
  const r = render(envolver(ui));
  return { ...r, rerender: (el: ReactElement) => r.rerender(envolver(el)) };
}

// ── Utilidades de lectura ────────────────────────────────────────────────────

const boton = (nombre: string) => screen.getByRole("button", { name: nombre });
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** El control de un campo por su etiqueta, lleve o no la marca de obligatorio («Sigla *»). */
const campo = (etiqueta: string) =>
  screen.getByLabelText(new RegExp(`^${escapar(etiqueta)}(\\s\\*)?$`)) as HTMLInputElement;
const buscador = (nombre: string) => screen.getByRole("searchbox", { name: nombre }) as HTMLInputElement;
/** La descripción accesible: el texto de lo que apunta `aria-describedby`. */
const descripcion = (el: Element) =>
  (el.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");
/** La primera celda de cada fila del cuerpo de la tabla, en orden. */
const primeraColumna = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((r) => within(r).getAllByRole("cell")[0].textContent);
const aviso = (texto: string) => screen.getByText(texto).closest("[data-aviso]") as HTMLElement;
const query = () => new URLSearchParams(window.location.search);

// ── Lista ────────────────────────────────────────────────────────────────────

describe("lista", () => {
  it("filas ordenadas por el orden por defecto, recuento y enlace al detalle en la primera columna", async () => {
    apiPartidos();
    montar(<PartidosAdmin />, "/admin/partidos");
    await screen.findByRole("link", { name: "PP" });
    expect(primeraColumna()).toEqual(["CDS", "PP", "PSC", "PSOE"]);
    expect(screen.getByRole("status").textContent).toBe("4 resultados");
    expect(screen.getByRole("link", { name: "PP" }).getAttribute("href")).toBe("/admin/partidos/2");
    // Sin detalle abierto, el panel invita a elegir.
    expect(screen.getByText(es.admin.crud.elige)).toBeTruthy();
    // La tabla se anuncia con el nombre de la sección.
    expect(screen.getByRole("table", { name: es.cabecera.admin.partidos })).toBeTruthy();
  });

  it("?q= de la URL filtra sin mayúsculas ni tildes, y escribir reescribe la URL y los enlaces", async () => {
    apiPartidos();
    montar(<PartidosAdmin />, "/admin/partidos?q=democratico");
    await screen.findByRole("link", { name: "CDS" });
    expect(primeraColumna()).toEqual(["CDS"]);
    expect(buscador(es.admin.partidos.buscar).value).toBe("democratico");

    fireEvent.change(buscador(es.admin.partidos.buscar), { target: { value: "SOCIALIST" } });
    expect(primeraColumna()).toEqual(["PSC", "PSOE"]);
    expect(query().get("q")).toBe("SOCIALIST");
    expect(screen.getByRole("status").textContent).toBe("2 resultados");
    expect(screen.getByRole("link", { name: "PSOE" }).getAttribute("href")).toBe("/admin/partidos/1?q=SOCIALIST");
  });

  it("sin coincidencias lo dice y ofrece borrar la búsqueda", async () => {
    apiPartidos();
    montar(<PartidosAdmin />, "/admin/partidos?q=zzz");
    await screen.findByText(t("admin.crud.sinResultados", { q: "zzz" }));
    fireEvent.click(boton(es.admin.crud.borrarBusqueda));
    expect(primeraColumna()).toHaveLength(4);
    expect(query().has("q")).toBe(false);
  });

  it("orden: la cabecera alterna ascendente y descendente, con aria-sort, y va en la URL", async () => {
    apiPartidos();
    montar(<PartidosAdmin />, "/admin/partidos");
    await screen.findByRole("link", { name: "PP" });
    const th = (nombre: string) => boton(nombre).closest("th") as HTMLElement;
    expect(th(es.admin.partidos.sigla).getAttribute("aria-sort")).toBe("ascending");

    fireEvent.click(boton(es.admin.partidos.nombre));
    expect(th(es.admin.partidos.nombre).getAttribute("aria-sort")).toBe("ascending");
    expect(th(es.admin.partidos.sigla).getAttribute("aria-sort")).toBeNull();
    expect(primeraColumna()).toEqual(["CDS", "PP", "PSOE", "PSC"]);
    expect(query().get("orden")).toBe("nombre");

    fireEvent.click(boton(es.admin.partidos.nombre));
    expect(th(es.admin.partidos.nombre).getAttribute("aria-sort")).toBe("descending");
    expect(primeraColumna()).toEqual(["PSC", "PSOE", "PP", "CDS"]);
    expect(query().get("orden")).toBe("-nombre");
    // El orden viaja en los enlaces al detalle.
    expect(screen.getByRole("link", { name: "PP" }).getAttribute("href")).toBe("/admin/partidos/2?orden=-nombre");

    // Volver al orden por defecto deja la URL limpia.
    fireEvent.click(boton(es.admin.partidos.sigla));
    expect(query().has("orden")).toBe(false);
  });

  it("«Nuevo» abre el alta en ?nuevo=1 conservando la búsqueda", async () => {
    apiPartidos();
    montar(<PartidosAdmin />, "/admin/partidos?q=pp");
    await screen.findByRole("link", { name: "PP" });
    fireEvent.click(boton(es.admin.partidos.nuevo));
    expect(router.push).toHaveBeenCalledWith("/admin/partidos?q=pp&nuevo=1", { scroll: false });
  });

  it("un fallo al cargar se explica y se puede reintentar", async () => {
    manejar = () => ({ status: 500, body: {} });
    montar(<PartidosAdmin />, "/admin/partidos");
    await screen.findByText(es.admin.crud.falloCarga);
    expect(screen.getByText("HTTP 500")).toBeTruthy();
    apiPartidos();
    fireEvent.click(boton(es.admin.crud.reintentar));
    await screen.findByRole("link", { name: "PP" });
  });
});

// ── Detalle: alta ────────────────────────────────────────────────────────────

describe("alta", () => {
  it("«Guardar» deshabilitado con el motivo hasta tener los obligatorios; el color parte de #888888", async () => {
    apiPartidos();
    montar(<PartidosAdmin />, "/admin/partidos?nuevo=1");
    await screen.findByRole("heading", { name: es.admin.partidos.nuevo });
    const guardar = boton(es.admin.crud.guardar);
    expect(guardar.getAttribute("aria-disabled")).toBe("true");
    expect(guardar.hasAttribute("disabled")).toBe(false);
    expect(descripcion(guardar)).toBe(
      t("admin.crud.motivo.faltan", { count: 2, campos: `${es.admin.partidos.sigla}, ${es.admin.partidos.nombre}` }),
    );
    expect((campo(es.admin.partidos.color) as HTMLInputElement).value).toBe("#888888");
    // El clic con motivo no envía nada.
    fireEvent.click(guardar);
    expect(escrituras()).toHaveLength(0);
  });

  it("valida al salir del campo: obligatorio y sigla repetida, con aria-invalid y el error descrito", async () => {
    apiPartidos();
    montar(<PartidosAdmin />, "/admin/partidos?nuevo=1");
    await screen.findByRole("link", { name: "PP" });
    const sigla = campo(es.admin.partidos.sigla);
    expect(sigla.getAttribute("aria-required")).toBe("true");

    // Mientras no se sale del campo, no hay error que leer.
    expect(screen.queryByText(es.admin.crud.validacion.obligatorio)).toBeNull();
    fireEvent.blur(sigla);
    expect(sigla.getAttribute("aria-invalid")).toBe("true");
    expect(descripcion(sigla)).toContain(es.admin.crud.validacion.obligatorio);

    fireEvent.change(sigla, { target: { value: "pp" } });
    expect(sigla.value).toBe("PP");
    fireEvent.blur(sigla);
    expect(descripcion(sigla)).toContain(t("admin.partidos.siglaRepetida", { sigla: "PP" }));
    expect(descripcion(boton(es.admin.crud.guardar))).toBe(
      t("admin.crud.motivo.faltan", { count: 1, campos: es.admin.partidos.nombre }),
    );

    fireEvent.change(campo(es.admin.partidos.nombre), { target: { value: "Partido Popular bis" } });
    expect(descripcion(boton(es.admin.crud.guardar))).toBe(
      t("admin.crud.motivo.errores", { count: 1, campos: es.admin.partidos.sigla }),
    );

    fireEvent.change(sigla, { target: { value: "vox" } });
    expect(sigla.getAttribute("aria-invalid")).toBeNull();
    expect(boton(es.admin.crud.guardar).getAttribute("aria-disabled")).toBeNull();
  });

  it("crea, avisa y abre el detalle de lo creado", async () => {
    apiPartidos();
    montar(<PartidosAdmin />, "/admin/partidos?q=v&nuevo=1");
    await screen.findByRole("heading", { name: es.admin.partidos.nuevo });
    fireEvent.change(campo(es.admin.partidos.sigla), { target: { value: "vox" } });
    fireEvent.change(campo(es.admin.partidos.nombre), { target: { value: "  Vox " } });
    fireEvent.click(boton(es.admin.crud.guardar));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/admin/partidos/99?q=v", { scroll: false }));
    expect(escrituras()).toEqual([
      {
        url: "/api/admin/partidos",
        method: "POST",
        body: { sigla: "VOX", nombre: "Vox", color_hex: "#888888", canonico_id: null },
      },
    ]);
    expect(aviso(t("admin.crud.creado", { nombre: "VOX" }))).toBeTruthy();
  });
});

// ── Detalle: edición ─────────────────────────────────────────────────────────

describe("edición", () => {
  it("el detalle va en la ruta: título, fila marcada y, sin cambios, «Guardar» dice por qué no", async () => {
    apiPartidos();
    montar(<PartidosAdmin id="2" />, "/admin/partidos/2");
    await screen.findByRole("heading", { name: t("admin.crud.editar", { nombre: "PP" }) });
    expect(screen.getByRole("link", { name: "PP" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "PSOE" }).getAttribute("aria-current")).toBeNull();
    expect(campo(es.admin.partidos.nombre).value).toBe("Partido Popular");
    expect(descripcion(boton(es.admin.crud.guardar))).toBe(es.admin.crud.motivo.sinCambios);
    // «×» y «Cancelar» vuelven a la lista.
    expect(screen.getByRole("link", { name: es.admin.crud.cerrar }).getAttribute("href")).toBe("/admin/partidos");
    fireEvent.click(boton(es.admin.crud.cancelar));
    expect(router.push).toHaveBeenCalledWith("/admin/partidos", { scroll: false });
  });

  it("guarda, avisa con «Deshacer» (10 s) y deshacer vuelve a lo de antes", async () => {
    apiPartidos();
    montar(<PartidosAdmin id="2" />, "/admin/partidos/2");
    const nombre = await waitFor(() => {
      const c = campo(es.admin.partidos.nombre);
      expect(c.value).toBe("Partido Popular");
      return c;
    });
    fireEvent.change(nombre, { target: { value: "Partido Popular de España" } });
    fireEvent.click(boton(es.admin.crud.guardar));

    const guardado = await screen.findByText(t("admin.crud.guardado", { nombre: "PP" }));
    expect(escrituras()).toEqual([
      {
        url: "/api/admin/partidos/2",
        method: "PATCH",
        body: { sigla: "PP", nombre: "Partido Popular de España", color_hex: "#1d84ce", canonico_id: 2 },
      },
    ]);
    expect(useToastStore.getState().avisos.at(-1)?.duracionMs).toBe(DURACION_DESHACER_MS);
    // Lo guardado ya es la fila: no quedan cambios pendientes.
    await waitFor(() => expect(descripcion(boton(es.admin.crud.guardar))).toBe(es.admin.crud.motivo.sinCambios));

    fireEvent.click(within(guardado.closest("[data-aviso]") as HTMLElement).getByRole("button", { name: es.admin.crud.deshacer }));
    await screen.findByText(t("admin.crud.deshecho", { nombre: "PP" }));
    expect(escrituras().at(-1)).toEqual({
      url: "/api/admin/partidos/2",
      method: "PATCH",
      body: { sigla: "PP", nombre: "Partido Popular", color_hex: "#1d84ce", canonico_id: 2 },
    });
    // El formulario, que no tenía cambios, sigue a la fila.
    await waitFor(() => expect(campo(es.admin.partidos.nombre).value).toBe("Partido Popular"));
  });

  it("si guardar falla: aviso de error (role=alert) con Reintentar, y el formulario conserva lo escrito", async () => {
    apiPartidos({ fallaPatch: "la sigla ya existe" });
    montar(<PartidosAdmin id="2" />, "/admin/partidos/2");
    await waitFor(() => expect(campo(es.admin.partidos.nombre).value).toBe("Partido Popular"));
    fireEvent.change(campo(es.admin.partidos.nombre), { target: { value: "Otro" } });
    fireEvent.click(boton(es.admin.crud.guardar));
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain(t("admin.crud.falloGuardar", { nombre: "PP", detalle: "la sigla ya existe" }));
    expect(within(alerta).getByRole("button", { name: es.admin.crud.reintentar })).toBeTruthy();
    expect(campo(es.admin.partidos.nombre).value).toBe("Otro");
  });

  it("un id con buena forma que no existe lo dice el panel, con vuelta a la lista", async () => {
    apiPartidos();
    montar(<PartidosAdmin id="77" />, "/admin/partidos/77?q=p");
    await screen.findByText(t("admin.crud.noExiste", { id: "77" }));
    expect(screen.getByRole("link", { name: es.admin.crud.volver }).getAttribute("href")).toBe("/admin/partidos?q=p");
  });

  it("abrir un detalle desde la lista lleva el foco a su título", async () => {
    apiPartidos();
    const { rerender } = montar(<PartidosAdmin />, "/admin/partidos");
    fireEvent.click(await screen.findByRole("link", { name: "PSC" }));
    expect(router.push).toHaveBeenCalledWith("/admin/partidos/3");
    window.history.replaceState(null, "", "/admin/partidos/3");
    rerender(<PartidosAdmin id="3" />);
    const titulo = screen.getByRole("heading", { name: t("admin.crud.editar", { nombre: "PSC" }) });
    await waitFor(() => expect(document.activeElement).toBe(titulo));
  });
});

// ── Borrar ───────────────────────────────────────────────────────────────────

describe("borrar", () => {
  it("si algo impide borrar, «Borrar» lo dice (con el impacto) y no abre ningún diálogo", async () => {
    apiPartidos();
    montar(<PartidosAdmin id="1" />, "/admin/partidos/1");
    await screen.findByRole("heading", { name: t("admin.crud.editar", { nombre: "PSOE" }) });
    const borrar = boton(es.admin.crud.borrar);
    expect(borrar.getAttribute("aria-disabled")).toBe("true");
    expect(descripcion(borrar)).toBe(t("admin.partidos.motivoBorrar", { count: 1, siglas: "PSC" }));
    expect(screen.getByText(t("admin.partidos.agrupa", { count: 1, siglas: "PSC" }))).toBeTruthy();
    fireEvent.click(borrar);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(escrituras()).toHaveLength(0);
  });

  it("si se puede, pide confirmación de peligro con el impacto; al confirmar borra, avisa y vuelve a la lista", async () => {
    apiPartidos();
    montar(<PartidosAdmin id="2" />, "/admin/partidos/2?q=p");
    await screen.findByRole("heading", { name: t("admin.crud.editar", { nombre: "PP" }) });
    expect(screen.getByText(es.admin.partidos.noAgrupa)).toBeTruthy();
    fireEvent.click(boton(es.admin.crud.borrar));

    const dialogo = await screen.findByRole("dialog", { name: t("admin.partidos.borrarTitulo", { nombre: "PP" }) });
    expect(dialogo.textContent).toContain(es.admin.partidos.avisoBorrar);
    // La acción segura primero: el foco empieza en «Cancelar».
    await waitFor(() =>
      expect(document.activeElement).toBe(within(dialogo).getByRole("button", { name: es.admin.crud.cancelar })),
    );
    fireEvent.click(within(dialogo).getByRole("button", { name: es.admin.crud.borrar }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/admin/partidos?q=p", { scroll: false }));
    expect(escrituras()).toEqual([{ url: "/api/admin/partidos/2", method: "DELETE", body: undefined }]);
    expect(aviso(t("admin.crud.borrado", { nombre: "PP" }))).toBeTruthy();
  });

  it("cancelar el diálogo no borra nada", async () => {
    apiPartidos();
    montar(<PartidosAdmin id="2" />, "/admin/partidos/2");
    await screen.findByRole("heading", { name: t("admin.crud.editar", { nombre: "PP" }) });
    fireEvent.click(boton(es.admin.crud.borrar));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: es.admin.crud.cancelar }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(escrituras()).toHaveLength(0);
  });
});

// ── Contraste del color ──────────────────────────────────────────────────────

describe("contraste del color elegido", () => {
  it("se mide contra el fondo de los dos temas, con el mínimo de objetos gráficos (3:1)", () => {
    expect(CONTRASTE_MINIMO_COLOR).toBe(3);
    const negro = contrasteEnTemas("#000000");
    expect(negro?.map((r) => [r.tema, r.cumple])).toEqual([
      ["claro", true],
      ["oscuro", false],
    ]);
    expect(negro?.[0].razon).toBeCloseTo(21, 5);
    expect(contrasteEnTemas("#ffffff")?.map((r) => r.cumple)).toEqual([false, true]);
    expect(contrasteEnTemas("no es un color")).toBeNull();
  });

  it("el campo de color lo enseña y lo describe: icono, cifra y la palabra cuando no llega", async () => {
    apiPartidos();
    montar(<PartidosAdmin id="3" />, "/admin/partidos/3");
    await screen.findByRole("heading", { name: t("admin.crud.editar", { nombre: "PSC" }) });
    const color = campo(es.admin.partidos.color);
    expect(color.value).toBe("#f5f5f5");
    const texto = descripcion(color);
    expect(texto).toContain(t("admin.crud.contraste.titulo", { minimo: 3 }));
    const claro = document.querySelector('[data-tema="claro"]') as HTMLElement;
    const oscuro = document.querySelector('[data-tema="oscuro"]') as HTMLElement;
    expect(claro.textContent).toMatch(/^claro1,0:1bajo$/);
    expect(oscuro.textContent).toContain(es.admin.crud.contraste.suficiente);
    expect(claro.className).toContain("text-warning");

    // Cambiar el color cambia la cifra al momento.
    fireEvent.change(color, { target: { value: "#000000" } });
    expect((document.querySelector('[data-tema="claro"]') as HTMLElement).textContent).toContain("21,0:1");
  });

  it("un color guardado que no es #rrggbb se enseña con el de por defecto", async () => {
    apiPartidos();
    montar(<PartidosAdmin id="4" />, "/admin/partidos/4");
    await screen.findByRole("heading", { name: t("admin.crud.editar", { nombre: "CDS" }) });
    expect(campo(es.admin.partidos.color).value).toBe("#888888");
  });
});

// ── Las otras tres entidades ─────────────────────────────────────────────────

describe("Indicadores", () => {
  const SIN_PESO = { peso_indicador: null, peso_dimensiones: {}, peso_hereda: [] };
  const CATALOGO: IndicadorCatalogo[] = [
    {
      codigo: "pib", nombre: "PIB", unidad_defecto: "€", descripcion: "", n_series: 3,
      magnitud: "extensiva", agregacion: "suma", ...SIN_PESO,
    },
    {
      codigo: "tasa_x", nombre: "Tasa X", unidad_defecto: "%", descripcion: "", n_series: 1,
      magnitud: "intensiva", agregacion: "media_ponderada",
      peso_indicador: "pib", peso_dimensiones: { normalizacion: "total" }, peso_hereda: ["frecuencia"],
    },
    {
      codigo: "VC.BTL.DETH", nombre: "Muertes en batalla", unidad_defecto: "", descripcion: "", n_series: 0,
      magnitud: "extensiva", agregacion: "suma", ...SIN_PESO,
    },
    {
      codigo: "sin_regla", nombre: "Sin regla", unidad_defecto: "", descripcion: "", n_series: 0,
      magnitud: null, agregacion: null, ...SIN_PESO,
    },
  ];
  const VOCABULARIO: VocabularioDimensiones = [
    {
      clave: "normalizacion", nombre: "Normalización", ausencia: "", orden: 1,
      valores: [
        { valor: "total", nombre: "Total", abrev: "", orden: 1 },
        { valor: "per_capita", nombre: "Per cápita", abrev: "pc", orden: 2 },
      ],
    },
    {
      clave: "frecuencia", nombre: "Frecuencia", ausencia: "", orden: 7,
      valores: [{ valor: "trimestral", nombre: "Trimestral", abrev: "T", orden: 1 }],
    },
  ];
  beforeEach(() => {
    manejar = ({ url, method }) => {
      if (method !== "GET") return { status: 201, body: { ok: true } };
      if (url === "/api/admin/indicadores") return { body: CATALOGO };
      if (url === "/api/admin/dimensiones") return { body: VOCABULARIO };
      return undefined;
    };
  });
  const opciones = (el: HTMLElement) => [...(el as unknown as HTMLSelectElement).options].map((o) => o.value);
  const elegir = (etiqueta: string, valor: string) => fireEvent.change(campo(etiqueta), { target: { value: valor } });
  const motivoGuardar = () => descripcion(boton(es.admin.crud.guardar));

  it("con series no se puede borrar, y el código es de solo lectura", async () => {
    montar(<IndicadoresAdmin id="pib" />, "/admin/indicadores/pib");
    await screen.findByRole("heading", { name: t("admin.crud.editar", { nombre: "pib" }) });
    expect(descripcion(boton(es.admin.crud.borrar))).toBe(t("admin.indicadores.motivoBorrar", { count: 3 }));
    const codigo = campo(es.admin.indicadores.codigo);
    expect(codigo.readOnly).toBe(true);
    expect(descripcion(codigo)).toBe(es.admin.crud.soloLectura);
  });

  it("un código con puntos (de la ingesta) se abre y se guarda con su ruta codificada y su regla", async () => {
    montar(<IndicadoresAdmin id="VC.BTL.DETH" />, "/admin/indicadores/VC.BTL.DETH");
    await screen.findByRole("heading", { name: t("admin.crud.editar", { nombre: "VC.BTL.DETH" }) });
    expect(screen.getByText(es.admin.indicadores.sinSeries)).toBeTruthy();
    fireEvent.change(campo(es.admin.indicadores.unidad), { target: { value: "personas" } });
    fireEvent.click(boton(es.admin.crud.guardar));
    await waitFor(() =>
      expect(escrituras()).toEqual([
        {
          url: "/api/admin/indicadores/VC.BTL.DETH",
          method: "PATCH",
          body: {
            nombre: "Muertes en batalla", unidad_defecto: "personas", descripcion: "",
            magnitud: "extensiva", agregacion: "suma", ...SIN_PESO,
          },
        },
      ]),
    );
  });

  it("alta: el código se valida al salir (formato y repetido)", async () => {
    montar(<IndicadoresAdmin />, "/admin/indicadores?nuevo=1");
    await screen.findByRole("link", { name: "pib" });
    const codigo = campo(es.admin.indicadores.codigo);
    fireEvent.change(codigo, { target: { value: "Paro Juvenil" } });
    expect(codigo.value).toBe("paro juvenil");
    fireEvent.blur(codigo);
    expect(descripcion(codigo)).toContain(es.admin.indicadores.codigoFormato);
    fireEvent.change(codigo, { target: { value: "pib" } });
    expect(descripcion(codigo)).toContain(t("admin.indicadores.codigoRepetido", { codigo: "pib" }));
  });

  it("la lista enseña la magnitud y la regla, con el peso; una fila sin regla lo dice", async () => {
    montar(<IndicadoresAdmin />, "/admin/indicadores");
    await screen.findByRole("link", { name: "pib" });
    const celdas = (codigo: string) =>
      within(screen.getByRole("link", { name: codigo }).closest("tr") as HTMLElement)
        .getAllByRole("cell")
        .map((c) => c.textContent);
    expect(celdas("pib")).toContain(es.admin.indicadores.reglas.suma);
    expect(celdas("pib")).toContain(es.admin.indicadores.magnitudes.extensiva);
    expect(celdas("tasa_x")).toContain(
      t("admin.indicadores.reglaConPeso", { regla: es.admin.indicadores.reglas.media_ponderada, peso: "pib" }),
    );
    expect(celdas("sin_regla")).toContain(es.admin.indicadores.sinRegla);
  });

  it("alta: magnitud y regla son obligatorias; el peso solo aparece (y se exige) con media ponderada", async () => {
    montar(<IndicadoresAdmin />, "/admin/indicadores?nuevo=1");
    await screen.findByRole("link", { name: "pib" });
    fireEvent.change(campo(es.admin.indicadores.codigo), { target: { value: "paro_x" } });
    fireEvent.change(campo(es.admin.indicadores.nombre), { target: { value: "Paro X" } });

    expect(opciones(campo(es.admin.indicadores.magnitud))).toEqual(["", "extensiva", "intensiva", "indice"]);
    expect(opciones(campo(es.admin.indicadores.regla))).toEqual(["", "suma", "media_ponderada", "no_agregable"]);
    expect(motivoGuardar()).toBe(
      t("admin.crud.motivo.faltan", {
        count: 2,
        campos: `${es.admin.indicadores.magnitud}, ${es.admin.indicadores.regla}`,
      }),
    );
    // Sin media ponderada no hay peso que pedir.
    expect(screen.queryByLabelText(new RegExp(`^${es.admin.indicadores.peso}`))).toBeNull();
    expect(screen.queryByRole("group", { name: es.admin.indicadores.pesoDimensiones })).toBeNull();

    elegir(es.admin.indicadores.magnitud, "intensiva");
    elegir(es.admin.indicadores.regla, "media_ponderada");
    // Con ella, el peso es obligatorio y solo ofrece lo que se suma (ni la media ni lo que no tiene regla).
    expect(opciones(campo(es.admin.indicadores.peso))).toEqual(["", "pib", "VC.BTL.DETH"]);
    expect(motivoGuardar()).toBe(t("admin.crud.motivo.faltan", { count: 1, campos: es.admin.indicadores.peso }));
    const expresion = screen.getByRole("group", { name: es.admin.indicadores.pesoDimensiones });
    expect(within(expresion).getAllByRole("combobox")).toHaveLength(2);
    const hereda = screen.getByRole("group", { name: es.admin.indicadores.pesoHereda });
    expect(within(hereda).getAllByRole("checkbox")).toHaveLength(2);

    elegir(es.admin.indicadores.peso, "pib");
    fireEvent.change(within(expresion).getByLabelText("Normalización"), { target: { value: "total" } });
    fireEvent.click(within(hereda).getByLabelText("Frecuencia"));
    fireEvent.click(boton(es.admin.crud.guardar));
    await waitFor(() =>
      expect(escrituras()).toEqual([
        {
          url: "/api/admin/indicadores",
          method: "POST",
          body: {
            codigo: "paro_x", nombre: "Paro X", unidad_defecto: "", descripcion: "",
            magnitud: "intensiva", agregacion: "media_ponderada",
            peso_indicador: "pib", peso_dimensiones: { normalizacion: "total" }, peso_hereda: ["frecuencia"],
          },
        },
      ]),
    );
  });

  it("las restricciones de la 161: media ponderada solo intensiva, índice solo no agregable", async () => {
    montar(<IndicadoresAdmin />, "/admin/indicadores?nuevo=1");
    await screen.findByRole("link", { name: "pib" });
    fireEvent.change(campo(es.admin.indicadores.codigo), { target: { value: "x" } });
    fireEvent.change(campo(es.admin.indicadores.nombre), { target: { value: "X" } });
    elegir(es.admin.indicadores.magnitud, "extensiva");
    elegir(es.admin.indicadores.regla, "media_ponderada");
    elegir(es.admin.indicadores.peso, "pib");
    fireEvent.blur(campo(es.admin.indicadores.regla));
    expect(descripcion(campo(es.admin.indicadores.regla))).toContain(es.admin.indicadores.falloMediaNoIntensiva);
    expect(motivoGuardar()).toBe(t("admin.crud.motivo.errores", { count: 1, campos: es.admin.indicadores.regla }));

    elegir(es.admin.indicadores.magnitud, "indice");
    elegir(es.admin.indicadores.regla, "suma");
    expect(descripcion(campo(es.admin.indicadores.regla))).toContain(es.admin.indicadores.falloIndiceAgregable);

    elegir(es.admin.indicadores.regla, "no_agregable");
    fireEvent.click(boton(es.admin.crud.guardar));
    // El peso que se eligió con media ponderada no viaja con otra regla.
    await waitFor(() =>
      expect(escrituras()).toEqual([
        {
          url: "/api/admin/indicadores",
          method: "POST",
          body: {
            codigo: "x", nombre: "X", unidad_defecto: "", descripcion: "",
            magnitud: "indice", agregacion: "no_agregable", ...SIN_PESO,
          },
        },
      ]),
    );
  });

  it("edición: una media ponderada abre con su peso, su expresión y sus ejes heredados", async () => {
    montar(<IndicadoresAdmin id="tasa_x" />, "/admin/indicadores/tasa_x");
    await screen.findByRole("heading", { name: t("admin.crud.editar", { nombre: "tasa_x" }) });
    expect(campo(es.admin.indicadores.peso).value).toBe("pib");
    // El propio indicador no se ofrece como su peso.
    expect(opciones(campo(es.admin.indicadores.peso))).not.toContain("tasa_x");
    const expresion = screen.getByRole("group", { name: es.admin.indicadores.pesoDimensiones });
    expect((within(expresion).getByLabelText("Normalización") as HTMLSelectElement).value).toBe("total");
    const hereda = screen.getByRole("group", { name: es.admin.indicadores.pesoHereda });
    expect((within(hereda).getByLabelText("Frecuencia") as HTMLInputElement).checked).toBe(true);
    expect(motivoGuardar()).toBe(es.admin.crud.motivo.sinCambios);
  });

  it("edición: un indicador sin regla no se guarda hasta elegirla", async () => {
    montar(<IndicadoresAdmin id="sin_regla" />, "/admin/indicadores/sin_regla");
    await screen.findByRole("heading", { name: t("admin.crud.editar", { nombre: "sin_regla" }) });
    fireEvent.change(campo(es.admin.indicadores.unidad), { target: { value: "u" } });
    expect(motivoGuardar()).toBe(
      t("admin.crud.motivo.faltan", {
        count: 2,
        campos: `${es.admin.indicadores.magnitud}, ${es.admin.indicadores.regla}`,
      }),
    );
  });
});

describe("Bloques", () => {
  const BLOQUES: BloqueAdmin[] = [
    { id: "izquierda", label: "Izquierda", color_hex: "#c00000", orden: 1 },
    { id: "derecha", label: "Derecha", color_hex: "#0050a0", orden: 2 },
    { id: "otros", label: "Otros", color_hex: "#888888", orden: 5 },
  ];
  const ESPECTRO: EspectroVigente[] = [
    { familia: "PSOE", bloque_id: "izquierda" },
    { familia: "IU", bloque_id: "izquierda" },
    { familia: "PP", bloque_id: "derecha" },
  ];
  beforeEach(() => {
    manejar = ({ url, method }) => {
      if (method === "GET" && url === "/api/admin/bloques") return { body: BLOQUES };
      if (method === "GET" && url === "/api/admin/espectro") return { body: ESPECTRO };
      if (method !== "GET") return { body: { ok: true } };
      return undefined;
    };
  });

  it("la lista cuenta las familias y va por orden; con familias, «Borrar» dice que hay que reasignarlas", async () => {
    montar(<BloquesAdmin id="izquierda" />, "/admin/bloques/izquierda");
    await screen.findByRole("heading", { name: t("admin.crud.editar", { nombre: "Izquierda" }) });
    expect(primeraColumna()).toEqual(["Izquierda", "Derecha", "Otros"]);
    const filaIzquierda = screen.getByRole("link", { name: "Izquierda" }).closest("tr") as HTMLElement;
    expect(within(filaIzquierda).getAllByRole("cell").at(-1)?.textContent).toBe("2");
    expect(descripcion(boton(es.admin.crud.borrar))).toBe(t("admin.bloques.motivoBorrar", { count: 2 }));
    expect(screen.getByText(t("admin.bloques.nFamilias", { count: 2, familias: "PSOE, IU" }))).toBeTruthy();
  });

  it("las familias del bloque se reasignan, se quitan y se añaden desde su detalle", async () => {
    montar(<BloquesAdmin id="izquierda" />, "/admin/bloques/izquierda");
    const familias = await screen.findByRole("region", { name: es.admin.bloques.espectro.titulo });
    fireEvent.change(within(familias).getByRole("combobox", { name: t("admin.bloques.espectro.moverA", { familia: "IU" }) }), {
      target: { value: "derecha" },
    });
    fireEvent.click(within(familias).getByRole("button", { name: t("admin.bloques.espectro.quitarFamilia", { familia: "PSOE" }) }));

    const asignar = within(familias).getByRole("button", { name: es.admin.bloques.espectro.asignar });
    expect(descripcion(asignar)).toBe(es.admin.bloques.espectro.motivoAsignar);
    fireEvent.change(within(familias).getByLabelText(es.admin.bloques.espectro.familia), { target: { value: "bng" } });
    fireEvent.click(asignar);

    await waitFor(() => expect(escrituras()).toHaveLength(3));
    expect(escrituras()).toEqual([
      { url: "/api/admin/espectro", method: "POST", body: { familia: "IU", bloque_id: "derecha" } },
      { url: "/api/admin/espectro?familia=PSOE", method: "DELETE", body: undefined },
      { url: "/api/admin/espectro", method: "POST", body: { familia: "BNG", bloque_id: "izquierda" } },
    ]);
    await screen.findByText(t("admin.bloques.espectro.asignada", { familia: "BNG", bloque: "Izquierda" }));
  });

  it("alta: el orden propone el siguiente y el id se valida al salir", async () => {
    montar(<BloquesAdmin />, "/admin/bloques?nuevo=1");
    await screen.findByRole("heading", { name: es.admin.bloques.nuevo });
    await waitFor(() => expect(campo(es.admin.bloques.orden).value).toBe("6"));
    const id = campo(es.admin.bloques.id);
    fireEvent.change(id, { target: { value: "Otros" } });
    fireEvent.blur(id);
    expect(descripcion(id)).toContain(t("admin.bloques.idRepetido", { id: "otros" }));
    fireEvent.change(id, { target: { value: "centro izq" } });
    expect(descripcion(id)).toContain(es.admin.bloques.idFormato);
  });
});

describe("Grupos", () => {
  const GRUPOS: SavedView[] = [
    {
      id: "6f1c2b0e-8a7d-4c3b-9e21-5d4f3a2b1c0d",
      kind: "group",
      label: "Meseta",
      payload: {
        color: "#22aa66",
        codigos: ["09", "24"],
        miembros: [
          { nivel: "provincia", codigo: "09" },
          { nivel: "provincia", codigo: "24" },
        ],
      },
      created_at: "2026-01-01",
      updated_at: "2026-01-01",
    },
  ];
  beforeEach(() => {
    manejar = ({ url, method }) => {
      if (method === "GET" && url === "/api/saved-views?kind=group") return { body: GRUPOS };
      if (method !== "GET") return { body: { ok: true } };
      return undefined;
    };
  });

  it("«Nuevo» sale deshabilitado diciendo dónde se crean los grupos", async () => {
    montar(<GruposAdmin />, "/admin/grupos?nuevo=1");
    await screen.findByRole("link", { name: "Meseta" });
    const nuevo = boton(es.admin.grupos.nuevo);
    expect(nuevo.getAttribute("aria-disabled")).toBe("true");
    expect(descripcion(nuevo)).toBe(es.admin.grupos.motivoNuevo);
    fireEvent.click(nuevo);
    expect(router.push).not.toHaveBeenCalled();
    // ?nuevo=1 a mano tampoco abre un alta que no se podría guardar.
    expect(screen.queryByRole("heading", { name: es.admin.grupos.nuevo })).toBeNull();
  });

  it("renombrar conserva el payload; borrar cuenta los territorios en el diálogo", async () => {
    montar(<GruposAdmin id={GRUPOS[0].id} />, `/admin/grupos/${GRUPOS[0].id}`);
    await screen.findByRole("heading", { name: t("admin.crud.editar", { nombre: "Meseta" }) });
    expect(screen.getByText(es.admin.grupos.nota)).toBeTruthy();
    expect(screen.getByText(t("admin.grupos.nTerritorios", { count: 2 }))).toBeTruthy();

    fireEvent.change(campo(es.admin.grupos.nombre), { target: { value: "Meseta norte" } });
    fireEvent.click(boton(es.admin.crud.guardar));
    await waitFor(() => expect(escrituras()).toHaveLength(1));
    expect(escrituras()[0]).toEqual({
      url: `/api/saved-views/${GRUPOS[0].id}`,
      method: "PATCH",
      body: { label: "Meseta norte", payload: GRUPOS[0].payload },
    });

    fireEvent.click(boton(es.admin.crud.borrar));
    const dialogo = await screen.findByRole("dialog");
    expect(dialogo.textContent).toContain(t("admin.grupos.avisoBorrar", { count: 2 }));
  });
});

// ── Temas y utilidades ───────────────────────────────────────────────────────

describe("temas", () => {
  /** Paleta cruda de Tailwind o blanco/negro fijos: lo que no cambia con el tema. */
  const CRUDO =
    /\b(?:bg|text|border|ring)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/;

  it.each([["claro"], ["oscuro"]])("en %s la plantilla pinta lo mismo y solo con tokens", async (tema) => {
    document.documentElement.classList.toggle("dark", tema === "oscuro");
    apiPartidos();
    const { container } = montar(<PartidosAdmin id="2" />, "/admin/partidos/2");
    await screen.findByRole("heading", { name: t("admin.crud.editar", { nombre: "PP" }) });
    const clases = Array.from(container.querySelectorAll("[class]")).map((n) => n.getAttribute("class") ?? "");
    expect(clases.filter((c) => CRUDO.test(c))).toEqual([]);
    // El primario lleva el texto de su token (en oscuro, blanco sobre el acento daba 2,1:1).
    expect(boton(es.admin.partidos.nuevo).className).toContain("text-accent-fg");
    expect(container.innerHTML).not.toContain("text-white");
  });
});

describe("utilidades", () => {
  it("normalizarBusqueda quita tildes y mayúsculas", () => {
    expect(normalizarBusqueda("  Democrático ÑANDÚ ")).toBe("democratico nandu");
  });

  it("enumerar corta las listas largas", () => {
    expect(enumerar(["A", "B"])).toBe("A, B");
    expect(enumerar(["A", "B", "C", "D", "E", "F", "G"])).toBe("A, B, C, D, E y 2 más");
  });
});
