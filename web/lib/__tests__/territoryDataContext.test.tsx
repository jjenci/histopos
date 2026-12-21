// `useTerritoryData()` bajo `TerritoryDataProvider`: lee el resultado compartido del
// contexto en vez de recorrer el pipeline por su cuenta. El pipeline real no se monta
// aquí (necesita store, jerarquía y consultas); basta con comprobar que, con un valor en
// el contexto, el hook lo devuelve tal cual —la MISMA referencia para todos—.

import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import {
  TerritoryDataContext,
  useTerritoryData,
  type TerritoryData,
} from "@/lib/query/useTerritoryData";

describe("useTerritoryData con provider", () => {
  it("devuelve el valor compartido del contexto, sin copias", () => {
    const valor = { items: [], loading: false } as unknown as TerritoryData;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <TerritoryDataContext.Provider value={valor}>{children}</TerritoryDataContext.Provider>
    );
    const a = renderHook(() => useTerritoryData(), { wrapper });
    const b = renderHook(() => useTerritoryData(), { wrapper });
    expect(a.result.current).toBe(valor);
    expect(b.result.current).toBe(valor);
  });
});
