// @vitest-environment jsdom
// El lector de las fichas y del menú del comparador de dos builds (`e2e/fichasDom.mjs`, fase 3, C12a):
// lee del DOM, en los dos lados, el editor abierto de una ficha (con `data-ficha` o, la «Comparar» de
// antes, por el botón con `title` que abre un diálogo con desplegables), el menú contextual de una
// ubicación y con qué se compara. Sin nada abierto, nada: las instantáneas de siempre no cambian.
import { afterEach, describe, expect, it } from "vitest";
import { leerFichasDom } from "../../e2e/fichasDom.mjs";

afterEach(() => {
  document.body.innerHTML = "";
});

/** Una ficha con su editor (un diálogo con desplegables), abierto o no. */
function ficha({ dataFicha, title, abierta, selects }: { dataFicha?: string; title: string; abierta: boolean; selects: string }) {
  const id = `panel-${Math.random().toString(36).slice(2)}`;
  return `
    <button type="button" ${dataFicha ? `data-ficha="${dataFicha}"` : ""} title="${title}"
      aria-expanded="${abierta}" ${abierta ? `aria-controls="${id}"` : ""}><span>${title.split(": ")[0]}</span><span>${title.split(": ")[1]}</span></button>
    ${abierta ? `<div id="${id}" role="dialog">${selects}</div>` : ""}`;
}

describe("leerFichasDom", () => {
  it("sin nada abierto ni comparación: nada", () => {
    document.body.innerHTML = ficha({ dataFicha: "ambito", title: "Ámbito: España", abierta: false, selects: "" }) +
      ficha({ title: "Comparar: —", abierta: false, selects: "" });
    expect(leerFichasDom(document)).toEqual({ editor: undefined, menuUbicacion: undefined, comparar: undefined });
  });

  it("el editor de la ficha abierta: rótulo, lo elegido y las opciones (con tope)", () => {
    const opciones = Array.from({ length: 5 }, (_, i) => `<option value="${i}">Opción ${i}</option>`).join("");
    document.body.innerHTML = ficha({
      dataFicha: "ambito",
      title: "Ámbito: Todo el mundo",
      abierta: true,
      selects: `<select title="Países"><option value="">País…</option>${opciones}</select>`,
    });
    expect(leerFichasDom(document, 3).editor).toEqual([
      { rotulo: "País…", valor: "País…", opciones: ["País…", "Opción 0", "Opción 1", "… (6)"] },
    ]);
  });

  it("la ficha «Comparar» sin `data-ficha` (la de antes de C12a) se lee por su diálogo; y con qué se compara", () => {
    document.body.innerHTML =
      `<aside><button aria-expanded="true" aria-controls="seccion"></button><div id="seccion"><select aria-label="Añadir"><option>+</option></select></div></aside>` +
      ficha({
        title: "Comparar: con Soria",
        abierta: true,
        selects: `<select aria-label="Eje de comparación"><option value="tiempo">Tiempo</option><option value="ubicacion" selected>Otra ubicación</option></select>`,
      });
    const l = leerFichasDom(document);
    // No la sección del panel (no es un diálogo ni lleva `title`): la ficha.
    expect(l.editor).toEqual([{ rotulo: "Eje de comparación", valor: "Otra ubicación", opciones: ["Tiempo", "Otra ubicación"] }]);
    expect(l.comparar).toBe("con Soria");
  });

  it("el menú contextual de una ubicación: título, subtítulo, entradas (las apagadas, dichas) y el explorador", () => {
    document.body.innerHTML = `
      <div data-testid="menu-ubicacion">
        <div><span>Burgos</span><span>Provincia · Castilla y León</span></div>
        <button role="menuitem">Agrupar</button>
        <button role="menuitem" disabled>Independizar</button>
        <a role="menuitem" href="/explorador/entidad:id:1">Ver en el explorador</a>
      </div>`;
    expect(leerFichasDom(document).menuUbicacion).toEqual({
      titulo: "Burgos",
      subtitulo: "Provincia · Castilla y León",
      entradas: ["Agrupar", "Independizar (apagada)"],
      explorador: "/explorador/entidad:id:1",
    });
  });
});
