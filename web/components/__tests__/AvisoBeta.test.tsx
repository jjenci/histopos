import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { forwardRef, type AnchorHTMLAttributes } from "react";
import { AppNav } from "@/components/shell/AppNav";
import { AvisoBeta } from "@/components/shell/AvisoBeta";
import { CLAVE_BETA_VISTO } from "@/lib/core/configPublica";
import { URL_CONFIG, fijarConfigPublica, olvidarConfigPublica } from "@/lib/hooks/useConfigPublica";
import { es } from "@/lib/i18n/es";
import { useToastStore } from "@/lib/store/toastSlice";

// La beta (`DATAMAPS_BETA=1`): la configuración la sirve `GET /api/config` (las páginas son
// estáticas) y la pide `AvisoBeta` al montar. Con ella, chip junto a la marca y un aviso
// único por navegador; sin ella, o si la petición falla, nada.

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn() }) }));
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

type Respuesta = { ok: boolean; status: number; json: () => Promise<unknown> };
const pedir = vi.fn<(url: string) => Promise<Respuesta>>();

const responde = (cuerpo: unknown, ok = true) => {
  pedir.mockImplementation(async () => ({ ok, status: ok ? 200 : 500, json: async () => cuerpo }));
};

function montar() {
  return render(
    <>
      <AppNav />
      <AvisoBeta />
    </>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  useToastStore.setState({ avisos: [] });
  olvidarConfigPublica();
  pedir.mockReset();
  vi.stubGlobal("fetch", pedir);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("beta", () => {
  it("con DATAMAPS_BETA: chip junto a la marca y un aviso con el contacto, una sola vez por navegador", async () => {
    responde({ beta: true, contacto: "contacto@x.es", version: null });
    montar();
    expect(await screen.findByText(es.beta.chip)).toBeTruthy();
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(pedir).toHaveBeenCalledWith(URL_CONFIG);
    const avisos = useToastStore.getState().avisos;
    expect(avisos).toHaveLength(1);
    expect(avisos[0].mensaje).toContain("contacto@x.es");
    expect(window.localStorage.getItem(CLAVE_BETA_VISTO)).toBe("1");

    // Otra página del mismo navegador: el chip sigue, el aviso no se repite.
    cleanup();
    useToastStore.setState({ avisos: [] });
    montar();
    expect(screen.getByText(es.beta.chip)).toBeTruthy();
    expect(useToastStore.getState().avisos).toHaveLength(0);
    // Y no se vuelve a pedir en la misma carga.
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("sin contacto, el aviso corto", () => {
    montar();
    act(() => fijarConfigPublica({ beta: true, contacto: null, version: null }));
    const avisos = useToastStore.getState().avisos;
    expect(avisos).toHaveLength(1);
    expect(avisos[0].mensaje).toBe(es.beta.aviso);
  });

  it.each([
    ["sin beta", { beta: false, contacto: "contacto@x.es", version: "abc" }, true],
    ["si el servidor falla", {}, false],
    ["si contesta otra cosa", { autenticado: true }, true],
  ])("%s: ni chip ni aviso", async (_caso, cuerpo, ok) => {
    responde(cuerpo, ok);
    montar();
    await waitFor(() => expect(pedir).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(screen.queryByText(es.beta.chip)).toBeNull();
    expect(useToastStore.getState().avisos).toHaveLength(0);
  });

  it("sin red no lanza: se queda el defecto", async () => {
    pedir.mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    montar();
    await waitFor(() => expect(pedir).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(screen.queryByText(es.beta.chip)).toBeNull();
  });
});
