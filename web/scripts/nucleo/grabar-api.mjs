#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Graba respuestas REALES de la API como fixtures de los tests dorados del núcleo
// (`lib/__tests__/fixtures/api/`). Solo hace GET: no escribe nada en el servidor.
//
// Uso (desde un contenedor en la red de Docker, contra la producción local, que sirve
// el mismo código de API que `main`; Node solo vive en Docker):
//
//   docker run --rm --user 1001:1001 --network datamaps_net -v <checkout>:/repo -w /repo/web \
//     node:22-alpine node scripts/nucleo/grabar-api.mjs http://datamaps-web-prod:3000 \
//     '/api/ubicaciones?nivel=0&campos=padre&propios=2' '/api/ubicaciones?nivel=-1'
//
// Cada ruta se guarda en `<nombre>.json`: la ruta sin `/api/`, con `/` → `-` y la
// consulta como `__clave=valor` (`/api/ubicaciones?nivel=-1` → `ubicaciones__nivel=-1.json`).
// JSON con sangría de 2 y salto final.
//
// `--destino <dir>` (primer argumento, opcional): otra carpeta de `lib/__tests__/fixtures/` en vez de
// `api/`. La usó el dorado electoral (fase 5, P0): los resultados por provincias y la baseline del
// simulador de las 10 generales están en `fixtures/electoral/` (`doradoElectoral.test.ts`), grabados de
// las rutas viejas antes de borrarlas (P11); ya no se pueden regrabar (el «antes» queda congelado):
//
//   … node scripts/nucleo/grabar-api.mjs --destino <dir> http://datamaps-web-prod:3000 '<ruta>' …
//
// Estabilidad: las listas que el servidor devuelve SIN `ORDER BY` (y cuyo orden no
// significa nada) se ordenarían aquí, para que regenerar sin cambios en la BD no dé diff.
// Hoy ninguna: las aristas de `/api/hierarchy` lo eran, y la ruta se fue (fase 3, C9b); las de
// `/api/ubicaciones` salen ordenadas por el servidor. Si una lista repite identidad, el script
// falla en vez de reordenar.
//
// Tras regenerar, los dorados que leen estas fixtures cambian a propósito: regenéralos
// también (`vitest run -u lib/__tests__/jerarquiaDorada.test.tsx`) y revisa el diff.
// ─────────────────────────────────────────────────────────────────────────────

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../lib/__tests__/fixtures");
let DESTINO = path.join(FIXTURES, "api");

/** Ruta (sin consulta) → campos cuyo array se ordena, con su clave de identidad. */
const LISTAS_SIN_ORDEN = {};

function uso(msg) {
  if (msg) console.error(`grabar-api: ${msg}`);
  console.error("uso: node scripts/nucleo/grabar-api.mjs [--destino <dir de fixtures>] <base http(s)> /api/<ruta>[?consulta] …");
  process.exit(2);
}

export function nombreFixture(ruta) {
  const u = new URL(ruta, "http://x");
  const base = u.pathname.replace(/^\/api\//, "").replace(/\/+$/, "").replaceAll("/", "-");
  const consulta = [...u.searchParams].map(([k, v]) => `__${k}=${v}`).join("");
  return `${base}${consulta}.json`.replace(/[^A-Za-z0-9_.=,-]/g, "_");
}

const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function estabilizar(ruta, cuerpo) {
  const reglas = LISTAS_SIN_ORDEN[new URL(ruta, "http://x").pathname];
  if (!reglas) return cuerpo;
  const out = { ...cuerpo };
  for (const [campo, identidad] of Object.entries(reglas)) {
    const lista = cuerpo[campo];
    if (!Array.isArray(lista)) throw new Error(`${ruta}: «${campo}» no es una lista`);
    const vistos = new Set();
    for (const el of lista) {
      const id = identidad(el);
      if (vistos.has(id)) {
        throw new Error(`${ruta}: «${campo}» repite ${JSON.stringify(id)}; su orden importa y no se reordena`);
      }
      vistos.add(id);
    }
    out[campo] = [...lista].sort((a, b) => comparar(JSON.stringify(a), JSON.stringify(b)));
  }
  return out;
}

/**
 * El texto EXACTO del fixture de `ruta` con la respuesta `cuerpo` (ya leída como JSON). Lo usa
 * también la red de paridad (`paridad.mjs comparar`) para comprobar que regrabar da el mismo
 * fichero byte a byte.
 */
export function textoFixture(ruta, cuerpo) {
  return `${JSON.stringify(estabilizar(ruta, cuerpo), null, 2)}\n`;
}

async function grabar(base, ruta) {
  const url = new URL(ruta, base);
  const r = await fetch(url, { method: "GET", headers: { accept: "application/json" } });
  if (r.status !== 200) throw new Error(`${url}: HTTP ${r.status}`);
  const tipo = r.headers.get("content-type") ?? "";
  if (!tipo.includes("application/json")) throw new Error(`${url}: content-type ${tipo}`);
  const fichero = path.join(DESTINO, nombreFixture(ruta));
  const texto = textoFixture(ruta, await r.json());
  await writeFile(fichero, texto);
  console.log(`${ruta} → ${path.relative(process.cwd(), fichero)} (${texto.length} B)`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--destino") {
    const dir = args[1] ?? "";
    if (!/^[a-z0-9_-]+$/i.test(dir)) uso(`--destino inválido: ${dir}`);
    DESTINO = path.join(FIXTURES, dir);
    args.splice(0, 2);
  }
  const [base, ...rutas] = args;
  if (!base || !/^https?:\/\//.test(base)) uso("falta la base http(s)");
  if (rutas.length === 0) uso("falta al menos una ruta");
  for (const r of rutas) if (!r.startsWith("/api/")) uso(`ruta fuera de /api/: ${r}`);
  await mkdir(DESTINO, { recursive: true });
  for (const r of rutas) await grabar(base, r);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`grabar-api: ${e.message}`);
    process.exit(1);
  });
}
