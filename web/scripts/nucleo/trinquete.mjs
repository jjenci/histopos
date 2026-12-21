// Trinquete «nada nuevo a medida» (docs/nucleo.md § 9): mide los casos a medida por fichero y
// mantiene `trinquete/a-medida.json`, la lista de ficheros donde las reglas `nucleo/*` no saltan
// (ver `trinquete/reglas.mjs`). La lista solo encoge.
//
// Mide con ESLint y una configuración mínima: el parser de TypeScript de eslint-config-next, las
// reglas en TODOS los ficheros de la app (salvo tests y diccionarios de i18n) y
// `allowInlineConfig: false`, para que un `eslint-disable` no esconda un caso.
//
// Uso, desde `web/` (en este PC, dentro de Docker: el host no tiene Node):
//   node scripts/nucleo/trinquete.mjs --medir               totales por regla y diferencias con la lista
//   node scripts/nucleo/trinquete.mjs --medir --comprobar   lo mismo, y sale con 1 si hay alguna
//   node scripts/nucleo/trinquete.mjs --bajar               reescribe la lista con lo medido (falla si algo sube)
//   node scripts/nucleo/trinquete.mjs --renombrar <a> <b>   tras `git mv a b` (rutas desde web/)
//   node scripts/nucleo/trinquete.mjs --comprobar-base <ref> [<ref>…]
//                                                           la lista contra la de cada <ref> (CI)
//   node scripts/nucleo/trinquete.mjs --inicial             crea la lista (falla si ya existe)
//   node scripts/nucleo/trinquete.mjs --vocabulario         regenera vocabulario.json desde la foto del catálogo
//                                                           (y las siglas desde el dorado electoral; las
//                                                           fuentes, de la BD: foto-catalogo.mjs --fuentes)

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ESLint } from "eslint";
import nextTs from "eslint-config-next/typescript";
import { CODIGO_APP, TESTS } from "../../eslint.config.mjs";
import {
  DICCIONARIOS,
  FUERA_DE_REGLA,
  PLUGIN_NUCLEO,
  REGLAS_NUCLEO,
  URL_A_MEDIDA,
  URL_VOCABULARIO,
  VOCABULARIO,
} from "../../trinquete/reglas.mjs";

export const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RUTA_A_MEDIDA = fileURLToPath(URL_A_MEDIDA);
const RUTA_FOTO = path.join(WEB, "lib/__tests__/fixtures/catalogo-indicadores.json");
const DIR_ELECTORAL = path.join(WEB, "lib/__tests__/fixtures/electoral");
/** Ruta de la lista desde la raíz del repo, para `git show <ref>:<ruta>`. */
const RUTA_GIT = "web/trinquete/a-medida.json";
export const REGLAS = Object.keys(REGLAS_NUCLEO);

/** @typedef {Record<string, Record<string, number>>} Recuento `{regla: {fichero: casos}}` */

const escribirJson = (ruta, v) => writeFileSync(ruta, `${JSON.stringify(v, null, 2)}\n`);

/**
 * `{regla: {fichero: n}}` con las reglas en su orden, los ficheros ordenados y sin ceros.
 * @param {Recuento} recuento
 * @returns {Recuento}
 */
export function ordenar(recuento) {
  /** @type {Recuento} */
  const out = {};
  for (const regla of REGLAS) {
    const porFichero = recuento[regla] ?? {};
    out[regla] = {};
    for (const f of Object.keys(porFichero).sort()) {
      if (porFichero[f] > 0) out[regla][f] = porFichero[f];
    }
  }
  return out;
}

/** @returns {Recuento} */
export function leerLista() {
  return JSON.parse(readFileSync(RUTA_A_MEDIDA, "utf8"));
}

/** Totales del informe § 7.6: por regla ficheros y casos, entradas y ficheros distintos. */
export function totales(recuento) {
  const porRegla = Object.fromEntries(
    REGLAS.map((r) => {
      const v = Object.values(recuento[r] ?? {});
      return [r, { ficheros: v.length, casos: v.reduce((a, b) => a + b, 0) }];
    }),
  );
  const entradas = REGLAS.reduce((a, r) => a + porRegla[r].ficheros, 0);
  const casos = REGLAS.reduce((a, r) => a + porRegla[r].casos, 0);
  const distintos = new Set(REGLAS.flatMap((r) => Object.keys(recuento[r] ?? {}))).size;
  return { porRegla, entradas, distintos, casos };
}

