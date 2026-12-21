import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import EditorComparar, { type EditorCompararProps } from "@/components/workbench/EditorComparar";
import { nuevaComparacion } from "@/lib/core/compare";
import { bDeEleccion } from "@/lib/dominios/electoral/comparacion";

afterEach(cleanup);

const base = (over: Partial<EditorCompararProps> = {}): EditorCompararProps => ({
  comparacion: null,
  // Mirando una elección: el tiempo son elecciones y se simula.
  tiempoPor: "eleccion",
  simulable: true,
  eje: "tiempo",
  onEje: vi.fn(),
  elecciones: [
    { id: "e-2023", nombre: "Generales 2023" },
    { id: "e-2019", nombre: "Generales 2019" },
    { id: "e-2016", nombre: "Generales 2016" },
  ],
  eleccionActiva: "e-2023",
  periodos: ["2015", "2020", "2024"],
  periodoActivo: null,
  simulaciones: [{ id: "sim-1", nombre: "Hipótesis A" }],
  versionActiva: "real",
  // Las ubicaciones de la ficha «Ámbito», por nivel (fase 3, C12a, UI-59).
  ubicaciones: [
    { nivel: "pais", etiqueta: "Países", opciones: [{ codigo: "id:281570", nombre: "Alemania" }] },
    { nivel: "ccaa", etiqueta: "Comunidades autónomas", opciones: [{ codigo: "id:283077", nombre: "Castilla y León" }] },
  ],
  onComparar: vi.fn(),
  onModo: vi.fn(),
  onQuitar: vi.fn(),
  ...over,
});

/** Mirando un dato (un indicador): el tiempo son sus periodos y no se simula. */
const DATO = { tiempoPor: "periodo", simulable: false } as const;

const opciones = (label: string) =>
  Array.from((screen.getByLabelText(label) as HTMLSelectElement).options).map((o) => o.value);

describe("EditorComparar · el eje", () => {
  it("con un tiempo de elecciones y simulable, los tres ejes; con periodos y sin simular, no el de simulación", () => {
    render(<EditorComparar {...base()} />);
    expect(opciones("Eje de comparación")).toEqual(["tiempo", "escenario", "ubicacion"]);
    cleanup();
    render(<EditorComparar {...base(DATO)} />);
    expect(opciones("Eje de comparación")).toEqual(["tiempo", "ubicacion"]);
  });

  it("cambiar el eje avisa al llamante, que es quien guarda qué se está editando", () => {
    const p = base();
    render(<EditorComparar {...p} />);
    fireEvent.change(screen.getByLabelText("Eje de comparación"), { target: { value: "ubicacion" } });
    expect(p.onEje).toHaveBeenCalledWith("ubicacion");
  });
});

describe("EditorComparar · la B", () => {
  it("la elección B excluye la activa, y elegirla produce una B de otro periodo, la de su dominio", () => {
    // La B de otra elección la hace quien llama (fase 5, P8c1): el editor no sabe de dominios.
    const p = base({ bDeEleccion: (id) => bDeEleccion({ eleccionId: id }) });
    render(<EditorComparar {...p} />);
    expect(opciones("Elección B")).toEqual(["", "e-2019", "e-2016"]);
    fireEvent.change(screen.getByLabelText("Elección B"), { target: { value: "e-2019" } });
    expect(p.onComparar).toHaveBeenCalledWith(bDeEleccion({ eleccionId: "e-2019" }));
    cleanup();
    // Sin ella, el periodo solo.
    const q = base();
    render(<EditorComparar {...q} />);
    fireEvent.change(screen.getByLabelText("Elección B"), { target: { value: "e-2019" } });
    expect(q.onComparar).toHaveBeenCalledWith({ periodo: "e-2019" });
  });

  it("la elección B elegida se enseña en su desplegable, y no en el de periodos", () => {
    render(<EditorComparar {...base({ comparacion: nuevaComparacion(bDeEleccion({ eleccionId: "e-2019" })) })} />);
    expect((screen.getByLabelText("Elección B") as HTMLSelectElement).value).toBe("e-2019");
  });

  it("con un indicador, el tiempo son periodos: excluye el activo (el último si es automático)", () => {
    const p = base(DATO);
    render(<EditorComparar {...p} />);
    expect(opciones("Periodo B")).toEqual(["", "2020", "2015"]);
    fireEvent.change(screen.getByLabelText("Periodo B"), { target: { value: "2015" } });
    expect(p.onComparar).toHaveBeenCalledWith({ periodo: "2015" });
  });

  it("sin periodos publicados lo dice en vez de enseñar un selector vacío", () => {
    render(<EditorComparar {...base({ ...DATO, periodos: [] })} />);
    expect(screen.queryByLabelText("Periodo B")).toBeNull();
    expect(screen.getByText(/no publica periodos/)).toBeDefined();
  });

  it("la simulación B añade «Real» y excluye la activa", () => {
    const p = base({ eje: "escenario", versionActiva: "sim-1" });
    render(<EditorComparar {...p} />);
    expect(opciones("Simulación B")).toEqual(["", "real"]);
    fireEvent.change(screen.getByLabelText("Simulación B"), { target: { value: "real" } });
    expect(p.onComparar).toHaveBeenCalledWith({ versionId: "real" });
  });

  it("la ubicación B se elige por (nivel, código), de cualquier nivel y país", () => {
    const p = base({ eje: "ubicacion" });
    render(<EditorComparar {...p} />);
    expect(opciones("Ubicación B")).toEqual(["", "pais:id:281570", "ccaa:id:283077"]);
    fireEvent.change(screen.getByLabelText("Ubicación B"), { target: { value: "ccaa:id:283077" } });
    expect(p.onComparar).toHaveBeenCalledWith({ ambito: { nivel: "ccaa", codigo: "id:283077" } });
    fireEvent.change(screen.getByLabelText("Ubicación B"), { target: { value: "pais:id:281570" } });
    expect(p.onComparar).toHaveBeenCalledWith({ ambito: { nivel: "pais", codigo: "id:281570" } });
  });

  it("cada nivel es un grupo con el rótulo de su nivel", () => {
    render(<EditorComparar {...base({ eje: "ubicacion" })} />);
    const grupos = Array.from(document.querySelectorAll("optgroup")).map((g) => g.label);
    expect(grupos).toEqual(["Países", "Comunidades autónomas"]);
  });
});

