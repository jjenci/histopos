// Fixtures del reparto con la regla como dato (generalización, fase 5, P4; decisión 9).
//
// Lee de la BD (solo SELECT) lo publicado de cada elección cargada en las tablas genéricas (178) y
// su regla (`elections.v_regla_circunscripcion`, `elections.regla_reparto`), y escribe:
//   · `lib/dominios/electoral/__tests__/fixtures/reparto/<eleccion>.json`: la regla, las
//     candidaturas (con su partido canónico) y, por circunscripción, magnitud, participación, votos y
//     escaños publicados por candidatura (vuelta 1, tier 1);
//   · `…/fixtures/reparto/veredictos.tsv`: una fila por elección con el veredicto ANOTADO. El script
//     conserva lo anotado de las elecciones que ya estaban y pone `pendiente` en las nuevas: el
//     veredicto lo escribe una persona, y `reglaReproduceEscanos.test.ts` lo compara con el calculado.
//
// El ámbito de la barrera se traduce aquí a las palabras del motor (`AmbitoBarrera`, `motor/reparto.ts`):
// `circunscripcion` → `cada_circunscripcion`, `nacional` → `total`; `regional` y lo que no se conozca
// pasan tal cual (el motor los da por no soportados).
//
// Uso, desde `web/` y sin leer credenciales (las pasa Docker a la variable DATABASE_URL):
//   docker run --rm --cpus 4 --user 1001:1001 -e HOME=/tmp --network datamaps_net \
//     --env-file <repo>/.env --env-file <repo>/.env.web-prod \
//     -v <checkout>:/repo -w /repo/web node:22-alpine node scripts/electoral/volcar-reparto.mjs
// Después: `vitest run lib/dominios/electoral/__tests__/reglaReproduceEscanos.test.ts` y revisar el diff.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(AQUI, "../../lib/dominios/electoral/__tests__/fixtures/reparto");
const TSV = path.join(DIR, "veredictos.tsv");
const CABECERA = ["eleccion", "jurisdiccion", "veredicto", "diferencias", "fijas"];

/** Lo anotado hasta ahora: eleccion → fila. */
function leerVeredictos() {
  if (!existsSync(TSV)) return new Map();
  const [, ...filas] = readFileSync(TSV, "utf8").trim().split("\n");
  return new Map(
    filas.map((l) => {
      const c = l.split("\t");
      return [c[0], Object.fromEntries(CABECERA.map((k, i) => [k, c[i] ?? ""]))];
    }),
  );
}

const ordenar = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => Number(a) - Number(b) || (a < b ? -1 : 1)));

/** JSON con una circunscripción (y una candidatura) por línea: diffs legibles sin 15.000 líneas. */
function escribirJson(f, e) {
  const linea = (x) => JSON.stringify(x);
  const cand = Object.entries(e.candidaturas).map(([k, v]) => `    ${linea(k)}: ${linea(v)}`);
  const texto = [
    "{",
    `  "eleccion": ${linea(e.eleccion)},`,
    `  "jurisdiccion": ${linea(e.jurisdiccion)},`,
    `  "fecha": ${linea(e.fecha)},`,
    `  "regla": ${linea(e.regla)},`,
    `  "candidaturas": {\n${cand.join(",\n")}\n  },`,
    `  "circunscripciones": [\n${e.circunscripciones.map((c) => `    ${linea(c)}`).join(",\n")}\n  ]`,
    "}",
    "",
  ].join("\n");
  writeFileSync(f, texto);
}

