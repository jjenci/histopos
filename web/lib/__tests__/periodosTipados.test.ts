// @vitest-environment node
//
// Los periodos tipados del servidor (fase 4, D11a; ING-42 en la app): el año, el orden, el último día y
// qué periodo casa con un tiempo salen del PRIMER DÍA del catálogo (`catalogo_cobertura.fechas`) y de la
// frecuencia de la celda, no de leer la etiqueta. Lo que fija:
//   · `finDePeriodo` es el `fin` de `intervaloDePeriodo` en todas las frecuencias (años bisiestos,
//     antes de Cristo, semanas que cruzan el año, el paso del 1 a. C. al 1);
//   · las cuatro reglas tipadas dan lo mismo que las de hoy (`periodoEnTiempo`, `periodosHasta`,
//     `periodosEnAnios`, `periodosDelEje`) sobre periodos generados, y lanzan igual con dos frecuencias;
//   · `periodoTipado` lee la fecha tal como la escribe Postgres (`4500-01-01 BC`) y descarta lo que no
//     tiene día;
//   · la variante por defecto desempata por `n_obs` (sumando sus expresiones) y por el puesto del texto
//     de la metadata, sin consultas;
//   · la ficha lee las columnas tipadas por su nombre (nunca `c.*`).

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  intervaloDePeriodo,
  periodoEnTiempo,
  periodosEnAnios,
  periodosHasta,
  tiempoDeAnio,
  tiempoDeInstante,
  TIEMPO_ULTIMO,
  type Frecuencia,
  type ReglaTiempo,
  type Tiempo,
} from "@/lib/core/tiempo";
import { periodosDelEje, type EjePedido } from "@/lib/core/datos";

const bd = vi.hoisted(() => ({ consultas: [] as string[], filas: [] as unknown[] }));
vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray) => {
    const texto = strings.join("?");
    return {
      then: (ok: (f: unknown[]) => unknown, mal?: (e: unknown) => unknown) => {
        bd.consultas.push(texto);
        const filas = /catalogo_cobertura/.test(texto) ? bd.filas : [];
        return Promise.resolve(filas).then(ok, mal);
      },
    };
  };
  sql.json = (x: unknown) => x;
  return { sql };
});

import {
  finDePeriodo,
  periodoEnTiempoTipado,
  periodoTipado,
  periodosDelEjeTipado,
  periodosEnAniosTipado,
  periodosHastaTipado,
  torceduraDeCelda,
  type PeriodoTipado,
} from "@/lib/datos/periodos";
import { fichaIndicador, varianteDefecto, type FichaIndicador, type FilaCatalogo } from "@/lib/datos/resolver";
import { olvidarDatos } from "@/lib/datos/memoria";

beforeEach(() => {
  bd.consultas = [];
  bd.filas = [];
  olvidarDatos();
});

/** Las etiquetas de un año en una frecuencia (las semanas y los días: unos cuantos, con los bordes). */
function etiquetas(anio: number, f: Frecuencia): string[] {
  const a = `${anio < 0 ? "-" : ""}${String(Math.abs(anio)).padStart(f === "diaria" || f === "semanal" ? 4 : 1, "0")}`;
  if (f === "anual") return [String(anio)];
  if (f === "semestral") return [1, 2].map((n) => `${anio}-S${n}`);
  if (f === "trimestral") return [1, 2, 3, 4].map((n) => `${anio}-T${n}`);
  if (f === "mensual") return Array.from({ length: 12 }, (_, k) => `${anio}-M${String(k + 1).padStart(2, "0")}`);
  return ["01-01", "02-23", "02-26", "02-28", "02-29", "06-30", "12-25", "12-26", "12-31"].map((d) => `${a}-${d}`);
}
const FRECUENCIAS: Frecuencia[] = ["anual", "semestral", "trimestral", "mensual", "semanal", "diaria"];
const ANIOS = [-4713, -4500, -101, -5, -1, 1, 4, 100, 1600, 1900, 2000, 2023, 2024];

/** El periodo tipado como lo traería el catálogo (el primer día, del intervalo de hoy). */
const tipado = (periodo: string, frecuencia: Frecuencia): PeriodoTipado | null => {
  const i = intervaloDePeriodo(periodo, frecuencia);
  return i ? periodoTipado(periodo, frecuencia, i.inicio) : null;
};

