import { describe, expect, it } from "vitest";
import type { SelectionGroup, VotosPartido } from "../types";
import type { QueryMetric, VersionEscenario } from "../store/types";
import { DATO_INICIAL } from "../core/datoActivo";
import { aggregateNacional } from "../query/aggregateNacional";
import { lensToMapMode, selectGroupAggregate } from "../store/selectors";
import { operacionDistritoUnico } from "../dominios/electoral/rereparto";
import {
  agregar,
  ambitoPayloadFromGroup, readAmbitoPayload, type AmbitoPayload,
} from "../core/ambito";
import { agregarEnSusPadres } from "@/lib/core/padres";
import { METRIC_DESCRIPTORS, metricLabel, getDescriptor, isCross, changeKind } from "../core/metrics";
import { getMetricValue, indicadoresDeMetricas, computeGradientColors } from "../query/evaluateQuery";
import { origenDeTerritorio, origenMasFuerte } from "../core/origen";
import {
  conOperaciones,
  esReal,
  padreDe,
  sanearBase,
  sanearEdicionesGenerales,
  tieneEdicionesGenerales,
  versionNueva,
} from "../core/escenario";
import { LENS_DESCRIPTORS, lensLabel, lensLeyenda } from "../core/lens";
import { resolveExpr, exprLabel, metricaDeGrupo, isBaseMetric } from "../core/expr";
import type { MetricExpr, MetricRegistry } from "../core/expr";
import { proyectarAmbito } from "../core/projection";
import {
  selectContextoActivo, escenarioLabel,
  selectAncestor, selectAmbito,
} from "../store/selectors";
import { buildHierarchy } from "../core/hierarchy";
import type { HierarchyData } from "../types";
import type { Lens } from "../store/types";
import { grupo } from "./_fixtures";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

// ── Fixtures ──────────────────────────────────────────────────────────────────

function vp(sigla: string, votos: number, escanos: number, color = "#111"): VotosPartido {
  return { sigla, color, votos, pct: 0, escanos };
}

function prov(
  codigo: string,
  partidos: VotosPartido[],
  censo: number,
  escanosCirc: number,
): ResultadoAmbito {
  const validos = partidos.reduce((s, p) => s + p.votos, 0);
  return conBloque({
    id: Number(codigo),
    clave: codigo,
    nombre: `Prov ${codigo}`,
    ganador: [...partidos].sort((a, b) => b.votos - a.votos)[0] ?? null,
    partidos,
    participacion: { censo, votantes: validos, validos, blancos: 0, nulos: 0, pct: validos / censo },
    escanos_circunscripcion: escanosCirc,
  });
}

const items: ResultadoAmbito[] = [
  prov("01", [vp("PP", 1000, 3), vp("PSOE", 800, 2), vp("VOX", 200, 1)], 2500, 6),
  prov("02", [vp("PSOE", 1200, 4), vp("PP", 900, 3), vp("SUMAR", 300, 0)], 3000, 7),
  prov("03", [vp("PP", 500, 2), vp("PSOE", 450, 1)], 1200, 3),
];

// ── Regresión: agregar() == aggregateNacional() ─────────────────────────────────

describe("core/agregar vs aggregateNacional", () => {
  it("reproduce el agregado nacional (escanosCirc: capacidad)", () => {
    // La raíz por su clave (fase 3, C9a).
    const esperado = aggregateNacional(items, { codigo: "id:77" });
    const obtenido = agregar(items, {
      id: 0,
      clave: "id:77",
      nombre: "Total",
    });
    expect(obtenido).toEqual(esperado);
  });

  it("devuelve null sin items", () => {
    expect(agregar([], { id: 0, clave: "ES", nombre: "España" })).toBeNull();
  });
});

// ── Regresión: agregar() == selectGroupAggregate() ──────────────────────────────

describe("core/agregar vs selectGroupAggregate", () => {
  const group: SelectionGroup = grupo({ id: "g1", label: "Mi grupo", color: "#3b82f6", codigos: ["01", "03"] });

  it("reproduce el agregado de grupo (escanosCirc: asignados)", () => {
    const esperado = selectGroupAggregate(items, group);
    const codigos = group.miembros.map((m) => m.codigo);
    const miembros = items.filter((it) => codigos.includes(it.clave));
    const obtenido = agregar(miembros, {
      id: -1,
      clave: group.id,
      nombre: group.label,
      conjunto: true,
    });
    expect(obtenido).toEqual(esperado);
  });

  it("devuelve null si ningún miembro está presente", () => {
    const vacio: SelectionGroup = grupo({ ...group, codigos: ["99"], miembros: undefined });
    expect(selectGroupAggregate(items, vacio)).toBeNull();
    const codigosVacio = vacio.miembros.map((m) => m.codigo);
    const miembros = items.filter((it) => codigosVacio.includes(it.clave));
    expect(agregar(miembros, { id: -1, clave: vacio.id, nombre: vacio.label, conjunto: true })).toBeNull();
  });
});

// ── Modo distrito único (Fase 4, paso 2): re-reparto sobre el voto combinado ─────

