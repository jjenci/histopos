import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import type { FuenteDataset, FuenteEnUso, SerieProcedencia } from "@/lib/types";
import { bloqueado, reconstruido } from "@/lib/core/procedencia";
import type { TrazaFormula } from "@/lib/core/formula";

// BadgeProcedencia (D8, §5.1): las tres variantes del disparador, el teclado (Enter abre,
// Esc cierra y devuelve el foco) y que la ficha sea la de `LinajePopover` con la
// procedencia, la traza y la fuente encima. Solo se simula la red (las fichas piden su
// fuente al abrirse) y el estado del escenario que lee el linaje.

const FUENTE: FuenteDataset = {
  sourceId: "ine_padron",
  nombre: "Padrón continuo",
  proveedor: "INE",
  urlOficial: null,
  estado: "active",
  licencia: {
    texto: "CC BY 4.0",
    atribucion: "© INE",
    requerida: true,
    flags: { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" },
  },
};

const EN_USO: FuenteEnUso = { ...FUENTE, nSeries: 52, unidad: "personas", periodo: "2023" };

const SERIE = {
  serieId: 1,
  indicador: "poblacion",
  serieNombre: "Población residente",
  serieExterna: null,
  variante: null,
  unidad: "personas",
  nivel: "provincia",
  periodo: "2023",
  tipoDato: "Definitivo",
  calculo: "observado",
  derivacion: null,
  url: null,
  fuente: FUENTE,
  captura: null,
} as SerieProcedencia;

const pedidas = { serie: 0, fuentes: 0, eleccion: 0 };

vi.mock("@/lib/query/useProcedencia", () => ({
  useProcedenciaIndicador: (_req: unknown, enabled: boolean) => {
    if (enabled) pedidas.serie++;
    return { data: enabled ? { serie: SERIE } : undefined, isLoading: false };
  },
  useFuentesDeConsulta: () => {
    pedidas.fuentes++;
    return { data: { fuentes: [EN_USO] }, isLoading: false };
  },
}));
// La fuente de una elección (por `/api/datos` desde P6c) y la consulta del dominio de un campo electoral.
vi.mock("@/lib/dominios/electoral/procedencia", () => ({
  useFuenteEleccion: (_id: string | null, enabled = true) => {
    if (enabled) pedidas.eleccion++;
    return { data: enabled ? { fuente: { ...FUENTE, proveedor: "Ministerio del Interior" } } : undefined, isLoading: false };
  },
}));
vi.mock("@/lib/query/useCreditos", () => ({
  useConsultaDominio: () => ({ consulta: null, respuesta: undefined, cargando: false }),
}));
vi.mock("@/lib/store", () => ({
  useAppStore: (sel: (s: { escenarioActivo: null; eleccionId: null }) => unknown) =>
    sel({ escenarioActivo: null, eleccionId: null }),
}));
vi.mock("@/lib/query/useVersionesResueltas", () => ({
  useVersionesResueltas: () => ({ activeVersion: null, versionsById: new Map() }),
}));
vi.mock("@/lib/query/useHierarchy", () => ({
  useHierarchy: () => ({ afectados: { entradasDe: () => [], salidasDe: () => [] } }),
}));
vi.mock("@/lib/query/useReasignacion", () => ({
  useNombreDeMiembro: () => (m: { codigo: string }) => m.codigo,
}));

import { BadgeProcedencia, MarcasProcedencia } from "@/components/procedencia/BadgeProcedencia";

afterEach(() => {
  cleanup();
  pedidas.serie = 0;
  pedidas.fuentes = 0;
  pedidas.eleccion = 0;
});

const RECONSTRUIDO = reconstruido({ nivelOrigen: "provincia", nHijos: 9, nHijosTotal: 9 });

const disparador = () => screen.getByRole("button", { name: /^Procedencia de/ });

describe("BadgeProcedencia · variantes", () => {
  it("inline: ⓘ, periodo y «≈ Reconstruido» a la vista, todo en el nombre accesible", () => {
    render(<BadgeProcedencia etiqueta="PIB" periodo="2022" procedencia={RECONSTRUIDO} />);
    const b = disparador();
    expect(b.textContent).toContain("ⓘ");
    expect(b.textContent).toContain("2022");
    expect(b.textContent).toContain("≈ Reconstruido");
    // Lo que se lee está en el nombre (WCAG 2.5.3), detrás de qué cifra describe.
    expect(b.getAttribute("aria-label")).toBeNull();
    expect(b.textContent?.replace("ⓘ", "").trim()).toMatch(/^Procedencia de PIB.*2022.*≈ Reconstruido/);
    expect(b.getAttribute("aria-haspopup")).toBe("dialog");
    expect(screen.getByTestId("badge-procedencia").getAttribute("data-variante")).toBe("inline");
  });

  it("fila: fuente con su trama, periodo y el candado de lo bloqueado por licencia", () => {
    const { container } = render(
      <BadgeProcedencia variante="fila" etiqueta="PIB" fuente="Eurostat" trama="puntos" periodo="2021" procedencia={bloqueado()} />,
    );
    const b = disparador();
    expect(b.textContent).toContain("Eurostat");
    expect(b.textContent).toContain("2021");
    expect(b.textContent).toContain("sin dato · licencia");
    // La trama es la de `MarcaFuente` (puntos) y el candado, el icono `Lock`.
    expect(container.querySelectorAll("svg circle").length).toBe(9);
    expect(container.querySelector("svg.lucide")).not.toBeNull();
    expect(screen.getByTestId("badge-procedencia").getAttribute("data-variante")).toBe("fila");
  });

  it("cabecera: compacta, sin texto visible de fuente ni periodo, pero con todo en el nombre", () => {
    render(
      <BadgeProcedencia variante="cabecera" etiqueta="PIB · INE" fuente="INE" periodo="2023" trama={null} procedencia={RECONSTRUIDO} />,
    );
    const b = disparador();
    const visible = Array.from(b.querySelectorAll(":scope > span:not(.sr-only)"))
      .map((s) => s.textContent)
      .join("");
    expect(visible).toBe("ⓘ≈");
    expect(b.textContent).not.toContain("2023");
    // El rótulo no se ve, pero se lee.
    expect(b.querySelector(".sr-only:last-of-type")?.textContent).toBe("Reconstruido");
    expect(b.textContent).toContain("Procedencia de PIB · INE");
  });

  it("no pide nada al pintarse: la ficha se pide al abrirla", () => {
    render(
      <BadgeProcedencia etiqueta="Población" ficha={{ tipo: "serie", serie: { indicador: "poblacion", nivel: "provincia" } }} />,
    );
    expect(pedidas.fuentes).toBe(0);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("BadgeProcedencia · teclado", () => {
  it("Enter abre la ficha; Esc la cierra y devuelve el foco al disparador", async () => {
    render(<BadgeProcedencia etiqueta="Castilla y León" procedencia={RECONSTRUIDO} />);
    const b = disparador();
    b.focus();
    fireEvent.keyDown(b, { key: "Enter" });
    const ficha = await screen.findByRole("dialog");
    expect(b.getAttribute("aria-expanded")).toBe("true");
    expect(within(ficha).getByText("Castilla y León")).toBeTruthy();

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(b));
  });

  it("Enter dentro de la ficha no la vuelve a abrir ni a cerrar", async () => {
    render(<BadgeProcedencia etiqueta="Castilla y León" procedencia={RECONSTRUIDO} />);
    fireEvent.click(disparador());
    const ficha = await screen.findByRole("dialog");
    fireEvent.keyDown(within(ficha).getByText("Castilla y León"), { key: "Enter" });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("el clic no sube a quien lo contiene (una cabecera que ordena, una fila que selecciona)", async () => {
    const ordenar = vi.fn();
    render(
      <div onClick={ordenar}>
        <BadgeProcedencia variante="cabecera" etiqueta="PIB" procedencia={RECONSTRUIDO} />
      </div>,
    );
    fireEvent.click(disparador());
    const ficha = await screen.findByRole("dialog");
    // Tampoco los clics dentro de la ficha, que vive en un portal pero burbujea por React.
    fireEvent.click(ficha);
    expect(ordenar).not.toHaveBeenCalled();
  });
});

describe("BadgeProcedencia · contenido de la ficha", () => {
  it("procedencia territorial sola: el rótulo y el texto de `describirProcedencia`", async () => {
    render(<BadgeProcedencia etiqueta="Castilla y León" procedencia={RECONSTRUIDO} />);
    fireEvent.click(disparador());
    const ficha = await screen.findByRole("dialog");
    expect(ficha.textContent).toContain("≈ Reconstruido.");
    expect(ficha.textContent).toContain("agregado desde 9 de 9 provincias");
  });

  it("serie (cabecera de columna): fuente, licencia, atribución obligatoria y periodo", async () => {
    render(
      <BadgeProcedencia
        variante="cabecera"
        etiqueta="Población · INE"
        ficha={{ tipo: "serie", serie: { indicador: "poblacion", nivel: "provincia", etiqueta: "Población · INE" } }}
      />,
    );
    fireEvent.click(disparador());
    const ficha = await screen.findByRole("dialog");
    expect(pedidas.fuentes).toBeGreaterThan(0);
    expect(within(ficha).getByText("Población · INE")).toBeTruthy();
    expect(ficha.textContent).toContain("INE");
    expect(ficha.textContent).toContain("CC BY 4.0");
    expect(ficha.textContent).toContain("© INE");
    expect(ficha.textContent).toContain("(obligatoria)");
    expect(ficha.textContent).toContain("Periodo 2023");
    expect(ficha.textContent).toContain("52 series (una por ubicación)");
  });

  it("valor (campo del Inspector): el linaje de `LinajePopover` con la serie que lo sirvió", async () => {
    render(
      <BadgeProcedencia
        etiqueta="Población"
        periodo="2023"
        ficha={{
          tipo: "valor",
          valor: { campo: "indicador:poblacion", valor: 2_383_139, codigo: "07", nivel: "ccaa", periodo: "2023" },
        }}
      />,
    );
    fireEvent.click(disparador());
    const ficha = await screen.findByRole("dialog");
    expect(pedidas.serie).toBeGreaterThan(0);
    expect(ficha.textContent).toContain("Población residente");
    expect(ficha.textContent).toContain("CC BY 4.0");
  });

  it("elección: la fuente cuelga de la elección", async () => {
    render(
      <BadgeProcedencia variante="cabecera" etiqueta="Votos" ficha={{ tipo: "electoral", eleccionId: "e1", etiqueta: "Votos" }} />,
    );
    fireEvent.click(disparador());
    const ficha = await screen.findByRole("dialog");
    expect(ficha.textContent).toContain("Ministerio del Interior");
  });

  it("fórmula: la traza (`TrazaFormula`) con el operando y su fuente", async () => {
    const traza: TrazaFormula = {
      texto: "1.600.000 / 48.000 = 33,33",
      resultado: 33.33,
      operandos: [{ clave: "pib", etiqueta: "PIB", valor: 1_600_000, unidad: "M€", periodo: "2022", fuente: "INE" }],
      avisos: [],
      licencia: null,
      copyleft: false,
      bloqueada: false,
    } as unknown as TrazaFormula;
    render(<BadgeProcedencia variante="fila" etiqueta="PIB per cápita" traza={traza} />);
    fireEvent.click(disparador());
    const ficha = await screen.findByRole("dialog");
    expect(within(ficha).getByTestId("traza-formula").textContent).toContain("1.600.000 / 48.000 = 33,33");
    expect(ficha.textContent).toContain("2022 · INE");
  });
});

describe("MarcasProcedencia (celdas de la Tabla, sin ficha)", () => {
  it("trama «de <fuente>», «≈» de lo derivado y candado, sin botón", () => {
    const { container } = render(
      <MarcasProcedencia procedencia={RECONSTRUIDO} fuente={{ nombre: "INE", patron: "horizontal" }} />,
    );
    expect(screen.getByLabelText("de INE").getAttribute("title")).toBe("Valor de INE");
    expect(screen.getByLabelText("valor reconstruido").textContent).toBe("≈");
    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelector("svg.lucide")).toBeNull();
    cleanup();
    const otra = render(<MarcasProcedencia procedencia={bloqueado()} />);
    expect(otra.container.querySelector("svg.lucide")).not.toBeNull();
  });
});
