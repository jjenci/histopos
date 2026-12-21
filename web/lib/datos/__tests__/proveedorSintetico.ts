// Un PROVEEDOR DE DATOS SINTÉTICO (fase 5, P1): un dominio que no existe, con sus medidas en memoria,
// para probar que el núcleo le delega y le aplica lo suyo (agregación, licencia, tope, desglose).
// Solo publica en provincias (`bdDoble.ts`), en una elección: `2023-07-23`.
//
//   · `sint_votos`: suma; se abre por `partido`.
//   · `sint_censo`: suma (el peso de la participación).
//   · `sint_part`: media ponderada por `sint_censo`.
//   · `sint_indice`: no se agrega.
//   · `sint_cerrada`: suma, con una licencia que no deja redistribuir (un 451).

import type { IndicadorAgg } from "@/lib/core/metaDato";
import type { CeldaProveedor, Disponible, LoteLectura, MedidaDeProveedor, PreguntaPeriodos, ProveedorDatos } from "../proveedores";
import { P1, P2, P3 } from "./bdDoble";

export const FECHA = "2023-07-23";
const ABIERTA = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" as const };
const CERRADA = { ...ABIERTA, redistribuible: false };

/** Votos por provincia y partido. */
export const VOTOS: Record<number, Record<string, number>> = {
  [P1]: { A: 10, B: 5 },
  [P2]: { A: 1, B: 4 },
  [P3]: { A: 7 },
};
export const CENSO: Record<number, number> = { [P1]: 100, [P2]: 300, [P3]: 50 };
export const PART: Record<number, number> = { [P1]: 0.5, [P2]: 0.7, [P3]: 0.9 };

const REGLAS: Record<string, IndicadorAgg> = {
  sint_votos: { modo: "suma" },
  sint_censo: { modo: "suma" },
  sint_part: { modo: "media_ponderada", peso: "sint_censo" },
  sint_indice: { modo: "no_agregable" },
  sint_cerrada: { modo: "suma" },
};

/** Lo que el núcleo le pidió: para comprobar que se le delega (y que, apagado, nada). */
export const llamadas = { periodos: [] as PreguntaPeriodos[], leer: [] as LoteLectura[] };

/** Cuántas filas por celda dice traer con desglose (para el tope). */
export const ajustes = { valoresPorCelda: 2 };

export function olvidarLlamadas(): void {
  llamadas.periodos = [];
  llamadas.leer = [];
  ajustes.valoresPorCelda = 2;
}

function valoresDe(m: MedidaDeProveedor, entidad: number): CeldaProveedor[] {
  const base = { entidad, periodo: FECHA };
  switch (m.indicador) {
    case "sint_votos":
    case "sint_cerrada": {
      const porPartido = VOTOS[entidad] ?? {};
      if (m.pedida.desglose?.includes("partido")) {
        return Object.entries(porPartido).map(([partido, valor]) => ({ ...base, valor, dimensiones: { partido } }));
      }
      return [{ ...base, valor: Object.values(porPartido).reduce((a, b) => a + b, 0) }];
    }
    case "sint_censo":
      return [{ ...base, valor: CENSO[entidad]! }];
    case "sint_part":
    case "sint_indice":
      return [{ ...base, valor: PART[entidad]! }];
    default:
      return [];
  }
}

export const proveedorSintetico: ProveedorDatos = {
  id: "sintetico",
  sirve: (indicador, nivel) => indicador in REGLAS && (nivel === undefined || nivel === "provincia"),
  regla: (indicador) => REGLAS[indicador] ?? { modo: "no_agregable" },
  peso: (m) => {
    const r = REGLAS[m.indicador];
    return r?.modo === "media_ponderada" ? { pedida: { indicador: r.peso }, indicador: r.peso, dimensiones: undefined } : null;
  },
  desglosables: (indicador) => (indicador === "sint_votos" || indicador === "sint_cerrada" ? ["partido"] : []),
  async periodos(p): Promise<Disponible> {
    llamadas.periodos.push(p);
    const cerrada = p.medida.indicador === "sint_cerrada";
    return {
      frecuencia: "diaria",
      ediciones: [{
        sourceId: cerrada ? "sint_cerrada_v1" : "sint_v1",
        dataset: "sint",
        nombre: "Elecciones sintéticas",
        flags: cerrada ? CERRADA : ABIERTA,
        unidad: null,
        periodos: p.niveles.filter((n) => n === "provincia").map((nivel) => ({ nivel, periodo: FECHA, fecha: FECHA })),
      }],
      ...(p.medida.pedida.desglose?.length ? { valoresPorCelda: ajustes.valoresPorCelda } : {}),
    };
  },
  async leer(l, emitir) {
    llamadas.leer.push(l);
    if (l.nivel !== "provincia" || !l.periodos.includes(FECHA)) return;
    // En desorden a propósito: el orden de la respuesta lo pone el núcleo.
    for (const e of [...l.entidades].reverse()) for (const c of valoresDe(l.medida, e)) emitir(c);
  },
};
