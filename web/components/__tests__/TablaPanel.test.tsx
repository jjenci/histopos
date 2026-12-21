import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import type { FilaAmbito } from "@/lib/core/projection";
import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import type { Fila } from "@/lib/core/fila";
import { claveOperando } from "@/lib/core/formula";

// La Tabla enseña SUJETOS (ubicaciones, grupos, fusiones, el total) y edita por doble
// clic. Estas pruebas fijan la parte que no es del núcleo: que las filas de sujetos van
// fijadas arriba, que el doble clic llega a `editar` con su periodo, que el filtro
// filtra y que el CSV sale de lo que se ve.

const editar = vi.fn<(args: unknown) => { conflictos: never[] }>(() => ({ conflictos: [] }));
const exportCSV = vi.fn();
const selectTerritory = vi.fn();
const setInspectorFocoGrupo = vi.fn();
const anadirDatoSeleccion = vi.fn();
const mostrarDatoSeleccion = vi.fn();
const elegirDatoSeleccion = vi.fn();
const quitarDatoSeleccion = vi.fn();

/** La ranura del PIB como operando de una fórmula (`claveOperando`): la que lee su traza. */
const RANURA_PIB = claveOperando({ tipo: "dato", codigo: "pib" });
const ITEM = (codigo: string, nombre: string, pib: number): Fila => (conColumnas({ id: 1, clave: codigo, nombre, indicadores: { pib, [RANURA_PIB]: pib } }));

const ITEMS = [ITEM("08", "Barcelona", 100), conColumnas({ ...ITEM("28", "Madrid", 300), indicadoresFuente: { pib: "ine" } })];
// Las fuentes del dato activo con nombre (vacío = una sola, como siempre).
let NOMBRES: { id: string; fuente: { dataset: string }; nombre: string }[] = [];
const fila = (codigo: string, nombre: string, v: number, sujeto?: FilaAmbito["sujeto"]): FilaAmbito => ({
  clave: codigo, nombre, color: null, etiqueta: null, valores: [v], procedencias: [null],
  sujeto: sujeto ?? { tipo: "ubicacion", codigo },
});
const ROWS = [fila("08", "Barcelona", 100), fila("28", "Madrid", 300)];
const SUJETOS = [
  fila("ES", "España", 400, { tipo: "ambito" }),
  fila("g1", "Mi grupo", 400, { tipo: "grupo", id: "g1" }),
];
/** Las filas de sujeto que añade una prueba (las de la Tabla, detrás de las de siempre). */
let SUJETOS_EXTRA: FilaAmbito[] = [];
/** Un miembro de otro nivel (fase 4, D6b): no es fila de la vista, pero entra en sus grupos con su dato. */
const FUERA: Fila = conColumnas({ id: -1, clave: "id:9", nombre: "Un municipio", indicadores: { pib: 50, [RANURA_PIB]: 50 } });

