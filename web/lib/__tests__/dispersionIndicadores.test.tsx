/**
 * La Dispersión de dos indicadores (generalización, fase 2, E11; UI-20): era del dominio
 * electoral (sus ejes solo admitían métricas electorales y el panel desaparecía con un indicador)
 * y ahora es del núcleo: sus ejes son cualquier dato numérico que se pueda pintar con lo que se
 * mira (`kindsDispersion`). Con un indicador en el mapa arranca con él en un eje y, en el otro,
 * el primer indicador destacado del catálogo que publique en el nivel que se mira, en su primera
 * expresión destacada con datos ahí (o su expresión por defecto, o cualquiera suya con datos):
 * con la población por provincias, el PIB en euros; por países, la primera destacada del PIB. La
 * nube sale con los pares de las provincias que tienen los dos. Sin pares, el panel dice por qué.
 *
 * Con el punto único real (`TerritoryDataProvider`) y la red doblada del «mismo valor»
 * (`_mismoValor.ts`): población y PIB por provincia en 2023 (Ávila no tiene PIB). Los destacados
 * son los de la foto de metadatos (`fixtures/metaDato.json`: población, PIB, IPC…) y lo que
 * publica cada expresión, la foto del catálogo (`_catalogoPibPoblacion.ts`).
 */
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { TerritoryDataProvider } from "@/lib/query/TerritoryDataProvider";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { MEDIDA_RESULTADO } from "@/lib/dominios/electoral/resultado";
import ScatterPanel, { ejesPorDefecto, kindsDispersion } from "@/components/panels/ScatterPanel";
import { destacadasDe, indicadoresPorOrdenDestacado } from "@/lib/core/destacadas";
import { pearson } from "@/components/charts/stats";
import { formatearFijo } from "@/lib/i18n/formato";
import { instalarRedDoble, trasCalma } from "./_redDoble";
import { aplicar, INICIAL, POBLACION_TOTAL, pib, pob, responderMismoValor } from "./_mismoValor";
import { PIB, POBLACION } from "./_catalogoPibPoblacion";
import { claveDimensiones } from "@/lib/core/etiquetaIndicador";
import type { IndicadorDisponible } from "@/lib/types";

/** La foto del catálogo: el PIB y la población con sus expresiones y dónde publica cada una. */
const FICHAS: readonly IndicadorDisponible[] = [PIB, POBLACION];
/** El PIB en euros corrientes, total: la primera expresión del PIB que publica por provincia. */
const PIB_EUR = { conversion: "ninguna", moneda: "EUR", normalizacion: "total", precios: "corrientes" };

/** ¿Publica esta expresión del indicador en el nivel, según la foto? */
function publica(ficha: IndicadorDisponible, dims: Record<string, string> | undefined, nivel: string): boolean {
  const e = ficha.expresiones.find((x) => claveDimensiones(x.dimensiones) === claveDimensiones(dims));
  return !!e?.niveles.some((n) => n.nivel === nivel && n.periodos.length > 0);
}

beforeEach(() => {
  // La nube mide su caja (`useElementSize`); jsdom no trae ResizeObserver.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
});

async function montar(responder: (url: string) => { status: number; cuerpo: unknown } | null = responderMismoValor) {
  const red = instalarRedDoble(responder);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const r = render(
    <QueryClientProvider client={qc}>
      <TerritoryDataProvider>
        <ScatterPanel />
      </TerritoryDataProvider>
    </QueryClientProvider>,
  );
  await trasCalma(qc);
  return { ...r, qc, red };
}

/** Los dos selectores de indicador, en el orden en que se pintan: Y y X. */
const selectoresIndicador = () => screen.getAllByTitle("Indicador") as HTMLSelectElement[];

