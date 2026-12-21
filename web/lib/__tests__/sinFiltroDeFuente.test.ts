// @vitest-environment node
//
// La herencia `datasetQueNoAplicaSinFiltro` (fase 4, D3, ronda 1; desde D11a sobre el catálogo tipado):
// lo que hoy servía `/api/indicadores` sin `periodo` con un `dataset` que no tiene ninguna edición con la
// expresión (la consulta sin filtro de fuente de la ruta vieja). Lo que fija:
//   · la variante por defecto entre TODAS las celdas del nivel (la más total; a igualdad, la de más
//     observaciones, `n_obs`, y luego la de menor texto) y su último periodo (por su primer día,
//     `fechas`) entre todas las ediciones, sin ninguna consulta a `observacion`;
//   · la pedida filtra sin preguntar por la de defecto;
//   · con `completar` en la escalera de hoy (y licencia que deja derivar), la variante y el periodo del
//     primer nivel de la escalera con dato, y el plan reconstruye; sin licencia de derivar, no;
//   · la licencia sin fuente (la clasificación más cerrada): bloqueada con dato, un 451 sin fuente; sin
//     dato, nada que negar;
//   · la lectura de un plan `todas`: sin filtro de edición ni de frecuencia, una fila por código (la
//     serie de menor id) con el predicado de servicio por serie; la reconstrucción y sus niveles con
//     dato, de cualquier edición.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FlagsLicencia } from "@/lib/core/licencias";
import { intervaloDePeriodo, type Frecuencia } from "@/lib/core/tiempo";
import type { FichaIndicador, FilaCatalogo, PlanLectura } from "@/lib/datos/resolver";

const bd = vi.hoisted(() => ({
  consultas: [] as { texto: string; valores: unknown[] }[],
}));