const STATE = {
  // La clasificación de partidos activa: de ella salen las columnas de «+ bloques».
  clasificaciones: [
    { id: "c1", label: "Bloques", grupos: [{ id: "g", label: "Izquierda", color: "#e11d48", siglas: ["A", "B"] }] },
  ],
  activeClasificacionId: "c1",
  nivel: "provincia",
  eleccionId: "e",
  selectedCodigo: null as string | null,
  setInspectorFocoGrupo,
  // Lo que se mira: con él se decide el dominio activo (`useDominioActivo`), de verdad.
  lens: { kind: "politico" } as { kind: string },
  fuenteFronteras: null,
  dato: { metrica: { kind: "indicador", codigo: "pib" } } as { metrica: unknown },
  // La selección de datos activos: el dato del mapa es su única entrada (su columna
  // se lee de `dato`, así que las pruebas que cambian `dato` siguen valiendo).
  datosSeleccion: [{ metrica: { kind: "indicador", codigo: "pib" } }] as { metrica: unknown }[],
  datoEnMapa: 0 as number | null,
  anadirDatoSeleccion,
  mostrarDatoSeleccion,
  elegirDatoSeleccion,
  quitarDatoSeleccion,
  setDato: vi.fn(),
};

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 28,
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, start: i * 28, size: 28, key: i })),
    scrollToIndex: vi.fn(),
  }),
}));
vi.mock("@/lib/store", () => ({ useAppStore: (sel: (s: typeof STATE) => unknown) => sel(STATE) }));
vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: [{ codigo: "pib", nombre: "PIB", unidad: "EUR", expresiones: [], fuentes: [] }], vocabulario: [], loading: false }),
}));
vi.mock("@/lib/query/useEdicionCampo", () => ({
  useEdicionCampo: () => ({
    bloqueoDe: () => undefined,
    editar,
    origenDe: () => "real",
    etiquetaMotivo: (m: string) => m,
  }),
}));
vi.mock("@/lib/store/useTerritoryInteraction", () => ({
  useTerritoryInteraction: () => ({ hoverTerritory: vi.fn(), selectTerritory }),
}));
vi.mock("@/components/panels/MetricPicker", () => ({
  // Un botón por columna que elige la renta en ella, para probar a dónde va la elección.
  default: ({ onChange, axisLabel }: { onChange: (m: unknown) => void; axisLabel: string }) => (
    <span>
      picker
      <button onClick={() => onChange({ kind: "indicador", codigo: "renta" })}>{`renta ${axisLabel}`}</button>
    </span>
  ),
}));
vi.mock("@/lib/query/useFuentesNombradas", () => ({ useFuentesNombradas: () => NOMBRES }));
// Los créditos de las fuentes históricas que se estén dibujando; vacío = el fichero de siempre.
let CREDITOS_FRONTERAS: unknown[] = [];
vi.mock("@/lib/query/useFronterasHist", () => ({ useFronterasHist: () => ({ creditos: CREDITOS_FRONTERAS }) }));
// El `BadgeProcedencia` de cabecera es el de verdad; solo su ficha (que pide la fuente
// al abrirse) se queda fuera.
vi.mock("@/components/procedencia/LinajePopover", () => ({
  TRIGGER: "",
  FichaLinaje: () => null,
  FichaSerieDato: () => null,
  FichaElectoral: () => null,
}));
vi.mock("@/components/charts/export", () => ({ exportCSV: (...a: unknown[]) => exportCSV(...a) }));
/** Las filas con un valor por columna pedida, como las da `useAmbitoSlice` (los que sobran, nulos). */
const alPedir = (filas: FilaAmbito[], metricas: readonly unknown[]): FilaAmbito[] =>
  filas.map((f) => ({
    ...f,
    valores: metricas.map((_, i) => f.valores[i] ?? null),
    procedencias: metricas.map((_, i) => f.procedencias?.[i] ?? null),
  }));
vi.mock("@/lib/query/useSlice", () => ({
  useAmbitoSlice: (m: readonly unknown[], opts?: { conSujetos?: boolean }) => ({
    rows: alPedir(ROWS, m),
    filasSujetos: opts?.conSujetos ? alPedir([...SUJETOS, ...SUJETOS_EXTRA], m) : [],
    items: ITEMS,
    itemsBase: ITEMS,
    itemsGrupos: [...ITEMS, FUERA],
    fuenteResueltaByCodigo: new Map(),
    ctxSujetos: {
      grupos: [
        { id: "g1", label: "Mi grupo", color: "#3b82f6", miembros: [{ nivel: "provincia", codigo: "08" }, { nivel: "provincia", codigo: "28" }] },
        { id: "g2", label: "Con fuera", color: "#f97316", miembros: [{ nivel: "provincia", codigo: "08" }, { nivel: "municipio", codigo: "id:9" }] },
      ],
      fusiones: [], hierarchy: null, nivel: "provincia", nombreAmbito: "España",
    },
    ctx: new Map(),
    registry: {},
    periodoByCodigo: new Map([["pib", "2015"]]),
    loading: false,
  }),
}));

