// El lector del Inspector en pantalla del comparador de dos builds (`e2e/inspectorDom.mjs`, fase 3,
// C12b): lee lo que el Inspector pinta (su texto sin ficha, el «volver» y el «ver …», el nombre y el
// código, los campos y el desglose fila a fila) del DOM, en los dos lados. Si el marcado del Inspector
// cambiara sin que el lector lo supiera, el comparador dejaría de ver esas diferencias en silencio:
// este test lo pinta con `InspectorView` y lo lee.

import type { ReactElement } from "react";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render as renderRtl } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InspectorView from "@/components/panels/inspector/InspectorView";
import ListaUbicaciones from "@/components/panels/ListaUbicaciones";
import { metricLabel } from "@/lib/core/metrics";
import { buildHierarchy } from "@/lib/core/hierarchy";
import type { QueryMetric } from "@/lib/store/types";
import type { Fila } from "@/lib/core/fila";
import { leerInspectorDom } from "../../e2e/inspectorDom.mjs";

vi.mock("@/lib/query/useHierarchy", () => ({ useHierarchy: () => ({ hierarchy: buildHierarchy(undefined) }) }));
const render = (ui: ReactElement) =>
  renderRtl(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
    ),
  });

afterEach(cleanup);

/** El selector del Inspector, como lo reconoce el lector: con las opciones de un indicador. */
const SELECTOR = (
  <select aria-label="Añadir">
    <option value="">+ añadir</option>
    <option value="ind:poblacion">Población</option>
  </select>
);
const POBLACION: QueryMetric = { kind: "indicador", codigo: "poblacion" };
const fila = (clave: string, nombre: string, poblacion: number): Fila =>
  conColumnas({ id: 0, clave, nombre, indicadores: { poblacion } }) as Fila;

describe("el lector del Inspector del comparador (e2e/inspectorDom.mjs)", () => {
  it("sin ficha: el texto vacío, sin nombre ni botones", () => {
    render(
      <InspectorView
        item={null}
        items={[]}
        emptyMessage="Pasa el cursor o haz click en una región."
        onRemoveItem={() => {}}
        valorDe={() => null}
        labelDe={(m) => metricLabel(m)}
        selector={SELECTOR}
      />,
    );
    const l = leerInspectorDom(document);
    expect(l).toMatchObject({ vacio: "Pasa el cursor o haz click en una región.", nombre: null, volver: null, entrar: null, codigo: null });
  });

  it("con ficha: «volver», «ver …», nombre, código, campos y el desglose fila a fila", () => {
    const hijas = [fila("id:1", "Uno", 30), fila("id:2", "Dos", 20), fila("id:3", "Tres", 10)];
    render(
      <InspectorView
        // El código que se enseña llega servido con la fila (`codigoMostrar`, fase 3, C12a, NIV-35).
        item={{ ...fila("09", "Burgos", 60), codigoMostrar: { esquema: "ine_provincia", codigo: "09" } }}
        nivelFoco="provincia"
        ruta={{ ancestros: ["España", "Castilla y León"], nivel: "Provincia" }}
        items={[{ tipo: "campo", metrica: POBLACION }, { tipo: "relacion", relacion: "inferiores" }]}
        emptyMessage="—"
        onRemoveItem={() => {}}
        valorDe={(m) => (m.kind === "indicador" ? "60" : null)}
        labelDe={() => "Población"}
        selector={SELECTOR}
        onBack={() => {}}
        backLabel="volver a comunidades autónomas"
        onDrill={() => {}}
        drillLabel="ver municipios"
        renderInferiores={() => (
          <ListaUbicaciones
            filas={hijas.map((it) => ({ codigo: it.clave, item: it }))}
            titulo="Municipios de Burgos (3)"
            metrica={POBLACION}
            etiqueta="Población"
            onVer={() => {}}
          />
        )}
      />,
    );
    const l = leerInspectorDom(document, 2)!;
    // El texto vacío es el párrafo hijo del Inspector, no cualquiera (la ruta de la cabecera también lo es).
    expect(l.vacio).toBeNull();
    expect(l.volver).toBe("← volver a comunidades autónomas");
    expect(l.entrar).toBe("ver municipios →");
    expect(l.nombre).toBe("Burgos");
    expect(l.codigo).toContain("09");
    expect(l.campos).toEqual([expect.stringMatching(/^Población \| .*60/)]);
    // El desglose: su cabecera, cuántas filas y las primeras (`maxFilas`), cada una con su valor.
    expect((l.secciones as Record<string, unknown>).inferiores).toEqual({
      cabecera: "Municipios de Burgos (3)Población",
      n: 3,
      filas: ["Uno | 30", "Dos | 20"],
    });
  });

  it("sin Inspector a la vista, nada", () => {
    render(<aside className="h-full">otra cosa</aside>);
    expect(leerInspectorDom(document)).toBeNull();
  });
});
