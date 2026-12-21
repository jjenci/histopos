import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import MetricPicker from "@/components/panels/MetricPicker";
import type { MetricExpr } from "@/lib/core/expr";
import { VOCABULARIO } from "@/lib/__tests__/_catalogoPibPoblacion";

// El picker de indicador ofrece DOS ejes, los mismos que el Gestor de datos para el
// mapa: la expresión (el «tipo de PIB»: per cápita, PPA, moneda…), un desplegable
// por dimensión, y la variante (sexo, saldo…). Estas pruebas fijan que ambos se
// ofrecen, que al elegir uno no se pierde el otro y que cambiar de indicador los
// descarta.

const PIB_TOTAL = { normalizacion: "total", conversion: "mercado", precios: "corrientes", moneda: "USD" };
const PIB_PC_PPA = { normalizacion: "per_capita", conversion: "ppa", precios: "corrientes", moneda: "int$" };
const PIB_REAL = { normalizacion: "total", conversion: "ppa", precios: "constantes", anyo_base: "2011", moneda: "int$" };
const clave = (d: Record<string, string>) => JSON.stringify(d, Object.keys(d).sort());

const INDICADORES = [
  {
    codigo: "pib",
    nombre: "PIB",
    unidad: null,
    variantes: [],
    expresiones: [
      { clave: clave(PIB_TOTAL), label: "Total · tipo de cambio de mercado · precios corrientes · US$", dimensiones: PIB_TOTAL, unidad: "US$", niveles: [] },
      { clave: clave(PIB_PC_PPA), label: "Per cápita · PPA · precios corrientes · int$", dimensiones: PIB_PC_PPA, unidad: "int$", niveles: [] },
      { clave: clave(PIB_REAL), label: "Total · PPA · precios constantes · base 2011 · int$", dimensiones: PIB_REAL, unidad: "int$", niveles: [] },
    ],
    fuentes: [],
  },
  {
    codigo: "poblacion",
    nombre: "Población",
    unidad: null,
    variantes: [
      { clave: clave({ Sexo: "Total" }), label: "Total", metadata: { Sexo: "Total" }, niveles: [] },
      { clave: clave({ Sexo: "Mujeres" }), label: "Mujeres", metadata: { Sexo: "Mujeres" }, niveles: [] },
    ],
    expresiones: [
      { clave: clave({ normalizacion: "total" }), label: "Total", dimensiones: { normalizacion: "total" }, unidad: "personas", niveles: [] },
      { clave: clave({ normalizacion: "por_km2" }), label: "Por km²", dimensiones: { normalizacion: "por_km2" }, unidad: "hab/km²", niveles: [] },
    ],
    fuentes: [],
  },
];

vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: INDICADORES, vocabulario: VOCABULARIO, loading: false }),
}));
vi.mock("@/lib/dominios/electoral/useElecciones", () => ({ useElecciones: () => ({ elecciones: [] }) }));

afterEach(cleanup);

function montar(metric: MetricExpr) {
  const onChange = vi.fn<(m: MetricExpr) => void>();
  render(<MetricPicker metric={metric} onChange={onChange} kinds={["indicador", "participacion"]} />);
  return onChange;
}

const eje = (nombre: string) => screen.getByTitle(nombre) as HTMLSelectElement;
const selectVariante = () => screen.getByTitle("Variante del indicador") as HTMLSelectElement;

