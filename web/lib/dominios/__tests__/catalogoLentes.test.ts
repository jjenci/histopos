/**
 * El catálogo de lentes (docs/nucleo.md § 8): cada `kind` de lente se describe en su descriptor
 * (`DescriptorLente`, `lib/core/medida.ts`) y lo aportan el núcleo y los dominios registrados.
 *
 * - Ida y vuelta de cada lente: `aTexto` → `deTexto` (el `l=` del enlace) y `validar`
 *   (`sanearLente`, lo persistido) devuelven la misma lente, con los textos de siempre.
 * - `modoMapa` da el modo que daba `lensToMapMode` antes de los descriptores (copiado abajo
 *   como oráculo), para cada lente, salvo las electorales: desde la fase 5 (P6b) dan sus colores
 *   fuera del mapa y se pintan en el modo de colores propios (`simulado`); que pintan lo mismo lo
 *   prueba `electoral/__tests__/coloresLente.test.ts`.
 * - `admiteCartografia` reproduce la regla de antes (la lista `LENTES_ELECTORALES` y Gobierno
 *   con una interpretación, también copiadas como oráculo) en la matriz lente × fuente de la
 *   fase 0, y, con el dato de cada fila (`vistaParaCartografia`), casa con la columna
 *   `lenteEfectiva` de su dorado (`matriz-dominio.tsv`, reescrito en la fase 2, E5).
 * - Con un dominio apagado sus lentes no se ofrecen y `sanearLente` las lee como el mapa
 *   político; una lente que nadie conoce sigue siendo desconocida.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { esFuenteHistInterpretacion } from "@/lib/core/asOf";
import {
  catalogo,
  crearCatalogo,
  instalarCatalogo,
  lenteATexto,
  lenteDeTexto,
  lentesOfrecidas,
  mismaLente,
  type DescriptorLente,
  type Lens,
  type QueryMetric,
} from "@/lib/core/medida";
import { LENTE_POLITICO, LENTES_NUCLEO } from "@/lib/core/lentesNucleo";
import { MEDIDAS_NUCLEO } from "@/lib/core/medidasNucleo";
import { lenteParaFuente, vistaParaCartografia } from "@/lib/core/datoActivo";
import { cartografiaDe, tieneFecha } from "@/lib/core/cartografia";
import { crearRegistro, REGISTRO, TODOS } from "@/lib/dominios/registro";
import type { Dominio } from "@/lib/dominios/tipos";
import { lensToMapMode } from "@/lib/store/selectors";
import { coloresDeLente } from "@/lib/core/lens";
import type { Fila } from "@/lib/core/fila";
import { TOKENS_POR_DEFECTO } from "@/lib/map/tokensMapa";
import { CORTES_PARTICIPACION } from "@/lib/dominios/electoral/coloresLente";
import { sanearLente } from "@/lib/store/workspaceSchema";
import { lenteATexto as lenteATextoUrl, textoALente } from "@/lib/vista/urlVista";
import { desdeFilaPlana } from "@/lib/dominios/electoral/tipos";

afterEach(() => {
  instalarCatalogo(REGISTRO.catalogo);
});

/** Una lente de cada forma: las de cada `kind`, con los tres puestos del podio. */
const MUESTRAS: readonly Lens[] = [
  { kind: "politico" },
  { kind: "query", queryId: "q1" },
  { kind: "ganador" },
  { kind: "ganador-gradual" },
  { kind: "participacion" },
  { kind: "podio", rank: 1 },
  { kind: "podio", rank: 2 },
  { kind: "podio", rank: 3 },
  { kind: "gobierno" },
];

/** Los textos de hoy en el `l=`: no cambian al pasar a descriptores. */
const TEXTOS: ReadonlyArray<string | null> = [
  "politico",
  null,
  "ganador",
  "ganador-gradual",
  "participacion",
  "podio:1",
  "podio:2",
  "podio:3",
  "gobierno",
];

const nombre = (l: Lens) => (l.kind === "podio" ? `podio:${l.rank}` : l.kind);

const descriptor = (kind: string): DescriptorLente => {
  const d = catalogo().lente(kind);
  if (!d) throw new Error(`sin descriptor: ${kind}`);
  return d;
};

const kinds = (ds: readonly DescriptorLente[]) => ds.map((d) => d.kind);

// ─── Oráculos: el código de antes de los descriptores, tal cual ───────────────

/** `lensToMapMode` de `lib/store/selectors.ts` antes de los descriptores. */
function modoViejo(lens: Lens): unknown {
  switch (lens.kind) {
    case "participacion":
      return { kind: "participacion" };
    case "podio":
      return { kind: "podio", rank: lens.rank };
    case "query":
    case "gobierno":
      return { kind: "simulado" };
    case "ganador-gradual":
      return { kind: "ganador-gradual" };
    case "politico":
      return { kind: "politico" };
    case "ganador":
      return { kind: "ganador" };
  }
  return { kind: "ganador" };
}

