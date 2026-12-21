import { describe, it, expect } from "vitest";
import {
  consultaAplicable,
  dominioDeMedida,
  idDominioActivo,
  pestanaVisible,
} from "@/lib/core/dominioActivo";
import {
  DATO_INICIAL,
  coherenciaDatoLente,
  esSinDato,
  lenteDelDato,
  metricaAlElegirLente,
  metricaCoropleta,
  metricaParaLente,
  pintaPorLente,
  vistaParaCartografia,
} from "@/lib/core/datoActivo";
import { crearCatalogo, type Lens } from "@/lib/core/medida";
import { MEDIDAS_NUCLEO } from "@/lib/core/medidasNucleo";
import { LENTES_NUCLEO } from "@/lib/core/lentesNucleo";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import { REGISTRO } from "@/lib/dominios/registro";
import { itemsDesdeGeom } from "@/lib/core/itemsDesdeGeom";
import { PRESET_DEFECTO, inspectorPresets } from "@/lib/core/inspectorFields";
import type { QueryMetric } from "@/lib/store/types";

// Regla única del dominio activo (fase 2, E5): el de la medida; sin medida, el de la lente; si
// no, ninguno. Sustituye al test del dominio binario de antes, que fijaba sus tres excepciones.

const RESULTADO: QueryMetric = { kind: "resultado" };
const PIB: QueryMetric = { kind: "indicador", codigo: "pib" };
const FORMULA: QueryMetric = { kind: "formula", formula: { id: "f", nombre: "f", raiz: { tipo: "dato", codigo: "pib" } } };
const PCT: QueryMetric = { kind: "pct_votos", sigla: "PP" };
const POLITICO: Lens = { kind: "politico" };
const GANADOR: Lens = { kind: "ganador" };
const GOBIERNO: Lens = { kind: "gobierno" };
const CONSULTA: Lens = { kind: "query", queryId: "q" };

describe("core/dominioActivo · de qué dominio es lo que se mira", () => {
  it("sin dato no hay dominio: es el aterrizaje (el mapa político)", () => {
    expect(esSinDato(DATO_INICIAL)).toBe(true);
    expect(idDominioActivo(DATO_INICIAL.metrica, POLITICO)).toBeNull();
    expect(idDominioActivo(null, CONSULTA)).toBeNull();
  });

  it("el resultado electoral es una medida explícita del dominio electoral", () => {
    expect(idDominioActivo(RESULTADO, GANADOR)).toBe("electoral");
    expect(idDominioActivo(RESULTADO, CONSULTA)).toBe("electoral");
    expect(pintaPorLente(RESULTADO)).toBe(true);
    expect(metricaCoropleta(RESULTADO)).toBeNull();
  });

  it("sin medida manda la lente: Gobierno es del dominio histórico; una lente rancia, de nadie", () => {
    expect(idDominioActivo(null, GOBIERNO)).toBe("historico");
    // La del ganador sin el resultado está rancia (un enlace viejo, un estado de antes): no
    // hace electoral un mapa sin dato.
    expect(idDominioActivo(null, GANADOR)).toBeNull();
  });

  it("con una medida manda la medida, sea cual sea la lente", () => {
    expect(idDominioActivo(PIB, GOBIERNO)).toBeNull();
    expect(idDominioActivo(FORMULA, GOBIERNO)).toBeNull();
    expect(idDominioActivo(PCT, GOBIERNO)).toBe("electoral");
    expect(idDominioActivo({ kind: "participacion" }, POLITICO)).toBe("electoral");
  });

  it("todo lo que sale de una elección es del dominio electoral, incluido lo que suena neutro", () => {
    // «Censo» o «Participación» parecen demografía, pero se miden en una elección concreta.
    const electorales: QueryMetric[] = [
      RESULTADO,
      { kind: "pct_votos", sigla: "PP" },
      { kind: "votos_abs", sigla: "PSOE" },
      { kind: "escanos", sigla: "VOX" },
      { kind: "coalicion_pct", siglas: ["PP", "VOX"] },
      { kind: "grupo_votos", siglas: ["PP"] },
      { kind: "grupo_pct", siglas: ["PP"] },
      { kind: "grupo_escanos", siglas: ["PP"] },
      { kind: "ganador_bloque", grupos: [] },
      { kind: "escanos_total" },
      { kind: "participacion" },
      { kind: "censo" },
      { kind: "votantes" },
      { kind: "validos" },
      { kind: "blancos" },
      { kind: "nulos" },
      { kind: "ganador" },
      { kind: "ganador_en", periodo: "generales-2019-11-10" },
      { kind: "delta_pct_votos", sigla: "PP", periodo: "generales-2019-11-10" },
      { kind: "delta_participacion", periodo: "generales-2019-11-10" },
      { kind: "flip_vs", periodo: "generales-2019-11-10" },
    ];
    for (const m of electorales) expect(dominioDeMedida(m), m.kind).toBe("electoral");
    expect(dominioDeMedida(PIB)).toBeNull();
    expect(dominioDeMedida(FORMULA)).toBeNull();
  });

  it("con el catálogo del núcleo solo (dominios apagados), nada tiene dominio", () => {
    const soloNucleo = crearCatalogo(MEDIDAS_NUCLEO, { lentes: LENTES_NUCLEO });
    expect(idDominioActivo(RESULTADO, GANADOR, soloNucleo)).toBeNull();
    expect(idDominioActivo(null, GOBIERNO, soloNucleo)).toBeNull();
    expect(idDominioActivo(PIB, POLITICO, soloNucleo)).toBeNull();
  });

  it("el registro devuelve el dominio entero, con lo que aporta (sus marcas de la cinta)", () => {
    expect(REGISTRO.dominioActivo(RESULTADO, GANADOR)?.id).toBe("electoral");
    expect(REGISTRO.dominioActivo(null, GOBIERNO)?.id).toBe("historico");
    expect(REGISTRO.dominioActivo(null, POLITICO)).toBeNull();
    // Fase 2, E16: no hay binario de la interfaz. Desde D10 la cinta pregunta al dominio por sus
    // marcas (`marcasTiempo`): el electoral las declara (y lleva el cursor mirando lo suyo); el
    // histórico, ninguna.
    expect(REGISTRO.dominioActivo(RESULTADO, GANADOR)?.marcasTiempo).toBeTypeOf("function");
    expect(REGISTRO.dominioActivo(null, GOBIERNO)?.marcasTiempo).toBeUndefined();
  });

  it("una consulta se evalúa si sus medidas son del núcleo o del dominio activo", () => {
    const renta: QueryMetric = { kind: "indicador", codigo: "renta" };
    expect(consultaAplicable([renta, { kind: "ganador" }], "electoral")).toBe(true);
    expect(consultaAplicable([renta, { kind: "ganador" }], null)).toBe(false);
    expect(consultaAplicable([renta, { kind: "ganador" }], "historico")).toBe(false);
    expect(consultaAplicable([renta], null)).toBe(true);
    expect(consultaAplicable([], null)).toBe(true);
    expect(consultaAplicable([{ kind: "inventada" } as unknown as QueryMetric], "electoral")).toBe(false);
  });
});

