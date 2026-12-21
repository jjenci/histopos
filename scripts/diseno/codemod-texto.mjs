#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Codemod de la escala tipográfica (docs/diseno-producto.md §4.3 y §4.5, PR 9).
//
//   node scripts/diseno/codemod-texto.mjs [--dry-run] [--reglas a,b] [--raiz <árbol>] [ruta…]
//
// Reescribe clases de Tailwind en los .ts/.tsx/.js/.jsx/.mjs de las rutas dadas (por defecto,
// los directorios ya migrados de `web/`, ver DIRECTORIOS_POR_DEFECTO):
//
//   texto-px       text-[8px|9px|10px|11px]  → text-2xs   (11/14: el mínimo de la escala)
//   num            tabular-nums              → num        (tabular-nums slashed-zero + "tnum")
//   z-salto        z-[2000]                  → z-skip     (el único uso: los enlaces de salto)
//   radio-muestra  rounded-sm de una muestra ≤ 12 px → rounded-xs (con --radius-sm a 6 px, una
//                  muestra de 12 px con rounded-sm sería un círculo; §4.5: muestras = xs)
//
// Es IDEMPOTENTE: ninguna regla reconoce lo que ella misma escribe, así que una segunda pasada
// no cambia nada. Por eso se puede volver a pasar sobre cualquier rama que llegue después.
// Mantiene los prefijos de variante (`md:text-[10px]` → `md:text-2xs`) y no toca un
// `tabular-nums` que sea valor de CSS (`fontVariantNumeric: "tabular-nums"`).
//
// Lo que no sabe convertir (otros `text-[Npx]`) lo lista al final para hacerlo a mano.
// Sin dependencias: Node ≥ 18. Sale con 0 (también en --dry-run) y con 2 si los argumentos
// están mal.
// ─────────────────────────────────────────────────────────────────────────────
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Raíz del repo que contiene este script (`scripts/diseno/` cuelga de ella). */
const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** Directorios que migra el PR 9 (relativos a la raíz del repo). `components/panels` NO:
 *  lo migran los PRs 24–28, fichero a fichero, junto con su paleta. */
export const DIRECTORIOS_POR_DEFECTO = [
  "web/components/ui",
  "web/components/workbench",
  "web/components/map",
  "web/components/charts",
  "web/components/ingesta",
  "web/components/explorador",
  "web/components/admin",
  "web/components/territorios",
  "web/components/procedencia",
  "web/components/shell",
  "web/app",
];

/** Se saltan al recorrer un directorio, salvo que la ruta pedida ya esté dentro de ellos
 *  (así `web/components/panels` explícito sí se procesa). Los tres últimos son del PR 6. */
export const EXCLUIDOS = [
  "web/components/panels",
  "web/components/ElectionMap.tsx",
  "web/lib/map/tinteBase.ts",
  "web/lib/map/estilo.ts",
];

const EXTENSIONES = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"]);
const DIRECTORIOS_IGNORADOS = new Set(["node_modules", ".next", "e2e-out", ".git"]);

/** Inicio y fin del «trozo de clases» que rodea a la posición `i`: lo que hay entre las
 *  comillas, backticks o llaves más cercanas. Basta para mirar las clases vecinas. */