describe("EditorComparar · el modo y quitar", () => {
  it("solo «lado a lado» está disponible; el resto se ofrece deshabilitado", () => {
    render(<EditorComparar {...base({ comparacion: nuevaComparacion(bDeEleccion({ eleccionId: "e-2019" })) })} />);
    const sel = screen.getByLabelText("Modo de comparación") as HTMLSelectElement;
    const disponibles = Array.from(sel.options).filter((o) => !o.disabled).map((o) => o.value);
    expect(disponibles).toEqual(["lado_a_lado"]);
    expect(sel.disabled).toBe(false);
  });

  it("sin comparación el modo está apagado y no hay botón de quitar; con ella, quitar avisa", () => {
    render(<EditorComparar {...base()} />);
    expect((screen.getByLabelText("Modo de comparación") as HTMLSelectElement).disabled).toBe(true);
    expect(screen.queryByText("Quitar la comparación")).toBeNull();
    cleanup();
    const p = base({ comparacion: nuevaComparacion({ periodo: "2015" }) });
    render(<EditorComparar {...p} />);
    fireEvent.click(screen.getByText("Quitar la comparación"));
    expect(p.onQuitar).toHaveBeenCalled();
  });
});

describe("EditorComparar · otra fuente", () => {
  const fuentes = [
    { id: "ine", nombre: "INE", fuente: { dataset: "ine" } },
    { id: "weo_1", nombre: "FMI WEO", fuente: { dataset: null, sourceId: "weo_1" } },
  ];

  it("el eje «Otra fuente» solo se ofrece con candidatas, sin preguntar de qué dominio es el dato", () => {
    render(<EditorComparar {...base({ ...DATO, fuentes })} />);
    expect(opciones("Eje de comparación")).toEqual(["tiempo", "ubicacion", "fuente"]);
    cleanup();
    render(<EditorComparar {...base({ ...DATO, fuentes: [] })} />);
    expect(opciones("Eje de comparación")).toEqual(["tiempo", "ubicacion"]);
    cleanup();
    // Los cuatro ejes, si lo que se mira los tiene todos (UI-58).
    render(<EditorComparar {...base({ fuentes })} />);
    expect(opciones("Eje de comparación")).toEqual(["tiempo", "escenario", "ubicacion", "fuente"]);
  });

  it("elegir una fuente produce una B de fuente", () => {
    const p = base({ ...DATO, eje: "fuente", fuentes });
    render(<EditorComparar {...p} />);
    expect(opciones("Fuente B")).toEqual(["", "ine", "weo_1"]);
    fireEvent.change(screen.getByLabelText("Fuente B"), { target: { value: "weo_1" } });
    expect(p.onComparar).toHaveBeenCalledWith({ fuente: { dataset: null, sourceId: "weo_1" } });
  });

  it("la B elegida se ve seleccionada", () => {
    render(
      <EditorComparar
        {...base({ ...DATO, eje: "fuente", fuentes, comparacion: nuevaComparacion({ fuente: { dataset: "ine" } }) })}
      />,
    );
    expect((screen.getByLabelText("Fuente B") as HTMLSelectElement).value).toBe("ine");
  });
});
