// ─────────────────────────────────────────────────────────────────────────────
// La parte pura del comparador de dos builds (`e2e/comparar.mjs`): cómo se comparan dos
// instantáneas de `window.__dmVista()` (tal cual o por el nombre de cada unidad), sus diferencias y
// las reglas de `comparar-aprobadas.json` que las aprueban. Sin navegador: la usan el comparador,
// sus tests (`lib/__tests__/compararDif.test.ts`) y quien quiera calcular la huella de una
// diferencia con las instantáneas guardadas (`a/NN.json`, `b/NN.json`).
//
// Equivalencias (fase 3, C6a): un nivel que en el paso pasa a nombrarse por su clave (las provincias:
// `09` en A es `id:283101` en B) se compara por código traduciendo los de A con la tabla del documento
// de vistas (`equivalenciasA`, código de A sin prefijo → código de B sin prefijo): las filas, las
// features, la capa de padres y el camino. Así se siguen comparando por código (más estricto que por
// nombre) aunque el código cambie.
//
// Huella (fase 3, C5a, ronda 1): cada diferencia lleva la de su contenido ENTERO
// (`sha1:` + 12 hex de lo que cambia, sin recortar), y una regla puede fijarla (`huella`, una o una
// lista): entonces solo aprueba esa diferencia exacta, no cualquier cambio en esa ruta. El informe
// enseña la huella de cada diferencia pendiente.
//
// Huella del conjunto (fase 3, C8, ronda 1): cuando una vista cambia de nivel entero (las secciones de
// España: 8.132 filas que salen y 36.446 que entran), una huella por fila no cabe en una lista y una
// regla sin huella aprobaría cualquier cosa. Una regla con `huellaDelConjunto` aprueba TODAS las
// diferencias de su vista y su ruta a la vez, y solo si la huella de la lista ordenada de sus huellas
// (`huellaDeConjunto`) es la suya: una fila de más, de menos o con otro valor y no aprueba ninguna. El
// informe enseña la del conjunto pendiente de cada regla así.
// ─────────────────────────────────────────────────────────────────────────────

import { createHash } from "node:crypto";

/** La huella de un contenido: `sha1:` y sus 12 primeros hex, como la red de paridad. */
export const huellaDe = (x) => `sha1:${createHash("sha1").update(JSON.stringify(x) ?? "undefined").digest("hex").slice(0, 12)}`;

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const corto = (v) => {
  if (v === undefined) return "(no está)";
  const t = typeof v === "string" ? v : JSON.stringify(v);
  return t.length > 300 ? `${t.slice(0, 297)}…` : t;
};
const lista = (xs) => (xs.length > 12 ? `${xs.slice(0, 12).join(", ")} … (${xs.length})` : xs.join(", "));

/**
 * Los códigos (sin prefijo, como la instantánea) del camino, la selección, lo desplegado y lo
 * agrupado (`co=`, una subregión: C4) de un enlace.
 */
export function codigosDeEnlace(url) {
  const p = new URL(url, "http://x").searchParams;
  const sinPrefijo = (c) => c.slice(c.lastIndexOf(":") + 1);
  // Cada paso es `nivel:codigo` (el código puede llevar `:`): lo que va tras el primer `:`.
  const pasos = (p.get("a") ?? "").split("/").filter(Boolean).map((x) => x.slice(x.indexOf(":") + 1));
  const ex = (p.get("ex") ?? "").split(",").filter(Boolean);
  const co = (p.get("co") ?? "").split(",").filter(Boolean);
  return [...pasos, ...(p.get("sel") ? [p.get("sel")] : []), ...ex, ...co].map(sinPrefijo);
}

/**
 * La instantánea con la identidad por NOMBRE (vistas con `identidad: "nombre"`): las filas por su
 * nombre, y los códigos de las features, de la capa de padres y del camino, por el nombre de su
 * fila si la tiene o, si no, por el código del otro lado que le corresponde en los enlaces
 * (`equivalentes`: código de este lado → código de B); las features, en grupos con sus etiquetas
 * aparte. Lo demás, tal cual.
 */
