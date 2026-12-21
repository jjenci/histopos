// @vitest-environment node
/**
 * COMPARAR CON OTRA ELECCIÓN ES COMPARAR CON OTRO PERIODO (fase 5, P8c1, ELL-74): la prueba diferencial.
 *
 * Antes, la B del eje tiempo tenía dos formas —`{ eleccionId, vuelta?, tier? }` mirando un resultado
 * electoral y `{ periodo }` mirando un indicador— y las medidas cruzadas llevaban `eleccionId`. Ahora la B
 * es una sola, `{ periodo, medida? }`, y las medidas cruzadas llevan `periodo`. El lado «hoy» es el código
 * de antes, congelado (`fixtures/tiempoHoy/compareHoy.ts`, `fixtures/tiempoHoy/urlVista.ts`,
 * `fixtures/valorHoy.ts`). Aquí se comprueba, para las 10 generales y cada B posible:
 *
 * - que lo que LEEN los lectores de la B (el mapa de comparación, el Inspector lado a lado, las fichas,
 *   `useItemsB`, los créditos de la exportación: todos leen `eleccionDeB`) es exactamente la B de hoy, y
 *   la URL, lo guardado y las reglas de la comparación (`mismaB`, cambiar de elección, cambiar de dato),
 *   lo de hoy;
 * - que las medidas cruzadas dan las mismas cifras (provincias y comunidades de las 10, contra cada una
 *   de las otras) y los mismos rótulos (es y /en) con la forma nueva y con la guardada de antes.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import "@/lib/dominios/registro";
import {
  bAGuardada,
  bDeGuardada,
  comparacionAGuardar,
  comparacionTrasCambiarDato,
  comparacionTrasCambiarEleccion,
  ejeDe,
  esBDeDominio,
  mismaB,
  nuevaComparacion,
  type CoordenadaB,
} from "@/lib/core/compare";
import { catalogo, medidaATexto, medidaDeTexto, medidasAGuardar, type QueryMetric } from "@/lib/core/medida";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { agregarEnSusPadres } from "@/lib/core/padres";
import { eleccionesDeMetricas, getMetricValue, type CrossContext } from "@/lib/query/evaluateQuery";
import { sanearComparacion, sanearMetrica } from "@/lib/store/workspaceSchema";
import { coordenadaBATexto, textoACoordenadaB } from "@/lib/vista/urlVista";
import * as hoy from "@/lib/__tests__/fixtures/tiempoHoy/compareHoy";
import * as urlHoy from "@/lib/__tests__/fixtures/tiempoHoy/urlVista";
import { bDeEleccion, eleccionDeB, periodoDeCruzada } from "../comparacion";
import { comoFilaPlana, desdeFilaPlana, type ResultadoAmbito, type ResultadosResponse } from "../tipos";
import { valorElectoral as valorHoy } from "./fixtures/valorHoy";

const GENERALES = [
  "1996-03-03", "2000-03-12", "2004-03-14", "2008-03-09", "2011-11-20",
  "2015-12-20", "2016-06-26", "2019-04-28", "2019-11-10", "2023-07-23",
].map((f) => `generales-${f}`);
const DE_FUERA = ["de-bundestag-2021-09-26", "fr-presidentielle-2022", "senado-2019-04-28", "no-existe-2000"];

/** Las B de otra elección como eran HOY: cada general, sola y con 2.ª vuelta, tier 2 o los dos. */
const B_ELECCION_HOY: hoy.CoordenadaB[] = [...GENERALES, ...DE_FUERA].flatMap((eleccionId) => [
  { eleccionId },
  { eleccionId, vuelta: 2 as const },
  { eleccionId, tier: 2 as const },
  { eleccionId, vuelta: 2 as const, tier: 2 as const },
]);
/** Las demás B de hoy (no cambian de forma). */
const B_OTRAS: hoy.CoordenadaB[] = [
  { periodo: "2015" }, { periodo: "2024-M06" }, { periodo: "generales-2019-11-10" },
  { versionId: "real" }, { versionId: "sim-1" },
  { ambito: { nivel: "ccaa", codigo: "09" } }, { fuente: { dataset: "ine" } }, { fuente: { dataset: null, sourceId: "a:b" } },
];
const B_HOY = [...B_ELECCION_HOY, ...B_OTRAS];

/** La B de ahora que corresponde a una de hoy: la que leen la URL y lo guardado (`bDeGuardada`). */
const ahora = (b: hoy.CoordenadaB): CoordenadaB =>
  (bDeGuardada(b as Record<string, unknown>) ?? (b as CoordenadaB));