describe("core/agregar — modo distrito único", () => {
  const opts = { id: -1, clave: "es", nombre: "España", conjunto: true };

  it("re-reparte la capacidad combinada y mantiene votos/pct; difiere de la suma", () => {
    const suma = agregar(items, opts)!;
    // El distrito único es una operación del escenario sobre el agregado (fase 5, P7c).
    const distrito = operacionDistritoUnico().sobreAgregado(suma, items, { conjunto: true });

    const capacidad = items.reduce((s, it) => s + (plana(it).escanos_circunscripcion ?? 0), 0); // 16
    const totalDistrito = plana(distrito).partidos.reduce((s, p) => s + p.escanos, 0);

    // Reparte exactamente la capacidad total como una sola circunscripción.
    expect(totalDistrito).toBe(capacidad);
    expect(plana(distrito).escanos_circunscripcion).toBe(capacidad);
    // Solo cambian los escaños: votos y pct por sigla quedan igual que en la suma.
    expect(plana(distrito).partidos.map((p) => [p.sigla, p.votos])).toEqual(plana(suma).partidos.map((p) => [p.sigla, p.votos]));
    // El reparto de escaños difiere del de la suma (si no, no aportaría nada).
    expect(plana(distrito).partidos.map((p) => p.escanos)).not.toEqual(plana(suma).partidos.map((p) => p.escanos));
  });

  it("sin operación de reparto equivale al modo suma (preserva la Σ de escaños)", () => {
    const suma = agregar(items, opts);
    // «Suma» ya no es una opción del agregado: es no aplicar ninguna operación (`useRepartoGrupo` da `null`).
    const sumaExplicita = selectGroupAggregate(items, { id: "es", label: "España", color: "#000", miembros: items.map((it) => ({ nivel: "provincia", codigo: it.clave })) }, null);
    expect(sumaExplicita).toEqual(suma);
  });
});

// ── CCAA como ámbito canónico (Fase 4, paso 3) ──────────────────────────────────

// Desde la fase 3 (C5b), por la jerarquía: sin `Comunidad.provincias` (`/api/ccaa`), el adaptador
// de la base provincial del módulo electoral (`agregarEnSusPadres`) toma el padre de cada provincia
// de las aristas.
describe("electoral/agregarEnSusPadres (las CCAA de sus provincias)", () => {
  const arista = (prov: string, ca: string) => ({ hijoCodigo: prov, hijoNivel: "provincia", padreCodigo: ca, padreNivel: "ccaa" });
  const NIVELES = [
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
  ];
  const NOMBRES: Record<string, string> = { AA: "CA-A", BB: "CA-B", ZZ: "CA-Z" };
  const nombreDe = (c: string) => NOMBRES[c];
  // CA-A con 2 provincias presentes, CA-B con 1 y CA-Z con ninguna.
  const h = buildHierarchy({ niveles: NIVELES, edges: [arista("01", "AA"), arista("03", "AA"), arista("02", "BB"), arista("99", "ZZ")] });

  it("agrega cada CCAA sumando sus provincias y omite las sin miembros", () => {
    const m = agregarEnSusPadres(items, h, { nivelPadre: "ccaa", nombreDe });
    // CA-Z no tiene provincias presentes → no aparece. Cada agregado, con el código de su
    // comunidad (su clave desde la fase 3, C5a), no con uno sintético.
    expect([...m.keys()].sort()).toEqual(["AA", "BB"]);

    const caA = m.get("AA")!;
    expect(caA.clave).toBe("AA");
    expect(caA.nombre).toBe("CA-A");
    // Escaños CA-A = capacidad de "01" (6) + "03" (3) = 9 (preserva Σ).
    expect(plana(caA).escanos_circunscripcion).toBe(9);
    // Votos PP en CA-A = 1000 ("01") + 500 ("03") = 1500.
    expect(plana(caA).partidos.find((p) => p.sigla === "PP")?.votos).toBe(1500);
  });

  it("la suma de las CCAA reproduce el agregado nacional (votos por sigla)", () => {
    const m = agregarEnSusPadres(items, h, { nivelPadre: "ccaa", nombreDe });
    const nacional = aggregateNacional(items, { codigo: "id:77" })!;
    for (const sigla of plana(nacional).partidos.map((p) => p.sigla)) {
      const sumaCCAA = [...m.values()].reduce(
        (s, ca) => s + (plana(ca).partidos.find((p) => p.sigla === sigla)?.votos ?? 0),
        0,
      );
      expect(sumaCCAA).toBe(plana(nacional).partidos.find((p) => p.sigla === sigla)!.votos);
    }
  });
});

// ── Persistencia unificada de ámbitos (Fase 4, paso 4) ──────────────────────────

