// LO DE HOY = LO NUEVO (fase 5, P5): las capacidades de una elección y su vocabulario salen del
// catálogo de la BD (181) y del veredicto de su regla (decisión 9), no de listas de `lib/core/eleccion.ts`.
//
// `fixtures/capacidades/hoy.json` es lo que daba el código de ANTES (grabado con él, antes de tocar
// nada) con las 10 generales reales y una elección sintética de cada una de las otras 8 jurisdicciones
// (más variantes con y sin regla). Aquí el código nuevo, con el catálogo que serviría el servidor
// (`jurisdiccionesDePeriodos` + `veredicto.ts`) y el inglés de `meta.traduccion` de la BD del PC
// (`traducciones-en.json`), tiene que dar exactamente lo mismo, en español y en inglés, con y sin
// resultados por circunscripción. Las únicas diferencias son las de la decisión 9 en casos que hoy no
// existen en ninguna BD (una general sin regla o sin resultados, una regla sembrada fuera de España):
// están en `DIFERENCIAS`, una a una.

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type Locale } from "@/lib/i18n";
import "@/lib/i18n/en/registro";
import { registrarCatalogo, vaciarCatalogos, type CatalogoI18n } from "@/lib/i18n/catalogo";
import {
  eleccionesDeJurisdiccion,
  jurisdiccionDe,
  opcionesCompararEleccion,
  paisDeEleccion,
  tiersDe,
  vueltasDe,
} from "@/lib/core/eleccion";
import type { AppState } from "@/lib/store/types";
import type { Eleccion } from "@/lib/types";
import { capacidadesEleccion } from "../capacidades";
import { registrarCatalogoElectoral, vaciarCatalogoElectoral, type EntradaVocabulario } from "../catalogo";
import { nombreFichaDatoElectoral } from "../fichaDato";
import { APPORTION_METHODS, type ApportionMethod } from "../motor/apportion";
import { repartir, type ReglaReparto } from "../motor/reparto";
import type { EleccionPublicada } from "../motor/verificar";
import {
  etiquetaCamara,
  etiquetaJurisdiccion,
  etiquetaSistema,
  etiquetaTier,
  gruposPorPais,
  jurisdiccionesDe,
  resumenRegla,
} from "../rotulos";
import { jurisdiccionesDePeriodos, vocabularioDeFilas, type FilaPeriodo } from "../servidor/catalogo";
import {
  capacidadesDeJurisdiccion,
  conservaHoy,
  metodosConMotor,
  resumirVeredicto,
  veredictoSinLeer,
} from "../servidor/veredicto";
import type { CapacidadesPeriodo, VeredictoPeriodo } from "../catalogo";
import { etiquetaMetodo } from "../ui/etiquetaMetodo";
import { FILAS_PERIODO, FILAS_VOCABULARIO } from "./_catalogoBd";
import { leerVolcada, publicada, veredictosAnotados } from "./_reparto";
import { GENERALES, LISTA_SELECTOR, SINTETICAS, TODAS, VARIANTES } from "./fixtures/capacidades/elecciones";

vi.mock("@/lib/db", async () => (await import("./_catalogoBd")).moduloDb());

const DIR = path.join(__dirname, "fixtures/capacidades");
const leer = (n: string): unknown => JSON.parse(readFileSync(path.join(DIR, n), "utf8"));

type Salida = Record<string, unknown>;
const HOY = leer("hoy.json") as Record<Locale, { elecciones: Record<string, Salida> } & Salida>;
const JURISDICCIONES = leer("jurisdicciones-bd.json") as {
  id: string;
  sistema: string;
  camara: string;
  rotulo_camara: string;
  orden: number | null;
  color_partido: string;
  tiers_rotulo: Record<string, string> | null;
  regla: { umbral_base: string; vigente_desde: string } | null;
}[];
const EN = leer("traducciones-en.json") as CatalogoI18n;
const VOCABULARIO = vocabularioDeFilas(FILAS_VOCABULARIO as { tipo: string; clave: string; rotulo: string; motor: boolean }[]);
const CON_MOTOR = metodosConMotor(VOCABULARIO as Record<string, EntradaVocabulario[]>);
const LOCALES: Locale[] = ["es", "en"];
const SISTEMAS = ["lista_pr", "mmp", "dos_vueltas", "mixto", "fptp", "voto_limitado", "irv", "stv", null, "otro"];

