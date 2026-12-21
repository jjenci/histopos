/**
 * EL DIFERENCIAL «ANTES = DESPUÉS» DE LA AGREGACIÓN ELECTORAL (fase 5, P6a3): las comunidades, el país
 * y los grupos de un resultado se agregan con el agregador del núcleo y la regla de cada medida
 * (`agregarCifras`, `lib/core/agregado.ts`), y el módulo electoral solo recompone el bloque. Lo de
 * antes está grabado en `fixtures/agregado/antes.json.gz` con el código anterior al paso
 * (`GRABAR_AGREGADO=1`); aquí se exige, campo a campo y bit a bit, lo mismo al código de hoy.
 *
 * Entrada: las provincias de las 10 generales (`fixtures/electoral/results__…__nivel=provincia`, lo
 * que hoy compone el cliente por provincias: mismas cifras que por `/api/datos`, P6a1). Casos de
 * cada elección:
 *   · comunidades por la jerarquía (`agregarEnSusPadres`) y el país (`aggregateNacional`); el país
 *     desde las comunidades (un agregado de agregados);
 *   · escenario con reasignaciones: Burgos en La Rioja y León en una comunidad virtual; sus
 *     comunidades, el país y dos grupos (suma de escaños y distrito único);
 *   · escenario con una fusión de provincias (León y Zamora): el país, y un grupo con la fusión dentro
 *     (suma y distrito único);
 *   · sintéticos: voto limitado (votos que no se suman), un miembro sin participación (base parcial de
 *     los porcentajes), miembros sin bloque y sin partidos.
 */
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { agregar } from "@/lib/core/ambito";
import type { Fila } from "@/lib/core/fila";
import { fusionarUbicaciones } from "@/lib/core/fusion";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { agregarEnSusPadres } from "@/lib/core/padres";
import { aggregateNacional } from "@/lib/query/aggregateNacional";
import { selectGroupAggregate } from "@/lib/store/selectors";
import type { SelectionGroup } from "@/lib/types";
import { comoFilaPlana, desdeFilaPlana, resultadoDe, type ResultadoAmbito, type ResultadoPlano, type ResultadosResponse } from "../tipos";
import { operacionDistritoUnico } from "../rereparto";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

const DIR_RESULTADOS = path.join(__dirname, "..", "..", "..", "__tests__", "fixtures", "electoral");
const ANTES = path.join(__dirname, "fixtures", "agregado", "antes.json.gz");

const ELECCIONES = [
  "1996-03-03", "2000-03-12", "2004-03-14", "2008-03-09", "2011-11-20",
  "2015-12-20", "2016-06-26", "2019-04-28", "2019-11-10", "2023-07-23",
].map((f) => `generales-${f}`);

/** Provincia (código INE) → comunidad (código INE). Datos de prueba: la jerarquía de hoy. */
const CCAA_DE: Record<string, string> = {
  "01": "16", "02": "08", "03": "10", "04": "01", "05": "07", "06": "11", "07": "04", "08": "09",
  "09": "07", "10": "11", "11": "01", "12": "10", "13": "08", "14": "01", "15": "12", "16": "08",
  "17": "09", "18": "01", "19": "08", "20": "16", "21": "01", "22": "02", "23": "01", "24": "07",
  "25": "09", "26": "17", "27": "12", "28": "13", "29": "01", "30": "14", "31": "15", "32": "12",
  "33": "03", "34": "07", "35": "05", "36": "12", "37": "07", "38": "05", "39": "06", "40": "07",
  "41": "01", "42": "07", "43": "09", "44": "02", "45": "08", "46": "10", "47": "07", "48": "16",
  "49": "07", "50": "02", "51": "18", "52": "19",
};