describe("MetricPicker — tipo de PIB (expresión) junto a la variante", () => {
  it("ofrece un desplegable por eje, con los nombres del vocabulario", () => {
    montar({ kind: "indicador", codigo: "pib" });
    expect(Array.from(eje("Normalización").options).map((o) => o.textContent)).toEqual(["Total", "Per cápita"]);
    expect(Array.from(eje("Año base").options).map((o) => o.textContent)).toEqual(["sin año base", "2011"]);
    for (const nombre of ["Conversión", "Precios", "Moneda"]) expect(eje(nombre)).toBeTruthy();
    // El PIB no tiene variantes: ese selector no aparece.
    expect(screen.queryByTitle("Variante del indicador")).toBeNull();
    // En automática no hay nada que quitar.
    expect(screen.queryByLabelText("Expresión por defecto")).toBeNull();
  });

  it("elegir un valor emite las dimensiones exactas de la expresión más cercana", () => {
    const onChange = montar({ kind: "indicador", codigo: "pib" });
    fireEvent.change(eje("Normalización"), { target: { value: "per_capita" } });
    expect(onChange).toHaveBeenCalledWith({ kind: "indicador", codigo: "pib", dimensiones: PIB_PC_PPA });
  });

  it("la expresión elegida se ve seleccionada y «×» vuelve a la de defecto", () => {
    const onChange = montar({ kind: "indicador", codigo: "pib", dimensiones: PIB_PC_PPA });
    expect(eje("Normalización").value).toBe("per_capita");
    expect(eje("Conversión").value).toBe("ppa");
    fireEvent.click(screen.getByLabelText("Expresión por defecto"));
    const emitida = onChange.mock.calls[0][0] as { dimensiones?: unknown };
    expect(emitida.dimensiones).toBeUndefined();
  });

  it("variante y expresión son independientes: tocar una conserva la otra", () => {
    const onChange = montar({
      kind: "indicador",
      codigo: "poblacion",
      variante: { Sexo: "Mujeres" },
      dimensiones: { normalizacion: "por_km2" },
    });
    fireEvent.change(selectVariante(), { target: { value: clave({ Sexo: "Total" }) } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ codigo: "poblacion", variante: { Sexo: "Total" }, dimensiones: { normalizacion: "por_km2" } }),
    );
    fireEvent.change(eje("Normalización"), { target: { value: "total" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ codigo: "poblacion", variante: { Sexo: "Mujeres" }, dimensiones: { normalizacion: "total" } }),
    );
  });

  it("conserva periodo y fuente de la métrica al cambiar de expresión", () => {
    const onChange = montar({ kind: "indicador", codigo: "pib", periodo: "2020", fuente: "wdi" });
    fireEvent.change(eje("Precios"), { target: { value: "constantes" } });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ codigo: "pib", periodo: "2020", fuente: "wdi", dimensiones: PIB_REAL }),
    );
  });

  it("cambiar de indicador descarta variante y expresión", () => {
    const onChange = montar({ kind: "indicador", codigo: "pib", dimensiones: PIB_PC_PPA });
    fireEvent.change(screen.getByTitle("Indicador"), { target: { value: "poblacion" } });
    expect(onChange).toHaveBeenCalledWith({ kind: "indicador", codigo: "poblacion" });
  });
});

describe("MetricPicker — tokens (PR 27)", () => {
  /** Las clases de borde de un elemento. */
  const bordes = (el: HTMLElement) => el.className.split(/\s+/).filter((c) => /^border-(?:control|warning)$/.test(c));

  it("lo que falta por elegir lleva el borde de aviso, y solo ese; lo elegido, el de control", () => {
    montar({ kind: "indicador", codigo: "" });
    expect(bordes(screen.getByTitle("Indicador"))).toEqual(["border-warning"]);
    cleanup();
    montar({ kind: "indicador", codigo: "pib" });
    expect(bordes(screen.getByTitle("Indicador"))).toEqual(["border-control"]);
  });

  it("la elección de referencia que falta, también", () => {
    render(<MetricPicker metric={{ kind: "delta_participacion", periodo: "" }} onChange={vi.fn()} />);
    expect(bordes(screen.getByTitle("Elección de referencia"))).toEqual(["border-warning"]);
  });
});

