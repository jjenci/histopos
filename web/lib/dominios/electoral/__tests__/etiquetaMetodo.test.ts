// El nombre de un método de reparto (antes en `components/__tests__/textosPaneles.test.tsx`; el
// método es del motor electoral desde E18). Desde la fase 5 (P5), del vocabulario de la BD.
import { afterAll, describe, expect, it } from "vitest";
import { vaciarCatalogos } from "@/lib/i18n/catalogo";
import { vaciarCatalogoElectoral } from "../catalogo";
import { etiquetaMetodo } from "../ui/etiquetaMetodo";
import { registrarCatalogoDeLaBd } from "./_catalogoElectoral";

afterAll(() => {
  vaciarCatalogoElectoral();
  vaciarCatalogos();
});

describe("etiquetaMetodo", () => {
  it("sin el catálogo, la etiqueta del motor", () => {
    vaciarCatalogoElectoral();
    expect(etiquetaMetodo("danish", "en")).toBe("Danés");
  });

  it("con el vocabulario de la BD: los métodos con palabras se traducen; los apellidos, no", () => {
    registrarCatalogoDeLaBd();
    expect(etiquetaMetodo("danish", "es")).toBe("Danés");
    expect(etiquetaMetodo("danish", "en")).toBe("Danish");
    expect(etiquetaMetodo("dhondt", "en")).toBe("D'Hondt");
    expect(etiquetaMetodo("hare", "en")).toBe("Hare (largest remainder)");
  });
});