async function volcar(sql, eleccion) {
  const [regla] = await sql`
    SELECT r.metodo, r.umbral_pct::float8 AS umbral_pct, r.umbral_base,
           CASE r.umbral_ambito WHEN 'circunscripcion' THEN 'cada_circunscripcion'
                                WHEN 'nacional' THEN 'total' ELSE r.umbral_ambito END AS umbral_ambito
      FROM elections.eleccion e
      JOIN elections.regla_reparto r
        ON r.jurisdiccion_id = e.jurisdiccion_id AND e.fecha >= r.vigente_desde
       AND (r.vigente_hasta IS NULL OR e.fecha < r.vigente_hasta)
     WHERE e.id = ${eleccion.id}`;
  const circs = await sql`
    SELECT v.entidad_id::text AS clave, en.nombre, v.escanos::int AS magnitud, v.metodo,
           p.censo::int AS censo, p.votantes::int AS votantes, p.votos_validos::int AS validos,
           p.votos_blancos::int AS blancos, p.votos_nulos::int AS nulos
      FROM elections.v_regla_circunscripcion v
      JOIN geo.entidad en ON en.id = v.entidad_id
      LEFT JOIN elections.participacion p
        ON p.eleccion_id = v.eleccion_id AND p.entidad_id = v.entidad_id AND p.tier = v.tier AND p.vuelta = 1
     WHERE v.eleccion_id = ${eleccion.id} AND v.tier = 1
     ORDER BY v.entidad_id`;
  const res = await sql`
    SELECT r.entidad_id::text AS clave, r.candidatura_id::text AS candidatura, r.votos::int AS votos,
           r.escanos::int AS escanos
      FROM elections.resultado r
     WHERE r.eleccion_id = ${eleccion.id} AND r.vuelta = 1 AND r.tier = 1
     ORDER BY r.entidad_id, r.candidatura_id`;
  const cands = await sql`
    SELECT c.id::text AS id, c.sigla_local, pc.sigla AS partido
      FROM elections.candidatura c
      JOIN elections.partido p ON p.id = c.partido_id
      JOIN elections.partido pc ON pc.id = COALESCE(p.canonico_id, p.id)
     WHERE c.eleccion_id = ${eleccion.id}
       AND c.id IN (SELECT candidatura_id FROM elections.resultado WHERE eleccion_id = ${eleccion.id})
     ORDER BY c.id`;

  const porClave = new Map(circs.map((c) => [c.clave, { ...c, votos: {}, escanos: {} }]));
  for (const r of res) {
    const c = porClave.get(r.clave);
    if (!c) throw new Error(`${eleccion.id}: resultado en ${r.clave} sin circunscripción en v_regla_circunscripcion`);
    c.votos[r.candidatura] = r.votos;
    if (r.escanos) c.escanos[r.candidatura] = r.escanos;
  }
  const circunscripciones = [...porClave.values()].map((c) => ({
    clave: c.clave,
    nombre: c.nombre,
    magnitud: c.magnitud,
    // El método propio solo si difiere del de la regla (como en la vista).
    ...(regla && c.metodo !== regla.metodo ? { metodo: c.metodo } : {}),
    censo: c.censo,
    votantes: c.votantes,
    validos: c.validos,
    blancos: c.blancos,
    nulos: c.nulos,
    votos: ordenar(c.votos),
    escanos: ordenar(c.escanos),
  }));
  return {
    eleccion: eleccion.id,
    jurisdiccion: eleccion.jurisdiccion_id,
    fecha: eleccion.fecha,
    regla: regla
      ? { metodo: regla.metodo, umbralPct: regla.umbral_pct, umbralAmbito: regla.umbral_ambito, umbralBase: regla.umbral_base }
      : null,
    candidaturas: Object.fromEntries(cands.map((c) => [c.id, { sigla: c.sigla_local, partido: c.partido }])),
    circunscripciones,
  };
}

async function main() {
  const sql = postgres(process.env.DATABASE_URL, { max: 1, idle_timeout: 5 });
  try {
    const elecciones = await sql`
      SELECT e.id, e.jurisdiccion_id, e.fecha::text AS fecha
        FROM elections.eleccion e
       WHERE EXISTS (SELECT 1 FROM elections.resultado r WHERE r.eleccion_id = e.id)
       ORDER BY e.fecha, e.id`;
    mkdirSync(DIR, { recursive: true });
    const anotados = leerVeredictos();
    const filas = [];
    for (const e of elecciones) {
      const datos = await volcar(sql, e);
      escribirJson(path.join(DIR, `${e.id}.json`), datos);
      const previa = anotados.get(e.id);
      filas.push(
        previa ?? { eleccion: e.id, jurisdiccion: e.jurisdiccion_id ?? "", veredicto: "pendiente", diferencias: "", fijas: "" },
      );
      console.log(`${e.id}: ${datos.circunscripciones.length} circunscripciones, ${Object.keys(datos.candidaturas).length} candidaturas`);
    }
    writeFileSync(TSV, [CABECERA, ...filas.map((f) => CABECERA.map((k) => f[k]))].map((l) => l.join("\t")).join("\n") + "\n");
  } finally {
    await sql.end();
  }
}

await main();
