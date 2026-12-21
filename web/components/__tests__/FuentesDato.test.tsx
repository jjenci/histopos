import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import FuentesDato, { type FuentesDatoProps, type FilaFuenteVista } from "@/components/panels/FuentesDato";
import type { DatasetFuente, OpcionFuente } from "@/lib/core/fuentes";
import type { ExpresionDeFuente } from "@/lib/core/expresionesFuente";
import type { IndicadorFuente } from "@/lib/types";

afterEach(cleanup);

const edicion = (sourceId: string, dataset: string, nombre: string): IndicadorFuente => ({
  sourceId, nombre, niveles: ["provincia"], unidad: "personas", dataset, datasetNombre: nombre,
  vintage: "2025", vintageEstado: "vigente", vigenteDesde: null, licencia: null,
});

const datasets: DatasetFuente[] = [
  { codigo: "eurostat", nombre: "Eurostat", ediciones: [edicion("eurostat_demo", "eurostat", "Eurostat")], niveles: ["provincia"] },
  { codigo: "ine", nombre: "INE", ediciones: [edicion("ine_padron", "ine", "INE")], niveles: ["provincia"] },
];

const opciones: OpcionFuente[] = [
  { fuente: { dataset: "ine" }, nombre: "INE", niveles: ["provincia"], unidad: "personas", licencia: null },
  {
    fuente: { dataset: "weo" }, nombre: "FMI WEO", niveles: ["pais"], unidad: "millones", licencia: null,
    motivo: "no cubre el nivel «provincia»",
  },
];

const fila = (id: string, nombre: string, extra: Partial<FilaFuenteVista> = {}): FilaFuenteVista => ({
  id, nombre, niveles: ["provincia"], unidad: "personas", licencia: null, ediciones: [], edicion: null, ...extra,
});

function props(over: Partial<FuentesDatoProps> = {}): FuentesDatoProps {
  return {
    datasets, dataset: "eurostat", fijado: null, filas: [], opciones, puedeAnadir: true,
    onDataset: vi.fn(), onVintage: vi.fn(), onEdicion: vi.fn(), onAnadir: vi.fn(), onQuitar: vi.fn(), onMover: vi.fn(),
    ...over,
  };
}

