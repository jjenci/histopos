// Foto del catálogo de indicadores para los tests dorados de agregación.
//
// Lee la BD (solo SELECT) y escribe `lib/__tests__/fixtures/catalogo-indicadores.json`,
// que es lo que leen `agregacionDorada.test.ts` y el CI, que no tiene BD. Contiene:
//   · por código de `indicadores.indicador`: su `expresion_defecto` y las expresiones
//     distintas que sirve `indicadores.catalogo_variante`;
//   · los alias de `indicadores.indicador_alias`;
//   · los valores del eje `normalizacion` de `indicadores.dimension_valor`.
//
// Todo va ordenado (claves de objeto, expresiones y listas), así que dos fotos de la
// misma BD son idénticas. La fecha de la cabecera no cuenta: si lo único que cambiaría
// es la fecha, el fichero no se reescribe.
//
// Uso, desde `web/` y sin leer credenciales (las pasa Docker a la variable DATABASE_URL):
//   docker run --rm --user 1001:1001 -e HOME=/tmp --network datamaps_net \
//     --env-file <repo>/.env --env-file <repo>/.env.web-prod \
//     -v <checkout>:/repo -w /repo/web node:22-alpine node scripts/nucleo/foto-catalogo.mjs
// Después: `vitest run -u lib/__tests__/agregacionDorada.test.ts` y revisar el diff.
//
// Con `--fuentes` (fase 6, H0) no toca la foto: escribe en `trinquete/vocabulario.json` el bloque
// `fuentes` de la regla `nucleo/literal-fuente`, los ids de fuente y de cartografía de la BD
// (`raw.raw_sources`, `world.source`, `hist.interpretation` por su `key` y `geo.cartografia`), menos
// los de `fuentes.excluidas` (ids que también son otra cosa en el código). Lo demás del vocabulario
// se queda como está.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import postgres from "postgres";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const RUTA_FOTO = path.resolve(AQUI, "../../lib/__tests__/fixtures/catalogo-indicadores.json");
const RUTA_VOCABULARIO = path.resolve(AQUI, "../../trinquete/vocabulario.json");

const REGENERAR =
  "docker run --rm --user 1001:1001 -e HOME=/tmp --network datamaps_net --env-file <repo>/.env " +
  "--env-file <repo>/.env.web-prod -v <checkout>:/repo -w /repo/web node:22-alpine " +
  "node scripts/nucleo/foto-catalogo.mjs";

/** Copia con las claves de todos los objetos ordenadas (las listas conservan su orden). */
export function ordenarClaves(v) {
  if (Array.isArray(v)) return v.map(ordenarClaves);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, ordenarClaves(v[k])]),
    );
  }
  return v;
}

const canonico = (v) => JSON.stringify(ordenarClaves(v));

/**
 * El contenido comparable de la foto (sin cabecera), leído de la BD con `sql`.
 * Solo SELECT.
 */
export async function leerCatalogo(sql) {
  // Sin las medidas de un dominio (fase 5: las electorales de la migración 180, con `dominio`; la
  // foto es la del catálogo del núcleo). `to_jsonb(i) ->> 'dominio'` es NULL sin la columna.
  const indicadores = await sql`
    SELECT i.codigo, i.expresion_defecto FROM indicadores.indicador i
     WHERE to_jsonb(i) ->> 'dominio' IS NULL ORDER BY i.codigo`;
  const variantes = await sql`
    SELECT DISTINCT indicador, dimensiones FROM indicadores.catalogo_variante`;
  const alias = await sql`
    SELECT a.codigo_viejo, a.codigo, a.dimensiones FROM indicadores.indicador_alias a
     WHERE NOT EXISTS (SELECT 1 FROM indicadores.indicador i
                        WHERE i.codigo = a.codigo AND to_jsonb(i) ->> 'dominio' IS NOT NULL)
     ORDER BY a.codigo_viejo`;
  const normalizacion = await sql`
    SELECT valor FROM indicadores.dimension_valor WHERE dimension = 'normalizacion' ORDER BY valor`;

  const porCodigo = new Map();
  for (const f of indicadores) porCodigo.set(f.codigo, { expresion_defecto: f.expresion_defecto ?? {}, expresiones: new Set() });
  for (const v of variantes) {
    // Una variante de un código que no está en `indicador` no debería existir (FK), pero
    // si la hubiera se ve en la foto en vez de perderse.
    if (!porCodigo.has(v.indicador)) porCodigo.set(v.indicador, { expresion_defecto: null, expresiones: new Set() });
    porCodigo.get(v.indicador).expresiones.add(canonico(v.dimensiones ?? {}));
  }

  const salida = {};
  for (const codigo of [...porCodigo.keys()].sort()) {
    const { expresion_defecto, expresiones } = porCodigo.get(codigo);
    salida[codigo] = {
      expresion_defecto,
      expresiones: [...expresiones].sort().map((s) => JSON.parse(s)),
    };
  }

  return ordenarClaves({
    alias: Object.fromEntries(alias.map((a) => [a.codigo_viejo, { codigo: a.codigo, dimensiones: a.dimensiones }])),
    indicadores: salida,
    normalizacion: normalizacion.map((n) => n.valor),
  });
}

