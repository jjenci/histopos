// Las vistas (tarea 15): el modelo, las seis de fábrica, el saneado y la reconciliación
// con el catálogo. Núcleo puro; aplicar en el store está en `vistasSlice.test.ts`, y leer las de
// fábrica de su fichero de configuración, en `vistasSistema.test.ts` (fase 2, E20).

import { describe, expect, it } from "vitest";
import {
  clavesDeVista,
  esUuid,
  huecosDeItems,
  inspectorEfectivo,
  itemsDeInspector,
  paqueteDeEstado,
  reconciliarVista,
  sanearVista,
  vistaAWorkspaceVista,
  type EstadoParaVista,
  type VistaPaquete,
} from "@/lib/core/vistas";
import { vistaSistema, vistasSistema } from "@/lib/core/vistasSistema";
import {
  HUECOS,
  PRESET_DEFECTO,
  inspectorPresets,
  getPreset,
  itemKey,
  itemsDePreset,
} from "@/lib/core/inspectorFields";
import { catalogo as catalogoMedidas } from "@/lib/core/medida";
import { REGISTRO } from "@/lib/dominios/registro";
import { paramsAVista, vistaAParams, firmaPregunta, type EstadoVista } from "@/lib/vista/urlVista";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { sanearComparacion } from "@/lib/store/workspaceSchema";
import type { IndicadorDisponible } from "@/lib/types";

/** Los códigos que `/api/indicadores` sirvió con nivel «pais» el 2026-10-26 y que usan las vistas. */
const CODIGOS_A_NIVEL_PAIS = [
  "acceso_electricidad", "conflictos_activos", "co2", "consumo_electricidad", "crecimiento_pib_real",
  "democracia_liberal_vdem", "deuda_publica_bruta", "esperanza_vida", "fecundidad", "gasto_militar_est",
  "gasto_militar_pib_est", "idh", "inflacion", "indice_innovacion_global", "indice_percepcion_corrupcion",
  "migrantes_internacionales", "muertes_combate", "pib", "poblacion", "saldo_fiscal", "tasa_paro_oit",
];

/** Un catálogo mínimo: cada código con la expresión que haga falta. */
const catalogo = (codigos: readonly string[]): IndicadorDisponible[] =>
  codigos.map(
    (codigo) =>
      ({
        codigo,
        nombre: codigo,
        unidad: null,
        variantes: [],
        expresiones: [],
        fuentes: [{ sourceId: `${codigo}_2026`, dataset: codigo, nombre: codigo, niveles: ["pais"] }],
      }) as unknown as IndicadorDisponible,
  );