describe("finDePeriodo", () => {
  it("es el `fin` de `intervaloDePeriodo` en todas las frecuencias", () => {
    let n = 0;
    for (const f of FRECUENCIAS) {
      for (const anio of ANIOS) {
        for (const p of etiquetas(anio, f)) {
          const i = intervaloDePeriodo(p, f);
          if (!i) continue;
          n++;
          expect(finDePeriodo(i.inicio, f), `${p} ${f}`).toBe(i.fin);
        }
      }
    }
    expect(n).toBeGreaterThan(400);
    // La semana que cruza del 1 a. C. al 1 (sin año 0).
    expect(finDePeriodo("-0001-12-29", "semanal")).toBe("0001-01-04");
  });
});

describe("periodoTipado", () => {
  it("lee el primer día como lo escribe Postgres; sin día, nada", () => {
    expect(periodoTipado("-4500", "anual", "4500-01-01 BC")).toEqual({ periodo: "-4500", frecuencia: "anual", anio: -4500, inicio: "-4500-01-01" });
    expect(periodoTipado("2024-T2", "trimestral", "2024-04-01")).toEqual({ periodo: "2024-T2", frecuencia: "trimestral", anio: 2024, inicio: "2024-04-01" });
    expect(periodoTipado("730", "anual", "0730-01-01")?.anio).toBe(730);
    expect(periodoTipado("0", "anual", null)).toBeNull();
    expect(periodoTipado("x", "anual", "no es una fecha")).toBeNull();
  });
});

// ─── Las reglas tipadas frente a las de hoy ─────────────────────────────────

