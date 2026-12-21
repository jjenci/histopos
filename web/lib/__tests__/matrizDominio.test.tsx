// Matriz dorada del dominio (generalización, fase 0, paso P3; reescrita a propósito en la fase 2,
// E5, cuando `metrica: null` pasó a ser «sin dato» y lo electoral, la medida `resultado`).
//
// Fija qué dominio sale de cada combinación de medida × lente × cartografía, y todo lo que
// cuelga de él:
//
//   7 medidas (sin dato, resultado electoral, indicador, fórmula, participación, % de votos,
//   ganador en otra elección) × 7 lentes (`Lens`) × 7 fuentes de fronteras (moderna por defecto,
//   CGAZ, Natural Earth, OpenHistoricalMap y las tres interpretaciones de `hist.*`) = 343 filas.
//
// Cada fila parte de la medida y la lente tal cual (un estado que puede no casar: una lente
// electoral sin dato, rancia) y les aplica la cartografía con la acción real
// (`setFuenteFronteras`, que casa el dato con la lente y quita lo que las fronteras no admiten).
//
// Columnas, todas por el código real (sin copiar reglas al test):
//   - dominio: el id del dominio activo (`useDominioActivo`); «-» = ninguno.
//   - medidaEfectiva, lenteEfectiva: lo que deja el store tras la cartografía.
//   - paneles: los de `PANEL_REGISTRY` que se ven con el dominio activo (`panelesVisibles`),
//     zona a zona (rail, pestañas de la ubicación, pestañas de análisis) y cada una en su orden,
//     como los pintan el rail y las pestañas (fase 2, E11: antes, el orden de las claves del
//     registro filtrado con el binario de dominio de la interfaz).
//   - clasificador: CLAVE del título del clasificador (`claveTituloDe`: la del hueco si el
//     dominio activo lo rellena, si no la suya).
//   - preset: preset del Inspector que resuelve `useInspectorVista` con la selección de
//     aterrizaje sin tocar.
//   - plantillas: las de `plantillasDeConsulta` como en `QueryPanel` (las que registra el dominio
//     activo en la interfaz y las del dato del núcleo; fase 2, E13), cada una como
//     `modo:kinds de sus métricas` (sin su rótulo, que va traducido).
//   - exportado: el valor de la columna de `filas()` (`lib/export/vista.ts`) para un item
//     sintético, con la vista que monta `BotonExportar` (la coropleta, o la medida de lente; con
//     las filas de la otra elección): «GANADOR_G» es la sigla ganadora, «OTRO_G» la de la otra
//     elección, lo demás es el valor de la métrica; «-» = sin valor (sin dato). Sobre fronteras
//     de época un indicador pasa a `referencia=epoca` (`datoParaMapa`) y el item no lo trae: «-».
//   - fichaElectoral: qué bloques electorales lleva la ficha de hover (`construirFicha`) con lo
//     que le aporta el dominio activo, como la compone `MapCanvas` (`INTERFAZ.ficha`; fase 2,
//     E15: antes, el dominio binario de la interfaz); «-» = ninguno.
//
// Red de seguridad, no especificación: el diff del TSV enseña cada celda que se mueve.
//
// Regenerar el dorado (solo tras revisar que el cambio es el que se quiere):
//   docker run --rm --user 1001:1001 -e HOME=/tmp -v <checkout>:/repo -w /repo/web node:22-alpine \
//     node_modules/.bin/vitest run -u lib/__tests__/matrizDominio.test.tsx
// Con `CI=1` no se escribe: un dorado ausente o distinto falla.

import fs from "node:fs";
import { conColumnas } from "@/lib/__tests__/_columnas";
import path from "node:path";
import { renderHook } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL, pintaPorLente } from "@/lib/core/datoActivo";
import type { Lens, QueryMetric } from "@/lib/store/types";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { useInspectorVista } from "@/lib/hooks/useInspectorVista";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import { catalogo, type IdDominio } from "@/lib/core/medida";
import { PANEL_REGISTRY, claveTituloDe, panelesVisibles } from "@/components/panels/registry";
import type { ZonaPanel } from "@/lib/dominios/tipos";
import { plantillasDeConsulta } from "@/lib/query/queryTemplates";
import { metricasDeConsulta, type CrossContext } from "@/lib/query/evaluateQuery";
import { metricaDelDato } from "@/lib/query/useDatoActivo";
import { filas } from "@/lib/export/vista";
import { construirFicha } from "@/lib/core/tooltip";
import { claveOperando, type Formula, type OperandoDato } from "@/lib/core/formula";
import { t, type ClaveI18n } from "@/lib/i18n";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { vaciarCatalogoElectoral } from "@/lib/dominios/electoral/catalogo";
import { registrarCatalogoConPlantillas } from "@/lib/dominios/electoral/__tests__/_catalogoElectoral";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

