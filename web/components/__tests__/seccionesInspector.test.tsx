/**
 * Las secciones del Inspector por registro de dominios (generalización, fase 2, E12; ELL-78,
 * IND-26, UI-24): el Inspector pinta la relación del núcleo (las ubicaciones inferiores) y las
 * secciones que registran los dominios encendidos (`InterfazDominio.seccionesInspector`), sin
 * saber qué son. Con todo encendido son las de antes, en el mismo orden; con un dominio apagado,
 * las suyas no salen ni se ofrecen ni sobreviven al saneado.
 */
import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render as renderRtl, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InspectorView from "@/components/panels/inspector/InspectorView";
import { relacionesOfrecidas } from "@/components/panels/inspector/InspectorSelector";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { esInspectorItem, inspectorPresets, itemKey, type InspectorItem } from "@/lib/core/inspectorFields";
import { catalogo, instalarCatalogo } from "@/lib/core/medida";
import { metricLabel } from "@/lib/core/metrics";
import { REGISTRO, TODOS, crearRegistro } from "@/lib/dominios/registro";
import { INTERFACES, INTERFAZ, crearInterfaz } from "@/lib/dominios/interfaz";
import type { Dominio, InterfazDominio, PropsSeccionInspector } from "@/lib/dominios/tipos";
import { manifiestoElectoral } from "@/lib/dominios/electoral/manifiesto";
import { manifiestoHistorico } from "@/lib/dominios/historico/manifiesto";
import { t } from "@/lib/i18n";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

vi.mock("@/lib/query/useHierarchy", () => ({ useHierarchy: () => ({ hierarchy: buildHierarchy(undefined) }) }));

const render = (ui: ReactElement) =>
  renderRtl(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        {children}
      </QueryClientProvider>
    ),
  });

afterEach(() => {
  cleanup();
  instalarCatalogo(REGISTRO.catalogo);
});

const ELECTORAL = manifiestoElectoral.id;
const HISTORICO = manifiestoHistorico.id;
const IDS = TODOS.map((d) => d.id);

const ITEM = conBloque({
  clave: "08",
  nombre: "Barcelona",
  participacion: { censo: 1000, votantes: 700, validos: 690, blancos: 5, nulos: 10, pct: 0.7 },
  partidos: [
    { sigla: "PSC", nombre: "PSC", color: "#e11", votos: 300, pct: 0.43, escanos: 12 },
    { sigla: "ERC", nombre: "ERC", color: "#fc0", votos: 200, pct: 0.29, escanos: 8 },
  ],
} as unknown as ResultadoPlano) as ResultadoAmbito;

/** Todas las relaciones de hoy, en el orden en que las ofrecía el «+ añadir». */
const TODAS = ["escanos", "partidos", "mesas", "inferiores", "gobierno", "ultima_eleccion", "pertenencias"];
const rel = (relacion: string): InspectorItem => ({ tipo: "relacion", relacion });

/** El Inspector con una selección de relaciones y las secciones de `secciones`. */
function montar(items: InspectorItem[], secciones = INTERFAZ) {
  render(
    <InspectorView
      item={ITEM}
      items={items}
      emptyMessage="sin foco"
      onRemoveItem={vi.fn()}
      valorDe={() => "—"}
      labelDe={(m) => metricLabel(m)}
      selector={<div />}
      renderInferiores={() => <p data-testid="contenido-inferiores">inferiores</p>}
      secciones={secciones}
      contexto={{
        foco: "ubicacion",
        nivel: "provincia",
        nivelVista: "provincia",
        codigoMapa: "08",
        seleccionado: null,
        geom: null,
        codigoPais: null,
        interpretacion: false,
      }}
    />,
  );
}

/** Las secciones que se ven, por su id, en orden. */
const pintadas = () =>
  screen.queryAllByTestId(/^inspector-seccion-/).map((el) => el.getAttribute("data-testid")!.slice("inspector-seccion-".length));

// ─── Un dominio sintético ────────────────────────────────────────────────────

const SINTETICO = "sintetico";
const dominioSintetico: Dominio = {
  id: SINTETICO,
  claveNombre: "dominios.historico.nombre",
  estado: "estable",
  rutasApi: [],
  seccionesInspector: ["fauna", "clima"],
};

