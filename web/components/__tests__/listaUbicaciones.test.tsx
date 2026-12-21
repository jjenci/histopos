import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import { describe, it, expect, vi, afterEach } from "vitest";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { render, screen, cleanup } from "@testing-library/react";
import ListaUbicaciones, { type FilaUbicacion } from "@/components/panels/ListaUbicaciones";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { reconstruido } from "@/lib/core/procedencia";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

afterEach(cleanup);

// Con su bloque electoral entero: la participación se lee del resultado (`esResultado`).
const SEVILLA = conBloque({
  clave: "41",
  nombre: "Sevilla",
  ganador: null,
  partidos: [],
  participacion: { censo: 1000, votantes: 700, validos: 690, blancos: 5, nulos: 10, pct: 0.7 },
} as unknown as ResultadoPlano) as ResultadoAmbito;

const FILAS: FilaUbicacion[] = [{ codigo: "41", item: SEVILLA }];

/**
 * Las columnas tras la del dato las pone el llamante (UI-31): la lista la comparten Grupos
 * (con sus unidades del escenario) e Inspector, y una columna de participación cableada
 * salía mirando el PIB del FMI. Ahora son medidas por parámetro: las del dominio que se
 * mira (`useColumnasLista`; mirando una elección, la participación).
 */
const PARTICIPACION = [{ kind: "participacion" as const }];

describe("ListaUbicaciones · columnas por parámetro", () => {
  it("sin columnas no se pinta ninguna (el fallo barato es quedarse sin las de un dominio)", () => {
    render(
      <ListaUbicaciones filas={FILAS} titulo="Ubicaciones" metrica={null} onVer={vi.fn()} />,
    );
    expect(screen.queryByText("70,0 %")).toBeNull();
  });

  it("se pinta cuando el llamante la pide, con el formato de su medida", () => {
    render(
      <ListaUbicaciones
        filas={[...FILAS, { codigo: "99", item: null }]}
        titulo="Ubicaciones"
        metrica={null}
        columnas={PARTICIPACION}
        onVer={vi.fn()}
      />,
    );
    expect(screen.getByText("70,0 %")).toBeTruthy();
    // Sin fila, «—».
    expect(screen.getByText("—")).toBeTruthy();
  });

  it("sin participación la rejilla pierde una columna, no la deja vacía", () => {
    const { container } = render(
      <ListaUbicaciones filas={FILAS} titulo="Ubicaciones" metrica={null} onVer={vi.fn()} />,
    );
    // Nombres de clase LITERALES (Tailwind lee el fuente, no ejecuta el código): si
    // alguien vuelve a componerlos con `${...}`, la fila se queda sin rejilla.
    expect(container.querySelector(".grid-cols-\\[1fr_auto\\]")).toBeTruthy();
  });

  it("con una columna y «×» la rejilla llega a cuatro columnas; con dos, a cinco", () => {
    const { container } = render(
      <ListaUbicaciones
        filas={FILAS}
        titulo="Ubicaciones"
        metrica={null}
        columnas={PARTICIPACION}
        onQuitar={vi.fn()}
        onVer={vi.fn()}
      />,
    );
    expect(container.querySelector(".grid-cols-\\[1fr_auto_auto_auto\\]")).toBeTruthy();
    cleanup();
    const otra = render(
      <ListaUbicaciones
        filas={FILAS}
        titulo="Ubicaciones"
        metrica={null}
        columnas={[...PARTICIPACION, { kind: "censo" }]}
        onQuitar={vi.fn()}
        onVer={vi.fn()}
      />,
    );
    expect(otra.container.querySelector(".grid-cols-\\[1fr_auto_auto_auto_auto\\]")).toBeTruthy();
    // El censo, con el formato de su medida (en español, los miles de cuatro cifras no se agrupan).
    expect(screen.getByText("1000")).toBeTruthy();
  });
});

describe("ListaUbicaciones · reconstruidos por clave efectiva", () => {
  it("cuenta los reconstruidos de una expresión que no es la de defecto", () => {
    const dims = { normalizacion: "per_capita", moneda: "USD" };
    const clave = claveEfectiva("pib", dims);
    const item = conColumnas({
      ...SEVILLA,
      indicadores: { [clave]: 30_000 },
      indicadoresProcedencia: { [clave]: reconstruido({ nivelOrigen: "municipio", nHijos: 2, nHijosTotal: 3 }) },
    }) as ResultadoAmbito;
    render(
      <ListaUbicaciones
        filas={[{ codigo: "41", item }]}
        titulo="Ubicaciones"
        metrica={{ kind: "indicador", codigo: "pib", dimensiones: dims }}
        onVer={vi.fn()}
      />,
    );
    expect(screen.getByText("≈ 1 de 1 reconstruidos")).toBeTruthy();
  });
});