vi.mock("@/lib/db", () => {
  type Q = { texto: string; valores: unknown[] };
  const esFrag = (v: unknown): v is { __q: Q } => !!v && typeof v === "object" && "__q" in v;
  const responder = (q: Q): unknown[] => {
    bd.consultas.push(q);
    return [];
  };
  const sql = (strings: TemplateStringsArray, ...vals: unknown[]) => {
    let texto = strings[0]!;
    const valores: unknown[] = [];
    vals.forEach((v, i) => {
      if (esFrag(v)) {
        texto += v.__q.texto;
        valores.push(...v.__q.valores);
      } else {
        texto += "?";
        valores.push(v);
      }
      texto += strings[i + 1];
    });
    const q = { texto, valores };
    return { __q: q, then: (ok: (f: unknown[]) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(responder(q)).then(ok, mal) };
  };
  sql.json = (x: unknown) => ({ __q: { texto: "?", valores: [x] } });
  return { sql };
});
vi.mock("@/lib/datos/herencia", async (orig) => ({
  ...(await orig<object>()),
  nivelesDebajoDeHoy: async (nivel: string) => (nivel === "ccaa" ? ["provincia", "municipio"] : []),
}));

import { flagsSinFuente, resueltoSinFiltroDeFuente, type EntradaSinFiltro } from "@/lib/datos/sinFiltroDeFuente";
import { consultaLectura } from "@/lib/datos/leer";
import { consultaRollup, nivelesConDato } from "@/lib/datos/rollup";

const FLAGS: FlagsLicencia = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" };
const TOTAL = { normalizacion: "total" };

/** Una celda del catálogo tipado: su frecuencia, el primer día de cada periodo y sus observaciones. */
function celda(nivel: string, sourceId: string, periodos: string[], o: { m?: Record<string, string>; d?: Record<string, string>; n?: number; orden?: number; f?: Frecuencia } = {}): FilaCatalogo {
  const f = o.f ?? "anual";
  return {
    metadata: o.m ?? {}, dimensiones: o.d ?? TOTAL, nivel, sourceId, periodos, frecuencia: f,
    fechas: periodos.map((p) => intervaloDePeriodo(p, f)?.inicio ?? null), nObs: o.n ?? 1, ordenMetadata: o.orden ?? 1,
  };
}

const CATALOGO_BASE = [celda("provincia", "a", ["2021"]), celda("municipio", "b", ["2021", "2025"])];

function ficha(grupos: { s: string; flags: FlagsLicencia }[], catalogo: FilaCatalogo[] = CATALOGO_BASE): FichaIndicador {
  return {
    indicador: "poblacion",
    catalogo,
    grupos: grupos.map((g) => ({ sourceId: g.s, metadata: {}, dimensiones: {}, frecuencia: "anual", nSeries: 1, unidades: [], flags: g.flags })),
    ediciones: new Map(),
  };
}

const E = (extra: Partial<EntradaSinFiltro> = {}, catalogo?: FilaCatalogo[]): EntradaSinFiltro => ({
  ficha: ficha([{ s: "a", flags: FLAGS }], catalogo), dimensiones: TOTAL, referencia: null, variante: undefined,
  nivel: "pais", pideCompletar: false, agregable: false, ...extra,
});

beforeEach(() => {
  bd.consultas = [];
});

describe("resueltoSinFiltroDeFuente", () => {
  it("la variante más total de TODAS las celdas del nivel (a igualdad, la de más observaciones) y su último periodo", async () => {
    const catalogo = [
      celda("pais", "a", ["2000"], { m: { sexo: "hombres" }, n: 900, orden: 1 }),
      celda("pais", "a", ["2000"], { m: {}, n: 10, orden: 2 }),
      // La misma metadata en dos expresiones y dos ediciones: sus observaciones se suman (30 + 30 > 10).
      celda("pais", "a", ["2050"], { m: { sexo: "total" }, n: 30, orden: 3 }),
      celda("pais", "w", ["2100"], { m: { sexo: "total" }, d: { normalizacion: "per_capita" }, n: 30, orden: 3 }),
      // La de la expresión pedida, de otra edición: el último periodo es el de cualquiera de ellas.
      celda("pais", "w", ["2090", "2099"], { m: { sexo: "total" }, n: 0, orden: 3 }),
      // Otro nivel no cuenta.
      celda("ccaa", "a", ["2200"], { m: { sexo: "total" }, n: 5000, orden: 3 }),
    ];
    const { resuelto, periodo } = await resueltoSinFiltroDeFuente(E({}, catalogo));
    expect(periodo).toBe("2099");
    const plan = resuelto.planes[0]!;
    expect(plan).toEqual<PlanLectura>({
      sourceId: "", todas: true, nivelObs: "pais", variante: { sexo: "total" }, frecuencia: "anual", periodos: ["2099"],
      fechas: ["2099-01-01"], completar: false, anios: [2099], flags: FLAGS, unidad: null,
    });
    expect(resuelto.decididos).toEqual([{ anio: 2099, sourceId: null, flags: FLAGS, bloqueo: null }]);
    expect(resuelto).not.toHaveProperty("completado");
    // Sin ninguna consulta: todo sale del catálogo.
    expect(bd.consultas).toEqual([]);
  });

  it("a igualdad de observaciones, la de menor texto (el puesto de `metadata::text` que da la BD)", async () => {
    const catalogo = [
      celda("pais", "a", ["2001"], { m: { sexo: "total" }, n: 7, orden: 2 }),
      celda("pais", "a", ["2002"], { m: { edad: "total" }, n: 7, orden: 1 }),
    ];
    expect((await resueltoSinFiltroDeFuente(E({}, catalogo))).resuelto.planes[0]!.variante).toEqual({ edad: "total" });
    catalogo[0] = { ...catalogo[0]!, ordenMetadata: 0 };
    expect((await resueltoSinFiltroDeFuente(E({}, catalogo))).resuelto.planes[0]!.variante).toEqual({ sexo: "total" });
  });

  it("el último periodo por su primer día y, a igual día, la mayor etiqueta; su año y su día del catálogo", async () => {
    const catalogo = [
      celda("pais", "a", ["2024-T4"], { f: "trimestral" }),
      celda("pais", "b", ["2024-M11", "2024-M10"], { f: "mensual" }),
      celda("pais", "c", ["2024"]),
    ];
    const r = await resueltoSinFiltroDeFuente(E({}, catalogo));
    expect(r.periodo).toBe("2024-M11");
    expect(r.resuelto.planes[0]).toMatchObject({ frecuencia: "mensual", periodos: ["2024-M11"], fechas: ["2024-11-01"], anios: [2024] });
    // A igual primer día gana la mayor etiqueta (`o.periodo DESC` de hoy), y un periodo sin día no cuenta.
    const empate = [celda("pais", "a", ["2024-T4"], { f: "trimestral" }), celda("pais", "b", ["2024-M10"], { f: "mensual" }),
      { ...celda("pais", "c", ["2999"]), fechas: [null] }];
    expect((await resueltoSinFiltroDeFuente(E({}, empate))).periodo).toBe("2024-T4");
  });

  it("el periodo servido de una celda DIARIA se nombra «semanal», como hoy (D11a; desde D11b, por la frecuencia de su celda)", async () => {
    const diaria = [celda("pais", "a", ["2024-06-03", "2024-06-04"], { f: "diaria" })];
    const r = await resueltoSinFiltroDeFuente(E({}, diaria));
    expect(r.periodo).toBe("2024-06-04");
    expect(r.resuelto.planes[0]).toMatchObject({ frecuencia: "semanal", periodos: ["2024-06-04"], fechas: ["2024-06-04"], anios: [2024] });
    // Las demás, la de su celda.
    for (const [p, f] of [["2024-06-03", "semanal"], ["2024-M06", "mensual"], ["2024-T2", "trimestral"], ["2024-S1", "semestral"], ["2024", "anual"]] as const) {
      const x = await resueltoSinFiltroDeFuente(E({}, [celda("pais", "a", [p], { f })]));
      expect(x.resuelto.planes[0]!.frecuencia).toBe(f);
    }
  });

  it("la variante pedida filtra sin preguntar por la de defecto; sin dato, nada (y el eco, nulo)", async () => {
    const catalogo = [celda("pais", "a", ["2031"], { m: { sexo: "mujeres", edad: "total" } }), celda("pais", "a", ["2040"], { m: { sexo: "hombres" }, n: 99 })];
    const r = await resueltoSinFiltroDeFuente(E({ variante: { sexo: "mujeres" } }, catalogo));
    expect(r.periodo).toBe("2031");
    expect(r.resuelto.planes[0]!.variante).toEqual({ sexo: "mujeres" });
    const nada = await resueltoSinFiltroDeFuente(E({ variante: { sexo: "otras" } }, catalogo));
    expect(nada.periodo).toBeNull();
    expect(nada.resuelto).toMatchObject({ planes: [], decididos: [], haySerie: false, periodoServido: null });
  });

  it("con `completar` en la escalera de hoy: el primer nivel con dato de arriba abajo, y se reconstruye", async () => {
    const catalogo = [
      // En las provincias hay variante, pero ningún periodo con la expresión pedida: se sigue bajando.
      celda("provincia", "a", ["2023"], { d: { normalizacion: "per_capita" }, n: 3 }),
      celda("municipio", "b", ["2021", "2025"], { n: 30 }),
    ];
    const { resuelto, periodo } = await resueltoSinFiltroDeFuente(E({ nivel: "ccaa", pideCompletar: true, agregable: true, variante: { solo_pedida: "y" } }, catalogo));
    expect(periodo).toBe("2025");
    // La pedida filtra la lectura, pero el periodo es el de la de defecto, como hoy.
    expect(resuelto.planes[0]).toMatchObject({ completar: true, periodos: ["2025"], variante: { solo_pedida: "y" }, nivelObs: "ccaa" });
    expect(resuelto.completado).toEqual({ hecho: true });
  });

  it("sin licencia de derivar, o un indicador que no se agrega, no se reconstruye (el nivel tal cual)", async () => {
    const catalogo = [celda("ccaa", "a", ["2024"], { n: 3 })];
    const sinDerivar = await resueltoSinFiltroDeFuente({
      ...E({ nivel: "ccaa", pideCompletar: true, agregable: true }),
      ficha: ficha([{ s: "a", flags: { ...FLAGS, derivable: false } }], catalogo),
    });
    expect(sinDerivar.resuelto.planes[0]!.completar).toBe(false);
    expect(sinDerivar.resuelto.completado).toEqual({ hecho: false, motivo: "licencia" });
    const noAgrega = await resueltoSinFiltroDeFuente(E({ nivel: "ccaa", pideCompletar: true, agregable: false }, catalogo));
    expect(noAgrega.resuelto.completado).toEqual({ hecho: false, motivo: "no_agregable" });
  });

  it("la licencia sin fuente: la clasificación más cerrada; bloqueada con dato, decidida (451 sin fuente) y sin leer", async () => {
    const cerrada = { ...FLAGS, redistribuible: false, clasificacion: null };
    const catalogo = [celda("pais", "a", ["2019"])];
    const f = ficha([{ s: "a", flags: FLAGS }, { s: "w", flags: cerrada }], catalogo);
    expect(flagsSinFuente(f)).toEqual(cerrada);
    expect(flagsSinFuente(ficha([]))).toBeNull();
    const { resuelto } = await resueltoSinFiltroDeFuente({ ...E(), ficha: f });
    expect(resuelto.decididos).toEqual([{ anio: 2019, sourceId: null, flags: cerrada, bloqueo: "redistribuible" }]);
    expect(resuelto.planes).toEqual([]);
    expect(resuelto.bloqueados).toEqual({ 2019: "redistribuible" });
  });
});

describe("la lectura de un plan `todas`", () => {
  const PLAN: PlanLectura = {
    sourceId: "", todas: true, nivelObs: "pais", variante: {}, frecuencia: "anual", periodos: ["2100"], completar: false,
    anios: [2100], flags: FLAGS, unidad: null,
  };
  const texto = (q: unknown) => (q as { __q: { texto: string; valores: unknown[] } }).__q;

  it("sin edición ni frecuencia, una fila por código (la serie de menor id), con el predicado de servicio, sin ámbito", () => {
    const q = texto(consultaLectura({ indicador: "poblacion", dimensiones: { normalizacion: "total" }, plan: PLAN, filtro: { tipo: "todo" }, vigente: false, porCodigo: true }));
    expect(q.texto).toMatch(/SELECT DISTINCT ON \(o\.codigo_ine\)/);
    expect(q.texto).toMatch(/ORDER BY o\.codigo_ine, fs\.id\s*$/);
    expect(q.texto).toMatch(/AND o\.codigo_ine IS NOT NULL/);
    expect(q.texto).toMatch(/COALESCE\(fs\.redistribuible, rs\.redistribuible\) IS TRUE/);
    expect(q.texto).not.toMatch(/fs\.source_id =|fs\.frecuencia|geo\.ubicacion_nivel|ORDER BY x\.codigo/);
    // Y el plan normal sigue igual: con su edición y su frecuencia.
    const normal = texto(consultaLectura({ indicador: "poblacion", dimensiones: {}, plan: { ...PLAN, todas: undefined, sourceId: "a" }, filtro: { tipo: "todo" }, vigente: false }));
    expect(normal.texto).toMatch(/fs\.source_id = \?[\s\S]*fs\.frecuencia = \?/);
    expect(normal.texto).not.toMatch(/DISTINCT ON \(o\.codigo_ine\)/);
  });

  it("la reconstrucción `todas`: sin edición ni frecuencia en el dato ni en el peso; los niveles con dato, de cualquier edición", () => {
    const entrada = (plan: PlanLectura) => ({
      indicador: "poblacion", dimensiones: {}, plan: { ...plan, completar: true, nivelObs: "ccaa" },
      nivel: { nivel: "ccaa", profundidad: 1, esquema: "ine_ccaa" },
      escalera: [{ nivel: "provincia", profundidad: 2, esquema: "ine_provincia", conMiembros: true }],
      conDato: new Set(["provincia"]), cartografia: "ign", canonicas: false, filtro: { tipo: "todo" } as const, salida: null,
      peso: { codigo: "poblacion", dimensiones: { normalizacion: "total" } },
    });
    const todas = texto(consultaRollup(entrada(PLAN)));
    expect(todas.texto).not.toMatch(/fs\.source_id =|fs\.frecuencia/);
    const normal = texto(consultaRollup(entrada({ ...PLAN, todas: undefined, sourceId: "a" })));
    expect(normal.texto.match(/fs\.source_id = \?/g)).toHaveLength(2);
    expect(normal.texto).toMatch(/fs\.frecuencia = \?/);
    const f = ficha([{ s: "a", flags: FLAGS }]);
    expect([...nivelesConDato(f, { ...PLAN, periodos: ["2025"] }, { normalizacion: "total" }, "poblacion", ["provincia", "municipio"])]).toEqual(["municipio"]);
    expect([...nivelesConDato(f, { ...PLAN, todas: undefined, sourceId: "a", periodos: ["2025"] }, { normalizacion: "total" }, "poblacion", ["provincia", "municipio"])]).toEqual([]);
  });
});
