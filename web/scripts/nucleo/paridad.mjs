#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Red de paridad de la API (generalización, fase 3, § A.3). Graba un RESUMEN de las respuestas
// de una lista fija de peticiones GET (`paridad/peticiones.tsv`) y lo compara con el grabado
// antes de empezar la fase (`lib/__tests__/fixtures/paridad/viejo/`, congelado). Cada paso que
// convierte una ruta vieja en adaptador regraba `nuevo/` y `paridadApi.test.ts` exige
// `nuevo == viejo` salvo las diferencias aprobadas (`fixtures/paridad/aprobadas.tsv`, con motivo).
//
// Solo hace GET: no escribe nada en el servidor. En este PC Node vive en Docker:
//
//   docker run --rm --user 1001:1001 --network datamaps_net -v <checkout>:/repo -w /repo/web \
//     node:22-alpine node scripts/nucleo/paridad.mjs grabar http://datamaps-web-prod:3000
//   (… `comparar <base>` para comparar en vivo contra `viejo/` sin escribir nada)
//
//   grabar <base> [--destino nuevo|viejo] [--solo id,patrón*,…]
//       Escribe un resumen por petición en `nuevo/` (por defecto). `viejo/` está congelado desde S1:
//       con `--destino viejo` solo se le añaden peticiones que aún no tiene (las nuevas de
//       peticiones.tsv, con `--solo`); regrabar una que ya tiene exige `--sobrescribir-viejo`.
//       Una petición con forma VIEJA (tercera columna de peticiones.tsv: la misma pregunta como se
//       hacía antes, p. ej. `ambitoNivel=provincia&ambitoCodigo=28` frente a `ambito=id:283130`) se
//       graba en `viejo/` con esa forma, que es la que entiende el servidor de antes; su `# ruta`
//       dice cuál se pidió, y esa diferencia de ruta, y solo esa, no cuenta al comparar.
//       Cuarta columna opcional (con la tercera): opciones de la comparación, separadas por comas.
//       `clave-sin-prefijo`: las claves de las filas (y el padre de la forma vieja) se comparan sin
//       lo que va hasta su último `:` (`CA:01` y `01`, `ADM:27673` y `27673`): la forma general (S3)
//       identifica cada unidad por el código de su esquema y la vieja le ponía un prefijo por nivel.
//       `forma-general`: la respuesta nueva es la del camino general de /api/geom (S3). Su `padre`
//       (`id:N`) se traduce al código de esa entidad antes de comparar, con las claves de todas las
//       peticiones `forma-general` (`mapaClaves`: el `clave` de cada fila → su código); y `resto` se
//       compara campo a campo (`resto.<campo>`), para que una regla apruebe solo los campos que
//       entran o salen.
//   huellas
//       Sin red: la huella actual de cada regla de aprobadas.tsv (ver abajo), de viejo/ y nuevo/.
//
// aprobadas.tsv: peticion<TAB>clave<TAB>columna<TAB>motivo[<TAB>huella]. La huella (`sha1:` + 12
// hex de las diferencias que la regla aprueba: clave, columna, antes y después, ordenadas) fija lo
// aprobado: si cambia una sola de esas diferencias, la regla deja de aprobar y todas vuelven a
// estar pendientes. Así un comodín (`features/*`) aprueba ESTAS diferencias, no cualquiera.
//   comparar <base> [--solo id,patrón*,…]
//       Pide, resume y compara con `viejo/` en memoria; además comprueba que regrabar las
//       respuestas de `/api/ubicaciones` de las que sale la jerarquía (`fixtures/api/ubicaciones__*.json`,
//       `grabar-api.mjs`) da los MISMOS ficheros byte a byte. (Las de `/api/subregiones`, `/api/ccaa` y
//       `/api/hierarchy` salieron con su ruta, en C4, C5b y C9b.)
//       Sale con 1 si hay alguna diferencia sin aprobar.
//   cruzar <baseA> <baseB> [--solo id,patrón*,…] [--salida <dir>] [--espera <segundos>]
//       (fase 4, D0) Pide cada petición a los DOS servidores, uno detrás del otro y en serie (A =
//       la build de `main` de antes del cambio, B = la candidata), resume las dos respuestas igual
//       y las compara con las mismas reglas y aprobadas, sin leer ni tocar `viejo/`: con la BD viva
//       (la ingesta sigue cargando), un `viejo/` congelado semanas antes daría diferencias que son de
//       los datos y no del código. Las de `/api/ubicaciones` byte a byte, también A frente a B.
//       Escribe, por petición, `=` (igual) o `≠` con cada diferencia (clave, columna, antes →
//       después), y sale con 1 si hay alguna sin aprobar.
//       NADA es «igual» sin haberse comparado: cada respuesta tiene que tener la FORMA ESPERADA de
//       su petición (`formaEsperada`: el estado HTTP y el tipo de contenido que tiene hoy en `nuevo/`,
//       JSON si allí lo es, y en una petición de valores con estado 200, un objeto con `items` y con
//       filas salvo que `peticiones.tsv` la declare `sin-filas`). Si una de las dos no la tiene (un
//       404 o un HTML donde se espera un JSON, un 5xx, un tiempo agotado), la petición es «sin
//       comparar», que cuenta como diferencia sin aprobar aunque los dos lados den lo mismo. Un 503
//       se reintenta dos veces (y nada más se reintenta); cada petición espera `--espera` segundos
//       (180 por defecto: el paro con `completar` ha tardado 84 s con la máquina cargada) y un
//       tiempo agotado se dice con la petición y el lado, y la pasada sigue. `--solo` admite `*`
//       (`--solo 'ind-*'`); `--salida` deja los dos resúmenes de cada petición en <dir>/{a,b}/.
//
// Decisión: el ORDEN no se compara. Las filas de cada lista se ordenan por su texto antes de
// compararse y los objetos se escriben con las claves ordenadas (`jsonEstable`): dos respuestas con
// las mismas filas en otro orden, o con las mismas claves en otro orden, son la misma. Ningún cliente
// depende del orden de `items` (se indexan por clave: `agruparRespuestas`) ni del de las claves de un
// objeto, y la BD no lo garantiza sin `ORDER BY`. Lo fija `paridadDatos.test.ts`.
//
// `peticiones.tsv`, columnas: id, ruta, [vieja], [opciones]. `vieja` = `-` si no hay forma vieja pero
// sí opciones. Opción `sin-filas`: una petición de valores que hoy contesta 200 sin filas (un nivel
// sin dato, un indicador que no existe); sin ella, un 200 sin filas es «sin comparar».
//
// El resumen del DATO (fase 4, D0): una petición de valores de `/api/indicadores` (con `indicador`,
// sin `catalogo` ni `meta`; `esPeticionDato`) se resume en otra forma, marcada con `# resumen dato`,
// que deja a la vista lo que el adaptador de D3 tiene que conservar campo a campo: cada campo del
// cuerpo en su cabecera (`# dato.periodo`, `# dato.fuente`, `# dato.dataset`, `# dato.licencia`,
// `# dato.referencia`, `# dato.error`…, y `resolucion` partida en `# dato.resolucion.<campo>`), y
// cada fila de `items` (y de `fuentes`, con `procedencia=1`) con su clave y el resto en JSON entero
// (sin huella), comparado campo a campo (`resto.valor`, `resto.procedencia`…). Todo número va a 12
// cifras significativas: el mismo dato sumado en otro orden no es una diferencia; la cifra 12, sí.
// Las peticiones de valores que ya tenían `viejo/` en la forma de antes (fase 3) se siguen
// resumiendo así al grabar y al comparar con `viejo/` (sus huellas aprobadas no cambian); las
// nuevas, y todas en `cruzar`, en la del dato.
//
// El resumen (TSV, uno por petición) — lo bastante corto para vivir en el repo y lo bastante
// fino para ver una geometría que cambia:
//   # <cabecera>\t<valor>   petición, ruta, estado HTTP, content-type, cache-control y el
//                           cuerpo sin sus listas (JSON estable; `sha1:…` si es largo)
//   ## <lista>\t<n>         cada lista de objetos de la respuesta (`features`, `items`, `edges`…;
//                           `.` si la respuesta es ella misma una lista)
//   #= <columna>\t<valor>   una columna que vale lo mismo en todas las filas de la lista (sus
//                           celdas van vacías)
//   clave nombre padre n_puntos area_km2 bbox resto
//                           una fila por unidad, ordenadas: la clave (código o id, sin espacios
//                           alrededor), su nombre, su padre si lo dice, y de la geometría el
//                           número de vértices, el área (km², 3 cifras significativas) y el
//                           bbox (3 decimales). `resto` = el resto de campos en JSON estable, o
//                           su `sha1:` (12 hex) si pasa de LARGO_RESTO caracteres.
// ─────────────────────────────────────────────────────────────────────────────

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nombreFixture, textoFixture } from "./grabar-api.mjs";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const RUTA_PETICIONES = path.join(WEB, "scripts/nucleo/paridad/peticiones.tsv");
export const DIR_PARIDAD = path.join(WEB, "lib/__tests__/fixtures/paridad");
export const RUTA_APROBADAS = path.join(DIR_PARIDAD, "aprobadas.tsv");
const DIR_FIXTURES_API = path.join(WEB, "lib/__tests__/fixtures/api");
/**
 * Las respuestas grabadas que el servidor tiene que reproducir byte a byte (§ A.3): desde la fase 3
 * (C9b), las de `/api/ubicaciones` de las que el cliente compone la jerarquía (el mundo con sus países
 * y los ámbitos con cartografía propia, las subregiones, la raíz y sus provincias), las que leen los
 * tests (`lib/__tests__/_jerarquia.ts`). Las de `/api/subregiones` (desde S5), `/api/ccaa` y
 * `/api/hierarchy` salieron con su ruta (C4, C5b y C9b).
 */