// ── El catálogo que serviría el servidor ─────────────────────────────────────────────────────────

/** La fila de `v_eleccion_periodo` de una elección: la real (generales) o la de su jurisdicción en la BD. */
function filaDe(e: Eleccion): FilaPeriodo {
  const real = (FILAS_PERIODO as unknown as FilaPeriodo[]).find((f) => f.id === e.id);
  if (real) return real;
  const j = JURISDICCIONES.find((x) => x.id === e.jurisdiccion_id)!;
  return {
    id: e.id,
    tipo: e.tipo,
    fecha: e.fecha,
    denominacion: e.denominacion,
    jurisdiccion_id: e.jurisdiccion_id,
    pais: e.pais,
    pais_iso3: e.pais_iso3 ?? null,
    pais_clave: e.pais_clave ?? null,
    vueltas: e.vueltas,
    escanos_totales: e.escanos_totales ?? null,
    tiers: e.tiers ?? null,
    sistema: j.sistema,
    camara: j.camara,
    rotulo_camara: j.rotulo_camara,
    orden: j.orden,
    tiers_rotulo: j.tiers_rotulo,
    regla: e.regla ?? null,
    regla_umbral_base: e.regla ? (j.regla?.umbral_base ?? "validos") : null,
    regla_vigente_desde: e.regla ? (j.regla?.vigente_desde ?? null) : null,
    color_partido: j.color_partido,
    fuente: null,
    fuente_indice: null,
  };
}

/** El ámbito de la barrera en las palabras del motor (lo que traduce la consulta del servidor). */
const AMBITO_MOTOR: Record<string, ReglaReparto["umbralAmbito"]> = {
  circunscripcion: "cada_circunscripcion",
  nacional: "total",
  regional: "regional",
};

/**
 * Lo publicado de una elección sintética CON resultados: tres circunscripciones con votos inventados y,
 * como escaños publicados, los que da su regla (así reproduce, como harían europeas y municipales con
 * sus votos cargados). Las generales usan lo publicado de verdad (fixtures de P4).
 */
function publicadoDe(e: Eleccion, conResultados: boolean): EleccionPublicada {
  if (!conResultados) return { regla: null, circunscripciones: [] };
  if (GENERALES.some((g) => g.id === e.id)) return publicada(leerVolcada(e.id));
  const r = e.regla!;
  const regla: ReglaReparto = {
    metodo: r.metodo,
    umbralPct: r.umbral_pct,
    umbralAmbito: r.umbral_ambito ? AMBITO_MOTOR[r.umbral_ambito]! : null,
    umbralBase: "validos",
  };
  const circs = [0, 1, 2].map((i) => ({
    clave: `c${i}`,
    magnitud: 5 + i,
    validos: 10000 + 1000 * i,
    votos: { a: 4000 + 300 * i, b: 3000, c: 2000 - 100 * i, d: 300 + 50 * i },
  }));
  const rep = repartir(regla, circs);
  return { regla, circunscripciones: circs.map((c) => ({ ...c, escanos: rep.porCircunscripcion[c.clave] ?? {} })) };
}

/** Veredicto de cada elección, como el servidor (sin leer si no hace falta). */
function veredictoDe(e: Eleccion, conResultados: boolean): VeredictoPeriodo {
  return veredictoSinLeer(e, CON_MOTOR) ?? resumirVeredicto(publicadoDe(e, conResultados));
}

/**
 * Registra el catálogo que serviría el servidor con estas elecciones (sus capacidades, por
 * jurisdicción, como `veredictosYCapacidades`).
 */