describe("core/datoActivo · el dato y la lente casan", () => {
  it("sin dato solo valen las lentes que no pintan medida; una electoral rancia cae al político", () => {
    expect(coherenciaDatoLente(null, POLITICO)).toBe(POLITICO);
    expect(coherenciaDatoLente(null, GOBIERNO)).toBe(GOBIERNO);
    expect(coherenciaDatoLente(null, CONSULTA)).toBe(CONSULTA);
    expect(coherenciaDatoLente(null, GANADOR)).toEqual(POLITICO);
    expect(coherenciaDatoLente(null, { kind: "podio", rank: 2 })).toEqual(POLITICO);
  });

  it("el resultado se pinta con una de sus lentes o con la consulta; si no, con el ganador", () => {
    expect(coherenciaDatoLente(RESULTADO, GANADOR)).toBe(GANADOR);
    const podio: Lens = { kind: "podio", rank: 2 };
    expect(coherenciaDatoLente(RESULTADO, podio)).toBe(podio);
    expect(coherenciaDatoLente(RESULTADO, CONSULTA)).toBe(CONSULTA);
    expect(coherenciaDatoLente(RESULTADO, POLITICO)).toEqual(GANADOR);
    expect(coherenciaDatoLente(RESULTADO, GOBIERNO)).toEqual(GANADOR);
  });

  it("con una coropleta la lente no pinta: se conserva si no codifica otra medida", () => {
    expect(coherenciaDatoLente(PIB, GOBIERNO)).toBe(GOBIERNO);
    expect(coherenciaDatoLente(PIB, CONSULTA)).toBe(CONSULTA);
    expect(coherenciaDatoLente(PIB, GANADOR)).toEqual(POLITICO);
    expect(coherenciaDatoLente(PCT, GANADOR)).toEqual(POLITICO);
  });

  it("la lente del dato: el ganador para el resultado, el político para lo demás", () => {
    expect(lenteDelDato(RESULTADO)).toEqual(GANADOR);
    expect(lenteDelDato(null)).toEqual(POLITICO);
    expect(lenteDelDato(PIB)).toEqual(POLITICO);
    expect(lenteDelDato(PCT)).toEqual(POLITICO);
  });

  it("elegir una lente: la del ganador pone el resultado; el político lo quita; la consulta no toca nada", () => {
    expect(metricaParaLente(GANADOR, null)).toEqual(RESULTADO);
    expect(metricaParaLente(GANADOR, PIB)).toEqual(RESULTADO);
    expect(metricaParaLente(GANADOR, RESULTADO)).toBe(RESULTADO);
    expect(metricaParaLente(POLITICO, RESULTADO)).toBeNull();
    expect(metricaParaLente(GOBIERNO, RESULTADO)).toBeNull();
    expect(metricaParaLente(POLITICO, PIB)).toBe(PIB);
    expect(metricaParaLente(CONSULTA, RESULTADO)).toBe(RESULTADO);
    expect(metricaParaLente(CONSULTA, null)).toBeNull();
    // De una lista (el Gestor, la ficha «Codificación»), una lente sin medida retira la coropleta.
    expect(metricaAlElegirLente(POLITICO, PIB)).toBeNull();
    expect(metricaAlElegirLente(GOBIERNO, PIB)).toBeNull();
    expect(metricaAlElegirLente(GANADOR, null)).toEqual(RESULTADO);
  });

  it("ninguna cartografía produce lo electoral sin una medida electoral que la admita (#51)", () => {
    const hist = FUENTE_FRONTERAS_HIST;
    expect(vistaParaCartografia(RESULTADO, GANADOR, hist)).toEqual({ metrica: null, lens: POLITICO });
    expect(vistaParaCartografia(RESULTADO, CONSULTA, hist)).toEqual({ metrica: null, lens: CONSULTA });
    expect(vistaParaCartografia(null, GANADOR, null)).toEqual({ metrica: null, lens: POLITICO });
    // En una moderna el resultado se queda, con su lente.
    const moderna = vistaParaCartografia(RESULTADO, GANADOR, "natural_earth");
    expect(moderna.metrica).toBe(RESULTADO);
    expect(moderna.lens).toBe(GANADOR);
    // Una medida electoral elegida a mano tampoco: ninguna cartografía histórica es electoral.
    expect(vistaParaCartografia(PCT, GANADOR, hist)).toEqual({ metrica: null, lens: POLITICO });
    expect(vistaParaCartografia({ kind: "participacion" }, POLITICO, "cliopatria").metrica).toBeNull();
    // Un indicador sí vale sobre fronteras históricas.
    expect(vistaParaCartografia(PIB, POLITICO, hist).metrica).toBe(PIB);
    // Gobierno vale con OpenHistoricalMap, no con una interpretación.
    expect(vistaParaCartografia(null, GOBIERNO, hist).lens).toBe(GOBIERNO);
    expect(vistaParaCartografia(null, GOBIERNO, "cliopatria").lens).toEqual(POLITICO);
  });
});