/** Enseña lo que el Inspector le cuenta del foco: la fila y su nivel. */
function Fauna({ ctx }: PropsSeccionInspector) {
  return (
    <p data-testid="contenido-fauna">
      {ctx.fila.nombre} · {ctx.nivel} · {ctx.foco}
    </p>
  );
}
const montajes = vi.fn();
function Clima() {
  montajes();
  return <p data-testid="contenido-clima">clima</p>;
}

const interfazSintetica: InterfazDominio = {
  id: SINTETICO,
  seccionesInspector: {
    fauna: {
      claveRotulo: "nucleo.inspector.relacion.gobierno.label",
      claveDescripcion: "nucleo.inspector.relacion.gobierno.descripcion",
      orden: 45,
      resumen: (fila) => `#${fila.clave}`,
      Componente: Fauna,
    },
    clima: {
      claveRotulo: "nucleo.inspector.relacion.pertenencias.label",
      claveDescripcion: "nucleo.inspector.relacion.pertenencias.descripcion",
      orden: 5,
      // Solo de municipios: en una provincia no aplica.
      aplica: (nivel) => nivel === "municipio",
      Componente: Clima,
    },
  },
};

describe("secciones del Inspector · un dominio sintético", () => {
  const registro = crearRegistro([dominioSintetico], new Set());
  const sintetica = crearInterfaz(registro, [SINTETICO], [interfazSintetica]);

  it("su sección sale con su rótulo, su cifra y su componente, que recibe el contexto del foco", () => {
    montar([rel("fauna"), rel("inferiores")], sintetica);
    expect(pintadas()).toEqual(["fauna", "inferiores"]);
    const fauna = screen.getByTestId("inspector-seccion-fauna");
    expect(fauna.textContent).toContain(t("nucleo.inspector.relacion.gobierno.label"));
    expect(within(fauna).getByText("#08")).toBeDefined();
    expect(within(fauna).getByTestId("contenido-fauna").textContent).toBe("Barcelona · provincia · ubicacion");
    expect(screen.getByLabelText(`Quitar ${t("nucleo.inspector.relacion.gobierno.label")}`)).toBeDefined();
    // La del núcleo la sigue pintando el panel.
    expect(screen.getByTestId("contenido-inferiores")).toBeDefined();
  });

  it("una sección que no aplica a la ubicación se queda en su cabecera y no monta su componente", () => {
    montajes.mockClear();
    montar([rel("clima")], sintetica);
    const clima = screen.getByTestId("inspector-seccion-clima");
    expect(clima.textContent).toContain(t("panelesDatos.inspector.vista.noAplica"));
    expect(screen.queryByTestId("contenido-clima")).toBeNull();
    expect(montajes).not.toHaveBeenCalled();
  });

  it("las de los demás dominios no salen: solo lo que registra el sintético", () => {
    montar(TODAS.map(rel), sintetica);
    expect(pintadas()).toEqual(["inferiores"]);
  });

  it("el «+ añadir» la ofrece entre las del núcleo por su `orden`", () => {
    expect(relacionesOfrecidas(sintetica).map((r) => r.id)).toEqual(["clima", "inferiores", "fauna"]);
  });

  it("su catálogo valida sus ids sin cargar componentes", () => {
    instalarCatalogo(registro.catalogo);
    expect(catalogo().seccionesInspector()).toEqual(["fauna", "clima"]);
    expect(esInspectorItem(rel("fauna"))).toBe(true);
    expect(esInspectorItem(rel("partidos"))).toBe(false);
    expect(esInspectorItem(rel("inferiores"))).toBe(true);
  });

  it("dos secciones con el mismo id (de dos dominios, o la del núcleo) son un error de programación", () => {
    const otra: InterfazDominio = { id: "otro", seccionesInspector: { fauna: interfazSintetica.seccionesInspector!.fauna } };
    expect(() => crearInterfaz(registro, [SINTETICO, "otro"], [interfazSintetica, otra])).toThrow(/fauna/);
    const nucleo: InterfazDominio = { id: SINTETICO, seccionesInspector: { inferiores: interfazSintetica.seccionesInspector!.fauna } };
    expect(() => crearInterfaz(registro, [SINTETICO], [nucleo])).toThrow(/inferiores/);
  });
});

// ─── Los dominios de este build ──────────────────────────────────────────────