describe("las seis vistas por defecto", () => {
  it("son seis, con id y nombre únicos", () => {
    expect(vistasSistema().map((v) => v.id)).toEqual(["politica", "militar", "economica", "demografia", "otros", "general"]);
    expect(new Set(vistasSistema().map((v) => v.nombre)).size).toBe(6);
  });

  it("cada una apunta a un preset del Inspector que existe, hecho para vistas", () => {
    for (const v of vistasSistema()) {
      expect("presetId" in v.inspector).toBe(true);
      const id = (v.inspector as { presetId: string }).presetId;
      expect(inspectorPresets().some((p) => p.id === id), id).toBe(true);
      expect(getPreset(id).deVista, id).toBe(true);
    }
    // Y la de partida no es de vista: el selector la sigue ofreciendo. (La de cada dominio, en su
    // dominio: «Elecciones», en `inspectorElectoral.test.tsx`.)
    expect(getPreset(PRESET_DEFECTO).deVista).toBeUndefined();
  });

  it("sanear una vista de fábrica no la cambia (idempotente)", () => {
    for (const v of vistasSistema()) {
      const una = sanearVista(v);
      expect(una, v.id).toEqual(v);
      expect(sanearVista(una), v.id).toEqual(una);
    }
  });

  it("todas parten del mundo por países, en el año actual y con el Inspector abierto", () => {
    for (const v of vistasSistema()) {
      expect([v.nivel, v.drillPath, v.fuenteFronteras, v.asOf, v.representacion, v.comparacion, v.panel]).toEqual([
        "pais", [], null, null, "areas", null, "inspector",
      ]);
    }
  });

  it("Política es el aterrizaje: sin dato, lente política, n=pais", () => {
    const v = vistaSistema("politica")!;
    expect(v.dato).toEqual(DATO_INICIAL);
    expect(v.lens).toEqual({ kind: "politico" });
    const ws = vistaAWorkspaceVista(v).dato;
    expect(ws).toEqual(DATO_INICIAL);
    const e: EstadoVista = {
      eleccionId: "generales-2023-07-23", nivel: v.nivel, lens: v.lens, dato: v.dato, autocompletar: true,
      drillPath: v.drillPath, expandidas: [], colapsadas: [], modoLibre: false, fuenteFronteras: v.fuenteFronteras,
      asOf: v.asOf, representacion: v.representacion, fronterasVisibles: true, comparacion: sanearComparacion(v.comparacion),
      selectedCodigo: null,
    };
    expect(vistaAParams(e).toString()).toBe("n=pais");
  });

  it("la pregunta de cada vista viaja en una URL y vuelve igual (el enlace no pierde nada)", () => {
    for (const v of vistasSistema()) {
      const ws = vistaAWorkspaceVista(v);
      const e: EstadoVista = {
        eleccionId: "generales-2023-07-23", nivel: v.nivel, lens: v.lens, dato: v.dato, autocompletar: true,
        drillPath: v.drillPath, expandidas: [], colapsadas: [], modoLibre: false, fuenteFronteras: v.fuenteFronteras,
        asOf: v.asOf, representacion: v.representacion, fronterasVisibles: true, comparacion: sanearComparacion(v.comparacion),
        selectedCodigo: null,
      };
      const params = vistaAParams(e);
      const leida = paramsAVista(params).vista;
      expect(leida.dato?.metrica, v.id).toEqual(ws.dato?.metrica);
      expect(leida.nivel, v.id).toBe("pais");
      expect(firmaPregunta(vistaAParams({ ...e, dato: leida.dato! })), v.id).toBe(firmaPregunta(params));
    }
  });

  it("los datos del mapa y los campos del Inspector existen a nivel país en el catálogo medido", () => {
    for (const v of vistasSistema()) {
      const m = v.dato.metrica;
      if (m && m.kind === "indicador") expect(CODIGOS_A_NIVEL_PAIS, `${v.id}: mapa`).toContain(m.codigo);
      for (const it of itemsDeInspector(v.inspector)) {
        if (it.tipo === "campo" && it.metrica.kind === "indicador") {
          expect(CODIGOS_A_NIVEL_PAIS, `${v.id}: ${it.metrica.codigo}`).toContain(it.metrica.codigo);
        }
      }
    }
  });

  it("ningún preset de vista repite un ítem", () => {
    for (const v of vistasSistema()) {
      const claves = clavesDeVista(v);
      expect(new Set(claves).size, `${v.id}: ${claves.join(", ")}`).toBe(claves.length);
    }
  });

  it("los huecos son los de su preset y están declarados donde la doc dice", () => {
    const huecosDe = (id: string) => vistaSistema(id)!.huecos;
    expect(huecosDe("politica")).toEqual(["regimen_politico"]);
    expect(huecosDe("militar")).toEqual(["efectivos", "armamento"]);
    expect(huecosDe("demografia")).toEqual(["religion", "lengua"]);
    expect(huecosDe("economica")).toEqual([]);
    expect(huecosDe("otros")).toEqual([]);
    expect(huecosDe("general")).toEqual([]);
    for (const v of vistasSistema()) {
      expect(v.huecos).toEqual(huecosDeItems(itemsDeInspector(v.inspector)));
      for (const h of v.huecos) expect(HUECOS[h].motivo.length).toBeGreaterThan(0);
    }
  });

  it("Política enseña gobierno (con el partido del gobernante), última elección y calidad democrática", () => {
    const claves = clavesDeVista(vistaSistema("politica")!);
    expect(claves).toEqual([
      "rel:gobierno",
      "rel:ultima_eleccion",
      "campo:indicador:democracia_liberal_vdem:{}::",
      "campo:indicador:indice_percepcion_corrupcion:{}::",
      "hueco:regimen_politico",
    ]);
  });

  it("la tabla de campos de la doc coincide con los presets", () => {
    // Misma tabla que `docs/ux-workbench.md` («Vistas»): si se cambia un preset hay que
    // cambiar la doc, y este test es quien lo recuerda.
    const campos = (id: string) =>
      itemsDePreset(id)
        .filter((it) => it.tipo === "campo")
        .map((it) => (it.tipo === "campo" && it.metrica.kind === "indicador" ? it.metrica.codigo : ""));
    expect(campos("politica")).toEqual(["democracia_liberal_vdem", "indice_percepcion_corrupcion"]);
    expect(campos("militar")).toEqual(["gasto_militar_est", "gasto_militar_pib_est", "muertes_combate", "conflictos_activos"]);
    expect(campos("economica")).toEqual([
      "pib", "pib", "crecimiento_pib_real", "deuda_publica_bruta", "saldo_fiscal", "inflacion", "tasa_paro_oit",
    ]);
    expect(campos("demografia")).toEqual([
      "poblacion", "poblacion", "poblacion", "poblacion", "poblacion", "esperanza_vida", "fecundidad",
      "migrantes_internacionales", "idh",
    ]);
    expect(campos("otros")).toEqual([
      "co2", "acceso_electricidad", "consumo_electricidad", "indice_innovacion_global", "indice_percepcion_corrupcion",
    ]);
    expect(campos("general")).toEqual(["poblacion", "pib", "idh", "esperanza_vida"]);
  });

  it("el preset del dominio sigue derivándose del dato: ningún dominio aporta uno de vista", () => {
    // Cuál aporta cada dominio lo fija su dominio (`inspectorElectoral.test.tsx`).
    const deDominios = REGISTRO.dominios.map((d) => catalogoMedidas().presetInspector(d.id));
    expect(deDominios.some((id) => id !== null)).toBe(true);
    for (const id of deDominios) if (id) expect(getPreset(id).deVista, id).toBeUndefined();
  });
});

