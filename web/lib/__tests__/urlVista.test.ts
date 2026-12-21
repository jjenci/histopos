import { describe, it, expect } from "vitest";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import { createViewSlice } from "@/lib/store/viewSlice";
import { eleccionPorDefecto } from "@/lib/store/tiempo";

/** La elección por defecto: ya no es un literal (fase 5, P8a1); la de la BD del PC, la última del Congreso. */
const ELECCION_DEFAULT = eleccionPorDefecto();
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { createContextoSlice } from "@/lib/store/contextoSlice";
import { createSelectionSlice } from "@/lib/store/selectionSlice";
import { createFusionSlice } from "@/lib/store/fusionSlice";
import { createQuerySlice } from "@/lib/store/querySlice";
import { createClassificationSlice } from "@/lib/store/classificationSlice";
import { createVersionsSlice } from "@/lib/store/versionsSlice";
import { createWorkspaceSlice } from "@/lib/store/workspaceSlice";
import { createInspectorSlice } from "@/lib/store/inspectorSlice";
import type { AppState, Nivel, QueryMetric } from "@/lib/store/types";
import { SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import { ejeDe, nuevaComparacion, type Comparison } from "@/lib/core/compare";
import { bDeEleccion } from "@/lib/dominios/electoral/comparacion";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { clavesDeNivel } from "@/lib/core/clave";
import { CLAVES_CARGADAS, JERARQUIA_COMPUESTA, NIVELES_CARGADOS, RESPUESTA_JERARQUIA } from "./_nivelesCargados";
import {
  APLICAR_ENLACE,
  P,
  confirmarNivel,
  expresableEnUrl,
  firmaPregunta,
  firmaPreguntaDe,
  hayPregunta,
  hayVista,
  lenteATexto,
  metricaATexto,
  parcheDeEnlace,
  paramsAVista,
  textoALente,
  textoAMetrica,
  vistaAParams,
  type EstadoVista,
  ambitoATexto,
} from "@/lib/vista/urlVista";

/** Store mínimo con los slices que componen la vista (mismo patrón que workspace.test.ts). */
function makeStore() {
  let state = {} as AppState;
  const set = (partial: unknown) => {
    const next =
      typeof partial === "function"
        ? (partial as (s: AppState) => Partial<AppState>)(state)
        : partial;
    state = { ...state, ...(next as Partial<AppState>) };
  };
  const get = () => state;
  state = {
    ...state,
    ...createViewSlice(set as never, get as never, {} as never),
    ...createTiempoSlice(set as never, get as never, {} as never),
    ...createContextoSlice(set as never, get as never, {} as never),
    ...createSelectionSlice(set as never, get as never, {} as never),
    ...createFusionSlice(set as never, get as never, {} as never),
    ...createQuerySlice(set as never, get as never, {} as never),
    ...createClassificationSlice(set as never, get as never, {} as never),
    ...createVersionsSlice(set as never, get as never, {} as never),
    ...createWorkspaceSlice(set as never, get as never, {} as never),
    ...createInspectorSlice(set as never, get as never, {} as never),
  } as AppState;
  return { get, set: (p: Partial<AppState>) => set(p) };
}

const estadoDe = (s: AppState): EstadoVista => ({
  eleccionId: s.eleccionId,
  nivel: s.nivel,
  lens: s.lens,
  dato: s.dato,
  autocompletar: s.autocompletar,
  drillPath: s.drillPath,
  expandidas: s.expandidas,
  colapsadas: s.colapsadas,
  modoLibre: s.modoLibre,
  fuenteFronteras: s.fuenteFronteras,
  asOf: s.asOf,
  representacion: s.representacion,
  fronterasVisibles: s.fronterasVisibles,
  comparacion: s.comparacion,
  selectedCodigo: s.selectedCodigo ?? null,
});

/** Escribe la URL y la vuelve a leer pasando por texto, como haría un navegador. */
const idaYVuelta = (e: EstadoVista) => paramsAVista(new URLSearchParams(vistaAParams(e).toString()));

/**
 * Abre un enlace como la aplicación: `useVistaUrl` lo lee y lo aplica (`aplicarWorkspace` con
 * `APLICAR_ENLACE`, más `parcheDeEnlace`) y, cuando llega la jerarquía, `ConfirmarNivel` confirma
 * su nivel contra las claves que ella nombra (por defecto, las de la foto de `/api/hierarchy`).
 */
function abrirEnlace(query: string, conocidos: ReadonlySet<string> = CLAVES_CARGADAS): AppState {
  const s = makeStore();
  const leida = paramsAVista(new URLSearchParams(query));
  s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista }, APLICAR_ENLACE);
  s.set(parcheDeEnlace(leida, true));
  s.set(confirmarNivel(s.get(), conocidos));
  return s.get();
}

