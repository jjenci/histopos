// El explorador enseña LA CIFRA DEL MAPA (generalización, fase 4, D5; «hecho cuando» del plan):
// España, PIB per cápita, 2015: misma cifra y misma fuente en la vista «Dato» de su ficha y en el mapa.
//
// Dos partes:
//   · Sin BD (siempre): la vista «Dato» pide a `servirDatos` (doblado) lo que pide el mapa —la
//     entidad como `u=`, el ámbito raíz, el año, `completar` como el mapa por defecto— y enseña la
//     celda que le sirven, con su fuente, su año y lo bloqueado marcado y sin cifra; la pestaña
//     «Dato» de la faceta y la de «Series publicadas», que sigue siendo la de siempre.
//   · Contra la BD REAL, OPT-IN (`DATABASE_URL_DATOS_TEST=postgres://…`, como `datosBd.test.ts`;
//     solo lee): la vista «Dato» frente a `/api/indicadores` (el mapa) en España/PIB per cápita/2015
//     y en dos casos donde HOY la ficha pública enseña otra cifra que el mapa (la población de España,
//     lo último; la renta de Alpera, lo último), y el SEO con su interruptor en los dos estados
//     (`SEO_CON_LA_CIFRA_DEL_MAPA`: apagado, la cifra de hoy; encendido, la del mapa).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/lib/i18n/en/registro";
import { NextRequest } from "next/server";

const conBd = !!process.env.DATABASE_URL_DATOS_TEST;

// `servirDatos` doblado: sus llamadas y lo que contesta. A mano y no con `vi.fn`: un `vi.fn` que
// rechaza deja una promesa sin atender en su registro de resultados y el test falla aunque el
// llamante la atienda.
/** Los pares (nivel, código) del diccionario de la entidad (la consulta de `nivelesDeEntidad`). */
const pares = vi.hoisted(() => ({ filas: [] as { nivel: string; codigo: string }[] }));

const doble = vi.hoisted(() => ({
  llamadas: [] as unknown[][],
  impl: (async () => {
    throw new Error("servirDatos doblado sin respuesta");
  }) as (...a: unknown[]) => Promise<unknown>,
}));

vi.mock("@/lib/db", async (importOriginal) => {
  if (process.env.DATABASE_URL_DATOS_TEST) {
    process.env.DATABASE_URL = process.env.DATABASE_URL_DATOS_TEST;
    return importOriginal();
  }
  const sql = (strings: TemplateStringsArray) => {
    const texto = strings.join("?");
    if (texto.includes("geo.cartografia_de")) return Promise.resolve([{ cartografia: "geoboundaries_cgaz" }]);
    if (texto.includes("JOIN indicadores.nivel_esquema ne")) return Promise.resolve(pares.filas);
    if (texto.includes("FROM indicadores.indicador i")) return Promise.resolve([{ codigo: "pib", nombre: "PIB" }, { codigo: "efectivos_militares", nombre: "Efectivos militares" }]);
    return Promise.resolve([]);
  };
  return { sql: Object.assign(sql, { unsafe: () => Promise.resolve([]), json: (x: unknown) => x }) };
});
vi.mock("@/lib/datos/servir", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/datos/servir")>();
  return process.env.DATABASE_URL_DATOS_TEST
    ? real
    : { ...real, servirDatos: (...a: unknown[]) => (doble.llamadas.push(a), doble.impl(...a)) };
});
vi.mock("@/lib/datos/contexto", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/datos/contexto")>();
  return process.env.DATABASE_URL_DATOS_TEST
    ? real
    : {
        ...real,
        leerGeoCatalogo: async () => ({ niveles: new Map(), locales: [], raiz: 1516670 }),
        // Dónde está la entidad: un país (profundidad 0) salvo la región de prueba (por encima del país).
        leerContexto: async (p: { ubicaciones: string[] }) => ({
          ok: true,
          contexto: {
            geo: { niveles: new Map(), locales: [], raiz: 1516670 },
            // `id:N` por su posición; `<nivel>:<código>` en ese nivel salvo `pais`, que es el de su
            // posición (como el `u=` de `servirDatos`); la región de prueba, por encima del país.
            ubicaciones: [{
              clave: p.ubicaciones[0],
              entidad: p.ubicaciones[0]!.startsWith("id:") ? Number(p.ubicaciones[0]!.slice(3)) : 281531,
              nivel: p.ubicaciones[0] === "id:281370" ? "region" : p.ubicaciones[0]!.startsWith("id:") ? "pais" : p.ubicaciones[0]!.split(":")[0],
              codigo: null, cartografia: "un_m49", unidad: 0, cadena: [],
            }],
          },
        }),
        profundidadDeNivel: (_g: unknown, _c: string, nivel: string) => (nivel === "region" ? -2 : 0),
      };
});
vi.mock("@/lib/catalogo/metaDatoServidor", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/catalogo/metaDatoServidor")>();
  return process.env.DATABASE_URL_DATOS_TEST ? real : { ...real, asegurarMetaDato: async () => ({}) };
});
vi.mock("@/lib/core/metaDato", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/core/metaDato")>();
  return process.env.DATABASE_URL_DATOS_TEST ? real : { ...real, metaIndicador: () => ({}) };
});
vi.mock("@/lib/agentes/cliente", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/agentes/cliente")>()),
  getFaceta: async () => ({
    faceta: FACETA,
    columnas: [{ clave: "indicador_nombre", label: "Indicador" }],
    filas: [{ serie_id: 1, indicador: "pib", indicador_nombre: "Serie publicada del PIB" }],
    cursor: null,
  }),
}));

