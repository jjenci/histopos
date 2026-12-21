import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import type { Eleccion } from "@/lib/types";
import type { ResolucionFuente } from "@/lib/core/resolucionFuente";
import { construirEje, lecturaDeMarcas, type CoberturaFuente, type MarcaTiempo } from "@/lib/core/ejeTiempo";
import { marcasTiempoElectoral } from "@/lib/dominios/electoral/tiempo";
import { textoAvisoPeriodo } from "@/lib/core/avisoPeriodo";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { t } from "@/lib/i18n";
import { ocultoA } from "./anchoSimulado";

// La línea temporal única: un eje de años continuo, con las fuentes y las elecciones
// como marcas. El eje montado (`useEjeTiempo`) se sustituye por uno construido con el
// núcleo real y, mirando una elección, con las marcas y el cursor del dominio electoral
// (`Dominio.marcasTiempo`, fase 4 D10), para probar lo que el componente PINTA sin red ni
// store. `modo` es solo de la prueba: qué se mira (un dato o una elección).

const ELECCIONES: Eleccion[] = [
  { id: "g2016", tipo: "generales", fecha: "2016-06-26", denominacion: "Generales 2016",
    jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1 },
  { id: "g2019a", tipo: "generales", fecha: "2019-04-28", denominacion: "Generales abril 2019",
    jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1 },
  { id: "g2019n", tipo: "generales", fecha: "2019-11-10", denominacion: "Generales noviembre 2019",
    jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1 },
  { id: "g2023", tipo: "generales", fecha: "2023-07-23", denominacion: "Generales 2023",
    jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1 },
];

const COBERTURA: CoberturaFuente[] = [
  { sourceId: "fm_v", dataset: "imf_fm", estado: "vigente", rangos: [[2018, 2026]], orden: 0 },
  { sourceId: "fpp_v", dataset: "imf_fpp", estado: "vigente", rangos: [[2005, 2020]], orden: 1 },
];

const irAAnio = vi.fn();
const irAMarca = vi.fn();
const SENADO_10N: Eleccion = { id: "senado-2019-11-10", tipo: "senado", fecha: "2019-11-10",
  denominacion: "Senado 10N 2019", jurisdiccion_id: "ES-SE", pais: "ES", vueltas: 1 };

let montado: Record<string, unknown>;
/** Las marcas y el cursor del dominio electoral del último `montar`. */
let electoral: ReturnType<typeof marcasTiempoElectoral>;
function montar(opts: {
  modo: "elecciones" | "periodos";
  anio: number;
  cobertura?: CoberturaFuente[];
  eleccionId?: string;
  resolucion?: ResolucionFuente | null;
  acompanantes?: Eleccion[];
}) {
  const cobertura = opts.cobertura ?? [];
  electoral = marcasTiempoElectoral({
    respuesta: [...ELECCIONES, ...(opts.acompanantes ?? [])], estado: opts.eleccionId ?? "g2023",
  });
  const delCursor = opts.modo === "elecciones" ? electoral : null;
  montado = {
    eje: construirEje({
      cobertura, medida: "GG_DEF", dominios: [electoral], aniosHist: [], historicoActivo: false, anioActual: 2026,
    }),
    anio: opts.anio,
    irAAnio,
    irAMarca,
    lectura: lecturaDeMarcas(delCursor, false),
    cursor: delCursor?.cursor ?? null,
    historicoActivo: false,
    mapaConTiempo: false,
    cobertura,
    datasets: {
      codigos: cobertura.map((c) => c.dataset),
      nombre: (d: string) => ({ imf_fm: "Fiscal Monitor", imf_fpp: "Fiscal Policy Panel" })[d] ?? d,
      // Colores de verdad: jsdom descarta un `background` que no sepa leer.
      color: (d: string) => ({ imf_fm: "red", imf_fpp: "blue" })[d] ?? "gray",
    },
    resolucion: opts.resolucion ?? null,
  };
}

/** Lo que hace pulsar el punto de una marca: el cambio del tiempo que dice el dominio electoral. */
const cambioDeLaMarca = (llamada: unknown[]) =>
  electoral.cursor.alElegirMarca(llamada[0] as MarcaTiempo, llamada[1] as number, false);

vi.mock("@/lib/query/useEjeTiempo", () => ({ useEjeTiempo: () => montado }));

import Timeline from "@/components/workbench/Timeline";

