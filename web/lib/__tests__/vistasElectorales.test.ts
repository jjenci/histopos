// La lista corta del comparador para la fase 5 (`e2e/vistas-electorales.txt`, P0; ampliada en P0b): 45 ids
// que existen en `e2e/vistas-comparar.json`, sin repetir, 40 electorales y 5 de control, y entre las
// electorales cada familia que la fase 5 cambia por dentro: las cuatro lentes con el color del mapa, los
// paneles (Reparto, Pactos, Series electoral) y los escenarios de una simulación con Reparto abierto.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const E2E = path.join(__dirname, "..", "..", "e2e");
const ids = readFileSync(path.join(E2E, "vistas-electorales.txt"), "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"));
interface Vista {
  id: string;
  url: string;
  acciones?: Array<Record<string, unknown>>;
  paneles?: boolean;
  mapa?: boolean;
  inspector?: boolean;
}
const vistas = (JSON.parse(readFileSync(path.join(E2E, "vistas-comparar.json"), "utf8")) as { vistas: Vista[] }).vistas;
const porId = new Map(vistas.map((v) => [v.id, v]));
const lista = () => ids.map((id) => porId.get(id)!);
const pulsa = (v: Vista, nombre: string) =>
  (v.acciones ?? []).some((a) => (a.pulsar as { nombre?: string } | undefined)?.nombre === nombre);

describe("e2e/vistas-electorales.txt", () => {
  it("son 45 ids, sin repetir, todos de vistas-comparar.json y sin `|` (el separador de --vistas)", () => {
    expect(ids).toHaveLength(45);
    expect(new Set(ids).size).toBe(45);
    for (const id of ids) {
      expect(porId.has(id), id).toBe(true);
      expect(id).not.toContain("|");
    }
  });

  it("40 piden el resultado electoral o el mapa político y 5 son de control", () => {
    const electoral = ids.filter((id) => /d=resultado|l=politico/.test(porId.get(id)!.url));
    expect(electoral).toHaveLength(40);
  });

  it("las cuatro lentes del resultado, con el color de cada unidad", () => {
    for (const lente of ["ganador", "ganador-gradual", "participacion", "podio"]) {
      expect(lista().some((v) => v.mapa && new RegExp(`[?&]l=${lente}(&|:|$)`).test(v.url)), lente).toBe(true);
    }
  });

  it("los paneles leídos: Reparto, Pactos, Series electoral y el Inspector con el resultado", () => {
    const conPaneles = lista().filter((v) => v.paneles);
    expect(conPaneles.some((v) => pulsa(v, "Reparto"))).toBe(true);
    expect(conPaneles.some((v) => pulsa(v, "Pactos"))).toBe(true);
    expect(conPaneles.some((v) => /[?&]panel=series/.test(v.url) && /d=resultado/.test(v.url))).toBe(true);
    expect(lista().some((v) => v.inspector && /d=resultado/.test(v.url))).toBe(true);
  });

  it("los escenarios de una simulación (swing, trasvase, edición), con Reparto abierto y el mapa", () => {
    const escenarios = lista().filter((v) => pulsa(v, "+ Nueva simulación") && pulsa(v, "Reparto") && v.paneles && v.mapa);
    expect(escenarios.length).toBeGreaterThanOrEqual(8);
    expect(escenarios.filter((v) => (v.acciones ?? []).some((a) => "control" in a)).length).toBeGreaterThanOrEqual(3);
  });
});
