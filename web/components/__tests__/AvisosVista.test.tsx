import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import type { Fila } from "@/lib/core/fila";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { render, screen, cleanup, act } from "@testing-library/react";
import type { ResolucionFuente, MotivoSustitucion } from "@/lib/core/resolucionFuente";
import { textoAvisoPeriodo, textoAvisoUbicacion, textoAvisoVista, textoResumenMapa } from "@/lib/core/avisoPeriodo";
import { anunciarUbicaciones, useCanalUbicaciones } from "@/lib/map/modoUbicaciones";

// La región de avisos del lienzo (§9.3, punto 3). El texto lo construye una función
// pura (la misma que dará el `aria-valuetext` de la cinta); el componente decide CUÁNDO
// hablar: con el dato llegado y la vista quieta 600 ms. Los hooks se sustituyen por un
// estado que el test mueve a mano.

describe("textoAvisoPeriodo", () => {
  it("año · fuente · cobertura", () => {
    expect(
      textoAvisoPeriodo({ periodo: "2022", fuente: "Eurostat", cobertura: { conDato: 19, total: 19 } }),
    ).toBe("2022 · Eurostat · 19 de 19 con dato");
  });

  it("la cobertura se escribe con el formato del idioma", () => {
    expect(
      textoAvisoPeriodo({ periodo: "2024", fuente: "INE", cobertura: { conDato: 8095, total: 81310 } }),
    ).toBe("2024 · INE · 8095 de 81.310 con dato");
  });

  it("dice a qué fuente sustituye y por qué", () => {
    const con = (motivo: MotivoSustitucion) =>
      textoAvisoPeriodo({ periodo: "2023", fuente: "INE", sustituye: { fuente: "Eurostat", motivo } });
    expect(con("no_cubre_anio")).toBe("2023 · sin dato en Eurostat, se usa INE");
    expect(con("no_cubre_nivel")).toBe("2023 · Eurostat no publica a este nivel, se usa INE");
    expect(con("no_disponible")).toBe("2023 · Eurostat ya no publica este dato, se usa INE");
  });

  it("sin dato no nombra fuente ni cuenta nada", () => {
    expect(
      textoAvisoPeriodo({ periodo: "1700", fuente: "Maddison", sinDato: true, cobertura: { conDato: 0, total: 52 } }),
    ).toBe("1700 · sin dato");
  });

  it("sin fuente (una elección, la lente Gobierno) solo el periodo", () => {
    expect(textoAvisoPeriodo({ periodo: "Generales 2023" })).toBe("Generales 2023");
    // Una vista sin ubicaciones no tiene cobertura que contar.
    expect(textoAvisoPeriodo({ periodo: "2022", fuente: "INE", cobertura: { conDato: 0, total: 0 } })).toBe(
      "2022 · INE",
    );
  });

  it("al cambiar de dato o de nivel, la vista entera; el resumen para el lienzo", () => {
    const vista = {
      dato: "Paro",
      nivel: "Provincias",
      periodo: { periodo: "2024", fuente: "INE", cobertura: { conDato: 52, total: 52 } },
    };
    expect(textoAvisoVista(vista)).toBe("Ahora: Paro por provincias, 2024 · INE · 52 de 52 con dato");
    expect(textoResumenMapa(vista)).toBe("Mapa: Paro por provincias. 2024 · INE · 52 de 52 con dato.");
    // Una sigla no se pasa a minúscula.
    expect(textoAvisoVista({ ...vista, nivel: "CCAA" })).toMatch(/^Ahora: Paro por CCAA,/);
  });
});

