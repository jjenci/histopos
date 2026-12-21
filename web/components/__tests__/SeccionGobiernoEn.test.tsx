// La sección «Gobierno» de cualquier unidad en el Inspector (tarea 08): lo que pide y lo
// que enseña. La red (`useCeldasDeUnidades`, la celda de la medida `gobierno` desde H7) está
// sustituida: las filas de antes se escriben como celdas con la reserva (`celdaDeGobierno`), que es
// lo mismo que da el proveedor de `/api/datos`.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import SeccionGobiernoEn from "@/lib/dominios/historico/ui/SeccionGobiernoEn";
import { useAppStore } from "@/lib/store";
import { t } from "@/lib/i18n";
import type { GobiernoEn } from "@/lib/queries";
import { celdaDeGobierno } from "@/lib/dominios/historico/__tests__/_celdaDeGobierno";
import { LENTE_GOBIERNO } from "@/lib/dominios/historico/descriptoresLente";

const celdas = (gs: GobiernoEn[]) => new Map(gs.map((g) => [g.clave, celdaDeGobierno(g, "es")] as const));

const gob = vi.hoisted(() => ({
  valor: { porToken: new Map(), cargando: false, error: null } as {
    porToken: Map<string, unknown>; cargando: boolean; error: null;
  },
  pedido: [] as unknown[][],
}));
vi.mock("@/lib/query/useCeldasDeUnidades", () => ({
  useCeldasDeUnidades: (...a: unknown[]) => {
    gob.pedido.push(a);
    return gob.valor;
  },
}));
vi.mock("@/lib/query/useHistorico", () => ({ useHistorico: () => ({ activo: false }) }));

const PUJOL: GobiernoEn = {
  clave: "ccaa:09", entidadId: 2, heredado: false, origen: { id: 2, nombre: "Cataluña" },
  rol: "head_of_government", persona: "Jordi Pujol", qidPersona: "Q458702",
  partido: {
    id: "cdc", nombre: "Convergència Democràtica de Catalunya", sigla: "CDC", color: "#002782",
    posicion: "centro", posicionLabel: "Centro", eje: 0, bloque: "derecha",
  },
  motivoPartido: "fechado", desde: "1980-05-08", hasta: "2003-12-20", precision: "day", cierto: true,
  fuenteMandato: "Wikidata", fuentePartido: "Wikidata", licencias: ["CC0-1.0"],
};

beforeEach(() => {
  gob.pedido = [];
  gob.valor = { porToken: new Map(), cargando: false, error: null };
  useAppStore.setState({ asOf: null, anioEje: 2000, representacion: "areas" });
});
afterEach(cleanup);

describe("SeccionGobiernoEn", () => {
  it("pide la unidad en el año de la cinta y enseña gobernante, partido y fuente", () => {
    gob.valor.porToken = celdas([PUJOL]);
    render(<SeccionGobiernoEn token="ccaa:09" />);
    expect(gob.pedido[0]).toEqual([LENTE_GOBIERNO.deUnidades, ["ccaa:09"], "2000-07-01"]);
    const s = screen.getByTestId("inspector-gobierno-en");
    expect(s.textContent).toContain("Jordi Pujol (CDC, centro)");
    expect(s.textContent).toContain("Jefatura de Gobierno");
    expect(s.textContent).toContain("Wikidata (CC0)");
    expect(s.textContent).not.toContain("unidad superior");
    // La sección es del dominio histórico, en beta: su primera línea lleva la etiqueta.
    expect(within(s).getByText("Jefatura de Gobierno", { exact: false }).textContent).toContain(
      t("dominios.etiquetaBeta.texto"),
    );
  });

  it("si el gobierno viene de la unidad superior, lo dice", () => {
    gob.valor.porToken = celdas([{ ...PUJOL, clave: "provincia:08", entidadId: 3, heredado: true }]);
    render(<SeccionGobiernoEn token="provincia:08" />);
    expect(screen.getByTestId("inspector-gobierno-en").textContent).toContain("Gobierno de Cataluña");
  });

  it("sin celda o sin token no pinta nada", () => {
    const { container, rerender } = render(<SeccionGobiernoEn token="ccaa:01" />);
    expect(container.textContent).toBe("");
    rerender(<SeccionGobiernoEn token={null} />);
    expect(container.textContent).toBe("");
  });
});
