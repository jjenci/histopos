// @vitest-environment node
/**
 * Inventario de casos a medida («nada nuevo a medida», docs/nucleo.md § 9). Recorre la app con
 * las reglas `nucleo/*` (sin `eslint-disable` que valga: `allowInlineConfig: false`), cuenta los
 * casos por regla y fichero y los compara con `trinquete/a-medida.json`. Falla:
 * - si aparece un fichero nuevo con casos (un `eslint-disable` en él no lo salva);
 * - si sube un recuento en un fichero de la lista;
 * - si baja: entonces hay que ejecutar `node scripts/nucleo/trinquete.mjs --bajar` y subir el JSON,
 *   para que el trinquete no pierda lo ganado.
 * El barrido va primero y en serio (patrón de acceso.test.ts): si no recorriera nada, las
 * comparaciones pasarían en falso.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { comparar, leerLista, medir, totales } from "../../scripts/nucleo/trinquete.mjs";

type Recuento = Record<string, Record<string, number>>;

let ficheros = 0;
let medido: Recuento = {};
let lista: Recuento = {};

beforeAll(async () => {
  ({ ficheros, recuento: medido } = await medir());
  lista = leerLista();
}, 120_000);

describe("inventario de casos a medida", () => {
  it("el barrido recorre la app entera y encuentra los casos de siempre", () => {
    expect(ficheros).toBeGreaterThanOrEqual(600);
    // La lista nació con 137 entradas en 120 ficheros: si el barrido no viera nada, aquí se nota.
    expect(totales(medido).entradas).toBeGreaterThan(0);
  });

  it("ningún fichero nuevo con casos a medida", () => {
    expect(comparar(lista, medido).nuevos).toEqual([]);
  });

  it("ningún recuento sube", () => {
    expect(comparar(lista, medido).suben).toEqual([]);
  });

  it("ningún recuento baja sin bajar la lista (node scripts/nucleo/trinquete.mjs --bajar)", () => {
    expect(comparar(lista, medido).bajan).toEqual([]);
  });
});
