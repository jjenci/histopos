// @vitest-environment node
//
// `referencia=epoca` (migración 143): las fronteras de la época son una PREFERENCIA, como la fuente.
// Si el indicador no tiene ninguna serie repartida a ese nivel, se sirven las fronteras actuales y la
// respuesta lo dice. Desde la fase 4 (D3) lo decide la ruta general (`resolverEnNivel`,
// `lib/datos/resolver.ts`) y `/api/indicadores` lo cuenta como siempre (`resolucion.referencia` y
// `referencia`, `aRespuestaIndicadores`): reescrito desde la ruta vieja, que doblaba `hayExpresion` y
// `resolverConsulta` de `lib/queries.ts` (fuera en D3). El catálogo se dobla; lo que se fija es la regla,
// en el resolvedor y por la ruta (`/api/indicadores` → su adaptador → el resolvedor de verdad).

import { beforeEach, describe, expect, it, vi } from "vitest";

const MADDISON = { normalizacion: "total", metodo: "estimacion_historica" };
const bd = vi.hoisted(() => ({ conEpoca: true }));

vi.mock("@/lib/db", () => {
  const filas = (texto: string): unknown[] => {
    if (/FROM indicadores\.catalogo_cobertura c\s+WHERE c\.indicador = /.test(texto)) {
      return [
        // Con las columnas tipadas de la 177 (frecuencia, primer día de cada periodo, observaciones).
        { metadata: {}, dimensiones: { metodo: "estimacion_historica", normalizacion: "total" }, nivel: "pais", source_id: "ggdc_mpd_2023", periodos: ["1500", "1600"],
          frecuencia: "anual", fechas: ["1500-01-01", "1600-01-01"], n_obs: 2, orden_metadata: 1 },
        ...(bd.conEpoca
          ? [{ metadata: {}, dimensiones: { metodo: "estimacion_historica", normalizacion: "total", referencia: "epoca" }, nivel: "pais", source_id: "ggdc_mpd_2023", periodos: ["1500"],
              frecuencia: "anual", fechas: ["1500-01-01"], n_obs: 1, orden_metadata: 1 }]
          : []),
      ];
    }
    if (/GROUP BY fs\.source_id, fs\.metadata, fs\.dimensiones, fs\.frecuencia/.test(texto)) {
      const flags = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" };
      return [
        { source_id: "ggdc_mpd_2023", metadata: {}, dimensiones: MADDISON, frecuencia: "anual", n: 1, unidades: [], ...flags },
        ...(bd.conEpoca ? [{ source_id: "ggdc_mpd_2023", metadata: {}, dimensiones: { ...MADDISON, referencia: "epoca" }, frecuencia: "anual", n: 1, unidades: [], ...flags }] : []),
      ];
    }
    if (/FROM indicadores\.dataset_version dv/.test(texto)) {
      return [{ source_id: "ggdc_mpd_2023", dataset: "ggdc_mpd", nombre: "Maddison", vintage: "2023", estado: "vigente" }];
    }
    return [];
  };
  const sql = (strings: TemplateStringsArray, ..._v: unknown[]) => {
    const texto = strings.join("?");
    return { values: () => sql(strings), then: (ok: (f: unknown[]) => unknown) => Promise.resolve(filas(texto)).then(ok) };
  };
  sql.json = (x: unknown) => x;
  return { sql };
});
vi.mock("@/lib/datos/orden", async (orig) => ({
  ...(await orig<object>()),
  ordenFuentes: async () => [{ sourceId: "ggdc_mpd_2023", orden: 0 }],
}));

// Por la ruta: los metadatos del dato (los de `vitest.setup.ts`), dónde se sirve `nivel=pais` y una
// ruta general que resuelve con el resolvedor de verdad (sobre el catálogo doblado) y sirve una fila.
vi.mock("@/lib/catalogo/metaDatoServidor", () => ({
  asegurarMetaDato: async () => (await import("@/lib/core/metaDato")).metaDatoActual(),
}));
vi.mock("@/lib/datos/contexto", async (orig) => ({
  ...(await orig<object>()),
  leerGeoCatalogo: async () => ({
    niveles: new Map([["pais", { nivel: "pais", esquema: "iso_3166_1_alpha3", aliasDe: null, prioridad: 70, entidadFija: null }]]),
    locales: [{ ambito: 1, cartografia: "un_m49", rel: 3, profundidad: 0, nivel: "pais" }],
    raiz: 1,
  }),
}));
vi.mock("@/lib/territorios/escaleraDato", async (orig) => ({ ...(await orig<object>()), leerEscaleras: async () => [] }));
vi.mock("@/lib/datos/servir", async (orig) => {
  const { resolverEnNivel, medidaEnNivelDe } = await import("@/lib/datos/resolver");
  return {
    ...(await orig<object>()),
    servirDatos: async (p: import("@/lib/core/datos").PeticionDatos) => {
      const m = p.medidas[0]!;
      const r = await resolverEnNivel({
        pedida: m, indicador: m.indicador, dimensiones: m.dimensiones, nivel: p.nivel!, alias: [], debajo: [], sinCompletar: null,
        pideCompletar: false, camino: [1], eje: p.eje, regla: "exacto",
      });
      const plan = r.planes[0];
      return {
        v: 1,
        periodos: plan ? [{ periodo: plan.periodos[0]!, fecha: `${plan.periodos[0]}-01-01`, anio: plan.anios[0]!, frecuencia: "anual" }] : [],
        ubicaciones: plan ? [{ entidad: 10, codigo: "ESP", nivel: "pais" }] : [],
        series: plan ? [{ medida: 0, serie: 5, sourceId: plan.sourceId, dataset: "ggdc_mpd", nombre: null, vintage: null, unidad: null, licencia: plan.flags, atribucion: null }] : [],
        medidas: [{ clave: "x", pedida: m, indicador: m.indicador, dimensiones: r.dimensionesServidas, estado: "ok", porNivel: { pais: medidaEnNivelDe(r, !!plan) } }],
        filas: plan ? { s: [0], p: [0], v: [1] } : { s: [], p: [], v: [] },
      };
    },
  };
});