function registrar(elecciones: readonly Eleccion[], conResultados: boolean, comoHoy = true) {
  const filas = elecciones.map(filaDe);
  const veredictos = new Map(elecciones.map((e) => [e.id, veredictoDe(e, conResultados)]));
  const porJurisdiccion = new Map<string, Eleccion[]>();
  for (const e of elecciones) porJurisdiccion.set(jurisdiccionDe(e), [...(porJurisdiccion.get(jurisdiccionDe(e)) ?? []), e]);
  const out = new Map<string, { veredicto: VeredictoPeriodo; capacidades: CapacidadesPeriodo }>();
  for (const suyas of porJurisdiccion.values()) {
    const capacidades = capacidadesDeJurisdiccion(
      suyas.map((e) => veredictos.get(e.id)!),
      comoHoy && conservaHoy(suyas[0]!),
    );
    for (const e of suyas) out.set(e.id, { veredicto: veredictos.get(e.id)!, capacidades });
  }
  registrarCatalogoElectoral({ periodos: jurisdiccionesDePeriodos(filas, out), vocabulario: VOCABULARIO });
}

/**
 * El catálogo para mirar UNA elección: las de las demás jurisdicciones de la lista base y, de la suya,
 * solo ella (las generales, las diez juntas).
 */
function registrarPara(e: Eleccion, conResultados: boolean, comoHoy = true) {
  const j = jurisdiccionDe(e);
  const suyas = GENERALES.some((g) => g.id === e.id) ? GENERALES : [e];
  const otras = [...GENERALES, ...SINTETICAS].filter((x) => jurisdiccionDe(x) !== j);
  registrar([...otras, ...suyas], conResultados, comoHoy);
}

// ── Lo que se compara: lo mismo que grabó el código de antes ─────────────────────────────────────

function salidaDe(e: Eleccion, locale: Locale): Salida {
  const fichas: Record<string, string | null> = {};
  for (const tier of [1, 2] as const) {
    for (const vuelta of [1, 2] as const) {
      const estado = { eleccionActiva: e, eleccionId: e.id, tier, vuelta } as unknown as AppState;
      fichas[`${tier}/${vuelta}`] = nombreFichaDatoElectoral({ estado, locale });
    }
  }
  const hermanas = eleccionesDeJurisdiccion(TODAS, jurisdiccionDe(e));
  return {
    capacidades: capacidadesEleccion(e, locale),
    resumen: resumenRegla(e, locale),
    camara: etiquetaCamara(e, locale),
    jurisdiccion: etiquetaJurisdiccion(e, locale),
    tier1: etiquetaTier(e, 1, locale),
    tier2: etiquetaTier(e, 2, locale),
    tiers: tiersDe(e),
    vueltas: vueltasDe(e),
    sistema: etiquetaSistema(e.sistema, locale),
    pais: paisDeEleccion(e),
    fichas,
    comparar: opcionesCompararEleccion(hermanas, e, 1, 1, etiquetaTier, locale),
    comparar2: opcionesCompararEleccion(hermanas, e, 2, 2, etiquetaTier, locale),
  };
}

function listasDe(locale: Locale): Salida {
  return {
    jurisdicciones: jurisdiccionesDe(LISTA_SELECTOR, locale).map((j) => ({
      id: j.id,
      etiqueta: j.etiqueta,
      camara: j.camara,
      elecciones: j.elecciones.map((e) => e.id),
    })),
    grupos: gruposPorPais(LISTA_SELECTOR, locale).map((g) => ({
      pais: g.id,
      etiqueta: g.etiqueta,
      jurisdicciones: g.jurisdicciones.map((j) => ({ id: j.id, camara: j.camara })),
    })),
    sistemas: Object.fromEntries(SISTEMAS.map((s) => [String(s), etiquetaSistema(s, locale)])),
    metodos: Object.fromEntries(
      (Object.keys(APPORTION_METHODS) as ApportionMethod[]).map((m) => [m, etiquetaMetodo(m, locale)]),
    ),
  };
}

