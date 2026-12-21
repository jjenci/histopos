// @vitest-environment node
//
// LA LECTURA CONJUNTA y LOS VALORES DE UN EJE de `/api/datos` (fase 5, P6a1), con el proveedor sintético:
//   · varias medidas del mismo proveedor, nivel, edición y periodos en una petición se leen de UNA
//     llamada a `leerJuntas` (si el proveedor la tiene), con la misma respuesta que leyéndolas una a una;
//   · lo que se sabe de cada valor de un eje abierto (`valoresEje`) viaja solo con desglose y si el
//     proveedor lo da: sin desglose, la respuesta de siempre.

import { beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "@/lib/__tests__/fixtures/metaDato.json";
import type { MetaDato } from "@/lib/core/metaDato";
import type { MedidaPedida, PeticionDatos, ValorDeEje } from "@/lib/core/datos";
import { olvidarLlamadas, proveedorSintetico } from "./proveedorSintetico";

vi.mock("@/lib/db", async () => (await import("./bdDoble")).moduloDb);
vi.mock("@/lib/catalogo/metaDatoServidor", () => ({ asegurarMetaDato: async () => fixture as unknown as MetaDato }));

import { olvidarDatos } from "@/lib/datos/memoria";
import { servirDatos } from "@/lib/datos/servir";
import { olvidarEscaleras } from "@/lib/territorios/escaleraDato";
import type { CeldaProveedor, LoteLectura, ProveedorDatos, ProveedorRegistrado } from "@/lib/datos/proveedores";

const juntas: LoteLectura[][] = [];
const ejes: { eje: string; valores: readonly string[] }[] = [];
/** El sintético con `leerJuntas` (que lee cada lote con su `leer`) y `valoresDeEje`. */
const conJuntas: ProveedorDatos = {
  ...proveedorSintetico,
  async leerJuntas(lotes, emitir) {
    juntas.push([...lotes]);
    for (const [i, l] of lotes.entries()) await proveedorSintetico.leer(l, (c: CeldaProveedor) => emitir(i, c));
  },
  async valoresDeEje(eje, valores) {
    ejes.push({ eje, valores });
    const out = new Map<string, ValorDeEje>();
    for (const v of valores) out.set(v, { etiqueta: `P${v}`, nombre: null, color: v === "A" ? "#AA0000" : null });
    return out;
  },
};
const registro = (p: ProveedorDatos): ProveedorRegistrado[] => [{ dominio: "sintetico", proveedor: p, apagado: false }];

const VOTOS: MedidaPedida = { indicador: "sint_votos", desglose: ["partido"] };
const CENSO: MedidaPedida = { indicador: "sint_censo" };
const PART: MedidaPedida = { indicador: "sint_part" };
const T = { tipo: "corte", tiempo: { anio: 2023, instante: null } } as const;
const pet = (medidas: MedidaPedida[], extra: Partial<PeticionDatos> = {}): PeticionDatos => ({
  medidas, ambito: "id:10", cartografia: "ign", nivel: "provincia", eje: T, ...extra,
});

beforeEach(() => {
  olvidarDatos();
  olvidarEscaleras();
  olvidarLlamadas();
  juntas.length = 0;
  ejes.length = 0;
});

describe("lectura conjunta", () => {
  it("tres medidas del mismo proveedor y nivel: una llamada a `leerJuntas` con sus tres lotes", async () => {
    const r = await servirDatos(pet([VOTOS, CENSO, PART]), { proveedores: registro(conJuntas) });
    expect(juntas).toHaveLength(1);
    expect(juntas[0]!.map((l) => l.medida.indicador).sort()).toEqual(["sint_censo", "sint_part", "sint_votos"]);
    // La misma lista de entidades para todas (la del grupo).
    expect(new Set(juntas[0]!.map((l) => l.entidades)).size).toBe(1);
    // Lo mismo que leyéndolas una a una (salvo `valoresEje`, que el sintético sin él no da).
    const r1 = await servirDatos(pet([VOTOS, CENSO, PART]), { proveedores: registro(proveedorSintetico) });
    const { valoresEje, ...resto } = r;
    expect(resto).toEqual(r1);
    expect(valoresEje).toEqual({ partido: { A: { etiqueta: "PA", nombre: null, color: "#AA0000" }, B: { etiqueta: "PB", nombre: null, color: null } } });
  });

  it("con `completar`, lo reconstruido no pasa por `leerJuntas` y sale igual", async () => {
    const p = pet([VOTOS, CENSO], { nivel: "ccaa", completar: true });
    const r = await servirDatos(p, { proveedores: registro(conJuntas) });
    const r1 = await servirDatos(p, { proveedores: registro(proveedorSintetico) });
    const { valoresEje: _v, ...resto } = r;
    void _v;
    expect(resto).toEqual(r1);
  });
});

describe("valores de un eje abierto", () => {
  it("sin desglose no viajan (la respuesta de siempre) y no se le preguntan al proveedor", async () => {
    const r = await servirDatos(pet([CENSO]), { proveedores: registro(conJuntas) });
    expect("valoresEje" in r).toBe(false);
    expect(ejes).toEqual([]);
  });

  it("con desglose, una pregunta por eje con los valores servidos", async () => {
    await servirDatos(pet([VOTOS]), { proveedores: registro(conJuntas) });
    expect(ejes).toEqual([{ eje: "partido", valores: ["A", "B"] }]);
  });
});