describe("sanearVista: vistas rotas", () => {
  it("lo que no es un objeto no se aplica", () => {
    for (const x of [null, undefined, 3, "politica", [], true]) expect(sanearVista(x)).toBeNull();
  });

  it("un objeto vacío se queda en una vista usable (General, por países, política)", () => {
    const v = sanearVista({})!;
    expect(v).toMatchObject({
      nombre: "Vista", dato: DATO_INICIAL, lens: { kind: "politico" }, nivel: "pais", drillPath: [],
      fuenteFronteras: null, asOf: null, representacion: "areas", comparacion: null, panel: "inspector",
      inspector: { presetId: "general" },
    });
  });

  it("lente, kind, nivel, año, representación, panel y disposición inválidos caen a su defecto", () => {
    const v = sanearVista({
      lens: { kind: "inventada" },
      dato: { metrica: { kind: "inventada" } },
      // Un nivel sin forma de clave (`esClaveNivel`).
      nivel: "planeta tierra",
      asOf: "ayer",
      representacion: "hologramas",
      panel: "holograma",
      wbVista: "pantalla-completa",
      fuenteFronteras: 7,
    })!;
    expect(v.lens).toEqual({ kind: "politico" });
    expect(v.dato.metrica).toBeNull();
    expect([v.nivel, v.asOf, v.representacion, v.panel, v.wbVista, v.fuenteFronteras]).toEqual([
      "pais", null, "areas", "inspector", undefined, null,
    ]);
  });

  it("de un nivel se mira la forma: qué niveles hay lo dice la jerarquía cargada, no el build", () => {
    // Fase 3, C2a: `Nivel` es una clave de dato. Una profundidad servida o un nivel que la BD
    // añada se guardan y se leen sin tocar código; lo que no tiene forma de clave cae al defecto.
    expect(sanearVista({ nivel: "1" })!.nivel).toBe("1");
    expect(sanearVista({ nivel: "-2" })!.nivel).toBe("-2");
    expect(sanearVista({ nivel: "comarca" })!.nivel).toBe("comarca");
    for (const nivel of ["", "Comarca", "1.5", "pais:ESP", 7, null]) {
      expect(sanearVista({ nivel })!.nivel, String(nivel)).toBe("pais");
    }
  });

  it("un drillPath con un eslabón malo se tira entero", () => {
    expect(sanearVista({ drillPath: [{ nivel: "pais", codigo: "ESP" }, { nivel: "ccaa" }] })!.drillPath).toEqual([]);
    expect(sanearVista({ drillPath: [{ nivel: "pais", codigo: "ESP" }] })!.drillPath).toEqual([{ nivel: "pais", codigo: "ESP" }]);
    expect(sanearVista({ drillPath: "pais:ESP" })!.drillPath).toEqual([]);
  });

  it("un preset inexistente cae a General; unos items sin ninguno válido, también", () => {
    expect(sanearVista({ inspector: { presetId: "no-existe" } })!.inspector).toEqual({ presetId: "general" });
    expect(sanearVista({ inspector: { items: [{ tipo: "campo", metrica: { kind: "inventada" } }, 5] } })!.inspector).toEqual({
      presetId: "general",
    });
    expect(sanearVista({ inspector: 4 })!.inspector).toEqual({ presetId: "general" });
  });

  it("unos items propios se conservan; los inválidos y los repetidos, no", () => {
    const v = sanearVista({
      inspector: {
        items: [
          { tipo: "campo", metrica: { kind: "indicador", codigo: "poblacion" } },
          { tipo: "campo", metrica: { kind: "indicador", codigo: "poblacion" } },
          { tipo: "hueco", id: "religion" },
          { tipo: "hueco", id: "no-existe" },
          { tipo: "relacion", relacion: "gobierno" },
          { tipo: "relacion", relacion: "inventada" },
        ],
      },
    })!;
    expect((v.inspector as { items: unknown[] }).items.map((it) => itemKey(it as never))).toEqual([
      "campo:indicador:poblacion:{}::", "hueco:religion", "rel:gobierno",
    ]);
    expect(v.huecos).toEqual(["religion"]);
  });

  it("una comparación contra una simulación se descarta (no viaja en la vista)", () => {
    expect(sanearVista({ comparacion: { b: { versionId: "sim-1" }, modo: "delta" } })!.comparacion).toBeNull();
    expect(sanearVista({ comparacion: { b: { periodo: "2020" }, modo: "delta" } })!.comparacion?.b).toEqual({ periodo: "2020" });
  });

  it("el nombre se recorta y uno vacío pasa a «Vista»", () => {
    expect(sanearVista({ nombre: "   " })!.nombre).toBe("Vista");
    expect(sanearVista({ nombre: "x".repeat(500) })!.nombre).toHaveLength(200);
  });
});