describe("core/AmbitoPayload", () => {
  it("payload de un grupo de selección es un ámbito virtual de provincias", () => {
    const p = ambitoPayloadFromGroup(grupo({ id: "g1", label: "Norte", color: "#3b82f6", codigos: ["01", "02"] }));
    expect(p).toEqual({
      tipo: "virtual",
      nivel: "provincia",
      codigos: ["01", "02"],
      miembros: [
        { nivel: "provincia", codigo: "01" },
        { nivel: "provincia", codigo: "02" },
      ],
      label: "Norte",
      color: "#3b82f6",
    });
  });

  it("lee el formato antiguo {color, codigos} como ámbito virtual", () => {
    expect(readAmbitoPayload({ color: "#abc", codigos: ["28"] })).toEqual({
      tipo: "virtual",
      nivel: "provincia",
      codigos: ["28"],
      // Sin miembros guardados se derivan del nivel del ámbito.
      miembros: [{ nivel: "provincia", codigo: "28" }],
      label: undefined,
      color: "#abc",
    });
  });

  it("round-trip de un payload nuevo y descarte de basura", () => {
    // Un ámbito canónico guardado (antes lo escribía `ambitoPayloadFromComunidad`, sin uso desde la
    // fase 3, C5b): se sigue leyendo.
    const ca: AmbitoPayload = { tipo: "canonico", nivel: "ccaa", codigos: ["03", "12", "46"], label: "C. Valenciana" };
    expect(readAmbitoPayload(ca)).toEqual({
      ...ca,
      color: undefined,
      // Una CCAA canónica se persiste por sus provincias, y ése es su nivel de miembros.
      miembros: ca.codigos.map((codigo) => ({ nivel: "ccaa", codigo })),
    });
    expect(readAmbitoPayload({ codigos: [] })).toBeNull();
    expect(readAmbitoPayload(null)).toBeNull();
  });
});

// ── Descriptor de métricas: cobertura ───────────────────────────────────────────

describe("core/metrics descriptor", () => {
  const samples: QueryMetric[] = [
    { kind: "resultado" },
    { kind: "pct_votos", sigla: "PP" },
    { kind: "votos_abs", sigla: "PP" },
    { kind: "escanos", sigla: "PP" },
    { kind: "coalicion_pct", siglas: ["PP", "VOX"] },
    { kind: "grupo_votos", siglas: ["PP"] },
    { kind: "grupo_pct", siglas: ["PP"] },
    { kind: "grupo_escanos", siglas: ["PP"] },
    { kind: "ganador_bloque", grupos: [{ label: "Derecha", color: "#000", siglas: ["PP", "VOX"] }] },
    { kind: "escanos_total" },
    { kind: "participacion" },
    { kind: "censo" },
    { kind: "votantes" },
    { kind: "validos" },
    { kind: "blancos" },
    { kind: "nulos" },
    { kind: "ganador" },
    { kind: "indicador", codigo: "poblacion" },
    { kind: "ganador_en", periodo: "e1" },
    { kind: "delta_pct_votos", sigla: "PP", periodo: "e1" },
    { kind: "delta_participacion", periodo: "e1" },
    { kind: "flip_vs", periodo: "e1" },
    {
      kind: "formula",
      formula: {
        id: "fx", nombre: "", raiz: { tipo: "op", op: "cociente", a: { tipo: "dato", codigo: "pib" }, b: { tipo: "dato", codigo: "poblacion" } },
      },
    },
  ];

  it("cubre todos los kinds de QueryMetric", () => {
    // Una muestra por cada kind del descriptor.
    const kindsDescriptor = new Set(Object.keys(METRIC_DESCRIPTORS));
    const kindsSample = new Set(samples.map((m) => m.kind));
    expect(kindsSample).toEqual(kindsDescriptor);
  });

  it("produce una etiqueta no vacía para cada métrica", () => {
    for (const m of samples) {
      expect(metricLabel(m).length).toBeGreaterThan(0);
    }
  });

  it("marca cross e isCross de forma coherente", () => {
    expect(isCross("ganador_en")).toBe(true);
    expect(isCross("pct_votos")).toBe(false);
    expect(getDescriptor({ kind: "participacion" }).agregacion).toBe("recomponer");
    expect(getDescriptor({ kind: "votos_abs", sigla: "PP" }).agregacion).toBe("suma");
    expect(getDescriptor({ kind: "ganador" }).agregacion).toBe("no_agregable");
  });

  it("optionLabel no vacío para todos los kinds", () => {
    for (const d of Object.values(METRIC_DESCRIPTORS)) {
      expect(d.optionLabel.length).toBeGreaterThan(0);
    }
  });

  it("changeKind conserva parámetros compatibles", () => {
    // sigla se conserva entre métricas por-partido
    expect(changeKind({ kind: "pct_votos", sigla: "VOX" }, "votos_abs")).toEqual({ kind: "votos_abs", sigla: "VOX" });
    // sigla → siglas al pasar a coalición/grupo
    expect(changeKind({ kind: "pct_votos", sigla: "PP" }, "coalicion_pct")).toEqual({ kind: "coalicion_pct", siglas: ["PP"] });
    // elección se conserva entre métricas cross
    expect(changeKind({ kind: "delta_participacion", periodo: "e1" }, "flip_vs")).toEqual({ kind: "flip_vs", periodo: "e1" });
    // sigla + elección al pasar a delta_pct_votos
    expect(changeKind({ kind: "pct_votos", sigla: "PSOE" }, "delta_pct_votos")).toEqual({ kind: "delta_pct_votos", sigla: "PSOE", periodo: "" });
    // a métrica sin parámetros
    expect(changeKind({ kind: "pct_votos", sigla: "PP" }, "participacion")).toEqual({ kind: "participacion" });
    // indicador: codigo por defecto al entrar
    expect(changeKind({ kind: "participacion" }, "indicador")).toEqual({ kind: "indicador", codigo: "poblacion" });
  });

  it("indicador: tipo numero, agregación suma, param indicador", () => {
    const d = getDescriptor({ kind: "indicador", codigo: "poblacion" });
    expect(d.tipo).toBe("numero");
    expect(d.agregacion).toBe("suma");
    expect(d.param).toBe("indicador");
    expect(d.cross).toBe(false);
  });
});

