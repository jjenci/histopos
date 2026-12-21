// @vitest-environment jsdom
// Los lectores que P0b (fase 5) añade al comparador de dos builds: los paneles abiertos
// (`e2e/panelesDom.mjs`: la pestaña del Panel de datos y la sección del raíl, con su texto, sus controles
// y sus gráficos) y los colores del mapa (`e2e/mapaDom.mjs`: el color ya evaluado de cada unidad, del
// mapa que guarda en un `useRef` el componente del contenedor `[data-mapa]`). Corren en la página, en los
// dos lados, con el MISMO código: sin nada abierto, nada.
import { afterEach, describe, expect, it } from "vitest";
import { leerPanelesDom } from "../../e2e/panelesDom.mjs";
import { leerMapaDom } from "../../e2e/mapaDom.mjs";

afterEach(() => {
  document.body.innerHTML = "";
});

/** El Panel de datos con sus dos familias de pestañas y lo que pinta la activa. */
const panel = (activa: string, cuerpo: string) => `
  <aside aria-label="Panel de datos">
    <div role="separator"></div>
    <div><div>
      <div role="group" aria-label="Ubicación">
        <button aria-pressed="${activa === "Inspector"}">Inspector</button>
        <button aria-pressed="${activa === "Reparto"}">Reparto</button>
      </div>
      <div role="group" aria-label="Análisis"><button aria-pressed="false">Tabla</button></div>
    </div></div>
    <div>${cuerpo}</div>
  </aside>`;

describe("leerPanelesDom", () => {
  it("sin panel ni sección abierta: nada", () => {
    document.body.innerHTML = "<main><p>Mapa</p></main>";
    expect(leerPanelesDom(document)).toEqual({ panel: undefined, seccion: undefined });
  });

  it("la pestaña abierta: su texto en orden (sin las opciones de los desplegables), sus controles y sus gráficos", () => {
    document.body.innerHTML = panel(
      "Reparto",
      `<section>
        <select><option value="dhondt" selected>D'Hondt</option><option value="sl">Sainte-Laguë</option></select>
        <input type="range" value="3">
        <svg role="img" aria-label="350 escaños: PP 137, PSOE 121">
          <text>350</text>
          <path fill="#1F8FE2" d="M 10.123 164 L 1 2"></path>
          <circle fill="#E30613"></circle><circle fill="#E30613"></circle><circle fill="#1F8FE2"></circle>
        </svg>
        <svg><path d="M0 0"></path></svg>
        <ul><li><span>PP</span><span>137</span></li><li><span>PSOE</span><span>121</span></li></ul>
      </section>`,
    );
    const { panel: p, seccion } = leerPanelesDom(document);
    expect(seccion).toBeUndefined();
    expect(p).toEqual({
      pestana: "Reparto",
      texto: ["PP", "137", "PSOE", "121"],
      controles: ["select=D'Hondt", "range=3"],
      graficos: [
        {
          etiqueta: "350 escaños: PP 137, PSOE 121",
          textos: ["350"],
          marcas: ["path fill=#1F8FE2 d=M 10.12 164 L 1 2", "circle fill=#E30613 ×2", "circle fill=#1F8FE2"],
        },
      ],
    });
  });

  it("los topes: los trozos de texto de más se cuentan", () => {
    document.body.innerHTML = panel("Inspector", Array.from({ length: 5 }, (_, i) => `<p>fila ${i}</p>`).join(""));
    expect(leerPanelesDom(document, 2).panel!.texto).toEqual(["fila 0", "fila 1", "… (5 trozos)"]);
  });

  it("la sección abierta del raíl: la `section` junto al `nav` de las secciones", () => {
    document.body.innerHTML = `
      <div><nav aria-label="Secciones de análisis"><button>Escenarios</button></nav>
        <section><span>Escenarios</span><button>+ Nueva simulación</button><select><option selected>D'Hondt</option></select></section>
      </div>`;
    expect(leerPanelesDom(document).seccion).toEqual({
      texto: ["Escenarios", "+ Nueva simulación"],
      controles: ["select=D'Hondt"],
      graficos: [],
    });
  });
});