describe("urlVista: la URL es una proyección de la vista del workspace", () => {
  it("ida y vuelta de una vista no trivial, pasando por texto", () => {
    const s = makeStore();
    s.get().setDato({
      metrica: { kind: "indicador", codigo: "paro_registrado" },
      variante: { Sexo: "Total" },
      dimensiones: null,
      periodo: "2024",
      dataset: "sepe_paro",
    });
    s.set({
      eleccionId: "generales-2019-11-10",
      nivel: "municipio",
      // Con un indicador la lente no pinta; la que no codifica otra medida se conserva.
      lens: { kind: "gobierno" },
      autocompletar: false,
      drillPath: [
        { nivel: "ccaa", codigo: "09" },
        { nivel: "provincia", codigo: "08" },
      ],
      expandidas: ["08", "17"],
      colapsadas: ["01"],
      modoLibre: true,
      selectedCodigo: "08019",
      comparacion: { eje: "tiempo", b: { periodo: "2019" }, modo: "delta" },
    });

    const leida = idaYVuelta(estadoDe(s.get()));
    expect(leida.vista.comparacion).toEqual({ eje: "tiempo", b: { periodo: "2019" }, modo: "delta" });

    expect(leida.vista.eleccionId).toBe("generales-2019-11-10");
    expect(leida.vista.nivel).toBe("municipio");
    expect(leida.vista.lens).toEqual({ kind: "gobierno" });
    expect(leida.vista.autocompletar).toBe(false);
    expect(leida.vista.drillPath).toEqual([
      { nivel: "ccaa", codigo: "09" },
      { nivel: "provincia", codigo: "08" },
    ]);
    expect(leida.vista.expandidas).toEqual(["08", "17"]);
    expect(leida.vista.colapsadas).toEqual(["01"]);
    expect(leida.vista.modoLibre).toBe(true);
    expect(leida.selectedCodigo).toBe("08019");
    expect(leida.vista.dato).toEqual({
      metrica: { kind: "indicador", codigo: "paro_registrado" },
      variante: { Sexo: "Total" },
      dimensiones: null,
      periodo: "2024",
      dataset: "sepe_paro",
      vintage: { modo: "vigente" },
    });
  });

  it("lo que sale de la URL se puede aplicar con aplicarWorkspace y reproduce la vista", () => {
    const emisor = makeStore();
    emisor.get().setDato({ metrica: { kind: "indicador", codigo: "renta_media" }, periodo: "2022" });
    emisor.set({ nivel: "ccaa", lens: { kind: "gobierno" }, selectedCodigo: "09" });

    const leida = idaYVuelta(estadoDe(emisor.get()));

    // El receptor: otro store, con su propio estado previo distinto.
    const receptor = makeStore();
    receptor.get().setDato({ metrica: { kind: "indicador", codigo: "poblacion" } });
    receptor.set({ nivel: "provincia", lens: { kind: "ganador" } });

    receptor.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista });
    receptor.set({ selectedCodigo: leida.selectedCodigo });

    expect(receptor.get().nivel).toBe("ccaa");
    expect(receptor.get().lens).toEqual({ kind: "gobierno" });
    expect(receptor.get().dato.metrica).toEqual({ kind: "indicador", codigo: "renta_media" });
    expect(receptor.get().dato.periodo).toBe("2022");
    expect(receptor.get().selectedCodigo).toBe("09");
  });

  it("la vista por defecto de la URL no la ensucia", () => {
    const s = makeStore();
    s.set({ nivel: "provincia" });
    expect(vistaAParams(estadoDe(s.get()).valueOf() as EstadoVista).toString()).toBe("");
  });

  it("el aterrizaje (países, sin dato, mapa político) se escribe y vuelve tal cual", () => {
    const s = makeStore();
    expect(s.get().nivel).toBe("pais");
    expect(s.get().dato.metrica).toBeNull();
    expect(s.get().lens).toEqual({ kind: "politico" });
    const params = vistaAParams(estadoDe(s.get()));
    expect(params.toString()).toBe("n=pais");
    const leida = paramsAVista(params).vista;
    expect(leida.nivel).toBe("pais");
    expect(leida.dato?.metrica).toBeNull();
    expect(leida.lens).toEqual({ kind: "politico" });
  });

  it("el resultado electoral es `d=resultado`, y su lente por defecto, el ganador", () => {
    const s = makeStore();
    s.get().setDato({ metrica: { kind: "resultado" } });
    s.set({ nivel: "provincia" });
    expect(s.get().lens).toEqual({ kind: "ganador" });
    expect(vistaAParams(estadoDe(s.get())).toString()).toBe("d=resultado");
    s.get().setLens({ kind: "podio", rank: 2 });
    const params = vistaAParams(estadoDe(s.get()));
    expect(params.toString()).toBe("d=resultado&l=podio%3A2");
    const leida = paramsAVista(params).vista;
    expect(leida.dato?.metrica).toEqual({ kind: "resultado" });
    expect(leida.lens).toEqual({ kind: "podio", rank: 2 });
  });

  it("un enlace sin `n=` es por provincias; sin `l=`, con la lente de su dato", () => {
    // El nivel por defecto de un enlace sigue congelado en provincias.
    expect(paramsAVista(new URLSearchParams("d=censo")).vista.nivel).toBe("provincia");
    expect(paramsAVista(new URLSearchParams("d=censo")).vista.lens).toEqual({ kind: "politico" });
    expect(paramsAVista(new URLSearchParams("d=resultado")).vista.lens).toEqual({ kind: "ganador" });
    expect(paramsAVista(new URLSearchParams("")).vista.lens).toEqual({ kind: "politico" });
  });

  it("sin dato no hay lente electoral: un `l=ganador` sin `d=` (rancio) es el mapa político", () => {
    const leida = paramsAVista(new URLSearchParams("l=ganador")).vista;
    expect(leida.dato?.metrica).toBeNull();
    expect(leida.lens).toEqual({ kind: "politico" });
  });

  it("un enlace lleva la pregunta ENTERA: lo ausente vuelve al defecto, no a lo del receptor", () => {
    // URL que solo fija el nivel. No dice nada del dato → el dato es el inicial,
    // aunque el receptor tuviera otro guardado en localStorage.
    const leida = paramsAVista(new URLSearchParams("n=ccaa"));
    expect(leida.vista.nivel).toBe("ccaa");
    expect(leida.vista.dato).toEqual(DATO_INICIAL);
    expect(leida.vista.eleccionId).toBe(ELECCION_DEFAULT);
    expect(leida.vista.lens).toEqual({ kind: "politico" });
    expect(leida.vista.autocompletar).toBe(true);
    expect(leida.vista.drillPath).toEqual([]);
  });

  it("un enlace a un nivel de división del mundo se restaura con su camino de ámbito", () => {
    const leida = paramsAVista(
      new URLSearchParams(`n=adm3&a=${encodeURIComponent("pais:FRA/adm1:ADM:493/adm2:ADM:7001")}`),
    );
    expect(leida.vista.nivel).toBe("adm3");
    // El código de una división lleva `:` dentro; sólo el PRIMER separador parte el paso.
    expect(leida.vista.drillPath).toEqual([
      { nivel: "pais", codigo: "FRA" },
      { nivel: "adm1", codigo: "ADM:493" },
      { nivel: "adm2", codigo: "ADM:7001" },
    ]);
    // Y vuelve a escribirse igual.
    expect(ambitoATexto(leida.vista.drillPath ?? [])).toBe("pais:FRA/adm1:ADM:493/adm2:ADM:7001");
    // Un nivel que no existe no se cuela: la jerarquía cargada no lo nombra y, al confirmarlo,
    // la vista cae al nivel por defecto (ver «`n=` contra la jerarquía cargada»).
    expect(abrirEnlace("n=adm6").nivel).toBe("provincia");
  });

  it("hayVista distingue una URL con vista de una URL vacía", () => {
    expect(hayVista(new URLSearchParams(""))).toBe(false);
    expect(hayVista(new URLSearchParams("utm_source=x"))).toBe(false);
    expect(hayVista(new URLSearchParams("n=ccaa"))).toBe(true);
    expect(hayVista(new URLSearchParams("e=abc"))).toBe(true);
  });

  it("la edición fijada del dato viaja; la vigente no ocupa sitio", () => {
    const s = makeStore();
    s.get().setDato({
      metrica: { kind: "indicador", codigo: "pib" },
      vintage: { modo: "fijado", sourceId: "imf_weo_2026_04" },
    });
    const params = vistaAParams(estadoDe(s.get()));
    expect(params.get(P.vintage)).toBe("imf_weo_2026_04");
    expect(paramsAVista(params).vista.dato?.vintage).toEqual({
      modo: "fijado",
      sourceId: "imf_weo_2026_04",
    });

    s.get().setDato({ vintage: { modo: "vigente" } });
    expect(vistaAParams(estadoDe(s.get())).has(P.vintage)).toBe(false);
  });
});