// El rail y las pestañas por dominio se prueban contra el registro de paneles
// (`components/__tests__/registroPaneles.test.tsx`, fase 2, E11).
describe("core/dominioActivo · pestaña visible", () => {
  it("la pestaña activa se conserva si sigue visible, y si no cae en la primera", () => {
    expect(pestanaVisible("reparto", ["inspector", "reparto"])).toBe("reparto");
    expect(pestanaVisible("reparto", ["inspector"])).toBe("inspector");
    expect(pestanaVisible(null, ["inspector"])).toBe("inspector");
    expect(pestanaVisible("reparto", [])).toBeNull();
  });
});

describe("core/dominioActivo · preset del Inspector por dominio", () => {
  // Ya no hay una tabla binaria (`PRESET_POR_DOMINIO`): cada dominio aporta la suya
  // (`Dominio.presetInspector`) y sin dominio rige la del núcleo (fase 2, E12).
  it("cada dominio que aporta selección apunta a un preset que existe; sin dominio, la del núcleo", () => {
    for (const d of REGISTRO.dominios) {
      if (d.presetInspector) expect(inspectorPresets().map((p) => p.id), d.id).toContain(d.presetInspector);
    }
    expect(REGISTRO.dominioActivo({ kind: "resultado" }, { kind: "ganador" })?.presetInspector).toBe("elecciones");
    expect(REGISTRO.dominioActivo(null, { kind: "gobierno" })?.presetInspector).toBeUndefined();
    expect(PRESET_DEFECTO).toBe("economia");
  });
});

describe("core/itemsDesdeGeom · identidad sin resultado electoral", () => {
  const features = [
    { type: "Feature" as const, id: "08", properties: { clave: "08", nombre: "Barcelona" }, geometry: null },
    { type: "Feature" as const, id: "28", properties: { clave: "28", nombre: "Madrid" }, geometry: null },
  ];

  it("conserva código y nombre, y no lleva nada electoral (ni vacío: es una fila neutra)", () => {
    // Sin esto, apagar `/api/results` dejaba el breadcrumb y la ficha «Ámbito» sin
    // saber cómo se llama ninguna ubicación.
    const items = itemsDesdeGeom(features as never);
    expect(items.map((i) => [i.clave, i.nombre])).toEqual([
      ["08", "Barcelona"],
      ["28", "Madrid"],
    ]);
    // Fase 2, E10: los productores de filas no fabrican el bloque electoral vacío.
    expect(items.map((i) => Object.keys(i).sort())).toEqual([
      ["clave", "id", "nombre"],
      ["clave", "id", "nombre"],
    ]);
  });

  it("sin geometría todavía, no inventa ubicaciones", () => {
    expect(itemsDesdeGeom(undefined)).toEqual([]);
  });
});