// ── Las diferencias de la decisión 9 (casos que hoy no existen en ninguna BD) ────────────────────

const GENERAL_SIN_REGLA = "generales-sin-regla";
const FUERA_CON_REGLA = VARIANTES.filter((e) => e.id.endsWith("-con-regla")).map((e) => e.id);

/**
 * Lo que cambia y por qué, por elección y escenario. Hoy: el Congreso simulable siempre (aunque no
 * tenga regla ni resultados), las de fuera nunca (aunque tengan regla). Nuevo: decide el veredicto.
 */
function diferenciaEsperada(e: Eleccion, conResultados: boolean): "no_simulable" | "simulable" | "motivo" | null {
  const general = GENERALES.some((g) => g.id === e.id);
  if (e.id === GENERAL_SIN_REGLA) return "no_simulable"; // sin regla: no se simula
  if (general && !conResultados) return "no_simulable"; // sin resultados: nada que comprobar
  // Con regla: si reproduce, se simula; sin resultados, el motivo ya no es «sin regla».
  if (FUERA_CON_REGLA.includes(e.id)) return conResultados ? "simulable" : "motivo";
  return null;
}

beforeEach(() => {
  vaciarCatalogos();
  registrarCatalogo("en", EN);
});
afterAll(() => {
  vaciarCatalogoElectoral();
  vaciarCatalogos();
});

describe("lo de hoy = lo nuevo: cada elección", () => {
  for (const conResultados of [true, false]) {
    for (const e of TODAS) {
      it(`${e.id} (${conResultados ? "con" : "sin"} resultados por circunscripción)`, () => {
        registrarPara(e, conResultados);
        const esperada = diferenciaEsperada(e, conResultados);
        for (const locale of LOCALES) {
          const hoy = HOY[locale].elecciones[e.id]!;
          const nuevo = salidaDe(e, locale);
          if (esperada === null) {
            expect(nuevo, `${e.id} ${locale}`).toEqual(hoy);
            continue;
          }
          // Todo lo demás, igual; las capacidades (y la ficha «Dato», que nombra la elección que no
          // se simula) cambian como dice la decisión 9.
          const { capacidades, fichas, ...resto } = nuevo;
          const { capacidades: capHoy, fichas: fichasHoy, ...restoHoy } = hoy;
          expect(resto, `${e.id} ${locale}`).toEqual(restoHoy);
          const cap = capacidades as { simulable: boolean; motivo: string | null };
          expect(cap.simulable).toBe(esperada === "simulable");
          expect((capHoy as { simulable: boolean }).simulable).toBe(esperada === "no_simulable");
          if (esperada === "motivo") {
            expect(fichas).toEqual(fichasHoy);
            expect(cap.motivo).toBe(t("nucleo.eleccion.motivo.sinResultados", undefined, locale));
            expect({ ...cap, motivo: null }).toEqual({ ...(capHoy as object), motivo: null });
          } else if (esperada === "no_simulable") {
            expect(cap.motivo).toBe(
              e.id === GENERAL_SIN_REGLA
                ? t("nucleo.eleccion.motivo.sinReglaCamara", { sistema: etiquetaSistema(e.sistema, locale), camara: e.camara! }, locale)
                : t("nucleo.eleccion.motivo.sinResultados", undefined, locale),
            );
          } else {
            expect(fichas).not.toEqual(fichasHoy);
          }
        }
      });
    }
  }
});