const DORADO = "./__dorados__/matriz-dominio.tsv";

const CABECERA = [
  "# Matriz dorada del dominio (fase 0, P3; reescrita en la fase 2, E5): medida × lente × fuente de fronteras.",
  "# NO editar a mano: la genera lib/__tests__/matrizDominio.test.tsx (ver su cabecera para las columnas).",
  "# Regenerar: docker run --rm --user 1001:1001 -e HOME=/tmp -v <checkout>:/repo -w /repo/web node:22-alpine \\",
  "#   node_modules/.bin/vitest run -u lib/__tests__/matrizDominio.test.tsx",
];

const COLUMNAS = [
  "medida",
  "lente",
  "fuente",
  "dominio",
  "medidaEfectiva",
  "lenteEfectiva",
  "paneles",
  "clasificador",
  "preset",
  "plantillas",
  "exportado",
  "fichaElectoral",
] as const;

// ─── Ejes de la matriz ───────────────────────────────────────────────────────

const OPERANDO: OperandoDato = { tipo: "dato", codigo: "pib" };
const FORMULA: Formula = { id: "f-matriz", nombre: "", raiz: OPERANDO };

const MEDIDAS: ReadonlyArray<{ id: string; metrica: QueryMetric | null }> = [
  { id: "sin_dato", metrica: null },
  { id: "resultado", metrica: { kind: "resultado" } },
  { id: "indicador", metrica: { kind: "indicador", codigo: "pib" } },
  { id: "formula", metrica: { kind: "formula", formula: FORMULA } },
  { id: "participacion", metrica: { kind: "participacion" } },
  { id: "pct_votos", metrica: { kind: "pct_votos", sigla: "A" } },
  { id: "ganador_en", metrica: { kind: "ganador_en", periodo: "eleccion-b" } },
];

const LENTES: readonly Lens[] = [
  { kind: "ganador" },
  { kind: "ganador-gradual" },
  { kind: "participacion" },
  { kind: "podio", rank: 1 },
  { kind: "politico" },
  { kind: "gobierno" },
  { kind: "query", queryId: "q-matriz" },
];

const FUENTES: ReadonlyArray<string | null> = [
  null,
  "geoboundaries_cgaz",
  "natural_earth",
  "openhistoricalmap",
  "cliopatria",
  "cshapes_2_0",
  "historical_basemaps",
];

// ─── Item sintético: cada métrica da un valor reconocible ────────────────────

const ITEM = conColumnas({
  id: 1,
  clave: "X1",
  nombre: "X",
  ganador: { sigla: "GANADOR_G", color: "#111111", votos: 500, pct: 0.5, escanos: 2 },
  partidos: [
    { sigla: "GANADOR_G", color: "#111111", votos: 500, pct: 0.5, escanos: 2 },
    { sigla: "A", color: "#222222", votos: 300, pct: 0.3, escanos: 1 },
  ],
  participacion: { censo: 1500, votantes: 1050, validos: 1000, blancos: 30, nulos: 20, pct: 0.7 },
  escanos_circunscripcion: 3,
  indicadores: { pib: 123, [claveOperando(OPERANDO)]: 456 },
}) as ResultadoAmbito;

/** La misma ubicación en la otra elección: la que pide `BotonExportar` para `ganador_en`. */
const CTX: CrossContext = new Map([
  ["eleccion-b", new Map([["X1", conBloque({ ...ITEM, ganador: { ...plana(ITEM).ganador!, sigla: "OTRO_G" } })]])],
]);

// ─── Columnas ────────────────────────────────────────────────────────────────

const INICIAL = useAppStore.getState();

afterEach(() => {
  useAppStore.setState(INICIAL, true);
});

function textoLente(l: Lens): string {
  if (l.kind === "podio") return `podio:${l.rank}`;
  if (l.kind === "query") return `query:${l.queryId}`;
  return l.kind;
}

const textoMedida = (m: QueryMetric | null) => (m ? m.kind : "-");

function textoValor(v: number | string | null | undefined): string {
  return v === null || v === undefined ? "-" : String(v);
}

const ZONAS: readonly ZonaPanel[] = ["rail", "ubicacion", "analisis"];

function paneles(activo: IdDominio | null): string {
  return ZONAS.flatMap((zona) => panelesVisibles(PANEL_REGISTRY, zona, activo).map((p) => p.id)).join(",");
}

function clasificador(activo: IdDominio | null): ClaveI18n {
  return claveTituloDe("clasificador", activo);
}