describe("textoAvisoUbicacion", () => {
  it("nombre y nivel · valor · fuente y periodo · puesto en el orden (§9.3, punto 2)", () => {
    expect(
      textoAvisoUbicacion({
        nombre: "Soria",
        nivel: "Provincia",
        valor: "9,8 %",
        periodo: { periodo: "2024", fuente: "INE" },
        posicion: { indice: 3, total: 52 },
      }),
    ).toBe("Soria, provincia. 9,8 %. INE 2024. 3 de 52 en el orden actual");
  });

  it("sin dato lo dice; sin fuente, el periodo; lo que no hay, no se dice", () => {
    expect(
      textoAvisoUbicacion({ nombre: "Soria", nivel: "CCAA", valor: null, periodo: { periodo: "Generales 2023" } }),
    ).toBe("Soria, CCAA. Sin dato. Generales 2023");
    // Un año sin dato en ninguna fuente no nombra la fuente.
    expect(
      textoAvisoUbicacion({ nombre: "Soria", periodo: { periodo: "1700", fuente: "Maddison", sinDato: true } }),
    ).toBe("Soria. 1700");
    expect(textoAvisoUbicacion({ nombre: "Francia", posicion: { indice: 1200, total: 81310 } })).toBe(
      "Francia. 1200 de 81.310 en el orden actual",
    );
  });
});

// ─── El componente ──────────────────────────────────────────────────────────────

// Las filas llevan sus medidas en celdas (`Fila.valores`): se escriben en columnas y se trasponen.
type Item = Pick<Fila, "clave" | "valores">;

let store: Record<string, unknown>;
let eje: Record<string, unknown>;
let territorio: { items: Item[]; loading: boolean };
let metrica: { kind: "indicador"; codigo: string } | null;

vi.mock("@/lib/store", () => ({
  useAppStore: Object.assign((sel: (s: Record<string, unknown>) => unknown) => sel(store), { getState: () => store }),
}));
vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: [], loading: false }),
}));
vi.mock("@/lib/core/nombreMetrica", () => ({
  nombreMetrica: (m: { codigo: string }) => ({ paro: "Paro", pib: "PIB per cápita" })[m.codigo] ?? m.codigo,
}));
vi.mock("@/lib/query/useHierarchy", () => ({
  useHierarchy: () => ({
    hierarchy: {
      level: (n: string) =>
        ({
          provincia: { labelPlur: "Provincias", labelSing: "Provincia" },
          ccaa: { labelPlur: "Comunidades autónomas", labelSing: "Comunidad autónoma" },
        })[n] ?? null,
      // El nivel de una feature sin propiedades de su padre (`padreDeHijoDesplegado`) pregunta a
      // la jerarquía por el nivel de debajo y el padre: aquí, ninguno.
      childLevel: () => null,
      parentOf: () => null,
    },
    isLoading: false,
  }),
}));
vi.mock("@/lib/query/useTerritoryData", () => ({ useTerritoryData: () => territorio }));
vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({ metrica, enriquecer: (items: Item[]) => items }),
}));
vi.mock("@/lib/query/useEjeTiempo", () => ({ useEjeTiempo: () => eje }));
// Mirando un indicador no hay dominio activo. Lo electoral (la elección como periodo, el valor
// de sus lentes) se prueba en `lib/dominios/electoral/__tests__/avisosElectoral.test.tsx`.
vi.mock("@/lib/hooks/useDominioActivo", () => ({ useDominioActivo: () => null }));

import AvisosVista, { ESPERA_AVISO_MS, ID_RESUMEN_LIENZO } from "@/components/workbench/AvisosVista";

const NOMBRES: Record<string, string> = { eurostat: "Eurostat", ine: "INE" };
const fuente = (dataset: string) => ({ sourceId: `${dataset}_v`, dataset, nombre: null, vintage: null, servible: true });

function resolucion(
  anio: number,
  usada: string | null,
  sustituida?: { de: string; motivo?: MotivoSustitucion },
): ResolucionFuente {
  return {
    anio,
    usada: usada ? fuente(usada) : null,
    preferida: fuente(sustituida?.de ?? usada ?? "eurostat"),
    explicita: false,
    sustitucion: sustituida && usada ? { de: fuente(sustituida.de), motivo: sustituida.motivo ?? "no_cubre_anio" } : null,
    alternativas: [],
    sinDato: usada === null,
  };
}

/** `n` provincias, las `conDato` primeras con valor de paro. */
function items(n: number, conDato: number): Item[] {
  return Array.from({ length: n }, (_, i) => conColumnas({
    clave: String(i + 1).padStart(2, "0"),
    indicadores: { paro: i < conDato ? 10 + i : null } as Record<string, number>,
  }));
}