describe("P8c1 · la B de otra elección es otro periodo, y sus lectores leen lo de hoy", () => {
  it(`${B_ELECCION_HOY.length} B de otra elección: misma elección, vuelta y tier para los lectores, misma URL y mismo guardado`, () => {
    for (const viejo of B_ELECCION_HOY) {
      const b = ahora(viejo);
      // Una sola forma: otro periodo, con la medida del dominio.
      expect("periodo" in b && b.periodo).toBe((viejo as { eleccionId: string }).eleccionId);
      expect(esBDeDominio(b)).toBe(true);
      expect(ejeDe(b)).toBe("tiempo");
      expect(b).toEqual(bDeEleccion(viejo as { eleccionId: string; vuelta?: 2; tier?: 2 }));
      // Lo que leen el mapa de comparación, el Inspector lado a lado, las fichas, `useItemsB` y la exportación.
      expect(eleccionDeB(b)).toEqual(viejo);
      // La forma guardada es la de hoy, y la URL, la que escribía hoy.
      expect(bAGuardada(b)).toEqual(viejo);
      const texto = coordenadaBATexto(b);
      expect(texto).toBe(urlHoy.coordenadaBATexto(viejo));
      expect(mismaB(textoACoordenadaB(texto!)!, b)).toBe(true);
      // Lo guardado hoy se lee como la B de ahora; lo de ahora (en memoria o guardado) se vuelve a leer igual.
      const cmpHoy = hoy.nuevaComparacion(viejo, "delta");
      const leida = sanearComparacion(cmpHoy);
      expect(leida).toEqual(nuevaComparacion(b, "delta"));
      expect(sanearComparacion(leida)).toEqual(leida);
      expect(sanearComparacion(JSON.parse(JSON.stringify(comparacionAGuardar(leida))))).toEqual(leida);
      // Y lo que guarda ahora es el JSON de hoy, que un build anterior lee igual.
      expect(JSON.stringify(comparacionAGuardar(leida))).toBe(JSON.stringify(cmpHoy));
      expect(hoy.sanearComparacion(JSON.parse(JSON.stringify(comparacionAGuardar(leida))))).toEqual(hoy.sanearComparacion(cmpHoy));
    }
  });

  it("las demás B no cambian de forma ni de texto", () => {
    for (const viejo of B_OTRAS) {
      const b = ahora(viejo);
      expect(b).toEqual(viejo);
      expect(esBDeDominio(b)).toBe(false);
      expect(coordenadaBATexto(b)).toBe(urlHoy.coordenadaBATexto(viejo));
      expect(bAGuardada(b)).toEqual(viejo);
    }
    // Una B que dice su medida y que ningún dominio reconoce no se lee como otro periodo de un indicador.
    expect(sanearComparacion({ b: { periodo: "2015", medida: { kind: "desconocida" } } })).toBeNull();
    // `t:` con lo que no es una vuelta o un tier lo ignora, como hoy.
    expect(eleccionDeB(textoACoordenadaB("t:generales-2019-11-10:v3:x"))).toEqual({ eleccionId: "generales-2019-11-10" });
  });

  it(`las reglas de la comparación dan lo de hoy: ${B_HOY.length}² pares, cambiar de elección y cambiar de dato`, () => {
    let casos = 0;
    for (const x of B_HOY)
      for (const y of B_HOY) {
        expect(mismaB(ahora(x), ahora(y))).toBe(hoy.mismaB(x, y));
        casos++;
      }
    const VERSIONES = [undefined, { activa: "real", vivas: new Set(["real", "sim-1"]) }, { activa: "sim-1", vivas: new Set(["sim-1"]) }];
    const CTX = [true, false].flatMap((mismoIndicador) =>
      [true, false].flatMap((electoral) =>
        [null, { dataset: "ine" }, { dataset: "eurostat" }].map((primaria) => ({ mismoIndicador, electoral, primaria })),
      ),
    );
    for (const viejo of B_HOY)
      for (const modo of ["lado_a_lado", "delta"] as const) {
        const cmpHoy = hoy.nuevaComparacion(viejo, modo);
        const cmp = nuevaComparacion(ahora(viejo), modo);
        for (const id of [...GENERALES, ...DE_FUERA, "2015"])
          for (const v of VERSIONES) {
            const h = hoy.comparacionTrasCambiarEleccion(cmpHoy, id, v);
            const n = comparacionTrasCambiarEleccion(cmp, id, v);
            expect(comparacionAGuardar(n)).toEqual(h);
            casos++;
          }
        for (const ctx of CTX) {
          expect(comparacionAGuardar(comparacionTrasCambiarDato(cmp, ctx))).toEqual(hoy.comparacionTrasCambiarDato(cmpHoy, ctx));
          casos++;
        }
      }
    expect(casos).toBeGreaterThan(10_000);
  });
});