describe("paqueteDeEstado: guardar la vista actual", () => {
  const estado = (o: Partial<EstadoParaVista> = {}): EstadoParaVista => ({
    dato: DATO_INICIAL, lens: { kind: "politico" }, nivel: "pais", drillPath: [], fuenteFronteras: null, asOf: null,
    representacion: "areas", comparacion: null, eleccionId: "generales-2023-07-23",
    vuelta: 1, tier: 1, fronterasVisibles: true, autocompletar: true,
    inspectorPresetId: "elecciones", inspectorPresetManual: false, inspectorItems: itemsDePreset("elecciones"),
    wbPanelTab: "inspector", wbVista: "dividida", ...o,
  });

  it("recuerda el Inspector que se VE, no el que quedó guardado: sigue al dominio si nadie lo fijó", () => {
    const poblacion = { ...DATO_INICIAL, metrica: { kind: "indicador" as const, codigo: "poblacion" } };
    // Guardado «Elecciones», pero el dato es un indicador y nadie lo fijó: se ve «economia».
    expect(inspectorEfectivo(estado({ dato: poblacion }))).toEqual({ presetId: "economia" });
    // Fijado a mano: manda el fijado.
    expect(inspectorEfectivo(estado({ dato: poblacion, inspectorPresetManual: true }))).toEqual({ presetId: "elecciones" });
  });

  it("una selección editada se guarda como lista propia", () => {
    const items = [...itemsDePreset("economia"), { tipo: "hueco" as const, id: "religion" as const }];
    const p = paqueteDeEstado(
      estado({ inspectorPresetId: "economia", inspectorPresetManual: true, inspectorItems: items }),
      { id: "u", nombre: "Mi vista" },
    );
    expect(p.inspector).toEqual({ items });
    expect(p.huecos).toEqual(["religion"]);
    expect(p).toMatchObject({ id: "u", nombre: "Mi vista", panel: "inspector", wbVista: "dividida", eleccionId: "generales-2023-07-23" });
  });

  it("lo guardado se sanea igual que lo leído (ida y vuelta)", () => {
    const p = paqueteDeEstado(estado(), { id: "u", nombre: "Mi vista" });
    expect(sanearVista(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it("guarda la vuelta, el tier, las fronteras visibles y el autocompletado", () => {
    const p = paqueteDeEstado(
      estado({ eleccionId: "fr-presidentielle-2022", vuelta: 2, tier: 2, fronterasVisibles: false, autocompletar: false }),
      { id: "u", nombre: "FR 2.ª vuelta" },
    );
    const leida = sanearVista(JSON.parse(JSON.stringify(p)))!;
    expect(leida).toMatchObject({ vuelta: 2, tier: 2, fronterasVisibles: false, autocompletar: false });
    expect(vistaAWorkspaceVista(leida)).toMatchObject({ vuelta: 2, tier: 2, fronterasVisibles: false, autocompletar: false });
  });

  it("una vista guardada sin ellos abre en la 1.ª vuelta, con fronteras y sin tocar el autocompletado", () => {
    const vieja = sanearVista({ id: "u", nombre: "antigua", eleccionId: "fr-presidentielle-2022" })!;
    expect(vieja).toMatchObject({ vuelta: 1, tier: 1, fronterasVisibles: true });
    expect(vieja.autocompletar).toBeUndefined();
    const ws = vistaAWorkspaceVista(vieja);
    expect(ws).toMatchObject({ vuelta: 1, tier: 1, fronterasVisibles: true });
    expect("autocompletar" in ws).toBe(false);
  });

  it("la comparación contra una simulación no se guarda", () => {
    const cmp = { eje: "escenario", b: { versionId: "sim-1" }, modo: "delta" } as never;
    expect(paqueteDeEstado(estado({ comparacion: cmp }), { id: "u", nombre: "x" }).comparacion).toBeNull();
  });
});

describe("reconciliarVista: contra el catálogo", () => {
  const militar = vistaSistema("militar")!;

  it("con todo en el catálogo no cambia nada", () => {
    const r = reconciliarVista(militar, catalogo(CODIGOS_A_NIVEL_PAIS));
    expect(r.avisos).toEqual([]);
    expect(r.paquete).toBe(militar);
  });

  it("un indicador del mapa que ya no existe devuelve el mapa al escenario electoral y avisa", () => {
    const r = reconciliarVista(militar, catalogo(CODIGOS_A_NIVEL_PAIS.filter((c) => c !== "gasto_militar_est")));
    expect(r.paquete.dato).toEqual(DATO_INICIAL);
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]).toMatch(/gasto_militar_est/);
  });

  it("una expresión que el indicador ya no publica vuelve a la automática", () => {
    const eco = vistaSistema("economica")!;
    const cat = catalogo(CODIGOS_A_NIVEL_PAIS).map((i) =>
      i.codigo === "pib"
        ? ({ ...i, expresiones: [{ clave: "{}", label: "", dimensiones: { normalizacion: "total" }, unidad: null, niveles: [] }] } as IndicadorDisponible)
        : i,
    );
    const r = reconciliarVista(eco, cat);
    expect(r.paquete.dato.dimensiones).toBeNull();
    expect(r.avisos.join(" ")).toMatch(/expresión/);
  });

  it("una edición fijada o una fuente que ya no existe vuelven a la vigente", () => {
    const fijada: VistaPaquete = {
      ...militar,
      dato: { ...militar.dato, vintage: { modo: "fijado", sourceId: "viejo_1999" }, dataset: "fantasma" },
    };
    const r = reconciliarVista(fijada, catalogo(CODIGOS_A_NIVEL_PAIS));
    expect(r.paquete.dato.vintage).toEqual({ modo: "vigente" });
    expect(r.paquete.dato.dataset).toBeNull();
    expect(r.avisos).toHaveLength(2);
  });

  it("una fuente adicional que ya no existe se quita; las demás se quedan", () => {
    const cat = catalogo(CODIGOS_A_NIVEL_PAIS);
    const conExtra: VistaPaquete = {
      ...militar,
      dato: { ...militar.dato, fuentesExtra: [{ dataset: "gasto_militar_est" }, { dataset: "fantasma" }] },
    };
    const r = reconciliarVista(conExtra, cat);
    expect(r.paquete.dato.fuentesExtra).toEqual([{ dataset: "gasto_militar_est" }]);
  });

  it("los campos de una lista propia cuyo indicador ya no existe se quitan; los huecos y relaciones, no", () => {
    const propia: VistaPaquete = {
      ...militar,
      inspector: {
        items: [
          { tipo: "campo", metrica: { kind: "indicador", codigo: "poblacion" } },
          { tipo: "campo", metrica: { kind: "indicador", codigo: "ya_no_existe" } },
          { tipo: "hueco", id: "lengua" },
          { tipo: "relacion", relacion: "gobierno" },
        ],
      },
    };
    const r = reconciliarVista(propia, catalogo(["poblacion", "gasto_militar_est"]));
    expect(r.avisos).toHaveLength(1);
    expect((r.paquete.inspector as { items: unknown[] }).items).toHaveLength(3);
    expect(r.paquete.huecos).toEqual(["lengua"]);
  });
});

describe("esUuid", () => {
  it("distingue un uuid de un slug", () => {
    expect(esUuid("3f0c5a52-4f6c-4c1e-9c43-0d2f6f6b1a11")).toBe(true);
    expect(esUuid("politica")).toBe(false);
    expect(esUuid("")).toBe(false);
  });
});