describe("lo de hoy = lo nuevo: el selector, los sistemas y los métodos", () => {
  it("jurisdicciones en su orden, grupos por país (España primero), rótulos de sistema y método", () => {
    registrar([...GENERALES, ...SINTETICAS], true);
    for (const locale of LOCALES) {
      const hoy: Salida = { ...HOY[locale] };
      delete hoy.elecciones;
      expect(listasDe(locale), locale).toEqual(hoy);
    }
  });

  it("el inglés de la BD (`meta.traduccion`) es el del diccionario de antes: sin él, en español", () => {
    registrar([...GENERALES, ...SINTETICAS], true);
    vaciarCatalogos();
    expect(etiquetaCamara(SINTETICAS[0], "en")).toBe("Senado");
    registrarCatalogo("en", EN);
    expect(etiquetaCamara(SINTETICAS[0], "en")).toBe("Senate");
  });
});

describe("el veredicto de las 10 generales y el interruptor de lo de hoy", () => {
  it("las 10 reproducen por candidatura (0 diferencias), como anota `veredictos.tsv` de P4", () => {
    const anotados = veredictosAnotados();
    expect(anotados.map((a) => a.eleccion).sort()).toEqual(GENERALES.map((g) => g.id).sort());
    for (const a of anotados) {
      const v = veredictoDe(GENERALES.find((g) => g.id === a.eleccion)!, true);
      expect({ veredicto: v.veredicto, diferencias: String(v.diferencias), fijas: String(v.fijas) }).toEqual({
        veredicto: a.veredicto,
        diferencias: a.diferencias,
        fijas: a.fijas,
      });
    }
    registrar(GENERALES, true);
    for (const g of GENERALES) expect(capacidadesEleccion(g).simulable).toBe(true);
  });

  it("europeas y municipales: su regla reproduce, pero hoy se enseñan publicadas (`publicadoComoHoy`)", () => {
    const [, ep, mu] = SINTETICAS;
    for (const e of [ep!, mu!]) {
      expect(veredictoDe(e, true).veredicto).toBe("reproduce");
      registrarPara(e, true);
      expect(capacidadesEleccion(e)).toMatchObject({ simulable: false });
      // Con el interruptor apagado, decide el veredicto: se simularían.
      registrarPara(e, true, false);
      expect(capacidadesEleccion(e)).toMatchObject({ simulable: true, reparto: "simulado", pactos: true });
    }
  });

  it("el Senado no se simula nunca: su método (voto limitado) no tiene motor", () => {
    const se = SINTETICAS[0]!;
    expect(veredictoDe(se, true)).toMatchObject({ veredicto: "no_soportada", motivo: "metodo_no_implementado" });
    registrarPara(se, true, false);
    expect(capacidadesEleccion(se).simulable).toBe(false);
  });

  it("una jurisdicción es simulable si TODAS sus elecciones con resultados reproducen", () => {
    const r: VeredictoPeriodo = { veredicto: "reproduce", motivo: null, comparadas: 3, diferencias: 0, fijas: 0 };
    const sin: VeredictoPeriodo = { veredicto: "sin_resultados", motivo: null, comparadas: 0, diferencias: 0, fijas: 0 };
    const no: VeredictoPeriodo = { ...r, veredicto: "no_reproduce", diferencias: 1 };
    expect(capacidadesDeJurisdiccion([r, sin, r], false)).toEqual({ simulable: true, motivo: null });
    expect(capacidadesDeJurisdiccion([r, no], false)).toEqual({ simulable: false, motivo: "no_reproduce" });
    expect(capacidadesDeJurisdiccion([sin], false)).toEqual({ simulable: false, motivo: "sin_resultados" });
    expect(capacidadesDeJurisdiccion([r], true)).toEqual({ simulable: false, motivo: "como_hoy" });
  });
});

describe("sin el catálogo todavía", () => {
  it("las capacidades salen de la fila: las mismas que hoy en todas las elecciones con datos de hoy", () => {
    vaciarCatalogoElectoral();
    for (const e of [...GENERALES, ...SINTETICAS]) {
      expect(capacidadesEleccion(e).simulable, e.id).toBe((HOY.es.elecciones[e.id]!.capacidades as { simulable: boolean }).simulable);
    }
    expect(capacidadesEleccion(null).simulable).toBe(true);
  });
});
