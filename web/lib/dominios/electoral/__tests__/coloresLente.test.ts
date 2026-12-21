/**
 * Los colores de las lentes electorales salen del módulo electoral (fase 5, P6b) y entran al mapa por
 * el camino general (`coloresDeLente` → `coloresOverride` → `coloresMatchExpression`). La red: lo que
 * pinta ahora el mapa es EXACTAMENTE la expresión que construía antes el propio mapa (los oráculos de
 * abajo son el código de `lib/colors.ts` y de `ElectionMap` de antes, copiados tal cual), para cada
 * lente, en claro y en oscuro, con el «sin dato» y el «no cumple» como resto.
 */
import { describe, expect, it } from "vitest";
import { NO_DATA, coloresMatchExpression } from "@/lib/colors";
import { claseDe, coloresPorClase } from "@/lib/core/clasesDato";
import type { Fila } from "@/lib/core/fila";
import { coloresDeLente, conValorDeLente, pintaColoresDeLente } from "@/lib/core/lens";
import type { Lens } from "@/lib/core/medida";
import { colorDePaso, interpolarRampa, oklabDe, pasosDeClases, RAMPA_SECUENCIAL } from "@/lib/map/rampas";
import { TOKENS_POR_DEFECTO } from "@/lib/map/tokensMapa";
import { lensToMapMode } from "@/lib/store/selectors";
import {
  CLASES_PARTICIPACION,
  CORTES_PARTICIPACION,
  INTENSIDAD_MINIMA_GRADUAL,
  colorGradual,
  coloresGanadorGradual,
  coloresParticipacion,
  conResultado,
} from "../coloresLente";
import { desdeFilaPlana, esResultado, type ResultadoAmbito } from "../tipos";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

// ─── Oráculos: el código de antes (`lib/colors.ts` y el `switch` de `ElectionMap`), tal cual ────

function cerrarMatchViejo(expr: unknown[], resto: string = NO_DATA): unknown {
  if (expr.length <= 2) return resto;
  expr.push(resto);
  return expr;
}
function ganadorViejo(items: Array<{ clave: string; ganador: { color: string } | null }>, resto: string): unknown {
  const expr: unknown[] = ["match", ["get", "clave"]];
  for (const it of items) {
    if (!it.ganador) continue;
    expr.push(it.clave, it.ganador.color);
  }
  return cerrarMatchViejo(expr, resto);
}
function gradualViejo(
  items: Array<{ clave: string; ganador: { color: string } | null; partidos: Array<{ pct: number }> }>,
  resto: string,
  fondo: string,
): unknown {
  const margenDe = (it: (typeof items)[number]): number | null => {
    if (!it.ganador) return null;
    const ord = [...it.partidos].sort((a, b) => b.pct - a.pct);
    if (ord.length === 0) return null;
    return Math.max(0, ord[0].pct - (ord[1]?.pct ?? 0));
  };
  let max = 0;
  for (const it of items) {
    const m = margenDe(it);
    if (m != null && m > max) max = m;
  }
  if (max === 0) max = 1;
  const out: Array<{ clave: string; color: string }> = [];
  for (const it of items) {
    const m = margenDe(it);
    if (m == null || !it.ganador) continue;
    const t = 0.2 + (1 - 0.2) * (m / max);
    out.push({ clave: it.clave, color: interpolarRampa([fondo, it.ganador.color], t) });
  }
  const expr: unknown[] = ["match", ["get", "clave"]];
  for (const e of out) expr.push(e.clave, e.color);
  return cerrarMatchViejo(expr, resto);
}
function participacionViejo(
  items: Array<{ clave: string; participacion: { pct: number } | null }>,
  resto: string,
  pasos: readonly string[],
): unknown {
  const cortes = [0.6, 0.65, 0.7, 0.75];
  const colores = pasosDeClases(cortes.length + 1).map((p) => colorDePaso(p, pasos));
  const colorFor = (pct: number) => {
    let i = 0;
    while (i < cortes.length && pct >= cortes[i]) i++;
    return colores[i];
  };
  const expr: unknown[] = ["match", ["get", "clave"]];
  for (const it of items) {
    if (!it.participacion) continue;
    expr.push(it.clave, colorFor(it.participacion.pct));
  }
  return cerrarMatchViejo(expr, resto);
}
function podioViejo(
  items: Array<{ clave: string; partidos: Array<{ votos: number; color: string }> }>,
  rank: 1 | 2 | 3,
  resto: string,
): unknown {
  const expr: unknown[] = ["match", ["get", "clave"]];
  for (const it of items) {
    const ordenados = [...it.partidos].sort((a, b) => b.votos - a.votos);
    const p = ordenados[rank - 1];
    if (!p) continue;
    expr.push(it.clave, p.color);
  }
  return cerrarMatchViejo(expr, resto);
}
/** La expresión que pintaba `ElectionMap` en el modo de la lente (el `switch` de antes). */
function exprVieja(lens: Lens, results: readonly Fila[], resto: string, tema: { fuera: string; seq: readonly string[] }) {
  const r = results.filter(esResultado).map((f) => plana(f));
  switch (lens.kind) {
    case "ganador":
      return ganadorViejo(r, resto);
    case "ganador-gradual":
      return gradualViejo(r, resto, tema.fuera);
    case "participacion":
      return participacionViejo(r, resto, tema.seq);
    case "podio":
      return podioViejo(r, (lens as { rank: 1 | 2 | 3 }).rank, resto);
  }
  throw new Error(lens.kind);
}
/** La regla de antes de `MapCanvas` para un grupo pintado por una lente electoral. */
const conValorViejo = (f: Fila) => esResultado(f) && (plana(f).ganador != null || plana(f).participacion != null);