import { olvidarDatos } from "@/lib/datos/memoria";
import { resolverEnNivel } from "@/lib/datos/resolver";

async function resolver(dimensiones: Record<string, string>) {
  return resolverEnNivel({
    pedida: { indicador: "poblacion", dimensiones },
    indicador: "poblacion",
    dimensiones,
    nivel: "pais",
    alias: [],
    debajo: [],
    sinCompletar: null,
    pideCompletar: false,
    camino: [1],
    eje: { tipo: "corte", tiempo: { anio: 1500, instante: null } },
    regla: "exacto",
  });
}

beforeEach(() => {
  olvidarDatos();
  bd.conEpoca = true;
});

describe("referencia=epoca", () => {
  it("con serie de la época se sirve `epoca`, sin sustitución", async () => {
    const r = await resolver({ ...MADDISON, referencia: "epoca" });
    expect(r.dimensiones).toEqual({ ...MADDISON, referencia: "epoca" });
    expect(r.referencia).toBeNull();
    expect(r.resolucion[1500]?.referencia).toBeUndefined();
    expect(r.planes.map((p) => p.periodos)).toEqual([["1500"]]);
  });

  it("sin serie de la época se sirven las fronteras actuales y se declara (también en la resolución del año)", async () => {
    bd.conEpoca = false;
    const r = await resolver({ ...MADDISON, referencia: "epoca" });
    expect(r.dimensiones).toEqual(MADDISON);
    expect(r.referencia).toEqual({ pedida: "epoca", servida: "actual" });
    expect(r.resolucion[1500]?.referencia).toEqual({ pedida: "epoca", servida: "actual" });
    expect(r.planes.map((p) => p.sourceId)).toEqual(["ggdc_mpd_2023"]);
  });

  it("sin `referencia` no cambia nada", async () => {
    const r = await resolver(MADDISON);
    expect(r.dimensiones).toEqual(MADDISON);
    expect(r.referencia).toBeNull();
    expect(r.resolucion[1500]?.referencia).toBeUndefined();
  });
});

describe("/api/indicadores · referencia=epoca, por la ruta", () => {
  async function get(dim: Record<string, string>, periodo?: string) {
    const { GET } = await import("@/app/api/indicadores/route");
    const { NextRequest } = await import("next/server");
    const qs = new URLSearchParams({ indicador: "poblacion", nivel: "pais", dim: JSON.stringify(dim), ...(periodo ? { periodo } : {}) });
    const r = await GET(new NextRequest(`http://x/api/indicadores?${qs}`));
    expect(r.status).toBe(200);
    return r.json();
  }

  it("con serie de la época, ni `referencia` ni `resolucion.referencia`", async () => {
    const b = await get({ ...MADDISON, referencia: "epoca" }, "1500");
    expect(b.items).toEqual([{ clave: "ESP", valor: 1 }]);
    expect(b.resolucion.referencia).toBeUndefined();
    expect(b).not.toHaveProperty("referencia");
  });

  it("sin ella, las fronteras actuales, y se dice en `referencia` y en la resolución del año (al final, como hoy)", async () => {
    bd.conEpoca = false;
    const b = await get({ ...MADDISON, referencia: "epoca" }, "1500");
    expect(b.items).toEqual([{ clave: "ESP", valor: 1 }]);
    expect(b.resolucion.referencia).toEqual({ pedida: "epoca", servida: "actual" });
    expect(b.referencia).toEqual({ pedida: "epoca", servida: "actual" });
    expect(Object.keys(b).slice(-2)).toEqual(["resolucion", "referencia"]);
    // Sin periodo, también (no hay resolución: la sustitución no puede quedar en silencio).
    const sinPeriodo = await get({ ...MADDISON, referencia: "epoca" });
    expect(sinPeriodo.referencia).toEqual({ pedida: "epoca", servida: "actual" });
    expect(sinPeriodo).not.toHaveProperty("resolucion");
  });
});
