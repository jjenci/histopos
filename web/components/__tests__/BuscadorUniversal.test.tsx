import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import BuscadorUniversal from "@/components/workbench/BuscadorUniversal";
import type { IndicadorHallado, ResultadoBusqueda, UbicacionHallada } from "@/lib/query/useBuscar";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { JERARQUIA_GRABADA } from "@/lib/__tests__/_jerarquia";
import { useAppStore } from "@/lib/store";
import { ocultoA } from "./anchoSimulado";

const busqueda = vi.hoisted(() => ({ resultados: [] as ResultadoBusqueda[] }));
vi.mock("@/lib/query/useBuscar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/query/useBuscar")>()),
  useBuscar: () => ({ data: busqueda.resultados, isFetching: false }),
}));

// La jerarquía grabada, como la compone la aplicación de `/api/ubicaciones` (fase 3, C9b).
const HIERARCHY = buildHierarchy(JERARQUIA_GRABADA);
const INICIAL = useAppStore.getState();

const ubicacion = (r: Partial<UbicacionHallada>): UbicacionHallada => ({
  tipo: "ubicacion", clave: "", nombre: "", codigo: null, profundidad: 0, etiqueta: null, camino: [], exacto: false, prefijo: true, ...r,
});
const ESPANA = { clave: "id:281531", nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3", profundidad: 0 };
const CYL = { clave: "id:283077", nombre: "Castilla y León", codigo: "07", esquema: "ine_ccaa", profundidad: 1 };
const EUROPA = { clave: "id:281370", nombre: "Europa", codigo: "150", esquema: "un_m49", profundidad: -2 };
const EUROPA_OCC = { clave: "id:281390", nombre: "Europa Occidental", codigo: "155", esquema: "un_m49", profundidad: -1 };
const FRANCIA = { clave: "id:281571", nombre: "Francia", codigo: "FRA", esquema: "iso_3166_1_alpha3", profundidad: 0 };

function abrirYEscribir(texto: string) {
  render(<BuscadorUniversal />);
  fireEvent.click(screen.getByRole("button", { name: /Buscar/ }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: texto } });
  return screen.getByRole("listbox");
}

beforeEach(() => {
  useAppStore.setState({ hierarchy: HIERARCHY });
});
afterEach(() => {
  vi.unstubAllGlobals();
  busqueda.resultados = [];
  useAppStore.setState(INICIAL, true);
});

describe("BuscadorUniversal en móvil (§8)", () => {
  it("el atajo ⌘K no se pinta por debajo de sm; el botón sigue", () => {
    render(<BuscadorUniversal />);
    const kbd = screen.getByText("⌘K");
    expect(ocultoA(kbd, 390)).toBe(true);
    expect(ocultoA(kbd, 1280)).toBe(false);
    expect(ocultoA(screen.getByRole("button", { name: /Buscar/ }), 390)).toBe(false);
  });

  it("el botón amplía su objetivo táctil", () => {
    render(<BuscadorUniversal />);
    expect(screen.getByRole("button", { name: /Buscar/ }).className).toContain("max-md:after:min-h-11");
  });
});