describe("la Dispersión con indicadores", () => {
  it("se monta con dos indicadores y pinta la nube de los pares que hay", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL });
    const { container } = await montar();

    // Arranca con el dato del mapa en el eje X y el PIB (el siguiente destacado, en una expresión
    // que publica por provincia) en el Y.
    const [y, x] = selectoresIndicador();
    expect(x.value).toBe("poblacion");
    expect(y.value).toBe("pib");

    // Burgos, Madrid y Palencia tienen los dos; Ávila no tiene PIB y se queda fuera.
    const pares = Object.keys(pib).filter((c) => c in pob);
    expect(pares).toHaveLength(3);
    expect(container.textContent).toContain(`${pares.length} puntos`);
    // Y la correlación de los dos, con la población en X y el PIB en Y.
    const r = pearson(pares.map((c) => ({ x: pob[c], y: pib[c] })));
    expect(r).not.toBeNull();
    expect(container.textContent).toContain(`r = ${formatearFijo(r!, 2, "es")}`);
    expect(container.textContent).not.toContain("Sin pares válidos");
  });

  it("el PIB del eje Y se pide en una expresión con datos por provincia (en euros), y la nube tiene puntos", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL });
    // Como en la BD: por provincia, el PIB solo está en euros; en sus destacadas (USD, int$), nada.
    const soloEnEuros = (url: string) => {
      const u = new URL(url, "http://doble");
      const dim = u.searchParams.get("dim");
      if (u.pathname === "/api/indicadores" && u.searchParams.get("indicador") === "pib" && !dim?.includes('"EUR"')) {
        return { status: 200, cuerpo: { items: [], periodo: "2023", licencia: null } };
      }
      return responderMismoValor(url);
    };
    const { red, container } = await montar(soloEnEuros);
    // El punto único pide `/api/datos` (D6a): la expresión viaja en la medida (`m=`, JSON canónico).
    const delPib = red.pedidas()
      .filter((u) => u.startsWith("/api/datos?"))
      .map((u) => JSON.parse(new URLSearchParams(u.slice(u.indexOf("?") + 1)).get("m")!) as { indicador: string; dimensiones?: object })
      .filter((m) => m.indicador === "pib");
    const enOrden = (o: object) => JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1))));
    expect(delPib.some((m) => !!m.dimensiones && enOrden(m.dimensiones) === enOrden(PIB_EUR))).toBe(true);
    expect(container.textContent).toContain("3 puntos");
    expect(container.textContent).not.toContain("no tiene valores");
  });

  it("sin pares dice por qué: un eje sin valores en este nivel", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL });
    // Como en la BD: la expresión destacada del PIB no se publica por provincia.
    const sinPib = (url: string) => {
      const u = new URL(url, "http://doble");
      if (u.pathname === "/api/indicadores" && u.searchParams.get("indicador") === "pib") {
        return { status: 200, cuerpo: { items: [], periodo: "2023", licencia: null } };
      }
      return responderMismoValor(url);
    };
    const { container } = await montar(sinPib);
    expect(container.textContent).toContain("0 puntos");
    expect(container.textContent).toContain("no tiene valores en este nivel");
  });

  it("sus ejes son el indicador con un dato, y además las medidas electorales con una elección", () => {
    expect(kindsDispersion(null)).toEqual(["indicador"]);
    const conEleccion = kindsDispersion("electoral");
    expect(conEleccion).toContain("indicador");
    expect(conEleccion).toContain("pct_votos");
  });

  it("arranca con los de siempre con una elección (participación y censo) y con el dato del mapa con un indicador", () => {
    expect(ejesPorDefecto(MEDIDA_RESULTADO, "electoral")).toEqual([{ kind: "participacion" }, { kind: "censo" }]);
    expect(ejesPorDefecto({ kind: "pct_votos", sigla: "PP" }, "electoral")).toEqual([
      { kind: "participacion" },
      { kind: "censo" },
    ]);
    // Con un indicador: el del mapa y el siguiente destacado del catálogo que no es él, en su
    // primera expresión destacada (con la población, el PIB; con el PIB, la población).
    const [codigo1, codigo2] = indicadoresPorOrdenDestacado();
    expect([codigo1, codigo2]).toEqual(["poblacion", "pib"]);
    const enSuDestacada = (codigo: string) => ({ kind: "indicador", codigo, dimensiones: destacadasDe(codigo)[0].dimensiones });
    const poblacion = { kind: "indicador" as const, codigo: "poblacion", dimensiones: { normalizacion: "total" } };
    expect(ejesPorDefecto(poblacion, null)).toEqual([poblacion, enSuDestacada("pib")]);
    expect(ejesPorDefecto({ kind: "indicador", codigo: "pib" }, null)).toEqual([
      { kind: "indicador", codigo: "pib" },
      enSuDestacada("poblacion"),
    ]);
    // Sin dato, un indicador: nunca una medida de un dominio que no se mira.
    expect(ejesPorDefecto(null, null)?.every((m) => m.kind === "indicador")).toBe(true);
  });

  describe("el otro eje, en una expresión que publique en el nivel (la foto del catálogo)", () => {
    const poblacion = { kind: "indicador" as const, codigo: "poblacion", dimensiones: { normalizacion: "total" } };
    const ejeY = (nivel: string, fichas: readonly IndicadorDisponible[] = FICHAS) =>
      ejesPorDefecto(poblacion, null, { fichas, nivel })![1] as { kind: string; codigo: string; dimensiones?: Record<string, string> };

    it("con la población por provincias: el PIB en una expresión con datos por provincia (en euros)", () => {
      // Ninguna destacada del PIB, ni su expresión por defecto, publica por provincia.
      for (const d of destacadasDe("pib")) expect(publica(PIB, d.dimensiones, "provincia"), d.id).toBe(false);
      const y = ejeY("provincia");
      expect(y.codigo).toBe("pib");
      expect(publica(PIB, y.dimensiones, "provincia")).toBe(true);
      expect(y.dimensiones).toEqual(PIB_EUR);
    });

    it("con la población por países: la primera destacada del PIB, que publica por países", () => {
      const primera = destacadasDe("pib")[0];
      expect(publica(PIB, primera.dimensiones, "pais")).toBe(true);
      expect(ejeY("pais")).toEqual({ kind: "indicador", codigo: "pib", dimensiones: primera.dimensiones });
    });

    it("un indicador posterior que publique en su destacada o su defecto gana a otra expresión del PIB", () => {
      // Un IPC sin expresiones que publica por provincia (por sus variantes): va antes que el PIB
      // en euros, que no es ni destacada ni la expresión por defecto del PIB.
      const ipc: IndicadorDisponible = {
        codigo: indicadoresPorOrdenDestacado()[2], nombre: "IPC", unidad: null, expresiones: [], fuentes: [],
        variantes: [{ clave: "", label: "Total", metadata: {}, niveles: [{ nivel: "provincia", periodos: ["2023"] }] }],
      };
      expect(ejeY("provincia", [...FICHAS, ipc])).toEqual({ kind: "indicador", codigo: ipc.codigo });
    });

    it("si ningún destacado publica en el nivel, el PIB en su primera destacada (y el panel dice que no tiene valores)", () => {
      expect(ejeY("seccion")).toEqual({ kind: "indicador", codigo: "pib", dimensiones: destacadasDe("pib")[0].dimensiones });
    });

    it("sin el catálogo todavía, también la primera destacada", () => {
      expect(ejeY("provincia", [])).toEqual({ kind: "indicador", codigo: "pib", dimensiones: destacadasDe("pib")[0].dimensiones });
    });
  });

  it("con una elección, un eje electoral elegido no sobrevive al pasar a un indicador", async () => {
    const dato = { ...DATO_INICIAL, metrica: MEDIDA_RESULTADO };
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL });
    useAppStore.setState({ dato, datosSeleccion: [dato], datoEnMapa: 0, lens: { kind: "ganador" } });
    const { qc, container } = await montar();
    // Los de siempre: ningún selector de indicador, los dos ejes son electorales.
    expect(screen.queryAllByTitle("Indicador")).toHaveLength(0);

    // Al pasar a un indicador, los ejes electorales no se pueden pintar: se usan los de por defecto.
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL });
    await trasCalma(qc);
    expect(selectoresIndicador()).toHaveLength(2);
    expect(container.textContent).not.toMatch(/Participación|Censo/);
  });
});
