#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Graba el dorado electoral «nuevo» (generalización, fase 5, P2): de cada una de las 10 generales,
// lo que sirve `/api/datos` con el proveedor electoral por circunscripción (las medidas del bloque de
// la ruta vieja, borrada en P11, con votos, escaños y porcentaje abiertos por partido), en
// `lib/__tests__/fixtures/electoral/nuevo/<eleccion>.json`, y la magnitud de cada comunidad por la
// agregación del núcleo (`completar`; el país no se reconstruye desde debajo, herencia
// `sinReconstruirDesdeDebajoDelPais`), en `<eleccion>.ccaa.json`; y las siglas de los partidos que salen
// (id del eje `partido` → sigla, de `elections.partido`; solo lectura) en `nuevo/partidos.json`.
// `doradoElectoral.test.ts` rehace con ellos el resumen y exige que sea el viejo.
//
//   docker run --rm --cpus 4 --user 1001:1001 --network datamaps_net --env-file <repo>/.env \
//     --env-file <repo>/.env.web-prod -v <checkout>:/repo -w /repo/web node:22-alpine \
//     node scripts/electoral/dorado-nuevo.mjs http://<build>:3000
// ─────────────────────────────────────────────────────────────────────────────
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const base = process.argv[2];
if (!base) {
  console.error("uso: dorado-nuevo.mjs <base http>");
  process.exit(2);
}
const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../lib/__tests__/fixtures/electoral/nuevo");
const ELECCIONES = [
  "generales-1996-03-03", "generales-2000-03-12", "generales-2004-03-14", "generales-2008-03-09",
  "generales-2011-11-20", "generales-2015-12-20", "generales-2016-06-26", "generales-2019-04-28",
  "generales-2019-11-10", "generales-2023-07-23",
];
// Las de `MEDIDAS_DORADO` (`lib/__tests__/_doradoElectoral.ts`), en su orden.
const MEDIDAS = [
  { indicador: "votos", desglose: ["partido"] },
  { indicador: "escanos", desglose: ["partido"] },
  { indicador: "pct_votos", desglose: ["partido"] },
  { indicador: "escanos_en_juego" },
  { indicador: "censo_electoral" },
  { indicador: "votantes" },
  { indicador: "votos_validos" },
  { indicador: "votos_blancos" },
  { indicador: "votos_nulos" },
  { indicador: "participacion" },
];
const PAIS = "id:281531";

async function pedir(q, e) {
  const res = await fetch(`${base}/api/datos?${q}`);
  const txt = await res.text();
  if (res.status !== 200) throw new Error(`${e}: ${res.status} ${txt.slice(0, 300)}`);
  return JSON.parse(txt);
}

await mkdir(DIR, { recursive: true });
const partidos = new Set();
for (const e of ELECCIONES) {
  const q = [...MEDIDAS.map((m) => `m=${encodeURIComponent(JSON.stringify(m))}`),
    `ambito=${PAIS}`, "cartografia=ign_es", "nivel=provincia", `t=${e.slice(-10)}`].join("&");
  const r = await pedir(q, e);
  for (const s of r.series) if (s.dimensiones?.partido) partidos.add(s.dimensiones.partido);
  await writeFile(path.join(DIR, `${e}.json`), `${JSON.stringify(r)}\n`);
  const qc = [`m=${encodeURIComponent(JSON.stringify({ indicador: "escanos_en_juego" }))}`,
    `ambito=${PAIS}`, "cartografia=ign_es", "nivel=ccaa", "completar=1", `t=${e.slice(-10)}`].join("&");
  await writeFile(path.join(DIR, `${e}.ccaa.json`), `${JSON.stringify(await pedir(qc, e))}\n`);
  console.log(e, r.filas.s.length, "filas");
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const filas = await sql`SELECT id::text AS id, sigla FROM elections.partido WHERE id = ANY(${[...partidos].map(Number)}::int[]) ORDER BY id`;
await sql.end();
await writeFile(path.join(DIR, "partidos.json"), `${JSON.stringify(Object.fromEntries(filas.map((f) => [f.id, f.sigla])), null, 2)}\n`);
console.log("partidos:", filas.length);