// ─── Las medidas cruzadas ────────────────────────────────────────────────────

const DIR = path.join(__dirname, "..", "..", "..", "__tests__", "fixtures", "electoral");
// Grabadas en plano (la ruta vieja): con el bloque en su ranura (P6d), como las lee la app.
const provincias = (eleccion: string): ResultadoAmbito[] =>
  (JSON.parse(fs.readFileSync(path.join(DIR, `results__eleccion=${eleccion}__nivel=provincia__entidad=1.json`), "utf8")) as ResultadosResponse).items.map(desdeFilaPlana);

/** Provincia (código INE) → comunidad. La jerarquía de hoy (como `agregadoNucleo.test.ts`). */
const CCAA_DE: Record<string, string> = {
  "01": "16", "02": "08", "03": "10", "04": "01", "05": "07", "06": "11", "07": "04", "08": "09",
  "09": "07", "10": "11", "11": "01", "12": "10", "13": "08", "14": "01", "15": "12", "16": "08",
  "17": "09", "18": "01", "19": "08", "20": "16", "21": "01", "22": "02", "23": "01", "24": "07",
  "25": "09", "26": "17", "27": "12", "28": "13", "29": "01", "30": "14", "31": "15", "32": "12",
  "33": "03", "34": "07", "35": "05", "36": "12", "37": "07", "38": "05", "39": "06", "40": "07",
  "41": "01", "42": "07", "43": "09", "44": "02", "45": "08", "46": "10", "47": "07", "48": "16",
  "49": "07", "50": "02", "51": "18", "52": "19",
};
const JERARQUIA = buildHierarchy({
  niveles: [
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
  ],
  edges: Object.keys(CCAA_DE).map((p) => ({ hijoCodigo: p, hijoNivel: "provincia", padreCodigo: CCAA_DE[p], padreNivel: "ccaa" })),
} as never);
const comunidades = (eleccion: string): ResultadoAmbito[] => [
  ...agregarEnSusPadres(provincias(eleccion), JERARQUIA, { nivelPadre: "ccaa", nombreDe: (c: string) => `CA ${c}` }).values(),
];

const SIGLAS = ["PSOE", "PP", "VOX", "IU", "NO-EXISTE"];
/** Las medidas cruzadas contra `ref`: en la forma de ahora y en la guardada de antes (`eleccionId`). */
function cruzadas(ref: string): Array<{ ahora: QueryMetric; antes: Record<string, unknown> }> {
  const sin = (kind: string) => ({ ahora: { kind, periodo: ref } as QueryMetric, antes: { kind, eleccionId: ref } });
  return [
    sin("ganador_en"), sin("delta_participacion"), sin("flip_vs"),
    ...SIGLAS.map((sigla) => ({
      ahora: { kind: "delta_pct_votos", sigla, periodo: ref } as QueryMetric,
      antes: { kind: "delta_pct_votos", sigla, eleccionId: ref },
    })),
  ];
}

