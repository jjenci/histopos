// ─────────────────────────────────────────────────────────────────────────────
// Lo que se lee del INSPECTOR en pantalla, para las vistas del comparador que lo piden
// (`inspector: true` en `vistas-comparar.json`; fase 3, C12b): su texto sin ficha, el «volver» y el
// «ver …», el nombre y el código que se copia, los campos con su valor, las secciones (el desglose
// por ubicaciones inferiores fila a fila, con su dato) y lo que dicen los dominios encima de los
// campos (el gobierno). La instantánea del gancho (`window.__dmVista()`) solo trae el nombre y la
// franja; esto lo completa.
//
// Se lee del DOM y NO del gancho a propósito: corre igual en los dos lados aunque el lado A no sepa
// nada de esto (el gancho es del build; este lector, del arnés). Por eso se agarra a lo que el
// Inspector pinta desde hace tiempo (sus `data-testid`, su cabecera, la lista de ubicaciones) y no a
// nada nuevo. Una función sin dependencias: Playwright la serializa a la página (`page.evaluate`).
// ─────────────────────────────────────────────────────────────────────────────

/** Filas del desglose que entran (las demás se cuentan). */
export const FILAS_INFERIORES = 60;

/**
 * Lee el Inspector de `doc` (por defecto, el documento de la página). `null` si no está a la vista.
 * Todo texto, normalizado (espacios plegados); sin identidades de objeto. El tope por defecto se
 * escribe aquí (`FILAS_INFERIORES`): en la página no hay otro ámbito que el de la función.
 */
export function leerInspectorDom(doc = globalThis.document, maxFilas = 60) {
  const texto = (el) => {
    const t = el?.textContent?.replace(/\s+/g, " ").trim();
    return t ? t : null;
  };
  // El Inspector es el `aside` de altura completa con su selector de campos (las opciones de un
  // indicador, `ind:…`); el panel que lo contiene es otro `aside` sin `h-full`.
  const aside = [...doc.querySelectorAll("aside")].find(
    (a) => a.classList.contains("h-full") && a.querySelector('select option[value^="ind:"]'),
  );
  if (!aside) return null;
  const hijo = (sel) => [...aside.children].find((c) => c.matches(sel)) ?? null;
  const cabecera = hijo("header");
  // El «ver …» de la cabecera: el botón al lado de la ruta (no el de copiar el código).
  const entrar = cabecera
    ? [...cabecera.querySelectorAll("button")].find((b) => !b.matches('[data-testid="inspector-copiar-codigo"]') && /→\s*$/.test(b.textContent ?? ""))
    : null;
  const campos = [];
  for (const fila of aside.querySelectorAll("div.grid > div.contents")) {
    const celdas = [...fila.children].map((c) => texto(c) ?? "").filter((c) => c !== "" && c !== "×");
    if (celdas.length > 0) campos.push(celdas.join(" | "));
  }
  const secciones = {};
  for (const s of aside.querySelectorAll('section[data-testid^="inspector-seccion-"]')) {
    const id = s.getAttribute("data-testid").slice("inspector-seccion-".length);
    const lista = s.querySelector("ul");
    if (lista) {
      const filas = [...lista.querySelectorAll(":scope > li")];
      const cab = s.querySelector("div.sticky");
      secciones[id] = {
        cabecera: texto(cab),
        n: filas.length,
        filas: filas.slice(0, maxFilas).map((li) => [...li.children].map((c) => texto(c) ?? "").join(" | ")),
      };
    } else {
      secciones[id] = texto(s);
    }
  }
  const gobierno = aside.querySelector('[data-testid="inspector-gobierno-en"]');
  // La ficha del módulo histórico (fase 6, H0): «Historia» de la entidad enfocada y lo que dice cada
  // fuente de la seleccionada. Solo si están: las vistas sin ellas leen lo mismo que antes.
  const historia = texto(aside.querySelector('[data-testid="inspector-historia"]'));
  const fuentesEntidad = texto(aside.querySelector('[data-testid="fuentes-entidad"]'));
  return {
    ...(historia !== null ? { historia } : {}),
    ...(fuentesEntidad !== null ? { fuentesEntidad } : {}),
    vacio: texto(hijo("p")),
    volver: texto(hijo("button")),
    nombre: texto(cabecera?.querySelector("h2")),
    codigo: aside.querySelector('[data-testid="inspector-copiar-codigo"]')?.getAttribute("aria-label") ?? null,
    entrar: texto(entrar),
    campos,
    secciones,
    gobierno: texto(gobierno),
  };
}