const NIVELES = [
  { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
  { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
];
const arista = (prov: string, ca: string) => ({ hijoCodigo: prov, hijoNivel: "provincia", padreCodigo: ca, padreNivel: "ccaa" });
const nombreDe = (c: string) => `CA ${c}`;

/** La jerarquía de hoy, o la del escenario con Burgos en La Rioja y León en una comunidad virtual. */
function jerarquia(conReasignaciones: boolean) {
  const padre = (p: string) => (!conReasignaciones ? CCAA_DE[p]! : p === "09" ? "17" : p === "24" ? "VIR:leon" : CCAA_DE[p]!);
  return buildHierarchy({ niveles: NIVELES, edges: Object.keys(CCAA_DE).map((p) => arista(p, padre(p))) } as never);
}

const RAIZ = { codigo: "id:281531", nombre: "España", codigoPais: "ESP", nivel: "pais" };

const grupoDe = (id: string, codigos: string[]): SelectionGroup =>
  ({ id, label: id, color: "#123456", miembros: codigos.map((codigo) => ({ nivel: "provincia", codigo })) }) as SelectionGroup;

// El distrito único es una operación del escenario sobre el agregado (fase 5, P7c), con la regla de siempre.
const DISTRITO_UNICO = operacionDistritoUnico("dhondt", 0.03);

/** El agregado de `miembros` con la operación del distrito único encima (lo de `reparto: distrito_unico`). */
function distritoUnico<T extends Fila>(miembros: T[], o: Parameters<typeof agregar>[1]): T | null {
  const a = agregar(miembros, o);
  return a && DISTRITO_UNICO.sobreAgregado(a, miembros, { conjunto: !!o.conjunto });
}

function provincias(eleccion: string): ResultadoAmbito[] {
  const f = path.join(DIR_RESULTADOS, `results__eleccion=${eleccion}__nivel=provincia__entidad=1.json`);
  return (JSON.parse(fs.readFileSync(f, "utf8")) as ResultadosResponse).items.map(desdeFilaPlana);
}

const conjunto = <T,>(m: Map<string, T>) => [...m.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

/** Lo que producen hoy las funciones de agregación para una elección. */
function casosDe(eleccion: string): Record<string, unknown> {
  const provs = provincias(eleccion);
  const h = jerarquia(false);
  const ccaa = agregarEnSusPadres(provs, h, { nivelPadre: "ccaa", nombreDe });
  const out: Record<string, unknown> = {
    ccaa: conjunto(ccaa),
    pais: aggregateNacional(provs, RAIZ),
    paisDeCcaa: agregar([...ccaa.values()], { id: 0, clave: RAIZ.codigo, nombre: RAIZ.nombre, nivelMiembros: "ccaa" }),
  };

  // Escenario con reasignaciones.
  const hR = jerarquia(true);
  const nombreR = (c: string) => (c === "VIR:leon" ? "León" : nombreDe(c));
  out.reasignacion = {
    ccaa: conjunto(agregarEnSusPadres(provs, hR, { nivelPadre: "ccaa", nombreDe: nombreR })),
    pais: aggregateNacional(provs, RAIZ),
    grupoSuma: selectGroupAggregate(provs, grupoDe("norte", ["09", "26", "24", "33", "39"])),
    grupoDistritoUnico: selectGroupAggregate(provs, grupoDe("norte", ["09", "26", "24", "33", "39"]), DISTRITO_UNICO),
  };

  // Escenario con una fusión de provincias.
  const fusion = { id: "leza", label: "León-Zamora", color: "#654321", nivel: "provincia", codigos: ["24", "49"] };
  const fus = fusionarUbicaciones({ features: [], items: provs }, [fusion]);
  out.fusion = {
    aplicadas: fus.aplicadas,
    fusionada: fus.items.find((it) => it.clave === "FUS:leza") ?? null,
    pais: aggregateNacional(fus.items, RAIZ),
    grupoSuma: selectGroupAggregate(fus.items, grupoDe("oeste", ["FUS:leza", "37", "10", "06"])),
    grupoDistritoUnico: selectGroupAggregate(fus.items, grupoDe("oeste", ["FUS:leza", "37", "10", "06"]), DISTRITO_UNICO),
  };
  return out;
}

// ─── Sintéticos ──────────────────────────────────────────────────────────────

const vp = (sigla: string, color: string, votos: number, escanos: number, pct = 0) => ({ sigla, color, votos, pct, escanos });
const part = (censo: number, votantes: number, validos: number, blancos: number, nulos: number) =>
  ({ censo, votantes, validos, blancos, nulos, pct: censo > 0 ? votantes / censo : 0 });

function fila(clave: string, extra: Partial<ResultadoPlano>): ResultadoAmbito {
  const partidos = extra.partidos ?? [];
  return conBloque({ id: 1, clave, nombre: clave, ganador: partidos[0] ?? null, partidos, participacion: null, ...extra } as ResultadoPlano);
}

/** Voto limitado (el Senado): escaños sumados, votos sin sumar, ganador por escaños. */
function senado(): ResultadoAmbito[] {
  return [
    fila("01", { partidos: [vp("A", "#a00000", 900, 3), vp("B", "#00b000", 800, 1)], participacion: part(2000, 1500, 1450, 20, 50), escanos_circunscripcion: 4, votos_no_aditivos: true }),
    fila("02", { partidos: [vp("B", "#00b000", 700, 3), vp("C", "", 600, 1)], participacion: part(1800, 1300, 1280, 10, 20), escanos_circunscripcion: 4, votos_no_aditivos: true }),
    fila("03", { partidos: [vp("C", "#0000c0", 500, 2), vp("A", "#a00000", 400, 2)], participacion: part(1000, 900, 880, 5, 15), escanos_circunscripcion: 4, votos_no_aditivos: true }),
  ];
}

function sinteticos(): Record<string, unknown> {
  const sen = senado();
  const hS = buildHierarchy({ niveles: NIVELES, edges: [arista("01", "AA"), arista("02", "AA"), arista("03", "BB")] } as never);
  // Un miembro sin participación con votos: los porcentajes caen a la suma de votos.
  const parcial = [
    fila("01", { partidos: [vp("A", "#a00000", 100, 1), vp("B", "#00b000", 50, 0)], participacion: part(400, 200, 160, 5, 5), escanos_circunscripcion: 1 }),
    fila("02", { partidos: [vp("B", "#00b000", 300, 2), vp("A", "#a00000", 10, 0)], escanos_circunscripcion: 2 }),
  ];
  // Válidos por debajo de la suma de votos (incoherentes): igual.
  const incoherente = [
    fila("01", { partidos: [vp("A", "#a00000", 100, 1), vp("B", "#00b000", 50, 0)], participacion: part(400, 200, 120, 5, 5) }),
    fila("02", { partidos: [vp("B", "#00b000", 30, 1)], participacion: part(100, 50, 20, 0, 0) }),
  ];
  // Con empates (el orden lo dan las filas), censo cero, partidos vacíos y un miembro sin bloque.
  const raros = [
    fila("01", { partidos: [vp("X", "#111111", 10, 0), vp("Y", "#222222", 10, 0)], participacion: part(0, 0, 0, 0, 0) }),
    fila("02", { partidos: [vp("Y", "#222222", 5, 1), vp("X", "", 5, 0)], participacion: part(0, 0, 0, 0, 0) }),
    fila("03", { partidos: [] }),
    { id: 9, clave: "04", nombre: "sin bloque" } as unknown as ResultadoAmbito,
  ];
  const sinBloque = [{ id: 9, clave: "04", nombre: "sin bloque" }] as Fila[];
  const opts = (extra: object = {}) => ({ id: -1, clave: "g", nombre: "g", ...extra });
  return {
    senadoPais: aggregateNacional(sen, RAIZ),
    senadoCcaa: conjunto(agregarEnSusPadres(sen, hS, { nivelPadre: "ccaa", nombreDe })),
    senadoGrupo: selectGroupAggregate(sen, grupoDe("s", ["01", "02"]), DISTRITO_UNICO),
    senadoMixto: agregar([...sen.slice(0, 2), parcial[0]!], opts({ nivelMiembros: "provincia" })),
    parcial: agregar(parcial, opts({ nivelMiembros: "provincia" })),
    parcialDistritoUnico: distritoUnico(parcial, opts({ conjunto: true })),
    incoherente: agregar(incoherente, opts()),
    raros: agregar(raros, opts({ nivelMiembros: null, nMiembrosTotal: 7 })),
    rarosAsignados: agregar(raros, opts({ conjunto: true })),
    sinBloque: agregar(sinBloque, opts()),
    distritoUnicoSinParticipacion: distritoUnico(
      [fila("01", { partidos: [vp("A", "#a00000", 98, 1), vp("B", "#00b000", 2, 0)], escanos_circunscripcion: 3 })],
      opts(),
    ),
  };
}

function todo(): Record<string, unknown> {
  const out: Record<string, unknown> = { sinteticos: sinteticos() };
  for (const e of ELECCIONES) out[e] = casosDe(e);
  return out;
}

/** JSON estable (y que guarda los no finitos, por si apareciera alguno). */
const aJson = (x: unknown) =>
  JSON.stringify(x, (_k, v) =>
    typeof v === "number" && !Number.isFinite(v)
      ? `__${String(v)}__`
      // Las filas, con el bloque en plano: lo de antes se grabó así (fase 5, P6d).
      : v && typeof v === "object" && !Array.isArray(v) && "clave" in v && resultadoDe(v as Fila)
        ? comoFilaPlana(v as Fila)
        : v);

describe("agregación electoral por el núcleo: antes = después (fase 5, P6a3)", () => {
  if (process.env.GRABAR_AGREGADO === "1") {
    it("graba lo de antes", () => {
      fs.mkdirSync(path.dirname(ANTES), { recursive: true });
      fs.writeFileSync(ANTES, zlib.gzipSync(aJson(todo())));
    });
    return;
  }

  const antes = JSON.parse(zlib.gunzipSync(fs.readFileSync(ANTES)).toString("utf8")) as Record<string, unknown>;
  const ahora = JSON.parse(aJson(todo())) as Record<string, unknown>;

  it.each(Object.keys(antes))("%s: las mismas filas agregadas, campo a campo", (caso) => {
    if (isDeepStrictEqual(ahora[caso], antes[caso])) return;
    expect(ahora[caso]).toEqual(antes[caso]);
  });

  it("los mismos casos", () => {
    expect(Object.keys(ahora).sort()).toEqual(Object.keys(antes).sort());
  });
});

/**
 * Contra el servidor (con `SERVIDOR_ARRIBA_DIR`, lo grabado por `diferencial-celdas.mjs`, retirado en P11 con `/api/results`
 * con casos `arriba`): el país que agrega el cliente desde las provincias de hoy frente a la suma de las
 * comunidades que reconstruye el servidor con `completar=1` (el país con `completar` sale sin dato: el
 * núcleo no reconstruye la raíz). Cifras enteras iguales; los porcentajes, de ellas. Las comunidades,
 * fila a fila, las compara `celdasDiferencial.test.ts` con `DIFERENCIAL_DIR` sobre el mismo directorio.
 */
const DIR_SERVIDOR = process.env.SERVIDOR_ARRIBA_DIR;
describe.skipIf(!DIR_SERVIDOR)("el país del cliente = la suma de las comunidades del servidor", () => {
  const ficheros = DIR_SERVIDOR ? fs.readdirSync(DIR_SERVIDOR).filter((f) => f.endsWith(".json.gz")).sort() : [];
  it.each(ficheros)("%s", async (f) => {
    const { bloquesDeCeldas } = await import("../celdas");
    const fx = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DIR_SERVIDOR!, f))).toString("utf8")) as {
      a: ResultadosResponse;
      b: Parameters<typeof bloquesDeCeldas>[0];
    };
    const pais = aggregateNacional(fx.a.items, RAIZ)!;
    const votos = new Map<string, number>();
    const escanos = new Map<string, number>();
    const suma = { censo: 0, votantes: 0, validos: 0, blancos: 0, nulos: 0, enJuego: 0 };
    for (const b of bloquesDeCeldas(fx.b).values()) {
      for (const p of b.partidos) {
        votos.set(p.sigla, (votos.get(p.sigla) ?? 0) + p.votos);
        escanos.set(p.sigla, (escanos.get(p.sigla) ?? 0) + p.escanos);
      }
      for (const k of ["censo", "votantes", "validos", "blancos", "nulos"] as const) suma[k] += b.participacion?.[k] ?? 0;
      suma.enJuego += b.escanos_circunscripcion ?? 0;
    }
    expect(Object.fromEntries(plana(pais).partidos.map((p) => [p.sigla, [p.votos, p.escanos]]))).toEqual(
      Object.fromEntries([...votos].map(([s, v]) => [s, [v, escanos.get(s)]])),
    );
    const { pct, ...part } = plana(pais).participacion!;
    expect(part).toEqual({ censo: suma.censo, votantes: suma.votantes, validos: suma.validos, blancos: suma.blancos, nulos: suma.nulos });
    expect(pct).toBe(suma.votantes / suma.censo);
    expect(plana(pais).escanos_circunscripcion).toBe(suma.enJuego);
    for (const p of plana(pais).partidos) expect(p.pct).toBe(p.votos / suma.validos);
  });
});