// Fase 3, C12c: lo hallado sale de `/api/ubicaciones?q=` por su clave (`id:N`); lo que se enseña es su
// código (el INE, el ISO-3), nunca la clave, y su nivel con la etiqueta servida y su padre.
describe("BuscadorUniversal: lo que se enseña de cada resultado", () => {
  it("el código, nunca una clave; la etiqueta servida de su nivel y el nombre de su padre", () => {
    busqueda.resultados = [
      ubicacion({ clave: CYL.clave, codigo: "07", nombre: "Castilla y León", profundidad: 1, etiqueta: "Comunidad autónoma", camino: [ESPANA] }),
      ubicacion({ clave: "id:283101", codigo: "09", nombre: "Burgos", profundidad: 2, etiqueta: "Provincia", camino: [ESPANA, CYL] }),
      ubicacion({ clave: "id:283080", codigo: "id:283080", nombre: "Territorios no asociados", profundidad: 1, etiqueta: null, camino: [ESPANA] }),
    ];
    const lista = abrirYEscribir("Castilla");
    expect(lista.textContent).toContain("Castilla y León");
    expect(lista.textContent).toContain("Comunidad autónoma · España");
    expect(lista.textContent).toContain("Provincia · Castilla y León");
    expect(lista.textContent).toContain("07");
    expect(lista.textContent).toContain("09");
    // Sin etiqueta curada, la genérica de una división (como la jerarquía), no un nombre inventado.
    expect(lista.textContent).toContain("División · España");
    expect(lista.textContent).not.toMatch(/id:\d/);
  });

  it("en inglés, la etiqueta servida tal cual (la traduce el servidor)", () => {
    busqueda.resultados = [ubicacion({ clave: FRANCIA.clave, nombre: "France", codigo: "FRA", etiqueta: "Country", camino: [EUROPA, { ...EUROPA_OCC, nombre: "Western Europe" }] })];
    expect(abrirYEscribir("fra").textContent).toContain("Country · Western Europe");
  });

  it("lo que la vista no sabe abrir (una región M49: la jerarquía no tiene ese nivel) no se ofrece", () => {
    busqueda.resultados = [
      ubicacion({ clave: EUROPA.clave, nombre: "Europa", profundidad: -2, etiqueta: "Región" }),
      ubicacion({ clave: EUROPA_OCC.clave, nombre: "Europa Occidental", profundidad: -1, etiqueta: "Subregión", camino: [EUROPA] }),
    ];
    const opciones = abrirYEscribir("europa").querySelectorAll('[role="option"]');
    expect([...opciones].map((o) => o.textContent)).toEqual([expect.stringContaining("Europa Occidental")]);
  });
});

describe("BuscadorUniversal: elegir", () => {
  it("una ubicación de otro país: su nivel servido, dentro de su padre y seleccionada", () => {
    busqueda.resultados = [
      ubicacion({ clave: "id:564216", nombre: "Bretagne", profundidad: 1, etiqueta: "Región", camino: [EUROPA, EUROPA_OCC, FRANCIA] }),
    ];
    useAppStore.setState({ nivel: "provincia", drillPath: [{ nivel: "ccaa", codigo: CYL.clave }] });
    abrirYEscribir("bretagne");
    fireEvent.click(screen.getByRole("option").querySelector("button")!);
    const s = useAppStore.getState();
    expect(s.nivel).toBe("1");
    expect(s.drillPath).toEqual([{ nivel: "pais", codigo: FRANCIA.clave }]);
    expect(s.seleccion).toEqual({ nivel: "1", codigo: "id:564216" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("un municipio: dentro de su provincia, con el teclado (Enter elige el primero)", () => {
    busqueda.resultados = [
      ubicacion({ clave: "id:283955", nombre: "Burgos", codigo: "09059", profundidad: 3, etiqueta: "Municipio",
        camino: [ESPANA, CYL, { clave: "id:283101", nombre: "Burgos", codigo: "09", esquema: "ine_provincia", profundidad: 2 }] }),
    ];
    abrirYEscribir("burgos");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    const s = useAppStore.getState();
    expect(s.nivel).toBe("municipio");
    expect(s.drillPath).toEqual([{ nivel: "provincia", codigo: "id:283101" }]);
    expect(s.seleccion).toEqual({ nivel: "municipio", codigo: "id:283955" });
  });

  it("un indicador: el dato, por la acción de las fichas (`verDato`)", () => {
    const verDato = vi.fn();
    useAppStore.setState({ verDato });
    const ind: IndicadorHallado = { tipo: "indicador", codigo: "poblacion", nombre: "Población", detalle: "habitantes", exacto: false, prefijo: true };
    busqueda.resultados = [ind];
    abrirYEscribir("pobla");
    fireEvent.click(screen.getByRole("option").querySelector("button")!);
    expect(verDato).toHaveBeenCalledWith({ kind: "indicador", codigo: "poblacion" });
  });
});