describe("urlVista: `n=` contra la jerarquía cargada (NIV-02, fase 3 C2a)", () => {
  it.each(NIVELES_CARGADOS)("n=%s, que la jerarquía cargada nombra, abre por ese nivel", (nivel) => {
    // Con un ámbito que baste a cualquier nivel (las secciones piden provincia o municipio).
    const st = abrirEnlace(`n=${nivel}&a=provincia:28`);
    expect(st.nivel).toBe(nivel);
    expect(st.nivelPorConfirmar).toBeNull();
  });

  it("la vista de la raíz como una sola unidad (`nacion`) también vale, sin ser un nivel", () => {
    // La pone la jerarquía de `/api/ubicaciones` como `raiz.nivelComoUnidad` (fase 3, C9b; antes, el
    // nivel de la raíz en `/api/hierarchy`): un enlace `n=nacion` (España como una sola unidad) se
    // abría y se sigue abriendo.
    expect(RESPUESTA_JERARQUIA.raiz?.nivelComoUnidad).toBe("nacion");
    expect(JERARQUIA_COMPUESTA.level("nacion")).toBeNull();
    expect(abrirEnlace("n=nacion").nivel).toBe("nacion");
  });

  it("un nivel que la BD añade se abre sin tocar código: lo nombra la jerarquía, no una lista", () => {
    // La jerarquía de `/api/ubicaciones` con un nivel más, y una profundidad servida (la clave que
    // traerán los niveles migrados).
    const conComarca = clavesDeNivel(
      { niveles: [...RESPUESTA_JERARQUIA.niveles, { key: "comarca" }, { key: "1" }] },
      JERARQUIA_COMPUESTA,
    )!;
    expect(abrirEnlace("n=comarca", conComarca).nivel).toBe("comarca");
    expect(abrirEnlace("n=1", conComarca).nivel).toBe("1");
    // Con la jerarquía de hoy, no: es un nivel que no existe.
    expect(abrirEnlace("n=comarca").nivel).toBe("provincia");
    // Y se escribe y se lee como cualquier otro.
    expect(idaYVuelta({ ...estadoDe(makeStore().get()), nivel: "comarca" }).vista.nivel).toBe("comarca");
  });

  it("uno inventado se rechaza igual que antes: el enlace acaba como uno sin `n=`", () => {
    for (const inventado of ["planeta", "adm6", "barrio"]) {
      const con = abrirEnlace(`n=${inventado}&sel=08&ex=08`);
      const sin = abrirEnlace("sel=08&ex=08");
      expect(con.nivel, inventado).toBe("provincia");
      // La selección se repuso con el nivel del enlace: se corrige con él.
      expect(con.seleccion, inventado).toEqual({ nivel: "provincia", codigo: "08" });
      expect([con.nivel, con.seleccion, con.selectedCodigo, con.drillPath, con.expandidas]).toEqual([
        sin.nivel, sin.seleccion, sin.selectedCodigo, sin.drillPath, sin.expandidas,
      ]);
      expect(con.nivelPorConfirmar).toBeNull();
    }
  });

  it("al leerlo solo se mira la forma: uno con forma de clave espera a la jerarquía, uno sin ella cae ya", () => {
    // Antes de que llegue la jerarquía no se sabe qué niveles hay.
    expect(paramsAVista(new URLSearchParams("n=planeta")).vista.nivel).toBe("planeta");
    for (const q of ["n=Planeta", "n=pais:ESP", "n=1.5", "n=", "n=a%20b"]) {
      expect(paramsAVista(new URLSearchParams(q)).vista.nivel, q).toBe("provincia");
    }
    // Las secciones sin ámbito ya no se corrigen al leer: qué ámbito las acota lo decide el tope del
    // servidor (fase 3, C8; las de toda España, por padres), no una lista de ámbitos mínimos.
    expect(paramsAVista(new URLSearchParams("n=seccion")).vista.nivel).toBe("seccion");
  });

  it("el enlace deja su nivel por confirmar, y si no existe, el de un enlace sin `n=`; confirmarlo lo suelta", () => {
    const s = makeStore();
    const leida = paramsAVista(new URLSearchParams("n=ccaa"));
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista }, APLICAR_ENLACE);
    s.set(parcheDeEnlace(leida, true));
    expect(s.get().nivelPorConfirmar).toEqual({ nivel: "ccaa", siNoExiste: "provincia" });
    expect(confirmarNivel(s.get(), CLAVES_CARGADAS)).toEqual({ nivelPorConfirmar: null });
  });

  it("si la carga de la jerarquía falla, lo pendiente se resuelve como un nivel que no existe", () => {
    // `ConfirmarNivel` confirma contra ninguna clave: sin esto `n=planeta` se quedaba para siempre.
    expect(abrirEnlace("n=planeta", new Set()).nivel).toBe("provincia");
    expect(abrirEnlace("n=planeta&sel=08", new Set()).seleccion).toEqual({ nivel: "provincia", codigo: "08" });
  });

  it("secciones por la clave de una ubicación (`a=id:N`, C7): se esperan a resolverla y se confirman con cualquier ámbito (C8)", () => {
    const s = makeStore();
    const leida = paramsAVista(new URLSearchParams("n=seccion&a=id:283955"));
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista }, APLICAR_ENLACE);
    s.set(parcheDeEnlace(leida, true));
    // Aún sin saber de qué nivel es el paso, no se baja a municipios (antes: municipios DEL municipio).
    expect(s.get().nivel).toBe("seccion");
    // `ResolverAmbitoEnlace` lo resuelve a un municipio: le basta.
    s.set({ drillPath: [{ nivel: "municipio", codigo: "id:283955" }] });
    expect(confirmarNivel(s.get(), CLAVES_CARGADAS)).toEqual({ nivelPorConfirmar: null });
    // Resuelto a una comunidad, también: sus secciones caben (el tope del servidor, fase 3, C8; antes,
    // por municipios).
    s.set({ drillPath: [{ nivel: "ccaa", codigo: "id:283077" }] });
    expect(confirmarNivel(s.get(), CLAVES_CARGADAS)).toEqual({ nivelPorConfirmar: null });
  });

  it("si la vista ya no está en el nivel del enlace, confirmar no toca nada", () => {
    const s = makeStore();
    const leida = paramsAVista(new URLSearchParams("n=planeta"));
    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista }, APLICAR_ENLACE);
    s.set(parcheDeEnlace(leida, true));
    // Otra cosa (un escenario, una navegación) puso otro nivel antes de que llegara la jerarquía.
    s.set({ nivel: "ccaa" });
    expect(confirmarNivel(s.get(), CLAVES_CARGADAS)).toEqual({ nivelPorConfirmar: null });
  });
});