function trozo(texto, i, fin) {
  const DELIM = /["'`{}]/;
  let a = i;
  while (a > 0 && !DELIM.test(texto[a - 1])) a--;
  let b = fin;
  while (b < texto.length && !DELIM.test(texto[b])) b++;
  return texto.slice(a, b);
}

/** El texto de la línea anterior a la posición `i`. */
function antesEnLinea(texto, i) {
  return texto.slice(texto.lastIndexOf("\n", i - 1) + 1, i);
}

const NUM_SUELTO = /(?<![\w:-])num(?![\w-])/;
const MUESTRA_PEQUENA = /(?<![\w:-])(?:h|w|size)-(?:1|1\.5|2|2\.5|3)(?![\w.-])/;
const VALOR_CSS = /(?:font-variant-numeric|fontVariantNumeric)\s*:[^;{}]*$/;

/**
 * Cada regla: `re` (global) encuentra candidatos; `decidir` devuelve el cambio
 * `{ desde, hasta, por }` o `null` para dejarlo. Las posiciones son del texto que recibe.
 */
export const REGLAS = [
  {
    id: "texto-px",
    descripcion: "text-[8|9|10|11px] → text-2xs",
    re: /(?<![\w-])text-\[(?:8|9|10|11)px\]/g,
    decidir: (_texto, m) => ({ desde: m.index, hasta: m.index + m[0].length, por: "text-2xs" }),
  },
  {
    id: "num",
    descripcion: "tabular-nums → num",
    re: /(?<![\w-])tabular-nums(?![\w-])/g,
    decidir(texto, m) {
      const desde = m.index;
      const hasta = desde + m[0].length;
      if (VALOR_CSS.test(antesEnLinea(texto, desde))) return null; // es CSS, no una clase
      const variante = desde > 0 && texto[desde - 1] === ":";
      const vecinas = trozo(texto, desde, hasta);
      if (!variante && NUM_SUELTO.test(vecinas.replace(m[0], ""))) {
        // Ya lleva `num`: se quita `tabular-nums` con un espacio vecino (nunca un salto).
        if (/[ \t]/.test(texto[desde - 1] ?? "")) return { desde: desde - 1, hasta, por: "" };
        if (/[ \t]/.test(texto[hasta] ?? "")) return { desde, hasta: hasta + 1, por: "" };
        return { desde, hasta, por: "" };
      }
      return { desde, hasta, por: "num" };
    },
  },
  {
    id: "z-salto",
    descripcion: "z-[2000] → z-skip",
    re: /(?<![\w-])z-\[2000\]/g,
    decidir: (_texto, m) => ({ desde: m.index, hasta: m.index + m[0].length, por: "z-skip" }),
  },
  {
    id: "radio-muestra",
    descripcion: "rounded-sm de una muestra ≤ 12 px → rounded-xs",
    re: /(?<![\w-])rounded-sm(?![\w-])/g,
    decidir(texto, m) {
      const hasta = m.index + m[0].length;
      if (!MUESTRA_PEQUENA.test(trozo(texto, m.index, hasta))) return null;
      return { desde: m.index, hasta, por: "rounded-xs" };
    },
  },
];

export const IDS_REGLAS = REGLAS.map((r) => r.id);

/**
 * Aplica las reglas (en orden) a un texto. Devuelve el texto nuevo y cuántos cambios hizo
 * cada regla. Nunca añade ni quita saltos de línea: las líneas siguen en su sitio.
 */
export function transformar(texto, { reglas = IDS_REGLAS } = {}) {
  const cuenta = {};
  let salida = texto;
  for (const regla of REGLAS) {
    if (!reglas.includes(regla.id)) continue;
    const cambios = [];
    regla.re.lastIndex = 0;
    for (const m of salida.matchAll(regla.re)) {
      const c = regla.decidir(salida, m);
      if (c) cambios.push(c);
    }
    for (const c of cambios.reverse()) {
      salida = salida.slice(0, c.desde) + c.por + salida.slice(c.hasta);
    }
    if (cambios.length) cuenta[regla.id] = cambios.length;
  }
  return { texto: salida, cuenta };
}

/** `text-[Npx]` que ninguna regla sabe convertir (tamaños fuera de 8–11 px): a mano. */
export function pendientes(texto) {
  const out = [];
  const RE = /(?<![\w-])text-\[(?!(?:8|9|10|11)px\])\d+(?:\.\d+)?px\]/g;
  texto.split("\n").forEach((l, i) => {
    for (const m of l.matchAll(RE)) out.push({ linea: i + 1, clase: m[0] });
  });
  return out;
}

// ── CLI ──────────────────────────────────────────────────────────────────────

const AYUDA = `Uso:
  node scripts/diseno/codemod-texto.mjs [--dry-run] [--reglas a,b] [--raiz <árbol>] [ruta…]

  ruta…      ficheros o directorios, relativos a la raíz del árbol (por defecto:
             ${DIRECTORIOS_POR_DEFECTO.join(", ")}).
             Al recorrer un directorio se saltan ${EXCLUIDOS.join(", ")},
             salvo que la ruta pedida ya esté dentro.
  --dry-run  no escribe: lista cada línea que cambiaría (- antes / + después).
  --reglas   solo esas reglas, separadas por comas (${IDS_REGLAS.join(", ")}).
  --raiz     árbol sobre el que trabajar (por defecto, el que contiene este script).
  -h, --help esta ayuda.
`;