import { LicenciaDenegada } from "@/lib/datos/licencia";
import { anioDeVistaDato, datoDeEntidad, type FilaDato } from "@/lib/agentes/facetas";
import { cargarFichaSeo } from "@/lib/agentes/seo";
import { abrirSerie } from "@/lib/datos/serie";
import { FILTROS_VACIOS } from "@/lib/agentes/filtros";
import { TablaFaceta } from "@/components/explorador/TablaFaceta";
import { VistaDato, etiquetaVista, notaDeFila } from "@/components/explorador/VistaDato";
import { t as traducir } from "@/lib/i18n";
import type { RespuestaDatos } from "@/lib/core/datos";

const FACETA = { clave: "datos", tipo: "datos", rol: "sujeto", label: "Datos", descripcion: "", orden: 20 } as const;
const ESPANA = 281531;
const PIB_PC = { indicador: "pib", dimensiones: { normalizacion: "per_capita" } };

/** Lo que sirve hoy `/api/datos` para España, PIB per cápita, 2015 (copiado de la BD del PC). */
const RESPUESTA_2015: RespuestaDatos = {
  v: 1,
  periodos: [{ periodo: "2015", fecha: "2015-01-01", anio: 2015, frecuencia: "anual" }],
  ubicaciones: [{ entidad: ESPANA, codigo: "ESP", nivel: "pais" }],
  series: [{
    medida: 0, serie: 641638, sourceId: "imf_weo_2026_10", dataset: "imf_weo", nombre: null, vintage: "2026-10", unidad: "US$",
    licencia: { redistribuible: true, derivable: true, comercial: false, copyleft: false, clasificacion: "evidencia" },
    atribucion: null,
  }],
  medidas: [{
    clave: "ind:pib#normalizacion=per_capita", pedida: PIB_PC, indicador: "pib", dimensiones: { normalizacion: "per_capita" }, estado: "ok",
    porNivel: {
      pais: {
        estado: "ok", frecuencia: "anual", anioServido: 2015, periodoServido: "2015",
        resolucion: {
          2015: {
            anio: 2015,
            usada: { sourceId: "imf_weo_2026_10", dataset: "imf_weo", nombre: "World Economic Outlook", vintage: "2026-10", servible: true },
            preferida: { sourceId: "imf_weo_2026_10", dataset: "imf_weo", nombre: "World Economic Outlook", vintage: "2026-10", servible: true },
            explicita: false, sustitucion: null, alternativas: [], sinDato: false,
          },
        },
        cobertura: [],
      },
    },
  }],
  filas: { s: [0], p: [0], v: [25986.986231] },
};