describe("urlVista: varias fuentes para el dato (`fs`)", () => {
  const conExtras = () => {
    const s = makeStore();
    s.get().setDato({
      metrica: { kind: "indicador", codigo: "poblacion" },
      dataset: "eurostat",
      vintage: { modo: "fijado", sourceId: "eurostat_2025" },
      fuentesExtra: [{ dataset: "ine" }, { dataset: null, sourceId: "weo_2025_10" }],
    });
    return s;
  };

  it("ida y vuelta de las extras; `ds`/`fx` siguen llevando la primaria", () => {
    const params = vistaAParams(estadoDe(conExtras().get()));
    expect(params.get(P.dataset)).toBe("eurostat");
    expect(params.get(P.vintage)).toBe("eurostat_2025");
    expect(params.get(P.fuentes)).toBe("d:ine,v:weo_2025_10");
    const dato = paramsAVista(new URLSearchParams(params.toString())).vista.dato;
    expect(dato?.dataset).toBe("eurostat");
    expect(dato?.fuentesExtra).toEqual([{ dataset: "ine" }, { dataset: null, sourceId: "weo_2025_10" }]);
  });

  it("es pregunta: dos enlaces que solo difieren en `fs` son vistas distintas", () => {
    expect(hayPregunta(new URLSearchParams("fs=d:ine"))).toBe(true);
  });

  it("sin extras no se escribe `fs` y la URL es la de siempre", () => {
    const s = conExtras();
    s.get().setDato({ fuentesExtra: [] });
    const params = vistaAParams(estadoDe(s.get()));
    expect(params.has(P.fuentes)).toBe(false);
    expect(params.toString()).toBe("d=ind%3Apoblacion&ds=eurostat&fx=eurostat_2025&n=pais");
  });

  it("`fs` sin primaria explícita, repetida o basura no se conserva", () => {
    expect(paramsAVista(new URLSearchParams("d=ind:poblacion&fs=d:ine")).vista.dato).not.toHaveProperty("fuentesExtra");
    const leida = paramsAVista(new URLSearchParams("d=ind:poblacion&ds=ine&fs=d:ine,x:y,d:,d:eurostat,d:eurostat"));
    expect(leida.vista.dato?.fuentesExtra).toEqual([{ dataset: "eurostat" }]);
  });
});

describe("urlVista: métricas", () => {
  it("cada familia de métrica va y vuelve", () => {
    const casos = [
      { kind: "indicador", codigo: "paro" },
      { kind: "pct_votos", sigla: "PSOE" },
      { kind: "votos_abs", sigla: "PP" },
      { kind: "escanos", sigla: "SUMAR" },
      { kind: "grupo_pct", siglas: ["PSOE", "SUMAR"] },
      { kind: "coalicion_pct", siglas: ["PP", "VOX"] },
      { kind: "participacion" },
      { kind: "censo" },
      { kind: "ganador" },
      { kind: "ganador_en", periodo: "generales-2019-11-10" },
      { kind: "flip_vs", periodo: "generales-2016-06-26" },
      { kind: "delta_pct_votos", sigla: "PSOE", periodo: "generales-2019-11-10" },
    ] satisfies QueryMetric[];

    for (const m of casos) {
      const txt = metricaATexto(m);
      expect(txt, `${m.kind} debería ser expresable`).not.toBeNull();
      expect(textoAMetrica(txt as string), `${m.kind} no vuelve igual`).toEqual(m);
    }
  });

  it("el escenario electoral se representa con la AUSENCIA del parámetro", () => {
    expect(metricaATexto(null)).toBeNull();
    const s = makeStore();
    expect(vistaAParams(estadoDe(s.get())).has(P.dato)).toBe(false);
  });

  it("ganador_bloque no cabe en una URL: lleva los grupos y sus colores dentro", () => {
    expect(
      metricaATexto({
        kind: "ganador_bloque",
        grupos: [{ label: "Izquierda", color: "#c00", siglas: ["PSOE"] }],
      }),
    ).toBeNull();
  });

  it("una sigla con separador se declara no expresable en vez de dar una URL ambigua", () => {
    expect(metricaATexto({ kind: "pct_votos", sigla: "A,B" })).toBeNull();
    expect(metricaATexto({ kind: "pct_votos", sigla: "A:B" })).toBeNull();
  });

  it("un texto que no se reconoce cae al escenario electoral, no deja la vista a medias", () => {
    expect(textoAMetrica("inventado:xxx")).toBeUndefined();
    expect(paramsAVista(new URLSearchParams("d=inventado:xxx")).vista.dato?.metrica).toBeNull();
  });
});

describe("urlVista: lentes", () => {
  it("las lentes cerradas van y vuelven", () => {
    for (const l of [
      { kind: "ganador" },
      { kind: "ganador-gradual" },
      { kind: "participacion" },
      { kind: "politico" },
      { kind: "gobierno" },
      { kind: "podio", rank: 3 },
    ] as const) {
      const txt = lenteATexto(l);
      expect(txt).not.toBeNull();
      expect(textoALente(txt as string)).toEqual(l);
    }
  });

  it("la lente `query` apunta a una consulta local: no viaja", () => {
    expect(lenteATexto({ kind: "query", queryId: "q1" })).toBeNull();
  });

  it("un podio con rank inválido no se acepta", () => {
    expect(textoALente("podio:9")).toBeUndefined();
  });

  it("el mapa político viaja en `l=` y es expresable en la URL", () => {
    expect(lenteATexto({ kind: "politico" })).toBe("politico");
    expect(paramsAVista(new URLSearchParams("n=pais&l=politico")).vista.lens).toEqual({ kind: "politico" });
    const s = makeStore().get();
    expect(
      expresableEnUrl({ dato: s.dato, lens: { kind: "politico" }, selectionGroups: [], fusiones: [], reasignaciones: [], activeVersionId: "real", activeGlobalVersionId: null, comparacion: null }).ok,
    ).toBe(true);
  });

  it("la lente gobierno viaja en `l=gobierno` y vuelve igual", () => {
    expect(lenteATexto({ kind: "gobierno" })).toBe("gobierno");
    expect(paramsAVista(new URLSearchParams("n=ccaa&l=gobierno")).vista.lens).toEqual({ kind: "gobierno" });
  });

  it("una lente que no existe cae a la de defecto (la del dato)", () => {
    expect(paramsAVista(new URLSearchParams("l=basura")).vista.lens).toEqual({ kind: "politico" });
    expect(paramsAVista(new URLSearchParams("d=resultado&l=basura")).vista.lens).toEqual({ kind: "ganador" });
  });
});

