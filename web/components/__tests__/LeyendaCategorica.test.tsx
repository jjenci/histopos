import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import LeyendaCategorica from "@/components/map/LeyendaCategorica";
import type { LeyendaCategorica as Datos } from "@/lib/core/categoria";
import { t } from "@/lib/i18n";

afterEach(cleanup);

// Una medida categórica sintética (fase 6, H5): la leyenda es presentacional; los recuentos los
// hace `leyendaCategorica` (probada en `lib/__tests__/categoriaNucleo.test.ts`).
const entrada = (valor: string, n: number) => ({
  valor, rotulo: valor.toUpperCase(), etiqueta: `Categoría ${valor}`, color: "#123456", n, heredadas: 0,
});
const DATOS: Datos = {
  entradas: [entrada("a", 5), entrada("b", 2)],
  sinCategoria: 1,
  sinDato: 4,
  heredadas: 3,
};

describe("LeyendaCategorica", () => {
  it("categorías con color y recuento, sin categoría, sin datos y heredado", () => {
    render(<LeyendaCategorica titulo="Categoría sintética" datos={DATOS} />);
    const l = screen.getByTestId("leyenda-categorica");
    expect(l.textContent).toContain("Categoría sintética");
    expect(l.textContent).toContain("A5");
    expect(l.textContent).toContain("B2");
    expect(l.querySelector('[title="Categoría a"]')).not.toBeNull();
    expect(l.textContent).toContain(t("leyenda.categorica.sinCategoria"));
    expect(l.textContent).toContain(t("leyenda.categorica.sinDato"));
    expect(screen.getByTestId("leyenda-categorica-heredado").textContent).toContain(t("leyenda.categorica.heredado"));
  });

  it("más de ocho categorías se resumen; sin heredadas no hay fila de heredado", () => {
    const muchas: Datos = {
      entradas: Array.from({ length: 10 }, (_, i) => entrada(`c${i}`, 10 - i)),
      sinCategoria: 0,
      sinDato: 0,
      heredadas: 0,
    };
    render(<LeyendaCategorica titulo="X" datos={muchas} />);
    expect(screen.getByTestId("leyenda-categorica").textContent).toContain(
      t("leyenda.categorica.masCategorias", { count: 2 }),
    );
    expect(screen.queryByTestId("leyenda-categorica-heredado")).toBeNull();
  });
});
