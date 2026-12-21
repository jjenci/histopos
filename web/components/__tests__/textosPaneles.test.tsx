import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { blurbDe, PANEL_REGISTRY, tituloDe } from "@/components/panels/registry";
import { conMarcas } from "@/components/panels/textosPaneles";
import { t, type Locale } from "@/lib/i18n";
import { formatearNumero } from "@/lib/i18n/formato";
import "@/lib/i18n/en/registro";
import { manifiestoElectoral } from "@/lib/dominios/electoral/manifiesto";

describe("conMarcas", () => {
  it("pinta cada marca con lo suyo y deja el resto como texto", () => {
    const { container } = render(
      <p>{conMarcas("Usa <kbd>Ctrl</kbd> en <b>Burgos</b>.", { kbd: (s) => <kbd>{s}</kbd>, b: (s) => <b>{s}</b> })}</p>,
    );
    expect(container.textContent).toBe("Usa Ctrl en Burgos.");
    expect(container.querySelector("kbd")?.textContent).toBe("Ctrl");
    expect(container.querySelector("b")?.textContent).toBe("Burgos");
  });

  it("una marca sin entrada se queda en su texto, y un texto sin marcas sale entero", () => {
    expect(render(<p>{conMarcas("a <x>b</x> c", {})}</p>).container.textContent).toBe("a b c");
    expect(render(<p>{conMarcas("sin marcas", {})}</p>).container.textContent).toBe("sin marcas");
  });
});

describe("las frases de los paneles", () => {
  const pp = (n: number, locale: Locale) =>
    t("paneles.escenarios.cambios.swingChip", { sigla: "PP", signo: "+", pp: formatearNumero(n, undefined, locale) }, locale);

  it("los puntos porcentuales siguen el formato del idioma", () => {
    expect(pp(1.5, "es")).toBe("PP +1,5 pp");
    expect(pp(1.5, "en")).toBe("PP +1.5 pp");
  });

  it("las unidades editadas son una frase con su plural", () => {
    const circ = (count: number, locale: Locale) => t("paneles.escenarios.cambios.circunscripciones", { count }, locale);
    expect(circ(1, "es")).toBe("1 circunscripción");
    expect(circ(3, "es")).toBe("3 circunscripciones");
    expect(circ(1, "en")).toBe("1 constituency");
    expect(circ(3, "en")).toBe("3 constituencies");
  });
});

describe("registro de paneles", () => {
  it("el título y la línea de ayuda salen en el idioma pedido", () => {
    expect(tituloDe("reparto", manifiestoElectoral.id, "en")).toBe("Apportionment");
    expect(tituloDe("clasificador", manifiestoElectoral.id, "en")).toBe("Blocs");
    expect(tituloDe("clasificador", null, "en")).toBe("Classes");
    expect(blurbDe("tabla", "en")).toBe("Territories × metrics, sortable");
    expect(blurbDe("tabla")).toBe("Territorios × métricas, ordenable");
  });

  it("`title` y `blurb` siguen dando el español, también tras copiar la entrada", () => {
    const copia = { ...PANEL_REGISTRY.query };
    expect(copia.title).toBe("Consultas");
    expect(copia.blurb).toBe("Buscar y resaltar territorios por condiciones");
  });
});
