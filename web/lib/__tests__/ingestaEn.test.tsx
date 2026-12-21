// El núcleo de /ingesta en inglés. Los literales en español los afirman `ingestaEstado` e
// `ingestaMetamodelo`; aquí, que el idioma llega y que la entrada numérica va por sus separadores.

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ColaJobs } from "@/components/ingesta/procesos/ColaJobs";
import { Marcado } from "@/components/ingesta/Marcado";
import "@/lib/i18n/en/registro";
import { LocaleProvider } from "@/lib/i18n/navegacion";
import { compacto, hace, textoProxima, textoRetraso } from "@/lib/ingesta/estado";
import { campoAZod, formatearValor, parsearValor } from "@/lib/ingesta/metamodelo";
import type { MetaCampo, Vigilancia } from "@/lib/ingesta/tipos";

const campo = (over: Partial<MetaCampo>): MetaCampo => ({ clave: "x", tipo: "texto", requerido: false, opciones: {}, ...over }) as MetaCampo;
const numero = campo({ tipo: "numero" });
const entero = campo({ tipo: "entero" });

describe("parsearValor por idioma", () => {
  it("el decimal y los miles son los del idioma", () => {
    expect(parsearValor(numero, "3,5", "es")).toBe(3.5);
    expect(parsearValor(numero, "3.5", "en")).toBe(3.5);
    expect(parsearValor(numero, "1.234", "es")).toBe(1234);
    expect(parsearValor(numero, "1,234", "en")).toBe(1234);
    expect(parsearValor(numero, "1.234", "en")).toBe(1.234);
    expect(parsearValor(entero, "1,234", "en")).toBe(1234);
  });

  it("los mensajes y el booleano", () => {
    expect(parsearValor(numero, "abc", "es")).toEqual({ error: "Debe ser un número" });
    expect(parsearValor(numero, "abc", "en")).toEqual({ error: "It must be a number" });
    expect(parsearValor(campo({ tipo: "booleano" }), "yes", "en")).toBe(true);
    expect(parsearValor(campo({ tipo: "booleano" }), "yes", "es")).toBe(false);
    expect(parsearValor(campo({ tipo: "booleano" }), "sí", "es")).toBe(true);
  });

  it("el esquema zod da su mensaje en el idioma pedido, y en español por defecto (la API)", () => {
    const fecha = campo({ tipo: "fecha", requerido: true });
    expect(campoAZod(fecha).safeParse("x").error?.issues[0].message).toBe("Debe ser una fecha AAAA-MM-DD");
    expect(campoAZod(fecha, "en").safeParse("x").error?.issues[0].message).toBe("It must be a date in YYYY-MM-DD format");
  });
});

describe("formato en inglés", () => {
  it("formatearValor", () => {
    expect(formatearValor(numero, 1234.5, "en")).toBe("1,234.5");
    expect(formatearValor(campo({ tipo: "booleano" }), true, "en")).toBe("yes");
    expect(formatearValor(campo({ tipo: "geometria" }), "WKT", "en")).toBe("◆ geometry");
  });

  it("compacto, hace y la columna Próxima", () => {
    expect(compacto(9295, "en")).toBe("9.3K");
    expect(compacto(1_234_567, "en")).toBe("1.2M");
    expect(hace(null, undefined, "en")).toBe("never");
    expect(hace("2026-08-04T09:00:00Z", new Date("2026-08-04T12:00:00Z"), "en")).toBe("3 hours ago");
    const v = { estado_vigilancia: "ok", proxima_comprobacion: "2026-11-03T10:00:00Z", metodo: "api", vencida: false } as unknown as Vigilancia;
    expect(textoProxima(v, new Date("2026-10-01T00:00:00Z"), "en").texto).toBe("due Nov 3");
    expect(textoRetraso({ retraso_dias: -4 } as Vigilancia, "en")).toBe("4 d left");
  });
});

describe("componentes", () => {
  it("ColaJobs habla el idioma del contexto", () => {
    render(
      <LocaleProvider locale="en">
        <ColaJobs activos={[]} recientes={[]} generadoEn="2026-08-04T12:00:00Z" seleccionado={null} onSeleccionar={() => {}} />
      </LocaleProvider>,
    );
    expect(screen.getByText("No runs yet")).toBeDefined();
  });

  it("Marcado convierte las marcas sin partir la frase", () => {
    const { container } = render(
      <Marcado texto="Antes `cod` y **fuerte**, [enlace](#ancla) y final" claseEnlace="c" />,
    );
    expect(container.textContent).toBe("Antes cod y fuerte, enlace y final");
    expect(container.querySelector("code")?.textContent).toBe("cod");
    expect(container.querySelector("strong")?.textContent).toBe("fuerte");
    expect(container.querySelector("a")?.getAttribute("href")).toBe("#ancla");
  });
});