// ─── Filas sintéticas: con empates, sin ganador, sin participación, en los cortes y sin bloque ────

/** Generador determinista (mulberry32). */
function azar(semilla: number) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const PALETA = ["#1f77b4", "#d62728", "#2ca02c", "#9467bd", "#ff7f0e", "#8c564b", "#e377c2"];
const SIGLAS = ["PP", "PSOE", "VOX", "SUMAR", "ERC", "JxCAT", "BNG"];
const CORTES_Y_VECINOS = [0.6, 0.65, 0.7, 0.75].flatMap((c) => [c, c - 1e-12, c + 1e-12, c - Number.EPSILON / 2]);

function filas(semilla: number, n: number): Fila[] {
  const r = azar(semilla);
  const out: Fila[] = [];
  for (let i = 0; i < n; i++) {
    const clave = `id:${1000 + i}`;
    if (r() < 0.05) {
      out.push({ id: i, clave, nombre: clave }); // sin bloque electoral
      continue;
    }
    const k = Math.floor(r() * 6); // 0…5 partidos
    const votos = Array.from({ length: k }, () => (r() < 0.2 ? 100 : Math.floor(r() * 1000)));
    const total = votos.reduce((a, b) => a + b, 0) || 1;
    const partidos = votos
      .map((v, j) => ({ sigla: SIGLAS[j], color: PALETA[(j + i) % PALETA.length], votos: v, pct: v / total, escanos: 0 }))
      .sort((a, b) => b.votos - a.votos);
    const conPart = r() < 0.9;
    const pct = r() < 0.3 ? CORTES_Y_VECINOS[Math.floor(r() * CORTES_Y_VECINOS.length)] : 0.4 + r() * 0.5;
    const fila: ResultadoAmbito = conBloque({
      id: i,
      clave,
      nombre: clave,
      ganador: k > 0 && r() < 0.95 ? partidos[0] : null,
      partidos,
      participacion: conPart ? { censo: 1000, votantes: 700, validos: 690, blancos: 5, nulos: 5, pct } : null,
    });
    out.push(fila);
  }
  return out;
}

const LENTES: readonly Lens[] = [
  { kind: "ganador" },
  { kind: "ganador-gradual" },
  { kind: "participacion" },
  { kind: "podio", rank: 1 },
  { kind: "podio", rank: 2 },
  { kind: "podio", rank: 3 },
];
const TEMAS = [TOKENS_POR_DEFECTO.claro, TOKENS_POR_DEFECTO.oscuro];

describe("los colores de las lentes electorales = la expresión que pintaba el mapa", () => {
  const casos = LENTES.flatMap((l) => TEMAS.map((t) => [`${l.kind}${"rank" in l ? (l as { rank: number }).rank : ""} · ${t.tema}`, l, t] as const));

  it.each(casos)("%s", (_n, lens, tema) => {
    for (const semilla of [1, 2, 3, 42, 2023]) {
      const fs = filas(semilla, 400);
      for (const resto of [NO_DATA, tema.fuera]) {
        const nueva = coloresMatchExpression(coloresDeLente(lens, fs, tema) ?? [], resto);
        expect(nueva).toEqual(exprVieja(lens, fs, resto, tema));
      }
    }
  });

  it("sin filas con resultado, el resto a secas (nunca una match sin pares)", () => {
    const sinBloque: Fila[] = [{ id: 1, clave: "ADM:503", nombre: "x" }];
    for (const lens of LENTES) {
      for (const tema of TEMAS) {
        expect(coloresMatchExpression(coloresDeLente(lens, sinBloque, tema) ?? [], NO_DATA)).toBe(NO_DATA);
        expect(exprVieja(lens, sinBloque, NO_DATA, tema)).toBe(NO_DATA);
      }
    }
  });

  it("las electorales pintan en el modo de colores propios; las del núcleo, no dan colores", () => {
    for (const lens of LENTES) {
      expect(pintaColoresDeLente(lens)).toBe(true);
      expect(lensToMapMode(lens)).toEqual({ kind: "simulado" });
    }
    for (const lens of [{ kind: "politico" }, { kind: "query", queryId: "q" }, { kind: "gobierno" }] as Lens[]) {
      expect(pintaColoresDeLente(lens)).toBe(false);
      expect(coloresDeLente(lens, filas(1, 10), TOKENS_POR_DEFECTO.claro)).toBeNull();
    }
  });

  it("un grupo tiene valor con la misma regla que antes (un ganador o una participación)", () => {
    const fs = filas(7, 300);
    for (const lens of LENTES) {
      const conValor = conValorDeLente(lens)!;
      for (const f of fs) expect(conValor(f)).toBe(conValorViejo(f));
    }
    expect(conResultado).toBe(conValorDeLente({ kind: "ganador" }));
  });
});