const FIXTURES_BYTE_A_BYTE = [
  "/api/ubicaciones?nivel=0&campos=padre&propios=2",
  "/api/ubicaciones?nivel=-1",
  "/api/ubicaciones?ambito=id:281531",
  "/api/ubicaciones?ambito=id:281531&nivel=2",
];

/** Columnas de las filas, en orden. */
export const COLUMNAS = ["clave", "nombre", "padre", "n_puntos", "area_km2", "bbox", "resto"];
/** Por encima, `resto` y `cuerpo` van como su huella (`sha1:` + 12 hex). */
const LARGO_RESTO = 160;
const LARGO_CUERPO = 400;
/** Radio de la esfera del área (el ecuatorial WGS84, como turf/d3). */
const RADIO_M = 6378137;

// ── Peticiones ───────────────────────────────────────────────────────────────

/** @typedef {{ id: string, ruta: string, vieja?: string, opciones?: string[] }} Peticion */

/** Las opciones de comparación que admite la cuarta columna de `peticiones.tsv`. */
export const OPCIONES_PETICION = ["clave-sin-prefijo", "forma-general", "sin-filas"];

/**
 * `peticiones.tsv` → `[{id, ruta, vieja?, opciones?}]` (sin comentarios ni la fila de cabecera).
 * `vieja`, la tercera columna opcional: la forma con la que se graba `viejo/`; `opciones`, la
 * cuarta (ver la cabecera).
 * @returns {Peticion[]}
 */
export function leerPeticiones(texto = readFileSync(RUTA_PETICIONES, "utf8")) {
  /** @type {Peticion[]} */
  const out = [];
  const vistos = new Set();
  for (const linea of texto.split("\n")) {
    if (!linea.trim() || linea.startsWith("#")) continue;
    const [id, ruta, viejaCruda, opciones, ...sobra] = linea.split("\t");
    if (id === "id" && ruta === "ruta") continue;
    if (!id || !ruta || viejaCruda === "" || opciones === "" || sobra.length > 0 || (viejaCruda === "-" && opciones === undefined)) {
      throw new Error(`peticiones.tsv: línea mal formada: ${linea}`);
    }
    // `-`: sin forma vieja, pero con opciones.
    const vieja = viejaCruda === "-" ? undefined : viejaCruda;
    const lista = opciones === undefined ? undefined : opciones.split(",");
    for (const o of lista ?? []) {
      if (!OPCIONES_PETICION.includes(o)) throw new Error(`peticiones.tsv: opción desconocida «${o}»: ${linea}`);
    }
    if (!/^[a-z0-9_.-]+$/i.test(id)) throw new Error(`peticiones.tsv: id no vale como fichero: ${id}`);
    for (const r of [ruta, vieja ?? ruta]) {
      if (!r.startsWith("/api/")) throw new Error(`peticiones.tsv: ruta fuera de /api/: ${r}`);
    }
    if (vistos.has(id)) throw new Error(`peticiones.tsv: id repetido: ${id}`);
    vistos.add(id);
    out.push({ id, ruta, ...(vieja === undefined ? {} : { vieja }), ...(lista ? { opciones: lista } : {}) });
  }
  return out;
}

/** La clave de una fila sin su prefijo sintético: lo que va tras el último `:` (`CA:01` → `01`). */
export const claveSinPrefijo = (/** @type {string} */ k) => k.slice(k.lastIndexOf(":") + 1);

/**
 * Cómo se comparan las filas de una petición (ver la cabecera). `claves`: el mapa de `mapaClaves`
 * para traducir el padre de la forma general.
 * @param {Peticion} p
 * @param {Map<string, string>} [claves]
 */
export const opcionesComparar = (p, claves = new Map()) => ({
  claveSinPrefijo: p.opciones?.includes("clave-sin-prefijo") ?? false,
  formaGeneral: p.opciones?.includes("forma-general") ?? false,
  claves,
});

/** ¿Va la petición en forma general (su padre se traduce con el mapa de claves)? */
export const esFormaGeneral = (/** @type {Peticion} */ p) => p.opciones?.includes("forma-general") ?? false;

/** El `resto` de una fila como objeto: `{}` si va vacío; `null` si es su huella (`sha1:`). */
function restoComoObjeto(celda) {
  if (!celda) return {};
  if (!celda.startsWith("{")) return null;
  try {
    return JSON.parse(celda);
  } catch {
    return null;
  }
}

/**
 * La clave (`id:N`) → el código de cada unidad, de los resúmenes de la forma general: lo que sirve
 * para traducir el `padre` de una respuesta general al código de la vieja.
 * @param {string[]} textos
 */
export function mapaClaves(textos) {
  const m = new Map();
  for (const t of textos) {
    for (const l of leerResumen(t).listas.values()) {
      for (const f of l.filas) {
        const r = restoComoObjeto(f[COLUMNAS.indexOf("resto")]);
        if (r && typeof r.clave === "string") m.set(r.clave, f[0]);
      }
    }
  }
  return m;
}

/**
 * `--solo`: ids separados por comas, con `*` como comodín (`ind-*`). Sin `--solo`, todas.
 * @param {string | null | undefined} texto
 * @returns {(id: string) => boolean}
 */
export function filtroSolo(texto) {
  if (!texto) return () => true;
  const patrones = texto.split(",").filter(Boolean).map(patron);
  return (id) => patrones.some((p) => p.test(id));
}

/**
 * ¿Pide la ruta los VALORES de un indicador (`/api/indicadores` con `indicador`, sin `catalogo=1`
 * ni `meta`)? Esas se resumen en la forma del dato (ver la cabecera).
 * @param {string} ruta
 */
export function esPeticionDato(ruta) {
  const i = ruta.indexOf("?");
  if ((i < 0 ? ruta : ruta.slice(0, i)) !== "/api/indicadores" || i < 0) return false;
  const params = new Map(ruta.slice(i + 1).split("&").map((par) => {
    const j = par.indexOf("=");
    return j < 0 ? [par, ""] : [par.slice(0, j), par.slice(j + 1)];
  }));
  return !!params.get("indicador") && params.get("catalogo") !== "1" && !params.has("meta");
}

/** La ruta con la que se graba una petición en `viejo/`: su forma vieja, si la tiene. */
export const rutaVieja = (/** @type {Peticion} */ p) => p.vieja ?? p.ruta;

/** La ruta del TSV (consulta sin codificar) como URL con la consulta bien codificada. */
export function urlDe(ruta, base) {
  const i = ruta.indexOf("?");
  const u = new URL(i < 0 ? ruta : ruta.slice(0, i), base);
  if (i >= 0) {
    for (const par of ruta.slice(i + 1).split("&")) {
      const j = par.indexOf("=");
      u.searchParams.append(j < 0 ? par : par.slice(0, j), j < 0 ? "" : par.slice(j + 1));
    }
  }
  return u;
}

// ── Resumen ──────────────────────────────────────────────────────────────────

/** JSON con las claves ordenadas a cualquier profundidad: dos objetos iguales, el mismo texto. */
export function jsonEstable(v) {
  const ordenar = (x) => {
    if (Array.isArray(x)) return x.map(ordenar);
    if (x && typeof x === "object") {
      return Object.fromEntries(Object.keys(x).sort().map((k) => [k, ordenar(x[k])]));
    }
    return x;
  };
  return JSON.stringify(ordenar(v)) ?? "null";
}

const huella = (texto) => `sha1:${createHash("sha1").update(texto).digest("hex").slice(0, 12)}`;
const acotar = (texto, largo) => (texto.length > largo ? huella(texto) : texto);
/** Un campo de texto en una celda TSV: sin tabuladores ni saltos de línea. */
const celda = (v) => (v === null || v === undefined ? "" : String(v).replace(/[\t\r\n]+/g, " "));

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const esLista = (x) => Array.isArray(x) && x.every(esObjeto);

