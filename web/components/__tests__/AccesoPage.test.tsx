import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LocaleProvider } from "@/lib/i18n/navegacion";
import "@/lib/i18n/en/registro";

// El formulario de acceso: `/api/acceso` contesta en español y la forma de su respuesta no cambia,
// así que en inglés el texto sale de su `error`.

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/acceso",
  useSearchParams: () => new URLSearchParams(),
}));

import AccesoPage from "@/app/(es)/acceso/page";

function responde(status: number, cuerpo: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(cuerpo), { status })));
}

async function enviar(locale: "es" | "en", placeholder: string, boton: string) {
  render(
    <LocaleProvider locale={locale}>
      <AccesoPage />
    </LocaleProvider>,
  );
  fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value: "x" } });
  fireEvent.click(screen.getByRole("button", { name: boton }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  replace.mockClear();
});

describe("acceso", () => {
  it("en inglés el error se traduce por su código", async () => {
    responde(401, { error: "clave_invalida", message: "Clave incorrecta" });
    await enviar("en", "Password", "Sign in");
    expect(await screen.findByText("Wrong password")).toBeTruthy();
    expect(screen.queryByText("Clave incorrecta")).toBeNull();
  });

  it("en español se pinta el mensaje de la API", async () => {
    responde(400, { error: "bad_request", message: "JSON inválido" });
    await enviar("es", "Clave", "Entrar");
    expect(await screen.findByText("JSON inválido")).toBeTruthy();
  });

  it("un error sin código conocido se pinta tal cual", async () => {
    responde(500, {});
    await enviar("en", "Password", "Sign in");
    expect(await screen.findByText("HTTP 500")).toBeTruthy();
  });

  it("al entrar vuelve al destino, con el prefijo del idioma", async () => {
    responde(200, { ok: true });
    await enviar("en", "Password", "Sign in");
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/en"));
  });
});