describe("urlVista: qué se puede compartir con una URL corta", () => {
  const base = {
    dato: DATO_INICIAL,
    lens: { kind: "ganador" } as const,
    selectionGroups: [],
    fusiones: [],
    reasignaciones: [],
    activeVersionId: "real",
    activeGlobalVersionId: null,
  };

  it("una vista sencilla sí", () => {
    expect(expresableEnUrl(base)).toEqual({ ok: true, motivos: [] });
  });

  it("los grupos, las fusiones y la simulación obligan a compartir por escenario", () => {
    expect(expresableEnUrl({ ...base, selectionGroups: [{}] }).ok).toBe(false);
    expect(expresableEnUrl({ ...base, fusiones: [{}] }).ok).toBe(false);
    expect(expresableEnUrl({ ...base, reasignaciones: [{}] }).ok).toBe(false);
    expect(expresableEnUrl({ ...base, activeVersionId: "sim-1" }).ok).toBe(false);
    expect(expresableEnUrl({ ...base, activeGlobalVersionId: "g-1" }).ok).toBe(false);
  });

  it("las reasignaciones dan su propio motivo", () => {
    expect(expresableEnUrl({ ...base, reasignaciones: [{}] }).motivos).toEqual([
      "hay ubicaciones reasignadas en el escenario",
    ]);
  });

  it("dice TODOS los motivos, no solo el primero", () => {
    const r = expresableEnUrl({ ...base, selectionGroups: [{}], fusiones: [{}] });
    expect(r.motivos).toHaveLength(2);
  });
});

describe("urlVista: referencia a un escenario guardado", () => {
  it("lee id y versión", () => {
    const r = paramsAVista(new URLSearchParams("e=11111111-2222-3333-4444-555555555555&v=3"));
    expect(r.escenario).toEqual({ id: "11111111-2222-3333-4444-555555555555", version: 3 });
  });

  it("sin versión, se entiende «la actual»", () => {
    expect(paramsAVista(new URLSearchParams("e=abc")).escenario).toEqual({ id: "abc" });
  });

  it("una versión que no es un entero se ignora en vez de romper el enlace", () => {
    expect(paramsAVista(new URLSearchParams("e=abc&v=tres")).escenario).toEqual({ id: "abc" });
  });
});

describe("urlVista: precedencia entre el enlace y el localStorage", () => {
  it("un enlace corto suspende las fusiones y las opciones de dibujo del receptor", () => {
    // Van persistidas en `datamaps-layout` Y cambian lo que pinta el mapa: si no se
    // apartaran, dos personas verían mapas distintos desde el mismo enlace.
    const parche = parcheDeEnlace({ selectedCodigo: "08", vista: { nivel: "provincia" } }, true);
    expect(parche.fusiones).toEqual([]);
    // Las reasignaciones (y las virtuales de las que cuelgan) se apartan igual.
    expect(parche.reasignaciones).toEqual([]);
    expect(parche.virtuales).toEqual([]);
    expect(parche.gruposVisibles).toBe(true);
    expect(parche.gruposEstilo).toBe("relleno");
    expect(parche.fusionesVisibles).toBe(true);
    expect(parche.selectedCodigo).toBe("08");
  });

  it("un enlace a un escenario NO las pisa: vienen dentro de su payload", () => {
    const parche = parcheDeEnlace({ selectedCodigo: null, vista: {} }, false);
    expect(parche).not.toHaveProperty("fusiones");
    expect(parche).not.toHaveProperty("reasignaciones");
    expect(parche).not.toHaveProperty("virtuales");
    expect(parche).not.toHaveProperty("gruposVisibles");
    expect(parche.selectedCodigo).toBeNull();
  });

  it("el enlace repone la selección, que aplicarWorkspace anula a propósito", () => {
    const s = makeStore();
    s.set({ selectedCodigo: "28" });
    const leida = paramsAVista(new URLSearchParams("n=provincia&sel=08019"));

    s.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista });
    expect(s.get().selectedCodigo).toBeNull(); // aplicarWorkspace la borra…

    s.set(parcheDeEnlace(leida, true));
    expect(s.get().selectedCodigo).toBe("08019"); // …y el parche del enlace la repone.
  });

  it("la pestaña de análisis solo la gobierna el enlace si trae `panel`", () => {
    expect(paramsAVista(new URLSearchParams("n=ccaa")).panel).toBeNull();
    expect(paramsAVista(new URLSearchParams("n=ccaa&panel=scatter")).panel).toBe("scatter");
    // Un panel que no existe no abre nada en vez de romper el enlace.
    expect(paramsAVista(new URLSearchParams("panel=inventado")).panel).toBeNull();
  });
});

describe("urlVista: un enlace a un escenario no borra la pregunta del escenario", () => {
  it("`?e=` pelado NO formula pregunta: la pone el escenario", () => {
    expect(hayPregunta(new URLSearchParams("e=abc&v=1"))).toBe(false);
    // `sel` y `panel` son dónde se mira, no qué se mide: tampoco son pregunta.
    expect(hayPregunta(new URLSearchParams("e=abc&v=1&sel=08&panel=tabla"))).toBe(false);
  });

  it("un enlace corto SÍ formula pregunta", () => {
    for (const q of ["d=ind:paro", "n=ccaa", "el=generales-2019-11-10", "l=participacion", "t=2024"])
      expect(hayPregunta(new URLSearchParams(q)), q).toBe(true);
  });

  it("un `?e=` que además fija el dato sí sobrescribe al escenario", () => {
    expect(hayPregunta(new URLSearchParams("e=abc&v=2&d=ind:paro"))).toBe(true);
  });
});