export function porNombre(inst, equivalentes) {
  const nombreDe = new Map();
  for (const [codigo, f] of Object.entries(inst.filas ?? {})) nombreDe.set(codigo.replace(/#\d+$/, ""), f.nombre);
  const t = (c) => nombreDe.get(c) ?? equivalentes.get(c) ?? c;
  const filas = {};
  for (const f of Object.values(inst.filas ?? {})) {
    let k = f.nombre;
    for (let i = 2; k in filas; i++) k = `${f.nombre}#${i}`;
    filas[k] = f;
  }
  // Las features por grupo y no por la etiqueta de su nivel: el rótulo de un nivel es justo lo que
  // cambia cuando el nivel pasa a ser servido (fase 3, C2b: «Divisiones» → «Regiones»). Los grupos
  // se ordenan por su contenido; sus etiquetas, aparte (`etiquetasFeatures`), en el mismo orden.
  const grupos = Object.entries(inst.features ?? {})
    .map(([et, cs]) => ({ et, cs: cs.map(t).sort() }))
    .sort((x, y) => (x.cs.join() < y.cs.join() ? -1 : x.cs.join() > y.cs.join() ? 1 : 0));
  return {
    ...inst,
    filas,
    features: Object.fromEntries(grupos.map((g, i) => [`#${i + 1}`, g.cs])),
    etiquetasFeatures: grupos.map((g) => g.et),
    padres: (inst.padres ?? []).map(t).sort(),
    camino: (inst.camino ?? []).map(t),
  };
}

/**
 * La instantánea de A con sus códigos traducidos a los de B (`equivalencias`: código de A → código de
 * B, sin prefijo): las claves de las filas (con su `#2`, `#3`…), las features de cada grupo, la capa de
 * padres y el camino. Lo demás, tal cual. Sin equivalencias, la MISMA instantánea.
 */
export function conEquivalencias(inst, equivalencias) {
  if (!equivalencias || equivalencias.size === 0 || !inst) return inst;
  const t = (c) => equivalencias.get(c) ?? c;
  const filas = {};
  for (const [k, f] of Object.entries(inst.filas ?? {})) {
    const m = /^(.*?)(#\d+)?$/.exec(k);
    filas[`${t(m[1])}${m[2] ?? ""}`] = f;
  }
  const features = Object.fromEntries(Object.entries(inst.features ?? {}).map(([et, cs]) => [et, cs.map(t).sort()]));
  return { ...inst, filas, features, padres: (inst.padres ?? []).map(t).sort(), camino: (inst.camino ?? []).map(t) };
}

/**
 * Las dos instantáneas como se comparan: tal cual o, con `identidad: "nombre"`, por nombre; antes, la
 * de A con los códigos de B (`equivalencias`, la tabla del documento de vistas: `conEquivalencias`).
 */
export function paraComparar(vista, a, b, equivalencias = new Map()) {
  const aEnB = conEquivalencias(a, equivalencias);
  if (vista.identidad !== "nombre") return [aEnB, b];
  const ca = codigosDeEnlace(vista.urlA ?? vista.url).map((c) => equivalencias.get(c) ?? c);
  const cb = codigosDeEnlace(vista.url);
  const aB = new Map(ca.map((c, i) => [c, cb[i] ?? c]));
  return [porNombre(aEnB, aB), porNombre(b, new Map())];
}

/**
 * Diferencias entre dos instantáneas: `{ruta, a, b, huella}`. Las listas de valores se comparan
 * como conjuntos. `a` y `b` son para leer (recortados); `huella`, de lo que cambia entero.
 */
export function diferencias(a, b, ruta = "", out = []) {
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  if (Array.isArray(a) && Array.isArray(b)) {
    if ([...a, ...b].every((x) => x === null || typeof x !== "object")) {
      const sa = new Set(a);
      const sb = new Set(b);
      const quitados = a.filter((x) => !sb.has(x));
      const puestos = b.filter((x) => !sa.has(x));
      if (quitados.length === 0 && puestos.length === 0) out.push({ ruta, a: corto(a), b: corto(b), huella: huellaDe([a, b]) });
      else {
        out.push({
          ruta,
          a: `solo en A: ${lista(quitados) || "—"}`,
          b: `solo en B: ${lista(puestos) || "—"}`,
          huella: huellaDe([quitados, puestos]),
        });
      }
      return out;
    }
    for (let i = 0; i < Math.max(a.length, b.length); i++) diferencias(a[i], b[i], `${ruta}[${i}]`, out);
    return out;
  }
  if (esObjeto(a) && esObjeto(b)) {
    for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      diferencias(a[k], b[k], ruta ? `${ruta}.${k}` : k, out);
    }
    return out;
  }
  out.push({ ruta, a: corto(a), b: corto(b), huella: huellaDe([a ?? null, b ?? null]) });
  return out;
}

const glob = (g) => new RegExp(`^${g.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
const RE_HUELLA = /^sha1:[0-9a-f]{12}$/;

/** La huella de un conjunto de diferencias: la de la lista ordenada de sus huellas. */
export const huellaDeConjunto = (difs) => huellaDe(difs.map((d) => d.huella).sort());

/**
 * Las reglas de `comparar-aprobadas.json`, listas para casar: vista y ruta (globs) y su huella, o la de
 * su conjunto (`huellaDelConjunto`; las dos a la vez no), si la fijan.
 */
export function reglasDe(aprobadas) {
  return aprobadas.map((r, i) => {
    if (!r.vista || !r.ruta || !r.motivo?.trim()) {
      throw new Error(`comparar-aprobadas.json: la regla ${i} necesita vista, ruta y motivo`);
    }
    const huellas = r.huella === undefined ? null : [r.huella].flat();
    if (huellas && (huellas.length === 0 || !huellas.every((h) => RE_HUELLA.test(h)))) {
      throw new Error(`comparar-aprobadas.json: la regla ${i} lleva una huella mal formada (sha1: y 12 hex)`);
    }
    const conjunto = r.huellaDelConjunto ?? null;
    if (conjunto !== null && (!RE_HUELLA.test(conjunto) || huellas)) {
      throw new Error(`comparar-aprobadas.json: la regla ${i} lleva una huella del conjunto mal formada o junto a otra huella`);
    }
    return { ...r, i, v: glob(r.vista), r: glob(r.ruta), huellas, conjunto };
  });
}

/** La primera regla que aprueba UNA diferencia de una vista, o `undefined` (las de conjunto, no: ver `aprobar`). */
export function reglaQueAprueba(reglas, vistaId, d) {
  return reglas.find((x) => !x.conjunto && x.v.test(vistaId) && x.r.test(d.ruta) && (!x.huellas || x.huellas.includes(d.huella)));
}

/**
 * Las diferencias de una vista, repartidas: las aprobadas (con su regla, `regla`), las pendientes y,
 * de cada regla de conjunto de la vista que no las ha aprobado, la huella del conjunto que tendría que
 * fijar (`conjuntos`: para el informe). Primero las reglas de conjunto, cada una sobre lo que aún no
 * está aprobado; después, una a una (`reglaQueAprueba`).
 */
export function aprobar(reglas, vistaId, difs) {
  const aprobadas = [];
  const conjuntos = [];
  const hechas = new Set();
  for (const r of reglas) {
    if (!r.conjunto || !r.v.test(vistaId)) continue;
    const suyas = difs.filter((d) => !hechas.has(d) && r.r.test(d.ruta));
    if (suyas.length === 0) continue;
    const huella = huellaDeConjunto(suyas);
    if (huella !== r.conjunto) {
      conjuntos.push({ regla: r.i, ruta: r.ruta, n: suyas.length, huella });
      continue;
    }
    for (const d of suyas) {
      hechas.add(d);
      aprobadas.push({ ...d, regla: r.i });
    }
  }
  const pendientes = [];
  for (const d of difs) {
    if (hechas.has(d)) continue;
    const r = reglaQueAprueba(reglas, vistaId, d);
    if (r) aprobadas.push({ ...d, regla: r.i });
    else pendientes.push(d);
  }
  return { aprobadas, pendientes, conjuntos };
}