beforeEach(() => {
  irAAnio.mockClear();
  irAMarca.mockClear();
  useAppStore.setState({ dato: DATO_INICIAL });
});
afterEach(cleanup);

/** Lo que se mira es un indicador (con fuentes que nombrar), no una fórmula ni nada. */
const conIndicador = () =>
  useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "GG_DEF" } } });

const franjas = (c: HTMLElement, dataset: string) =>
  [...c.querySelectorAll<HTMLElement>(`[data-testid='franja-fuente'][data-dataset='${dataset}']`)];

describe("Timeline: un solo eje de años", () => {
  it("es continuo: los años sin dato están, atenuados, y se pueden elegir", () => {
    montar({ modo: "periodos", anio: 2010, cobertura: [COBERTURA[1]] });
    render(<Timeline />);
    // 2022 no lo cubre nadie (el FPP acaba en 2020) y aun así es una marca del eje.
    const sinDato = screen.getByRole("button", { name: "2022" });
    expect(sinDato.getAttribute("data-vacio")).toBe("true");
    expect(screen.getByRole("button", { name: "2012" }).getAttribute("data-vacio")).toBeNull();
    fireEvent.click(sinDato);
    expect(irAAnio).toHaveBeenCalledWith(2022);
  });

  it("‹ › van año a año; ⏮ ⏭ saltan al siguiente con dato", () => {
    montar({ modo: "periodos", anio: 2022, cobertura: [COBERTURA[1]] });
    render(<Timeline />);
    fireEvent.click(screen.getByRole("button", { name: "Año anterior" }));
    expect(irAAnio).toHaveBeenLastCalledWith(2021);
    fireEvent.click(screen.getByRole("button", { name: "Año anterior con dato" }));
    expect(irAAnio).toHaveBeenLastCalledWith(2020);
    // Después de 2022 no hay más años con dato: el botón se apaga DICIENDO POR QUÉ, sigue
    // enfocable (sin `disabled`) y pulsarlo no hace nada.
    const siguiente = screen.getByRole("button", {
      name: "Año siguiente con dato",
      description: t("timeline.motivo.sinDatoDespues"),
    });
    expect(siguiente.getAttribute("aria-disabled")).toBe("true");
    expect(siguiente).toHaveProperty("disabled", false);
    irAAnio.mockClear();
    fireEvent.click(siguiente);
    expect(irAAnio).not.toHaveBeenCalled();
  });

  it("en el primer y el último año, ‹ y › dicen por qué no avanzan", () => {
    montar({ modo: "periodos", anio: 2005, cobertura: [COBERTURA[1]] });
    const { unmount } = render(<Timeline />);
    const anterior = screen.getByRole("button", { name: "Año anterior" });
    expect(anterior.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("button", { name: "Año anterior", description: t("timeline.motivo.primerAnio") })).toBe(anterior);
    expect(screen.getByRole("button", { name: "Año siguiente" }).getAttribute("aria-disabled")).toBeNull();
    unmount();

    montar({ modo: "periodos", anio: 2026, cobertura: [COBERTURA[1]] });
    render(<Timeline />);
    expect(
      screen.getByRole("button", { name: "Año siguiente", description: t("timeline.motivo.ultimoAnio") })
        .getAttribute("aria-disabled"),
    ).toBe("true");
  });

  it("escribir un año lleva a él", () => {
    montar({ modo: "periodos", anio: 2010, cobertura: COBERTURA });
    render(<Timeline />);
    const campo = screen.getByLabelText("Ir al año");
    fireEvent.change(campo, { target: { value: "2015" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(irAAnio).toHaveBeenCalledWith(2015);
  });
});

describe("Timeline: el asa es un control deslizante (§9.2)", () => {
  const asa = () => screen.getByRole("slider", { name: t("timeline.asa") });
  /** Pulsa una tecla en el asa y devuelve a qué año llevó (o `null` si no movió). */
  const pulsar = (key: string, extra: { shiftKey?: boolean; ctrlKey?: boolean; altKey?: boolean } = {}) => {
    irAAnio.mockClear();
    const ev = fireEvent.keyDown(asa(), { key, ...extra });
    return { anio: irAAnio.mock.calls.at(-1)?.[0] ?? null, consumida: !ev };
  };

  it("lleva role slider, enfocable, con nombre propio (no el de la región) y su rango", () => {
    montar({ modo: "periodos", anio: 2010, cobertura: COBERTURA });
    const { container } = render(<Timeline />);
    const a = asa();
    expect(a.getAttribute("tabindex")).toBe("0");
    expect(a.getAttribute("aria-valuemin")).toBe("2005");
    expect(a.getAttribute("aria-valuemax")).toBe("2026");
    expect(a.getAttribute("aria-valuenow")).toBe("2010");
    // La región se llama «Línea temporal»; el asa no lo repite.
    expect(screen.getByRole("region", { name: t("lienzo.cinta") }).contains(a)).toBe(true);
    expect(a.getAttribute("aria-label")).not.toBe(t("lienzo.cinta"));
    // Es la marca central de siempre: la misma raya, ahora enfocable.
    expect(a).toBe(screen.getByTestId("cursor-eje"));
    // Los años siguen siendo botones, fuera del asa (un slider vuelve mudos a sus hijos).
    expect(a.querySelector("button")).toBeNull();
    expect(screen.getByRole("button", { name: "2012" })).toBeTruthy();
    // Ya no hay otro control del eje con su propio `tabindex`: el asa es el destino.
    expect(container.querySelectorAll("[tabindex='0']")).toHaveLength(1);
  });

  it("← → mueven un año; ↑ ↓ también, como en todo slider", () => {
    montar({ modo: "periodos", anio: 2010, cobertura: COBERTURA });
    render(<Timeline />);
    expect(pulsar("ArrowRight").anio).toBe(2011);
    expect(pulsar("ArrowLeft").anio).toBe(2009);
    expect(pulsar("ArrowUp").anio).toBe(2011);
    expect(pulsar("ArrowDown").anio).toBe(2009);
  });

  it("Mayús + ← → mueven diez años, y cerca del final se quedan en el extremo", () => {
    montar({ modo: "periodos", anio: 2015, cobertura: COBERTURA });
    let r = render(<Timeline />);
    expect(pulsar("ArrowRight", { shiftKey: true }).anio).toBe(2025);
    expect(pulsar("ArrowLeft", { shiftKey: true }).anio).toBe(2005);
    r.unmount();

    montar({ modo: "periodos", anio: 2020, cobertura: COBERTURA });
    r = render(<Timeline />);
    expect(pulsar("ArrowRight", { shiftKey: true }).anio).toBe(2026);
    r.unmount();

    // Ya no van a la marca siguiente: de 2016, Mayús+→ no se para en las de 2019.
    montar({ modo: "elecciones", anio: 2016, eleccionId: "g2016" });
    render(<Timeline />);
    expect(pulsar("ArrowRight", { shiftKey: true }).anio).toBe(2026);
  });

  it("Mayús + flecha en el tramo disperso del eje salta a la primera marca que llegue", () => {
    montar({ modo: "periodos", anio: 1500 });
    montado.eje = construirEje({
      cobertura: [], aniosHist: [1500, 1600, 1700], historicoActivo: true,
      anioActual: 2026, anioCursor: 1500,
    });
    montado.mapaConTiempo = true;
    montado.lectura = lecturaDeMarcas(null, true);
    render(<Timeline />);
    expect(pulsar("ArrowRight", { shiftKey: true }).anio).toBe(1600);
  });

  it("Re Pág / Av Pág van a la elección anterior / siguiente", () => {
    montar({ modo: "elecciones", anio: 2020, eleccionId: "g2019n" });
    render(<Timeline />);
    expect(pulsar("PageDown").anio).toBe(2023);
    expect(pulsar("PageUp").anio).toBe(2019);
  });

  it("con datos (sin elecciones en la cinta), Re Pág / Av Pág van al año con dato, como ⏮ ⏭", () => {
    // El FPP acaba en 2020: de 2023, el anterior con dato es 2020; después no hay.
    montar({ modo: "periodos", anio: 2023, cobertura: [COBERTURA[1]] });
    render(<Timeline />);
    expect(pulsar("PageUp").anio).toBe(2020);
    const fin = pulsar("PageDown");
    expect(fin.anio).toBeNull();
    // Sin más marcas no se mueve, pero la tecla no se escapa a desplazar la página.
    expect(fin.consumida).toBe(true);
  });

  it("Inicio / Fin van al primer y al último año del eje", () => {
    montar({ modo: "periodos", anio: 2010, cobertura: COBERTURA });
    render(<Timeline />);
    expect(pulsar("Home").anio).toBe(2005);
    expect(pulsar("End").anio).toBe(2026);
  });

  it("en el extremo, la tecla que no lleva a otro año no pide nada", () => {
    montar({ modo: "periodos", anio: 2026, cobertura: COBERTURA });
    render(<Timeline />);
    expect(pulsar("End").anio).toBeNull();
    expect(pulsar("ArrowRight").anio).toBeNull();
  });

  it("las teclas con Ctrl, Alt o Meta no son de la cinta (Alt+← es «atrás»)", () => {
    montar({ modo: "periodos", anio: 2010, cobertura: COBERTURA });
    render(<Timeline />);
    const alt = pulsar("ArrowLeft", { altKey: true });
    expect(alt.anio).toBeNull();
    expect(alt.consumida).toBe(false);
    expect(pulsar("Home", { ctrlKey: true }).anio).toBeNull();
  });

  it("con el foco en un año recién pulsado, las flechas siguen moviendo el cursor", () => {
    montar({ modo: "periodos", anio: 2010, cobertura: COBERTURA });
    render(<Timeline />);
    fireEvent.keyDown(screen.getByRole("button", { name: "2012" }), { key: "ArrowRight" });
    expect(irAAnio).toHaveBeenLastCalledWith(2011);
  });
});

describe("Timeline: el aria-valuetext del asa", () => {
  const valor = () => screen.getByRole("slider").getAttribute("aria-valuetext");
  const fm = { sourceId: "fm_v", dataset: "imf_fm", nombre: "FM", vintage: null, servible: true };
  const fpp = { sourceId: "fpp_v", dataset: "imf_fpp", nombre: "FPP", vintage: null, servible: true };

  it("dice el año y la fuente que lo sirve, con la misma función que los avisos y sin cobertura", () => {
    conIndicador();
    montar({ modo: "periodos", anio: 2019, cobertura: COBERTURA });
    render(<Timeline />);
    // Sin respuesta del servidor, la previsión del catálogo: el Fiscal Monitor.
    expect(valor()).toBe(textoAvisoPeriodo({ periodo: "2019", fuente: "Fiscal Monitor" }));
    expect(valor()).toBe("2019 · Fiscal Monitor");
    expect(valor()).not.toMatch(/con dato/);
  });

  it("dice a qué fuente sustituye la que se usa, cuando lo ha resuelto el servidor para ese año", () => {
    conIndicador();
    const sustitucion = { de: fm, motivo: "no_cubre_anio" as const };
    montar({
      modo: "periodos", anio: 2010, cobertura: COBERTURA,
      resolucion: { anio: 2010, usada: fpp, preferida: fm, explicita: true, sustitucion, alternativas: [], sinDato: false },
    });
    render(<Timeline />);
    expect(valor()).toBe(
      textoAvisoPeriodo({
        periodo: "2010", fuente: "Fiscal Policy Panel",
        sustituye: { fuente: "Fiscal Monitor", motivo: "no_cubre_anio" },
      }),
    );
  });

  it("mientras llega la respuesta del año nuevo, no repite la del anterior", () => {
    conIndicador();
    // La resolución es de 2010, pero el cursor ya está en 2019.
    montar({
      modo: "periodos", anio: 2019, cobertura: COBERTURA,
      resolucion: { anio: 2010, usada: fpp, preferida: fm, explicita: true,
        sustitucion: { de: fm, motivo: "no_cubre_anio" }, alternativas: [], sinDato: false },
    });
    render(<Timeline />);
    expect(valor()).toBe("2019 · Fiscal Monitor");
  });

  it("en un año sin dato lo dice", () => {
    conIndicador();
    montar({ modo: "periodos", anio: 2022, cobertura: [COBERTURA[1]] });
    render(<Timeline />);
    expect(valor()).toBe(textoAvisoPeriodo({ periodo: "2022", sinDato: true }));
  });

  it("con una fórmula o sin dato no nombra fuente: solo el año", () => {
    montar({ modo: "periodos", anio: 2019, cobertura: COBERTURA });
    const { unmount } = render(<Timeline />);
    expect(valor()).toBe("2019");
    unmount();

    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "formula", formula: "a/b" } as never } });
    render(<Timeline />);
    expect(valor()).toBe("2019");
  });

  it("con elecciones dice el año y la elección en vigor", () => {
    montar({ modo: "elecciones", anio: 2021, eleccionId: "g2019n" });
    render(<Timeline />);
    expect(valor()).toBe(textoAvisoPeriodo({ periodo: "2021", fuente: "Generales noviembre 2019" }));
    expect(screen.getByRole("slider").getAttribute("aria-valuenow")).toBe("2021");
  });

  it("los años antes de Cristo, con su rótulo", () => {
    montar({ modo: "periodos", anio: -44 });
    montado.eje = construirEje({
      cobertura: [], aniosHist: [-100, 1, 10], historicoActivo: true,
      anioActual: 2026, anioCursor: -44,
    });
    montado.mapaConTiempo = true;
    montado.lectura = lecturaDeMarcas(null, true);
    render(<Timeline />);
    expect(screen.getByRole("slider").getAttribute("aria-valuenow")).toBe("-44");
    expect(valor()).toBe("44 a. C.");
  });
});