describe("urlVista: la fuente de las fronteras viaja en el enlace", () => {
  it("una fuente elegida se escribe y se vuelve a leer", () => {
    const s = makeStore();
    s.set({ nivel: "pais", fuenteFronteras: "natural_earth" });

    const params = vistaAParams(estadoDe(s.get()));
    expect(params.get("fr")).toBe("natural_earth");
    expect(idaYVuelta(estadoDe(s.get())).vista.fuenteFronteras).toBe("natural_earth");
  });

  it("sin elección no ocupa sitio en la URL, y al leerla vuelve a `null`", () => {
    const s = makeStore();
    s.set({ nivel: "pais" });
    expect(vistaAParams(estadoDe(s.get())).has("fr")).toBe(false);
    expect(paramsAVista(new URLSearchParams("n=pais")).vista.fuenteFronteras).toBeNull();
  });

  it("es PREGUNTA, no mueble: cambia qué territorios dibuja el mapa", () => {
    expect(hayPregunta(new URLSearchParams("fr=natural_earth"))).toBe(true);
  });

  it("un enlace sin `fr` devuelve al receptor a la fuente por defecto", () => {
    // La regla de lectura del módulo: lo ausente vuelve al defecto, nunca «conserva
    // lo tuyo». Si no, dos personas verían fronteras distintas desde el mismo enlace.
    const receptor = makeStore();
    receptor.set({ nivel: "pais", fuenteFronteras: "natural_earth" });
    const leida = paramsAVista(new URLSearchParams("n=pais"));
    receptor.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista });
    expect(receptor.get().fuenteFronteras).toBeNull();
  });
});

describe("urlVista: el eje de comparación viaja en el enlace", () => {
  const base = () => estadoDe(makeStore().get());

  it.each<[string, Comparison["b"]]>([
    ["t:generales-2019-11-10", bDeEleccion({ eleccionId: "generales-2019-11-10" })],
    ["p:2015", { periodo: "2015" }],
    ["esc:sim-1", { versionId: "sim-1" }],
    ["u:ccaa:09", { ambito: { nivel: "ccaa", codigo: "09" } }],
    ["f:d:ine", { fuente: { dataset: "ine" } }],
    ["f:v:imf_weo_2025_10", { fuente: { dataset: null, sourceId: "imf_weo_2025_10" } }],
  ])("ida y vuelta de cmp=%s", (txt, b) => {
    const params = vistaAParams({ ...base(), comparacion: { eje: ejeDe(b), b, modo: "lado_a_lado" } });
    expect(params.get(P.comparacion)).toBe(txt);
    expect(params.has(P.comparacionModo)).toBe(false); // el modo por defecto no ocupa sitio
    const leida = paramsAVista(new URLSearchParams(params.toString()));
    expect(leida.vista.comparacion).toEqual({ eje: ejeDe(b), b, modo: "lado_a_lado" });
  });

  it("un modo distinto del de defecto viaja aparte", () => {
    const params = vistaAParams({ ...base(), comparacion: nuevaComparacion({ periodo: "2015" }, "ratio") });
    expect(params.get(P.comparacionModo)).toBe("ratio");
    expect(paramsAVista(params).vista.comparacion?.modo).toBe("ratio");
  });

  it("ausente → null; y es PREGUNTA (hayPregunta la reconoce)", () => {
    expect(paramsAVista(new URLSearchParams("")).vista.comparacion).toBeNull();
    expect(hayPregunta(new URLSearchParams("cmp=p:2015"))).toBe(true);
  });

  it.each(["x:1", "sinsep", "u:ccaa", "u:ccaa:", "t:", "p"])(
    "un cmp malformado (%s) cae a null en vez de romper la vista",
    (txt) => {
      const leida = paramsAVista(new URLSearchParams({ cmp: txt }));
      expect(leida.vista.comparacion).toBeNull();
      expect(leida.vista.nivel).toBe("provincia");
    },
  );

  it("un modo que no existe cae al de defecto", () => {
    expect(paramsAVista(new URLSearchParams("cmp=p:2015&cmm=magia")).vista.comparacion?.modo).toBe("lado_a_lado");
  });

  it("una simulación como B no cabe en la URL corta, y se dice junto a los demás motivos", () => {
    const s = makeStore().get();
    const r = expresableEnUrl({
      dato: s.dato,
      lens: s.lens,
      selectionGroups: [],
      fusiones: [],
      reasignaciones: [],
      activeVersionId: "sim-1",
      activeGlobalVersionId: null,
      comparacion: nuevaComparacion({ versionId: "sim-1" }),
    });
    expect(r.ok).toBe(false);
    expect(r.motivos).toEqual(["hay una simulación activa", "la comparación es contra una simulación"]);
    // Una B temporal sí es expresable.
    expect(
      expresableEnUrl({ dato: s.dato, lens: s.lens, selectionGroups: [], fusiones: [], reasignaciones: [], activeVersionId: "real", activeGlobalVersionId: null, comparacion: nuevaComparacion({ periodo: "2015" }) }).ok,
    ).toBe(true);
  });

  it("lo leído se aplica con el schema actual y reproduce la comparación; un schema viejo la deja a null", () => {
    const receptor = makeStore();
    receptor.set({ comparacion: nuevaComparacion({ periodo: "1999" }) });
    const leida = paramsAVista(new URLSearchParams("cmp=t:generales-2019-11-10"));
    receptor.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista });
    expect(receptor.get().comparacion).toEqual(nuevaComparacion(bDeEleccion({ eleccionId: "generales-2019-11-10" })));

    // Un escenario sin comparación: cargarlo quita la que hubiera.
    receptor.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "ccaa" } });
    expect(receptor.get().comparacion).toBeNull();
  });
});

// ── El año del mapa histórico en el enlace (`as=`) ────────────────────────────