describe("secciones del Inspector · las de este build", () => {
  it("con todo encendido salen todas, en el orden de la selección", () => {
    montar(TODAS.map(rel));
    expect(pintadas()).toEqual(TODAS);
  });

  it("el «+ añadir» ofrece las mismas que antes, en el mismo orden", () => {
    expect(relacionesOfrecidas().map((r) => r.id)).toEqual(TODAS);
    expect(relacionesOfrecidas().map((r) => t(r.claveRotulo))).toEqual([
      "Escaños (tira)", "Partidos", "Mesas de la sección", "Ubicaciones inferiores", "Gobierno", "Última elección", "Pertenencias",
    ]);
  });

  it("cada dominio declara sin React los ids de las secciones que registra su interfaz", () => {
    for (const d of TODOS) {
      const interfaz = INTERFACES.find((i) => i.id === d.id);
      expect(d.seccionesInspector ?? [], d.id).toEqual(Object.keys(interfaz?.seccionesInspector ?? {}));
    }
    expect(TODOS.find((d) => d.id === ELECTORAL)?.seccionesInspector).toEqual(["escanos", "partidos", "mesas", "ultima_eleccion"]);
    expect(TODOS.find((d) => d.id === HISTORICO)?.seccionesInspector).toEqual(["gobierno", "pertenencias"]);
  });

  it("las secciones son de su dominio: «beta» solo en las del histórico", () => {
    montar(TODAS.map(rel));
    for (const id of TODAS) {
      const conBeta = within(screen.getByTestId(`inspector-seccion-${id}`)).queryByText(t("dominios.etiquetaBeta.texto"));
      expect(conBeta !== null, id).toBe(id === "gobierno" || id === "pertenencias");
    }
  });

  it.each([
    [ELECTORAL, ["inferiores", "gobierno", "pertenencias"]],
    [HISTORICO, ["escanos", "partidos", "mesas", "inferiores", "ultima_eleccion"]],
  ])("con el dominio «%s» apagado, sus secciones no salen ni se ofrecen", (apagado, quedan) => {
    const registro = crearRegistro(TODOS, new Set([apagado]));
    const interfaz = crearInterfaz(registro, IDS);
    montar(TODAS.map(rel), interfaz);
    expect(pintadas()).toEqual(quedan);
    expect(relacionesOfrecidas(interfaz).map((r) => r.id)).toEqual(quedan);
  });

  it("la ficha encima de los campos, las notas y las columnas de las listas también son de su dominio", () => {
    expect(INTERFAZ.fichas.map((f) => f.dominio)).toEqual([HISTORICO]);
    const senado = conBloque({ ...ITEM, votos_sin_sumar: true } as unknown as ResultadoPlano) as ResultadoAmbito;
    expect(INTERFAZ.notas(senado)).toHaveLength(1);
    const sinHistorico = crearInterfaz(crearRegistro(TODOS, new Set([HISTORICO])), IDS);
    expect(sinHistorico.fichas).toEqual([]);
    const sinElectoral = crearInterfaz(crearRegistro(TODOS, new Set([ELECTORAL])), IDS);
    expect(sinElectoral.fichas.map((f) => f.dominio)).toEqual([HISTORICO]);
    expect(sinElectoral.notas(senado)).toEqual([]);
    expect(sinElectoral.columnasLista(ELECTORAL)).toEqual([]);
  });

  it.each([
    [ELECTORAL, ["inferiores", "gobierno", "pertenencias"]],
    [HISTORICO, ["escanos", "partidos", "mesas", "inferiores", "ultima_eleccion"]],
  ])("con el dominio «%s» apagado, el saneado descarta sus secciones y los presets las pierden", (apagado, quedan) => {
    instalarCatalogo(crearRegistro(TODOS, new Set([apagado])).catalogo);
    expect(TODAS.filter((r) => esInspectorItem(rel(r)))).toEqual(quedan);
    const ids = inspectorPresets().map((p) => p.id);
    // «Elecciones» es del electoral: sin él no se ofrece.
    expect(ids.includes("elecciones")).toBe(apagado !== ELECTORAL);
    for (const p of inspectorPresets()) {
      for (const it of p.items) if (it.tipo === "relacion") expect(quedan, `${p.id}: ${itemKey(it)}`).toContain(it.relacion);
    }
  });
});
