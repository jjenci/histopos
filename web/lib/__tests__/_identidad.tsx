// Cuántas veces cambia la IDENTIDAD de lo que se pinta (`geom`) y de la capa de padres (`padresGeom`) del
// punto único cuando, con la vista ya cargada, cambia el dato (otro indicador, el resultado electoral, y
// vuelta). El mapa vuelve a subir la colección entera (`setData`) cada vez que cambia de identidad, así que
// cambiar de dato no debe tocarlas: la geometría no depende del dato (fase 3, C9d, ronda 1).

import { act, renderHook, waitFor } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { expect } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import type { TerritoryData } from "@/lib/query/useTerritoryData";

type Dato = typeof DATO_INICIAL;

/** Los datos que se ponen uno tras otro con la vista ya cargada: otro indicador, el resultado y vuelta. */
export const DATOS_SUCESIVOS: Dato[] = [
  { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "poblacion" }, dimensiones: null, periodo: "2020" },
  { ...DATO_INICIAL, metrica: { kind: "resultado" } },
  { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "pib" }, dimensiones: null, periodo: "2020" },
];

/**
 * Hasta que la red se calma (todas las consultas han salido y vuelto) o, como mucho, un segundo y medio:
 * la red doblada de algunos tests no contesta lo que el dato nuevo pide (sus resultados), y eso no cambia
 * la geometría.
 */
async function calma(qc: QueryClient) {
  const hasta = Date.now() + 1500;
  while (Date.now() < hasta && qc.isFetching() > 0) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 30));
}

/**
 * Pinta la vista con `usar`, espera a que cargue y se calme, y pone los datos de `datos` (por defecto,
 * `DATOS_SUCESIVOS`) uno tras otro. Devuelve cuántas veces cambiaron de identidad `geom` y `padresGeom` DESPUÉS de cargar, y la
 * vista del final (para comprobar que lo que se mira estaba de verdad pintado).
 */
export async function cambiosDeIdentidad(
  usar: () => TerritoryData,
  {
    wrapper,
    qc,
    datos = DATOS_SUCESIVOS,
  }: { wrapper: (p: { children: ReactNode }) => ReactNode; qc: QueryClient; datos?: readonly Dato[] },
): Promise<{ geom: number; padres: number; vista: TerritoryData }> {
  let geom: unknown = null;
  let padres: unknown = null;
  let cambiosGeom = 0;
  let cambiosPadres = 0;
  const { result } = renderHook(
    () => {
      const td = usar();
      if (td.geom !== geom) {
        cambiosGeom++;
        geom = td.geom;
      }
      if (td.padresGeom !== padres) {
        cambiosPadres++;
        padres = td.padresGeom;
      }
      return td;
    },
    { wrapper },
  );
  await waitFor(() => expect(result.current.loading).toBe(false));
  await calma(qc);
  const antes = { geom: cambiosGeom, padres: cambiosPadres };
  for (const dato of datos) {
    act(() => useAppStore.setState({ dato }));
    await new Promise((r) => setTimeout(r, 100));
    await calma(qc);
  }
  return { geom: cambiosGeom - antes.geom, padres: cambiosPadres - antes.padres, vista: result.current };
}
