import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { useRef } from "react";
import { resolverLandmark, siguienteLandmark, useF6 } from "@/lib/hooks/useF6";

// F6 / Mayús+F6 recorren las zonas del shell (§9.1). jsdom no maqueta: «se ve» se
// simula con `getClientRects`, vacío dentro de un `.oculto` (el `hidden` de Tailwind).

const ZONAS = ["header", "nav", "section", "main", "#cinta", "aside", "footer"] as const;

function Shell({ conSeccion = true, railOculto = false }: { conSeccion?: boolean; railOculto?: boolean }) {
  const raiz = useRef<HTMLDivElement>(null);
  useF6(raiz, ZONAS);
  return (
    <div ref={raiz}>
      <button>saltar</button>
      <header data-z="cabecera">
        <button>marca</button>
      </header>
      <div className={railOculto ? "oculto" : ""}>
        <nav data-z="rail">
          <button>Datos</button>
        </nav>
        {conSeccion && (
          <section data-z="seccion">
            <input aria-label="campo" />
          </section>
        )}
      </div>
      <main id="lienzo" tabIndex={-1} data-z="mapa">
        <canvas tabIndex={0} />
        <section>créditos de la leyenda</section>
        <div id="cinta" data-z="cinta">
          <div tabIndex={0} data-z="eje">eje</div>
        </div>
      </main>
      <aside data-z="panel">
        <header>ficha del Inspector</header>
        <button>Tabla</button>
      </aside>
      <footer data-z="barra">créditos</footer>
    </div>
  );
}

const zonaActiva = () => (document.activeElement as HTMLElement | null)?.dataset.z ?? null;
const f6 = (shiftKey = false, extra: Record<string, boolean> = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "F6", shiftKey, ...extra });

beforeEach(() => {
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    return (this.closest(".oculto") ? [] : [{}]) as unknown as DOMRectList;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useF6", () => {
  it("F6 recorre las zonas en orden y vuelve a empezar", () => {
    render(<Shell />);
    const orden: (string | null)[] = [];
    for (let i = 0; i < 8; i++) {
      f6();
      orden.push(zonaActiva());
    }
    expect(orden).toEqual(["cabecera", "rail", "seccion", "mapa", "cinta", "panel", "barra", "cabecera"]);
  });

  it("Mayús+F6 va hacia atrás", () => {
    render(<Shell />);
    const orden: (string | null)[] = [];
    for (let i = 0; i < 3; i++) {
      f6(true);
      orden.push(zonaActiva());
    }
    expect(orden).toEqual(["barra", "panel", "cinta"]);
  });

  it("se salta las zonas que no se ven o no están montadas", () => {
    render(<Shell conSeccion={false} railOculto />);
    f6();
    expect(zonaActiva()).toBe("cabecera");
    f6();
    expect(zonaActiva()).toBe("mapa");
  });

  it("la zona actual es la más interna: desde la cinta, F6 sigue al panel", () => {
    const { container } = render(<Shell />);
    container.querySelector<HTMLElement>("[data-z='eje']")!.focus();
    f6();
    expect(zonaActiva()).toBe("panel");
    container.querySelector<HTMLElement>("[data-z='eje']")!.focus();
    f6(true);
    expect(zonaActiva()).toBe("mapa");
  });

  it("desde un campo de texto también sale, y entonces sí se queda la tecla", () => {
    const { getByLabelText } = render(<Shell />);
    getByLabelText("campo").focus();
    expect(f6()).toBe(false); // `false` = preventDefault
    expect(zonaActiva()).toBe("mapa");
  });

  it("una zona que no era enfocable solo lo es mientras tiene el foco", () => {
    const { container } = render(<Shell />);
    const cabecera = container.querySelector("header")!;
    f6();
    expect(document.activeElement).toBe(cabecera);
    expect(cabecera.getAttribute("tabindex")).toBe("-1");
    f6();
    expect(cabecera.hasAttribute("tabindex")).toBe(false);
    // El lienzo ya era enfocable: se queda como estaba.
    const main = container.querySelector("main")!;
    f6();
    f6();
    expect(document.activeElement).toBe(main);
    f6();
    expect(main.getAttribute("tabindex")).toBe("-1");
  });

  it("no toca Ctrl/Alt/Meta+F6, ni con un diálogo modal abierto", () => {
    const { container } = render(<Shell />);
    expect(f6(false, { ctrlKey: true })).toBe(true);
    expect(f6(false, { altKey: true })).toBe(true);
    expect(f6(false, { metaKey: true })).toBe(true);
    expect(zonaActiva()).toBeNull();

    const dialogo = document.createElement("div");
    dialogo.setAttribute("role", "dialog");
    dialogo.setAttribute("aria-modal", "true");
    container.appendChild(dialogo);
    expect(f6()).toBe(true);
    expect(zonaActiva()).toBeNull();
  });
});

describe("resolverLandmark / siguienteLandmark", () => {
  it("una etiqueta es el landmark de primer nivel, no uno anidado", () => {
    const raiz = document.createElement("div");
    raiz.innerHTML = `<main><section id="dentro"></section></main><aside><header id="ficha"></header></aside>`;
    // Ni la ficha del Inspector es la cabecera ni los créditos del mapa son la sección.
    expect(resolverLandmark(raiz, "header")).toBeNull();
    expect(resolverLandmark(raiz, "section")).toBeNull();
    expect(resolverLandmark(raiz, "aside")).toBe(raiz.querySelector("aside"));
    // Un selector que no es una etiqueta se toma tal cual, aunque esté dentro de otro.
    expect(resolverLandmark(raiz, "#dentro")).toBe(raiz.querySelector("#dentro"));
  });

  it("sin zonas no hay destino; fuera de toda zona, la primera o la última", () => {
    const a = document.createElement("div");
    const b = document.createElement("div");
    expect(siguienteLandmark([], null, false)).toBeNull();
    expect(siguienteLandmark([a, b], null, false)).toBe(a);
    expect(siguienteLandmark([a, b], null, true)).toBe(b);
    expect(siguienteLandmark([a, b], b, false)).toBe(a);
  });
});