/** Un generador con semilla (para que un fallo se pueda repetir). */
function rng(semilla: number) {
  let s = semilla >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("las reglas tipadas dan lo mismo que las de hoy", () => {
  it("corte, ventana, rango, `vigente` y días, sobre 800 conjuntos generados", () => {
    const r = rng(11);
    const elegir = <X,>(xs: readonly X[]) => xs[Math.floor(r() * xs.length)]!;
    let casos = 0;
    for (let k = 0; k < 800; k++) {
      const f = elegir(FRECUENCIAS);
      const anios = [...new Set(Array.from({ length: 1 + Math.floor(r() * 4) }, () => elegir(ANIOS)))];
      const todas = anios.flatMap((a) => etiquetas(a, f));
      // Un subconjunto desordenado (los periodos con dato llegan en cualquier orden) con repetidos.
      const ps = todas.filter(() => r() < 0.6).concat(todas.filter(() => r() < 0.1)).sort(() => r() - 0.5);
      const hoy = ps.map((periodo) => ({ periodo, frecuencia: f }));
      const nuevos = ps.map((p) => tipado(p, f)).filter((x): x is PeriodoTipado => x !== null);
      const ver = (x: { periodo: string } | null | undefined) => x?.periodo ?? null;
      const tiempos: Tiempo[] = [TIEMPO_ULTIMO, ...anios.map(tiempoDeAnio), tiempoDeAnio(elegir(ANIOS))];
      for (const p of ps.slice(0, 3)) {
        const i = intervaloDePeriodo(p, f);
        if (i) for (const d of [i.inicio, i.fin]) tiempos.push(tiempoDeInstante(d)!);
      }
      for (const t of tiempos) {
        for (const regla of ["exacto", "vigente"] as ReglaTiempo[]) {
          casos++;
          expect(ver(periodoEnTiempoTipado(nuevos, t, regla))).toBe(ver(periodoEnTiempo(hoy, t, regla)));
          const eje: EjePedido = { tipo: "corte", tiempo: t };
          expect(periodosDelEjeTipado(nuevos, eje, regla).map(ver)).toEqual(periodosDelEje(hoy, eje, regla).map(ver));
        }
        expect(periodosHastaTipado(nuevos, t).map(ver)).toEqual(periodosHasta(hoy, t).map(ver));
        for (const n of [1, 3, 60]) {
          const eje: EjePedido = { tipo: "ventana", n, hasta: t };
          expect(periodosDelEjeTipado(nuevos, eje).map(ver)).toEqual(periodosDelEje(hoy, eje).map(ver));
        }
      }
      const [d, h] = [elegir(ANIOS), elegir(ANIOS)].sort((a, b) => a - b);
      expect(periodosEnAniosTipado(nuevos, d!, h!).map(ver)).toEqual(periodosEnAnios(hoy, d!, h!).map(ver));
      const rango: EjePedido = { tipo: "rango", desde: d!, hasta: h! };
      expect(periodosDelEjeTipado(nuevos, rango).map(ver)).toEqual(periodosDelEje(hoy, rango).map(ver));
    }
    expect(casos).toBeGreaterThan(5000);
  }, 120_000);

  it("entre dos que empiezan el mismo día, el que va después (como `periodoEnTiempo`)", () => {
    const a = periodoTipado("x", "anual", "2024-01-01")!;
    const b = periodoTipado("y", "anual", "2024-01-01")!;
    for (const t of [tiempoDeAnio(2024), TIEMPO_ULTIMO, tiempoDeInstante("2024-03-01")!]) {
      expect(periodoEnTiempoTipado([a, b], t)).toBe(b);
      expect(periodoEnTiempoTipado([b, a], t, "vigente")).toBe(a);
      expect(periodoEnTiempo([{ periodo: "2024", frecuencia: "anual" as const, k: 1 }, { periodo: "2024", frecuencia: "anual" as const, k: 2 }], t)?.k).toBe(2);
    }
  });

  it("con dos frecuencias lanza, como la regla de hoy; un día que no existe no casa con nada", () => {
    const mezcla = [tipado("2024", "anual")!, tipado("2024-M01", "mensual")!];
    expect(() => periodosDelEjeTipado(mezcla, { tipo: "corte", tiempo: TIEMPO_ULTIMO })).toThrow(/UNA frecuencia/);
    const malo: Tiempo = { anio: 2024, instante: "2024-02-30" };
    expect(periodoEnTiempoTipado([tipado("2024", "anual")!], malo)).toBeNull();
    expect(periodosHastaTipado([tipado("2024", "anual")!], malo)).toEqual([]);
  });
});

// ─── La variante por defecto y la ficha ─────────────────────────────────────

const celda = (m: Record<string, string>, extra: Partial<FilaCatalogo> = {}): FilaCatalogo => ({
  metadata: m, dimensiones: {}, nivel: "pais", sourceId: "a", periodos: ["2020"], frecuencia: "anual",
  fechas: ["2020-01-01"], nObs: 1, ordenMetadata: 1, ...extra,
});
const ficha = (catalogo: FilaCatalogo[]): FichaIndicador => ({ indicador: "x", catalogo, grupos: [], ediciones: new Map() });

describe("varianteDefecto", () => {
  it("la más total; a igualdad, la de más observaciones (sumando sus expresiones) y luego la de menor texto; sin consultas", () => {
    const f = ficha([
      celda({ sexo: "hombres" }, { nObs: 900, ordenMetadata: 1 }),
      celda({ sexo: "total" }, { nObs: 40, ordenMetadata: 3 }),
      celda({ sexo: "total" }, { nObs: 40, ordenMetadata: 3, dimensiones: { normalizacion: "per_capita" } }),
      celda({ edad: "total" }, { nObs: 70, ordenMetadata: 2 }),
      // Otro nivel u otra edición no cuentan.
      celda({ edad: "total" }, { nObs: 500, ordenMetadata: 2, nivel: "ccaa" }),
      celda({ edad: "total" }, { nObs: 500, ordenMetadata: 2, sourceId: "b" }),
    ]);
    expect(varianteDefecto(f, "pais", "a")).toEqual({ sexo: "total" });
    // A igualdad de observaciones, el menor puesto de su texto.
    const g = ficha([celda({ sexo: "total" }, { nObs: 5, ordenMetadata: 4 }), celda({ edad: "total" }, { nObs: 5, ordenMetadata: 2 })]);
    expect(varianteDefecto(g, "pais", "a")).toEqual({ edad: "total" });
    // Una sola «más total», sin desempate.
    expect(varianteDefecto(ficha([celda({}), celda({ sexo: "hombres" }, { nObs: 99 })]), "pais", "a")).toEqual({});
    expect(varianteDefecto(f, "municipio", "a")).toBeNull();
    expect(bd.consultas).toEqual([]);
  });
});

describe("celdas torcidas (D11b, fleco de D11a)", () => {
  it("fechas y periodos de distinta longitud, o una frecuencia desconocida o nula: torcida, con el motivo", () => {
    expect(torceduraDeCelda({ periodos: ["2023", "2024"], fechas: ["2023-01-01", "2024-01-01"], frecuencia: "anual" })).toBeNull();
    expect(torceduraDeCelda({ periodos: [], fechas: [], frecuencia: "diaria" })).toBeNull();
    expect(torceduraDeCelda({ periodos: ["2023", "2024"], fechas: ["2023-01-01"], frecuencia: "anual" })).toBe("2 periodos y 1 fechas");
    expect(torceduraDeCelda({ periodos: ["2023"], fechas: null, frecuencia: "anual" })).toBe("1 periodos y 0 fechas");
    expect(torceduraDeCelda({ periodos: ["2023"], fechas: ["2023-01-01"], frecuencia: "bienal" })).toBe("frecuencia «bienal» desconocida");
    expect(torceduraDeCelda({ periodos: ["2023"], fechas: ["2023-01-01"], frecuencia: null })).toBe("frecuencia nula desconocida");
  });

  it("la ficha deja fuera la celda torcida (sin serie) y lo dice en el registro; las sanas, tal cual", async () => {
    bd.filas = [
      { metadata: {}, dimensiones: {}, nivel: "pais", source_id: "a", periodos: ["2023", "2024"], frecuencia: "anual",
        fechas: ["2023-01-01"], n_obs: 2, orden_metadata: 1 },
      { metadata: {}, dimensiones: {}, nivel: "pais", source_id: "b", periodos: ["2024-M01"], frecuencia: "mensual",
        fechas: ["2024-01-01"], n_obs: 1, orden_metadata: 1 },
    ];
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = await fichaIndicador("x");
    expect(f.catalogo.map((c) => c.sourceId)).toEqual(["b"]);
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]![0]).toMatch(/celda torcida en catalogo_cobertura \(x, pais, a\): 2 periodos y 1 fechas; se trata como sin serie/);
    error.mockRestore();
  });
});