/** Un mapa de mentira con lo que lee el lector: el estilo y lo pintado, con su pintura ya evaluada. */
function mapaFalso(contenedor: HTMLElement, cargado = true) {
  const color = (r: number, g: number, b: number) => ({ r: r / 255, g: g / 255, b: b / 255, a: 1 });
  const capas = [
    { id: "base", type: "fill", source: "openmaptiles", paint: {} },
    { id: "ambitos-fill", type: "fill", source: "ambitos", paint: {} },
    { id: "trama", type: "fill", source: "ambitos", paint: { "fill-pattern": "x" } },
    { id: "grupos", type: "fill", source: "ambitos", paint: {} },
  ];
  const pintado = [
    { properties: { clave: "id:2" }, layer: { id: "ambitos-fill", paint: { "fill-color": color(227, 6, 19), "fill-opacity": 0.78 } } },
    { properties: { clave: "id:1" }, layer: { id: "ambitos-fill", paint: { "fill-color": color(31, 143, 226), "fill-opacity": 0.78 } } },
    // La misma unidad en otra tesela, y en la capa de los grupos sin grupos (transparente): no cuentan.
    { properties: { clave: "id:1" }, layer: { id: "ambitos-fill", paint: { "fill-color": color(31, 143, 226), "fill-opacity": 0.78 } } },
    { properties: { clave: "id:1" }, layer: { id: "grupos", paint: { "fill-color": color(0, 0, 0), "fill-opacity": 0 } } },
  ];
  let pedidas: string[] = [];
  const mapa = {
    getContainer: () => contenedor,
    loaded: () => cargado,
    getStyle: () => ({ layers: capas, sources: { openmaptiles: { type: "vector" }, ambitos: { type: "geojson" } } }),
    queryRenderedFeatures: (_: unknown, o: { layers: string[] }) => {
      pedidas = o.layers;
      return pintado.filter((f) => o.layers.includes(f.layer.id));
    },
  };
  return { mapa, pedidas: () => pedidas };
}

describe("leerMapaDom", () => {
  it("sin mapa: nada", () => {
    expect(leerMapaDom(document)).toEqual({});
  });

  it("el color de cada unidad, de las capas de relleno de los datos (GeoJSON, sin tramas), por su clave sin prefijo", () => {
    document.body.innerHTML = '<div><div data-mapa="principal"></div></div>';
    const el = document.querySelector<HTMLElement>('[data-mapa="principal"]')!;
    const { mapa, pedidas } = mapaFalso(el);
    // La fibra de React del contenedor y la del componente que lo monta, con sus hooks: un `useState`
    // cualquiera y el `useRef` del mapa.
    const componente = { memoizedState: { memoizedState: 0, next: { memoizedState: { current: mapa }, next: null } }, return: null };
    (el as unknown as Record<string, unknown>)["__reactFiber$abc"] = { memoizedState: null, return: componente };
    expect(leerMapaDom(document)).toEqual({
      principal: { unidades: 2, colores: { "1": "31,143,226,1@0.78", "2": "227,6,19,1@0.78" } },
    });
    expect(pedidas()).toEqual(["ambitos-fill", "grupos"]);
  });

  it("con una fuente aún troceándose lo dice (`pintando`), y el comparador no da la vista por quieta", () => {
    document.body.innerHTML = '<div data-mapa="principal"></div>';
    const el = document.querySelector<HTMLElement>('[data-mapa="principal"]')!;
    const { mapa } = mapaFalso(el, false);
    (el as unknown as Record<string, unknown>)["__reactFiber$x"] = { memoizedState: { memoizedState: { current: mapa }, next: null }, return: null };
    expect(leerMapaDom(document).principal).toMatchObject({ pintando: true, unidades: 2 });
  });

  it("un contenedor sin mapa en sus referencias lo dice", () => {
    document.body.innerHTML = '<div data-mapa="espejo"></div>';
    expect(leerMapaDom(document)).toEqual({ espejo: { error: "sin mapa" } });
  });
});
