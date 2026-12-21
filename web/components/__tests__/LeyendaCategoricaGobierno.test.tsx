// La leyenda de la lente Gobierno (fase 6, H7: reescrito desde `LeyendaGobierno.test.tsx`, que se fue con
// su componente). Es la leyenda CATEGÓRICA del núcleo con los textos, la atribución y el «cargando» que
// declara la lente (`LENTE_GOBIERNO.deUnidades`): lo que se lee tiene que ser lo de siempre.
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import LeyendaCategorica from "@/components/map/LeyendaCategorica";
import type { LeyendaCategorica as Datos } from "@/lib/core/categoria";
import { LENTE_GOBIERNO } from "@/lib/dominios/historico/descriptoresLente";
import { t } from "@/lib/i18n";

afterEach(cleanup);

const TEXTOS = LENTE_GOBIERNO.deUnidades!.leyenda;
const entrada = (valor: string, rotulo: string, etiqueta: string, color: string, n: number) =>
  ({ valor, rotulo, etiqueta, color, n, heredadas: 0 });
const DATOS: Datos = {
  entradas: [
    entrada("pp", "PP", "Partido Popular", "#1F8FE2", 11),
    entrada("psoe", "PSOE", "Partido Socialista Obrero Español", "#E30613", 5),
  ],
  sinCategoria: 1,
  sinDato: 2,
  heredadas: 3,
};

const montar = (datos: Datos, o: { atribucion?: string[]; cargando?: boolean } = {}) =>
  render(
    <LeyendaCategorica
      titulo={t(TEXTOS.titulo)}
      datos={datos}
      textos={TEXTOS}
      atribucion={o.atribucion ?? ["Wikidata (CC0)"]}
      cargando={o.cargando ?? false}
    />,
  );

describe("la leyenda de la lente Gobierno", () => {
  it("partidos con recuento, sin partido, sin datos, heredado y atribución", () => {
    montar(DATOS);
    const l = screen.getByTestId("leyenda-categorica");
    expect(l.textContent).toContain("Partido del gobernante");
    expect(l.textContent).toContain("PP");
    expect(l.textContent).toContain("11");
    expect(l.textContent).toContain("PSOE");
    expect(l.textContent).toContain("Sin partido conocido");
    expect(l.textContent).toContain("Sin datos");
    expect(screen.getByTestId("leyenda-categorica-atribucion").textContent).toBe("Fuente: Wikidata (CC0)");
  });

  it("heredado: tinte y contorno discontinuo, explicado en texto y con su recuento; sin puntos", () => {
    montar(DATOS);
    const fila = screen.getByTestId("leyenda-categorica-heredado");
    expect(fila.textContent).toContain(t("leyenda.gobierno.heredado"));
    expect(fila.textContent).toContain("gobierno de la unidad superior");
    expect(fila.textContent).toContain("3");
    const muestra = fila.querySelector("svg rect")!;
    expect(muestra.getAttribute("stroke-dasharray")).toBe("4 2");
    expect(muestra.getAttribute("fill")).toBe("currentColor");
    expect(Number(muestra.getAttribute("fill-opacity"))).toBeLessThan(1);
    expect(fila.querySelectorAll("svg circle")).toHaveLength(0);
  });

  it("sin heredados no hay fila de heredado; sin nada, lo dice (y mientras llega, que carga)", () => {
    montar({ ...DATOS, entradas: [], sinCategoria: 0, heredadas: 0 }, { atribucion: [] });
    const l = screen.getByTestId("leyenda-categorica");
    expect(screen.queryByTestId("leyenda-categorica-heredado")).toBeNull();
    expect(l.textContent).toContain("Sin gobiernos conocidos");
    expect(screen.queryByTestId("leyenda-categorica-atribucion")).toBeNull();
    cleanup();
    montar({ ...DATOS, entradas: [], sinCategoria: 0, heredadas: 0 }, { cargando: true });
    expect(screen.getByTestId("leyenda-categorica").textContent).toContain(t("leyenda.gobierno.cargando"));
  });

  it("más partidos de los que caben: el resto, con plural", () => {
    const entradas = Array.from({ length: 10 }, (_, i) => entrada(`p${i}`, `P${i}`, `P${i}`, "#123456", 10 - i));
    montar({ ...DATOS, entradas });
    expect(screen.getByTestId("leyenda-categorica").textContent).toContain("y 2 partidos más");
    cleanup();
    montar({ ...DATOS, entradas: entradas.slice(0, 9) });
    expect(screen.getByTestId("leyenda-categorica").textContent).toContain("y 1 partido más");
  });

  it("sin los textos de una lente, los de la leyenda categórica de siempre, sin atribución", () => {
    render(<LeyendaCategorica titulo="X" datos={DATOS} atribucion={["Wikidata (CC0)"]} />);
    expect(screen.getByTestId("leyenda-categorica").textContent).toContain(t("leyenda.categorica.sinCategoria"));
    expect(screen.queryByTestId("leyenda-categorica-atribucion")).toBeNull();
  });
});