/** Recorre las posiciones `[lon, lat]` de una geometría GeoJSON. */
function* posiciones(coords) {
  if (!Array.isArray(coords)) return;
  if (typeof coords[0] === "number") {
    yield coords;
    return;
  }
  for (const c of coords) yield* posiciones(c);
}

const rad = (g) => (g * Math.PI) / 180;

/** Área esférica de un anillo (m², sin signo). La fórmula de Chamberlain y Duquette, como turf. */
function areaAnillo(anillo) {
  const n = anillo.length;
  if (n < 4) return 0;
  let s = 0;
  for (let i = 0; i < n - 1; i++) {
    const [l1, p1] = anillo[i];
    const [l2, p2] = anillo[i + 1];
    s += rad(l2 - l1) * (2 + Math.sin(rad(p1)) + Math.sin(rad(p2)));
  }
  return Math.abs((s * RADIO_M * RADIO_M) / 2);
}

/** Área de un polígono: el anillo exterior menos los huecos. */
const areaPoligono = (anillos) =>
  anillos.reduce((a, anillo, i) => (i === 0 ? a + areaAnillo(anillo) : a - areaAnillo(anillo)), 0);

function areaGeometria(g) {
  if (!g) return 0;
  if (g.type === "Polygon") return areaPoligono(g.coordinates);
  if (g.type === "MultiPolygon") return g.coordinates.reduce((a, p) => a + areaPoligono(p), 0);
  if (g.type === "GeometryCollection") return g.geometries.reduce((a, x) => a + areaGeometria(x), 0);
  return 0;
}

/** Tres cifras significativas, sin notación científica para los tamaños de un mapa. */
const tresCifras = (x) => (x === 0 ? "0" : String(Number(x.toPrecision(3))));

/** n_puntos, área en km² (3 cifras) y bbox (3 decimales) de una geometría; vacíos sin ella. */
export function medirGeometria(g) {
  if (!g) return { n_puntos: "", area_km2: "", bbox: "" };
  const todas = g.type === "GeometryCollection" ? g.geometries.map((x) => x.coordinates) : g.coordinates;
  let n = 0;
  let oeste = Infinity;
  let sur = Infinity;
  let este = -Infinity;
  let norte = -Infinity;
  for (const [lon, lat] of posiciones(todas)) {
    n++;
    if (lon < oeste) oeste = lon;
    if (lon > este) este = lon;
    if (lat < sur) sur = lat;
    if (lat > norte) norte = lat;
  }
  return {
    n_puntos: String(n),
    area_km2: tresCifras(areaGeometria(g) / 1e6),
    bbox: n === 0 ? "" : [oeste, sur, este, norte].map((x) => x.toFixed(3)).join(","),
  };
}

/** Los campos que dan la clave de una fila, en orden de preferencia (nombres de la API). */
const CAMPOS_CLAVE = ["codigo_ine", "codigo", "clave", "sourceId", "nivel"];

/**
 * El nombre de antes de la clave de una fila de la app (fase 3, C14b). `viejo/` está grabado con él: la
 * clave de cada feature, item o fila se llamaba `codigo_ine` y ahora `clave`. Para que las dos partes
 * comparen lo mismo, una respuesta NUEVA (la que se compara con `viejo/` o se graba en `nuevo/`) se
 * resume con el nombre de antes (`normalizarNombreViejo`); una que se graba en `viejo/` (con su forma de
 * antes), tal cual. Y una respuesta nueva que aún traiga el nombre viejo como campo de una unidad no es
 * «lo mismo»: su resumen lo dice en la cabecera `nombre-viejo`, que `viejo/` no tiene, y sale como
 * diferencia pendiente (`unidadesConNombreViejo`).
 */
const NOMBRE_VIEJO = "codigo_ine";

/**
 * Peticiones cuya respuesta nueva puede traer `codigo_ine` como campo con razón: las que enseñan las
 * columnas de la BD por su nombre (el linaje de la ingesta). Ninguna está hoy en la red.
 */
const NOMBRE_VIEJO_LEGITIMO = new Set();

/** Cuántas unidades de las listas de una respuesta traen el nombre viejo como campo propio. */
export function unidadesConNombreViejo(listas) {
  let n = 0;
  for (const [, lista] of listas) {
    for (const u of lista) {
      const props = u && u.type === "Feature" && esObjeto(u.properties) ? u.properties : u;
      if (esObjeto(props) && Object.prototype.hasOwnProperty.call(props, NOMBRE_VIEJO)) n++;
    }
  }
  return n;
}

/**
 * Las propiedades de una unidad con la clave por su nombre de antes (`NOMBRE_VIEJO`). Solo la
 * renombra en las unidades que la llevaban con ese nombre: no en las que ya lo traen (una respuesta de
 * antes) ni en las de la forma general (`/api/geom` y `/api/ubicaciones`: `clave` junto a su `codigo`),
 * que ya traían `clave` (su entidad) antes de C14b.
 *
 * Las features de una cartografía con fecha (`conFecha`) también traen `codigo` (el ISO-3 de OHM),
 * pero su `clave` es la de antes. Y llevaban además la clave de su entidad en `clave`
 * (`geometriaConFecha`): `id:<entidad_id>` si la tenían; si no, `null` en OpenHistoricalMap (que trae
 * `codigo_iso`) y nada en una interpretación. Con un solo nombre ese duplicado sale (la entidad sigue
 * en `entidad_id`); aquí se repone, igual que salía, para que la huella de `resto` sea la de `viejo/`.
 */
export function normalizarNombreViejo(props, { conFecha = false } = {}) {
  if (props[NOMBRE_VIEJO] !== undefined || props.clave === undefined) return props;
  if (!conFecha && "codigo" in props) return props;
  const { clave, ...resto } = props;
  const out = { [NOMBRE_VIEJO]: clave, ...resto };
  if (conFecha) {
    const e = props.entidad_id;
    if (typeof e === "number") out.clave = `id:${e}`;
    else if ("codigo_iso" in props) out.clave = null;
  }
  return out;
}

/** Una unidad de una lista → sus columnas. Los campos que no son clave, nombre ni padre van a `resto`. */
export function filaDe(unidad, { conFecha = false, nuevo = false } = {}) {
  const esFeature = unidad.type === "Feature" && esObjeto(unidad.properties);
  const propias = esFeature ? { ...unidad.properties } : { ...unidad };
  const props = nuevo ? normalizarNombreViejo(propias, { conFecha }) : propias;
  if (!esFeature) delete props.geometry;
  const quitar = (k) => {
    const v = props[k];
    delete props[k];
    return v;
  };

  let clave;
  // Las aristas de la jerarquía: el hijo es la clave (el mismo código vale en dos niveles).
  if (props.hijoCodigo !== undefined && props.hijoNivel !== undefined) {
    clave = `${quitar("hijoNivel")}:${quitar("hijoCodigo")}`;
  } else {
    const k = CAMPOS_CLAVE.find((c) => props[c] !== undefined && props[c] !== null);
    clave = k ? quitar(k) : esFeature ? unidad.id : (props.id ?? "");
    if (!k && !esFeature) delete props.id;
  }
  clave = String(clave ?? "").trim();
  // El `id` de la feature, solo si no es la clave (las de OHM: `id` 282508, clave `entidad:id:282508`).
  if (esFeature && unidad.id !== undefined && String(unidad.id).trim() !== clave) props["@id"] = unidad.id;

  const nombre = quitar("nombre") ?? quitar("name") ?? "";
  // El padre, si la unidad lo dice: `padre`/`padreCodigo`, o el primer `*_codigo_ine` (el más
  // cercano en orden alfabético: una sección dice su municipio antes que su provincia).
  let padre = "";
  if (props.padre !== undefined) padre = quitar("padre");
  else if (props.padreCodigo !== undefined) padre = quitar("padreCodigo");
  else {
    const k = Object.keys(props).filter((c) => c.endsWith("_codigo_ine")).sort()[0];
    if (k) padre = quitar(k);
  }

  const geo = medirGeometria(esFeature ? unidad.geometry : null);
  const resto = Object.keys(props).length > 0 ? acotar(jsonEstable(props), LARGO_RESTO) : "";
  return [celda(clave), celda(nombre), celda(padre), geo.n_puntos, geo.area_km2, geo.bbox, celda(resto)];
}

/**
 * El resumen TSV de una respuesta. `cabeceras`: las de HTTP (un `Headers` o un objeto). Las
 * listas de objetos de primer nivel se resumen fila a fila; lo demás va en `# cuerpo`. `nuevo`: la
 * respuesta es la de ahora (se compara con `viejo/` o se graba en `nuevo/`): su clave se resume con el
 * nombre de antes y, si aún trae el nombre viejo, lo dice (`# nombre-viejo`; ver `NOMBRE_VIEJO`).
 */
