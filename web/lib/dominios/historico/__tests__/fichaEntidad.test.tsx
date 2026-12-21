// La ficha del Inspector del histórico desde la ficha única de agentes (fase 6, H8), con fijos: las
// respuestas de verdad de `/api/agentes/resolver` y de las facetas `ficha`, `cronologia` y
// `relaciones` en una fecha (grabadas de la BD del PC por `fichaEntidadBd.test.ts`) y, al lado, lo
// que daba para el mismo caso la ficha propia del histórico que sustituyen (`/api/hist/polity`,
// grabada de producción antes de borrarla: `antes.json`). La ficha compuesta tiene que ser la misma,
// campo a campo, y las tres secciones pintan con ella lo de siempre.
//
// Casos: España hoy por su ISO-3 (vecinas, mandatos con partido y alianzas: Gobierno y
// Pertenencias), un vasallo en 1920 (de quién depende y el soberano de encima) y Chile en 1898 (la
// linde editorial).
import fs from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { cargarFichaEntidad } from "../useFichaEntidad";
import SeccionGobierno from "../ui/SeccionGobierno";
import SeccionHistoria from "../ui/SeccionHistoria";
import SeccionPertenencias from "../ui/SeccionPertenencias";

const FIJOS = path.join(__dirname, "fijos");
const leer = (caso: string, f: string) => JSON.parse(fs.readFileSync(path.join(FIJOS, caso, `${f}.json`), "utf8"));

/** Un `fetch` que contesta con los fijos de un caso por el último trozo de la ruta, y apunta las URL. */
function fetchFijo(caso: string) {
  const urls: string[] = [];
  const f = vi.fn(async (url: string) => {
    urls.push(url);
    const ultimo = new URL(`http://x${url}`).pathname.split("/").at(-1)!;
    return new Response(fs.readFileSync(path.join(FIJOS, caso, `${ultimo}.json`), "utf8"), { status: 200 });
  });
  return { f: f as unknown as typeof fetch, urls };
}

const CASOS = [
  { caso: "esp-hoy-iso", codigo: "ESP", asOf: "2026-12-13" },
  { caso: "soberano-1920-id", codigo: "id:282898", asOf: "1920" },
  { caso: "linde-1898-id", codigo: "id:281453", asOf: "1898-12-01" },
];

describe("la ficha compuesta de las facetas es la que daba /api/hist/polity", () => {
  it.each(CASOS)("$caso", async ({ caso, codigo, asOf }) => {
    const { f, urls } = fetchFijo(caso);
    expect(await cargarFichaEntidad(codigo, asOf, "es", f)).toEqual(leer(caso, "antes"));
    const urn = codigo.startsWith("id:") ? `entidad%3Aid%3A${codigo.slice(3)}` : "entidad%3Aid%3A281531";
    expect(urls).toEqual([
      // Un código que no es la clave de una entidad pasa antes por el resolvedor, con la fecha.
      ...(codigo.startsWith("id:") ? [] : [`/api/agentes/resolver?codigo=${codigo}&fecha=${asOf}`]),
      `/api/agentes/${urn}/ficha?asOf=${asOf}`,
      `/api/agentes/${urn}/cronologia?asOf=${asOf}`,
      `/api/agentes/${urn}/relaciones?asOf=${asOf}`,
    ]);
  });

  it("sin entidad (404 del resolvedor) o sin nada en hist.* (ficha sin filas), null", async () => {
    const no = vi.fn(async () => new Response("{}", { status: 404 }));
    expect(await cargarFichaEntidad("XXX", "1900", "es", no as unknown as typeof fetch)).toBeNull();
    const vacia = vi.fn(async () => new Response(JSON.stringify({ filas: [] }), { status: 200 }));
    expect(await cargarFichaEntidad("id:1", "1900", "es", vacia as unknown as typeof fetch)).toBeNull();
  });

  it("un fallo que no es 404 es un error", async () => {
    const roto = vi.fn(async () => new Response("{}", { status: 503 }));
    await expect(cargarFichaEntidad("id:1", "1900", "es", roto as unknown as typeof fetch)).rejects.toThrow();
  });
});

describe("las tres secciones con la ficha de las facetas", () => {
  let caso = "esp-hoy-iso";
  beforeEach(() => {
    vi.stubGlobal("fetch", (url: string) => fetchFijo(caso).f(url));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  const envolver = (hijo: ReactNode) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{hijo}</QueryClientProvider>
  );

  it("Gobierno y Pertenencias de España hoy: los vigentes con su partido y sus tres pertenencias", async () => {
    caso = "esp-hoy-iso";
    useAppStore.setState({ asOf: "2026-12-13" });
    const antes = leer(caso, "antes");
    render(envolver(<><SeccionGobierno codigo="ESP" /><SeccionPertenencias codigo="ESP" /></>));
    const gobierno = await screen.findByTestId("inspector-gobierno");
    const pertenencias = await screen.findByTestId("inspector-pertenencias");
    expect(gobierno.textContent).toContain("Pedro Sánchez");
    expect(gobierno.textContent).toContain("PSOE");
    expect(pertenencias.querySelectorAll("li")).toHaveLength(antes.alianzas.length);
    for (const a of antes.alianzas) expect(pertenencias.textContent).toContain(a.nombre);
  });

  it("Historia de un vasallo en 1920: de quién depende y el soberano de encima", async () => {
    caso = "soberano-1920-id";
    useAppStore.setState({ asOf: "1920" });
    const antes = leer(caso, "antes");
    render(envolver(<SeccionHistoria codigo="id:282898" activo />));
    const rel = await screen.findByTestId("inspector-historia-relaciones");
    expect(rel.textContent).toContain(antes.dependeDe.nombre);
    expect(rel.textContent).toContain(antes.dependeDe.soberano.nombre);
    expect(screen.getByTestId("inspector-historia").textContent).toContain(antes.fuentes[0]);
  });

  it("Historia de Chile en 1898: la linde editorial", async () => {
    caso = "linde-1898-id";
    useAppStore.setState({ asOf: "1898-12-01" });
    render(envolver(<SeccionHistoria codigo="id:281453" activo />));
    await waitFor(() => expect(screen.getByTestId("inspector-historia-linde-editorial").textContent).toContain("confianza probable"));
  });
});