describe("P8c1 · las medidas cruzadas llevan periodo: mismas cifras y mismos rótulos", () => {
  it("10 generales × las 10 de referencia, provincias y comunidades: las cifras de hoy con la forma nueva y con la guardada", () => {
    const porNivel = (e: string) => ({ provincia: provincias(e), ccaa: comunidades(e) });
    const filas = new Map(GENERALES.map((e) => [e, porNivel(e)] as const));
    let evaluadas = 0;
    let conValor = 0;
    const fallos: string[] = [];
    for (const a of GENERALES)
      for (const ref of GENERALES)
        for (const nivel of ["provincia", "ccaa"] as const) {
          const ctx: CrossContext = new Map([[ref, new Map(filas.get(ref)![nivel].map((it) => [it.clave, it]))]]);
          // El lector de antes (`valorHoy`, congelado de antes de P6d) lee la fila en plano.
          const ctxPlano: CrossContext = new Map([[ref, new Map(filas.get(ref)![nivel].map((it) => [it.clave, comoFilaPlana(it)]))]]);
          for (const { ahora, antes } of cruzadas(ref))
            for (const fila of filas.get(a)![nivel]) {
              const deHoy = JSON.stringify(valorHoy(comoFilaPlana(fila) as never, antes as never, ctxPlano));
              if (JSON.stringify(getMetricValue(fila, ahora, ctx)) !== deHoy) fallos.push(`${a} ${nivel} ${fila.clave} ${JSON.stringify(ahora)}`);
              // Lo guardado antes (una consulta llega tal cual, sin sanear) se lee igual.
              if (JSON.stringify(getMetricValue(fila, antes as unknown as QueryMetric, ctx)) !== deHoy)
                fallos.push(`antes: ${a} ${nivel} ${fila.clave} ${JSON.stringify(antes)}`);
              evaluadas++;
              if (deHoy !== "null") conValor++;
            }
        }
    expect(fallos).toEqual([]);
    expect(evaluadas).toBe(10 * 10 * 8 * (52 + 19));
    expect(conValor).toBeGreaterThan(evaluadas / 2);
  });

  it("mismo rótulo (es y /en), mismo texto, y lo guardado con `eleccionId` se lee como su periodo", () => {
    for (const ref of [...GENERALES, ...DE_FUERA])
      for (const { ahora, antes } of cruzadas(ref)) {
        const d = catalogo().medida(ahora.kind)!;
        for (const locale of ["es", "en"] as const) {
          expect(d.label(ahora, locale)).toBe(d.label(antes as never, locale));
          expect(d.optionLabel(locale)).toBeTruthy();
        }
        // El texto de siempre (el que llevan los enlaces): `<kind>[:<sigla>]:<elección>`.
        const sigla = (antes as { sigla?: string }).sigla;
        const texto = [ahora.kind, ...(sigla ? [sigla] : []), ref].join(":");
        expect(medidaATexto(ahora)).toBe(texto);
        expect(medidaATexto(antes as unknown as QueryMetric)).toBe(texto);
        expect(medidaDeTexto(texto)).toEqual(ahora);
        expect(sanearMetrica(antes)).toEqual(ahora);
        expect(sanearMetrica(ahora)).toEqual(ahora);
        expect(periodoDeCruzada(antes)).toBe(ref);
        // Qué elección cargan: la misma.
        expect(eleccionesDeMetricas([ahora])).toEqual([ref]);
        expect(eleccionesDeMetricas([antes as unknown as QueryMetric])).toEqual([ref]);
        // `crear` desde la de antes (cambiar de kind en un selector) conserva la elección.
        expect(catalogo().medida("flip_vs")!.crear(antes as unknown as QueryMetric)).toEqual({ kind: "flip_vs", periodo: ref });
      }
  });
});

describe("P8c1 · las medidas cruzadas se guardan con `eleccionId`, como siempre", () => {
  const m = { kind: "delta_pct_votos", sigla: "PSOE", periodo: "generales-2019-11-10" } as QueryMetric;
  const comoBase = { kind: "delta_pct_votos", sigla: "PSOE", eleccionId: "generales-2019-11-10" };

  it("medidasAGuardar: las cruzadas a su forma de siempre, lo demás tal cual (y la misma referencia si nada cambia)", () => {
    expect(medidasAGuardar({ kind: "flip_vs", periodo: "x" })).toEqual({ kind: "flip_vs", eleccionId: "x" });
    expect(JSON.stringify(medidasAGuardar({ a: [{ metric: m }] }))).toBe(JSON.stringify({ a: [{ metric: comoBase }] }));
    const otra = { dato: { metrica: { kind: "indicador", codigo: "pib" } }, lens: { kind: "ganador" }, s: new Set([1]) };
    expect(medidasAGuardar(otra)).toBe(otra);
  });

  it("una vista guardada y el almacén del navegador llevan la forma de siempre", async () => {
    const { payloadDeVista } = await import("@/lib/query/useVistasGuardadas");
    const p = payloadDeVista({ dato: { metrica: m }, inspector: { items: [{ tipo: "campo", metrica: m }] } } as never);
    expect(JSON.stringify(p.vistaGuardada)).toBe(JSON.stringify({ dato: { metrica: comoBase }, inspector: { items: [{ tipo: "campo", metrica: comoBase }] } }));
    const { useAppStore } = await import("@/lib/store");
    const s = useAppStore.getState();
    useAppStore.setState({ dato: { ...s.dato, metrica: m }, inspectorItems: [{ tipo: "campo", metrica: m }] as never });
    const guardado = useAppStore.persist.getOptions().partialize!(useAppStore.getState()) as { dato: { metrica: unknown }; inspectorItems: unknown[] };
    expect(guardado.dato.metrica).toEqual(comoBase);
    expect(guardado.inspectorItems).toEqual([{ tipo: "campo", metrica: comoBase }]);
    // Y lo guardado vuelve a la de memoria al leerlo.
    expect(sanearMetrica(guardado.dato.metrica)).toEqual(m);
  });
});