describe("FuentesDato", () => {
  it("con una sola fuente enseña los dos selectores de siempre", () => {
    const p = props({ filas: [fila("eurostat", "Eurostat")] });
    render(<FuentesDato {...p} />);
    const selects = screen.getAllByRole("combobox");
    expect(selects).toHaveLength(2);
    expect((selects[0] as HTMLSelectElement).value).toBe("eurostat");
    expect(screen.getByRole("option", { name: "Fuente automática (según el año)" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Edición vigente" })).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Fuentes por orden de prioridad" })).toBeNull();
    fireEvent.change(selects[0], { target: { value: "ine" } });
    expect(p.onDataset).toHaveBeenCalledWith("ine");
  });

  it("«Añadir fuente» lista las candidatas; las que no valen, deshabilitadas con su motivo", () => {
    const p = props();
    render(<FuentesDato {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Añadir fuente" }));
    const lista = screen.getByRole("listbox", { name: "Fuentes que se pueden añadir" });
    const weo = within(lista).getByText("FMI WEO").closest("button")!;
    expect(weo.hasAttribute("disabled")).toBe(true);
    expect(within(lista).getByText("no cubre el nivel «provincia»")).toBeTruthy();
    fireEvent.click(within(lista).getByText("INE"));
    expect(p.onAnadir).toHaveBeenCalledWith({ dataset: "ine" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("sin candidatas o en el Mundo no hay botón de añadir", () => {
    render(<FuentesDato {...props({ puedeAnadir: false })} />);
    expect(screen.queryByRole("button", { name: "Añadir fuente" })).toBeNull();
  });

  it("con varias fuentes, una fila por fuente en orden, con estado y controles", () => {
    const p = props({
      filas: [
        fila("eurostat", "Eurostat", { estado: "ok", recuento: 49 }),
        fila("ine", "INE", {
          estado: "sin_recorte",
          ediciones: [{ sourceId: "ine_2024", etiqueta: "2024" }, { sourceId: "ine_2023", etiqueta: "2023 · historico" }],
        }),
      ],
    });
    render(<FuentesDato {...p} />);
    const items = within(screen.getByRole("list", { name: "Fuentes por orden de prioridad" })).getAllByRole("listitem");
    expect(items.map((li) => li.getAttribute("aria-label"))).toEqual(["1. Eurostat", "2. INE"]);
    expect(within(items[0]).getByText("49")).toBeTruthy();
    expect(within(items[0]).getByText(/principal/)).toBeTruthy();
    expect(within(items[1]).getByRole("status").textContent).toBe("no publica este recorte");

    // La primera no sube; la última no baja.
    expect(screen.getByRole("button", { name: "Subir Eurostat" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Bajar INE" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Subir INE" }));
    expect(p.onMover).toHaveBeenCalledWith("ine", -1);
    fireEvent.click(screen.getByRole("button", { name: "Quitar Eurostat" }));
    expect(p.onQuitar).toHaveBeenCalledWith("eurostat");
    fireEvent.change(screen.getByRole("combobox", { name: "Edición de INE" }), { target: { value: "ine_2023" } });
    expect(p.onEdicion).toHaveBeenCalledWith("ine", "ine_2023");
  });

  it("con el tope alcanzado, añadir queda deshabilitado", () => {
    const filas = ["a", "b", "c", "d"].map((x) => fila(x, x.toUpperCase()));
    render(<FuentesDato {...props({ filas })} />);
    expect(screen.getByRole("button", { name: "Añadir fuente" }).hasAttribute("disabled")).toBe(true);
  });

  it("contrastando por fuente, la lista avisa de que las demás están en pausa", () => {
    const filas = [fila("eurostat", "Eurostat"), fila("ine", "INE")];
    render(<FuentesDato {...props({ filas, pausadas: true })} />);
    expect(screen.getByRole("note").textContent).toMatch(/solo la principal/);
  });

  it("sin contraste no hay aviso de pausa", () => {
    render(<FuentesDato {...props({ filas: [fila("eurostat", "Eurostat"), fila("ine", "INE")] })} />);
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("una fuente bloqueada avisa con icono y en color de aviso; las notas, sin él (§4.1)", () => {
    const filas = [
      fila("eurostat", "Eurostat", { estado: "ok", recuento: 49 }),
      fila("weo", "FMI WEO", { estado: "bloqueada" }),
      fila("ine", "INE", { estado: "sin_dato" }),
    ];
    render(<FuentesDato {...props({ filas })} />);
    const items = within(screen.getByRole("list", { name: "Fuentes por orden de prioridad" })).getAllByRole("listitem");
    const bloqueada = within(items[1]).getByRole("status");
    expect(bloqueada.textContent).toBe("bloqueada por licencia");
    expect(bloqueada.querySelector("svg")).not.toBeNull();
    expect(bloqueada.innerHTML).toContain("text-warning");
    const nota = within(items[2]).getByRole("status");
    expect(nota.textContent).toBe("sin dato en este periodo");
    expect(nota.querySelector("svg")).toBeNull();
    expect(nota.innerHTML).not.toContain("text-warning");
  });
});

describe("FuentesDato — qué publica la fuente elegida", () => {
  const exp = (label: string, dimensiones: Record<string, string>, extra: Partial<ExpresionDeFuente> = {}): ExpresionDeFuente => ({
    expresion: { clave: JSON.stringify(dimensiones), label, dimensiones, unidad: "personas", niveles: [] },
    niveles: ["pais"], rangos: [[1, 2022]], enNivel: true, activa: false, ...extra,
  });
  const MADDISON = { metodo: "estimacion_historica", normalizacion: "total" };
  const expresiones = [
    exp("Total · estimación histórica", MADDISON),
    exp("Total · estimación histórica · fronteras de la época", { ...MADDISON, referencia: "epoca" }, { enNivel: false }),
  ];

  it("un chip por expresión con sus años; elegir uno emite sus dimensiones", () => {
    const onExpresion = vi.fn();
    render(<FuentesDato {...props({ expresiones, nivel: "pais", onExpresion })} />);
    const grupo = screen.getByRole("group", { name: "Expresiones que publica Eurostat" });
    const chip = within(grupo).getByRole("button", { name: /^Total · estimación histórica · 1–2022$/ });
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(chip);
    expect(onExpresion).toHaveBeenCalledWith(MADDISON);
  });

  it("lo que no publica en el nivel activo sale deshabilitado con su motivo", () => {
    render(<FuentesDato {...props({ expresiones, nivel: "pais" })} />);
    const epoca = screen.getByRole("button", { name: /fronteras de la época/ });
    expect(epoca.hasAttribute("disabled")).toBe(true);
    expect(epoca.getAttribute("title")).toBe("no se publica a nivel «pais»");
  });

  it("si no publica la expresión activa, avisa con icono; si la publica, no", () => {
    render(<FuentesDato {...props({ expresiones, nivel: "pais" })} />);
    const aviso = screen.getByRole("status");
    expect(aviso.textContent).toMatch(/«Eurostat» no publica esta expresión a nivel «pais»/);
    expect(aviso.querySelector("svg")).not.toBeNull();
    cleanup();
    render(<FuentesDato {...props({ expresiones: [{ ...expresiones[0], activa: true }], nivel: "pais" })} />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("button", { name: /estimación histórica/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("sin dataset elegido no se enseña nada", () => {
    render(<FuentesDato {...props({ dataset: null, expresiones, nivel: "pais" })} />);
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("la opción de un dataset que no publica la expresión activa lo dice", () => {
    render(<FuentesDato {...props({ sinExpresion: new Set(["ine"]) })} />);
    expect(screen.getByRole("option", { name: /^INE( ·.*)? · no publica esta expresión$/ })).toBeTruthy();
    expect(screen.getByRole("option", { name: /^Eurostat\b/ }).textContent).not.toMatch(/no publica/);
  });
});