describe("Timeline: otros controles", () => {

  it("el «+N» de las franjas que no caben lo dice en singular o en plural", () => {
    const cinco: CoberturaFuente[] = ["a", "b", "c", "d", "e"].map((d, orden) => ({
      sourceId: `${d}_v`, dataset: d, estado: "vigente", rangos: [[2005, 2026]], orden,
    }));
    montar({ modo: "periodos", anio: 2010, cobertura: cinco });
    render(<Timeline />);
    expect(screen.getByTitle(t("timeline.fuentesMas", { count: 1 })).textContent).toBe("+1");
  });
});

describe("Timeline: las fuentes, señalizadas en la barra", () => {
  it("pinta una franja por fuente, opaca donde es la que se usa", () => {
    montar({ modo: "periodos", anio: 2019, cobertura: COBERTURA });
    const { container } = render(<Timeline />);
    // El FPP se usa hasta 2017 (el Fiscal Monitor aún no llega) y desde 2018 queda
    // disponible pero sin usar; el Fiscal Monitor, que es la de referencia, se usa
    // desde que empieza.
    const fpp = franjas(container, "imf_fpp");
    expect(fpp.map((f) => f.dataset.usada ?? "no")).toEqual(["true", "no"]);
    const fm = franjas(container, "imf_fm");
    expect(fm).toHaveLength(1);
    expect(fm[0].dataset.usada).toBe("true");
    expect(fm[0].style.background).toBe("red");
  });

  it("en el año activo manda lo que dice el servidor, no la previsión", () => {
    const usada = { sourceId: "fpp_v", dataset: "imf_fpp", nombre: "FPP", vintage: null, servible: true };
    montar({
      modo: "periodos", anio: 2019, cobertura: COBERTURA,
      resolucion: {
        anio: 2019, usada, preferida: usada, explicita: true, sustitucion: null,
        alternativas: [], sinDato: false,
      },
    });
    const { container } = render(<Timeline />);
    // 2019 lo sirve el FPP (elegido a mano): su franja se parte para marcarlo.
    expect(franjas(container, "imf_fpp").map((f) => f.dataset.usada ?? "no")).toEqual(["true", "no", "true", "no"]);
  });

  it("la marca central avisa cuando se sustituye la fuente que el usuario eligió", () => {
    const fm = { sourceId: "fm_v", dataset: "imf_fm", nombre: "FM", vintage: null, servible: true };
    const fpp = { sourceId: "fpp_v", dataset: "imf_fpp", nombre: "FPP", vintage: null, servible: true };
    const sustitucion = { de: fm, motivo: "no_cubre_anio" as const };
    montar({
      modo: "periodos", anio: 2010, cobertura: COBERTURA,
      resolucion: { anio: 2010, usada: fpp, preferida: fm, explicita: true, sustitucion, alternativas: [], sinDato: false },
    });
    const { unmount } = render(<Timeline />);
    expect(screen.getByTestId("cursor-eje").dataset.estado).toBe("sustituida");
    unmount();

    // El mismo relevo en automático no es una alarma: es un eje largo funcionando.
    montar({
      modo: "periodos", anio: 2010, cobertura: COBERTURA,
      resolucion: { anio: 2010, usada: fpp, preferida: fm, explicita: false, sustitucion, alternativas: [], sinDato: false },
    });
    render(<Timeline />);
    expect(screen.getByTestId("cursor-eje").dataset.estado).toBe("normal");
  });

  it("la marca central se apaga en un año sin dato", () => {
    const fm = { sourceId: "fm_v", dataset: "imf_fm", nombre: "FM", vintage: null, servible: true };
    montar({
      modo: "periodos", anio: 2022, cobertura: [COBERTURA[1]],
      resolucion: { anio: 2022, usada: null, preferida: fm, explicita: false, sustitucion: null, alternativas: [], sinDato: true },
    });
    render(<Timeline />);
    expect(screen.getByTestId("cursor-eje").dataset.estado).toBe("sin-dato");
  });

  it("sin indicador no hay franjas", () => {
    montar({ modo: "elecciones", anio: 2023 });
    const { container } = render(<Timeline />);
    expect(container.querySelectorAll("[data-testid='franja-fuente']")).toHaveLength(0);
  });
});