describe("MetricPicker — agruparPorDominio", () => {
  it("las del núcleo («Indicador…») sueltas arriba y las de cada dominio bajo su nombre", () => {
    const { container } = render(
      <MetricPicker
        metric={{ kind: "participacion" }}
        onChange={() => {}}
        kinds={["participacion", "censo", "ganador", "indicador"]}
        agruparPorDominio
      />,
    );
    const grupo = container.querySelector('optgroup[label="Elecciones"]')!;
    expect(Array.from(grupo.querySelectorAll("option")).map((o) => o.value)).toEqual(["participacion", "censo", "ganador"]);
    const indicador = container.querySelector('option[value="indicador"]')!;
    expect(indicador.parentElement?.tagName).toBe("SELECT");
    // Ya no hay un grupo «Indicadores electorales» escrito a mano.
    expect(container.querySelectorAll("optgroup")).toHaveLength(1);
  });

  it("sin medidas de ningún dominio no hay grupos: mirando un indicador no asoma nada electoral", () => {
    const { container } = render(
      <MetricPicker metric={{ kind: "indicador", codigo: "pib" }} onChange={() => {}} kinds={["indicador"]} agruparPorDominio />,
    );
    expect(container.querySelector("optgroup")).toBeNull();
    expect(Array.from(container.querySelectorAll("option")).map((o) => o.value)).not.toContain("participacion");
  });

  it("sin el prop, la lista queda plana", () => {
    const { container } = render(
      <MetricPicker metric={{ kind: "participacion" }} onChange={() => {}} kinds={["participacion", "indicador"]} />,
    );
    expect(container.querySelector("optgroup")).toBeNull();
  });
});

// Sin métrica base previa (el selector enseña una fórmula), elegir un kind da ESE kind con sus
// parámetros por defecto: antes la reserva era la participación (UI-12), y de ella heredaba.
describe("MetricPicker — sin reserva electoral", () => {
  const FORMULA = { kind: "formula", formula: { id: "f1", nombre: "", raiz: { tipo: "dato", codigo: "pib" } } } as MetricExpr;
  const elegir = (kind: string, kinds: string[]) => {
    const onChange = vi.fn<(m: MetricExpr) => void>();
    const { container } = render(
      <MetricPicker metric={FORMULA} onChange={onChange} kinds={kinds as never} />,
    );
    fireEvent.change(container.querySelector("select")!, { target: { value: kind } });
    return onChange;
  };

  it("desde una fórmula, el indicador nace como «Indicador…» del núcleo, no de una participación", () => {
    expect(elegir("indicador", ["indicador"])).toHaveBeenCalledWith({ kind: "indicador", codigo: expect.any(String) });
  });

  it("desde una fórmula, el % de un partido nace con su sigla por defecto", () => {
    const onChange = elegir("pct_votos", ["indicador", "pct_votos"]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toMatchObject({ kind: "pct_votos" });
  });
});

// Los editores de los parámetros de una medida de dominio los registra su dominio
// (`InterfazDominio.editoresParametro`); el picker no sabe de siglas ni elecciones (UI-13).
describe("MetricPicker — editores de parámetro registrados", () => {
  it("la sigla del % de votos la edita el editor electoral, y lo que se escribe va a la medida", () => {
    const onChange = vi.fn<(m: MetricExpr) => void>();
    render(<MetricPicker metric={{ kind: "pct_votos", sigla: "PP" }} onChange={onChange} />);
    const sigla = screen.getByPlaceholderText("sigla") as HTMLInputElement;
    expect(sigla.value).toBe("PP");
    fireEvent.change(sigla, { target: { value: "psoe" } });
    expect(onChange).toHaveBeenCalledWith({ kind: "pct_votos", sigla: "PSOE" });
  });

  it("un indicador no lleva editor de dominio: solo el suyo", () => {
    render(<MetricPicker metric={{ kind: "indicador", codigo: "pib" }} onChange={vi.fn()} />);
    expect(screen.queryByPlaceholderText("sigla")).toBeNull();
    expect(screen.queryByTitle("Elección de referencia")).toBeNull();
  });
});