function mirar(anio: number, usada: string | null, extra: Partial<Record<string, unknown>> = {}) {
  eje = {
    ...eje,
    anio,
    resolucion: resolucion(anio, usada, extra.sustituida as { de: string } | undefined),
    cargando: false,
    ...extra,
  };
}

const region = () => screen.getByRole("status");
const esperar = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  useCanalUbicaciones.setState({ anuncio: null, ordenTabla: null });
  store = { nivel: "provincia", lens: { kind: "ganador" }, vistaUrlPendiente: false };
  metrica = { kind: "indicador", codigo: "paro" };
  territorio = { items: items(4, 3), loading: false };
  eje = {
    anio: 2022,
    ejeDeDatos: true,
    resolucion: resolucion(2022, "eurostat"),
    tick: undefined,
    datasets: { nombre: (d: string) => NOMBRES[d] ?? d },
    elecciones: [],
    eleccionId: null,
    cargando: false,
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("AvisosVista", () => {
  it("la llegada no se anuncia, pero deja escrito el resumen del mapa", () => {
    const { container } = render(<AvisosVista />);
    esperar(ESPERA_AVISO_MS);
    expect(region().textContent).toBe("");
    const resumen = container.querySelector(`#${ID_RESUMEN_LIENZO}`);
    expect(resumen?.hasAttribute("hidden")).toBe(true);
    expect(resumen?.textContent).toBe("Mapa: Paro por provincias. 2022 · Eurostat · 3 de 4 con dato.");
  });

  it("otro año: espera a que la vista esté quieta 600 ms y dice año, fuente y cobertura", () => {
    const { rerender } = render(<AvisosVista />);
    esperar(ESPERA_AVISO_MS);

    mirar(2023, "ine", { sustituida: { de: "eurostat" } });
    territorio = { items: items(4, 4), loading: false };
    rerender(<AvisosVista />);
    esperar(ESPERA_AVISO_MS - 1);
    expect(region().textContent).toBe("");
    esperar(1);
    expect(region().textContent).toBe("2023 · sin dato en Eurostat, se usa INE · 4 de 4 con dato");
  });

  it("arrastrando la cinta no se dice cada año de paso: solo aquel en el que se para", () => {
    const { rerender } = render(<AvisosVista />);
    esperar(ESPERA_AVISO_MS);

    for (const anio of [2019, 2020, 2021]) {
      mirar(anio, "eurostat");
      rerender(<AvisosVista />);
      esperar(300);
      expect(region().textContent).toBe("");
    }
    esperar(300);
    expect(region().textContent).toBe("2021 · Eurostat · 3 de 4 con dato");
  });

  it("con el dato a medio cargar no habla (sería la fuente del año anterior)", () => {
    const { rerender } = render(<AvisosVista />);
    esperar(ESPERA_AVISO_MS);

    mirar(2024, "eurostat", { cargando: true });
    rerender(<AvisosVista />);
    esperar(5 * ESPERA_AVISO_MS);
    expect(region().textContent).toBe("");

    mirar(2024, "ine");
    territorio = { items: items(4, 2), loading: false };
    rerender(<AvisosVista />);
    esperar(ESPERA_AVISO_MS);
    expect(region().textContent).toBe("2024 · INE · 2 de 4 con dato");
  });

  it("al cambiar de dato o de nivel lo dice entero", () => {
    const { rerender } = render(<AvisosVista />);
    esperar(ESPERA_AVISO_MS);

    store = { ...store, nivel: "ccaa" };
    metrica = { kind: "indicador", codigo: "pib" };
    territorio = {
      items: [
        conColumnas({ clave: "01", indicadores: { pib: 30_000 } }),
        conColumnas({ clave: "13", indicadores: { pib: 40_000 } }),
      ],
      loading: false,
    };
    rerender(<AvisosVista />);
    esperar(ESPERA_AVISO_MS);
    expect(region().textContent).toBe(
      "Ahora: PIB per cápita por comunidades autónomas, 2022 · Eurostat · 2 de 2 con dato",
    );
  });

  it("un año sin dato lo dice sin contar nada", () => {
    const { rerender } = render(<AvisosVista />);
    esperar(ESPERA_AVISO_MS);

    mirar(1700, null);
    territorio = { items: items(4, 0), loading: false };
    rerender(<AvisosVista />);
    esperar(ESPERA_AVISO_MS);
    expect(region().textContent).toBe("1700 · sin dato");
  });
});

// ─── El modo «Ubicaciones» del mapa habla por la misma región ─────────────────────

describe("AvisosVista: el modo «Ubicaciones» del mapa (§9.3, punto 2)", () => {
  const soria = { tipo: "ubicacion", codigo: "42", nombre: "Soria", props: null, indice: 3, total: 52 } as const;
  const anunciar = (a: Parameters<typeof anunciarUbicaciones>[0]) => act(() => anunciarUbicaciones(a));

  beforeEach(() => {
    mirar(2024, "ine");
    territorio = {
      items: [
        conColumnas({ clave: "41", indicadores: { paro: 20.1 } }),
        conColumnas({ clave: "42", indicadores: { paro: 9.8 } }),
        conColumnas({ clave: "43", indicadores: { paro: null } as unknown as Record<string, number> }),
      ],
      loading: false,
    };
  });

  it("cada salto se dice en el acto: ubicación, valor, fuente y periodo, y su puesto en el orden", () => {
    render(<AvisosVista />);
    anunciar({ ...soria, entrada: false });
    expect(region().textContent).toBe("Soria, provincia. 9,8. INE 2024. 3 de 52 en el orden actual");
    // Sin valor en el año que se mira.
    anunciar({ ...soria, codigo: "43", nombre: "Tarragona", indice: 4, entrada: false });
    expect(region().textContent).toBe("Tarragona, provincia. Sin dato. INE 2024. 4 de 52 en el orden actual");
  });

  it("entrar, salir y lo que no se puede, también", () => {
    render(<AvisosVista />);
    anunciar({ ...soria, entrada: true });
    expect(region().textContent).toBe(
      "Modo Ubicaciones, Esc para salir. Soria, provincia. 9,8. INE 2024. 3 de 52 en el orden actual",
    );
    anunciar({ tipo: "sinVecina" });
    expect(region().textContent).toBe("No hay ninguna ubicación en esa dirección");
    // La misma flecha contra el mismo borde: el texto cambia (invisible) para que se repita.
    anunciar({ tipo: "sinVecina" });
    expect(region().textContent).not.toBe("No hay ninguna ubicación en esa dirección");
    expect(region().textContent?.trim()).toBe("No hay ninguna ubicación en esa dirección");
    anunciar({ tipo: "seleccion", codigo: "42", nombre: "Soria" });
    expect(region().textContent).toBe("Soria, seleccionada");
    anunciar({ tipo: "salir" });
    expect(region().textContent).toBe("Modo desplazar");
    anunciar({ tipo: "noDisponible" });
    expect(region().textContent).toMatch(/no está disponible/);
  });

  it("Espacio: dice si quedó dentro o fuera del grupo activo, ya alternada", () => {
    const grupo = { id: "g1", label: "Grupo 1", color: "#000000", miembros: [{ nivel: "provincia", codigo: "42" }] };
    store = { ...store, selectionGroups: [grupo], activeGroupId: "g1" };
    render(<AvisosVista />);
    anunciar({ tipo: "grupo", codigo: "42", nombre: "Soria" });
    expect(region().textContent).toBe("Soria, añadida a Grupo 1");
    store = { ...store, selectionGroups: [{ ...grupo, miembros: [] }] };
    anunciar({ tipo: "grupo", codigo: "42", nombre: "Soria" });
    expect(region().textContent).toBe("Soria, quitada de Grupo 1");
    store = { ...store, selectionGroups: [], activeGroupId: null };
    anunciar({ tipo: "grupo", codigo: "42", nombre: "Soria" });
    expect(region().textContent).toMatch(/^Soria: no hay grupo activo/);
  });

  it("sin dato y con el mapa político no dice ningún valor: el mapa no pinta uno", () => {
    metrica = null;
    store = { ...store, lens: { kind: "politico" } };
    eje = { ...eje, resolucion: null };
    render(<AvisosVista />);
    anunciar({ ...soria, entrada: false });
    expect(region().textContent).toBe("Soria, provincia. 2024. 3 de 52 en el orden actual");
  });
});