describe("Timeline: las elecciones son marcas del mismo eje", () => {
  it("un año con dos elecciones lleva dos puntos, y cada uno elige la suya", () => {
    montar({ modo: "elecciones", anio: 2019, eleccionId: "g2019n" });
    render(<Timeline />);
    const abril = screen.getByLabelText("Generales abril 2019");
    const noviembre = screen.getByLabelText("Generales noviembre 2019");
    expect(noviembre.getAttribute("aria-pressed")).toBe("true");
    expect(abril.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(abril);
    expect(irAMarca).toHaveBeenCalledTimes(1);
    expect(cambioDeLaMarca(irAMarca.mock.calls[0])).toEqual({ tipo: "eleccion", id: "g2019a", anio: 2019, mapaConTiempo: false });
    // Elegir el punto no elige además el año por su cuenta.
    expect(irAAnio).not.toHaveBeenCalled();
  });

  it("los puntos son botones de verdad, fuera del botón del año: se alcanzan con el teclado", () => {
    montar({ modo: "elecciones", anio: 2019, eleccionId: "g2019n" });
    render(<Timeline />);
    const anio = screen.getByRole("button", { name: "2019" });
    for (const nombre of ["Generales abril 2019", "Generales noviembre 2019"]) {
      const punto = screen.getByRole("button", { name: nombre });
      expect(punto.tagName).toBe("BUTTON");
      expect(punto.getAttribute("tabindex")).not.toBe("-1");
      expect(anio.contains(punto)).toBe(false);
    }
  });

  it("los años entre elecciones también se pueden elegir", () => {
    montar({ modo: "elecciones", anio: 2019, eleccionId: "g2019n" });
    render(<Timeline />);
    fireEvent.click(screen.getByRole("button", { name: "2021" }));
    expect(irAAnio).toHaveBeenCalledWith(2021);
  });

  it("⏮ ⏭ saltan de elección en elección", () => {
    montar({ modo: "elecciones", anio: 2021, eleccionId: "g2019n" });
    render(<Timeline />);
    fireEvent.click(screen.getByRole("button", { name: "Elección siguiente" }));
    expect(irAAnio).toHaveBeenLastCalledWith(2023);
    fireEvent.click(screen.getByRole("button", { name: "Elección anterior" }));
    expect(irAAnio).toHaveBeenLastCalledWith(2019);
  });
});

describe("Timeline: años antes de Cristo", () => {
  it("el rótulo del año activo dice «44 a. C.» entero, en una sola línea", () => {
    montar({ modo: "periodos", anio: -44 });
    montado.eje = construirEje({
      cobertura: [], aniosHist: [-100, 1, 10], historicoActivo: true,
      anioActual: 2026, anioCursor: -44,
    });
    montado.historicoActivo = true;
    montado.mapaConTiempo = true;
    montado.lectura = lecturaDeMarcas(null, true);
    render(<Timeline />);
    const boton = screen.getByRole("button", { name: "44 a. C." });
    expect(boton.getAttribute("aria-pressed")).toBe("true");
    const rotulo = boton.querySelector<HTMLElement>("[data-testid='rotulo-anio']")!;
    expect(rotulo.textContent).toBe("44 a. C.");
    expect(rotulo.className).toContain("whitespace-nowrap");
  });
});

describe("Timeline: hermanas del mismo día (tarea 11)", () => {
  it("el 10N lleva el Senado como punto hueco; pulsarlo elige el Senado, no el año", () => {
    montar({ modo: "elecciones", anio: 2019, eleccionId: "g2019n", acompanantes: [SENADO_10N] });
    const { container } = render(<Timeline />);
    const huecos = container.querySelectorAll("[data-hermana]");
    expect(huecos).toHaveLength(1);
    const hueco = screen.getByRole("button", { name: "Senado 10N 2019" });
    expect(hueco.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(hueco);
    expect(irAMarca).toHaveBeenCalledTimes(1);
    expect(cambioDeLaMarca(irAMarca.mock.calls[0])).toEqual({ tipo: "hermana", eleccion: SENADO_10N, anio: 2019, mapaConTiempo: false });
    expect(irAAnio).not.toHaveBeenCalled();
  });

  it("⏭ no se para en las hermanas", () => {
    const EP24: Eleccion = { id: "europeas-2024-06-09", tipo: "europeas", fecha: "2024-06-09",
      denominacion: "Europeas 2024", jurisdiccion_id: "ES-EP", pais: "ES", vueltas: 1 };
    montar({ modo: "elecciones", anio: 2023, acompanantes: [EP24] });
    render(<Timeline />);
    const siguiente = screen.getByRole("button", {
      name: "Elección siguiente",
      description: t("timeline.motivo.sinEleccionDespues"),
    });
    expect(siguiente.getAttribute("aria-disabled")).toBe("true");
  });
});

describe("Timeline: la cinta compacta del móvil (§8)", () => {
  // jsdom no evalúa media queries: `ocultoA` lee las clases de Tailwind al ancho dado.
  const enMovil = () => {
    montar({ modo: "periodos", anio: 2019, cobertura: COBERTURA });
    conIndicador();
    return render(<Timeline />);
  };

  it("a 390 px deja el cursor con su año, ‹ › y el campo del año; ⏮ ⏭ y las franjas se van", () => {
    const { container } = enMovil();
    const visible = (el: Element) => !ocultoA(el, 390);
    expect(visible(screen.getByRole("slider"))).toBe(true);
    expect(visible(screen.getByRole("button", { name: "Año anterior" }))).toBe(true);
    expect(visible(screen.getByRole("button", { name: "Año siguiente" }))).toBe(true);
    expect(visible(screen.getByRole("spinbutton", { name: t("timeline.irAlAnio") }))).toBe(true);
    expect(visible(screen.getByRole("button", { name: "2019" }))).toBe(true);

    expect(visible(screen.getByRole("button", { name: "Año anterior con dato" }))).toBe(false);
    expect(visible(screen.getByRole("button", { name: "Año siguiente con dato" }))).toBe(false);
    const fr = franjas(container, "imf_fm");
    expect(fr.length).toBeGreaterThan(0);
    expect(fr.every((f) => ocultoA(f, 390))).toBe(true);
  });

  it("a 640 px y más, la cinta entera", () => {
    const { container } = enMovil();
    for (const ancho of [640, 900, 1440]) {
      expect(ocultoA(screen.getByRole("button", { name: "Año anterior con dato" }), ancho)).toBe(false);
      expect(ocultoA(screen.getByRole("button", { name: "Año siguiente con dato" }), ancho)).toBe(false);
      expect(franjas(container, "imf_fm").some((f) => ocultoA(f, ancho))).toBe(false);
    }
  });

  it("mide 48 px y el eje pierde el alto de las franjas, que va en una variable", () => {
    const { container } = enMovil();
    const marco = container.querySelector<HTMLElement>("#cinta")!;
    expect(marco.className).toContain("max-sm:h-12");
    const eje = screen.getByRole("slider").parentElement!;
    expect(eje.className).toContain("h-(--alto-eje)");
    expect(eje.className).toContain("max-sm:h-7");
    // Dos fuentes: 28 de eje + 2 × 3 de franjas + 1.
    expect(eje.style.getPropertyValue("--alto-eje")).toBe("35px");
  });

  it("el asa sigue siendo el control: enfocable, y Re Pág / Av Pág hacen lo de ⏮ ⏭", () => {
    enMovil();
    const asa = screen.getByRole("slider");
    expect(asa.tabIndex).toBe(0);
    fireEvent.keyDown(asa, { key: "ArrowRight" });
    expect(irAAnio).toHaveBeenLastCalledWith(2020);
    fireEvent.keyDown(asa, { key: "PageDown" });
    expect(irAAnio).toHaveBeenLastCalledWith(2020);
    fireEvent.keyDown(asa, { key: "PageUp" });
    expect(irAAnio).toHaveBeenLastCalledWith(2018);
  });
});
