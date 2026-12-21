import { conBloque } from "@/lib/__tests__/_bloque";
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import type { ReactElement, ReactNode } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render as renderRtl, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InspectorView, { ChipFijado, type InspectorViewProps } from "@/components/panels/inspector/InspectorView";
import type { FranjaCifraProps } from "@/components/panels/inspector/FranjaCifra";
import { BadgeProcedencia } from "@/components/procedencia/BadgeProcedencia";
import { deltaDe, pasoEnRampa, puestoDe } from "@/lib/core/franjaCifra";
import { itemsDePreset } from "@/lib/core/inspectorFields";
import { metricLabel } from "@/lib/core/metrics";
import type { InspectorItem } from "@/lib/core/inspectorFields";
import type { QueryMetric } from "@/lib/store/types";
import { bloqueado, reconstruido } from "@/lib/core/procedencia";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { t } from "@/lib/i18n";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

// Las secciones de los dominios (las de verdad, las de `INTERFAZ`) piden lo suyo con React Query:
// cada render lleva su cliente. La jerarquía, sin cargar: las mesas no piden nada.
vi.mock("@/lib/query/useHierarchy", () => ({ useHierarchy: () => ({ hierarchy: buildHierarchy(undefined) }) }));
const render = (ui: ReactElement) =>
  renderRtl(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        {children}
      </QueryClientProvider>
    ),
  });

afterEach(cleanup);

const ITEM = conBloque({
  clave: "08",
  nombre: "Barcelona",
  participacion: { censo: 1000, votantes: 700, validos: 690, blancos: 5, nulos: 10, pct: 0.7 },
  partidos: [
    { sigla: "PSC", nombre: "PSC", color: "#e11", votos: 300, pct: 0.43, escanos: 12 },
    { sigla: "ERC", nombre: "ERC", color: "#fc0", votos: 200, pct: 0.29, escanos: 8 },
  ],
} as unknown as ResultadoPlano) as ResultadoAmbito;

/** Vista con valores triviales; el cálculo real lo cubre `getMetricValue`. */
function renderVista(items: InspectorItem[], onRemoveItem = vi.fn()) {
  render(
    <InspectorView
      item={ITEM}
      items={items}
      emptyMessage="sin foco"
      onRemoveItem={onRemoveItem}
      valorDe={(m: QueryMetric) => `valor-${m.kind}`}
      labelDe={(m: QueryMetric) => metricLabel(m)}
      selector={<div data-testid="selector">selector</div>}
    />,
  );
  return onRemoveItem;
}