/** `LENTES_ELECTORALES` y `lenteParaFuente` de `lib/core/vistaHistorica.ts` antes de los descriptores. */
const LENTES_ELECTORALES_VIEJAS: ReadonlySet<string> = new Set(["ganador", "ganador-gradual", "participacion", "podio"]);
function lenteParaFuenteVieja(lens: Lens, fuente: string | null): Lens {
  if (!tieneFecha(fuente)) return lens;
  if (lens.kind === "gobierno" && esFuenteHistInterpretacion(fuente)) return { kind: "politico" };
  return LENTES_ELECTORALES_VIEJAS.has(lens.kind) ? { kind: "politico" } : lens;
}

// ─── La matriz medida × lente × fuente (`matrizDominio.test.tsx`) ──────────────

/** Las medidas de la matriz, por su id en el dorado (solo cuenta su `kind`). */
const MEDIDAS_MATRIZ: Readonly<Record<string, QueryMetric | null>> = {
  sin_dato: null,
  resultado: { kind: "resultado" },
  indicador: { kind: "indicador", codigo: "pib" },
  formula: { kind: "formula", formula: { id: "f-matriz", nombre: "", raiz: { tipo: "dato", codigo: "pib" } } },
  participacion: { kind: "participacion" },
  pct_votos: { kind: "pct_votos", sigla: "A" },
  ganador_en: { kind: "ganador_en", periodo: "eleccion-b" },
};

const LENTES_MATRIZ: readonly Lens[] = [
  { kind: "ganador" },
  { kind: "ganador-gradual" },
  { kind: "participacion" },
  { kind: "podio", rank: 1 },
  { kind: "politico" },
  { kind: "gobierno" },
  { kind: "query", queryId: "q-matriz" },
];

const FUENTES_MATRIZ: ReadonlyArray<string | null> = [
  null,
  "geoboundaries_cgaz",
  "natural_earth",
  "openhistoricalmap",
  "cliopatria",
  "cshapes_2_0",
  "historical_basemaps",
];

