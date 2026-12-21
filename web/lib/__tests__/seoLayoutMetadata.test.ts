// La descripción y el título de la página (metadata de los layouts raíz) salen del área `seo` del
// diccionario, con el mismo texto que tenían escrito en el layout (fase 7, M1 · UI-85).
import { describe, expect, it, vi } from "vitest";

// La raíz arrastra `next/font/google` y CSS, y los proveedores el store: aquí solo importa el metadata.
vi.mock("@/app/raiz", () => ({ RaizHtml: () => null, VIEWPORT: {} }));
vi.mock("@/app/providers", () => ({ Providers: () => null }));
vi.mock("@/lib/i18n/IdiomaIngles", () => ({ IdiomaIngles: () => null }));

import { t } from "@/lib/i18n";

describe("metadata de los layouts raíz", () => {
  it("español: título y descripción del diccionario seo, con el texto de siempre", async () => {
    const { metadata } = await import("@/app/(es)/layout");
    expect(metadata.title).toBe(t("seo.sitio", {}, "es"));
    expect(metadata.description).toBe(t("seo.pagina.descripcion", {}, "es"));
    expect(metadata.title).toBe("Histopos");
    expect(metadata.description).toBe(
      "Visualización, exploración y análisis de datos sobre el mapa — con simulación electoral.",
    );
  });

  it("inglés: título y descripción del diccionario seo inglés, con el texto de siempre", async () => {
    const { metadata } = await import("@/app/(en)/en/layout");
    expect(metadata.title).toBe(t("seo.sitio", {}, "en"));
    expect(metadata.description).toBe(t("seo.pagina.descripcion", {}, "en"));
    expect(metadata.title).toBe("Histopos");
    expect(metadata.description).toBe("Visualize, explore and analyze data on the map, with election simulation.");
  });
});