describe("urlVista: el año del mapa viaja en el enlace", () => {
  const base = (): EstadoVista => ({
    eleccionId: "generales-2023-07-23",
    nivel: "pais" as Nivel,
    lens: { kind: "ganador" },
    dato: DATO_INICIAL,
    autocompletar: true,
    drillPath: [],
    expandidas: [],
    colapsadas: [],
    modoLibre: false,
    fuenteFronteras: FUENTE_FRONTERAS_HIST,
    asOf: null,
    representacion: "areas",
    fronterasVisibles: true,
    comparacion: null,
    selectedCodigo: null,
  });

  it("ida y vuelta de `as=1700-01-01`", () => {
    const leida = idaYVuelta({ ...base(), asOf: "1700-01-01" });
    expect(leida.vista.asOf).toBe("1700-01-01");
  });

  it("ida y vuelta de un año suelto", () => {
    expect(idaYVuelta({ ...base(), asOf: "1700" }).vista.asOf).toBe("1700");
  });

  it("`as` ausente significa el mapa de hoy, no «conserva el tuyo»", () => {
    expect(idaYVuelta(base()).vista.asOf).toBeNull();
    expect(paramsAVista(new URLSearchParams("n=pais")).vista.asOf).toBeNull();
  });

  it("`as` malformado vuelve a null sin tumbar el resto del enlace", () => {
    const leida = paramsAVista(new URLSearchParams("n=pais&fr=openhistoricalmap&as=ayer"));
    expect(leida.vista.asOf).toBeNull();
    expect(leida.vista.fuenteFronteras).toBe(FUENTE_FRONTERAS_HIST);
    expect(leida.vista.nivel).toBe("pais");
  });

  it("ida y vuelta de `sel=entidad:id:12` con `fr` y `as`: los dos puntos no se pierden", () => {
    const e = { ...base(), asOf: "-0044-03-15", selectedCodigo: "entidad:id:12" };
    const params = vistaAParams(e);
    expect(params.get(P.seleccion)).toBe("entidad:id:12");
    expect(params.get(P.fronteras)).toBe(FUENTE_FRONTERAS_HIST);
    const leida = idaYVuelta(e);
    expect(leida.selectedCodigo).toBe("entidad:id:12");
    expect(leida.vista.fuenteFronteras).toBe(FUENTE_FRONTERAS_HIST);
    expect(leida.vista.asOf).toBe("-0044-03-15");
    expect(leida.vista.nivel).toBe("pais");
  });

  it("una comparación contra un código con dos puntos sobrevive a la URL", () => {
    const b = { ambito: { nivel: "pais", codigo: "entidad:id:12" } };
    const e = { ...base(), comparacion: { eje: ejeDe(b), b, modo: "delta" as const } };
    const params = vistaAParams(e);
    expect(params.get(P.comparacion)).toBe("u:pais:entidad:id:12");
    expect(idaYVuelta(e).vista.comparacion).toEqual({ eje: ejeDe(b), b, modo: "delta" });
  });

  it("una comparación cuyo NIVEL lleva separador sigue sin ser expresable", () => {
    const b = { ambito: { nivel: "pa:is", codigo: "ESP" } };
    const params = vistaAParams({ ...base(), comparacion: { eje: ejeDe(b), b, modo: "delta" } });
    expect(params.has(P.comparacion)).toBe(false);
  });

  it("`as` a solas ya formula una pregunta (el enlace lleva la vista entera)", () => {
    expect(hayPregunta(new URLSearchParams("as=1700"))).toBe(true);
  });

  it("el año viaja aunque la fuente no sea la histórica", () => {
    // Quien comparó 1700 con CGAZ vuelve a 1700 al abrir su enlace, sin reescribirlo.
    const leida = idaYVuelta({ ...base(), fuenteFronteras: "geoboundaries_cgaz", asOf: "1700" });
    expect(leida.vista.asOf).toBe("1700");
  });
});

describe("urlVista: los enlaces compartidos antes de la fusión del PIB", () => {
  it("`?d=ind:pib_ppp` sigue pintando el mapa, ya como `pib` + expresión", () => {
    // Los enlaces compartidos no se pueden enumerar, así que no se rompe ninguno:
    // se traducen para siempre.
    const v = paramsAVista(new URLSearchParams("d=ind%3Apib_ppp&t=2019"));
    expect(v.vista.dato!.metrica).toEqual({ kind: "indicador", codigo: "pib" });
    expect(v.vista.dato!.dimensiones).toEqual({
      normalizacion: "total",
      conversion: "ppa",
      precios: "corrientes",
      moneda: "int$",
    });
    expect(v.vista.dato!.periodo).toBe("2019");
  });

  it("la expresión del parámetro manda sobre la que traiga el alias", () => {
    const v = paramsAVista(
      new URLSearchParams(`d=ind%3Apib_ppp&dm=${encodeURIComponent('{"normalizacion":"per_capita"}')}`),
    );
    expect(v.vista.dato!.dimensiones).toEqual({ normalizacion: "per_capita" });
  });

  it("ida y vuelta de una expresión elegida a mano", () => {
    const s = makeStore();
    s.get().setDato({
      metrica: { kind: "indicador", codigo: "pib" },
      variante: null,
      dimensiones: { moneda: "int$", normalizacion: "per_capita" },
      periodo: "2019",
      dataset: null,
    });
    expect(idaYVuelta(estadoDe(s.get())).vista.dato!.dimensiones).toEqual({
      moneda: "int$",
      normalizacion: "per_capita",
    });
  });
});

// ── Mapa por asentamientos (schema 12) ───────────────────────────────────────

describe("urlVista: la representación por puntos viaja en el enlace", () => {
  it("por áreas no escribe nada: el enlace de siempre sigue siendo el mismo", () => {
    const s = makeStore();
    expect(vistaAParams(estadoDe(s.get())).has(P.representacion)).toBe(false);
    expect(vistaAParams(estadoDe(s.get())).has(P.fronterasVisibles)).toBe(false);
  });

  it("ida y vuelta de `rp=puntos`, con y sin fronteras", () => {
    const s = makeStore();
    s.set({ representacion: "puntos" });
    const conFronteras = idaYVuelta(estadoDe(s.get()));
    expect(conFronteras.vista.representacion).toBe("puntos");
    expect(conFronteras.vista.fronterasVisibles).toBe(true);
    s.set({ fronterasVisibles: false });
    const p = vistaAParams(estadoDe(s.get()));
    expect(p.get(P.fronterasVisibles)).toBe("0");
    expect(idaYVuelta(estadoDe(s.get())).vista.fronterasVisibles).toBe(false);
  });

  it("las fronteras apagadas no se escriben por áreas, donde no significan nada", () => {
    const s = makeStore();
    s.set({ representacion: "areas", fronterasVisibles: false });
    expect(vistaAParams(estadoDe(s.get())).has(P.fronterasVisibles)).toBe(false);
  });

  it("un `rp` desconocido dibuja por áreas en vez de romper el enlace", () => {
    expect(paramsAVista(new URLSearchParams("rp=hexagonos")).vista.representacion).toBe("areas");
  });

  it("aplicar un enlace por áreas quita los puntos que hubiera en pantalla", () => {
    const receptor = makeStore();
    receptor.set({ representacion: "puntos", fronterasVisibles: false });
    receptor.get().aplicarWorkspace({
      schema: SCHEMA_WORKSPACE,
      vista: paramsAVista(new URLSearchParams("n=provincia")).vista,
    });
    expect(receptor.get().representacion).toBe("areas");
    expect(receptor.get().fronterasVisibles).toBe(true);
  });
});

