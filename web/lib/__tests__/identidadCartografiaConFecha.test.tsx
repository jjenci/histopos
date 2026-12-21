// IDENTIDAD DE LO QUE ENTREGA EL PUNTO ÚNICO CON UNA CARTOGRAFÍA CON FECHA (fase 4, D9; regla «Refactores del
// punto único: identidad de los memos», 2026-11-25). D9 hace que «esta cartografía tiene fecha» lo diga la BD
// (`lib/core/cartografias.ts`) y no dos listas escritas a mano: `useTerritoryData` y lo que cuelga de él
// (la geometría, los padres, las filas, el enriquecedor del mapa) no pueden recalcularse más veces que
// antes. Aquí se cuentan los cambios de identidad de esas salidas en el mapa de OHM de 1900 y en el de
// Cliopatria de 1500 al cargar, mover la cinta tres veces, cambiar de dato, pasar a una cartografía de hoy
// y volver, y repintar sin cambios, con la red doblada. Los números son los de la base de D9 (16b986ac,
// con las listas), medidos con este mismo test en una copia de ese árbol: el mismo recuento.

import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRef, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { instalarRedDoble, responder, trasCalma } from "./_redDoble";
import { CASOS, INICIAL, aplicarCaso } from "./_casosPuntoUnico";

const CLAVES = ["geom", "padresGeom", "items", "itemsBase", "filasNivel", "paisItems", "enriquecer"] as const;
type Cuenta = Record<(typeof CLAVES)[number], number>;

/** Mover la cinta como lo hace `useEjeTiempo` en un mapa con año (el único escritor del tiempo, D8). */
function cinta(anio: number) {
  return () => {
    const s = useAppStore.getState();
    s.setTiempo({
      tipo: "cinta", anio,
      ctx: { historicoActivo: true, periodo: s.dato.periodo, asOf: s.asOf, anioEje: s.anioEje, dominio: null },
    });
  };
}

async function contar(pasos: Array<() => void>): Promise<Cuenta[]> {
  instalarRedDoble(responder);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const cuenta = Object.fromEntries(CLAVES.map((k) => [k, 0])) as Cuenta;
  const { unmount, rerender } = renderHook(
    () => {
      const v = useTerritoryData();
      const mapa = useDatoActivo();
      const previos = useRef<Partial<Record<keyof Cuenta, unknown>>>({});
      const valores: Record<keyof Cuenta, unknown> = {
        geom: v.geom, padresGeom: v.padresGeom, items: v.items, itemsBase: v.itemsBase, filasNivel: v.filasNivel,
        paisItems: v.paisItems, enriquecer: mapa.enriquecer,
      };
      for (const k of CLAVES) {
        if (k in previos.current && previos.current[k] === valores[k]) continue;
        previos.current[k] = valores[k];
        cuenta[k]++;
      }
    },
    { wrapper },
  );
  const fotos: Cuenta[] = [];
  try {
    await trasCalma(qc);
    fotos.push({ ...cuenta });
    for (const paso of pasos) {
      act(paso);
      await trasCalma(qc);
      fotos.push({ ...cuenta });
    }
    rerender();
    await trasCalma(qc);
    fotos.push({ ...cuenta });
    return fotos;
  } finally {
    unmount();
    qc.clear();
  }
}

beforeEach(() => {
  useAppStore.setState(INICIAL, true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
});

describe("identidad de la salida del punto único con una cartografía con fecha (D9: igual que con las listas)", () => {
  for (const prefijo of ["pais · openhistoricalmap 1900", "pais · cliopatria 1500"]) {
    it(`${prefijo}: cargar, la cinta tres veces, otro dato, a la de hoy y vuelta, repintar`, async () => {
      const caso = CASOS.find((c) => c.id.startsWith(prefijo))!;
      const fuente = caso.fuenteFronteras!;
      const anio = Number(caso.asOf);
      aplicarCaso(caso);
      const fotos = await contar([
        cinta(anio - 1),
        cinta(anio - 4),
        cinta(anio - 2),
        () => useAppStore.getState().setDato({ metrica: { kind: "indicador", codigo: "pib" } }),
        () => useAppStore.getState().setFuenteFronteras("natural_earth"),
        () => useAppStore.getState().setFuenteFronteras(fuente),
      ]);
      expect(useAppStore.getState().fuenteFronteras).toBe(fuente);
      expect(fotos).toMatchSnapshot();
    }, 60_000);
  }
});
