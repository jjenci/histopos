import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { es } from "@/lib/i18n/es";
import { t, type ClaveI18n, type ParamsI18n } from "@/lib/i18n";
import ErrorApp, { textoDeError } from "@/components/ErrorApp";
import GlobalError from "@/app/global-error";

// La última red de seguridad (`components/ErrorApp.tsx`, el `error.tsx` de cada árbol) y
// `app/global-error.tsx` (si falla el propio layout raíz): en producción no enseñan el mensaje
// interno del fallo, que puede ser de Postgres, sino la referencia para buscarlo en el log.

afterEach(cleanup);

const tEs = (clave: ClaveI18n, params?: ParamsI18n) => t(clave, params, "es");
const fallo = Object.assign(new globalThis.Error('relation "indicadores.observacion" does not exist'), {
  digest: "3183772772",
});

describe("textoDeError", () => {
  it("en producción no enseña el mensaje interno, sino la referencia", () => {
    expect(textoDeError(fallo, tEs, true)).toBe(es.errorApp.referencia.replace("{digest}", "3183772772"));
    expect(textoDeError(fallo, tEs, true)).not.toContain("indicadores.observacion");
    expect(textoDeError(new globalThis.Error("x"), tEs, true)).toBe(es.errorApp.cuerpo);
  });

  it("en desarrollo sí: el mensaje es la pista", () => {
    expect(textoDeError(fallo, tEs, false)).toContain("indicadores.observacion");
  });
});

describe("ErrorApp", () => {
  it("reintentar llama a reset; el texto viene del diccionario", () => {
    const reset = vi.fn();
    render(<ErrorApp error={fallo} reset={reset} />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(es.errorApp.titulo);
    fireEvent.click(screen.getByRole("button", { name: es.errorApp.reintentar }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});

describe("global-error", () => {
  it("pinta sin providers: título, reintentar y empezar de cero", () => {
    const reset = vi.fn();
    render(<GlobalError error={fallo} reset={reset} />);
    // React trata `<html>` y `<body>` como elementos únicos del documento: se mira el documento.
    expect(document.body.textContent).toContain(es.errorApp.titulo);
    expect(screen.getByRole("button", { name: es.errorApp.empezarDeCero })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: es.errorApp.reintentar }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
