/**
 * Genera los activos estáticos del topo a partir de `lib/marca/topo`:
 *
 *   - `app/icon.svg`: el favicon (silueta), que Next sirve junto al `favicon.ico`.
 *   - `public/marca/topo-defecto.svg`: el isotipo completo (España hoy).
 *   - `public/marca/topo-<epoca>-<region>.svg`: una por combinación con dibujo distinto.
 *   - `public/marca/galeria.html`: todas las combinaciones, en claro y en oscuro, a
 *     tamaño de cabecera y grande, para revisar el dibujo (`/marca/galeria.html`).
 *
 *   pnpm marca
 *
 * Node ejecuta el TypeScript tal cual (`--experimental-strip-types`) con el hook de
 * `registrar.mjs` para los imports sin extensión. Por eso `lib/marca/topo` no usa `@/`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  EPOCAS,
  REGIONES,
  TEMA_DEFECTO,
  elegirTema,
  svgTopo,
  type TemaTopo,
} from "../../lib/marca/topo/index";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PUBLICO = join(RAIZ, "public", "marca");
mkdirSync(PUBLICO, { recursive: true });

/** Un año representativo de cada época, para la galería y los ficheros. */
const ANIO_DE_EPOCA = {
  prehistoria: -2500,
  antiguedad: -100,
  medieval: 1200,
  moderna: 1600,
  contemporanea: 1900,
  actual: 2024,
} as const;

/** Un país representativo de cada región (el que da la región en `regionDePais`). */
const PAIS_DE_REGION = {
  iberia: "ESP",
  mediterraneo: "ITA",
  europa: "FRA",
  "islas-britanicas": "GBR",
  americas: "MEX",
  oriente: "JPN",
  africa: "NGA",
  mundo: null,
} as const;

const escribir = (ruta: string, contenido: string) => {
  writeFileSync(ruta, contenido);
  console.log(`  ${ruta.slice(RAIZ.length + 1)}`);
};

console.log("Activos del topo:");
escribir(join(RAIZ, "app", "icon.svg"), svgTopo(TEMA_DEFECTO, { detalle: "silueta", idPrefijo: "icono" }) + "\n");
escribir(join(PUBLICO, "topo-defecto.svg"), svgTopo(TEMA_DEFECTO, { idPrefijo: "topo" }) + "\n");

const clave = (t: TemaTopo) => `${t.hallazgo}|${t.gorro}|${t.estratos}`;
const vistos = new Set<string>();
const celdas: string[] = [];
for (const epoca of EPOCAS) {
  for (const region of REGIONES) {
    const tema = elegirTema({ anio: ANIO_DE_EPOCA[epoca], iso3: PAIS_DE_REGION[region] });
    const id = `${epoca}-${region}`;
    if (!vistos.has(clave(tema))) {
      vistos.add(clave(tema));
      escribir(join(PUBLICO, `topo-${id}.svg`), svgTopo(tema, { idPrefijo: id }) + "\n");
    }
    celdas.push(
      `<figure>` +
        svgTopo(tema, { idPrefijo: `g-${id}`, alto: 116 }) +
        `<figcaption><b>${epoca}</b> · ${region}<br><small>${tema.hallazgo} · ${tema.gorro ?? "sin gorro"} · ${tema.estratos}</small></figcaption>` +
        `</figure>`,
    );
  }
}

const cabecera = EPOCAS.map((epoca) =>
  REGIONES.map((region) =>
    svgTopo(elegirTema({ anio: ANIO_DE_EPOCA[epoca], iso3: PAIS_DE_REGION[region] }), {
      idPrefijo: `c-${epoca}-${region}`,
      detalle: "compacto",
      alto: 22,
    }),
  ).join(""),
).join("");

const siluetas = [16, 32, 64]
  .map((alto) => svgTopo(TEMA_DEFECTO, { detalle: "silueta", idPrefijo: `s-${alto}`, alto }))
  .join("");

const seccion = (fondo: string, texto: string, nombre: string) =>
  `<section style="background:${fondo};color:${texto}">` +
  `<h2>${nombre}</h2>` +
  `<p class="fila"><span>Cabecera (22 px, compacto):</span>${cabecera}</p>` +
  `<p class="fila"><span>Favicon (silueta 16 · 32 · 64):</span>${siluetas}</p>` +
  `<div class="rejilla">${celdas.join("")}</div>` +
  `</section>`;

const galeria = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Galería del topo</title>
<style>
  body{margin:0;font:14px/1.4 system-ui,sans-serif}
  section{padding:24px 16px}
  h2{margin:0 0 12px;font-size:16px}
  .fila{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 12px}
  .fila span{opacity:.7;margin-right:6px}
  .rejilla{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px}
  figure{margin:0;text-align:center}
  figcaption{font-size:12px;opacity:.8;margin-top:4px}
</style></head><body>
<section style="background:#f4f5f7;color:#151c28;padding-bottom:0"><h1 style="margin:0;font-size:18px">El topo · ${EPOCAS.length} épocas × ${REGIONES.length} regiones</h1><p>Generado por <code>pnpm marca</code> desde <code>lib/marca/topo</code>. ${vistos.size} dibujos distintos.</p></section>
${seccion("#f4f5f7", "#151c28", "Tema claro")}
${seccion("#14171c", "#e6e9ee", "Tema oscuro")}
</body></html>
`;
escribir(join(PUBLICO, "galeria.html"), galeria);