export function resumir({ id, ruta, estado, cabeceras, cuerpo }, { nuevo = false, dato = false } = {}) {
  if (dato) return resumirDato({ id, ruta, estado, cabeceras, cuerpo }, { nuevo });
  const cab = (k) => (typeof cabeceras?.get === "function" ? cabeceras.get(k) : cabeceras?.[k]) ?? "";
  const listas = [];
  let resto = cuerpo;
  if (esLista(cuerpo)) {
    listas.push([".", cuerpo]);
    resto = null;
  } else if (esObjeto(cuerpo)) {
    resto = {};
    for (const [k, v] of Object.entries(cuerpo)) {
      if (esLista(v)) listas.push([k, v]);
      else resto[k] = v;
    }
  }
  const lineas = [
    `# peticion\t${id}`,
    `# ruta\t${ruta}`,
    `# estado\t${estado}`,
    `# content-type\t${celda(cab("content-type"))}`,
    `# cache-control\t${celda(cab("cache-control"))}`,
    `# cuerpo\t${celda(acotar(jsonEstable(resto), LARGO_CUERPO))}`,
  ];
  // Una respuesta de ahora con el nombre viejo como campo: diferencia, no «lo mismo» (C14b).
  const conNombreViejo = nuevo && !NOMBRE_VIEJO_LEGITIMO.has(id) ? unidadesConNombreViejo(listas) : 0;
  if (conNombreViejo > 0) lineas.push(`# nombre-viejo\t${conNombreViejo} unidades con ${NOMBRE_VIEJO}`);
  listas.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  // Una cartografía con fecha (`/api/geom` general con `asOf`) lo dice en su cuerpo.
  const conFecha = esObjeto(cuerpo) && esObjeto(cuerpo.cartografia) && cuerpo.cartografia.conFecha === true;
  for (const [nombre, lista] of listas) {
    const filas = lista.map((u) => filaDe(nombre === "indicadores" ? catalogoSinOrden(u) : u, { conFecha, nuevo }));
    // Una columna (de `padre` en adelante) con el mismo valor en todas las filas va una vez,
    // en `#= <columna>`, y sus celdas quedan vacías: el `resto` de 4.479 secciones de una
    // provincia es siempre su provincia.
    const constantes = [];
    for (let c = 2; filas.length > 1 && c < COLUMNAS.length; c++) {
      const v = filas[0][c];
      if (v === "" || !filas.every((f) => f[c] === v)) continue;
      constantes.push(`#= ${COLUMNAS[c]}\t${v}`);
      for (const f of filas) f[c] = "";
    }
    const texto = filas.map((f) => f.join("\t")).sort();
    lineas.push(`## ${nombre}\t${texto.length}`, ...constantes, COLUMNAS.join("\t"), ...texto);
  }
  return `${lineas.join("\n")}\n`;
}

/**
 * Una ficha del catálogo (`/api/indicadores` sin indicador o con `catalogo=1`) con `cobertura` y las
 * `expresiones` de cada fuente en un orden fijo: su orden no es contenido (la vista no tenía `ORDER BY`
 * y cambiaba entre dos peticiones; desde D3 lo da `orden_fuentes`, y sus lectores reordenan). Todo lo
 * demás, tal cual (también el orden de variantes, niveles y periodos, que SÍ leen Series y el Gestor).
 */
function catalogoSinOrden(u) {
  if (!esObjeto(u)) return u;
  const out = { ...u };
  if (Array.isArray(u.cobertura)) out.cobertura = [...u.cobertura].sort((a, b) => cmpTexto(jsonEstable(a), jsonEstable(b)));
  if (Array.isArray(u.fuentes)) {
    out.fuentes = u.fuentes.map((f) =>
      esObjeto(f) && Array.isArray(f.expresiones)
        ? { ...f, expresiones: [...f.expresiones].sort((a, b) => cmpTexto(jsonEstable(a), jsonEstable(b))) }
        : f);
  }
  return out;
}

const cmpTexto = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ── Resumen del dato (fase 4, D0) ────────────────────────────────────────────

/** La marca de un resumen en la forma del dato (`# resumen dato`). */
export const RESUMEN_DATO = "dato";
/** Cifras significativas con que se comparan los números del dato. */
export const CIFRAS_DATO = 12;
/** Por encima, un campo del dato va como su huella: solo para no meter megas en el repo. */
const LARGO_CAMPO_DATO = 4000;
/** Las listas del cuerpo que se resumen fila a fila; el resto de campos, cada uno en su cabecera. */
const LISTAS_DATO = ["items", "fuentes"];
/**
 * Los campos que dan la clave de una fila del dato, en orden de preferencia. Sin el nombre de antes
 * (fase 3, C14b): una fila que aún lo trajera lo lleva en `resto` y el resumen lo avisa (`nombre-viejo`).
 */
const CAMPOS_CLAVE_DATO = ["clave", "codigo", "sourceId", "nivel"];

/**
 * Un número a `CIFRAS_DATO` cifras significativas, a cualquier profundidad (los enteros de menos de
 * 13 cifras —años, entidades, series— no cambian). Lo demás, igual.
 */
export function numeros12(v) {
  if (typeof v === "number") return Number.isFinite(v) ? Number(v.toPrecision(CIFRAS_DATO)) : v;
  if (Array.isArray(v)) return v.map(numeros12);
  if (esObjeto(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, numeros12(x)]));
  return v;
}

/** Un campo del dato en una celda: JSON estable con los números a 12 cifras. */
const celdaDato = (v) => celda(acotar(jsonEstable(numeros12(v)), LARGO_CAMPO_DATO));

/** Una fila de `items` o `fuentes` → sus columnas: la clave y TODO lo demás en `resto`, sin huella. */
export function filaDato(unidad) {
  const props = { ...unidad };
  const k = CAMPOS_CLAVE_DATO.find((c) => props[c] !== undefined && props[c] !== null);
  const clave = k ? String(props[k]).trim() : "";
  if (k) delete props[k];
  const resto = Object.keys(props).length > 0 ? celdaDato(props) : "";
  return [celda(clave), "", "", "", "", "", resto];
}

/**
 * El resumen de una respuesta de VALORES de `/api/indicadores` (ver la cabecera): estado y
 * cabeceras HTTP como siempre; cada campo del cuerpo en `# dato.<campo>` (y `resolucion` campo a
 * campo, `# dato.resolucion.<campo>`), y `items`/`fuentes` fila a fila con su resto entero. Un cuerpo
 * que no es un objeto (un 404 de Next, un texto) va entero en `# dato.(cuerpo)`.
 */
export function resumirDato({ id, ruta, estado, cabeceras, cuerpo }, { nuevo = false } = {}) {
  const cab = (k) => (typeof cabeceras?.get === "function" ? cabeceras.get(k) : cabeceras?.[k]) ?? "";
  const lineas = [
    `# peticion\t${id}`,
    `# ruta\t${ruta}`,
    `# resumen\t${RESUMEN_DATO}`,
    `# estado\t${estado}`,
    `# content-type\t${celda(cab("content-type"))}`,
    `# cache-control\t${celda(cab("cache-control"))}`,
  ];
  /** @type {[string, unknown[]][]} */
  const listas = [];
  if (!esObjeto(cuerpo)) {
    lineas.push(`# dato.(cuerpo)\t${celdaDato(cuerpo)}`);
  } else {
    for (const k of Object.keys(cuerpo).sort()) {
      const v = cuerpo[k];
      if (LISTAS_DATO.includes(k) && Array.isArray(v)) listas.push([k, v]);
      else if (k === "resolucion" && esObjeto(v)) {
        for (const s of Object.keys(v).sort()) lineas.push(`# dato.resolucion.${s}\t${celdaDato(v[s])}`);
      } else lineas.push(`# dato.${k}\t${celdaDato(v)}`);
    }
  }
  const conNombreViejo = nuevo && !NOMBRE_VIEJO_LEGITIMO.has(id) ? unidadesConNombreViejo(listas) : 0;
  if (conNombreViejo > 0) lineas.push(`# nombre-viejo\t${conNombreViejo} unidades con ${NOMBRE_VIEJO}`);
  for (const [nombre, lista] of listas) {
    const texto = lista.map((u) => (esObjeto(u) ? filaDato(u) : [celdaDato(u), "", "", "", "", "", ""]).join("\t")).sort();
    lineas.push(`## ${nombre}\t${texto.length}`, COLUMNAS.join("\t"), ...texto);
  }
  return `${lineas.join("\n")}\n`;
}

// ── Comparación ──────────────────────────────────────────────────────────────