afterEach(cleanup);

describe.skipIf(conBd)("la vista «Dato» pide lo que pide el mapa (sin BD)", () => {
  beforeEach(() => {
    doble.llamadas.length = 0;
    pares.filas = [];
  });

  it("España, PIB per cápita, 2015: una petición con la entidad como u=, el ámbito raíz y completar; la celda servida", async () => {
    doble.impl = async () => RESPUESTA_2015;
    const v = await datoDeEntidad(ESPANA, { anio: 2015, medidas: [PIB_PC] });
    expect(doble.llamadas).toEqual([[
      {
        medidas: [PIB_PC],
        ambito: "id:1516670",
        cartografia: "geoboundaries_cgaz",
        ubicaciones: ["id:281531"],
        eje: { tipo: "corte", tiempo: { anio: 2015, instante: null } },
        completar: true,
      },
      { detalleSeries: true },
    ]]);
    expect(v.nivel).toBe("pais");
    expect(v.filas).toEqual([expect.objectContaining({
      indicador: "pib", estado: "ok", anyo: 2015, periodo: "2015", valor: 25986.986231, unidad: "US$",
      fuente: "imf_weo_2026_10", dataset: "imf_weo", fuente_nombre: "World Economic Outlook", serie_id: 641638,
      origen: "observado", sustitucion: null, bloqueo: null,
    })]);
  });

  it("por encima del país (una región) no se reconstruye, como en el mapa de hoy", async () => {
    doble.impl = async () => ({ ...RESPUESTA_2015, ubicaciones: [{ entidad: 281370, codigo: "150", nivel: "region" }], medidas: [], series: [], periodos: [], filas: { s: [], u: [], p: [], v: [] } });
    await datoDeEntidad(281370, { anio: null, medidas: [PIB_PC] });
    expect((doble.llamadas[0]![0] as { completar: boolean }).completar).toBe(false);
  });

  it("sin año, lo último de cada medida (el corte con año nulo, lo que abre el mapa)", async () => {
    doble.impl = async () => ({ ...RESPUESTA_2015, medidas: [], series: [], periodos: [], filas: { s: [], u: [], p: [], v: [] } });
    await datoDeEntidad(ESPANA, { anio: null, medidas: [PIB_PC] });
    expect((doble.llamadas[0]![0] as { eje: unknown }).eje).toEqual({ tipo: "corte", tiempo: { anio: null, instante: null } });
  });

  it("dos medidas: cada fila con la serie que sirvió SU celda (fuente, unidad, serie)", async () => {
    const otra = { ...RESPUESTA_2015.medidas[0]!, clave: "ind:poblacion", pedida: { indicador: "poblacion" }, indicador: "poblacion", dimensiones: {} };
    doble.impl = async () => ({
      ...RESPUESTA_2015,
      series: [...RESPUESTA_2015.series, { ...RESPUESTA_2015.series[0]!, medida: 1, serie: 99, sourceId: "un_wpp_2024", dataset: "un_wpp", unidad: "personas" }],
      medidas: [...RESPUESTA_2015.medidas, otra],
      filas: { s: [0, 1], u: [0, 0], p: [0, 0], v: [25986.986231, 46444832] },
    });
    const v = await datoDeEntidad(ESPANA, { anio: 2015, medidas: [PIB_PC, { indicador: "poblacion" }] });
    expect(v.filas.map((f) => [f.indicador, f.valor, f.fuente, f.unidad, f.serie_id])).toEqual([
      ["pib", 25986.986231, "imf_weo_2026_10", "US$", 641638],
      ["poblacion", 46444832, "un_wpp_2024", "personas", 99],
    ]);
  });

  it("la entidad se pregunta en todos sus niveles del dato: las series nacionales de un país, cada fila con su vista; las dos si las hay", async () => {
    pares.filas = [{ nivel: "nacion", codigo: "ES" }, { nivel: "pais", codigo: "ESP" }, { nivel: "nacional", codigo: "ES" }];
    // `nacion:ES` y `pais:ESP` se sirven en el nivel de su posición (el de `id:N`): fuera por repetidos.
    const mock = await import("@/lib/datos/contexto");
    const leer = vi.spyOn(mock, "leerContexto").mockImplementation(async (p) => ({
      ok: true,
      contexto: {
        geo: { niveles: new Map(), locales: [], raiz: 1516670 },
        ubicaciones: [{ clave: p.ubicaciones![0]!, entidad: 281531, nivel: p.ubicaciones![0]!.startsWith("nacional") ? "nacional" : "pais", codigo: null, cartografia: "un_m49", unidad: 0, cadena: [] }],
      },
    }) as never);
    const ipc = { ...RESPUESTA_2015.medidas[0]!, clave: "ind:ipc", pedida: { indicador: "ipc" }, indicador: "ipc", dimensiones: {} };
    const pob = { ...RESPUESTA_2015.medidas[0]!, clave: "ind:poblacion", pedida: { indicador: "poblacion" }, indicador: "poblacion", dimensiones: {} };
    const enDos = (m: typeof ipc) => ({ ...m, porNivel: { pais: m.porNivel.pais!, nacional: { ...m.porNivel.pais! } } });
    doble.impl = async () => ({
      ...RESPUESTA_2015,
      periodos: [{ periodo: "2025-M12", fecha: "2025-12-01", anio: 2025, frecuencia: "mensual" }, { periodo: "2031", fecha: "2031-01-01", anio: 2031, frecuencia: "anual" }, { periodo: "2021", fecha: "2021-01-01", anio: 2021, frecuencia: "anual" }],
      ubicaciones: [{ clave: "nacional:ES", entidad: 281531, codigo: "ES", nivel: "nacional" }, { clave: "pais:ESP", entidad: 281531, codigo: "ESP", nivel: "pais" }],
      series: [0, 1, 1].map((medida, i) => ({ ...RESPUESTA_2015.series[0]!, medida, serie: 100 + i })),
      medidas: [enDos(ipc), enDos(pob)],
      filas: { s: [0, 1, 2], u: [0, 1, 0], p: [0, 1, 2], v: [119.942, 51967396, 47385107] },
    });
    const v = await datoDeEntidad(ESPANA, { anio: null, medidas: [{ indicador: "ipc" }, { indicador: "poblacion" }] });
    leer.mockRestore();
    expect((doble.llamadas[0]![0] as { ubicaciones: string[] }).ubicaciones).toEqual(["id:281531", "nacional:ES"]);
    expect(v.vistas.map((x) => x.nivel)).toEqual(["pais", "nacional"]);
    expect(v.filas.map((f) => [f.indicador, f.nivel, f.valor, f.periodo])).toEqual([
      ["ipc", "nacional", 119.942, "2025-M12"],
      ["poblacion", "pais", 51967396, "2031"],
      ["poblacion", "nacional", 47385107, "2021"],
    ]);
  });

  it("más de 36 indicadores: todas las tandas, no solo las tres primeras que van a la vez", async () => {
    doble.impl = async () => ({ ...RESPUESTA_2015, medidas: [], series: [], periodos: [], filas: { s: [], u: [], p: [], v: [] } });
    const medidas = Array.from({ length: 40 }, (_, i) => ({ indicador: `ind${i}` }));
    await datoDeEntidad(ESPANA, { anio: null, medidas });
    expect(doble.llamadas.map((l) => (l[0] as { medidas: unknown[] }).medidas.length).sort((x, y) => y - x)).toEqual([12, 12, 12, 4]);
  });

  it("el año de la vista: uno suelto; un intervalo o nada, lo último", () => {
    expect(anioDeVistaDato({ desde: 2015, hasta: 2015 })).toBe(2015);
    expect(anioDeVistaDato({ desde: 2010, hasta: 2015 })).toBeNull();
    expect(anioDeVistaDato({ desde: 2010, hasta: null })).toBeNull();
    expect(anioDeVistaDato({ desde: null, hasta: null })).toBeNull();
  });

  it("más de 12 indicadores (el tope del contrato por petición): tandas de 12 y las filas juntas", async () => {
    doble.impl = async (...a: unknown[]) => {
      const p = a[0] as { medidas: { indicador: string }[] };
      return { ...RESPUESTA_2015, medidas: [], series: [], periodos: [], filas: { s: [], u: [], p: [], v: [] }, _n: p.medidas.length };
    };
    const medidas = Array.from({ length: 25 }, (_, i) => ({ indicador: `ind${i}` }));
    await datoDeEntidad(ESPANA, { anio: null, medidas });
    const tamanos = doble.llamadas.map((l) => (l[0] as { medidas: unknown[] }).medidas.length).sort((x, y) => y - x);
    expect(tamanos).toEqual([12, 12, 1]);
    expect(doble.llamadas.flatMap((l) => (l[0] as { medidas: { indicador: string }[] }).medidas.map((m) => m.indicador)).sort())
      .toEqual(medidas.map((m) => m.indicador).sort());
  });

  it("todo bloqueado por licencia: cada medida sale marcada, sin cifra", async () => {
    doble.impl = async () => {
      throw new LicenciaDenegada([
        { medida: "ind:efectivos_militares", nivel: "pais", anio: 2019, sourceId: "wmeat_state_gov", flags: null, bloqueo: "redistribuible" },
      ]);
    };
    const v = await datoDeEntidad(ESPANA, { anio: null, medidas: [{ indicador: "efectivos_militares" }] });
    expect(v.filas).toEqual([expect.objectContaining({
      indicador: "efectivos_militares", estado: "bloqueada", valor: null, anyo: 2019, fuente: "wmeat_state_gov", bloqueo: "redistribuible",
    })]);
  });

  it("una medida bloqueada entre otras servibles: marcada y sin cifra", async () => {
    const bloqueada = {
      ...RESPUESTA_2015.medidas[0]!,
      clave: "ind:efectivos_militares", pedida: { indicador: "efectivos_militares" }, indicador: "efectivos_militares", dimensiones: {},
      estado: "bloqueada" as const,
      porNivel: { pais: { ...RESPUESTA_2015.medidas[0]!.porNivel.pais!, estado: "bloqueada" as const, resolucion: {}, bloqueados: { 2019: "redistribuible" } } },
    };
    doble.impl = async () => ({ ...RESPUESTA_2015, medidas: [...RESPUESTA_2015.medidas, bloqueada] });
    const v = await datoDeEntidad(ESPANA, { anio: null, medidas: [PIB_PC, { indicador: "efectivos_militares" }] });
    expect(v.filas.map((f) => [f.indicador, f.estado, f.valor])).toEqual([
      ["efectivos_militares", "bloqueada", null],
      ["pib", "ok", 25986.986231],
    ]);
  });
});

