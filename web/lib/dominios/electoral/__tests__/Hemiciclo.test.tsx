import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import Hemiciclo from "@/lib/dominios/electoral/ui/Hemiciclo";

// El hemiciclo accesible (§9.2): una imagen con el desglose en su nombre, un `<title>` por
// sector y la misma información como tabla para lectores de pantalla; el rótulo de la mayoría
// ya no baja de 11.

afterEach(cleanup);

const CONGRESO = [
  { sigla: "PSOE", color: "#e30613", escanos: 121 },
  { sigla: "PP", color: "#1d6cc4", escanos: 137 },
  { sigla: "VOX", color: "#5ac035", escanos: 33 },
  { sigla: "SUMAR", color: "#e5007d", escanos: 31 },
  { sigla: "OTROS", color: "#999999", escanos: 28 },
  { sigla: "NADIE", color: "#000000", escanos: 0 },
];

describe("Hemiciclo", () => {
  it("la imagen dice el total, cada partido con sus escaños y la mayoría", () => {
    render(<Hemiciclo items={CONGRESO} total={350} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
      "350 escaños: PSOE 121, PP 137, VOX 33, SUMAR 31, OTROS 28, mayoría 176",
    );
  });

  it("cada sector lleva su <title> (y los partidos sin escaños no tienen sector)", () => {
    const { container } = render(<Hemiciclo items={CONGRESO} total={350} />);
    const titulos = [...container.querySelectorAll("path > title")].map((t) => t.textContent);
    expect(titulos).toEqual([
      "PSOE: 121 escaños",
      "PP: 137 escaños",
      "VOX: 33 escaños",
      "SUMAR: 31 escaños",
      "OTROS: 28 escaños",
    ]);
  });

  it("al lado, una tabla solo para lectores de pantalla con el mismo desglose", () => {
    render(<Hemiciclo items={CONGRESO} total={350} mayoria={176} />);
    const tabla = screen.getByRole("table", { name: "Escaños por partido" });
    expect(tabla.classList.contains("sr-only")).toBe(true);
    const filas = within(tabla).getAllByRole("row").map((r) => r.textContent);
    expect(filas).toEqual([
      "PartidoEscaños",
      "PSOE121",
      "PP137",
      "VOX33",
      "SUMAR31",
      "OTROS28",
      "Asignados350 / 350",
      "Mayoría absoluta176",
    ]);
  });

  it("el rótulo de la mayoría va a 11 (text-2xs), no a 9", () => {
    const { container } = render(<Hemiciclo items={CONGRESO} total={350} />);
    const rotulo = screen.getByText("Mayoría 176");
    expect(rotulo.getAttribute("class")).toContain("text-2xs");
    expect(container.querySelector('[font-size="9"]')).toBeNull();
  });

  it("con la cámara a medio asignar lo dice; sin escaños, ni desglose ni tabla", () => {
    const { unmount } = render(<Hemiciclo items={CONGRESO.slice(0, 2)} total={350} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
      "350 escaños, 258 asignados: PSOE 121, PP 137, mayoría 176",
    );
    unmount();
    render(<Hemiciclo items={[]} total={0} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Hemiciclo sin escaños");
    expect(screen.queryByRole("table")).toBeNull();
  });
});