/**
 * Un resumen → `{cabeceras: Map, listas: Map<lista, {n, filas: string[][], constantes}>}`, con
 * las columnas constantes (`#= `) ya repuestas en cada fila.
 */
export function leerResumen(texto) {
  const cabeceras = new Map();
  const listas = new Map();
  let actual = null;
  for (const linea of texto.split("\n")) {
    if (!linea) continue;
    if (linea.startsWith("## ")) {
      const [nombre, n] = linea.slice(3).split("\t");
      actual = { n: Number(n), filas: [], constantes: new Map() };
      listas.set(nombre, actual);
    } else if (linea.startsWith("#= ") && actual) {
      const [columna, valor] = linea.slice(3).split("\t");
      actual.constantes.set(COLUMNAS.indexOf(columna), valor ?? "");
    } else if (linea.startsWith("# ")) {
      const i = linea.indexOf("\t");
      cabeceras.set(linea.slice(2, i < 0 ? undefined : i), i < 0 ? "" : linea.slice(i + 1));
    } else if (actual && linea !== COLUMNAS.join("\t")) {
      const fila = linea.split("\t");
      for (const [c, v] of actual.constantes) fila[c] = v;
      actual.filas.push(fila);
    }
  }
  return { cabeceras, listas };
}

/**
 * Las diferencias entre dos resúmenes de la MISMA petición, como
 * `{peticion, clave, columna, antes, despues}`. `columna`: una cabecera, una columna de fila,
 * `fila` (la unidad está en un solo lado) o `n` (cambia el número de filas con esa clave). Con
 * `claveSinPrefijo` (`opcionesComparar`), las filas se casan por su clave sin prefijo, y esa es la
 * clave de sus diferencias. Con `formaGeneral`, el padre nuevo se traduce con `claves` y `resto` se
 * compara campo a campo (`resto.<campo>`; `(no está)` en el lado que no lo tiene). Entre dos resúmenes
 * del dato (`# resumen dato` en los dos), o con `porCampo`, `resto` también va campo a campo.
 */
export function diferencias(
  peticion,
  textoViejo,
  textoNuevo,
  { claveSinPrefijo: sinPrefijo = false, formaGeneral = false, claves = new Map(), porCampo: porCampoPedido = false } = {},
) {
  const v = leerResumen(textoViejo);
  const n = leerResumen(textoNuevo);
  const out = [];
  const dif = (clave, columna, antes, despues) => out.push({ peticion, clave, columna, antes, despues });
  const PADRE = COLUMNAS.indexOf("padre");
  const RESTO = COLUMNAS.indexOf("resto");
  // `resto` campo a campo: en la forma general (S3) y entre dos resúmenes del dato (D0).
  const porCampo =
    formaGeneral || porCampoPedido || (v.cabeceras.get("resumen") === RESUMEN_DATO && n.cabeceras.get("resumen") === RESUMEN_DATO);
  for (const k of new Set([...v.cabeceras.keys(), ...n.cabeceras.keys()])) {
    const a = v.cabeceras.get(k) ?? "(no está)";
    const b = n.cabeceras.get(k) ?? "(no está)";
    if (a !== b) dif("(cabecera)", k, a, b);
  }
  for (const lista of new Set([...v.listas.keys(), ...n.listas.keys()])) {
    const porClave = (l) => {
      const m = new Map();
      for (const f of l?.filas ?? []) {
        const k = sinPrefijo ? claveSinPrefijo(f[0]) : f[0];
        m.set(k, [...(m.get(k) ?? []), f]);
      }
      return m;
    };
    const pv = porClave(v.listas.get(lista));
    const pn = porClave(n.listas.get(lista));
    const prefijo = lista === "." ? "" : `${lista}/`;
    for (const clave of [...new Set([...pv.keys(), ...pn.keys()])].sort()) {
      const fv = pv.get(clave) ?? [];
      const fn = pn.get(clave) ?? [];
      const id = `${prefijo}${clave}`;
      if (fv.length === 0) dif(id, "fila", "(no está)", fn.map((f) => f.join(" | ")).join(" ‖ "));
      else if (fn.length === 0) dif(id, "fila", fv.map((f) => f.join(" | ")).join(" ‖ "), "(no está)");
      else if (fv.length !== fn.length) dif(id, "n", String(fv.length), String(fn.length));
      else {
        for (let i = 0; i < fv.length; i++) {
          for (let c = 1; c < COLUMNAS.length; c++) {
            let a = fv[i][c] ?? "";
            let b = fn[i][c] ?? "";
            if (formaGeneral && c === PADRE) {
              if (sinPrefijo && a) a = claveSinPrefijo(a);
              b = claves.get(b) ?? b;
            }
            if (porCampo && c === RESTO) {
              const ra = restoComoObjeto(a);
              const rb = restoComoObjeto(b);
              if (ra && rb) {
                for (const campo of [...new Set([...Object.keys(ra), ...Object.keys(rb)])].sort()) {
                  const x = campo in ra ? JSON.stringify(ra[campo]) : "(no está)";
                  const y = campo in rb ? JSON.stringify(rb[campo]) : "(no está)";
                  if (x !== y) dif(id, `resto.${campo}`, x, y);
                }
                continue;
              }
            }
            if (a !== b) dif(id, COLUMNAS[c], a, b);
          }
        }
      }
    }
  }
  return out;
}

/**
 * `aprobadas.tsv` → `[{peticion, clave, columna, motivo, huella?, linea}]`. `*` vale cualquier cosa.
 * La huella, opcional (ver la cabecera).
 */
export function leerAprobadas(texto = existsSync(RUTA_APROBADAS) ? readFileSync(RUTA_APROBADAS, "utf8") : "") {
  const out = [];
  for (const linea of texto.split("\n")) {
    if (!linea.trim() || linea.startsWith("#")) continue;
    const [peticion, clave, columna, motivo, huellaRegla, ...sobra] = linea.split("\t");
    if (peticion === "peticion" && clave === "clave") continue;
    if (!peticion || !clave || !columna || !motivo?.trim() || sobra.length > 0) {
      throw new Error(`aprobadas.tsv: cada línea es peticion<TAB>clave<TAB>columna<TAB>motivo[<TAB>huella]: ${linea}`);
    }
    if (huellaRegla !== undefined && !/^sha1:[0-9a-f]{12}$/.test(huellaRegla)) {
      throw new Error(`aprobadas.tsv: la huella es sha1: y 12 hex: ${linea}`);
    }
    out.push({ peticion, clave, columna, motivo: motivo.trim(), ...(huellaRegla ? { huella: huellaRegla } : {}), linea });
  }
  return out;
}

/** La huella de unas diferencias: lo que fija una regla de aprobadas.tsv. */
export function huellaDiferencias(difs) {
  const lineas = difs.map((d) => [d.peticion, d.clave, d.columna, d.antes, d.despues].join("\t")).sort();
  return huella(lineas.join("\n"));
}

const patron = (glob) =>
  new RegExp(`^${glob.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);

/**
 * Sin la diferencia de `# ruta` que declara la forma vieja de la petición (`viejo/` se grabó con
 * ella): la ruta vieja antes, la de `peticiones.tsv` después. Cualquier otra diferencia de ruta sigue.
 * @template {{ clave: string, columna: string, antes: string, despues: string }} D
 * @param {D[]} difs
 * @param {Peticion} p
 * @returns {D[]}
 */
export function sinRutaVieja(difs, p) {
  if (!p.vieja) return difs;
  return difs.filter(
    (d) => !(d.clave === "(cabecera)" && d.columna === "ruta" && d.antes === p.vieja && d.despues === p.ruta),
  );
}

/**
 * Separa las diferencias aprobadas de las pendientes y dice qué aprobadas se han usado. Cada
 * diferencia va a la primera regla que casa; una regla con huella solo aprueba si la huella de sus
 * diferencias es la suya (si no, todas quedan pendientes y la regla sale en `rotas` con la de ahora).
 */
export function aplicarAprobadas(difs, aprobadas) {
  const reglas = aprobadas.map((a) => ({ a, p: patron(a.peticion), c: patron(a.clave), k: patron(a.columna) }));
  const porRegla = new Map();
  const pendientes = [];
  for (const d of difs) {
    const r = reglas.find((x) => x.p.test(d.peticion) && x.c.test(d.clave) && x.k.test(d.columna));
    if (r) porRegla.set(r.a, [...(porRegla.get(r.a) ?? []), d]);
    else pendientes.push(d);
  }
  const usadas = new Set();
  const rotas = [];
  for (const [a, ds] of porRegla) {
    const ahora = a.huella ? huellaDiferencias(ds) : null;
    if (a.huella && ahora !== a.huella) {
      pendientes.push(...ds);
      rotas.push({ linea: a.linea, huella: ahora, n: ds.length });
    } else {
      usadas.add(a.linea);
    }
  }
  return { pendientes, usadas, rotas };
}