import TablaPanel from "@/components/panels/TablaPanel";
import { TerritoryDataContext, type TerritoryData } from "@/lib/query/useTerritoryData";
import { creditosDeFronteras } from "@/lib/dominios/historico/atribucionFronteras";
import { ATRIBUCION_CSHAPES, CSHAPES } from "@/lib/__tests__/fixturesFronterasHist";
import { useCanalUbicaciones } from "@/lib/map/modoUbicaciones";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";

beforeEach(() => {
  NOMBRES = [];
  SUJETOS_EXTRA = [];
  CREDITOS_FRONTERAS = [];
  editar.mockClear();
  exportCSV.mockClear();
  selectTerritory.mockClear();
  setInspectorFocoGrupo.mockClear();
  anadirDatoSeleccion.mockClear();
  mostrarDatoSeleccion.mockClear();
  elegirDatoSeleccion.mockClear();
  quitarDatoSeleccion.mockClear();
});
afterEach(cleanup);

const filas = () => screen.getAllByRole("row").slice(1); // sin la cabecera

/** La vista del Workbench mirando una elección que publica participación (solo lo que lee la Tabla). */
const VISTA_ELECCION = {
  itemsBase: [
    conBloque({
      id: 1, clave: "28", nombre: "Madrid", ganador: null, partidos: [],
      participacion: { censo: 100, votantes: 70, validos: 68, blancos: 1, nulos: 1, pct: 0.7 },
    } as ResultadoPlano),
  ],
} as unknown as TerritoryData;
/** Los `BadgeProcedencia` de las cabeceras, por su nombre accesible. */
const badgesCabecera = () =>
  within(screen.getAllByRole("row")[0]).getAllByRole("button", { name: /^Procedencia de / });