/**
 * Diferencias de `ahora` respecto a `antes` (`{regla: {fichero: n}}`): ficheros nuevos, recuentos
 * que suben y recuentos que bajan (un fichero que sale de la lista baja a 0).
 */
export function comparar(antes, ahora) {
  const nuevos = [];
  const suben = [];
  const bajan = [];
  for (const regla of REGLAS) {
    const a = antes[regla] ?? {};
    const b = ahora[regla] ?? {};
    for (const [f, n] of Object.entries(b)) {
      if (!(f in a)) nuevos.push(`${regla} · ${f}: ${n} (fichero nuevo en la lista)`);
      else if (n > a[f]) suben.push(`${regla} · ${f}: ${a[f]} → ${n}`);
    }
    for (const [f, n] of Object.entries(a)) {
      if ((b[f] ?? 0) < n) bajan.push(`${regla} · ${f}: ${n} → ${b[f] ?? 0}`);
    }
  }
  return { nuevos, suben, bajan };
}

/**
 * Recorre la app con las reglas y cuenta los casos por regla y fichero.
 * @returns {Promise<{ficheros: number, recuento: Recuento}>}
 */
export async function medir() {
  const parser = nextTs.find((c) => c.languageOptions?.parser)?.languageOptions.parser;
  if (!parser) throw new Error("trinquete: no encuentro el parser de eslint-config-next/typescript");
  const eslint = new ESLint({
    cwd: WEB,
    overrideConfigFile: true,
    allowInlineConfig: false,
    errorOnUnmatchedPattern: false,
    overrideConfig: [
      { ignores: [...TESTS, ...DICCIONARIOS] },
      {
        files: ["**/*.ts", "**/*.tsx", "**/*.js", "**/*.jsx", "**/*.mjs"],
        languageOptions: { parser, sourceType: "module" },
        plugins: { nucleo: PLUGIN_NUCLEO },
        rules: Object.fromEntries(
          Object.entries(REGLAS_NUCLEO).map(([r, op]) => [`nucleo/${r}`, ["error", ...op]]),
        ),
      },
      // Lo que cada regla deja fuera además (`literal-fuente`: los módulos de dominio).
      ...Object.entries(FUERA_DE_REGLA).map(([r, files]) => ({ files, rules: { [`nucleo/${r}`]: "off" } })),
    ],
  });
  // `components/**` → `components`: ESLint recorre el directorio con los `files` de arriba.
  const resultados = await eslint.lintFiles(CODIGO_APP.map((g) => g.replace(/\/\*\*$/, "")));
  /** @type {Recuento} */
  const recuento = {};
  const fallos = [];
  for (const r of resultados) {
    const f = path.relative(WEB, r.filePath).split(path.sep).join("/");
    for (const m of r.messages) {
      if (m.fatal || !m.ruleId) {
        fallos.push(`${f}:${m.line}: ${m.message}`);
        continue;
      }
      const regla = m.ruleId.replace(/^nucleo\//, "");
      recuento[regla] ??= {};
      recuento[regla][f] = (recuento[regla][f] ?? 0) + 1;
    }
  }
  if (fallos.length) throw new Error(`trinquete: ficheros que no se pueden analizar:\n${fallos.join("\n")}`);
  return { ficheros: resultados.length, recuento: ordenar(recuento) };
}

/**
 * Vocabulario desde la foto del catálogo: códigos y alias; los niveles, el bloque electoral y las
 * fuentes se quedan como están (las siglas las rehace `siglasConEscano`; las fuentes, de la BD,
 * `foto-catalogo.mjs --fuentes`).
 */
export function vocabularioDeFoto(
  foto,
  niveles = VOCABULARIO.niveles,
  electoral = VOCABULARIO.electoral,
  fuentes = VOCABULARIO.fuentes,
) {
  return {
    origen: VOCABULARIO.origen,
    regenerar: VOCABULARIO.regenerar,
    indicadores: [...new Set([...Object.keys(foto.indicadores), ...Object.keys(foto.alias)])].sort(),
    niveles: [...niveles].sort(),
    electoral,
    fuentes,
  };
}

/**
 * Las siglas del vocabulario electoral (fase 5, P0): las de los partidos con algún escaño en las
 * respuestas grabadas del dorado electoral (`/api/results` por provincias de las 10 generales), menos
 * las `excluidas` (siglas que también son otra cosa: `PA`, el código ISO de Panamá).
 */
export function siglasConEscano(dir = DIR_ELECTORAL, excluidas = VOCABULARIO.electoral.siglasExcluidas) {
  const siglas = new Set();
  for (const f of readdirSync(dir).filter((x) => /^results__.*__nivel=provincia__entidad=1\.json$/.test(x))) {
    for (const it of JSON.parse(readFileSync(path.join(dir, f), "utf8")).items) {
      for (const p of it.partidos) if (p.escanos > 0) siglas.add(p.sigla);
    }
  }
  for (const x of excluidas) siglas.delete(x);
  return [...siglas].sort();
}

function imprimirTotales(t, titulo) {
  console.log(titulo);
  for (const r of REGLAS) {
    console.log(`  ${r.padEnd(18)} ${String(t.porRegla[r].ficheros).padStart(4)} ficheros ${String(t.porRegla[r].casos).padStart(6)} casos`);
  }
  console.log(`  total: ${t.entradas} entradas en ${t.distintos} ficheros distintos, ${t.casos} casos`);
}

function imprimirDiferencias({ nuevos, suben, bajan }) {
  if (nuevos.length) console.log(`Ficheros nuevos con casos a medida (no entran: generaliza el núcleo):\n  ${nuevos.join("\n  ")}`);
  if (suben.length) console.log(`Recuentos que suben (no pueden subir):\n  ${suben.join("\n  ")}`);
  if (bajan.length) console.log(`Recuentos que bajan (ejecuta --bajar y sube el JSON):\n  ${bajan.join("\n  ")}`);
}

const git = (...args) =>
  execFileSync("git", args, { cwd: WEB, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** Renombrados entre `ref` y el árbol de trabajo, rutas desde web/: `{viejo: nuevo}`. */
function renombrados(ref) {
  const out = {};
  for (const linea of git("diff", "--name-status", "-M", "--relative", ref).split("\n")) {
    const [estado, viejo, nuevo] = linea.split("\t");
    if (estado?.startsWith("R") && nuevo) out[viejo] = nuevo;
  }
  return out;
}

/** La lista de hoy contra la de `ref`. Devuelve los fallos (vacío si encoge o se queda igual). */
function comprobarBase(ref, lista) {
  try {
    git("rev-parse", "--verify", "--quiet", `${ref}^{commit}`);
  } catch {
    return [`${ref}: no existe en este clon (¿falta fetch-depth o un git fetch de la base?)`];
  }
  let base;
  try {
    base = JSON.parse(git("show", `${ref}:${RUTA_GIT}`));
  } catch {
    console.log(`${ref}: no tiene ${RUTA_GIT}; es el primer commit con el trinquete, nada que comparar.`);
    return [];
  }
  // Un fichero movido con `git mv` y `--renombrar` cuenta como el mismo. Si la lista aún lleva
  // el nombre viejo, se compara con ese nombre: la lista no crece (el test de inventario ya
  // avisa de que no cuadra con el código).
  const mapa = renombrados(ref);
  /** @type {Recuento} */
  const baseRenombrada = {};
  for (const [regla, porFichero] of Object.entries(base)) {
    baseRenombrada[regla] = {};
    for (const [f, n] of Object.entries(porFichero)) {
      const sigue = f in (lista[regla] ?? {});
      baseRenombrada[regla][mapa[f] && !sigue ? mapa[f] : f] = n;
    }
  }
  // Una regla que la base aún no tiene (la añade este cambio: `literal-electoral`, fase 5, P0) entra
  // con lo de hoy como punto de partida; desde ahí, solo encoge.
  const reglasNuevas = REGLAS.filter((r) => !(r in base));
  if (reglasNuevas.length) console.log(`${ref}: reglas nuevas, sin base con la que comparar: ${reglasNuevas.join(", ")}`);
  const listaComparable = Object.fromEntries(Object.entries(lista).filter(([r]) => r in base));
  const { nuevos, suben } = comparar(baseRenombrada, listaComparable);
  return [...nuevos, ...suben].map((l) => `${ref}: ${l}`);
}

async function main(args) {
  const modo = args[0];
  switch (modo) {
    case "--inicial": {
      if (existsSync(RUTA_A_MEDIDA)) throw new Error(`${RUTA_A_MEDIDA} ya existe: usa --bajar`);
      const { ficheros, recuento } = await medir();
      escribirJson(RUTA_A_MEDIDA, recuento);
      imprimirTotales(totales(recuento), `Lista inicial escrita (${ficheros} ficheros revisados):`);
      return 0;
    }
    case "--medir": {
      const { ficheros, recuento } = await medir();
      imprimirTotales(totales(recuento), `Medido ahora (${ficheros} ficheros revisados):`);
      const lista = leerLista();
      imprimirTotales(totales(lista), "En trinquete/a-medida.json:");
      const dif = comparar(lista, recuento);
      imprimirDiferencias(dif);
      const hay = dif.nuevos.length + dif.suben.length + dif.bajan.length > 0;
      if (!hay) console.log("La lista coincide con lo medido.");
      return args.includes("--comprobar") && hay ? 1 : 0;
    }
    case "--bajar": {
      const { recuento } = await medir();
      const lista = leerLista();
      const dif = comparar(lista, recuento);
      if (dif.nuevos.length || dif.suben.length) {
        imprimirDiferencias({ ...dif, bajan: [] });
        console.log("No se baja nada: primero quita los casos nuevos.");
        return 1;
      }
      escribirJson(RUTA_A_MEDIDA, recuento);
      if (dif.bajan.length) console.log(`Bajado:\n  ${dif.bajan.join("\n  ")}`);
      else console.log("Nada que bajar.");
      imprimirTotales(totales(recuento), "La lista queda:");
      return 0;
    }
    case "--renombrar": {
      const [, viejo, nuevo] = args;
      if (!viejo || !nuevo) throw new Error("uso: --renombrar <ruta vieja> <ruta nueva> (desde web/)");
      if (!existsSync(path.join(WEB, nuevo))) throw new Error(`${nuevo} no existe: haz antes el git mv`);
      const lista = leerLista();
      let movidos = 0;
      for (const regla of REGLAS) {
        const porFichero = lista[regla] ?? {};
        if (!(viejo in porFichero)) continue;
        if (nuevo in porFichero) throw new Error(`${regla}: ${nuevo} ya está en la lista`);
        porFichero[nuevo] = porFichero[viejo];
        delete porFichero[viejo];
        movidos++;
      }
      if (!movidos) throw new Error(`${viejo} no está en la lista`);
      escribirJson(RUTA_A_MEDIDA, ordenar(lista));
      console.log(`${viejo} → ${nuevo} en ${movidos} regla(s).`);
      return 0;
    }
    case "--comprobar-base": {
      const refs = args.slice(1);
      if (!refs.length) throw new Error("uso: --comprobar-base <ref> [<ref>…]");
      const lista = leerLista();
      const fallos = refs.flatMap((ref) => comprobarBase(ref, lista));
      if (fallos.length) {
        console.log(`La lista de casos a medida no puede crecer:\n  ${fallos.join("\n  ")}`);
        return 1;
      }
      console.log(`La lista no crece respecto a ${refs.join(", ")}.`);
      return 0;
    }
    case "--vocabulario": {
      const electoral = { ...VOCABULARIO.electoral, siglas: siglasConEscano() };
      const v = vocabularioDeFoto(JSON.parse(readFileSync(RUTA_FOTO, "utf8")), VOCABULARIO.niveles, electoral);
      escribirJson(URL_VOCABULARIO, v);
      console.log(
        `vocabulario.json: ${v.indicadores.length} códigos de indicador, ${v.niveles.length} niveles, ` +
          `${electoral.siglas.length} siglas.`,
      );
      return 0;
    }
    default:
      console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(0, 19).join("\n"));
      return modo ? 1 : 0;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then(
    (codigo) => process.exit(codigo),
    (e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    },
  );
}