/** Una diferencia en una línea legible. */
export const textoDiferencia = (d) => `${d.peticion} · ${d.clave} · ${d.columna}: «${d.antes}» → «${d.despues}»`;

// ── Red ──────────────────────────────────────────────────────────────────────

/** Lo que espera cada petición por defecto (s): el paro con `completar` ha tardado 84 s con carga. */
export const ESPERA_S = 180;
/** Reintentos ante un 503 (la BD agotó su tiempo: es pasajero). Ningún otro estado se reintenta. */
export const REINTENTOS_503 = 2;

/**
 * Un GET que NUNCA lanza: `{estado, cabeceras, cuerpo, json}` (cuerpo: el JSON, o `{"(texto)": …}` y
 * `json: false`), o, si no hubo respuesta, estado 0 y `error` (tiempo agotado o red). `fetchFn` y
 * `esperaMs`, inyectables (los tests no usan la red).
 */
export async function pedir(base, { id, ruta }, { fetchFn = fetch, esperaMs = ESPERA_S * 1000 } = {}) {
  try {
    const r = await fetchFn(urlDe(ruta, base), {
      method: "GET",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(esperaMs),
    });
    const texto = await r.text();
    let cuerpo;
    let json = true;
    try {
      cuerpo = JSON.parse(texto);
    } catch {
      json = false;
      cuerpo = { "(texto)": texto.slice(0, 2000) };
    }
    // De un cuerpo que no es JSON, el resumen guarda sus 2.000 primeros caracteres; `cruzar` compara
    // además la huella del texto entero (`huellaTexto`), para que un cambio más allá también se vea.
    return { id, ruta, estado: r.status, cabeceras: r.headers, cuerpo, json, ...(json ? {} : { huellaTexto: huella(texto) }) };
  } catch (e) {
    const agotado = e?.name === "TimeoutError" || e?.name === "AbortError";
    const error = agotado ? `tiempo agotado tras ${Math.round(esperaMs / 1000)} s` : `sin respuesta: ${e?.message ?? e}`;
    return { id, ruta, estado: 0, cabeceras: {}, cuerpo: null, json: false, error };
  }
}

/**
 * `pedir`, y otra vez (hasta `reintentos`) mientras conteste 503. Nada más se reintenta.
 * @param {string} base
 * @param {{ id: string, ruta: string }} p
 * @param {{ reintentos?: number, log?: (t: string) => void, fetchFn?: typeof fetch, esperaMs?: number }} [o]
 */
export async function pedirConReintentos(base, p, { reintentos = REINTENTOS_503, log = () => {}, ...ctx } = {}) {
  let r = await pedir(base, p, ctx);
  for (let i = 0; i < reintentos && r.estado === 503; i++) {
    log(`${p.id}: 503 en ${base}, reintento ${i + 1}`);
    r = await pedir(base, p, ctx);
  }
  return r;
}

/** Escribe en stdout y espera a que salga entero (con una tubería, `process.exit` lo cortaría a 64 KiB). */
export function escribirTodo(texto) {
  return new Promise((resolve) => process.stdout.write(`${texto}\n`, () => resolve(undefined)));
}

function opciones(args) {
  const o = { destino: "nuevo", solo: null, coincide: filtroSolo(null), sobrescribirViejo: false, salida: null, esperaMs: ESPERA_S * 1000 };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--destino") o.destino = args[++i];
    else if (args[i] === "--solo") {
      o.solo = args[++i];
      o.coincide = filtroSolo(o.solo);
    } else if (args[i] === "--sobrescribir-viejo") o.sobrescribirViejo = true;
    else if (args[i] === "--salida") o.salida = args[++i];
    else if (args[i] === "--espera") o.esperaMs = Number(args[++i]) * 1000;
    else throw new Error(`opción desconocida: ${args[i]}`);
  }
  if (!["nuevo", "viejo"].includes(o.destino)) throw new Error("--destino es nuevo o viejo");
  if (!(o.esperaMs > 0)) throw new Error("--espera es un número de segundos > 0");
  return o;
}

/**
 * ¿Se resume la petición en la forma del dato al grabarla o al compararla con `viejo/`? Las de
 * valores de `/api/indicadores`, salvo las que ya tienen `viejo/` en la forma de antes (fase 3): esas
 * siguen como se grabaron, para que sus diferencias y las huellas que las aprueban no cambien.
 * @param {Peticion} p
 */
export function resumenDatoPara(p, textoViejo = leerSiExiste(path.join(DIR_PARIDAD, "viejo", `${p.id}.tsv`))) {
  if (!esPeticionDato(p.ruta)) return false;
  return textoViejo === null || leerResumen(textoViejo).cabeceras.get("resumen") === RESUMEN_DATO;
}

const leerSiExiste = (f) => (existsSync(f) ? readFileSync(f, "utf8") : null);

async function grabar(base, o) {
  const dir = path.join(DIR_PARIDAD, o.destino);
  const peticiones = leerPeticiones().filter((p) => o.coincide(p.id));
  // viejo/ está congelado: se le pueden AÑADIR peticiones nuevas (`--solo`), nunca regrabar una que
  // ya tenga, salvo con --sobrescribir-viejo (y explicándolo en el commit).
  if (o.destino === "viejo" && !o.sobrescribirViejo) {
    const ya = peticiones.filter((p) => existsSync(path.join(dir, `${p.id}.tsv`))).map((p) => p.id);
    if (ya.length > 0) {
      throw new Error(`viejo/ está congelado y ya tiene ${ya.join(", ")}: graba solo las nuevas (--solo) o usa --sobrescribir-viejo`);
    }
  }
  mkdirSync(dir, { recursive: true });
  for (const p of peticiones) {
    const t0 = Date.now();
    const viejo = o.destino === "viejo";
    // La forma del resumen la decide el `viejo/` que hubiera ANTES de esta grabación.
    const dato = resumenDatoPara(p);
    const r = await pedirConReintentos(base, viejo ? { id: p.id, ruta: rutaVieja(p) } : p, { esperaMs: o.esperaMs });
    // Un tiempo agotado o un 5xx no se graba: sería congelar un fallo pasajero como lo de siempre.
    if (r.error || r.estado >= 500) throw new Error(`${p.id} (${base}): ${r.error ?? `estado ${r.estado}`}; no se graba`);
    // Una petición SIN forma vieja que se añade hoy a `viejo/` la contesta un servidor de después de
    // C14b: se resume como la compara `comparar` (con el nombre de antes), o una cartografía con fecha
    // saldría distinta de sí misma (fase 6, H0). Con forma vieja, tal cual.
    const texto = resumir(r, { nuevo: !viejo || !p.vieja, dato });
    writeFileSync(path.join(dir, `${p.id}.tsv`), texto);
    console.log(`${p.id}: ${texto.length} B en ${Date.now() - t0} ms`);
  }
}

/** Las diferencias de todas las peticiones (o las que dejan pasar `coincide`) a partir de un resumen nuevo de cada una. */
async function diferenciasDe(resumenNuevo, coincide) {
  const peticiones = leerPeticiones();
  const nuevos = new Map();
  for (const p of peticiones.filter((x) => coincide(x.id))) nuevos.set(p.id, await resumenNuevo(p));
  // El mapa de claves, de todas las peticiones en forma general (las que no se piden, de nuevo/).
  const textosGenerales = peticiones.filter(esFormaGeneral).map((p) => {
    const f = path.join(DIR_PARIDAD, "nuevo", `${p.id}.tsv`);
    return nuevos.get(p.id) ?? (existsSync(f) ? readFileSync(f, "utf8") : "");
  });
  const claves = mapaClaves(textosGenerales);
  const todas = [];
  for (const [id, texto] of nuevos) {
    const p = peticiones.find((x) => x.id === id);
    const fichero = path.join(DIR_PARIDAD, "viejo", `${id}.tsv`);
    if (!existsSync(fichero)) {
      todas.push({ peticion: id, clave: "(fichero)", columna: "viejo", antes: "(no está)", despues: "" });
      continue;
    }
    todas.push(...sinRutaVieja(diferencias(id, readFileSync(fichero, "utf8"), texto, opcionesComparar(p, claves)), p));
  }
  return todas;
}

async function informar(todas, aprobadas) {
  const { pendientes, usadas, rotas } = aplicarAprobadas(todas, aprobadas);
  const lineas = [
    ...pendientes.map(textoDiferencia),
    ...rotas.map((r) => `regla con otra huella (${r.n} diferencias, ahora ${r.huella}): ${r.linea}`),
    `paridad: ${todas.length} diferencias, ${todas.length - pendientes.length} aprobadas ` +
      `(${usadas.size} de ${aprobadas.length} reglas), ${pendientes.length} pendientes`,
  ];
  await escribirTodo(lineas.join("\n"));
  return pendientes.length === 0;
}

