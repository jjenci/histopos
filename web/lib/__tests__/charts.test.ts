import { describe, it, expect, afterEach, vi } from "vitest";
import { createElement } from "react";
import { render, cleanup, fireEvent } from "@testing-library/react";
import LineChart, { type ChartSerie } from "@/components/charts/LineChart";
import BarChart from "@/components/charts/BarChart";
import ScatterChart, { type ScatterPoint } from "@/components/charts/ScatterChart";
import Legend from "@/components/charts/Legend";
import { trazoDe } from "@/lib/core/fuentes";
import { margenEjeX, margenEjeY, niceScale, stackSeries } from "@/components/charts/scales";
import { pearson, linregress, resumirDispersion, resumirSerie } from "@/components/charts/stats";
import { MAX_MARCAS_TECLADO, moverEnNube, moverEnRejilla } from "@/components/charts/teclado";
import { svgParaPng, svgResuelto, type LectorEstilo } from "@/components/charts/export";

// jsdom no trae ResizeObserver (lo usa `useElementSize`): uno que mide 400 px al observar,
// para que los gráficos se dibujen.
globalThis.ResizeObserver = class {
  constructor(private cb: ResizeObserverCallback) {}
  observe() {
    this.cb([{ contentRect: { width: 400, height: 260 } } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

describe("charts/niceScale", () => {
  it("produce ticks redondos que cubren el rango", () => {
    const s = niceScale(0, 92, 5);
    expect(s.min).toBe(0);
    expect(s.max).toBeGreaterThanOrEqual(92);
    expect(s.ticks[0]).toBe(0);
    expect(s.ticks[s.ticks.length - 1]).toBe(s.max);
    // pasos uniformes
    const step = s.ticks[1] - s.ticks[0];
    for (let i = 1; i < s.ticks.length; i++) {
      expect(s.ticks[i] - s.ticks[i - 1]).toBeCloseTo(step, 6);
    }
  });

  it("maneja porcentajes 0..1", () => {
    const s = niceScale(0, 1, 5);
    expect(s.ticks).toContain(0);
    expect(s.ticks).toContain(1);
  });

  it("expande un rango nulo sin romper", () => {
    const s = niceScale(5, 5, 5);
    expect(s.min).toBeLessThan(5);
    expect(s.max).toBeGreaterThan(5);
  });
});

describe("charts/márgenes de los ejes (rótulos a 11 px, §4.3)", () => {
  it("los rótulos cortos conservan los márgenes de siempre", () => {
    expect(margenEjeY(["0", "25 %", "50 %"])).toBe(52);
    expect(margenEjeX(["2019", "2020", "2021"])).toBe(42);
  });

  it("un rótulo Y largo ensancha el margen hasta que cabe", () => {
    // 10 caracteres a 11 px ≈ 66 px, más 6 de separación y 4 de aire.
    expect(margenEjeY(["0", "20.000.000", "40.000.000"])).toBe(76);
    expect(margenEjeY(["0,25"], { reserva: 18 })).toBe(54);
    expect(margenEjeY(["x".repeat(80)])).toBe(120);
  });

  it("los rótulos X girados bajan el eje lo que bajan ellos", () => {
    expect(margenEjeX(["Generales 2019"])).toBe(Math.round(12 + 14 * 11 * 0.6 * Math.SQRT1_2 + 4));
    expect(margenEjeX(["x".repeat(80)])).toBe(96);
  });
});

describe("charts/stackSeries", () => {
  const series = [
    [1, 2, 3],
    [1, 2, 1],
  ];
  it("apila en absoluto (baseline acumulado)", () => {
    const b = stackSeries(series);
    expect(b[0][0]).toEqual({ y0: 0, y1: 1 });
    expect(b[1][0]).toEqual({ y0: 1, y1: 2 });
    expect(b[1][2]).toEqual({ y0: 3, y1: 4 });
  });

  it("normaliza a 1 por columna en modo 100%", () => {
    const b = stackSeries(series, { normalize: true });
    // Columna 0: total 2 → 0.5 / 0.5
    expect(b[0][0].y1).toBeCloseTo(0.5, 6);
    expect(b[1][0].y1).toBeCloseTo(1, 6);
  });

  it("trata null como 0", () => {
    const b = stackSeries([[null, 2], [3, null]]);
    expect(b[0][0]).toEqual({ y0: 0, y1: 0 });
    expect(b[1][0]).toEqual({ y0: 0, y1: 3 });
  });
});

describe("charts/stats", () => {
  const pts = [
    { x: 1, y: 2 },
    { x: 2, y: 4 },
    { x: 3, y: 6 },
  ];
  it("pearson = 1 en relación lineal positiva perfecta", () => {
    expect(pearson(pts)).toBeCloseTo(1, 6);
  });
  it("linregress recupera la recta y = 2x", () => {
    const r = linregress(pts);
    expect(r?.m).toBeCloseTo(2, 6);
    expect(r?.b).toBeCloseTo(0, 6);
  });
  it("devuelve null sin varianza en x", () => {
    expect(linregress([{ x: 1, y: 2 }, { x: 1, y: 5 }])).toBeNull();
    expect(pearson([{ x: 1, y: 2 }])).toBeNull();
  });
});

describe("charts/trazo discontinuo (una línea por fuente)", () => {
  afterEach(cleanup);

  it("una serie con `dash` se dibuja discontinua; sin él, continua", () => {
    const { container } = render(
      createElement(LineChart, {
        xLabels: ["2020", "2021"],
        series: [
          { label: "Madrid · Eurostat", color: "#f00", values: [1, 2] },
          { label: "Madrid · INE", color: "#f00", values: [1.1, 2.1], dash: "6 3" },
        ],
        format: String,
      }),
    );
    const lineas = [...container.querySelectorAll("path[fill='none']")];
    expect(lineas.map((l) => l.getAttribute("stroke-dasharray"))).toEqual([null, "6 3"]);
  });

  it("la leyenda enseña la muestra del trazo, no un punto", () => {
    const { container } = render(
      createElement(Legend, { items: [{ label: "A", color: "#00f" }, { label: "B", color: "#00f", dash: "2 3" }] }),
    );
    expect(container.querySelectorAll("svg[data-dash]")).toHaveLength(1);
    expect(container.querySelector("svg[data-dash] line")?.getAttribute("stroke-dasharray")).toBe("2 3");
  });

  it("la primaria va continua; las demás, cada una con su trazo", () => {
    expect(trazoDe(0)).toBeUndefined();
    expect(new Set([1, 2, 3].map(trazoDe)).size).toBe(3);
  });
});

// ─── Resumen en texto (figcaption, §9.2) ──────────────────────────────────────

describe("charts/resumirSerie", () => {
  const fmt = (v: number) => `${v} u`;

  it("por serie: primero, último, máximo y mínimo con su posición; los huecos no cuentan", () => {
    const r = resumirSerie(
      ["2019", "2020", "2021", "2022"],
      [
        { label: "Madrid", values: [null, 3, 7, 5] },
        { label: "Sevilla", values: [2, null, null, null] },
        { label: "Cádiz", values: [null, null, null, null] },
      ],
      fmt,
      "Población",
    );
    expect(r).toBe(
      "Población. 3 series, de 2019 a 2022. " +
        "Madrid: 3 u en 2020 y 5 u en 2022; máximo 7 u en 2021, mínimo 3 u en 2020. " +
        "Sevilla: 2 u en 2019. " +
        "Cádiz: sin datos.",
    );
  });

  it("una sola serie, en singular y sin título", () => {
    expect(resumirSerie(["A", "B"], [{ label: "S", values: [1, 2] }], fmt)).toBe(
      "Una serie, de A a B. S: 1 u en A y 2 u en B; máximo 2 u en B, mínimo 1 u en A.",
    );
  });

  it("sin ningún dato lo dice", () => {
    expect(resumirSerie(["A"], [{ label: "S", values: [null] }], fmt, "PIB")).toBe("PIB. Sin datos.");
    expect(resumirSerie([], [], fmt)).toBe("Sin datos.");
  });

  it("la dispersión: cuántos puntos, qué se cruza y la correlación con su fuerza", () => {
    const pts = [{ x: 1, y: 2 }, { x: 2, y: 4 }, { x: 3, y: 6 }];
    expect(resumirDispersion(pts, "Renta", "Paro")).toBe(
      "3 puntos de Renta frente a Paro. Correlación r = 1,00 (fuerte).",
    );
    expect(resumirDispersion([{ x: 1, y: 1 }], "X", "Y")).toBe("Un punto de X frente a Y.");
  });
});

// ─── Teclado: una parada de Tab y flechas dentro (§9.2) ───────────────────────

describe("charts/teclado · navegación pura", () => {
  // Dos series × cuatro posiciones; la segunda no tiene dato en 0 ni en 1.
  const datos = [
    [1, 2, null, 4],
    [null, null, 3, 5],
  ];
  const hay = (s: number, x: number) => datos[s]?.[x] != null;
  const mover = (s: number, x: number, tecla: string) => moverEnRejilla(hay, 2, 4, { s, x }, tecla);

  it("← → recorren la serie saltando los huecos; contra el borde no se mueve", () => {
    expect(mover(0, 1, "ArrowRight")).toEqual({ s: 0, x: 3 });
    expect(mover(0, 3, "ArrowLeft")).toEqual({ s: 0, x: 1 });
    const borde = { s: 0, x: 0 };
    expect(moverEnRejilla(hay, 2, 4, borde, "ArrowLeft")).toBe(borde);
  });

  it("↑ ↓ cambian de serie: en la misma posición si hay dato y, si no, en la más cercana", () => {
    expect(mover(0, 3, "ArrowDown")).toEqual({ s: 1, x: 3 });
    expect(mover(0, 0, "ArrowDown")).toEqual({ s: 1, x: 2 });
    expect(mover(1, 2, "ArrowUp")).toEqual({ s: 0, x: 1 }); // a igual distancia, la anterior
    expect(mover(1, 2, "ArrowDown")).toEqual({ s: 1, x: 2 });
  });

  it("Inicio y Fin van a los extremos de la serie; otra tecla no es suya", () => {
    expect(mover(1, 3, "Home")).toEqual({ s: 1, x: 2 });
    expect(mover(0, 0, "End")).toEqual({ s: 0, x: 3 });
    expect(mover(0, 0, "a")).toBeNull();
    expect(mover(0, 0, "Tab")).toBeNull();
  });

  it("en la nube, ← → siguen el eje X y ↑ ↓ el eje Y", () => {
    const xs = [3, 1, 2];
    const ys = [10, 30, 20];
    expect(moverEnNube(xs, ys, 1, "ArrowRight")).toBe(2);
    expect(moverEnNube(xs, ys, 2, "ArrowRight")).toBe(0);
    expect(moverEnNube(xs, ys, 0, "ArrowRight")).toBe(0);
    expect(moverEnNube(xs, ys, 0, "ArrowUp")).toBe(2);
    expect(moverEnNube(xs, ys, 2, "ArrowDown")).toBe(0);
    expect(moverEnNube(xs, ys, 0, "Home")).toBe(1);
    expect(moverEnNube(xs, ys, 1, "End")).toBe(0);
    expect(moverEnNube(xs, ys, 1, "Enter")).toBeNull();
  });
});

describe("charts/gráficos · figure, figcaption y teclado", () => {
  afterEach(cleanup);

  const SERIES: ChartSerie[] = [
    { label: "Madrid", color: "#2a78d6", values: [1, 2, null, 4] },
    { label: "Sevilla", color: "#d4561f", values: [null, 3, 3, 5] },
  ];
  const X = ["2019", "2020", "2021", "2022"];
  const paradas = (c: HTMLElement) => [...c.querySelectorAll('[data-marca][tabindex="0"]')];

  it("la línea es una figure con su resumen en la figcaption y sin trazos blancos", () => {
    const { container } = render(createElement(LineChart, { xLabels: X, series: SERIES, format: String, titulo: "Paro" }));
    const fig = container.querySelector("figure");
    expect(fig).not.toBeNull();
    expect(fig?.querySelector("figcaption")?.textContent).toMatch(/^Paro\. 2 series, de 2019 a 2022\. Madrid: 1 en 2019/);
    expect(container.querySelector('[stroke="white"]')).toBeNull();
  });

  it("una sola marca en el orden de Tab; las flechas la mueven y Enter la elige", () => {
    const onPointClick = vi.fn();
    const { container } = render(
      createElement(LineChart, { xLabels: X, series: SERIES, format: String, highlightX: 1, onPointClick }),
    );
    const marcas = container.querySelectorAll("[data-marca]");
    expect(marcas).toHaveLength(6); // las marcas con dato
    expect(paradas(container).map((m) => m.getAttribute("data-marca"))).toEqual(["0:1"]);
    const parada = paradas(container)[0];
    expect(parada.getAttribute("role")).toBe("button");
    expect(parada.getAttribute("aria-label")).toBe("Madrid, 2020: 2");
    // La ayuda del teclado: una descripción oculta, no una parada más.
    const ayuda = container.querySelector(`[id="${parada.getAttribute("aria-describedby")}"]`);
    expect(ayuda?.textContent).toMatch(/^Flechas izquierda y derecha.*Intro: seleccionarlo\.$/);

    fireEvent.keyDown(parada, { key: "ArrowRight" });
    expect(paradas(container).map((m) => m.getAttribute("data-marca"))).toEqual(["0:3"]); // salta el hueco
    fireEvent.keyDown(paradas(container)[0], { key: "ArrowDown" });
    expect(paradas(container).map((m) => m.getAttribute("data-marca"))).toEqual(["1:3"]);
    fireEvent.keyDown(paradas(container)[0], { key: "Enter" });
    expect(onPointClick).toHaveBeenCalledWith(3);
  });

  it("con el foco en una marca se pinta el punto con anillo surface-1 y el anillo de foco", () => {
    const { container } = render(createElement(LineChart, { xLabels: X, series: SERIES, format: String }));
    fireEvent.focus(paradas(container)[0]);
    const anillos = [...container.querySelectorAll("circle")].map((c) => c.getAttribute("style") ?? "");
    expect(anillos.some((st) => st.includes("var(--surface-1)"))).toBe(true);
    expect(anillos.some((st) => st.includes("var(--focus)"))).toBe(true);
  });

  it(`con más de ${MAX_MARCAS_TECLADO} marcas no hay paradas: queda el resumen`, () => {
    const larga = Array.from({ length: MAX_MARCAS_TECLADO + 1 }, (_, i) => i);
    const { container } = render(
      createElement(LineChart, {
        xLabels: larga.map(String),
        series: [{ label: "S", color: "#000", values: larga }],
        format: String,
      }),
    );
    expect(container.querySelector("[data-marca]")).toBeNull();
    expect(container.querySelector("[tabindex]")).toBeNull();
    expect(container.querySelector("figcaption")?.textContent).toMatch(/^Una serie/);
  });

  it("las barras: figure, una parada y flechas", () => {
    const { container } = render(createElement(BarChart, { xLabels: X, series: SERIES, format: String }));
    expect(container.querySelector("figure > figcaption")).not.toBeNull();
    expect(paradas(container).map((m) => m.getAttribute("data-marca"))).toEqual(["0:3"]);
    expect(paradas(container)[0].tagName.toLowerCase()).toBe("rect");
    fireEvent.keyDown(paradas(container)[0], { key: "Home" });
    expect(paradas(container).map((m) => m.getAttribute("data-marca"))).toEqual(["0:0"]);
  });

  it("la dispersión: resumen con la correlación, puntos con anillo surface-1 y flechas por eje", () => {
    const puntos: ScatterPoint[] = [
      { codigo: "a", nombre: "A", x: 3, y: 30, color: "#2a78d6" },
      { codigo: "b", nombre: "B", x: 1, y: 10, color: "#2a78d6" },
      { codigo: "c", nombre: "C", x: 2, y: 20, color: "#2a78d6" },
    ];
    const onSelect = vi.fn();
    const { container } = render(
      createElement(ScatterChart, { points: puntos, xLabel: "X", yLabel: "Y", formatX: String, formatY: String, onSelect }),
    );
    expect(container.querySelector("figcaption")?.textContent).toBe("3 puntos de X frente a Y. Correlación r = 1,00 (fuerte).");
    const circulos = [...container.querySelectorAll("circle[data-marca]")];
    expect(circulos.every((c) => (c.getAttribute("style") ?? "").includes("var(--surface-1)"))).toBe(true);
    expect(circulos.every((c) => c.getAttribute("r") === "4")).toBe(true);
    // La parada empieza en el de menor X (B) y → va al siguiente en X (C).
    expect(paradas(container).map((m) => m.getAttribute("aria-label"))).toEqual(["B: X 1, Y 10"]);
    fireEvent.keyDown(paradas(container)[0], { key: "ArrowRight" });
    expect(paradas(container).map((m) => m.getAttribute("aria-label"))).toEqual(["C: X 2, Y 20"]);
    fireEvent.keyDown(paradas(container)[0], { key: " " });
    expect(onSelect).toHaveBeenCalledWith("c");
  });
});

// ─── PNG: los colores del tema se resuelven antes de serializar ───────────────

describe("charts/export · PNG con el tema", () => {
  const NS = "http://www.w3.org/2000/svg";
  function svgDePrueba() {
    const svg = document.createElementNS(NS, "svg") as SVGSVGElement;
    svg.setAttribute("viewBox", "0 0 100 50");
    const texto = document.createElementNS(NS, "text");
    texto.setAttribute("class", "fill-current text-fg-subtle text-2xs");
    texto.textContent = "12";
    const linea = document.createElementNS(NS, "line");
    linea.setAttribute("class", "text-border");
    linea.setAttribute("stroke", "currentColor");
    const punto = document.createElementNS(NS, "circle");
    punto.setAttribute("style", "stroke: var(--surface-1)");
    svg.append(texto, linea, punto);
    return { svg, texto, linea, punto };
  }

  it("currentColor, las clases y las variables pasan a colores computados en la copia", () => {
    const { svg, texto, linea, punto } = svgDePrueba();
    const estilos = new Map<Element, Record<string, string>>([
      [texto, { color: "rgb(99, 108, 122)", fill: "currentcolor", "font-size": "11px" }],
      [linea, { color: "rgb(228, 231, 236)", stroke: "" }],
      [punto, { color: "rgb(0, 0, 0)", stroke: "rgb(255, 255, 255)" }],
    ]);
    const leer: LectorEstilo = (el) => ({ getPropertyValue: (p: string) => estilos.get(el)?.[p] ?? "" });
    const copia = svgResuelto(svg, leer);
    const [t2, l2, p2] = [...copia.children] as SVGElement[];
    expect(t2.style.getPropertyValue("fill")).toBe("rgb(99, 108, 122)");
    expect(t2.style.getPropertyValue("font-size")).toBe("11px");
    expect(t2.getAttribute("class")).toBeNull();
    // Sin estilo que lo resuelva, el atributo `currentColor` toma el color del elemento.
    expect(l2.getAttribute("stroke")).toBe("rgb(228, 231, 236)");
    expect(p2.style.getPropertyValue("stroke")).toBe("rgb(255, 255, 255)");
    // El original no se toca.
    expect(texto.getAttribute("class")).toBe("fill-current text-fg-subtle text-2xs");
    expect(linea.getAttribute("stroke")).toBe("currentColor");
  });

  it("el fondo es --surface-1 del tema activo y el SVG serializado no lleva currentColor ni clases", () => {
    const { svg, texto, linea } = svgDePrueba();
    const leer: LectorEstilo = (el) => ({
      getPropertyValue: (p: string) =>
        p === "color" && (el === texto || el === linea) ? "rgb(1, 2, 3)" : p === "fill" && el === texto ? "currentcolor" : "",
    });
    const claro = svgParaPng(svg, undefined, leer);
    expect(claro.fondo).toBe("#ffffff");
    expect(claro.xml).not.toMatch(/currentColor|class=/i);
    expect(claro.xml).toContain("rgb(1, 2, 3)");
    document.documentElement.classList.add("dark");
    try {
      expect(svgParaPng(svg, undefined, leer).fondo).toBe("#14171c");
    } finally {
      document.documentElement.classList.remove("dark");
    }
  });
});
