// Exportación de gráficos/datos (CSV + PNG desde un <svg>). Sin dependencias.

import { leerTokens } from "@/lib/ui/tokens";

export function triggerDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Un texto que parece número (con signo, miles/decimales en cualquiera de las dos
// convenciones, exponente o %): «-3.5», «+1.234,5», «-12 %». No es una fórmula.
const NUMERO = /^[+-]?\d[\d.,]*(?:[eE][+-]?\d+)?\s*%?$/;

/**
 * Celda de CSV. Dos cosas además de las comillas:
 *
 * - Inyección de fórmulas: Excel/Calc EJECUTAN una celda que empieza por `=`, `+`,
 *   `-` o `@` (también tras un tabulador o un retorno), y hay siglas reales que
 *   empiezan así («+MAS+»). A los TEXTOS se les antepone un apóstrofo, que la hoja
 *   de cálculo lee como «esto es texto». Los `number` no pasan por aquí y un texto
 *   que es un número negativo tampoco: «-3.5» tiene que seguir siendo un número.
 * - Se entrecomilla todo lo que lleve comilla, coma, punto y coma o salto de línea
 *   (`\r` incluido: suelto también parte la fila).
 */
export const celdaCsv = (c: unknown): string => {
  let str = String(c ?? "");
  if (typeof c === "string" && /^[=+\-@\t\r]/.test(str) && !NUMERO.test(str)) str = `'${str}`;
  return /[",\r\n;]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
};

/**
 * Texto de un CSV (separador coma, CRLF) a partir de cabecera + filas.
 *
 * El separador SIGUE siendo la coma: los valores salen crudos (`String(n)`, punto
 * decimal), no formateados en es-ES, así que no hay comas decimales sueltas; y un
 * texto que lleve coma va entrecomillado. Cambiar a `;` arreglaría el doble clic en
 * un Excel en español a costa de romper a quien lo lea como CSV estándar.
 *
 * Empieza por el BOM: sin él Excel abre el UTF-8 como ANSI y «Cádiz» sale «CÃ¡diz».
 */
export function textoCSV(header: string[], rows: Array<Array<unknown>>): string {
  return "\uFEFF" + [header, ...rows].map((r) => r.map(celdaCsv).join(",")).join("\r\n");
}

/** Construye y descarga un CSV (ver `textoCSV`). */
export function exportCSV(filename: string, header: string[], rows: Array<Array<unknown>>) {
  triggerDownload(new Blob([textoCSV(header, rows)], { type: "text/csv;charset=utf-8;" }), filename);
}

// ─── PNG de un gráfico ─────────────────────────────────────────────────────────

/**
 * Lo que el SVG suelto (el que se rasteriza, sin la hoja de estilos de la app) necesita
 * resuelto en cada elemento: el color y la tipografía que ponen las clases (`text-fg-subtle`,
 * `fill-current`, `text-2xs`), `currentColor` y las variables (`var(--surface-1)`). Sin esto,
 * los textos salían negros a 16 px y los anillos sin color: el PNG no conservaba el tema.
 */
const PROPIEDADES_RESUELTAS = [
  "fill",
  "stroke",
  "color",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "font-family",
  "font-size",
  "font-weight",
] as const;

/** Quien da el estilo computado de un elemento (en el navegador, `getComputedStyle`). */
export type LectorEstilo = (el: Element) => Pick<CSSStyleDeclaration, "getPropertyValue">;

const leerEstilo: LectorEstilo = (el) => getComputedStyle(el);

/**
 * Copia de `svg` con los colores y la tipografía computados escritos en línea en cada elemento,
 * `currentColor` sustituido por su color y sin clases. El original no se toca.
 */
export function svgResuelto(svg: SVGSVGElement, leer: LectorEstilo = leerEstilo): SVGSVGElement {
  const copia = svg.cloneNode(true) as SVGSVGElement;
  const origen = [svg, ...svg.querySelectorAll("*")];
  const destino = [copia, ...copia.querySelectorAll("*")];
  origen.forEach((el, i) => {
    const d = destino[i] as SVGElement | undefined;
    if (!d) return;
    const estilo = leer(el);
    const color = estilo.getPropertyValue("color").trim();
    const sinCurrent = (v: string) => (color ? v.replace(/currentcolor/gi, color) : v);
    for (const p of PROPIEDADES_RESUELTAS) {
      const v = estilo.getPropertyValue(p).trim();
      if (v && !(/currentcolor/i.test(v) && !color)) d.style.setProperty(p, sinCurrent(v));
    }
    // Un atributo `currentColor` que el estilo no resolvió (sin hoja de estilos) también.
    for (const a of ["fill", "stroke"]) {
      const v = d.getAttribute(a);
      if (v && /currentcolor/i.test(v) && color) d.setAttribute(a, sinCurrent(v));
    }
    d.removeAttribute("class");
  });
  return copia;
}

/** Lo que hace falta para rasterizar un gráfico: el SVG serializado, su tamaño y el fondo. */
export function svgParaPng(
  svg: SVGSVGElement,
  fallback = { w: 640, h: 360 },
  leer: LectorEstilo = leerEstilo,
): { xml: string; w: number; h: number; fondo: string } {
  const xml = new XMLSerializer().serializeToString(svgResuelto(svg, leer));
  const vb = svg.viewBox?.baseVal;
  return {
    xml,
    w: vb && vb.width ? vb.width : fallback.w,
    h: vb && vb.height ? vb.height : fallback.h,
    // El fondo del panel donde se ve (`--surface-1`), en el tema activo.
    fondo: leerTokens().surface1,
  };
}

/** Rasteriza un <svg> a PNG (2×, sobre `--surface-1` y con los colores del tema) y lo descarga. */
export function exportSvgPng(svg: SVGSVGElement | null, filename: string, fallback = { w: 640, h: 360 }) {
  if (!svg) return;
  const { xml, w, h, fondo } = svgParaPng(svg, fallback);
  const img = new Image();
  img.onload = () => {
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = fondo;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => { if (blob) triggerDownload(blob, filename); });
  };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
}

/** Descarga un FeatureCollection como .geojson. */
export function exportGeoJSON(filename: string, fc: unknown) {
  triggerDownload(
    new Blob([JSON.stringify(fc)], { type: "application/geo+json" }),
    filename,
  );
}