async function comparar(base, o) {
  const aprobadas = leerAprobadas();
  const todas = await diferenciasDe(
    async (p) => {
      const r = await pedirConReintentos(base, p, { esperaMs: o.esperaMs, log: (t) => console.error(t) });
      if (r.error) console.error(`${p.id} (${base}): ${r.error}`);
      return resumir(r, { nuevo: true, dato: resumenDatoPara(p) });
    },
    o.coincide,
  );
  for (const ruta of FIXTURES_BYTE_A_BYTE) {
    const { cuerpo, estado } = await pedirConReintentos(base, { id: ruta, ruta }, { esperaMs: o.esperaMs });
    const grabado = readFileSync(path.join(DIR_FIXTURES_API, nombreFixture(ruta)), "utf8");
    const ahora = estado === 200 ? textoFixture(ruta, cuerpo) : `HTTP ${estado}`;
    if (ahora !== grabado) {
      todas.push({ peticion: `fixtures/api/${nombreFixture(ruta)}`, clave: "(fichero)", columna: "bytes", antes: huella(grabado), despues: huella(ahora) });
    }
  }
  return await informar(todas, aprobadas);
}

// ── Cruzar dos servidores (fase 4, D0) ──────────────────────────────────────

/**
 * Las diferencias de una petición entre las respuestas de dos servidores (A antes, B después),
 * resumidas igual: la del dato si es una petición de valores (`esPeticionDato`), la de siempre si
 * no. Las dos son de ahora (`nuevo`) y tienen la misma forma, así que no hay forma vieja que
 * descontar ni padres que traducir (`formaGeneral` y `claveSinPrefijo`, apagados); `resto` va campo a
 * campo en la forma general y en la del dato. Pura.
 * @param {Peticion} p
 * @param {{ estado: number, cabeceras: unknown, cuerpo: unknown }} a
 * @param {{ estado: number, cabeceras: unknown, cuerpo: unknown }} b
 */
export function cruzarRespuestas(p, a, b) {
  const dato = esPeticionDato(p.ruta);
  const cuerpo = (r) => (r.huellaTexto && esObjeto(r.cuerpo) ? { ...r.cuerpo, "(huella)": r.huellaTexto } : r.cuerpo);
  const textoA = resumir({ id: p.id, ruta: p.ruta, estado: a.estado, cabeceras: a.cabeceras, cuerpo: cuerpo(a) }, { nuevo: true, dato });
  const textoB = resumir({ id: p.id, ruta: p.ruta, estado: b.estado, cabeceras: b.cabeceras, cuerpo: cuerpo(b) }, { nuevo: true, dato });
  return { textoA, textoB, difs: diferencias(p.id, textoA, textoB, { formaGeneral: false, claveSinPrefijo: false, porCampo: esFormaGeneral(p) }) };
}

/** ¿Lleva la petición esa opción de `peticiones.tsv`? */
export const tieneOpcion = (/** @type {Peticion} */ p, /** @type {string} */ o) => p.opciones?.includes(o) ?? false;

/** El tipo de contenido sin parámetros (`application/json; charset=utf-8` → `application/json`). */
const tipoDe = (cabeceras) => {
  const v = typeof cabeceras?.get === "function" ? cabeceras.get("content-type") : cabeceras?.["content-type"];
  return String(v ?? "").split(";")[0].trim().toLowerCase();
};

/**
 * @typedef {{ estado: number, tipo: string, json: boolean, filas: boolean | null,
 *   indicador?: string, nivel?: string, minFilas?: number }} Forma
 * `filas`: en una petición de valores con estado 200, si tiene que traer filas (`true`) o puede no
 * traerlas (`false`, opción `sin-filas`); `null` si no aplica. En esas mismas, `indicador` y `nivel`:
 * los que tiene que decir el cuerpo (el de OTRA petición no es comparable), y `minFilas`: la mitad de
 * las filas de `nuevo/` (una sola fila donde se esperan cientos tampoco).
 */

/** Un parámetro de la consulta de una ruta del TSV (sin codificar), o `undefined`. */
function parametroDe(ruta, nombre) {
  const i = ruta.indexOf("?");
  if (i < 0) return undefined;
  for (const par of ruta.slice(i + 1).split("&")) {
    const j = par.indexOf("=");
    if ((j < 0 ? par : par.slice(0, j)) === nombre) return j < 0 ? "" : par.slice(j + 1);
  }
  return undefined;
}

/**
 * Lo que dice un campo del cuerpo en un resumen de `nuevo/`: su cabecera `dato.<campo>` (la forma del
 * dato) o el campo de `cuerpo` (la de antes), o `undefined` si no está (o va como su huella).
 */
function campoDeNuevo(cabeceras, campo) {
  const leer = (t) => {
    try {
      return JSON.parse(t);
    } catch {
      return undefined;
    }
  };
  if (cabeceras.has(`dato.${campo}`)) return leer(cabeceras.get(`dato.${campo}`));
  const cuerpo = cabeceras.has("cuerpo") ? leer(cabeceras.get("cuerpo")) : undefined;
  return esObjeto(cuerpo) ? cuerpo[campo] : undefined;
}

/**
 * La forma que tiene que tener la respuesta de una petición para poder decir que es «igual»: el
 * estado y el tipo de contenido que tiene hoy en `nuevo/` (lo que el servidor sirve con los cambios
 * aprobados; `viejo/` guarda el estado de rutas que ya no existen), JSON si allí lo es, y en una de
 * valores con 200, filas salvo `sin-filas`, el indicador y el nivel de ESA petición (los de `nuevo/`,
 * que dice el indicador vivo de un alias; si no los tiene, los de la ruta) y al menos la mitad de las
 * filas de `nuevo/` (D3: dos lados que contestan lo mismo de otra petición, o una fila donde se
 * esperan cientos, no son «igual»). `null` si la petición no tiene `nuevo/`.
 * @param {Peticion} p
 * @returns {Forma | null}
 */