function plantillas(activo: IdDominio | null, metrica: QueryMetric | null): string {
  // Como `QueryPanel`: la métrica con su expresión (`metricaDelDato`); el nombre solo da rótulos.
  const lista = plantillasDeConsulta(INTERFAZ, activo, { medida: metrica, locale: "es" }).map((p) => {
    const q = p.build();
    const kinds = metricasDeConsulta({ id: "x", ...q }).map((m) => m.kind);
    return `${q.mode}:${kinds.join("+") || "-"}`;
  });
  return lista.length ? lista.join(",") : "-";
}

function exportado(metrica: QueryMetric | null): string {
  const [fila] = filas({ items: [ITEM], metrica, etiquetaValor: "valor", nivel: "x", creditos: [], ctx: CTX });
  return textoValor(fila.valor);
}

/** Bloques electorales de la ficha, por nombre estable (el rótulo traducido solo se compara). */
const BLOQUES_FICHA: ReadonlyArray<[string, ClaveI18n]> = [
  ["ganador", "nucleo.tooltip.ganador"],
  ["ventaja", "nucleo.tooltip.ventaja"],
  ["participacion", "nucleo.tooltip.participacion"],
  ["censo", "nucleo.tooltip.censo"],
  ["escanosEnJuego", "nucleo.tooltip.escanosEnJuego"],
];

function fichaElectoral(activo: IdDominio | null, metrica: QueryMetric | null): string {
  const dato = metrica ? { label: "dato", valor: 1, tipo: "numero" as const } : null;
  const ficha = construirFicha(ITEM, {
    nivelLabel: "n",
    dato,
    aportacion: INTERFAZ.ficha(activo, ITEM, { dato, comparacion: null, locale: "es" }),
  });
  const rotulos = new Set([...ficha.filas, ...ficha.extra].map((f) => f.label));
  const bloques = BLOQUES_FICHA.filter(([, clave]) => rotulos.has(t(clave, undefined, "es"))).map(([id]) => id);
  if (plana(ITEM).partidos.some((p) => rotulos.has(p.sigla))) bloques.push("partidos");
  return bloques.length ? bloques.join(",") : "-";
}

function fila(m: (typeof MEDIDAS)[number], lente: Lens, fuente: string | null): string {
  useAppStore.setState(INICIAL, true);
  // La medida y la lente tal cual, y la cartografía por la acción real, que las casa.
  useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: m.metrica }, lens: lente });
  useAppStore.getState().setFuenteFronteras(fuente);

  const { result, unmount } = renderHook(() => ({
    activo: useDominioActivo(),
    inspector: useInspectorVista(),
  }));
  const { activo, inspector } = result.current;
  unmount();

  const s = useAppStore.getState();
  const coropleta = metricaDelDato(s.dato);
  // Lo que exporta `BotonExportar`: la coropleta o, si la pinta una lente, su medida.
  const enMapa = coropleta ?? (pintaPorLente(s.dato.metrica) ? s.dato.metrica : null);

  return [
    m.id,
    textoLente(lente),
    fuente ?? "null",
    activo?.id ?? "-",
    textoMedida(s.dato.metrica),
    textoLente(s.lens),
    paneles(activo?.id ?? null),
    clasificador(activo?.id ?? null),
    inspector.presetId,
    plantillas(activo?.id ?? null, coropleta),
    exportado(enMapa),
    // Lo que aporta a la ficha de hover el dominio activo, como en `MapCanvas`.
    fichaElectoral(activo?.id ?? null, coropleta),
  ].join("\t");
}

function matriz(): string {
  const lineas = [...CABECERA, COLUMNAS.join("\t")];
  for (const m of MEDIDAS) for (const l of LENTES) for (const f of FUENTES) lineas.push(fila(m, l, f));
  return lineas.join("\n") + "\n";
}

const HISTORICAS = ["openhistoricalmap", "cliopatria", "cshapes_2_0", "historical_basemaps"];

/**
 * Las pruebas de sensibilidad arman la matriz tres veces (la de base, la mutada y la restaurada):
 * ~1 s solas, pero con la suite entera en paralelo rozan los 5 s por defecto de vitest.
 */