/** Los ids de fuente y de cartografía de la BD, ordenados y sin repetir. Solo SELECT. */
export async function leerIdsFuentes(sql) {
  const filas = await sql`
    SELECT source_id AS id FROM raw.raw_sources
    UNION SELECT source_id FROM world.source
    UNION SELECT key FROM hist.interpretation
    UNION SELECT id FROM geo.cartografia`;
  return [...new Set(filas.map((f) => f.id))].sort();
}

/** El bloque `fuentes` del vocabulario: los ids de la BD menos los excluidos. Pura. */
export function bloqueFuentes(ids, previo = {}) {
  const excluidas = [...(previo.excluidas ?? [])].sort();
  return {
    origen:
      previo.origen ??
      "ids de raw.raw_sources, world.source, hist.interpretation (key) y geo.cartografia, menos los de excluidas (ids que también son otra cosa en el código); los regenera scripts/nucleo/foto-catalogo.mjs --fuentes",
    ids: ids.filter((id) => !excluidas.includes(id)),
    excluidas,
  };
}

async function escribirFuentes(sql) {
  const vocabulario = JSON.parse(readFileSync(RUTA_VOCABULARIO, "utf8"));
  const fuentes = bloqueFuentes(await leerIdsFuentes(sql), vocabulario.fuentes);
  writeFileSync(RUTA_VOCABULARIO, `${JSON.stringify({ ...vocabulario, fuentes }, null, 2)}\n`);
  console.log(`vocabulario.json: ${fuentes.ids.length} ids de fuente (${fuentes.excluidas.length} excluidos).`);
}

export async function leerMigracion(sql) {
  const [f] = await sql`SELECT max(version)::int AS version FROM public.schema_migrations`;
  return f?.version ?? null;
}

/** Texto del fichero: cabecera + contenido, con salto de línea final. */
export function serializar(cabecera, contenido) {
  return JSON.stringify({ cabecera, ...contenido }, null, 2) + "\n";
}

/** El contenido comparable de un fichero de foto ya escrito (sin la fecha). */
export function sinFecha(texto) {
  const foto = JSON.parse(texto);
  const cabecera = { ...(foto.cabecera ?? {}) };
  delete cabecera.fecha;
  return canonico({ ...foto, cabecera });
}

async function principal() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL no está definida (pásala con --env-file, no la imprimas)");
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    if (process.argv.includes("--fuentes")) return await escribirFuentes(sql);
    const contenido = await leerCatalogo(sql);
    const cabecera = {
      fecha: new Date().toISOString().slice(0, 10),
      migracion: await leerMigracion(sql),
      regenerar: REGENERAR,
    };
    const texto = serializar(cabecera, contenido);
    let previo = null;
    try {
      previo = readFileSync(RUTA_FOTO, "utf8");
    } catch {
      // No había foto.
    }
    const n = Object.keys(contenido.indicadores).length;
    const nExpr = Object.values(contenido.indicadores).reduce((s, i) => s + i.expresiones.length, 0);
    if (previo !== null && sinFecha(previo) === sinFecha(texto)) {
      console.log(`Sin cambios (${n} códigos, ${nExpr} expresiones); no se reescribe.`);
      return;
    }
    writeFileSync(RUTA_FOTO, texto);
    console.log(
      `Escrita ${path.relative(process.cwd(), RUTA_FOTO)}: migración ${cabecera.migracion}, ${n} códigos, ` +
        `${nExpr} expresiones, ${Object.keys(contenido.alias).length} alias, ` +
        `${contenido.normalizacion.length} valores de normalización.`,
    );
  } finally {
    await sql.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