export function formaEsperada(p, textoNuevo = leerSiExiste(path.join(DIR_PARIDAD, "nuevo", `${p.id}.tsv`))) {
  if (textoNuevo === null) return null;
  const { cabeceras: c, listas } = leerResumen(textoNuevo);
  const estado = Number(c.get("estado"));
  const tipo = String(c.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const dato = esPeticionDato(p.ruta) && estado === 200;
  const deNuevo = (campo) => {
    const v = campoDeNuevo(c, campo);
    return typeof v === "string" ? v : parametroDe(p.ruta, campo);
  };
  return {
    estado,
    tipo,
    json: /json/.test(tipo),
    filas: dato ? !tieneOpcion(p, "sin-filas") : null,
    ...(dato
      ? { indicador: deNuevo("indicador"), nivel: deNuevo("nivel"), minFilas: Math.ceil((listas.get("items")?.n ?? 0) / 2) }
      : {}),
  };
}

/** La forma de las respuestas que se comparan byte a byte (`/api/ubicaciones`): 200 y JSON. */
export const FORMA_JSON_200 = Object.freeze({ estado: 200, tipo: "application/json", json: true, filas: null });

/**
 * Por qué una respuesta NO tiene la forma esperada (y no se puede decir que sea igual a nada), o
 * `null` si la tiene. Pura.
 * @param {{ estado: number, cabeceras?: unknown, cuerpo?: unknown, json?: boolean, error?: string }} r
 * @param {Forma | null} f
 */
export function comprobarForma(r, f) {
  if (!f) return "sin forma esperada (la petición no tiene nuevo/)";
  if (r.error) return r.error;
  if (r.estado >= 500) return `estado ${r.estado}`;
  if (r.estado !== f.estado) return `estado ${r.estado}, se espera ${f.estado}`;
  const tipo = tipoDe(r.cabeceras);
  if (f.tipo && tipo !== f.tipo) return `content-type «${tipo}», se espera «${f.tipo}»`;
  if (f.json && r.json === false) return "el cuerpo no es JSON";
  if (f.filas !== null) {
    if (!esObjeto(r.cuerpo) || !Array.isArray(r.cuerpo.items)) return "el cuerpo no trae «items»";
    if (f.filas && r.cuerpo.items.length === 0) return "sin filas, y la petición las trae (no es «sin-filas»)";
    for (const campo of /** @type {const} */ (["indicador", "nivel"])) {
      if (f[campo] !== undefined && r.cuerpo[campo] !== f[campo]) {
        return `el cuerpo es de otra petición: ${campo} «${r.cuerpo[campo]}», se espera «${f[campo]}»`;
      }
    }
    if (f.filas && f.minFilas && r.cuerpo.items.length < f.minFilas) {
      return `${r.cuerpo.items.length} filas, se esperan al menos ${f.minFilas} (la mitad de las de nuevo/)`;
    }
  }
  return null;
}

/** La diferencia de una petición que no se pudo comparar: cuenta, sin aprobar. */
const sinComparar = (peticion, motivoA, motivoB) => ({
  peticion,
  clave: "(cabecera)",
  columna: "sin-comparar",
  antes: `A: ${motivoA ?? "bien"}`,
  despues: `B: ${motivoB ?? "bien"}`,
});

/**
 * La lógica de red de `cruzar`, sin red propia (`fetchFn` inyectable): cada petición a A y enseguida a
 * B, en serie, con los reintentos de 503; sus diferencias (`cruzarRespuestas`) y, si una de las dos no
 * tiene la forma esperada (`esperada(p)`, `comprobarForma`), «sin comparar». Después, las de
 * `byteABytes` (rutas de `/api/ubicaciones`), A frente a B byte a byte, con la misma regla. Devuelve
 * `[id, diferencias][]` en orden.
 * @param {Peticion[]} peticiones
 */
export async function cruzarPeticiones(peticiones, baseA, baseB, {
  fetchFn = fetch,
  esperaMs = ESPERA_S * 1000,
  reintentos = REINTENTOS_503,
  esperada = (/** @type {Peticion} */ p) => formaEsperada(p),
  byteABytes = /** @type {string[]} */ ([]),
  log = (/** @type {string} */ _t) => {},
  alResumir = /** @type {((p: Peticion, a: string, b: string) => void) | null} */ (null),
} = {}) {
  const ctx = { fetchFn, esperaMs, reintentos, log };
  /** @type {[string, ReturnType<typeof diferencias>][]} */
  const porPeticion = [];
  const motivos = (id, a, b, forma) => {
    const mA = comprobarForma(a, forma);
    const mB = comprobarForma(b, forma);
    if (mA) log(`${id}: lado A (${baseA}): ${mA}`);
    if (mB) log(`${id}: lado B (${baseB}): ${mB}`);
    return mA || mB ? sinComparar(id, mA, mB) : null;
  };
  for (const p of peticiones) {
    const a = await pedirConReintentos(baseA, p, ctx);
    const b = await pedirConReintentos(baseB, p, ctx);
    const { textoA, textoB, difs } = cruzarRespuestas(p, a, b);
    alResumir?.(p, textoA, textoB);
    const sc = motivos(p.id, a, b, esperada(p));
    if (sc) difs.push(sc);
    log(`${p.id}: A ${a.estado}, B ${b.estado}`);
    porPeticion.push([p.id, difs]);
  }
  for (const ruta of byteABytes) {
    const id = `fixtures/api/${nombreFixture(ruta)}`;
    const a = await pedirConReintentos(baseA, { id, ruta }, ctx);
    const b = await pedirConReintentos(baseB, { id, ruta }, ctx);
    const sc = motivos(id, a, b, FORMA_JSON_200);
    if (sc) {
      porPeticion.push([id, [sc]]);
      continue;
    }
    const ta = textoFixture(ruta, a.cuerpo);
    const tb = textoFixture(ruta, b.cuerpo);
    porPeticion.push([id, ta === tb ? [] : [{ peticion: id, clave: "(fichero)", columna: "bytes", antes: huella(ta), despues: huella(tb) }]]);
  }
  return porPeticion;
}

/**
 * El informe legible de `cruzar`: una línea por petición (`=` igual; `≠` con sus diferencias, cada
 * una con clave, columna, antes y después, y `[aprobada]` si la aprueba una regla) y el recuento.
 * `porPeticion`: `[id, difs][]` en el orden pedido. Devuelve `{texto, pendientes}`. Pura.
 */
export function informeCruzado(porPeticion, aprobadas) {
  const todas = porPeticion.flatMap(([, ds]) => ds);
  const { pendientes, usadas, rotas } = aplicarAprobadas(todas, aprobadas);
  const pendiente = new Set(pendientes);
  const lineas = [];
  let iguales = 0;
  let sinCompararN = 0;
  for (const [id, ds] of porPeticion) {
    if (ds.length === 0) {
      iguales++;
      lineas.push(`= ${id}`);
      continue;
    }
    if (ds.some((d) => d.columna === "sin-comparar")) sinCompararN++;
    const n = ds.filter((d) => pendiente.has(d)).length;
    lineas.push(`≠ ${id}: ${ds.length} diferencias, ${n} sin aprobar`);
    for (const d of ds) {
      lineas.push(`    ${pendiente.has(d) ? "" : "[aprobada] "}${d.clave} · ${d.columna}: «${d.antes}» → «${d.despues}»`);
    }
  }
  for (const r of rotas) lineas.push(`regla con otra huella (${r.n} diferencias, ahora ${r.huella}): ${r.linea}`);
  lineas.push(
    `cruzar: ${porPeticion.length} peticiones, ${iguales} iguales, ${porPeticion.length - iguales} con diferencias ` +
      `(${sinCompararN} sin comparar); ${todas.length} diferencias, ${todas.length - pendientes.length} aprobadas ` +
      `(${usadas.size} reglas), ${pendientes.length} sin aprobar`,
  );
  return { texto: lineas.join("\n"), pendientes };
}

async function cruzar(baseA, baseB, o) {
  const aprobadas = leerAprobadas();
  const peticiones = leerPeticiones().filter((p) => o.coincide(p.id));
  const byteABytes = FIXTURES_BYTE_A_BYTE.filter((r) => !o.solo || o.coincide(`fixtures/api/${nombreFixture(r)}`));
  if (peticiones.length === 0 && byteABytes.length === 0) throw new Error(`--solo ${o.solo} no deja ninguna petición`);
  const porPeticion = await cruzarPeticiones(peticiones, baseA, baseB, {
    esperaMs: o.esperaMs,
    byteABytes,
    log: (t) => console.error(t),
    alResumir: o.salida
      ? (p, textoA, textoB) => {
          for (const [lado, texto] of [["a", textoA], ["b", textoB]]) {
            mkdirSync(path.join(o.salida, lado), { recursive: true });
            writeFileSync(path.join(o.salida, lado, `${p.id}.tsv`), texto);
          }
        }
      : null,
  });
  const { texto, pendientes } = informeCruzado(porPeticion, aprobadas);
  await escribirTodo(texto);
  return pendientes.length === 0;
}

/** Sin red: la huella de lo que aprueba cada regla ahora, con viejo/ y nuevo/. */
async function huellas() {
  const todas = await diferenciasDe(async (p) => {
    const f = path.join(DIR_PARIDAD, "nuevo", `${p.id}.tsv`);
    return existsSync(f) ? readFileSync(f, "utf8") : "";
  }, () => true);
  const aprobadas = leerAprobadas();
  const reglas = aprobadas.map((a) => ({ a, p: patron(a.peticion), c: patron(a.clave), k: patron(a.columna) }));
  const porRegla = new Map(aprobadas.map((a) => [a, []]));
  for (const d of todas) {
    const r = reglas.find((x) => x.p.test(d.peticion) && x.c.test(d.clave) && x.k.test(d.columna));
    if (r) porRegla.get(r.a).push(d);
  }
  for (const [a, ds] of porRegla) {
    const h = huellaDiferencias(ds);
    console.log(`${a.huella === h ? "=" : a.huella ? "≠" : "+"}\t${h}\t${ds.length}\t${a.peticion}\t${a.clave}\t${a.columna}`);
  }
  return informar(todas, aprobadas);
}

async function main() {
  const [orden, base, ...resto] = process.argv.slice(2);
  // `process.exitCode` y no `process.exit`: con la salida en una tubería, salir a la fuerza corta el
  // informe (64 KiB) y se pierde el recuento del final.
  if (orden === "huellas") {
    if (!(await huellas())) process.exitCode = 1;
    return;
  }
  const esBase = (b) => !!b && /^https?:\/\//.test(b);
  if (!["grabar", "comparar", "cruzar"].includes(orden) || !esBase(base) || (orden === "cruzar" && !esBase(resto[0]))) {
    console.error(
      "uso: node scripts/nucleo/paridad.mjs grabar|comparar <base http(s)> [--destino nuevo|viejo] [--solo id,patrón*,…] [--espera s]\n" +
        "     node scripts/nucleo/paridad.mjs cruzar <baseA> <baseB> [--solo id,patrón*,…] [--salida <dir>] [--espera s]\n" +
        "     node scripts/nucleo/paridad.mjs huellas",
    );
    process.exitCode = 2;
    return;
  }
  if (orden === "cruzar") {
    const [baseB, ...mas] = resto;
    if (!(await cruzar(base, baseB, opciones(mas)))) process.exitCode = 1;
    return;
  }
  const o = opciones(resto);
  if (orden === "grabar") await grabar(base, o);
  else if (!(await comparar(base, o))) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`paridad: ${e.message}`);
    process.exitCode = 1;
  });
}