const FILA: FilaDato = {
  indicador: "pib", indicador_nombre: "PIB per cápita", nivel: "pais", estado: "ok", anyo: 2015, periodo: "2015",
  valor: 25986.986231, unidad: "US$", fuente: "imf_weo_2026_10", dataset: "imf_weo", fuente_nombre: "World Economic Outlook",
  serie_id: 641638, origen: "observado", sustitucion: null, bloqueo: null,
};

describe.skipIf(conBd)("la vista «Dato» en la ficha", () => {
  const pintar = (ui: React.ReactNode) =>
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      expect(url).toContain("vista=dato");
      return new Response(JSON.stringify({
        nivel: "pais", anio: 2015,
        vistas: [{ nivel: "pais", etiqueta: "País", ambito: { id: 1516670, nombre: "Mundo", iso3: null } }],
        filas: [FILA, { ...FILA, indicador: "efectivos_militares", indicador_nombre: "Efectivos militares", estado: "bloqueada", valor: null, bloqueo: "redistribuible", fuente: "wmeat_state_gov", fuente_nombre: null }],
      }), { status: 200 });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("enseña la cifra del mapa con su año y su fuente, y lo bloqueado sin cifra", async () => {
    pintar(<VistaDato urn="entidad:id:281531" faceta={FACETA} filtros={{ ...FILTROS_VACIOS, desde: 2015, hasta: 2015 }} />);
    const pib = (await screen.findByText("PIB per cápita")).closest("tr")!;
    expect(pib.textContent).toContain("2015");
    expect(pib.textContent).toContain("25.986,986");
    expect(pib.textContent).toContain("World Economic Outlook");
    const efectivos = screen.getByText("Efectivos militares").closest("tr")!;
    expect(efectivos.getAttribute("data-estado")).toBe("bloqueada");
    expect(efectivos.querySelector("[data-dato]")!.textContent).toBe("—");
    expect(efectivos.textContent).toContain("redistribuible");
  });

  it("la cabecera dice la vista con su nombre legible, no el código del nivel", async () => {
    pintar(<VistaDato urn="entidad:id:281531" faceta={FACETA} filtros={{ ...FILTROS_VACIOS, desde: 2015, hasta: 2015 }} />);
    expect(await screen.findByText(/Lo que enseña el mapa \(País en el mapa de Mundo\), en 2015/)).toBeTruthy();
    expect(screen.queryByText(/\(pais\)/)).toBeNull();
  });

  it("varias vistas, pero filas de una sola (un país con su vista nacional vacía): sin columna «Vista», la cabecera de esa vista", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      nivel: "pais", anio: null,
      vistas: [
        { nivel: "pais", etiqueta: "País", ambito: { id: 1516670, nombre: "Mundo", iso3: null } },
        { nivel: "nacional", etiqueta: "País", ambito: { id: 281486, nombre: "Francia", iso3: "FRA" } },
      ],
      filas: [FILA],
    }), { status: 200 })));
    pintar(<VistaDato urn="entidad:id:281486" faceta={FACETA} filtros={FILTROS_VACIOS} />);
    expect(await screen.findByText(/Lo que enseña el mapa \(País en el mapa de Mundo\): lo último/)).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Vista" })).toBeNull();
  });

  it("filas de dos vistas (España): columna «Vista» con cada una y la cabecera de varias vistas", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      nivel: "pais", anio: null,
      vistas: [
        { nivel: "pais", etiqueta: "País", ambito: { id: 1516670, nombre: "Mundo", iso3: null } },
        { nivel: "nacional", etiqueta: "País", ambito: { id: 281531, nombre: "España", iso3: "ESP" } },
      ],
      filas: [FILA, { ...FILA, nivel: "nacional", valor: 47385107, periodo: "2021" }],
    }), { status: 200 })));
    pintar(<VistaDato urn="entidad:id:281531" faceta={FACETA} filtros={FILTROS_VACIOS} />);
    expect(await screen.findByText(/en cada vista donde es una unidad/)).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Vista" })).toBeTruthy();
    expect(screen.getByText("País en el mapa de España")).toBeTruthy();
  });

  it("la nota dice la sustitución y la reconstrucción", () => {
    const t = (c: string, v?: Record<string, string>) => traducir(c as never, v, "es");
    expect(notaDeFila({ ...FILA, sustitucion: { de: "World Development Indicators", motivo: "no_cubre_anio" } }, t as never)).toBe("sustituye a World Development Indicators");
    expect(notaDeFila({ ...FILA, origen: "reconstruido" }, t as never)).toBe("reconstruido de abajo arriba");
    // Sin nombre declarado, el de siempre (no se inventa «Adm1»); el mundo, por su nombre (D14).
    expect(etiquetaVista({ nivel: "adm1", etiqueta: null, ambito: null }, t as never, "es")).toBe("adm1");
    expect(etiquetaVista({ nivel: "mundo", etiqueta: null, ambito: null }, t as never, "es")).toBe("Mundo");
    expect(etiquetaVista({ nivel: "mundo", etiqueta: null, ambito: null }, t as never, "en")).toBe("World");
  });

  it("la faceta abre «Series publicadas» como siempre, y «Dato» con su pestaña", async () => {
    pintar(<TablaFaceta urn="entidad:id:281531" faceta={FACETA} filtros={FILTROS_VACIOS} />);
    expect(await screen.findByText("Serie publicada del PIB")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Dato" }));
    expect(await screen.findByText("PIB per cápita")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Series publicadas" }));
    expect(await screen.findByText("Serie publicada del PIB")).toBeTruthy();
  });
});