describe("InspectorView", () => {
  it("pinta los campos elegidos con su valor y una «×» para quitarlos", () => {
    const items: InspectorItem[] = [
      { tipo: "campo", metrica: { kind: "censo" } },
      { tipo: "campo", metrica: { kind: "participacion" } },
    ];
    const onRemove = renderVista(items);

    expect(screen.getByText("Censo")).toBeDefined();
    expect(screen.getByText("valor-censo")).toBeDefined();
    expect(screen.getByText("Participación")).toBeDefined();

    fireEvent.click(screen.getByLabelText("Quitar Participación"));
    expect(onRemove).toHaveBeenCalledWith(1);
  });

  it("un campo bloqueado no abre el input y dice por qué", () => {
    render(
      <InspectorView
        item={ITEM}
        items={[
          { tipo: "campo", metrica: { kind: "censo" } },
          { tipo: "campo", metrica: { kind: "votantes" } },
        ]}
        emptyMessage="sin foco"
        onRemoveItem={vi.fn()}
        valorDe={(m: QueryMetric) => `valor-${m.kind}`}
        labelDe={(m: QueryMetric) => metricLabel(m)}
        selector={<div />}
        relacionable={() => true}
        onEditar={vi.fn()}
        bloqueoDe={(m: QueryMetric) => (m.kind === "censo" ? "motivo de prueba" : undefined)}
      />,
    );
    expect(screen.queryByLabelText("Editar Censo")).toBeNull();
    expect(screen.getByLabelText("Censo no editable").getAttribute("title")).toContain("motivo de prueba");
    // El resto de campos se sigue editando.
    expect(screen.getByLabelText("Editar Votantes")).toBeDefined();
  });

  it("la participación se edita en puntos porcentuales y el censo tal cual", () => {
    const onEditar = vi.fn();
    render(
      <InspectorView
        item={ITEM}
        items={[
          { tipo: "campo", metrica: { kind: "participacion" } },
          { tipo: "campo", metrica: { kind: "censo" } },
        ]}
        emptyMessage="sin foco"
        onRemoveItem={vi.fn()}
        valorDe={(m: QueryMetric) => (m.kind === "participacion" ? "70,0 %" : "1.000")}
        labelDe={(m: QueryMetric) => metricLabel(m)}
        selector={<div>selector</div>}
        relacionable={() => true}
        valorCrudo={(m: QueryMetric) => (m.kind === "participacion" ? 0.7 : 1000)}
        onEditar={onEditar}
      />,
    );
    fireEvent.click(screen.getByLabelText("Editar Participación"));
    const pct = screen.getByLabelText("Nuevo valor de Participación") as HTMLInputElement;
    expect(pct.value).toBe("70"); // lo que se ve, no 0,7
    fireEvent.change(pct, { target: { value: "75" } });
    fireEvent.keyDown(pct, { key: "Enter" });
    expect(onEditar).toHaveBeenLastCalledWith({ kind: "participacion" }, 0.75);

    fireEvent.click(screen.getByLabelText("Editar Censo"));
    const censo = screen.getByLabelText("Nuevo valor de Censo") as HTMLInputElement;
    expect(censo.value).toBe("1000");
    fireEvent.change(censo, { target: { value: "1.200" } });
    fireEvent.keyDown(censo, { key: "Enter" });
    expect(onEditar).toHaveBeenLastCalledWith({ kind: "censo" }, 1200);
  });

  it("pinta las secciones electorales registradas: partidos, tira de escaños y mesas", () => {
    renderVista([
      { tipo: "relacion", relacion: "escanos" },
      { tipo: "relacion", relacion: "partidos" },
      { tipo: "relacion", relacion: "mesas" },
    ]);

    expect(screen.getByText("PSC")).toBeDefined();
    expect(screen.getByText("ERC")).toBeDefined();
    // Sin una sección seleccionada, las mesas dicen cómo verlas (y no piden nada).
    expect(screen.getByTestId("inspector-seccion-mesas").textContent).toContain(
      t("panelesDatos.inspector.mesas.seleccionar"),
    );
    // La tira muestra el total de escaños de la circunscripción (12 + 8) junto al rótulo.
    expect(screen.getByText("20")).toBeDefined();
    expect(screen.getByLabelText("Quitar Partidos")).toBeDefined();
    // El electoral es estable: sus cabeceras no llevan «beta».
    expect(screen.queryByText("beta")).toBeNull();
  });

  it("el podio escribe el puesto y lleva la paleta del tema: oro --cat-4 y plata --fg-subtle", () => {
    renderVista([{ tipo: "relacion", relacion: "partidos" }]);
    const oro = screen.getByTitle("1º");
    const plata = screen.getByTitle("2º");
    // El puesto va escrito, en `fg`: no depende del color de la medalla.
    expect(oro.textContent).toBe("1");
    expect(plata.textContent).toBe("2");
    expect(oro.className).toContain("border-cat-4");
    expect(plata.className).toContain("border-fg-subtle");
    for (const medalla of [oro, plata]) {
      expect(medalla.className).toContain("text-fg");
      expect(medalla.className).not.toMatch(/amber|zinc|orange/);
    }
  });

  it("el preset «Elecciones» reproduce el panel de siempre (participación + partidos)", () => {
    renderVista(itemsDePreset("elecciones"));
    for (const label of ["Censo", "Votantes", "Participación", "Válidos", "Blancos", "Nulos"]) {
      expect(screen.getByText(label)).toBeDefined();
    }
    expect(screen.getByText("PSC")).toBeDefined();
  });

  it("con la selección vacía invita a añadir, y el selector se ve siempre", () => {
    renderVista([]);
    expect(screen.getByTestId("selector")).toBeDefined();
    expect(screen.getByText(/Vista vacía/)).toBeDefined();
  });

  it("sin foco muestra el mensaje vacío pero conserva el selector", () => {
    render(
      <InspectorView
        item={null}
        items={itemsDePreset("economia")}
        emptyMessage="Pasa el cursor por el mapa."
        onRemoveItem={vi.fn()}
        valorDe={() => "—"}
        labelDe={(m) => metricLabel(m)}
        selector={<div data-testid="selector">selector</div>}
      />,
    );
    expect(screen.getByTestId("selector")).toBeDefined();
    expect(screen.getByText("Pasa el cursor por el mapa.")).toBeDefined();
  });

  // Cabecera de un GRUPO de ubicaciones: se identifica por color y por cuántas
  // ubicaciones agrega, no por un código (el suyo es su id interno).
  describe("cabecera de un grupo", () => {
    it("el subtítulo sustituye a la ruta y el punto de color se pinta", () => {
      const { container } = render(
        <InspectorView
          item={ITEM}
          items={[{ tipo: "campo", metrica: { kind: "censo" } }]}
          emptyMessage="sin foco"
          onRemoveItem={vi.fn()}
          valorDe={() => "—"}
          labelDe={(m) => metricLabel(m)}
          selector={<div data-testid="selector">selector</div>}
          badgeColor="#3b82f6"
          subtitulo="5 de 6 ubicaciones con datos"
        />,
      );
      expect(screen.getByText("5 de 6 ubicaciones con datos")).toBeDefined();
      expect(screen.queryByText(/INE 08/)).toBeNull();
      expect(
        container.querySelector('span[style*="rgb(59, 130, 246)"]'),
      ).not.toBeNull();
    });

    it("«× soltar» se ofrece con foco y también sin él (grupo vacío)", () => {
      const onSoltar = vi.fn();
      const accion = <button onClick={onSoltar}>× soltar</button>;
      const { rerender } = render(
        <InspectorView
          item={ITEM}
          items={[]}
          emptyMessage="sin foco"
          onRemoveItem={vi.fn()}
          valorDe={() => "—"}
          labelDe={(m) => metricLabel(m)}
          selector={<div>selector</div>}
          accionCabecera={accion}
        />,
      );
      fireEvent.click(screen.getByText("× soltar"));
      expect(onSoltar).toHaveBeenCalledTimes(1);

      // Un grupo fijado sin ubicaciones no tiene foco: soltarlo debe seguir al alcance.
      rerender(
        <InspectorView
          item={null}
          items={[]}
          emptyMessage="«G» aún no tiene ubicaciones."
          onRemoveItem={vi.fn()}
          valorDe={() => "—"}
          labelDe={(m) => metricLabel(m)}
          selector={<div>selector</div>}
          accionCabecera={accion}
        />,
      );
      expect(screen.getByText("«G» aún no tiene ubicaciones.")).toBeDefined();
      fireEvent.click(screen.getByText("× soltar"));
      expect(onSoltar).toHaveBeenCalledTimes(2);
    });
  });

  // El resultado de un agregado (CCAA de provincias, grupo) no es un dato propio: la
  // cabecera lo dice con el `BadgeProcedencia`, que abre su explicación con Enter o clic.
  it("la cabecera de un agregado lleva el BadgeProcedencia «≈ Reconstruido» con su ficha", async () => {
    const agregado = conBloque({
      ...ITEM,
      procedencia: reconstruido({ nivelOrigen: "provincia", nHijos: 9, nHijosTotal: 9 }),
    } as unknown as ResultadoPlano) as ResultadoAmbito;
    render(
      <InspectorView
        item={agregado}
        items={[]}
        emptyMessage="sin foco"
        onRemoveItem={vi.fn()}
        valorDe={() => "—"}
        labelDe={(m) => metricLabel(m)}
        selector={<div />}
      />,
    );
    const badge = screen.getByRole("button", { name: /^Procedencia de Barcelona/ });
    expect(badge.textContent).toContain("≈ Reconstruido");
    fireEvent.keyDown(badge, { key: "Enter" });
    const ficha = await screen.findByRole("dialog");
    expect(within(ficha).getByText("Barcelona")).toBeTruthy();
    expect(ficha.textContent).toContain("agregado desde 9 de 9 provincias");
  });

  it("un dato propio no lleva el «≈» en la cabecera", () => {
    renderVista([]);
    expect(screen.queryByRole("button", { name: /^Procedencia de/ })).toBeNull();
  });

  it("pinta los huecos de una vista: la etiqueta, «sin fuente» y el motivo (tarea 15)", () => {
    const onRemove = renderVista([
      { tipo: "hueco", id: "religion" },
      { tipo: "hueco", id: "partido_gobernante" },
    ]);
    expect(screen.getByTestId("inspector-hueco-religion").textContent).toContain("Religión");
    expect(screen.getByTestId("inspector-hueco-religion").textContent).toContain("Sin fuente cargada");
    expect(screen.getAllByText("sin fuente")).toHaveLength(2);
    // Ya no es hueco de ninguna vista por defecto, pero una guardada que lo lleve lo pinta.
    expect(screen.getByTestId("inspector-hueco-partido_gobernante").textContent).toContain("Se muestra en Gobierno");
    // Un hueco no tiene valor que enseñar ni campo que editar: solo se puede quitar.
    expect(screen.queryByText(/valor-/)).toBeNull();
    fireEvent.click(screen.getByLabelText("Quitar Religión"));
    expect(onRemove).toHaveBeenCalledWith(0);
  });

  it("las secciones de país las aporta el dominio histórico, con «beta» en su cabecera (enmienda 14)", () => {
    const onRemove = renderVista([
      { tipo: "relacion", relacion: "gobierno" },
      { tipo: "relacion", relacion: "pertenencias" },
    ]);
    const gobierno = screen.getByTestId("inspector-seccion-gobierno");
    expect(gobierno.textContent).toContain("Gobierno");
    // Con la ficha de algo que no es un país, la sección lo dice (y no pide nada).
    expect(gobierno.textContent).toContain(t("panelesDatos.inspector.gobierno.soloPaises"));
    expect(within(gobierno).getByText("beta")).toBeDefined();
    expect(within(screen.getByTestId("inspector-seccion-pertenencias")).getByText("beta")).toBeDefined();
    fireEvent.click(screen.getByLabelText("Quitar Pertenencias"));
    expect(onRemove).toHaveBeenCalledWith(1);
  });

  // La franja de la cifra principal (§6.4): tras la cabecera, antes del selector y los campos.
  describe("franja de la cifra principal", () => {
    const PASOS = ["#a1", "#a2", "#a3", "#a4", "#a5"];
    const FRANJA: FranjaCifraProps = {
      rotulo: "Población",
      estado: "valor",
      valor: "47.385.107",
      unidad: "personas",
      procedencia: <BadgeProcedencia variante="fila" etiqueta="Población" periodo="2022" />,
      delta: { valor: 102.1, referencia: 100, tipo: "numero", nombre: "2021" },
      rango: { posicion: 9, total: 17, pasos: PASOS, paso: 2 },
    };

    function renderFranja(franja: FranjaCifraProps, extra: { accionCabecera?: ReactNode } = {}) {
      render(
        <InspectorView
          item={ITEM}
          items={[{ tipo: "campo", metrica: { kind: "censo" } }]}
          emptyMessage="sin foco"
          onRemoveItem={vi.fn()}
          valorDe={() => "—"}
          labelDe={(m) => metricLabel(m)}
          selector={<div data-testid="selector">selector</div>}
          franja={franja}
          {...extra}
        />,
      );
      return screen.getByTestId("inspector-franja");
    }

    it("va tras la cabecera y antes del selector, con el rótulo, la cifra y su unidad", () => {
      const franja = renderFranja(FRANJA);
      expect(franja.compareDocumentPosition(screen.getByRole("heading", { name: "Barcelona" }))).toBe(
        Node.DOCUMENT_POSITION_PRECEDING,
      );
      expect(franja.compareDocumentPosition(screen.getByTestId("selector"))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(franja.getAttribute("aria-label")).toBe("Cifra principal: Población");
      expect(within(franja).getByText("Población")).toBeTruthy();
      const cifra = within(franja).getByTestId("franja-cifra");
      // La unidad, separada por un espacio fino (U+202F) y en su propio span apagado.
      expect(cifra.textContent).toBe("47.385.107\u202Fpersonas");
      expect(cifra.className).toContain("num");
      expect(cifra.querySelector("span")?.className).toContain("text-fg-muted");
    });

    it("el BadgeProcedencia fila va en su propia línea, fuera de la de la cifra", () => {
      const franja = renderFranja(FRANJA);
      const badge = within(franja).getByTestId("badge-procedencia");
      expect(badge.getAttribute("data-variante")).toBe("fila");
      expect(within(franja).getByRole("button", { name: /^Procedencia de Población/ }).textContent).toContain("2022");
      expect(within(franja).getByTestId("franja-cifra").parentElement?.contains(badge)).toBe(false);
    });

    it("la Δ lleva flecha, signo y texto: no depende del color", () => {
      renderFranja(FRANJA);
      const delta = screen.getByTestId("franja-delta");
      expect(delta.textContent).toBe("▲+2,1\u202F% vs 2021");
      expect(delta.getAttribute("data-sentido")).toBe("sube");
      expect(delta.getAttribute("title")).toBe("Variación respecto a 2021");
      cleanup();
      renderFranja({ ...FRANJA, delta: { valor: 97, referencia: 100, tipo: "numero", nombre: "2021" } });
      expect(screen.getByTestId("franja-delta").textContent).toBe("▼−3,0\u202F% vs 2021");
      cleanup();
      renderFranja({ ...FRANJA, delta: { valor: 100, referencia: 100, tipo: "numero", nombre: "2021" } });
      expect(screen.getByTestId("franja-delta").textContent).toBe("=sin cambio vs 2021");
    });

    it("el rango dice el puesto y marca su paso en la mini-rampa", () => {
      renderFranja(FRANJA);
      const rango = screen.getByTestId("franja-rango");
      expect(rango.textContent).toContain("Rango 9.º de 17");
      const rampa = within(rango).getByRole("img", { name: "Paso 3 de 5 de la escala del mapa" });
      const pasos = [...rampa.children] as HTMLElement[];
      expect(pasos).toHaveLength(5);
      expect(pasos.map((p) => p.hasAttribute("data-marcado"))).toEqual([false, false, true, false, false]);
      // El paso marcado no se distingue solo por el color: es más alto y lleva borde.
      expect(pasos[2].className).toContain("ring-1");
    });

    it("sin Δ ni rango (una raíz sin comparación) no deja huecos", () => {
      renderFranja({ ...FRANJA, delta: null, rango: null });
      expect(screen.queryByTestId("franja-delta")).toBeNull();
      expect(screen.queryByTestId("franja-rango")).toBeNull();
      expect(screen.getByTestId("franja-cifra")).toBeTruthy();
    });

    it("un grupo lleva «≈ N ubicaciones» con su regla y el chip «Fijado · × soltar»", () => {
      const onSoltar = vi.fn();
      renderFranja(
        { ...FRANJA, rango: null, grupo: { ubicaciones: 3, regla: "suma de las ubicaciones" } },
        { accionCabecera: <ChipFijado onSoltar={onSoltar} /> },
      );
      const linea = screen.getByText("≈ 3 ubicaciones");
      expect(linea.getAttribute("title")).toBe("Agregado de sus ubicaciones: suma de las ubicaciones");
      const chip = screen.getByRole("button", { name: "Fijado · × soltar" });
      fireEvent.click(chip);
      expect(onSoltar).toHaveBeenCalledTimes(1);
      cleanup();
      renderFranja({ ...FRANJA, grupo: { ubicaciones: 1 } });
      expect(screen.getByText("≈ 1 ubicación")).toBeTruthy();
    });

    it("cargando: un skeleton que se anuncia, sin cifra vacía", () => {
      const franja = renderFranja({ ...FRANJA, estado: "cargando", valor: undefined });
      expect(franja.getAttribute("aria-busy")).toBe("true");
      expect(within(franja).getByRole("status", { name: "Cargando la cifra…" })).toBeTruthy();
      expect(within(franja).queryByTestId("franja-cifra")).toBeNull();
      expect(within(franja).queryByTestId("franja-delta")).toBeNull();
    });

    it("sin dato: lo dice con su periodo, sin Δ ni rango", () => {
      const franja = renderFranja({ ...FRANJA, estado: "sinDato", valor: undefined, periodo: "2022" });
      expect(within(franja).getByText("Sin dato en 2022")).toBeTruthy();
      expect(within(franja).queryByTestId("franja-cifra")).toBeNull();
      expect(within(franja).queryByTestId("franja-delta")).toBeNull();
      expect(within(franja).queryByTestId("franja-rango")).toBeNull();
      cleanup();
      renderFranja({ ...FRANJA, estado: "sinDato", valor: undefined, periodo: null });
      expect(screen.getByText("Sin dato")).toBeTruthy();
    });

    it("sin licencia: Lock, «Sin dato por licencia» y el motivo; el badge lleva su Lock", () => {
      const franja = renderFranja({
        ...FRANJA,
        estado: "bloqueado",
        valor: undefined,
        motivo: "La serie de origen no permite obras derivadas.",
        procedencia: <BadgeProcedencia variante="fila" etiqueta="Población" procedencia={bloqueado()} />,
      });
      // El candado va con el texto: no es solo un icono.
      expect(within(franja).getByText("Sin dato por licencia").querySelector("svg")).not.toBeNull();
      expect(within(franja).getByText("La serie de origen no permite obras derivadas.")).toBeTruthy();
      expect(within(franja).getByTestId("badge-procedencia").textContent).toContain("sin dato · licencia");
      expect(within(franja).queryByTestId("franja-cifra")).toBeNull();
      expect(within(franja).queryByTestId("franja-delta")).toBeNull();
    });

    it("lo que publican las demás fuentes va debajo, con su Δ", () => {
      const franja = renderFranja({
        ...FRANJA,
        alternativas: [{ fuente: "INE", texto: "47.400.798 (+0,0 %)" }],
      });
      const otras = within(franja).getByTestId("inspector-fuentes");
      expect(otras.textContent).toContain("Otras fuentes");
      expect(otras.textContent).toContain("INE");
      expect(otras.textContent).toContain("47.400.798 (+0,0 %)");
    });

    it("sin dato activo no hay franja", () => {
      renderVista([]);
      expect(screen.queryByTestId("inspector-franja")).toBeNull();
    });
  });

  describe("cálculo de la franja", () => {
    it("puestoDe: de mayor a menor, los empates comparten puesto", () => {
      expect(puestoDe(5, [1, 5, 9, 5, 3])).toEqual({ posicion: 2, total: 5 });
      expect(puestoDe(9, [1, 5, 9])).toEqual({ posicion: 1, total: 3 });
      expect(puestoDe(1, [1, 5, 9])).toEqual({ posicion: 3, total: 3 });
      expect(puestoDe(1, [1])).toBeNull();
      expect(puestoDe(Number.NaN, [1, 2])).toBeNull();
    });

    it("pasoEnRampa: los extremos caen en el primer y el último paso; un Δ, alrededor de 0", () => {
      const valores = [0, 25, 50, 75, 100];
      expect(pasoEnRampa(0, valores, "secuencial", 5)).toBe(0);
      expect(pasoEnRampa(50, valores, "secuencial", 5)).toBe(2);
      expect(pasoEnRampa(100, valores, "secuencial", 5)).toBe(4);
      expect(pasoEnRampa(0, [-10, 0, 10], "divergente", 5)).toBe(2);
      expect(pasoEnRampa(-10, [-10, 0, 10], "divergente", 5)).toBe(0);
      expect(pasoEnRampa(1, [], "secuencial", 5)).toBeNull();
    });

    it("deltaDe: relativa en magnitudes, en puntos en porcentajes y absoluta frente a cero", () => {
      expect(deltaDe(102.1, 100, "numero")).toEqual({ sentido: "sube", cifra: "+2,1\u202F%" });
      expect(deltaDe(-5, -10, "numero")).toEqual({ sentido: "sube", cifra: "+50,0\u202F%" });
      expect(deltaDe(0.43, 0.412, "porcentaje")).toEqual({ sentido: "sube", cifra: "+1,8 pp" });
      expect(deltaDe(5, 0, "numero")).toEqual({ sentido: "sube", cifra: "+5" });
      expect(deltaDe(3, 3, "numero")).toEqual({ sentido: "igual", cifra: "" });
      expect(deltaDe(1, 2, "texto")).toBeNull();
    });
  });

  // La línea bajo el nombre (PR 32, §6.4): la RUTA, no «INE {código}». El código oficial,
  // con su esquema, va en el botón de copiar junto al nombre; si la clave es interna
  // (una división, el histórico, una fusión, un grupo) no hay botón.
  describe("cabecera: ruta y código", () => {
    // El código que se enseña viene SERVIDO con la fila (`codigoMostrar`, con su esquema): ya no se
    // deduce de la forma del código por el nivel (fase 3, C12a, NIV-35).
    function cabecera(
      codigo: string,
      nombre: string,
      extra: Partial<InspectorViewProps> = {},
      mostrar: { esquema: string; codigo: string } | null = null,
    ) {
      const { container } = render(
        <InspectorView
          item={{ ...ITEM, clave: codigo, nombre, ...(mostrar ? { codigoMostrar: mostrar } : {}) } as ResultadoAmbito}
          items={[]}
          emptyMessage="sin foco"
          onRemoveItem={vi.fn()}
          valorDe={() => "—"}
          labelDe={(m) => metricLabel(m)}
          selector={<div />}
          {...extra}
        />,
      );
      const header = container.querySelector("header")!;
      return {
        header,
        ruta: screen.queryByTestId("inspector-ruta")?.textContent ?? null,
        boton: screen.queryByTestId("inspector-copiar-codigo"),
      };
    }

    it.each([
      // [caso, clave, nombre, nivel, ruta, texto que se pinta, etiqueta del botón, esquema y código servidos]
      ["un país", "id:281531", "España", "pais",
        { ancestros: ["Europa Meridional"], nivel: "País" },
        "Europa Meridional › País", "Copiar el código ISO 3166-1 alfa-3: ESP", ["iso_3166_1_alpha3", "ESP"]],
      ["una comunidad", "AGG:ccaa:id:283077", "Castilla y León", "ccaa",
        { ancestros: ["España"], nivel: "Comunidad autónoma" },
        "España › Comunidad autónoma", "Copiar el código INE de comunidad autónoma: 07", ["ine_ccaa", "07"]],
      ["una provincia", "id:283130", "Madrid", "provincia",
        { ancestros: ["España", "Comunidad de Madrid"], nivel: "Provincia" },
        "España › Comunidad de Madrid › Provincia", "Copiar el código INE de provincia: 28", ["ine_provincia", "28"]],
      ["un municipio", "id:283955", "Burgos", "municipio",
        { ancestros: ["España", "Castilla y León", "Burgos"], nivel: "Municipio" },
        "España › Castilla y León › Burgos › Municipio", "Copiar el código INE de municipio: 09059", ["ine_municipio", "09059"]],
      ["una subregión", "AGG:subregion:id:281387", "Europa Meridional", "subregion",
        { ancestros: [], nivel: "Subregión" },
        "Subregión", "Copiar el código M49 de la ONU: 039", ["un_m49", "039"]],
    ] as const)("%s: la ruta bajo el nombre y el código con su esquema en el botón", (_c, codigo, nombre, nivel, ruta, texto, etiqueta, [esquema, oficial]) => {
      const r = cabecera(codigo, nombre, { nivelFoco: nivel, ruta: { ancestros: [...ruta.ancestros], nivel: ruta.nivel } }, { esquema, codigo: oficial });
      expect(r.ruta).toBe(texto);
      expect(r.boton?.getAttribute("aria-label")).toBe(etiqueta);
      // Lo que se VE en la cabecera no lleva el código: ni «INE» ni la clave del mapa.
      expect(r.header.textContent).not.toMatch(/INE/);
      expect(r.header.textContent).not.toContain(codigo);
    });

    it("la raíz (España) por su clave y su código para mostrar, como cualquier país (fase 3, C9a)", () => {
      // Ya no por el alfa-2 de su escalera (`ES`): su fila lleva su clave y el ISO-3 de su feature.
      const { container } = render(
        <InspectorView
          item={{ ...ITEM, clave: "id:281531", nombre: "España", codigoMostrar: { esquema: "iso_3166_1_alpha3", codigo: "ESP" } } as ResultadoAmbito}
          items={[]}
          emptyMessage="sin foco"
          onRemoveItem={vi.fn()}
          valorDe={() => "—"}
          labelDe={(m) => metricLabel(m)}
          selector={<div />}
          nivelFoco="pais"
          ruta={{ ancestros: ["Europa Meridional"], nivel: "País" }}
        />,
      );
      expect(screen.queryByTestId("inspector-copiar-codigo")?.getAttribute("aria-label")).toBe(
        "Copiar el código ISO 3166-1 alfa-3: ESP",
      );
      expect(container.querySelector("header")!.textContent).not.toMatch(/id:\d/);
      // Un alfa-2 suelto ya no es el código de nadie.
      cleanup();
      expect(cabecera("ES", "España", { nivelFoco: "pais", ruta: { ancestros: [], nivel: "País" } }).boton).toBeNull();
    });

    it("un país nunca dice «INE», tampoco en el botón", () => {
      for (const codigo of ["ESP", "FRA"]) {
        const r = cabecera("id:1", "País X", { nivelFoco: "pais", ruta: { ancestros: [], nivel: "País" } }, { esquema: "iso_3166_1_alpha3", codigo });
        expect(r.boton?.getAttribute("aria-label")).toMatch(/ISO 3166-1/);
        expect(r.boton?.getAttribute("aria-label")).not.toMatch(/INE/);
        cleanup();
      }
    });

    it.each([
      ["una división del mundo", "ADM:503", "Auvergne-Rhône-Alpes", "adm1",
        { ancestros: ["Francia"], nivel: "División" }, "Francia › División"],
      ["una entidad histórica", "entidad:id:282215", "Confederación Argentina", "pais",
        { ancestros: [], nivel: "País" }, "Entidad histórica"],
    ] as const)("%s: ruta sin botón, porque su clave es interna", (_c, codigo, nombre, nivel, ruta, texto) => {
      const r = cabecera(codigo, nombre, { nivelFoco: nivel, ruta: { ancestros: [...ruta.ancestros], nivel: ruta.nivel } });
      expect(r.ruta).toBe(texto);
      expect(r.boton).toBeNull();
      expect(r.header.textContent).not.toMatch(/INE|entidad:id|ADM:/);
    });

    it("por su clave (C3): un país con su ISO-3 lo enseña; una entidad histórica sin código para mostrar se dice histórica", () => {
      const conCodigo = (codigo: string, nombre: string, mostrar: { esquema: string; codigo: string } | null) =>
        render(
          <InspectorView
            item={{ ...ITEM, clave: codigo, nombre, ...(mostrar ? { codigoMostrar: mostrar } : {}) } as ResultadoAmbito}
            items={[]}
            emptyMessage="sin foco"
            onRemoveItem={vi.fn()}
            valorDe={() => "—"}
            labelDe={(m) => metricLabel(m)}
            selector={<div />}
            nivelFoco="pais"
            ruta={{ ancestros: ["Europa Meridional"], nivel: "País" }}
          />,
        );
      conCodigo("id:281531", "España", { esquema: "iso_3166_1_alpha3", codigo: "ESP" });
      expect(screen.getByTestId("inspector-ruta").textContent).toBe("Europa Meridional › País");
      expect(screen.getByTestId("inspector-copiar-codigo").getAttribute("aria-label")).toBe(
        "Copiar el código ISO 3166-1 alfa-3: ESP",
      );
      cleanup();
      conCodigo("id:282215", "Confederación Argentina", null);
      expect(screen.getByTestId("inspector-ruta").textContent).toBe("Europa Meridional › Entidad histórica");
      expect(screen.queryByTestId("inspector-copiar-codigo")).toBeNull();
      cleanup();
      // Una división nombrada por su clave lleva su código (de un esquema que no se enseña): no es histórica.
      conCodigo("id:564216", "Bretagne", { esquema: "world_admin_area", codigo: "500" });
      expect(screen.getByTestId("inspector-ruta").textContent).toBe("Europa Meridional › País");
      expect(screen.queryByTestId("inspector-copiar-codigo")).toBeNull();
    });

    it("un grupo y una fusión: su subtítulo, sin ruta, sin botón y sin «INE»", () => {
      const grupo = cabecera("grp-1", "Meseta norte", { subtitulo: "3 de 3 ubicaciones con datos", nivelFoco: null });
      expect(grupo.ruta).toBeNull();
      expect(grupo.boton).toBeNull();
      expect(grupo.header.textContent).toContain("3 de 3 ubicaciones con datos");
      expect(grupo.header.textContent).not.toMatch(/INE|grp-1/);
      cleanup();
      const fusion = cabecera("FUS:k3x9", "Madrid + Toledo", { subtitulo: "2 de 2 ubicaciones fusionadas", nivelFoco: null });
      expect(fusion.boton).toBeNull();
      expect(fusion.header.textContent).not.toMatch(/INE|FUS:/);
    });

    it("sin ruta ni nivel (nada que decir) no se inventa la línea", () => {
      const r = cabecera("08", "Barcelona");
      expect(r.ruta).toBeNull();
      expect(r.boton).toBeNull();
      expect(r.header.textContent).not.toMatch(/INE|08/);
    });

    it("copiar deja en el portapapeles solo el código y lo confirma", async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      const r = cabecera("id:283130", "Madrid", { nivelFoco: "provincia", ruta: { ancestros: ["España"], nivel: "Provincia" } }, { esquema: "ine_provincia", codigo: "28" });
      fireEvent.click(r.boton!);
      expect(writeText).toHaveBeenCalledWith("28");
      expect(await screen.findByLabelText("Copiado: 28")).toBeDefined();
    });
  });
});