/** Cómo escribe una lente el dorado de la fase 0 (`textoLente` de `matrizDominio.test.tsx`). */
function textoDorado(l: Lens): string {
  if (l.kind === "podio") return `podio:${l.rank}`;
  if (l.kind === "query") return `query:${l.queryId}`;
  return l.kind;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("catálogo instalado", () => {
  it("describe las 7 lentes: las del núcleo primero, después las electorales y la histórica", () => {
    expect(kinds(catalogo().lentes())).toEqual([
      "politico",
      "query",
      "ganador",
      "ganador-gradual",
      "participacion",
      "podio",
      "gobierno",
    ]);
    const dominios = Object.fromEntries(catalogo().lentes().map((d) => [d.kind, d.dominio]));
    expect(dominios).toEqual({
      politico: null,
      query: null,
      ganador: "electoral",
      "ganador-gradual": "electoral",
      participacion: "electoral",
      podio: "electoral",
      gobierno: "historico",
    });
  });

  it("las electorales pintan el resultado; el mapa político, la consulta y Gobierno no pintan medida", () => {
    for (const d of catalogo().lentes()) {
      expect(d.codifica, d.kind).toBe(d.dominio === "electoral" ? "resultado" : null);
    }
  });

  it("sin instalar, el núcleo solo: el mapa político y la consulta", () => {
    const c = crearCatalogo(MEDIDAS_NUCLEO, { lentes: LENTES_NUCLEO });
    expect(kinds(c.lentes())).toEqual(["politico", "query"]);
    expect(c.lente("ganador")).toBeNull();
    expect(c.apagado("ganador")).toBe(false);
  });

  it("las listas: primero las que no pintan medida (sin la consulta), luego las que sí; el podio con sus tres puestos", () => {
    const { sinMedida, conMedida } = lentesOfrecidas();
    expect(kinds(sinMedida)).toEqual(["politico", "gobierno"]);
    expect(kinds(conMedida)).toEqual(["ganador", "ganador-gradual", "participacion", "podio"]);
    expect(descriptor("podio").opciones).toEqual([
      { kind: "podio", rank: 1 },
      { kind: "podio", rank: 2 },
      { kind: "podio", rank: 3 },
    ]);
    expect(descriptor("query").opciones).toEqual([]);
  });
});

describe("ida y vuelta de cada lente", () => {
  it.each(MUESTRAS.map((l, i) => [nombre(l), l, TEXTOS[i]] as const))("%s: aTexto → deTexto", (_n, l, texto) => {
    expect(lenteATexto(l)).toBe(texto);
    expect(lenteATextoUrl(l)).toBe(texto);
    if (texto === null) {
      // Lo que no cabe en un enlace no se reconoce por su kind suelto.
      expect(lenteDeTexto(l.kind)).toBeUndefined();
      return;
    }
    expect(lenteDeTexto(texto)).toEqual(l);
    expect(textoALente(texto)).toEqual(l);
  });

  it.each(["", "inventada", "podio", "podio:", "podio:9", "podio:x", "ganador:x", "politico:", "gobierno:1", "query", "query:q1"])(
    "«%s» no es ninguna lente",
    (txt) => {
      expect(lenteDeTexto(txt)).toBeUndefined();
      expect(textoALente(txt)).toBeUndefined();
    },
  );

  it.each(MUESTRAS.map((l) => [nombre(l), l] as const))("%s: validar y sanearLente", (kind, l) => {
    expect(descriptor(l.kind).validar(l as unknown as Record<string, unknown>)).toEqual(l);
    expect(sanearLente(JSON.parse(JSON.stringify(l)))).toEqual(l);
    // Solo los campos de la lente.
    expect(sanearLente({ ...l, basura: 1 })).toEqual(l);
  });

  it("sanearLente descarta las formas rotas y las lentes desconocidas", () => {
    for (const raw of [
      { kind: "podio", rank: 9 },
      { kind: "podio", rank: "2" },
      { kind: "podio" },
      { kind: "query" },
      { kind: "query", queryId: "" },
      { kind: "inventada" },
      { kind: 3 },
      {},
      "ganador",
      null,
      undefined,
    ]) {
      expect(sanearLente(raw), JSON.stringify(raw)).toBeNull();
    }
  });

  it("mismaLente: el mismo kind con los mismos parámetros", () => {
    expect(mismaLente({ kind: "podio", rank: 2 }, { kind: "podio", rank: 2 })).toBe(true);
    expect(mismaLente({ kind: "podio", rank: 2 }, { kind: "podio", rank: 3 })).toBe(false);
    expect(mismaLente({ kind: "ganador" }, { kind: "ganador-gradual" })).toBe(false);
    expect(mismaLente({ kind: "query", queryId: "a" }, { kind: "query", queryId: "a" })).toBe(true);
    expect(mismaLente({ kind: "query", queryId: "a" }, { kind: "query", queryId: "b" })).toBe(false);
  });
});

/** Las lentes que dan sus colores fuera del mapa (fase 5, P6b): las electorales. */
const COLORES_PROPIOS: ReadonlySet<string> = new Set(["ganador", "ganador-gradual", "participacion", "podio"]);

describe("modoMapa = lensToMapMode de antes (las electorales: colores propios)", () => {
  it.each(MUESTRAS.map((l) => [nombre(l), l] as const))("%s", (_n, l) => {
    const esperado = COLORES_PROPIOS.has(l.kind) ? { kind: "simulado" } : modoViejo(l);
    expect(descriptor(l.kind).modoMapa(l)).toEqual(esperado);
    expect(lensToMapMode(l)).toEqual(esperado);
  });
});

describe("admiteCartografia = la regla de antes, en la matriz lente × fuente de la fase 0", () => {
  const casos = LENTES_MATRIZ.flatMap((l) => FUENTES_MATRIZ.map((f) => [textoDorado(l), f ?? "null", l, f] as const));

  it.each(casos)("%s sobre %s", (_l, _f, lens, fuente) => {
    const vieja = lenteParaFuenteVieja(lens, fuente);
    expect(descriptor(lens.kind).admiteCartografia(cartografiaDe(fuente))).toBe(vieja === lens);
    const nueva = lenteParaFuente(lens, fuente);
    expect(nueva).toEqual(vieja);
    // El mismo objeto si no cambia (los selectores del store comparan por referencia).
    if (vieja === lens) expect(nueva).toBe(lens);
  });

  it("con el dato de cada fila, casa con la lente efectiva del dorado en sus 343 filas", () => {
    const tsv = fs.readFileSync(path.join(__dirname, "../../__tests__/__dorados__/matriz-dominio.tsv"), "utf8");
    const [cabecera, ...filas] = tsv.split("\n").filter((l) => l && !l.startsWith("#"));
    const col = cabecera.split("\t");
    const [iMedida, iLente, iFuente, iEfectiva] = ["medida", "lente", "fuente", "lenteEfectiva"].map((c) => col.indexOf(c));
    const porTexto = new Map(LENTES_MATRIZ.map((l) => [textoDorado(l), l]));
    expect(filas).toHaveLength(343);
    for (const fila of filas) {
      const c = fila.split("\t");
      const lens = porTexto.get(c[iLente]);
      expect(lens, c[iLente]).toBeDefined();
      expect(c[iMedida] in MEDIDAS_MATRIZ, c[iMedida]).toBe(true);
      const fuente = c[iFuente] === "null" ? null : c[iFuente];
      const { lens: efectiva } = vistaParaCartografia(MEDIDAS_MATRIZ[c[iMedida]], lens!, fuente);
      expect(textoDorado(efectiva), fila).toBe(c[iEfectiva]);
    }
  });
});

describe("con un dominio apagado", () => {
  it("electoral: sus lentes no se ofrecen y sanearLente las lee como el mapa político", () => {
    instalarCatalogo(crearRegistro(TODOS, new Set(["electoral"])).catalogo);
    expect(kinds(catalogo().lentes())).toEqual(["politico", "query", "gobierno"]);
    expect(kinds(lentesOfrecidas().sinMedida)).toEqual(["politico", "gobierno"]);
    expect(lentesOfrecidas().conMedida).toEqual([]);
    for (const raw of [{ kind: "ganador" }, { kind: "ganador-gradual" }, { kind: "participacion" }, { kind: "podio", rank: 2 }]) {
      expect(sanearLente(raw)).toEqual({ kind: "politico" });
      expect(catalogo().apagado(raw.kind)).toBe(true);
    }
    // Sus medidas también son de un dominio apagado; lo demás, como siempre.
    expect(catalogo().apagado("pct_votos")).toBe(true);
    expect(sanearLente({ kind: "gobierno" })).toEqual({ kind: "gobierno" });
    expect(sanearLente({ kind: "inventada" })).toBeNull();
    expect(lenteDeTexto("ganador")).toBeUndefined();
    expect(lenteATexto({ kind: "ganador" })).toBeNull();
    expect(lensToMapMode({ kind: "ganador" })).toEqual({ kind: "politico" });
  });

  it("histórico: Gobierno no se ofrece y sanearLente la lee como el mapa político", () => {
    instalarCatalogo(crearRegistro(TODOS, new Set(["historico"])).catalogo);
    expect(kinds(catalogo().lentes())).toEqual(["politico", "query", "ganador", "ganador-gradual", "participacion", "podio"]);
    expect(kinds(lentesOfrecidas().sinMedida)).toEqual(["politico"]);
    expect(kinds(lentesOfrecidas().conMedida)).toEqual(["ganador", "ganador-gradual", "participacion", "podio"]);
    expect(sanearLente({ kind: "gobierno" })).toEqual({ kind: "politico" });
    expect(sanearLente({ kind: "ganador" })).toEqual({ kind: "ganador" });
    expect(lenteDeTexto("gobierno")).toBeUndefined();
  });

  it("los dos: quedan las del núcleo", () => {
    instalarCatalogo(crearRegistro(TODOS, new Set(["electoral", "historico"])).catalogo);
    expect(kinds(catalogo().lentes())).toEqual(["politico", "query"]);
    expect(kinds(lentesOfrecidas().sinMedida)).toEqual(["politico"]);
    expect(sanearLente({ kind: "gobierno" })).toEqual({ kind: "politico" });
    expect(sanearLente({ kind: "podio", rank: 1 })).toEqual({ kind: "politico" });
  });
});

describe("el registro", () => {
  it("una lente que declara otro dominio que el que la aporta lanza", () => {
    const ajeno: Dominio = {
      id: "otro",
      claveNombre: "dominios.electoral.nombre",
      estado: "estable",
      rutasApi: [],
      lentes: [{ ...LENTE_POLITICO, kind: "otra", dominio: "electoral" } as unknown as DescriptorLente],
    };
    expect(() => crearRegistro([ajeno], new Set())).toThrow(/«otra»/);
  });

  it("una lente repetida lanza", () => {
    expect(() => crearCatalogo([], { lentes: [LENTE_POLITICO, LENTE_POLITICO] })).toThrow(/«politico»/);
  });
});

describe("cortes de la participación", () => {
  it("el mapa clasifica la participación con ellos: su clasificación por defecto, por clases", () => {
    expect(CORTES_PARTICIPACION).toEqual([0.6, 0.65, 0.7, 0.75]);
    const filas = [0.59, 0.6, 0.66, 0.74, 0.75].map((pct, i) => ({
      id: i, clave: `x${i}`, nombre: "x", ganador: null, partidos: [], participacion: { pct },
    }) as unknown as Fila).map(desdeFilaPlana);
    // Una clase por tramo, con los colores de la rampa del tema.
    const colores = coloresDeLente({ kind: "participacion" }, filas, TOKENS_POR_DEFECTO.claro)!.map((c) => c.color);
    expect(new Set(colores).size).toBe(5);
  });
});

