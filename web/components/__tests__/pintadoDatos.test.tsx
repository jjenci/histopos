import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@/lib/i18n/en/registro";
import { registrarCatalogo, vaciarCatalogos } from "@/lib/i18n/catalogo";
import { LocaleProvider } from "@/lib/i18n/navegacion";
import { conMarcas, indicadoresPintados, vocabularioPintado } from "@/components/panels/pintadoDatos";
import { eleccionLabel } from "@/lib/dominios/electoral/ui/SeriesElectoral";
import TablaTiempo from "@/components/panels/series/TablaTiempo";
import type { IndicadorDisponible, VocabularioDimensiones } from "@/lib/types";

vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: [], vocabulario: [] }),
}));

afterEach(() => {
  cleanup();
  vaciarCatalogos();
});

const VOCAB: VocabularioDimensiones = [
  {
    clave: "normalizacion",
    nombre: "Normalización",
    ausencia: "total",
    orden: 1,
    valores: [{ valor: "per_capita", nombre: "Por habitante", abrev: "per cápita", orden: 1 }],
  },
];

const PIB = {
  codigo: "pib",
  nombre: "Producto interior bruto",
  unidad: "millones de euros",
  variantes: [{ clave: "{}", label: "Mujeres · Total", metadata: { sexo: "Mujeres" }, niveles: [] }],
  expresiones: [
    {
      clave: "x",
      label: "Per cápita",
      dimensiones: { normalizacion: "per_capita" },
      unidad: "euros",
      niveles: [],
    },
  ],
  fuentes: [],
  cobertura: [],
} as unknown as IndicadorDisponible;

const CATALOGO_EN = {
  indicador: { nombre: { pib: "Gross domestic product" } },
  dimension: { nombre: { normalizacion: "Normalization" } },
  dimension_valor: {
    nombre: { "normalizacion/per_capita": "Per inhabitant" },
    abrev: { "normalizacion/per_capita": "per capita" },
  },
  metadato: { etiqueta: { Mujeres: "Women" } },
};

describe("el catálogo para pintar", () => {
  it("en español devuelve lo mismo que entró, sin copias", () => {
    const lista = [PIB];
    expect(indicadoresPintados(lista, VOCAB, "es")).toBe(lista);
    expect(vocabularioPintado(VOCAB, "es")).toBe(VOCAB);
  });

  it("en inglés traduce los textos y deja intacto lo que es identidad", () => {
    registrarCatalogo("en", CATALOGO_EN);
    const [ind] = indicadoresPintados([PIB], VOCAB, "en");
    expect(ind.nombre).toBe("Gross domestic product");
    expect(ind.expresiones?.[0].label).toBe("Per capita");
    expect(ind.variantes[0].label).toBe("Women · Total");
    expect(ind.codigo).toBe("pib");
    expect(ind.unidad).toBe("millones de euros");
    expect(ind.expresiones?.[0].dimensiones).toEqual({ normalizacion: "per_capita" });
    expect(ind.variantes[0].metadata).toEqual({ sexo: "Mujeres" });
    // El original no se toca.
    expect(PIB.nombre).toBe("Producto interior bruto");
  });

  it("la copia es estable hasta que llega el catálogo traducido", () => {
    const lista = [PIB];
    const antes = indicadoresPintados(lista, VOCAB, "en");
    expect(antes[0].nombre).toBe("Producto interior bruto");
    expect(indicadoresPintados(lista, VOCAB, "en")).toBe(antes);
    registrarCatalogo("en", CATALOGO_EN);
    const despues = indicadoresPintados(lista, VOCAB, "en");
    expect(despues).not.toBe(antes);
    expect(despues[0].nombre).toBe("Gross domestic product");
  });
});

describe("conMarcas", () => {
  it("resalta lo marcado y deja el resto como texto", () => {
    render(<p data-testid="frase">{conMarcas("Una **marca** aquí")}</p>);
    const frase = screen.getByTestId("frase");
    expect(frase.textContent).toBe("Una marca aquí");
    expect(frase.querySelector("strong")?.textContent).toBe("marca");
  });
});

describe("eleccionLabel", () => {
  it("conserva el texto español de siempre, también en septiembre", () => {
    expect(eleccionLabel("2023-01-15")).toBe("Ene '23");
    expect(eleccionLabel("2023-09-15")).toBe("Sep '23");
    expect(eleccionLabel("2023-12-15")).toBe("Dic '23");
  });

  it("en inglés, el mes en inglés", () => {
    expect(eleccionLabel("2023-01-15", "en")).toBe("Jan '23");
    expect(eleccionLabel("2023-12-15", "en")).toBe("Dec '23");
  });
});

describe("un panel bajo /en", () => {
  it("TablaTiempo habla inglés", () => {
    render(
      <LocaleProvider locale="en">
        <TablaTiempo
          filas={[{ sujeto: { tipo: "ubicacion", codigo: "28" }, nombre: "Madrid", color: null, valores: [1] }]}
          periodos={["2020"]}
          periodoActivoIdx={-1}
          formato={String}
          campo="GDP"
        />
      </LocaleProvider>,
    );
    expect(screen.getByText("Subject")).toBeDefined();
  });
});