// ── Contra la BD real (opt-in) ──────────────────────────────────────────────────────────────────

/** La fila de una entidad en `/api/indicadores` (el mapa), con su fuente y su periodo. */
async function delMapa(q: Record<string, string>, entidad: number): Promise<{ valor: number | null; periodo: string | null; fuente: string | null }> {
  const { GET } = await import("@/app/api/indicadores/route");
  const r = await GET(new NextRequest(`http://x/api/indicadores?${new URLSearchParams({ ...q, completar: "1", entidad: "1" })}`));
  const j = (await r.json()) as { periodo: string | null; licencia?: { fuente: string }; resolucion?: { usada?: { sourceId: string } }; items: { entidad_id: number; valor: number }[] };
  const item = j.items.find((i) => i.entidad_id === entidad);
  // Sin `periodo`, la ruta de hoy no dice la edición (sin `resolucion`, y la fuente de `licencia` es la
  // de todas las series del indicador: el fallo de `getLicenciaDeConsulta`): la del periodo servido.
  if (!j.resolucion && j.periodo && !q.periodo) {
    const conPeriodo = await delMapa({ ...q, periodo: j.periodo }, entidad);
    return { valor: item?.valor ?? null, periodo: j.periodo, fuente: conPeriodo.fuente };
  }
  return { valor: item?.valor ?? null, periodo: j.periodo, fuente: j.resolucion?.usada?.sourceId ?? null };
}