function dentro(rel, base) {
  return rel === base || rel.startsWith(base + "/");
}

function* recorrer(abs, rel, pedida) {
  const st = fs.statSync(abs);
  if (st.isFile()) {
    if (EXTENSIONES.has(path.extname(abs))) yield { abs, rel };
    return;
  }
  for (const nombre of fs.readdirSync(abs).sort()) {
    if (DIRECTORIOS_IGNORADOS.has(nombre)) continue;
    const hijoRel = rel ? `${rel}/${nombre}` : nombre;
    const excluido = EXCLUIDOS.some((e) => dentro(hijoRel, e) && !dentro(pedida, e));
    if (excluido) continue;
    yield* recorrer(path.join(abs, nombre), hijoRel, pedida);
  }
}

function recortar(s, n = 180) {
  const t = s.trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
}

function main(argv) {
  let seco = false;
  let reglas = IDS_REGLAS;
  let raiz = RAIZ_REPO;
  const rutas = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      process.stdout.write(AYUDA);
      return 0;
    } else if (a === "--dry-run") seco = true;
    else if (a === "--reglas" || a === "--raiz") {
      const v = argv[++i];
      if (!v) return mal(`${a} necesita un valor`);
      if (a === "--raiz") raiz = path.resolve(v);
      else {
        reglas = v.split(",").map((s) => s.trim()).filter(Boolean);
        const malas = reglas.filter((r) => !IDS_REGLAS.includes(r));
        if (malas.length) return mal(`regla desconocida: ${malas.join(", ")}`);
      }
    } else if (a.startsWith("-")) return mal(`opción desconocida: ${a}`);
    else rutas.push(a);
  }
  if (!fs.existsSync(path.join(raiz, "web", "package.json"))) {
    return mal(`«${raiz}» no parece un árbol de DataMaps (no hay web/package.json)`);
  }

  const pedidas = (rutas.length ? rutas : DIRECTORIOS_POR_DEFECTO).map((r) => {
    const abs = path.resolve(raiz, r);
    return { abs, rel: path.relative(raiz, abs).split(path.sep).join("/") };
  });
  const total = {};
  let ficheros = 0;
  const aMano = [];
  for (const { abs, rel } of pedidas) {
    if (!fs.existsSync(abs)) {
      process.stderr.write(`aviso: no existe ${rel}\n`);
      continue;
    }
    for (const f of recorrer(abs, rel, rel)) {
      const antes = fs.readFileSync(f.abs, "utf8");
      const { texto, cuenta } = transformar(antes, { reglas });
      for (const p of pendientes(texto)) aMano.push(`${f.rel}:${p.linea}  ${p.clase}`);
      if (texto === antes) continue;
      ficheros++;
      for (const [r, n] of Object.entries(cuenta)) total[r] = (total[r] ?? 0) + n;
      const resumen = Object.entries(cuenta).map(([r, n]) => `${r} ${n}`).join(", ");
      process.stdout.write(`${f.rel}  (${resumen})\n`);
      if (seco) {
        const a = antes.split("\n");
        const d = texto.split("\n");
        for (let i = 0; i < a.length; i++) {
          if (a[i] === d[i]) continue;
          process.stdout.write(`  ${i + 1}\n    - ${recortar(a[i])}\n    + ${recortar(d[i])}\n`);
        }
      } else {
        fs.writeFileSync(f.abs, texto);
      }
    }
  }
  const resumen = Object.entries(total).map(([r, n]) => `${r} ${n}`).join(", ") || "nada";
  process.stdout.write(
    `\n${seco ? "Cambiaría" : "Cambiados"} ${ficheros} ficheros: ${resumen}.\n`,
  );
  if (aMano.length) {
    process.stdout.write(`Quedan ${aMano.length} text-[Npx] sin regla (a mano):\n`);
    for (const l of aMano) process.stdout.write(`  ${l}\n`);
  }
  return 0;
}

function mal(msg) {
  process.stderr.write(`codemod-texto: ${msg}\n${AYUDA}`);
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
