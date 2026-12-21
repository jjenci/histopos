import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import SelectorExpresion from "@/components/panels/SelectorExpresion";
import type { Dimensiones } from "@/lib/core/claveIndicador";
import { PIB, POBLACION, VOCABULARIO } from "@/lib/__tests__/_catalogoPibPoblacion";

// El selector por ejes del Gestor de datos («filas») y del MetricPicker («inline»).
// Las reglas de qué opción lleva a qué expresión están probadas en
// `lib/__tests__/facetasExpresion.test.ts`; aquí, que se pintan y se emiten bien.

afterEach(cleanup);

function montar(props: {
  dimensiones?: Dimensiones | null;
  nivel?: string | null;
  modo?: "filas" | "inline";
  indicador?: typeof PIB;
}) {
  const onChange = vi.fn<(d: Dimensiones | null) => void>();
  const r = render(
    <SelectorExpresion
      indicador={props.indicador ?? PIB}
      vocabulario={VOCABULARIO}
      dimensiones={props.dimensiones ?? null}
      nivel={props.nivel ?? null}
      modo={props.modo ?? "filas"}
      onChange={onChange}
    />,
  );
  return { onChange, ...r };
}

const PIB_PPA = { normalizacion: "total", conversion: "ppa", precios: "corrientes", moneda: "int$" };

describe("SelectorExpresion — modo filas (Gestor)", () => {
  it("una fila por eje, con su etiqueta, y el rótulo de la expresión que se sirve", () => {
    montar({});
    expect((screen.getByLabelText("Conversión") as HTMLSelectElement).value).toBe("mercado");
    expect(screen.getByLabelText("Año base")).toBeTruthy();
    expect(screen.getByLabelText("Referencia territorial")).toBeTruthy();
    expect(screen.getByText(/Automática: Total · tipo de cambio de mercado · precios corrientes · US\$ — M US\$/))
      .toBeTruthy();
  });

  it("elegir un valor emite las dimensiones exactas de una expresión del catálogo", () => {
    const { onChange } = montar({});
    fireEvent.change(screen.getByLabelText("Conversión"), { target: { value: "ppa" } });
    expect(onChange).toHaveBeenCalledWith(PIB_PPA);
  });

  it("con una expresión elegida, el rótulo ofrece volver a la automática", () => {
    const { onChange } = montar({ dimensiones: PIB_PPA });
    expect(screen.getByText(/= Total · PPA · precios corrientes · int\$/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "automática" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("lo que no se publica en el nivel activo sale deshabilitado y dice por qué", () => {
    montar({ nivel: "ccaa", dimensiones: { normalizacion: "total", conversion: "ninguna", precios: "corrientes", moneda: "EUR" } });
    const ppa = Array.from((screen.getByLabelText("Conversión") as HTMLSelectElement).options).find((o) => o.value === "ppa")!;
    expect(ppa.disabled).toBe(true);
    expect(ppa.textContent).toBe("Paridad de poder adquisitivo — no se publica a nivel «ccaa»");
  });

  it("unas dimensiones que ya no existen avisan y permiten volver a la automática", () => {
    const { onChange } = montar({ dimensiones: { normalizacion: "total", moneda: "JPY" } });
    expect(screen.getByRole("status").textContent).toMatch(/ya no está en el catálogo/);
    // Con su icono: el aviso no va solo en color (§4.1).
    expect(screen.getByRole("status").querySelector("svg")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Volver a automática" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("con una sola expresión no pinta nada", () => {
    const { container } = montar({ indicador: { ...POBLACION, expresiones: POBLACION.expresiones.slice(0, 1) } });
    expect(container.innerHTML).toBe("");
  });
});

describe("SelectorExpresion — con una fuente elegida", () => {
  it("lo que la fuente no publica lleva su nota en la opción y sigue habilitado", () => {
    const madd = POBLACION.expresiones.filter((e) => e.dimensiones.metodo === "estimacion_historica").map((e) => e.clave);
    render(
      <SelectorExpresion
        indicador={POBLACION}
        vocabulario={VOCABULARIO}
        dimensiones={{ normalizacion: "total", metodo: "estimacion_historica" }}
        nivel="pais"
        publicadas={new Set(madd)}
        nombreFuente="Maddison Project Database"
        modo="filas"
        onChange={vi.fn()}
      />,
    );
    const metodo = screen.getByLabelText("Método") as HTMLSelectElement;
    const aSecas = Array.from(metodo.options).find((o) => o.value !== "estimacion_historica")!;
    expect(aSecas.disabled).toBe(false);
    expect(aSecas.textContent).toMatch(/— no la publica «Maddison Project Database»$/);
  });
});

describe("SelectorExpresion — modo inline (MetricPicker)", () => {
  it("los desplegables llevan el nombre del eje en el título", () => {
    montar({ modo: "inline", indicador: POBLACION });
    const metodo = screen.getByTitle("Método") as HTMLSelectElement;
    expect(Array.from(metodo.options).map((o) => o.textContent)).toEqual(["estadística oficial", "Estimación histórica"]);
  });

  it("«×» solo aparece con una expresión elegida y emite null", () => {
    montar({ modo: "inline" });
    expect(screen.queryByLabelText("Expresión por defecto")).toBeNull();
    cleanup();
    const { onChange } = montar({ modo: "inline", dimensiones: PIB_PPA });
    fireEvent.click(screen.getByLabelText("Expresión por defecto"));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("la automática va en texto tenue y la elegida en el de siempre, sin clases que choquen", () => {
    montar({ modo: "inline" });
    const auto = screen.getByTitle("Conversión");
    expect(auto.className).toContain("text-fg-subtle");
    expect(auto.className).not.toMatch(/\btext-fg(?!-)/);
    cleanup();
    montar({ modo: "inline", dimensiones: PIB_PPA });
    const elegida = screen.getByTitle("Conversión");
    expect(elegida.className).toMatch(/\btext-fg(?!-)/);
    expect(elegida.className).not.toContain("text-fg-subtle");
  });
});