async function seo(id: number, cifraDelMapa: boolean, indicador: string) {
  const r = await cargarFichaSeo(`entidad:id:${id}`, "es", { cifraDelMapa });
  if (r.tipo !== "entidad") throw new Error(r.tipo);
  return r.ficha.datos.find((d) => d.indicador === indicador) ?? null;
}

describe.skipIf(!conBd)("la misma cifra en el explorador y en el mapa (BD real)", () => {
  it("España, PIB per cápita, 2015: misma cifra y misma fuente", async () => {
    const [fila] = (await datoDeEntidad(ESPANA, { anio: 2015, medidas: [PIB_PC] })).filas;
    const mapa = await delMapa({ indicador: "pib", dim: JSON.stringify(PIB_PC.dimensiones), nivel: "pais", periodo: "2015" }, ESPANA);
    expect(fila!.valor).toBe(mapa.valor);
    expect(fila!.fuente).toBe(mapa.fuente);
    expect(fila!.periodo).toBe("2015");
  }, 60_000);

  // Hoy la ficha pública de España enseña la población de 2025 del Banco Mundial; el mapa, lo último
  // de la titular (2031, FMI). La vista «Dato» es la del mapa; el SEO, la de hoy salvo con el interruptor.
  it("España, población (lo último): la vista «Dato» = el mapa; el SEO, hoy distinto, y con el interruptor el del mapa", async () => {
    const [fila] = (await datoDeEntidad(ESPANA, { anio: null, medidas: [{ indicador: "poblacion" }] })).filas;
    const mapa = await delMapa({ indicador: "poblacion", nivel: "pais" }, ESPANA);
    expect([fila!.valor, fila!.periodo, fila!.fuente]).toEqual([mapa.valor, mapa.periodo, mapa.fuente]);
    const hoy = await seo(ESPANA, false, "Población");
    const conMapa = await seo(ESPANA, true, "Población");
    expect(hoy!.valor).not.toBe(mapa.valor);
    expect([conMapa!.valor, conMapa!.periodo, conMapa!.sourceId]).toEqual([mapa.valor, mapa.periodo, mapa.fuente]);
  }, 120_000);

  // Hoy la ficha pública de Alpera enseña la renta media POR PERSONA (la serie de menor id de la
  // expresión por defecto); el mapa, la variante por defecto (por hogar): mismo año y fuente, otra cifra.
  it("Alpera, renta (lo último): la vista «Dato» = el mapa; el SEO, hoy otra variante, y con el interruptor el del mapa", async () => {
    const ALPERA = 283170;
    const [fila] = (await datoDeEntidad(ALPERA, { anio: null, medidas: [{ indicador: "renta" }] })).filas;
    const mapa = await delMapa({ indicador: "renta", nivel: "municipio" }, ALPERA);
    expect([fila!.valor, fila!.periodo, fila!.fuente]).toEqual([mapa.valor, mapa.periodo, mapa.fuente]);
    const hoy = await seo(ALPERA, false, "Renta de los hogares");
    const conMapa = await seo(ALPERA, true, "Renta de los hogares");
    expect(hoy!.valor).not.toBe(mapa.valor);
    expect(conMapa!.valor).toBe(mapa.valor);
  }, 120_000);

  // D5, ronda 1: España se pregunta también en su vista nacional (el mapa de España como unidad),
  // donde están el IPC, el paro registrado, los tipos… que el mapa del mundo no tiene; la población,
  // en las dos vistas (cuál manda es una decisión abierta: salen las dos).
  it("España en sus dos vistas: el IPC en la nacional; la población en las dos, cada una como su mapa", async () => {
    const v = await datoDeEntidad(ESPANA, { anio: null, medidas: [{ indicador: "ipc" }, { indicador: "poblacion" }] });
    expect(v.vistas.map((x) => x.nivel)).toEqual(["pais", "nacional"]);
    const ipc = v.filas.filter((f) => f.indicador === "ipc");
    expect(ipc.map((f) => f.nivel)).toEqual(["nacional"]);
    const nacion = await delMapa({ indicador: "ipc", nivel: "nacion" }, ESPANA);
    expect([ipc[0]!.valor, ipc[0]!.periodo, ipc[0]!.fuente]).toEqual([nacion.valor, nacion.periodo, nacion.fuente]);
    const pob = v.filas.filter((f) => f.indicador === "poblacion");
    expect(pob.map((f) => f.nivel)).toEqual(["pais", "nacional"]);
    const mundo = await delMapa({ indicador: "poblacion", nivel: "pais" }, ESPANA);
    const espana = await delMapa({ indicador: "poblacion", nivel: "nacion" }, ESPANA);
    expect([pob[0]!.valor, pob[0]!.periodo]).toEqual([mundo.valor, mundo.periodo]);
    expect([pob[1]!.valor, pob[1]!.periodo]).toEqual([espana.valor, espana.periodo]);
  }, 120_000);

  it("una serie bloqueada (efectivos de España) sale marcada y sin cifra, y el SEO no la enseña", async () => {
    const v = await datoDeEntidad(ESPANA, { anio: null, medidas: [{ indicador: "efectivos_militares" }, { indicador: "poblacion" }] });
    const ef = v.filas.find((f) => f.indicador === "efectivos_militares");
    expect(ef).toEqual(expect.objectContaining({ estado: "bloqueada", valor: null, bloqueo: "redistribuible" }));
    const r = await cargarFichaSeo(`entidad:id:${ESPANA}`, "es", { cifraDelMapa: true });
    expect(r.tipo === "entidad" && r.ficha.datos.some((d) => d.sourceId === "wmeat_state_gov")).toBe(false);
  }, 120_000);

  // Fleco de D4: una serie cuyo `comercial` propio difiere del de su fuente decide por el suyo.
  it("abrirSerie lee los flags efectivos de la serie, no los de su fuente", async () => {
    const { sql } = await import("@/lib/db");
    const [s] = await sql<{ id: number; comercial: boolean | null }[]>`
      SELECT fs.id::float8 AS id, fs.comercial FROM indicadores.fuente_serie fs JOIN raw.raw_sources rs ON rs.source_id = fs.source_id
       WHERE fs.comercial IS NOT NULL AND fs.comercial IS DISTINCT FROM rs.comercial ORDER BY fs.id LIMIT 1`;
    expect(s).toBeDefined();
    const abierta = await abrirSerie(Number(s!.id));
    expect(abierta.flags?.comercial).toBe(s!.comercial);
  }, 60_000);
});