describe("getMetricValue — indicador (dato por ubicación)", () => {
  const item: ResultadoAmbito = conColumnas({
    id: 1,
    clave: "08",
    nombre: "Barcelona",
    ganador: null,
    partidos: [],
    participacion: null,
    indicadores: { poblacion: 5714730 },
  });
  it("lee item.indicadores[codigo]", () => {
    expect(getMetricValue(item, { kind: "indicador", codigo: "poblacion" })).toBe(5714730);
  });
  it("devuelve null si el indicador no está enriquecido", () => {
    expect(getMetricValue(item, { kind: "indicador", codigo: "renta" })).toBeNull();
    expect(getMetricValue(conColumnas({ ...item, indicadores: undefined }), { kind: "indicador", codigo: "poblacion" })).toBeNull();
  });
  it("indicadoresDeMetricas extrae las peticiones (dedup)", () => {
    const reqs = indicadoresDeMetricas([
      { kind: "indicador", codigo: "poblacion" },
      { kind: "indicador", codigo: "poblacion" },
      { kind: "indicador", codigo: "renta", variante: { "SALDOS CONTABLES": "Renta neta media por persona" } },
      { kind: "participacion" },
    ]);
    expect(reqs).toHaveLength(2);
    expect(reqs.map((r) => r.codigo).sort()).toEqual(["poblacion", "renta"]);
  });

  it("indicadoresDeMetricas separa por fuente (un dato de dos proveedores)", () => {
    const reqs = indicadoresDeMetricas([
      { kind: "indicador", codigo: "poblacion" },
      { kind: "indicador", codigo: "poblacion", fuente: "ine_datos_abiertos" },
      { kind: "indicador", codigo: "poblacion", fuente: "imf_weo_2026_04" },
      { kind: "indicador", codigo: "poblacion", fuente: "imf_weo_2026_04" },
    ]);
    // 3 peticiones distintas: automática + INE + FMI (la repetida de FMI se deduplica).
    expect(reqs).toHaveLength(3);
    expect(reqs.map((r) => r.fuente ?? "").sort()).toEqual(["", "imf_weo_2026_04", "ine_datos_abiertos"]);
  });

  // Fuente activa = dato concreto: el mapa pinta una coropleta del indicador (eje 2).
  it("computeGradientColors pinta el indicador como coropleta por territorio", () => {
    const base = { id: 0, nombre: "", ganador: null, partidos: [], participacion: null };
    const items: ResultadoAmbito[] = [
      conColumnas({ ...base, clave: "08", indicadores: { poblacion: 5714730 } }),
      conColumnas({ ...base, clave: "28", indicadores: { poblacion: 6751251 } }),
      conColumnas({ ...base, clave: "01", indicadores: { poblacion: 333626 } }),
    ];
    const colores = computeGradientColors(items, { kind: "indicador", codigo: "poblacion" }, "#0d9488");
    expect(colores).toHaveLength(3);
    for (const c of colores) expect(c.color).toMatch(/^#[0-9a-f]{6}$/i);
    // Más población → color más intenso; el máximo y el mínimo difieren.
    const c28 = colores.find((c) => c.clave === "28")!.color;
    const c01 = colores.find((c) => c.clave === "01")!.color;
    expect(c28).not.toBe(c01);
    // Territorio sin el indicador enriquecido no entra en la coropleta.
    const conHueco = computeGradientColors([{ ...base, clave: "99" }], { kind: "indicador", codigo: "poblacion" }, "#0d9488");
    expect(conHueco).toHaveLength(0);
  });
});

// ── Escenarios: la versión del núcleo (E18) ─────────────────────────────────────
// Lo electoral de una versión (swing, ediciones de votos y su procedencia) se prueba en el
// dominio: `lib/dominios/electoral/__tests__/escenarioElectoral.test.ts`.

function mkVersion(p: Partial<VersionEscenario> = {}): VersionEscenario {
  return { ...versionNueva("v1", "Sim 1"), ...p };
}

describe("core/escenario", () => {
  it("una versión nueva se construye sobre los datos reales, sin ediciones ni operaciones", () => {
    const v = versionNueva("v1", "Sim 1");
    expect(v).toEqual({
      id: "v1", label: "Sim 1", ambito: "local", base: { kind: "real" },
      indicadores: {}, fijados: [], derivados: {}, ops: {},
    });
    expect(padreDe(v)).toBeNull();
    expect(tieneEdicionesGenerales(v)).toBe(false);
  });

  it("padreDe: el escenario del que deriva; «real» como padre es la raíz", () => {
    expect(padreDe(mkVersion({ base: { kind: "escenario", parentId: "p" } }))).toBe("p");
    expect(padreDe(mkVersion({ base: { kind: "escenario", parentId: "real" } }))).toBeNull();
  });

  it("esReal identifica el escenario identidad", () => {
    expect(esReal("real")).toBe(true);
    expect(esReal("v1")).toBe(false);
  });

  it("conOperaciones pone y quita las de un dominio sin tocar lo demás", () => {
    // El núcleo no conoce las operaciones de ningún dominio: aquí van como datos opacos, bajo
    // la clave del único dominio que las declara hoy.
    const v = mkVersion({ indicadores: { "08": { pib: 1 } } });
    const con = conOperaciones(v, "electoral", { cualquiera: 1 } as never);
    expect(con.ops).toEqual({ electoral: { cualquiera: 1 } });
    expect(con.indicadores).toBe(v.indicadores);
    expect(conOperaciones(con, "electoral", undefined).ops).toEqual({});
    // Quitar lo que no está devuelve la misma versión.
    expect(conOperaciones(v, "electoral", undefined)).toBe(v);
  });

  it("tieneEdicionesGenerales: indicadores, derivados o fijados", () => {
    expect(tieneEdicionesGenerales(mkVersion({ indicadores: { "08": { pib: 1 } } }))).toBe(true);
    expect(tieneEdicionesGenerales(mkVersion({ fijados: ["indicador:pib"] }))).toBe(true);
    expect(
      tieneEdicionesGenerales(
        mkVersion({ derivados: { "08": [{ campo: "x", valor: 1, relacion: "r", operandos: {}, k: 1 }] } }),
      ),
    ).toBe(true);
  });

  it("sanearBase: un padre bien formado o, si no (también la elección de antes), los datos reales", () => {
    expect(sanearBase({ kind: "escenario", parentId: "p" })).toEqual({ kind: "escenario", parentId: "p" });
    expect(sanearBase({ kind: "eleccion", eleccionId: "e" })).toEqual({ kind: "real" });
    expect(sanearBase({ kind: "escenario" })).toEqual({ kind: "real" });
    expect(sanearBase(null)).toEqual({ kind: "real" });
  });

  it("sanearEdicionesGenerales: números finitos, fijados de texto y derivados completos", () => {
    const r = sanearEdicionesGenerales({
      indicadores: { "08": { pib: 1, malo: "x", inf: Infinity }, vacio: {} },
      fijados: ["a", 3],
      derivados: { "08": ["pib_pc"], "28": [{ campo: "c", valor: 2, relacion: "r", operandos: { o: 1 }, k: 3, periodo: "2015" }] },
    });
    expect(r.indicadores).toEqual({ "08": { pib: 1 } });
    expect(r.fijados).toEqual(["a"]);
    // Solo la clave (la forma del schema 1-2) ya no se promueve: se tira.
    expect(r.derivados).not.toHaveProperty("08");
    expect(r.derivados["28"][0]).toEqual({ campo: "c", valor: 2, relacion: "r", operandos: { o: 1 }, k: 3, periodo: "2015" });
    expect(sanearEdicionesGenerales({})).toEqual({ indicadores: {}, fijados: [], derivados: {} });
  });
});

// ── Procedencia (origen, D8) ────────────────────────────────────────────────────

describe("core/origen", () => {
  it("Real (sin versión) → todo real", () => {
    expect(origenDeTerritorio(null, "01")).toBe("real");
  });

  it("una edición de indicador → edit solo en ese territorio; una derivación → derivada", () => {
    const v = mkVersion({ indicadores: { "01": { pib: 1 } } });
    expect(origenDeTerritorio(v, "01")).toBe("edit");
    expect(origenDeTerritorio(v, "02")).toBe("real");
    const d = mkVersion({ derivados: { "02": [{ campo: "x", valor: 1, relacion: "r", operandos: {}, k: 1 }] } });
    expect(origenDeTerritorio(d, "02")).toBe("derivada");
  });

  it("origenMasFuerte: derivada > edit > transformado > real", () => {
    expect(origenMasFuerte("real", "transformado")).toBe("transformado");
    expect(origenMasFuerte("edit", "transformado")).toBe("edit");
    expect(origenMasFuerte("derivada", "edit")).toBe("derivada");
    expect(origenMasFuerte("real", "real")).toBe("real");
  });

});

// ── Fase 1: descriptor de lens + lector de coordenada ───────────────────────────

describe("core/lens descriptor", () => {
  const todas: Lens[] = [
    { kind: "ganador" },
    { kind: "ganador-gradual" },
    { kind: "participacion" },
    { kind: "podio", rank: 2 },
    { kind: "politico" },
    { kind: "gobierno" },
    { kind: "query", queryId: "q1" },
  ];

  it("cubre todos los kinds de Lens", () => {
    expect(new Set(todas.map((l) => l.kind))).toEqual(new Set(Object.keys(LENS_DESCRIPTORS)));
  });

  it("produce label y leyenda no vacíos para cada lens", () => {
    for (const l of todas) {
      expect(lensLabel(l).length).toBeGreaterThan(0);
      expect(lensLeyenda(l).length).toBeGreaterThan(0);
    }
  });

  it("mapa político: a nivel país habla de colores de atlas; por debajo, de vecinas", () => {
    expect(lensLeyenda({ kind: "politico" }, { nivel: "pais" })).toMatch(/color de atlas/);
    expect(lensLeyenda({ kind: "politico" }, { nivel: "provincia" })).toMatch(/de sus vecinas/);
    expect(lensLeyenda({ kind: "politico" })).toMatch(/de sus vecinas/);
  });

  it("incorpora los parámetros de la lens", () => {
    expect(lensLabel({ kind: "podio", rank: 3 })).toContain("3");
  });

  it("una lens desconocida (estado de un build más nuevo) no lanza", () => {
    const rara = { kind: "inventada" } as unknown as Lens;
    expect(() => lensLabel(rara)).not.toThrow();
    expect(() => lensLeyenda(rara)).not.toThrow();
  });

  it("el mapa político tiene su propio modo de pintado, no el de ganador", () => {
    expect(lensToMapMode({ kind: "politico" })).toEqual({ kind: "politico" });
    // Las electorales dan sus colores fuera del mapa (fase 5, P6b): el modo de colores propios.
    expect(lensToMapMode({ kind: "ganador" })).toEqual({ kind: "simulado" });
  });

  it("la lente gobierno pinta por colores propios (simulado), no por ganador", () => {
    expect(lensToMapMode({ kind: "gobierno" })).toEqual({ kind: "simulado" });
    expect(lensLabel({ kind: "gobierno" })).toBe("Gobierno");
  });

});

// Jerarquía española mínima (ccaa→provincia→municipio) para los selectores de ámbito.
const H_DATA: HierarchyData = {
  niveles: [
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
  ],
  edges: [],
  raiz: null,
};
const H = buildHierarchy(H_DATA);

describe("store/selectContextoActivo", () => {
  it("normaliza los ejes de la coordenada activa", () => {
    const ctx = selectContextoActivo({
      eleccionId: "e2023",
      nivel: "provincia",
      drillPath: [],
      activeVersionId: "v1",
      dato: DATO_INICIAL,
      lens: { kind: "ganador" },
    }, H);
    expect(ctx).toEqual({
      eleccionId: "e2023",
      nivel: "provincia",
      ambito: null,
      activeVersionId: "v1",
      dato: DATO_INICIAL,
      lens: { kind: "ganador" },
    });
  });

  it("escenarioLabel resuelve Real y simulaciones", () => {
    const sims = [mkVersion({ id: "v1", label: "Mi sim" })];
    expect(escenarioLabel(sims, "real")).toBe("Real");
    expect(escenarioLabel(sims, "v1")).toBe("Mi sim");
    expect(escenarioLabel(sims, "desconocida")).toBe("Real");
  });
});

// ── El ámbito genérico: un par (nivel, código) en vez de dos roles fijos ────────

describe("store/selectAmbito", () => {
  it("es el ancestro MÁS PROFUNDO del drill, con su nivel a cuestas", () => {
    const s = { drillPath: [{ nivel: "ccaa", codigo: "09" }, { nivel: "provincia", codigo: "08" }] };
    expect(selectAmbito(s, H)).toEqual({ nivel: "provincia", codigo: "08" });
  });

  it("dentro de una CCAA a secas, el ámbito ES la CCAA (y lo dice)", () => {
    // Es el caso que obligaba a inventarse el prefijo `CA:` en la clave de caché: la
    // misma consulta acotada unas veces por provincia y otras por CCAA.
    expect(selectAmbito({ drillPath: [{ nivel: "ccaa", codigo: "16" }] }, H)).toEqual({
      nivel: "ccaa",
      codigo: "16",
    });
  });

  it("en la raíz no hay ámbito: se está mirando todo", () => {
    expect(selectAmbito({ drillPath: [] }, H)).toBeNull();
  });

  it("reproduce la escalera que hacían fetchScope/clipScope, sin roles fijos", () => {
    // Lo que antes se leía como «la provincia si la hay, si no la CCAA» —dos roles
    // colgando de una constante `CHOROPLETH_BASE = "municipio"`— ahora sale de una
    // sola pregunta, y por eso vale para un nivel que hoy no existe.
    const conProv = {
      drillPath: [{ nivel: "ccaa", codigo: "09" }, { nivel: "provincia", codigo: "08" }],
    };
    const soloCcaa = { drillPath: [{ nivel: "ccaa", codigo: "09" }] };
    expect(selectAmbito(conProv, H)?.codigo).toBe(selectAncestor(conProv, "provincia"));
    expect(selectAmbito(soloCcaa, H)?.codigo).toBe(selectAncestor(soloCcaa, "ccaa"));
  });

  it("no depende del orden en que se apilara el drill: manda la profundidad", () => {
    const desordenado = {
      drillPath: [{ nivel: "provincia", codigo: "08" }, { nivel: "ccaa", codigo: "09" }],
    };
    expect(selectAmbito(desordenado, H)).toEqual({ nivel: "provincia", codigo: "08" });
  });

  it("sin jerarquía cargada no se sitúa ningún nivel: no hay ámbito", () => {
    const empty = buildHierarchy(undefined);
    expect(selectAmbito({ drillPath: [{ nivel: "provincia", codigo: "08" }] }, empty)).toEqual({
      nivel: "provincia",
      codigo: "08",
    });
  });

  it("quien quiere un nivel CONCRETO lo pide por su nombre", () => {
    // Es lo que sustituye a `fetchScope`/`clipScope`: el editor de votos quiere la
    // circunscripción provincial y la ficha «Ámbito» quiere la comunidad; ninguno
    // quiere «el ámbito», y ahora lo dicen en vez de heredarlo de una constante.
    const s = { drillPath: [{ nivel: "ccaa", codigo: "09" }, { nivel: "provincia", codigo: "08" }] };
    expect(selectAncestor(s, "provincia")).toBe("08");
    expect(selectAncestor(s, "ccaa")).toBe("09");
    expect(selectAncestor(s, "municipio")).toBeNull();
  });
});

// ── Fase 2: expresiones de métrica (ref + combinadores + puente clasificación) ──

describe("core/expr resolveExpr", () => {
  const item = items[0]; // prov 01: PP 1000, PSOE 800, VOX 200

  it("resuelve una métrica base", () => {
    expect(resolveExpr(item, { kind: "votos_abs", sigla: "PP" })).toBe(1000);
  });

  it("combinador delta = a − b", () => {
    const def: MetricExpr = {
      kind: "delta",
      a: { kind: "votos_abs", sigla: "PP" },
      b: { kind: "votos_abs", sigla: "PSOE" },
    };
    expect(resolveExpr(item, def)).toBe(200);
  });

  it("combinador ratio = a / b; null si b no numérico", () => {
    const ratio: MetricExpr = {
      kind: "ratio",
      a: { kind: "votos_abs", sigla: "PP" },
      b: { kind: "votos_abs", sigla: "PSOE" },
    };
    expect(resolveExpr(item, ratio)).toBeCloseTo(1.25, 5);
    const ratioNull: MetricExpr = {
      kind: "ratio",
      a: { kind: "votos_abs", sigla: "PP" },
      b: { kind: "votos_abs", sigla: "NOEXISTE" },
    };
    expect(resolveExpr(item, ratioNull)).toBeNull();
  });

  it("resuelve ref por el registro; null si falta o hay ciclo", () => {
    const registry: MetricRegistry = new Map([
      ["m1", { id: "m1", label: "PP votos", def: { kind: "votos_abs", sigla: "PP" } as MetricExpr }],
      ["loop", { id: "loop", label: "ciclo", def: { kind: "ref", metricId: "loop" } as MetricExpr }],
    ]);
    expect(resolveExpr(item, { kind: "ref", metricId: "m1" }, { registry })).toBe(1000);
    expect(resolveExpr(item, { kind: "ref", metricId: "noexiste" }, { registry })).toBeNull();
    expect(resolveExpr(item, { kind: "ref", metricId: "loop" }, { registry })).toBeNull();
  });

  it("exprLabel describe base, combinador y ref", () => {
    expect(exprLabel({ kind: "votos_abs", sigla: "PP" })).toContain("PP");
    expect(exprLabel({ kind: "delta", a: { kind: "censo" }, b: { kind: "censo" } })).toContain("Δ");
    const registry: MetricRegistry = new Map([
      ["m1", { id: "m1", label: "Mi métrica", def: { kind: "censo" } as MetricExpr }],
    ]);
    expect(exprLabel({ kind: "ref", metricId: "m1" }, registry)).toBe("Mi métrica");
    expect(exprLabel({ kind: "ref", metricId: "x" })).toBe("(métrica borrada)");
  });

  it("metricaDeGrupo conecta la clasificación con una métrica base", () => {
    expect(metricaDeGrupo(["PP", "VOX"])).toEqual({ kind: "grupo_pct", siglas: ["PP", "VOX"] });
    expect(metricaDeGrupo(["PSOE"], "grupo_escanos")).toEqual({ kind: "grupo_escanos", siglas: ["PSOE"] });
  });

  it("isBaseMetric distingue base de ref/combinador", () => {
    expect(isBaseMetric({ kind: "participacion" })).toBe(true);
    expect(isBaseMetric({ kind: "ref", metricId: "m1" })).toBe(false);
    expect(isBaseMetric({ kind: "delta", a: { kind: "censo" }, b: { kind: "censo" } })).toBe(false);
  });
});

// ── Fase 6: proyección sobre el eje Ámbito ──────────────────────────────────────

describe("core/projection — proyectarAmbito", () => {
  const registry: MetricRegistry = new Map();
  const metricas: MetricExpr[] = [
    { kind: "votos_abs", sigla: "PP" },
    { kind: "delta", a: { kind: "votos_abs", sigla: "PP" }, b: { kind: "votos_abs", sigla: "PSOE" } },
  ];

  it("una fila por territorio, con ganador y valores alineados al orden de métricas", () => {
    const filas = proyectarAmbito(items, metricas, { registry });
    expect(filas).toHaveLength(items.length);
    expect(filas.map((f) => f.clave)).toEqual(items.map((it) => it.clave));
    // prov 01: PP 1000, PSOE 800 → [1000, 200]; ganador PP.
    expect(filas[0].valores).toEqual([1000, 200]);
    // La marca de la fila la da el dominio de su bloque (`marcaDeFila`): con resultado, su ganador.
    expect(filas[0].etiqueta).toBe(plana(items[0]).ganador?.sigla ?? null);
    expect(filas[0].color).toBe(plana(items[0]).ganador?.color ?? null);
  });

  it("equivale a resolver cada métrica a mano (misma fuente: resolveExpr)", () => {
    const filas = proyectarAmbito(items, metricas, { registry });
    for (let i = 0; i < items.length; i++) {
      expect(filas[i].valores).toEqual(metricas.map((m) => resolveExpr(items[i], m, { registry })));
    }
  });

  it("sin métricas → filas con valores vacíos pero territorio intacto", () => {
    const filas = proyectarAmbito(items, [], { registry });
    expect(filas[0].valores).toEqual([]);
    expect(filas[0].nombre).toBe(items[0].nombre);
  });
});

// ── Persistencia de un ámbito multinivel ──────────────────────────────────────
//
// `miembros` es la fuente de verdad y `codigos` el espejo que deja lo guardado hoy
// legible para un build anterior. Estas pruebas fijan las dos direcciones y, sobre
// todo, que un payload que sólo trajese miembros no se caiga en silencio: la guarda
// original devolvía null en cuanto `codigos` estaba vacío.

describe("core/AmbitoPayload — miembros con nivel", () => {
  it("guarda los miembros y el espejo, y declara el nivel si es único", () => {
    const g = grupo({ id: "g1", label: "Norte", color: "#3b82f6", codigos: ["01", "02"] });
    const p = ambitoPayloadFromGroup(g);

    expect(p.nivel).toBe("provincia");
    expect(p.miembros).toEqual([
      { nivel: "provincia", codigo: "01" },
      { nivel: "provincia", codigo: "02" },
    ]);
    expect(p.codigos).toEqual(["01", "02"]);
  });

  it("un ámbito multinivel no declara un nivel que no tiene", () => {
    const g = grupo({
      id: "g1",
      label: "Mixto",
      color: "#3b82f6",
      miembros: [
        { nivel: "ccaa", codigo: "09" },
        { nivel: "municipio", codigo: "08019" },
      ],
    });
    const p = ambitoPayloadFromGroup(g);

    // El campo `nivel` se queda en el histórico para el lector antiguo…
    expect(p.nivel).toBe("provincia");
    // …y la verdad viaja en los miembros.
    expect(p.miembros).toEqual([
      { nivel: "ccaa", codigo: "09" },
      { nivel: "municipio", codigo: "08019" },
    ]);
  });

  it("va y vuelve sin perder los niveles", () => {
    const g = grupo({
      id: "g1",
      label: "Mixto",
      color: "#3b82f6",
      miembros: [
        { nivel: "ccaa", codigo: "09" },
        { nivel: "municipio", codigo: "08019" },
      ],
    });
    const leido = readAmbitoPayload(JSON.parse(JSON.stringify(ambitoPayloadFromGroup(g))));
    expect(leido?.miembros).toEqual(g.miembros);
  });

  it("un payload anterior al bloque deriva sus miembros del nivel del ámbito", () => {
    const leido = readAmbitoPayload({
      tipo: "canonico",
      nivel: "ccaa",
      codigos: ["09", "16"],
      label: "Dos comunidades",
    });
    expect(leido?.miembros).toEqual([
      { nivel: "ccaa", codigo: "09" },
      { nivel: "ccaa", codigo: "16" },
    ]);
  });

  it("un payload con SOLO miembros ya no se descarta", () => {
    const leido = readAmbitoPayload({
      tipo: "virtual",
      miembros: [{ nivel: "municipio", codigo: "08019" }],
      label: "Sólo miembros",
    });
    expect(leido).not.toBeNull();
    expect(leido?.miembros).toEqual([{ nivel: "municipio", codigo: "08019" }]);
    // El espejo se deriva para quien siga leyendo códigos.
    expect(leido?.codigos).toEqual(["08019"]);
  });

  it("sigue descartando lo que no tiene ni códigos ni miembros", () => {
    expect(readAmbitoPayload({ tipo: "virtual", label: "Vacío" })).toBeNull();
    expect(readAmbitoPayload({ codigos: [] })).toBeNull();
    expect(readAmbitoPayload(null)).toBeNull();
  });
});