const SENSIBLE_MS = 30_000;

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("matriz dorada del dominio", () => {
  // Las plantillas electorales con los valores por defecto del catálogo de la BD (P10b), como en la app.
  beforeAll(registrarCatalogoConPlantillas);
  afterAll(vaciarCatalogoElectoral);

  it("tiene 343 filas (7 medidas × 7 lentes × 7 fuentes)", () => {
    const datos = matriz().split("\n").filter((l) => l && !l.startsWith("#")).slice(1);
    expect(datos).toHaveLength(343);
    expect(new Set(datos.map((l) => l.split("\t").slice(0, 3).join("\t"))).size).toBe(343);
  });

  it("coincide con el dorado", async () => {
    await expect(matriz()).toMatchFileSnapshot(DORADO);
  });

  it("sin dato no hay dominio electoral con ninguna lente ni ninguna cartografía (#51)", () => {
    const filasSinDato = matriz()
      .split("\n")
      .filter((l) => l.startsWith("sin_dato\t"))
      .map((l) => l.split("\t"));
    expect(filasSinDato).toHaveLength(49);
    for (const c of filasSinDato) {
      expect(c[COLUMNAS.indexOf("dominio")], c.join(" ")).not.toBe("electoral");
      expect(c[COLUMNAS.indexOf("fichaElectoral")], c.join(" ")).toBe("-");
      expect(c[COLUMNAS.indexOf("exportado")], c.join(" ")).toBe("-");
    }
  });

  it("ninguna fila con cartografía histórica da dominio electoral (#51), ni con una medida electoral explícita", () => {
    const filas = matriz()
      .split("\n")
      .filter((l) => l && !l.startsWith("#"))
      .slice(1)
      .map((l) => l.split("\t"));
    const historicas = filas.filter((c) => HISTORICAS.includes(c[COLUMNAS.indexOf("fuente")]));
    expect(historicas).toHaveLength(7 * 7 * HISTORICAS.length);
    for (const c of historicas) {
      expect(c[COLUMNAS.indexOf("dominio")], c.join(" ")).not.toBe("electoral");
      expect(c[COLUMNAS.indexOf("fichaElectoral")], c.join(" ")).toBe("-");
    }
  });

  it("es sensible: si lo electoral (medidas y lentes) admitiera fronteras históricas, cambian solo esas filas", () => {
    const base = matriz();
    // Todo lo que declara el dominio electoral: el resultado, el % de votos, la participación,
    // el ganador en otra elección… y sus lentes.
    const medidas = catalogo().medidas().filter((d) => d.dominio === "electoral");
    const lentes = catalogo().lentes().filter((d) => d.dominio === "electoral");
    const deMedidas = medidas.map((d) => d.admiteCartografia);
    const deLentes = lentes.map((d) => d.admiteCartografia);
    let mutada = "";
    try {
      for (const d of medidas) d.admiteCartografia = () => true;
      for (const d of lentes) d.admiteCartografia = () => true;
      mutada = matriz();
    } finally {
      medidas.forEach((d, i) => (d.admiteCartografia = deMedidas[i]));
      lentes.forEach((d, i) => (d.admiteCartografia = deLentes[i]));
    }
    const a = base.split("\n");
    const b = mutada.split("\n");
    expect(b).toHaveLength(a.length);
    const cambiadas = a.filter((l, i) => l !== b[i]);
    expect(cambiadas.length).toBeGreaterThan(0);
    const medidasCambiadas = new Set<string>();
    for (const l of cambiadas) {
      const [medida, lente, fuente] = l.split("\t");
      // Solo sobre una cartografía histórica, y solo con una medida o una lente electoral.
      expect(HISTORICAS).toContain(fuente);
      expect(
        ["resultado", "participacion", "pct_votos", "ganador_en"].includes(medida) ||
          ["ganador", "ganador-gradual", "participacion", "podio:1"].includes(lente),
      ).toBe(true);
      medidasCambiadas.add(medida);
    }
    // Y la mutación toca también las medidas electorales explícitas, no solo el resultado.
    for (const m of ["resultado", "participacion", "pct_votos", "ganador_en"]) expect(medidasCambiadas).toContain(m);
    const rutaDorado = path.join(__dirname, DORADO);
    if (fs.existsSync(rutaDorado)) expect(mutada).not.toBe(fs.readFileSync(rutaDorado, "utf8"));
    // Restaurada, la matriz vuelve a ser la de antes.
    expect(matriz()).toBe(base);
  }, SENSIBLE_MS);

  it("es sensible: cambiar de quién es un panel en el registro cambia la columna de paneles", () => {
    const base = matriz();
    const original = PANEL_REGISTRY.reparto.dominio;
    let mutada = "";
    try {
      PANEL_REGISTRY.reparto.dominio = null;
      mutada = matriz();
    } finally {
      PANEL_REGISTRY.reparto.dominio = original;
    }
    const a = base.split("\n");
    const b = mutada.split("\n");
    const cambiadas = a.map((l, i) => [l, b[i]] as const).filter(([x, y]) => x !== y);
    expect(cambiadas.length).toBeGreaterThan(0);
    const iPaneles = COLUMNAS.indexOf("paneles");
    const iDominio = COLUMNAS.indexOf("dominio");
    for (const [x, y] of cambiadas) {
      const cx = x.split("\t");
      const cy = y.split("\t");
      // Solo fuera del dominio electoral (en él ya se veía), y solo esa columna.
      expect(cx[iDominio]).not.toBe("electoral");
      expect(cx.filter((c, i) => c !== cy[i]).length).toBe(1);
      expect(cy[iPaneles]).toContain("reparto");
    }
    expect(matriz()).toBe(base);
  }, SENSIBLE_MS);
});