describe("TablaPanel", () => {
  it("fija arriba el total y los grupos, y después las ubicaciones", () => {
    render(<TablaPanel />);
    const nombres = filas().map((r) => within(r).getAllByRole("cell")[1].textContent);
    expect(nombres[0]).toContain("España");
    expect(nombres[1]).toContain("Mi grupo");
    expect(nombres.slice(2).map((n) => n?.replace("≈", "").trim())).toEqual(["Barcelona", "Madrid"]);
    expect(filas()[1].getAttribute("data-sujeto")).toBe("grupo");
    // El total y el grupo dicen que son agregados (la marca «≈» de `MarcasProcedencia`).
    expect(within(filas()[1]).getByLabelText("Agregado de sus miembros").textContent).toBe("≈");
    expect(within(filas()[2]).queryByLabelText("Agregado de sus miembros")).toBeNull();
  });

  it("ordenada por un valor, el grupo baja a donde su valor lo pone; el total sigue arriba", () => {
    render(<TablaPanel />);
    const nombresVisibles = () =>
      filas().map((r) => within(r).getAllByRole("cell")[1].textContent?.replace("≈", "").trim());
    // «Mi grupo» vale 400 en el fixture: por PIB descendente va antes que Madrid (300).
    // El PIB es un dato elegido: ordena su flecha (su nombre lo lleva al mapa).
    const cabeceraPIB = () => screen.getByLabelText("Ordenar por PIB");
    fireEvent.click(cabeceraPIB());
    expect(nombresVisibles()).toEqual(["España", "Mi grupo", "Madrid", "Barcelona"]);
    expect(filas()[1].getAttribute("data-sujeto")).toBe("grupo");
    // Ascendente: el grupo pasa al final; el total no se mueve.
    fireEvent.click(cabeceraPIB());
    expect(nombresVisibles()).toEqual(["España", "Barcelona", "Madrid", "Mi grupo"]);
    // El CSV no duplica el grupo: va una vez, en su posición.
    fireEvent.click(screen.getByText("CSV"));
    expect(exportCSV).toHaveBeenLastCalledWith(
      "tabla.csv",
      ["#", "Territorio", "PIB"],
      [["", "España", 400], [1, "Barcelona", 100], [2, "Madrid", 300], ["", "Mi grupo", 400]],
    );
    // Por nombre, vuelve arriba con el total, como siempre.
    fireEvent.click(screen.getAllByRole("columnheader")[1]);
    expect(nombresVisibles()).toEqual(["España", "Mi grupo", "Barcelona", "Madrid"]);
  });

  it("con una fuente histórica el CSV abre con su atribución y su licencia", () => {
    CREDITOS_FRONTERAS = creditosDeFronteras(CSHAPES, null);
    render(<TablaPanel />);
    fireEvent.click(screen.getByText("CSV"));
    const [nombre, cabecera, filasCsv] = exportCSV.mock.lastCall as [string, string[], unknown[][]];
    expect(nombre).toBe("tabla.csv");
    expect(cabecera[0]).toBe("#");
    const comentarios = filasCsv.filter((f) => String(f[0]).startsWith("# ")).map((f) => f[0]);
    expect(comentarios).toContain(`# ${ATRIBUCION_CSHAPES}`);
    expect(comentarios.some((l) => String(l).includes(CSHAPES.licenciaUrl as string))).toBe(true);
    // Por delante de las filas, como en el CSV de la vista.
    expect(String(filasCsv[0][0]).startsWith("# ")).toBe(true);
  });

  it("publica el orden de sus ubicaciones para el teclado del mapa, y lo retira al cerrarse", () => {
    const orden = () => useCanalUbicaciones.getState().ordenTabla;
    const { unmount } = render(<TablaPanel />);
    // Sin ordenar, el de las filas; los grupos y el total no son ubicaciones del mapa.
    expect(orden()).toEqual(["08", "28"]);
    fireEvent.click(screen.getByLabelText("Ordenar por PIB"));
    expect(orden()).toEqual(["28", "08"]);
    // El filtro esconde filas, no las reordena: el mapa sigue pudiendo ir a todas.
    fireEvent.change(screen.getByRole("searchbox", { name: "Filtrar filas" }), { target: { value: "Barc" } });
    expect(orden()).toEqual(["28", "08"]);
    unmount();
    expect(orden()).toBeNull();
  });

  it("doble clic en un número → input → Enter llama a editar con el sujeto y el periodo", () => {
    render(<TablaPanel />);
    const celda = screen.getByLabelText("Editar PIB de Madrid");
    fireEvent.doubleClick(celda);
    const input = screen.getByLabelText("Nuevo valor de PIB de Madrid");
    fireEvent.change(input, { target: { value: "350" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(editar).toHaveBeenCalledTimes(1);
    const args = editar.mock.calls[0][0] as { sujeto: unknown; valor: number; periodo: string; item: Fila };
    expect(args.sujeto).toEqual({ tipo: "ubicacion", codigo: "28" });
    expect(args.valor).toBe(350);
    expect(args.periodo).toBe("2015");
    expect(args.item.clave).toBe("28");
  });

  it("una columna de porcentaje se edita en la unidad que enseña", () => {
    // La columna la decide el tipo de la métrica (participación = porcentaje).
    const dato = STATE.dato;
    const valores = ROWS[1].valores;
    STATE.dato = { metrica: { kind: "participacion" } } as unknown as typeof STATE.dato;
    ROWS[1].valores = [0.662];
    try {
      render(<TablaPanel />);
      const celda = screen.getByLabelText("Editar Participación de Madrid");
      expect(celda.textContent).toContain("66,2 %");
      fireEvent.doubleClick(celda);
      const input = screen.getByLabelText("Nuevo valor de Participación de Madrid") as HTMLInputElement;
      expect(input.value).toBe("66,2");
      fireEvent.change(input, { target: { value: "70" } });
      fireEvent.keyDown(input, { key: "Enter" });
      expect((editar.mock.calls[0][0] as { valor: number }).valor).toBe(0.7);
    } finally {
      STATE.dato = dato;
      ROWS[1].valores = valores;
    }
  });

  it("editar la fila de un grupo pasa el sujeto grupo y un item con el valor que se veía", () => {
    render(<TablaPanel />);
    fireEvent.doubleClick(screen.getByLabelText("Editar PIB de Mi grupo"));
    const input = screen.getByLabelText("Nuevo valor de PIB de Mi grupo");
    fireEvent.change(input, { target: { value: "800" } });
    fireEvent.keyDown(input, { key: "Enter" });
    const args = editar.mock.calls[0][0] as { sujeto: unknown; item: Fila };
    expect(args.sujeto).toEqual({ tipo: "grupo", id: "g1" });
    expect(columnas(args.item).indicadores?.pib).toBe(400);
    // Es una fila neutra: la Tabla no le fabrica un bloque electoral vacío (fase 2, E10, UI-09).
    for (const k of ["ganador", "partidos", "participacion"]) expect(args.item).not.toHaveProperty(k);
  });

  it("la traza de una fórmula en la fila de un grupo cuenta a su miembro de otro nivel (los items de los grupos)", () => {
    const formula = {
      id: "f", nombre: "Doble del PIB",
      raiz: { tipo: "op", op: "producto", a: { tipo: "dato", codigo: "pib" }, b: { tipo: "constante", valor: 2 } },
    };
    const antes = { dato: STATE.dato, datosSeleccion: STATE.datosSeleccion };
    STATE.dato = { metrica: { kind: "formula", formula } };
    STATE.datosSeleccion = [{ metrica: { kind: "formula", formula } }];
    SUJETOS_EXTRA = [fila("g2", "Con fuera", 300, { tipo: "grupo", id: "g2" })];
    try {
      render(<TablaPanel />);
      const fila = filas().find((r) => within(r).queryByText("Con fuera"))!;
      const conTraza = [...fila.querySelectorAll("[title]")].map((e) => e.getAttribute("title") ?? "").find((x) => x.includes("PIB"));
      // Barcelona (100) + el municipio de fuera (50): 150, no 100.
      expect(conTraza).toBeDefined();
      expect(conTraza).toContain("150");
      expect(conTraza).not.toMatch(/PIB[^\n]*: 100\b/);
    } finally {
      STATE.dato = antes.dato;
      STATE.datosSeleccion = antes.datosSeleccion;
    }
  });

  it("clic en una ubicación la selecciona; clic en un grupo lo fija en el Inspector", () => {
    render(<TablaPanel />);
    fireEvent.click(within(filas()[2]).getAllByRole("cell")[1]);
    expect(selectTerritory).toHaveBeenCalledWith("08");
    fireEvent.click(within(filas()[1]).getAllByRole("cell")[1]);
    expect(setInspectorFocoGrupo).toHaveBeenCalledWith("g1");
  });

  it("el filtro deja solo las ubicaciones que casan (los sujetos fijados se quedan)", () => {
    render(<TablaPanel />);
    fireEvent.change(screen.getByLabelText("Filtrar filas"), { target: { value: "madr" } });
    const nombres = filas().map((r) => within(r).getAllByRole("cell")[1].textContent ?? "");
    expect(nombres.some((n) => n.includes("Barcelona"))).toBe(false);
    expect(nombres.some((n) => n.includes("Madrid"))).toBe(true);
    expect(nombres.some((n) => n.includes("Mi grupo"))).toBe(true);
  });

  it("el CSV sale de lo que se ve: columnas elegidas, sujetos y filas, valores crudos", () => {
    render(<TablaPanel />);
    fireEvent.click(screen.getByText("CSV"));
    expect(exportCSV).toHaveBeenCalledWith(
      "tabla.csv",
      ["#", "Territorio", "PIB"],
      [["", "España", 400], ["", "Mi grupo", 400], [1, "Barcelona", 100], [2, "Madrid", 300]],
    );
  });

  it("sin «grupos» no hay filas fijadas", () => {
    render(<TablaPanel />);
    fireEvent.click(screen.getByLabelText("grupos"));
    expect(filas().map((r) => r.getAttribute("data-sujeto"))).toEqual(["ubicacion", "ubicacion"]);
  });

  it("con una sola fuente, un ⓘ por columna y ninguna marca de fuente en las celdas", () => {
    render(<TablaPanel />);
    expect(badgesCabecera().map((b) => b.textContent?.replace("ⓘ", "").trim())).toEqual(["Procedencia de PIB"]);
    expect(
      screen.getAllByTestId("badge-procedencia").map((b) => b.getAttribute("data-variante")),
    ).toEqual(["cabecera"]);
    expect(screen.queryByLabelText("de INE")).toBeNull();
  });

  it("con varias fuentes, un ⓘ por fuente y una marca en las celdas que no son de la primaria", () => {
    NOMBRES = [
      { id: "eurostat", fuente: { dataset: "eurostat" }, nombre: "Eurostat" },
      { id: "ine", fuente: { dataset: "ine" }, nombre: "INE" },
    ];
    render(<TablaPanel />);
    const badges = badgesCabecera();
    expect(badges.map((b) => b.textContent?.replace("ⓘ", "").trim())).toEqual([
      "Procedencia de PIB · Eurostat",
      "Procedencia de PIB · INE",
    ]);
    // Cada ⓘ lleva la trama de su fuente, la de la leyenda y las celdas: la primaria lisa
    // (sin puntos) y la segunda, con puntos.
    expect(badges[0].querySelectorAll("svg circle")).toHaveLength(0);
    expect(badges[1].querySelectorAll("svg circle")).toHaveLength(9);
    const madrid = filas().find((r) => r.textContent?.includes("Madrid"))!;
    const barcelona = filas().find((r) => r.textContent?.includes("Barcelona"))!;
    expect(within(madrid).getByLabelText("de INE")).toBeTruthy();
    expect(within(barcelona).queryByLabelText(/^de /)).toBeNull();
  });

  it("elegir un indicador en la columna del dato lo cambia en la selección (y en el mapa)", () => {
    render(<TablaPanel />);
    fireEvent.click(screen.getByText("renta #1"));
    expect(elegirDatoSeleccion).toHaveBeenCalledWith(0, {
      metrica: { kind: "indicador", codigo: "renta" },
      variante: null,
      dimensiones: null,
    });
  });

  it("una columna local a la que se le elige un indicador pasa a la selección", () => {
    render(<TablaPanel />);
    fireEvent.click(screen.getByText("+ columna"));
    fireEvent.click(screen.getByText("renta #2"));
    expect(anadirDatoSeleccion).toHaveBeenCalledWith({ kind: "indicador", codigo: "renta" });
    expect(elegirDatoSeleccion).not.toHaveBeenCalled();
  });

  it("quitar la columna del dato lo saca de la selección", () => {
    render(<TablaPanel />);
    fireEvent.click(screen.getByText("+ columna"));
    fireEvent.click(screen.getAllByTitle("Quitar de los datos elegidos")[0]);
    expect(quitarDatoSeleccion).toHaveBeenCalledWith(0);
  });

  it("clic en el nombre de una columna de dato la pinta en el mapa (sin ordenar)", () => {
    render(<TablaPanel />);
    const orden = () => filas().map((r) => within(r).getAllByRole("cell")[1].textContent);
    const antes = orden();
    fireEvent.click(within(screen.getAllByRole("columnheader")[2]).getByRole("button", { name: "PIB" }));
    expect(mostrarDatoSeleccion).toHaveBeenCalledWith(0);
    expect(orden()).toEqual(antes);
  });

  it("la primera columna es el ranking de las ubicaciones en el orden actual", () => {
    render(<TablaPanel />);
    const ranking = () => filas().map((r) => within(r).getAllByRole("cell")[0].textContent);
    expect(screen.getAllByRole("columnheader")[0].textContent).toBe("#");
    // El total y el grupo no llevan número.
    expect(ranking()).toEqual(["", "", "1", "2"]);
    // Por PIB descendente, Madrid (300) es la 1.ª; el grupo intercalado sigue sin número.
    fireEvent.click(screen.getByLabelText("Ordenar por PIB"));
    expect(ranking()).toEqual(["", "", "1", "2"]);
    expect(within(filas()[2]).getAllByRole("cell")[1].textContent).toContain("Madrid");
    // Filtrar no renumera: Barcelona sigue siendo la 2.ª.
    fireEvent.change(screen.getByLabelText("Filtrar filas"), { target: { value: "barc" } });
    const barcelona = filas().find((r) => within(r).getAllByRole("cell")[1].textContent?.includes("Barcelona"))!;
    expect(within(barcelona).getAllByRole("cell")[0].textContent).toBe("2");
  });

  it("la rejilla no se estrecha por debajo de sus columnas: si no caben, se desplaza en horizontal", () => {
    render(<TablaPanel />);
    // # (2.75) + Territorio (11) + PIB (7).
    expect(screen.getByRole("table").style.minWidth).toBe("20.75rem");
  });

  // Las columnas de partida y las acciones de columna las da el dominio que se mira
  // (`TablaDominio`, fase 2, E13; UI-05, UI-06, UI-08).
  describe("por dominio", () => {
    // El nombre de cada columna: sin la flecha de ordenar ni el ⓘ de su procedencia.
    const cabeceras = () =>
      screen
        .getAllByRole("columnheader")
        .slice(2)
        .map((c) => c.textContent?.replace(/Procedencia de .*$/, "").replace(/[↕▲▼ⓘ]/g, "").trim());
    const procedencias = () => screen.queryAllByRole("button", { name: /^Procedencia de / }).length;
    const conDato = (dato: { metrica: unknown }, seleccion: { metrica: unknown }[], lens: { kind: string }, prueba: () => void) => {
      const antes = { dato: STATE.dato, datosSeleccion: STATE.datosSeleccion, lens: STATE.lens, datoEnMapa: STATE.datoEnMapa };
      Object.assign(STATE, { dato, datosSeleccion: seleccion, lens, datoEnMapa: seleccion.length > 0 ? 0 : null });
      try {
        prueba();
      } finally {
        Object.assign(STATE, antes);
      }
    };

    it("mirando un indicador: su columna y nada electoral, ni «+ bloques»; «+ columna» no mete participación", () => {
      render(<TablaPanel />);
      expect(cabeceras()).toEqual(["PIB"]);
      expect(screen.queryByText("+ bloques")).toBeNull();
      fireEvent.click(screen.getByText("+ columna"));
      expect(cabeceras()).toHaveLength(2);
      expect(cabeceras()).not.toContain("Participación");
    });

    it("sin dato: ninguna columna, ni «+ bloques»; «+ columna» ofrece un indicador", () => {
      conDato({ metrica: null }, [], { kind: "politico" }, () => {
        render(<TablaPanel />);
        expect(cabeceras()).toEqual([]);
        expect(screen.queryByText("+ bloques")).toBeNull();
        fireEvent.click(screen.getByText("+ columna"));
        expect(cabeceras()).toHaveLength(1);
        expect(cabeceras()).not.toContain("Participación");
      });
    });

    it("con una elección: participación y censo, como siempre, y «+ bloques» del dominio electoral", () => {
      conDato({ metrica: { kind: "resultado" } }, [], { kind: "ganador" }, () => {
        // Las de partida se deciden con las filas de la vista (el contexto del Workbench): sin
        // filas con resultado todavía, ninguna; con ellas, lo que publica la elección.
        const { rerender } = render(<TablaPanel />);
        expect(cabeceras()).toEqual([]);
        rerender(
          <TerritoryDataContext.Provider value={VISTA_ELECCION}>
            <TablaPanel />
          </TerritoryDataContext.Provider>,
        );
        expect(cabeceras()).toEqual(["Participación", "Censo"]);
        // El ⓘ de cada columna electoral lo pone su dominio (la ficha de la elección).
        expect(procedencias()).toBe(2);
        // «+ columna» añade la primera medida que se ofrece: la participación, como siempre.
        fireEvent.click(screen.getByText("+ columna"));
        expect(cabeceras()).toEqual(["Participación", "Censo", "Participación"]);
        fireEvent.click(screen.getByText("+ bloques"));
        expect(cabeceras().slice(3)).toEqual(["Ganador de bloque", "Escaños A+B"]);
      });
    });
  });
});
