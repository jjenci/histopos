#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Proxy MUTANTE de la red de la ruta de datos (generalización, fase 4, D0). Para demostrar que
// `paridad.mjs cruzar` ve lo que tiene que ver: se pone delante de un servidor, reenvía cada GET tal
// cual y, en las respuestas de VALORES de `/api/indicadores` (un objeto con `items`), aplica UNA
// mutación. `cruzar <servidor> <este proxy>` tiene que dar diferencia sin aprobar con cada una.
// Las mismas mutaciones las usa `lib/__tests__/paridadDatos.test.ts`, sin red.
//
//   docker run -d --name gen-d0-proxy --user 1001:1001 --network datamaps_net -v <checkout>:/repo \
//     -w /repo/web node:22-alpine node scripts/nucleo/mutar-dato.mjs <mutación> http://datamaps-web-prod:3000
//   docker run --rm --user 1001:1001 --network datamaps_net -v <checkout>:/repo -w /repo/web node:22-alpine \
//     node scripts/nucleo/paridad.mjs cruzar http://datamaps-web-prod:3000 http://gen-d0-proxy:3000 --solo 'ind-*'
//
// Mutaciones (`MUTACIONES`): el valor de la primera fila en su cifra significativa 12, la fuente, el
// dataset, el periodo, la licencia, una fila de más y una de menos. Solo hace GET al servidor.
// ─────────────────────────────────────────────────────────────────────────────

import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** La clave de la fila que añade `fila-de-mas`. */
export const CLAVE_MUTADA = "ZZ-MUTADA";

const conSufijo = (v) => (typeof v === "string" && v ? `${v}_mutada` : "mutada");

/** Una unidad en la cifra significativa 12 de `v` (≠ 0). */
export const unidadCifra12 = (v) => 10 ** (Math.floor(Math.log10(Math.abs(v))) - 11);

/**
 * Cada mutación: cuerpo de una respuesta de valores → el cuerpo mutado, o `null` si no se puede
 * aplicar a ese cuerpo (sin filas no hay valor que tocar ni fila que quitar). No toca el original.
 * @type {Record<string, (c: Record<string, any>) => Record<string, any> | null>}
 */
export const MUTACIONES = {
  "valor-cifra-12": (c) => {
    const i = c.items.findIndex((x) => typeof x.valor === "number" && Number.isFinite(x.valor) && x.valor !== 0);
    if (i < 0) return null;
    const items = c.items.map((x, j) => (j === i ? { ...x, valor: x.valor + unidadCifra12(x.valor) } : x));
    return { ...c, items };
  },
  fuente: (c) => ({ ...c, fuente: conSufijo(c.fuente) }),
  dataset: (c) => ({ ...c, dataset: conSufijo(c.dataset) }),
  periodo: (c) => ({
    ...c,
    periodo: /^\d{4}$/.test(String(c.periodo ?? "")) ? String(Number(c.periodo) - 1) : `${c.periodo ?? ""}-mutado`,
  }),
  licencia: (c) => ({
    ...c,
    licencia: c.licencia && typeof c.licencia === "object"
      ? { ...c.licencia, comercial: c.licencia.comercial !== true }
      : { fuente: "mutada", redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "mutada" },
  }),
  "fila-de-mas": (c) => ({
    ...c,
    items: [...c.items, { ...(c.items[0] ?? { valor: 1 }), clave: CLAVE_MUTADA }],
  }),
  "fila-de-menos": (c) => (c.items.length === 0 ? null : { ...c, items: c.items.slice(0, -1) }),
};

/** ¿Es el cuerpo de una respuesta de valores (lo que se muta)? */
export const esCuerpoDeValores = (c) =>
  c !== null && typeof c === "object" && !Array.isArray(c) && Array.isArray(c.items);

/**
 * Aplica la mutación `nombre` al cuerpo si es de valores; si no (o si no se puede aplicar), lo
 * devuelve igual.
 */
export function mutar(nombre, cuerpo) {
  const m = MUTACIONES[nombre];
  if (!m) throw new Error(`mutación desconocida: ${nombre} (hay ${Object.keys(MUTACIONES).join(", ")})`);
  return esCuerpoDeValores(cuerpo) ? (m(cuerpo) ?? cuerpo) : cuerpo;
}

/** El proxy: GET al servidor de detrás (sin gzip, para poder leer el JSON) y la respuesta, mutada si toca. */
function servir(nombre, detras, puerto) {
  let n = 0;
  http
    .createServer(async (req, res) => {
      try {
        if (req.method !== "GET") {
          res.writeHead(405).end();
          return;
        }
        const url = new URL(req.url ?? "/", detras);
        const r = await fetch(url, { headers: { accept: req.headers.accept ?? "*/*" }, signal: AbortSignal.timeout(300_000) });
        const texto = await r.text();
        const cabeceras = {};
        for (const k of ["content-type", "cache-control", "retry-after"]) {
          const v = r.headers.get(k);
          if (v) cabeceras[k] = v;
        }
        let salida = texto;
        if (url.pathname === "/api/indicadores" && /json/.test(cabeceras["content-type"] ?? "")) {
          try {
            const cuerpo = JSON.parse(texto);
            const mutado = mutar(nombre, cuerpo);
            if (mutado !== cuerpo) {
              salida = JSON.stringify(mutado);
              n++;
            }
          } catch {
            // No es JSON: va tal cual.
          }
        }
        res.writeHead(r.status, cabeceras).end(salida);
        console.log(`${r.status} ${url.pathname}${url.search.slice(0, 120)} (${n} mutadas)`);
      } catch (e) {
        res.writeHead(502, { "content-type": "text/plain" }).end(String(e));
      }
    })
    .listen(puerto, () => console.log(`proxy mutante «${nombre}» en :${puerto} → ${detras}`));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [nombre, detras, puerto = "3000"] = process.argv.slice(2);
  if (!nombre || !MUTACIONES[nombre] || !/^https?:\/\//.test(detras ?? "")) {
    console.error(`uso: node scripts/nucleo/mutar-dato.mjs <${Object.keys(MUTACIONES).join("|")}> <servidor http(s)> [puerto]`);
    process.exit(2);
  }
  servir(nombre, detras, Number(puerto));
}
