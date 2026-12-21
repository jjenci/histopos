// ─────────────────────────────────────────────────────────────────────────────
// Lo que se lee de los PANELES en pantalla, para las vistas del comparador que lo piden (`paneles: true`
// en `vistas-comparar.json`; fase 5, P0b): la pestaña abierta del Panel de datos (Reparto, Pactos,
// Editar, Series…) y la sección abierta del raíl (Escenarios, Grupos…), cada una con su texto, línea a
// línea, y sus gráficos (el hemiciclo, las líneas de Series): el `aria-label` de cada SVG, sus rótulos y
// sus marcas (el trazo y el color de cada línea, el color de cada escaño). La instantánea del gancho
// (`window.__dmVista()`) no trae nada de esto: ni los escaños del reparto, ni las coaliciones de Pactos,
// ni las líneas de Series.
//
// Se lee del DOM y NO del gancho a propósito, como el Inspector (`inspectorDom.mjs`) y las fichas
// (`fichasDom.mjs`): corre igual en los dos lados aunque el lado A no sepa nada de esto. Se agarra a lo
// que se pinta desde antes de la fase 5: el `aside` con las dos familias de pestañas (sus `role="group"`,
// la activa con `aria-pressed`) y el panel del raíl (el `nav` de las secciones y la `section` de al lado).
// Sin textos de la interfaz: vale en `/en`. Una función sin dependencias: Playwright la serializa a la
// página (`page.evaluate`).
// ─────────────────────────────────────────────────────────────────────────────

/** Marcas de un gráfico que entran (las demás se cuentan). */
export const MARCAS_GRAFICO = 400;
/** Líneas de texto de un panel que entran (las demás se cuentan). */
export const LINEAS_PANEL = 400;

/**
 * Lee de `doc` (por defecto, el documento de la página) la pestaña abierta del Panel de datos
 * (`panel`) y la sección abierta del raíl (`seccion`); cada una `undefined` si no está a la vista. Los
 * topes por defecto se escriben aquí (`LINEAS_PANEL`, `MARCAS_GRAFICO`): en la página no hay otro
 * ámbito que el de la función.
 */
export function leerPanelesDom(doc = globalThis.document, maxLineas = 400, maxMarcas = 400) {
  const plegar = (s) => {
    const t = s?.replace(/\s+/g, " ").trim();
    return t ? t : null;
  };
  // El texto que se ve, trozo a trozo y en orden: cada nodo de texto con su elemento visible
  // (`checkVisibility`), fuera de los desplegables (sus opciones no se ven; lo elegido va en
  // `controles`) y de los gráficos (van en `graficos`). Los trozos de más se cuentan.
  const lineas = (el) => {
    const ls = [];
    const paseo = doc.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */);
    for (let n = paseo.nextNode(); n; n = paseo.nextNode()) {
      const padre = n.parentElement;
      if (!padre || padre.closest("select, svg")) continue;
      if (typeof padre.checkVisibility === "function" && !padre.checkVisibility()) continue;
      const t = plegar(n.textContent);
      if (t !== null) ls.push(t);
    }
    return ls.length > maxLineas ? [...ls.slice(0, maxLineas), `… (${ls.length} trozos)`] : ls;
  };
  // Los controles con valor (deslizadores, desplegables, números): su valor no está en el texto.
  const controles = (el) =>
    [...el.querySelectorAll("input, select")]
      .filter((c) => c.type !== "hidden")
      .map((c) => {
        const valor = c.tagName === "SELECT" ? (plegar(c.selectedOptions[0]?.textContent) ?? c.value) : c.type === "checkbox" || c.type === "radio" ? String(c.checked) : c.value;
        return `${c.tagName === "SELECT" ? "select" : c.type}=${valor}`;
      });
  // Un número de un atributo SVG con dos decimales: el mismo dibujo no difiere en el ruido.
  const num = (s) => (s ?? "").replace(/-?\d+\.\d+/g, (x) => String(Math.round(Number(x) * 100) / 100));
  const grafico = (svg) => {
    const marcas = [];
    for (const m of svg.querySelectorAll("path, circle, rect, line, polyline, polygon")) {
      const fill = m.getAttribute("fill") ?? m.style?.fill ?? "";
      const stroke = m.getAttribute("stroke") ?? m.style?.stroke ?? "";
      const forma =
        m.tagName === "path" ? `d=${num(m.getAttribute("d"))}`
        : m.tagName === "circle" ? ""
        : m.tagName === "rect" ? `${num(m.getAttribute("x"))},${num(m.getAttribute("y"))} ${num(m.getAttribute("width"))}×${num(m.getAttribute("height"))}`
        : m.tagName === "polyline" || m.tagName === "polygon" ? `p=${num(m.getAttribute("points"))}`
        : `${num(m.getAttribute("x1"))},${num(m.getAttribute("y1"))}→${num(m.getAttribute("x2"))},${num(m.getAttribute("y2"))}`;
      marcas.push(`${m.tagName}${fill ? ` fill=${fill}` : ""}${stroke ? ` stroke=${stroke}` : ""}${forma ? ` ${forma}` : ""}`);
    }
    // Las seguidas iguales (los escaños de un mismo partido), juntas: «circle fill=#… ×121».
    const juntas = [];
    for (const m of marcas) {
      const ultima = juntas[juntas.length - 1];
      if (ultima && ultima.m === m) ultima.n++;
      else juntas.push({ m, n: 1 });
    }
    const lista = juntas.map((j) => (j.n > 1 ? `${j.m} ×${j.n}` : j.m));
    return {
      etiqueta: plegar(svg.getAttribute("aria-label")),
      textos: [...svg.querySelectorAll("text")].map((t) => plegar(t.textContent) ?? ""),
      marcas: lista.length > maxMarcas ? [...lista.slice(0, maxMarcas), `… (${lista.length} marcas)`] : lista,
    };
  };
  const leer = (el) => ({
    texto: lineas(el),
    controles: controles(el),
    // Los iconos (lucide, sin `aria-label` ni rótulos) no son gráficos.
    graficos: [...el.querySelectorAll("svg")].filter((s) => s.getAttribute("role") === "img" || s.querySelector("text, circle")).map(grafico),
  });

  // El Panel de datos: el `aside` con las dos familias de pestañas; lo que pinta, lo que va tras la
  // fila de las pestañas.
  const grupos = [...doc.querySelectorAll('aside [role="group"]')];
  const aside = grupos[0]?.closest("aside") ?? null;
  let panel;
  if (aside) {
    const activa = grupos.flatMap((g) => [...g.querySelectorAll('button[aria-pressed="true"]')])[0];
    const cabecera = [...aside.children].find((c) => c.contains(grupos[0]));
    const cuerpo = [...aside.children].filter((c) => c !== cabecera && c.getAttribute("role") !== "separator");
    const leidos = cuerpo.map(leer);
    panel = {
      pestana: plegar(activa?.textContent),
      texto: leidos.flatMap((l) => l.texto),
      controles: leidos.flatMap((l) => l.controles),
      graficos: leidos.flatMap((l) => l.graficos),
    };
  }

  // La sección abierta del raíl: la `section` que va junto al `nav` de las secciones.
  const nav = [...doc.querySelectorAll("nav")].find((n) => n.parentElement?.querySelector(":scope > section"));
  const seccionEl = nav?.parentElement?.querySelector(":scope > section") ?? null;
  const seccion = seccionEl ? leer(seccionEl) : undefined;

  return { panel, seccion };
}