describe("la participación: una medida con clases, sus cinco de siempre", () => {
  it("cortes 60, 65, 70 y 75 %; un valor igual a un corte va a la clase de arriba", () => {
    expect(CORTES_PARTICIPACION).toEqual([0.6, 0.65, 0.7, 0.75]);
    const indice = (v: number) => CLASES_PARTICIPACION.indexOf(claseDe(v, CLASES_PARTICIPACION)!);
    expect([0.59, 0.5999999999999999, 0.6, 0.64, 0.65, 0.7, 0.7499, 0.75, 0.99, 1.2].map(indice)).toEqual([
      0, 0, 1, 1, 2, 3, 3, 4, 4, 4,
    ]);
    // El límite inclusivo es el número justo anterior al corte.
    for (const [i, c] of CORTES_PARTICIPACION.entries()) {
      const hasta = CLASES_PARTICIPACION[i].hasta!;
      expect(hasta).toBeLessThan(c);
      expect(c - hasta).toBeLessThanOrEqual(Number.EPSILON);
    }
  });

  it("los pasos 2, 4, 5, 6 y 8 de la rampa secuencial del tema, en el mapa y en su leyenda", () => {
    for (const pasos of [RAMPA_SECUENCIAL.claro, RAMPA_SECUENCIAL.oscuro]) {
      const esperados = [pasos[1], pasos[3], pasos[4], pasos[5], pasos[7]];
      expect(coloresParticipacion(pasos)).toEqual(esperados);
      const items = [0.42, 0.6, 0.67, 0.7, 0.81].map((pct, i) => ({ id: i, clave: `x${i}`, nombre: "x", participacion: { pct } }));
      const pintados = coloresPorClase(items, (it) => it.participacion.pct, CLASES_PARTICIPACION, pasos).map((c) => c.color);
      expect(pintados).toEqual(esperados);
    }
    expect(coloresParticipacion()).toEqual(coloresParticipacion(RAMPA_SECUENCIAL.claro));
  });
});

describe("ganador con su ventaja", () => {
  type Item = { clave: string; ganador: { color: string } | null; partidos: Array<{ pct: number }> };
  const conBloque = (xs: Item[]): Fila[] =>
    xs.map((x, i) => desdeFilaPlana({ id: i, nombre: x.clave, participacion: null, ...x } as unknown as Fila));
  const items = conBloque([
    // margen 0.20 (máximo de la vista) → t = 1 → color saturado.
    { clave: "A", ganador: { color: "#ff0000" }, partidos: [{ pct: 0.6 }, { pct: 0.4 }] },
    // margen 0.05 → t = 0.2 + 0.8·(0.05/0.20) = 0.4 → color mezclado con el fondo del mapa.
    { clave: "B", ganador: { color: "#ff0000" }, partidos: [{ pct: 0.5 }, { pct: 0.45 }] },
    // sin ganador → omitido.
    { clave: "C", ganador: null, partidos: [{ pct: 0.3 }] },
  ]);

  it("omite los items sin ganador y la unidad con el margen máximo lleva el color pleno", () => {
    const out = coloresGanadorGradual(items);
    expect(out.map((e) => e.clave)).toEqual(["A", "B"]);
    expect(out.find((e) => e.clave === "A")!.color).toBe("#ff0000");
  });

  it("aplica el suelo t ≥ 0,2 cuando todos los márgenes son nulos", () => {
    const empate = conBloque([{ clave: "X", ganador: { color: "#ff0000" }, partidos: [{ pct: 0.5 }, { pct: 0.5 }] }]);
    const fondo = TOKENS_POR_DEFECTO.claro.fuera;
    const c = coloresGanadorGradual(empate, fondo)[0].color;
    expect(c).toBe(colorGradual("#ff0000", INTENSIDAD_MINIMA_GRADUAL, fondo));
    expect(c).not.toBe(fondo);
    expect(c).not.toBe("#ff0000");
  });

  it("mezcla hacia el fondo del tema (--map-fuera), no hacia blanco", () => {
    const L = (c: string) => oklabDe(c)![0];
    const rojo = L("#ff0000");
    const ajustada = (fondo: string) => coloresGanadorGradual(items, fondo).find((e) => e.clave === "B")!.color;
    expect(L(ajustada(TOKENS_POR_DEFECTO.oscuro.fuera))).toBeLessThan(rojo);
    expect(L(ajustada(TOKENS_POR_DEFECTO.claro.fuera))).toBeGreaterThan(rojo);
    expect(coloresGanadorGradual(items)).toEqual(coloresGanadorGradual(items, TOKENS_POR_DEFECTO.claro.fuera));
  });
});