describe("urlVista: la B de otra fuente", () => {
  it.each(["f:", "f:d:", "f:x:ine", "f:dine", "f:v:a:b", "zz:ine"])("una B basura (%s) no se acepta", (txt) => {
    expect(paramsAVista(new URLSearchParams(`cmp=${txt}`)).vista.comparacion).toBeNull();
  });

  it("una edición fijada con separador dentro no es expresable (no da una URL ambigua)", () => {
    const s = makeStore();
    const params = vistaAParams({
      ...estadoDe(s.get()),
      comparacion: nuevaComparacion({ fuente: { dataset: null, sourceId: "a:b" } }),
    });
    expect(params.has(P.comparacion)).toBe(false);
  });
});

describe("urlVista: ?vista= (tarea 15)", () => {
  it("es un parámetro de vista pero NO es la pregunta: un enlace solo con vista= se abre como enlace", () => {
    const p = new URLSearchParams("vista=politica");
    expect(hayVista(p)).toBe(true);
    expect(hayPregunta(p)).toBe(false);
    // Con una pregunta propia manda la pregunta.
    expect(hayPregunta(new URLSearchParams("vista=politica&n=pais"))).toBe(true);
  });

  it("no cuenta en la firma de la pregunta: la misma pregunta con y sin vista= es la misma", () => {
    expect(firmaPregunta(new URLSearchParams("n=pais&l=politico&vista=politica"))).toBe(
      firmaPregunta(new URLSearchParams("n=pais&l=politico")),
    );
    expect(P.vista).toBe("vista");
  });

  it("paramsAVista ignora vista=: no la confunde con un escenario ni con la pregunta", () => {
    const sin = paramsAVista(new URLSearchParams("n=pais&l=politico"));
    const con = paramsAVista(new URLSearchParams("n=pais&l=politico&vista=politica"));
    expect(con).toEqual(sin);
  });

  it("las URLs sin vista= son idénticas a las de siempre", () => {
    const e: EstadoVista = {
      eleccionId: ELECCION_DEFAULT, nivel: "pais", lens: { kind: "politico" }, dato: DATO_INICIAL, autocompletar: true,
      drillPath: [], expandidas: [], colapsadas: [], modoLibre: false, fuenteFronteras: null, asOf: null,
      representacion: "areas", fronterasVisibles: true, comparacion: null, selectedCodigo: null,
    };
    expect(vistaAParams(e).toString()).toBe("n=pais");
    expect(vistaAParams(e).has("vista")).toBe(false);
  });

  it("firmaPreguntaDe no mira la ubicación abierta ni el panel", () => {
    const e: EstadoVista = {
      eleccionId: ELECCION_DEFAULT, nivel: "pais", lens: { kind: "politico" }, dato: DATO_INICIAL, autocompletar: true,
      drillPath: [], expandidas: [], colapsadas: [], modoLibre: false, fuenteFronteras: null, asOf: null,
      representacion: "areas", fronterasVisibles: true, comparacion: null, selectedCodigo: null,
    };
    expect(firmaPreguntaDe({ ...e, selectedCodigo: "ESP", panel: "tabla" })).toBe(firmaPreguntaDe(e));
    expect(firmaPreguntaDe({ ...e, nivel: "ccaa" })).not.toBe(firmaPreguntaDe(e));
  });
});

// ── El año de la cinta del tiempo en el enlace (`ae=`) ────────────────────────

describe("urlVista: el año de la cinta viaja en el enlace", () => {
  const base = (): EstadoVista => ({
    eleccionId: "generales-2019-11-10",
    nivel: "ccaa" as Nivel,
    lens: { kind: "gobierno" },
    dato: DATO_INICIAL,
    autocompletar: true,
    drillPath: [],
    expandidas: [],
    colapsadas: [],
    modoLibre: false,
    fuenteFronteras: null,
    asOf: null,
    representacion: "areas",
    fronterasVisibles: true,
    comparacion: null,
    selectedCodigo: null,
  });

  it("ida y vuelta de `ae=2021`: la cinta reabre en 2021, no en el año de la elección", () => {
    const params = vistaAParams({ ...base(), anioEje: 2021 });
    expect(params.get(P.anioEje)).toBe("2021");
    expect(idaYVuelta({ ...base(), anioEje: 2021 }).vista.anioEje).toBe(2021);
  });

  it("ida y vuelta de un año antes de Cristo", () => {
    expect(idaYVuelta({ ...base(), anioEje: -100 }).vista.anioEje).toBe(-100);
  });

  it("sin cursor fijado no se escribe nada, y ausente se lee como `null`", () => {
    expect(vistaAParams({ ...base(), anioEje: null }).has(P.anioEje)).toBe(false);
    expect(vistaAParams(base()).has(P.anioEje)).toBe(false);
    expect(idaYVuelta(base()).vista.anioEje).toBeNull();
  });

  it("`ae` malformado vuelve a null sin tumbar el resto del enlace", () => {
    for (const txt of ["ayer", "2021.5", "99999", ""]) {
      const leida = paramsAVista(new URLSearchParams(`n=ccaa&ae=${txt}`));
      expect(leida.vista.anioEje).toBeNull();
      expect(leida.vista.nivel).toBe("ccaa");
    }
  });

  it("es parte de la pregunta: `ae` a solas ya es una vista, y cambia la firma", () => {
    expect(hayPregunta(new URLSearchParams("ae=2021"))).toBe(true);
    expect(firmaPreguntaDe({ ...base(), anioEje: 2021 })).not.toBe(firmaPreguntaDe(base()));
  });

  it("aplicada al store, deja la cinta donde la dejó el emisor", () => {
    const receptor = makeStore();
    const leida = idaYVuelta({ ...base(), anioEje: 2021 });
    receptor.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: leida.vista });
    expect(receptor.get().anioEje).toBe(2021);
    expect(receptor.get().eleccionId).toBe("generales-2019-11-10");
    // Y un enlace sin `ae` la devuelve a donde derive la vista.
    receptor.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: idaYVuelta(base()).vista });
    expect(receptor.get().anioEje).toBeNull();
  });

  it("el escenario la guarda y la repone; uno sin el campo no la toca", () => {
    const emisor = makeStore();
    emisor.set({ anioEje: 2021, tiempo: { anio: 2021, instante: null } });
    const payload = emisor.get().capturarWorkspace();
    expect(payload.vista?.anioEje).toBe(2021);

    const receptor = makeStore();
    receptor.get().aplicarWorkspace(payload);
    expect(receptor.get().anioEje).toBe(2021);

    receptor.get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: { nivel: "ccaa" } });
    expect(receptor.get().anioEje).toBe(2021);
  });
});
