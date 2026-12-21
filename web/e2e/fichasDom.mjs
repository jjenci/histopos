// ─────────────────────────────────────────────────────────────────────────────
// Lo que se lee de las FICHAS y del MENÚ en pantalla, para las vistas del comparador que los abren
// (fase 3, C12a): los desplegables del editor abierto de una ficha (Ámbito, Comparar: su rótulo, lo
// elegido y sus opciones), el menú contextual de una ubicación y con qué se compara. Va a la
// instantánea como `editor`, `menuUbicacion` y `comparar`, solo si están a la vista: las instantáneas
// de siempre no cambian.
//
// Se lee del DOM, como el Inspector (`inspectorDom.mjs`, C12b), y NO del gancho del build: corre igual
// en los dos lados aunque el lado A no sepa nada de esto. Por eso se agarra a lo que se pinta desde
// antes del paso: el disparador abierto de la ficha (`data-ficha`, o, sin él, el botón con `title` que
// abre un diálogo con desplegables: la ficha «Comparar» de antes de C12a no lo lleva), el menú
// (`data-testid="menu-ubicacion"`) y el `title` de la ficha «Comparar». Una función sin dependencias:
// Playwright la serializa a la página (`page.evaluate`).
// ─────────────────────────────────────────────────────────────────────────────

/** Opciones de un desplegable que entran (las demás se cuentan). */
export const OPCIONES_EDITOR = 40;

/**
 * Lee de `doc` (por defecto, el documento de la página) el editor abierto de una ficha, el menú
 * contextual de una ubicación y la comparación; cada uno `undefined` si no está a la vista. El tope
 * por defecto se escribe aquí (`OPCIONES_EDITOR`): en la página no hay otro ámbito que el de la función.
 */
export function leerFichasDom(doc = globalThis.document, maxOpciones = 40) {
  const texto = (s) => {
    const t = s?.replace(/\s+/g, " ").trim();
    return t ? t : null;
  };
  const panelDe = (b) => (b ? doc.getElementById(b.getAttribute("aria-controls") ?? "") : null);

  // El editor abierto: el de la ficha con `data-ficha` o, si no, el diálogo con desplegables que abre
  // un botón con `title` (las fichas lo llevan: «Comparar: …»).
  const disparador =
    doc.querySelector('[data-ficha][aria-expanded="true"]') ??
    [...doc.querySelectorAll('button[title][aria-expanded="true"][aria-controls]')].find((b) => {
      const p = panelDe(b);
      return p?.getAttribute("role") === "dialog" && p.querySelector("select") !== null;
    }) ??
    null;
  const selects = [...(panelDe(disparador)?.querySelectorAll("select") ?? [])];
  const editor =
    selects.length === 0
      ? undefined
      : selects.map((sel) => {
          const opciones = [...sel.options].map((o) => texto(o.textContent) ?? "");
          return {
            rotulo: sel.getAttribute("aria-label") ?? opciones[0] ?? "",
            valor: texto(sel.selectedOptions[0]?.textContent) ?? "",
            opciones: opciones.length > maxOpciones ? [...opciones.slice(0, maxOpciones), `… (${opciones.length})`] : opciones,
          };
        });

  const menu = doc.querySelector('[data-testid="menu-ubicacion"]');
  const cabecera = menu?.firstElementChild;
  const menuUbicacion = menu
    ? {
        titulo: texto(cabecera?.children[0]?.textContent),
        subtitulo: texto(cabecera?.children[1]?.textContent),
        entradas: [...menu.querySelectorAll('button[role="menuitem"]')].map(
          (b) => `${texto(b.textContent) ?? ""}${b.disabled ? " (apagada)" : ""}`,
        ),
        explorador: menu.querySelector('a[role="menuitem"]')?.getAttribute("href") ?? null,
      }
    : undefined;

  // Con qué se compara: el valor de la ficha «Comparar» (su `title` es «Comparar: <valor>»), si hay.
  const ficha = [...doc.querySelectorAll("button[title]")].find((x) => x.getAttribute("title")?.startsWith("Comparar: "));
  const valor = texto(ficha?.querySelectorAll("span")[1]?.textContent);
  const comparar = valor && valor !== "—" ? valor : undefined;

  return { editor, menuUbicacion, comparar };
}