describe("fichaIndicador", () => {
  it("lee las columnas tipadas de la 177 por su nombre y las pasa a la ficha", async () => {
    bd.filas = [
      { metadata: {}, dimensiones: {}, nivel: "pais", source_id: "a", periodos: ["-4500", "2024"], frecuencia: "anual",
        fechas: ["4500-01-01 BC", "2024-01-01"], n_obs: 12, orden_metadata: 1 },
      { metadata: { m: "1" }, dimensiones: {}, nivel: "pais", source_id: "a", periodos: ["2024-Q1"], frecuencia: "quincenal",
        fechas: [null], n_obs: null, orden_metadata: 2 },
    ];
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = await fichaIndicador("x");
    expect(f.catalogo[0]).toEqual({
      metadata: {}, dimensiones: {}, nivel: "pais", sourceId: "a", periodos: ["-4500", "2024"], frecuencia: "anual",
      fechas: ["4500-01-01 BC", "2024-01-01"], nObs: 12, ordenMetadata: 1,
    });
    // Una frecuencia que el contrato no conoce no se inventa: la celda está torcida y no se sirve (D11b),
    // con un error claro en el registro.
    expect(f.catalogo).toHaveLength(1);
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/celda torcida en catalogo_cobertura \(x, pais, a\): frecuencia «quincenal» desconocida/));
    error.mockRestore();
    const q = bd.consultas.find((t) => /catalogo_cobertura/.test(t))!;
    expect(q).not.toMatch(/\bc\.\*|SELECT \*/);
    expect(q).toMatch(/c\.frecuencia/);
    expect(q).toMatch(/c\.fechas::text\[\] AS fechas/);
    expect(q).toMatch(/c\.n_obs::float8 AS n_obs/);
    expect(q).toMatch(/dense_rank\(\) OVER \(ORDER BY c\.metadata::text\)/);
    // Los grupos de series, por la frecuencia tipada de la 176; y ninguna lectura de `observacion`.
    expect(bd.consultas.some((t) => /GROUP BY fs\.source_id, fs\.metadata, fs\.dimensiones, fs\.frecuencia/.test(t))).toBe(true);
    expect(bd.consultas.some((t) => /indicadores\.observacion/.test(t))).toBe(false);
  });
});
