// ─────────────────────────────────────────────────────────────────────────────
// Reasignar ubicaciones: «en ESTE escenario, Burgos pertenece a La Rioja».
//
// Es la segunda «funcionalidad de las ubicaciones» tras la fusión (`fusion.ts`), y su
// espejo en memoria de «Mover…» de /admin/territorios: la misma pregunta —de quién es
// esta ubicación— respondida sin escribir la base de datos. La intención la guarda el
// workspace (`store/reasignacionSlice.ts`); aquí se decide qué significa, en puro.
//
// UN SOLO PUNTO DE INYECCIÓN. El cliente pregunta «el padre de X» por dos vías: las aristas de
// la jerarquía (`Hierarchy`, de `/api/ubicaciones`) y las propiedades de las features. `aplicarReasignaciones` reescribe
// las aristas y produce la jerarquía EFECTIVA; los consumidores de `useHierarchy()` no se tocan. Si
// cada consumidor corrigiera por su cuenta, bastaría que uno se olvidase para que la comunidad sumase
// a Burgos en el mapa y no en la Tabla. Ningún nivel tiene ya lista de pertenencia propia: las
// subregiones la perdieron en la fase 3 (C4) y las comunidades en C5b (`Comunidad.provincias`, de
// `/api/ccaa`): los hijos de cualquier padre son los que la jerarquía efectiva cuelga de él
// (`childrenOf`) y las unidades de un nivel, las suyas (`unidadesDe`).
//
// Reglas, con su porqué:
//
// 1. **Vigencia**: una reasignación rige en `(desde ?? −∞) ≤ año < (hasta ?? +∞)`; el
//    `hasta` es EXCLUSIVO como el `daterange [)` de la base, para que «1980–2000» y
//    «desde 2000» no se pisen en 2000. Con `anio === null` (la vista no tiene año) solo
//    rigen las que NO tienen fechas: una reasignación fechada afirma algo de un año
//    concreto, y aplicarla sin saber el año sería adivinar —y el mapa parpadearía al
//    llegar el periodo servido y descubrir que no tocaba—.
// 2. **Aristas**: cada movimiento vigente se materializa como arista `hijo → destino` y
//    se QUITA explícitamente la arista base del hijo. `buildHierarchy` resuelve dos
//    aristas del mismo hijo con «gana la última»; fiarse de eso convertiría el orden del
//    array en semántica. Los hijos cuyo padre base sale por PREFIJO (municipio, sección)
//    no tienen arista que quitar: su `origen` se calcula con `base.parentOf`. Así el
//    `parentOf` efectivo es reasignación → arista → prefijo, por construcción.
// 3. **`nivelesEnumerados`**: los niveles hijo cuyas aristas BASE están completas. Una
//    arista de override de municipio no convierte a la provincia en enumerable: sin el
//    gate, `childrenOf(provincia)` devolvería ese único municipio y `totalInferiores`
//    diría «1 de 1». Las virtuales son la excepción: sus hijos SON sus reasignaciones.
// 4. **Virtuales** (`VIR:<id>`): una virtual con 0 hijos vigentes no existe (ni arista,
//    ni comunidad, ni contorno): es lo que pasa al mover el cursor fuera de su periodo.
//    Si cuelga de la rama de la raíz (un país virtual hecho de comunidades) entra en
//    `ramaRaiz`, o `childLevel` la mandaría a las divisiones del mundo. Sus hijos son de
//    UN nivel (`nivelContenidoDe`): reasignaciones que apuntan a ella o virtuales que
//    cuelgan de ella (anidadas). La del nivel más alto (una subregión virtual) no tiene
//    padre (`padre: null`) y está enraizada por definición.
//    El hijo de una reasignación es SIEMPRE real: mover una virtual es reescribir su
//    `padre` (`moverVirtual`), no crear una reasignación con hijo `VIR:`. Si se
//    admitieran las dos vías, el padre de una virtual tendría dos fuentes de verdad
//    —`v.padre` y una reasignación con fechas— y cada consumidor tendría que decidir
//    cuál gana; además la vigencia de una virtual ya la dan sus hijos, no ella.
// 5. **Padres vacíos**: el padre de un nivel enumerado que se queda sin hijos no existe, como
//    en el servidor (una comunidad sin provincias no es un hueco sin dato, es una comunidad
//    que no existe): su arista se quita, o `childrenOf(España)` seguiría contando a Castilla y
//    León vacía («16 de 17») y `unidadesDe` la listaría.
// 6. **Raíz**: la raíz vive con dos códigos (ES en el grafo, ESP en el mapa) y el
//    servidor emite la arista país→subregión para los dos. Moverla mueve los dos.
// 7. **Identidad**: sin nada vigente se devuelven LOS MISMOS objetos de entrada. Los
//    memos de React comparan por referencia; un array nuevo e igual re-renderiza el mapa
//    entero por nada.
//
// Padres con dato OBSERVADO (provincia, país) no se pueden recomponer desde sus hijos
// sin perder lo que solo ellos publican: se ajustan por delta (`ajustarPorReasignacion`) con lo
// que entra y sale de su subárbol a CUALQUIER profundidad (`Afectados.entradasProfundasDe`/
// `salidasProfundasDe`: una provincia que pierde una sección). Los padres compuestos en cliente
// (CCAA, subregión, virtuales de esos niveles) no necesitan ajuste: basta la jerarquía efectiva.
//
// Lo que es de un DOMINIO no se decide aquí (fase 5, P7c): el bloque de un padre ajustado lo corrige
// el dominio que lo aporta (`Dominio.reasignacion`, por el catálogo), y lo que una reasignación le hace
// a su modelo (el electoral: las circunscripciones afectadas, la virtual de 0 escaños y su re-reparto,
// `lib/dominios/electoral/rereparto.ts`) lo resuelve él con lo que da esta capa (`Afectados`).
// ─────────────────────────────────────────────────────────────────────────────

import type {
  HierarchyData,
  HierarchyEdge,
  Miembro,
  RaizDesc,
  UbicacionReasignada,
  UbicacionVirtual,
} from "@/lib/types";
import { buildHierarchy, type Hierarchy } from "./hierarchy";
import { clavesDePesoEnFila, type PiezaMovida } from "./agregado";
import { codigoOficial, esVirtual, idDeVirtual, virtualCode } from "./ambito";
import { indicadorAgg } from "./indicadores";
import { partirClaveEfectiva } from "./claveIndicador";
import { aproximado, bloqueado } from "./procedencia";
import { combinarFlagsDe, esPermisiva, puedeDerivar } from "./licencias";
import type { Aproximacion, Aproximar } from "./aproximacion";
import { FUENTE_MIXTA } from "./fuentes";
import { textoAnio } from "./historico";
import {
  EditorValores, celdaDe, celdasDeFila, conValores, numeroDe, ranuraDeClave, tieneValores, type Fila,
} from "./fila";
import { catalogo, type ClaveMedida } from "./medida";
import { t, type Locale } from "@/lib/i18n";
import { compararTexto } from "@/lib/i18n/formato";

/**
 * Tope duro de reasignaciones por escenario (cada una es una arista y un delta). Alto a
 * propósito: una provincia virtual hecha de municipios son decenas de reasignaciones de
 * golpe; el tope solo está para que un workspace importado no reviente la composición.
 */
export const MAX_REASIGNACIONES = 1000;

/**
 * Paleta de identidad de las unidades virtuales (borde y chip). Propia y DISTINTA de
 * `FUSION_COLORS` y de `GROUP_COLORS`: una virtual convive en pantalla con fusiones y
 * grupos, y el color es lo único que los distingue a golpe de vista.
 */
export const VIRTUAL_COLORS: readonly string[] = [
  "#6366f1", // indigo-500
  "#d946ef", // fuchsia-500
  "#eab308", // yellow-500
  "#10b981", // emerald-500
  "#dc2626", // red-600
  "#64748b", // slate-500
];

/**
 * Tope de virtuales. Ya no es «una por color»: con virtuales en cualquier nivel (y
 * anidadas) seis se quedaban cortas, y la paleta CICLA (`siguienteColor`): dos virtuales
 * del mismo color casi nunca conviven en la misma vista, porque suelen ser de niveles
 * distintos.
 */
export const MAX_VIRTUALES = 24;

// ─── Vigencia ──────────────────────────────────────────────────────────────────

/** ¿Rige `r` en `anio`? Ver la regla 1 de la cabecera (`hasta` exclusivo; null = sin fechas). */
export function vigenteEn(r: UbicacionReasignada, anio: number | null): boolean {
  const desde = r.desde ?? null;
  const hasta = r.hasta ?? null;
  if (anio === null) return desde === null && hasta === null;
  return (desde === null || desde <= anio) && (hasta === null || anio < hasta);
}

/** Las reasignaciones que rigen en `anio`, en su orden. */
export function reasignacionesVigentes(
  lista: readonly UbicacionReasignada[],
  anio: number | null,
): UbicacionReasignada[] {
  return lista.filter((r) => vigenteEn(r, anio));
}

// ─── Identidad de unidades ─────────────────────────────────────────────────────

const claveDe = (m: Miembro) => `${m.nivel}:${m.codigo}`;

/**
 * Los códigos con los que una unidad aparece en los datos: el suyo. La raíz tiene uno solo desde la
 * fase 3 (C9a: su clave; el segundo nombre de antes, `codigoMapa`, salió en C14b).
 */
function codigosDe(m: Miembro, raiz: RaizDesc | null | undefined): string[] {
  const c = codigoOficial(m.codigo).trim();
  if (raiz && m.nivel === raiz.nivel) {
    const r = [raiz.codigo.trim()];
    if (r.includes(c)) return r;
  }
  return [c];
}

/** La unidad con su código oficial; la raíz, siempre por su código del grafo (su clave). */
export function canon(m: Miembro, raiz: RaizDesc | null | undefined): Miembro {
  return { nivel: m.nivel, codigo: codigosDe(m, raiz)[0] };
}

export const mismaUnidad = (a: Miembro, b: Miembro, raiz: RaizDesc | null | undefined) =>
  claveDe(canon(a, raiz)) === claveDe(canon(b, raiz));

/** El padre BASE de una unidad, con su nivel; null si la base no lo resuelve. */
function padreBase(base: Hierarchy, m: Miembro): Miembro | null {
  const nivel = base.parentLevel(m.nivel);
  const codigo = nivel ? base.parentOf(m.codigo, m.nivel) : null;
  return nivel && codigo ? canon({ nivel, codigo }, base.raiz) : null;
}

/** ¿Se llega de `desde` a `objetivo` subiendo por `padresDe`? Con visitados: un dato con
 *  un ciclo entre virtuales no cuelga la interfaz. */
function llegaA(
  desde: Miembro,
  objetivo: Miembro,
  padresDe: (m: Miembro) => Miembro[],
): boolean {
  const meta = claveDe(objetivo);
  const vistos = new Set<string>();
  const pila = [desde];
  while (pila.length > 0) {
    const m = pila.pop()!;
    const k = claveDe(m);
    if (k === meta) return true;
    if (vistos.has(k)) continue;
    vistos.add(k);
    pila.push(...padresDe(m));
  }
  return false;
}

// ─── Afectados ─────────────────────────────────────────────────────────────────

/** Un movimiento APLICADO: la reasignación, el padre base del hijo y el padre nuevo. */
export interface Movimiento {
  r: UbicacionReasignada;
  /** Padre BASE del hijo (canónico), o null si la base no lo resuelve. */
  origen: Miembro | null;
  /** Padre efectivo (canónico; puede ser `VIR:<id>`). */
  destino: Miembro;
}

/**
 * Lo que una composición de reasignaciones toca, para los consumidores que tienen que
 * corregir algo más que la jerarquía (supresión del valor servidor, delta, notas). Las
 * consultas aceptan la unidad con o sin prefijo de agregado y la raíz por cualquiera de
 * sus dos códigos.
 */
export interface Afectados {
  movimientos: Movimiento[];
  /**
   * Nivel → códigos OFICIALES de las unidades cuyo CONTENIDO cambia: origen y destino de
   * cada movimiento (incluidas las `VIR:`) y los ancestros que no comparten (si Burgos
   * pasa de CyL a una virtual colgada de otro país, ese otro país también cambia).
   */
  porNivel: Map<string, Set<string>>;
  /** Hijos que ENTRAN en `p` (movidos a él), canónicos. */
  entradasDe(p: Miembro): Miembro[];
  /** Hijos que SALEN de `p` (su padre base era `p` y ya no lo es), canónicos. */
  salidasDe(p: Miembro): Miembro[];
  /** Padre BASE del hijo movido (para pedir su geometría/resultados al servidor), o null
   *  si `h` no se ha movido. */
  origenDe(h: Miembro): Miembro | null;
  /** Padre efectivo del hijo movido, o null si `h` no se ha movido. */
  destinoDe(h: Miembro): Miembro | null;
  /**
   * Unidades movidas (la HOJA de cada movimiento, de cualquier nivel por debajo de `p`)
   * que ENTRAN en el subárbol de `p`: `p` está en la cadena efectiva del destino y no en
   * la del origen. Incluye a `entradasDe(p)` (el padre directo) y sigue hacia arriba
   * hasta el primer ancestro común: Treviño → Álava entra en Álava y en el País Vasco,
   * no en España. Es lo que necesita quien ajusta un padre por delta sin ser el padre
   * directo (una provincia que gana una sección, un país virtual que gana una comunidad).
   *
   * Regla «cuenta la hoja movida más externa»: las cadenas son las EFECTIVAS, así que una
   * sección cuyo municipio entero también se ha movido solo cruza los padres que la
   * separan de la posición NUEVA de su municipio; donde cruza su municipio, cuenta él (y
   * su dato servido ya la lleva dentro). Nunca se cuentan las dos.
   */
  entradasProfundasDe(p: Miembro): Miembro[];
  /** Lo mismo para las que SALEN del subárbol de `p` (en la cadena del origen y no en la
   *  del destino). Incluye a `salidasDe(p)`. */
  salidasProfundasDe(p: Miembro): Miembro[];
  /**
   * Ancestros EFECTIVOS de `m` (real o virtual), del padre hacia arriba, canónicos (la
   * raíz por su código del grafo): reasignación → arista → prefijo, y para una virtual
   * viva su `padre` y lo que haya encima. Vacío para una virtual que no vive (no existe)
   * y en `SIN_AFECTADOS`: sin nada vigente la jerarquía efectiva ES la base, y se le
   * pregunta a ella.
   */
  ancestrosDe(m: Miembro): Miembro[];
  /** Virtuales con al menos un hijo vigente: una virtual vacía no existe. */
  virtualesVivas: UbicacionVirtual[];
  /**
   * La raíz de la jerarquía con sus DOS códigos (`ES` del grafo, `ESP` del mapa). Los
   * movimientos la nombran por el del grafo; quien pide geometría o compara con
   * `clave` de un país necesita el del mapa (`useMovidos`).
   */
  raiz: RaizDesc | null;
}

const NADA: Miembro[] = [];

/** Identidad estable para cuando no hay nada vigente (los memos comparan referencias). */
export const SIN_AFECTADOS: Afectados = Object.freeze({
  movimientos: [],
  porNivel: new Map<string, Set<string>>(),
  entradasDe: () => NADA,
  salidasDe: () => NADA,
  origenDe: () => null,
  destinoDe: () => null,
  entradasProfundasDe: () => NADA,
  salidasProfundasDe: () => NADA,
  ancestrosDe: () => NADA,
  virtualesVivas: [],
  raiz: null,
});

/**
 * Clave `"nivel:codigo"` (código oficial) de una unidad. Es la de los items que se pasan
 * a `ajustarCircunscripciones`: una sección y un municipio no comparten código, pero
 * nada en el tipo lo garantiza para los niveles que vengan, y el nivel cuesta poco.
 */
export function claveUnidad(m: Miembro): string {
  return `${m.nivel}:${codigoOficial(m.codigo).trim()}`;
}

// ─── Aplicación ────────────────────────────────────────────────────────────────

export interface AplicarReasignacionesInput {
  /** La jerarquía de `/api/ubicaciones` (`jerarquiaDeUbicaciones`), con lo que el cliente compone encima. */
  data: HierarchyData;
  /** `buildHierarchy(data)`: la jerarquía BASE, sin reasignar. */
  base: Hierarchy;
  reasignaciones: readonly UbicacionReasignada[];
  virtuales: readonly UbicacionVirtual[];
  anio: number | null;
}

export interface AplicarReasignacionesOutput {
  /** Payload EFECTIVO: pásalo a `buildHierarchy`. El mismo objeto si nada rige. */
  data: HierarchyData;
  afectados: Afectados;
}

/**
 * Compone la jerarquía efectiva del escenario (ver la cabecera). Lo que no puede
 * aplicarse se ignora en silencio —el chip de la tarjeta lo enseña tachado—:
 *
 * - reasignaciones cuyo hijo es una virtual (el padre de una virtual es `v.padre`);
 * - una segunda reasignación vigente del mismo hijo (gana la primera de la lista; la
 *   validación ya impide los solapes, esto solo blinda un dato corrupto);
 * - destinos `VIR:` que no existen, o cuya cadena de padres no termina en una unidad
 *   real al nivel que toca;
 * - movimientos al mismo padre que ya tenía (no cambian nada y su nota diría a la vez
 *   «Incluye» y «Sin» la misma ubicación);
 * - movimientos que cerrarían un ciclo.
 */
export function aplicarReasignaciones(i: AplicarReasignacionesInput): AplicarReasignacionesOutput {
  const { data, base, virtuales, anio } = i;
  const sinCambios = { data, afectados: SIN_AFECTADOS };
  const vigentes = reasignacionesVigentes(i.reasignaciones, anio);
  if (vigentes.length === 0) return sinCambios;

  const raiz = data.raiz ?? null;
  const virPorId = new Map(virtuales.map((v) => [v.id, v]));

  // Una virtual vale si su cadena de padres termina en una unidad real y cada eslabón
  // cuelga al nivel que toca. Lo demás (padre virtual borrado, ciclo entre virtuales)
  // dejaría aristas a ninguna parte. Una unidad real del nivel de la raíz (los países, que la
  // jerarquía del mundo tiene todos) es la raíz o una de las de su nivel: una que no existe (el código
  // de la raíz de antes de la fase 3, C9a, en un escenario guardado entonces) colgaría la virtual, y lo
  // que se le mueve, de nadie. Los demás niveles pueden estar a medias (los servidos, los sueltos), y
  // sin las unidades de su nivel no se sabe: ahí no se mira.
  const enraizada = new Map<string, boolean>();
  const estaEnraizada = (id: string): boolean => {
    const memo = enraizada.get(id);
    if (memo !== undefined) return memo;
    let ok = false;
    const vistos = new Set<string>();
    let cur = virPorId.get(id);
    while (cur && !vistos.has(cur.id)) {
      vistos.add(cur.id);
      // Sin padre solo vale en el nivel más alto del catálogo: ahí la cadena termina.
      if (cur.padre === null) {
        ok = base.parentLevel(cur.nivel) === null;
        break;
      }
      if (base.parentLevel(cur.nivel) !== cur.padre.nivel) break;
      const pid = idDeVirtual(codigoOficial(cur.padre.codigo));
      if (pid === null) {
        const real = canon(cur.padre, raiz).codigo;
        const reales = cur.padre.nivel === raiz?.nivel ? base.unidadesDe(cur.padre.nivel) : [];
        ok = reales.length === 0 || real === raiz?.codigo.trim() || reales.includes(real);
        break;
      }
      cur = virPorId.get(pid);
    }
    enraizada.set(id, ok);
    return ok;
  };

  // Padres de una unidad durante la aceptación (para descartar ciclos).
  const aceptados = new Map<string, Movimiento>();
  const padresDe = (m: Miembro): Miembro[] => {
    const id = idDeVirtual(m.codigo);
    if (id !== null) {
      const v = virPorId.get(id);
      return v?.padre ? [canon(v.padre, raiz)] : [];
    }
    const mov = aceptados.get(claveDe(m));
    if (mov) return [mov.destino];
    const p = padreBase(base, m);
    return p ? [p] : [];
  };

  for (const r of vigentes) {
    const hijo = canon(r.hijo, raiz);
    if (esVirtual(hijo.codigo) || aceptados.has(claveDe(hijo))) continue;
    const destino = canon(r.padre, raiz);
    if (base.parentLevel(hijo.nivel) !== destino.nivel) continue;
    const vid = idDeVirtual(destino.codigo);
    if (vid !== null) {
      const v = virPorId.get(vid);
      if (!v || v.nivel !== destino.nivel || !estaEnraizada(vid)) continue;
    }
    // La base manda; el `origen` declarado solo vale donde ella calla (divisiones del
    // mundo, sin aristas base): es lo que permite pedir la pieza a su ámbito real.
    const origen = padreBase(base, hijo) ?? (r.origen ? canon(r.origen, raiz) : null);
    if (origen && claveDe(origen) === claveDe(destino)) continue;
    if (llegaA(destino, hijo, padresDe)) continue;
    aceptados.set(claveDe(hijo), { r, origen, destino });
  }
  const movimientos = [...aceptados.values()];
  if (movimientos.length === 0) return sinCambios;

  // Virtuales vivas: destino de algún movimiento, o padre de alguna viva.
  const vivas = new Set<string>();
  for (const m of movimientos) {
    let id = idDeVirtual(m.destino.codigo);
    while (id !== null && !vivas.has(id)) {
      vivas.add(id);
      const v = virPorId.get(id);
      id = v?.padre ? idDeVirtual(codigoOficial(v.padre.codigo)) : null;
    }
  }
  const virtualesVivas = virtuales.filter((v) => vivas.has(v.id));

  // ── Aristas efectivas ──
  const movidos = new Set<string>();
  for (const m of movimientos) {
    for (const c of codigosDe(m.r.hijo, raiz)) movidos.add(`${m.r.hijo.nivel}:${c}`);
  }
  // Niveles completos en las aristas BASE: los que el servidor envía enteros.
  const nivelesEnumerados = data.nivelesEnumerados ?? [...new Set(data.edges.map((e) => e.hijoNivel))];

  const edges: HierarchyEdge[] = data.edges.filter(
    (e) => !movidos.has(`${e.hijoNivel}:${e.hijoCodigo}`),
  );
  for (const m of movimientos) {
    for (const c of codigosDe(m.r.hijo, raiz)) {
      edges.push({
        hijoCodigo: c,
        hijoNivel: m.r.hijo.nivel,
        padreCodigo: m.destino.codigo,
        padreNivel: m.destino.nivel,
      });
    }
  }
  for (const v of virtualesVivas) {
    // Una virtual del nivel más alto no cuelga de nadie: sin arista, como una subregión
    // real (las suyas tampoco tienen padre en el grafo).
    if (v.padre === null) continue;
    const p = canon(v.padre, raiz);
    edges.push({ hijoCodigo: virtualCode(v.id), hijoNivel: v.nivel, padreCodigo: p.codigo, padreNivel: p.nivel });
  }

  // Virtuales que bajan por la rama de la raíz: las que contienen hijos de un nivel
  // `soloRaiz` (un país virtual hecho de comunidades).
  const hijosNivelDe = new Map<string, Set<string>>(); // codigo VIR → niveles de sus hijos
  const anotarHijo = (padre: string, nivelHijo: string) => {
    if (!esVirtual(padre)) return;
    (hijosNivelDe.get(padre) ?? hijosNivelDe.set(padre, new Set()).get(padre)!).add(nivelHijo);
  };
  for (const m of movimientos) anotarHijo(m.destino.codigo, m.r.hijo.nivel);
  for (const v of virtualesVivas) if (v.padre) anotarHijo(codigoOficial(v.padre.codigo), v.nivel);
  const ramaRaiz = new Set(data.ramaRaiz ?? []);
  for (const v of virtualesVivas) {
    const ramas = base.childLevels(v.nivel).filter((l) => base.level(l)?.soloRaiz);
    const deSusHijos = hijosNivelDe.get(virtualCode(v.id));
    if (ramas.some((l) => deSusHijos?.has(l))) ramaRaiz.add(virtualCode(v.id));
  }

  const dataEf: HierarchyData = {
    ...data,
    edges,
    nivelesEnumerados,
    ...(ramaRaiz.size > 0 ? { ramaRaiz: [...ramaRaiz] } : {}),
  };

  // ── Afectados ──
  // Con TODAS las aristas, también la del padre que se queda vacío: su cadena de
  // ancestros es la que dice qué deja de cambiar por encima (sin ella, España contaría
  // como afectada por perder… nada).
  const efectiva = buildHierarchy(dataEf);
  const cadena = (m: Miembro | null): Miembro[] =>
    m ? [m, ...efectiva.ancestros(m.codigo, m.nivel).map((a) => canon(a, raiz))] : [];
  const porNivel = new Map<string, Set<string>>();
  const tocar = (m: Miembro) =>
    (porNivel.get(m.nivel) ?? porNivel.set(m.nivel, new Set()).get(m.nivel)!).add(m.codigo);
  const entradas = new Map<string, Miembro[]>();
  const salidas = new Map<string, Miembro[]>();
  const entradasProf = new Map<string, Miembro[]>();
  const salidasProf = new Map<string, Miembro[]>();
  const porHijo = new Map<string, Movimiento>();
  const push = (idx: Map<string, Miembro[]>, k: string, m: Miembro) =>
    (idx.get(k) ?? idx.set(k, []).get(k)!).push(m);
  for (const mov of movimientos) {
    const hijo = canon(mov.r.hijo, raiz);
    porHijo.set(claveDe(hijo), mov);
    push(entradas, claveDe(mov.destino), hijo);
    if (mov.origen) push(salidas, claveDe(mov.origen), hijo);
    // Diferencia simétrica de las dos cadenas: por encima del primer ancestro común el
    // contenido no cambia (Burgos sigue en España), por debajo sí. Las dos cadenas son
    // EFECTIVAS (la del origen también: si Burgos se fue a La Rioja, lo que sale de
    // Burgos sale de La Rioja, no de Castilla y León), y de ahí la regla «cuenta la hoja
    // más externa» de `entradasProfundasDe`. La hoja queda apuntada en cada padre que
    // cruza: es el índice de las profundas.
    const deO = cadena(mov.origen);
    const deD = cadena(mov.destino);
    const kO = new Set(deO.map(claveDe));
    const kD = new Set(deD.map(claveDe));
    for (const m of deO) {
      if (kD.has(claveDe(m))) continue;
      tocar(m);
      push(salidasProf, claveDe(m), hijo);
    }
    for (const m of deD) {
      if (kO.has(claveDe(m))) continue;
      tocar(m);
      push(entradasProf, claveDe(m), hijo);
    }
  }
  const consulta = (m: Miembro) => claveDe(canon(m, raiz));
  // Memo por unidad: los consumidores preguntan por los mismos padres en cada render y
  // la cadena entera se recorre cada vez.
  const ancestrosMemo = new Map<string, Miembro[]>();
  const ancestrosDe = (m: Miembro): Miembro[] => {
    const c = canon(m, raiz);
    const k = claveDe(c);
    let out = ancestrosMemo.get(k);
    if (!out) {
      // Una virtual que no vive no tiene arista en la efectiva: no existe, no tiene padres.
      out = efectiva.ancestros(c.codigo, c.nivel).map((a) => canon(a, raiz));
      ancestrosMemo.set(k, out.length > 0 ? out : NADA);
    }
    return out.length > 0 ? out : NADA;
  };
  const afectados: Afectados = {
    movimientos,
    porNivel,
    entradasDe: (p) => entradas.get(consulta(p)) ?? NADA,
    salidasDe: (p) => salidas.get(consulta(p)) ?? NADA,
    origenDe: (h) => porHijo.get(consulta(h))?.origen ?? null,
    destinoDe: (h) => porHijo.get(consulta(h))?.destino ?? null,
    entradasProfundasDe: (p) => entradasProf.get(consulta(p)) ?? NADA,
    salidasProfundasDe: (p) => salidasProf.get(consulta(p)) ?? NADA,
    ancestrosDe,
    virtualesVivas,
    raiz,
  };

  // Regla 5 en las aristas: el padre (real, de un nivel enumerado) que se queda sin
  // hijos no existe. Solo los ORÍGENES pueden vaciarse; una virtual viva tiene hijos.
  const conHijos = new Set(edges.map((e) => `${e.padreNivel}:${e.padreCodigo}`));
  const vacios = new Set<string>();
  for (const m of movimientos) {
    const o = m.origen;
    if (!o || esVirtual(o.codigo) || !nivelesEnumerados.includes(m.r.hijo.nivel)) continue;
    const cs = codigosDe(o, raiz);
    if (cs.some((c) => conHijos.has(`${o.nivel}:${c}`))) continue;
    for (const c of cs) vacios.add(`${o.nivel}:${c}`);
  }
  const dataFinal =
    vacios.size === 0
      ? dataEf
      : { ...dataEf, edges: edges.filter((e) => !vacios.has(`${e.hijoNivel}:${e.hijoCodigo}`)) };

  return { data: dataFinal, afectados };
}

// ─── Contenido de una virtual ──────────────────────────────────────────────────

/**
 * El nivel de los hijos de la virtual `v`: el de las reasignaciones que apuntan a ella
 * (sea cual sea su vigencia) o, si no hay, el de las virtuales que cuelgan de ella. `null`
 * si está vacía. Es lo que fija su RAMA: un país virtual hecho de comunidades no puede
 * recibir divisiones del mundo (la Tabla sumaría peras con manzanas y `childLevel` no
 * sabría por cuál bajar). El slice no lo impide —guarda intención—; lo dicen
 * `validarReasignacion`, `destinosValidos` y `validarMoverVirtual`.
 *
 * Si hubiera mezcla (un dato importado a mano) responde el primero que encuentra: la
 * validación solo pregunta «¿es de otro nivel que éste?», y con mezcla siempre lo es.
 */
export function nivelContenidoDe(
  v: UbicacionVirtual,
  reasignaciones: readonly UbicacionReasignada[],
  virtuales: readonly UbicacionVirtual[],
): string | null {
  const cod = virtualCode(v.id);
  for (const r of reasignaciones) {
    // Una reasignación con hijo virtual no se aplica nunca (cabecera, regla 4): no cuenta.
    if (codigoOficial(r.padre.codigo) === cod && !esVirtual(codigoOficial(r.hijo.codigo))) return r.hijo.nivel;
  }
  for (const w of virtuales) {
    if (w.id !== v.id && w.padre && codigoOficial(w.padre.codigo) === cod) return w.nivel;
  }
  return null;
}

/** ¿Admite la virtual `v` hijos de `nivelHijo`? Vacía, admite cualquiera de su nivel. */
const admiteNivel = (
  v: UbicacionVirtual,
  nivelHijo: string,
  reasignaciones: readonly UbicacionReasignada[],
  virtuales: readonly UbicacionVirtual[],
) => {
  const c = nivelContenidoDe(v, reasignaciones, virtuales);
  return c === null || c === nivelHijo;
};

/**
 * Padres POSIBLES de una unidad para buscar ciclos: los de cualquier reasignación suya
 * (sea del año que sea: un ciclo en un solo año ya es un ciclo), el de la base y, para
 * una virtual, su `padre`.
 */
function padresPosibles(
  base: Hierarchy,
  virPorId: ReadonlyMap<string, UbicacionVirtual>,
  reasignaciones: readonly UbicacionReasignada[],
): (m: Miembro) => Miembro[] {
  const raiz = base.raiz;
  return (m) => {
    const id = idDeVirtual(codigoOficial(m.codigo));
    if (id !== null) {
      const v = virPorId.get(id);
      return v?.padre ? [canon(v.padre, raiz)] : [];
    }
    const out = reasignaciones.filter((e) => mismaUnidad(e.hijo, m, raiz)).map((e) => canon(e.padre, raiz));
    const p = padreBase(base, m);
    return p ? [...out, p] : out;
  };
}

// ─── Validación ────────────────────────────────────────────────────────────────

/**
 * Por qué una reasignación no se puede crear:
 * - `fechas`: `desde`/`hasta` no enteros, o `desde >= hasta` (rango vacío).
 * - `destino_desconocido`: el padre es una `VIR:` que no existe.
 * - `nivel_padre`: el padre no está en el nivel inmediatamente superior, o (con ramas)
 *   el hijo no cabe bajo ese padre real: una comunidad no puede colgar de Francia.
 * - `rama`: el padre es una virtual que ya contiene hijos de OTRO nivel (un país virtual
 *   de comunidades no recibe divisiones del mundo; ver `nivelContenidoDe`).
 * - `mismo_padre`: sin fechas y al padre que ya tiene en la base; no cambia nada.
 * - `solape_fechas`: otra reasignación del mismo hijo rige en algún año común. Dos del
 *   mismo hijo con rangos DISJUNTOS sí valen («León en Galicia 1980–2000, en Asturias
 *   desde 2000»).
 * - `ciclo`: el destino acabaría colgando del propio hijo (solo posible con virtuales
 *   mal enraizadas, pero la cadena de padres es dato del usuario).
 */
export type MotivoInvalida =
  | "nivel_padre"
  | "mismo_padre"
  | "ciclo"
  | "destino_desconocido"
  | "solape_fechas"
  | "fechas"
  | "rama";

export interface ValidarReasignacionCtx {
  base: Hierarchy;
  virtuales: readonly UbicacionVirtual[];
  /** Las reasignaciones ya creadas. Al EDITAR una, pásalas sin ella. */
  existentes: readonly UbicacionReasignada[];
}

const esAnio = (x: number | null) => x === null || Number.isInteger(x);

/** ¿Se cruzan `[d1, h1)` y `[d2, h2)`? (null = abierto por ese lado). */
function seSolapan(a: Omit<UbicacionReasignada, "id">, b: Omit<UbicacionReasignada, "id">): boolean {
  const ini = Math.max(a.desde ?? -Infinity, b.desde ?? -Infinity);
  const fin = Math.min(a.hasta ?? Infinity, b.hasta ?? Infinity);
  return ini < fin;
}

/** `null` si la reasignación se puede crear; si no, el primer motivo que lo impide. */
export function validarReasignacion(
  r: Omit<UbicacionReasignada, "id">,
  ctx: ValidarReasignacionCtx,
): MotivoInvalida | null {
  const { base, virtuales, existentes } = ctx;
  const raiz = base.raiz;
  const desde = r.desde ?? null;
  const hasta = r.hasta ?? null;
  if (!esAnio(desde) || !esAnio(hasta) || (desde !== null && hasta !== null && desde >= hasta)) {
    return "fechas";
  }

  const hijo = canon(r.hijo, raiz);
  const padre = canon(r.padre, raiz);
  const virPorId = new Map(virtuales.map((v) => [v.id, v]));
  const vid = idDeVirtual(padre.codigo);
  const vPadre = vid === null ? null : virPorId.get(vid);
  if (vid !== null && !vPadre) return "destino_desconocido";

  const esperado = base.parentLevel(hijo.nivel);
  if (!esperado || padre.nivel !== esperado) return "nivel_padre";
  if (vPadre) {
    // Una virtual responde por su nivel y por lo que YA contiene: la rama la decide su
    // contenido, no la base (que mandaría cualquier país virtual a las divisiones).
    if (vPadre.nivel !== padre.nivel) return "nivel_padre";
    if (!admiteNivel(vPadre, hijo.nivel, existentes, virtuales)) return "rama";
  } else if (
    base.childLevels(padre.nivel).length > 1 &&
    base.childLevel(padre.nivel, padre.codigo) !== hijo.nivel
  ) {
    return "nivel_padre";
  }

  // Donde la base no sabe el padre (divisiones del mundo), vale el `origen` declarado.
  const actual = padreBase(base, hijo) ?? (r.origen ? canon(r.origen, raiz) : null);
  if (desde === null && hasta === null && actual && claveDe(actual) === claveDe(padre)) {
    return "mismo_padre";
  }

  const delHijo = existentes.filter((e) => mismaUnidad(e.hijo, hijo, raiz));
  if (delHijo.some((e) => seSolapan(e, r))) return "solape_fechas";

  // Ciclo: subir desde el destino por TODOS los padres posibles.
  if (llegaA(padre, hijo, padresPosibles(base, virPorId, existentes))) return "ciclo";

  return null;
}

/**
 * Por qué una virtual no se puede mover bajo `padre`:
 * - `destino_desconocido`: el padre es una `VIR:` que no existe.
 * - `nivel_padre`: no está en el nivel inmediatamente superior al de la virtual, o se
 *   pide «sin padre» para una que no es del nivel más alto.
 * - `rama`: el padre no admite hijos de su nivel: un país real de la otra rama (una
 *   comunidad virtual bajo Francia) o una virtual que ya contiene hijos de otro nivel.
 * - `mismo_padre`: ya cuelga de ahí.
 * - `ciclo`: el padre está por debajo de la propia virtual. Con niveles coherentes no
 *   pasa (el padre está un nivel por encima); se comprueba porque la cadena de padres de
 *   las virtuales es dato del usuario y un workspace importado puede traerla torcida.
 */
export type MotivoMoverVirtual = "nivel_padre" | "rama" | "mismo_padre" | "ciclo" | "destino_desconocido";

export interface ValidarMoverVirtualCtx {
  /** La jerarquía BASE (la rama de un padre real es estructural, no del escenario). */
  base: Hierarchy;
  virtuales: readonly UbicacionVirtual[];
  reasignaciones: readonly UbicacionReasignada[];
}

/** `null` si `v` puede pasar a colgar de `padre`; si no, el primer motivo que lo impide. */
export function validarMoverVirtual(
  v: UbicacionVirtual,
  padre: Miembro | null,
  ctx: ValidarMoverVirtualCtx,
): MotivoMoverVirtual | null {
  const { base, virtuales, reasignaciones } = ctx;
  const raiz = base.raiz;
  const esperado = base.parentLevel(v.nivel);
  if (padre === null) {
    if (esperado !== null) return "nivel_padre";
    return v.padre === null ? "mismo_padre" : null;
  }
  const p = canon(padre, raiz);
  const virPorId = new Map(virtuales.map((w) => [w.id, w]));
  const wid = idDeVirtual(p.codigo);
  const w = wid === null ? null : virPorId.get(wid);
  if (wid !== null && !w) return "destino_desconocido";
  if (!esperado || p.nivel !== esperado) return "nivel_padre";
  if (w) {
    if (w.nivel !== p.nivel) return "nivel_padre";
    // Sin contar a la propia `v`: si ya cuelga de `w`, `w` la contiene a ella misma.
    const otras = virtuales.filter((x) => x.id !== v.id);
    if (!admiteNivel(w, v.nivel, reasignaciones, otras)) return "rama";
  } else if (
    base.childLevels(p.nivel).length > 1 &&
    base.childLevel(p.nivel, p.codigo) !== v.nivel
  ) {
    return "rama";
  }
  if (v.padre && mismaUnidad(v.padre, p, raiz)) return "mismo_padre";
  const yo = { nivel: v.nivel, codigo: virtualCode(v.id) };
  if (llegaA(p, yo, padresPosibles(base, virPorId, reasignaciones))) return "ciclo";
  return null;
}

// ─── Destinos del diálogo ──────────────────────────────────────────────────────

export interface DestinosValidosCtx {
  /** La jerarquía EFECTIVA (el padre actual a excluir es el del escenario). */
  hierarchy: Hierarchy;
  /**
   * Las unidades del nivel padre que el llamante tenga cargadas: las de un nivel por encima del país
   * (las subregiones, fase 3, C4) y las del primero bajo la raíz (las comunidades, C5b), de
   * `/api/ubicaciones`, también las que el escenario deja sin hijas (recibir una es lo que las
   * devuelve a la vida); el resto, de lo que el mapa tenga cargado.
   */
  unidadesNivel: Array<{ codigo: string; nombre: string }>;
  virtuales: readonly UbicacionVirtual[];
}

export interface DestinoValido {
  codigo: string;
  nombre: string;
  virtual?: boolean;
}

/**
 * Las unidades REALES de `nivelPadre` bajo las que cabe un hijo de `nivelHijo` (con
 * ramas: una comunidad solo bajo la raíz), sin las que `descartar` diga, por nombre.
 */
function destinosReales(
  nivelPadre: string,
  nivelHijo: string,
  ctx: DestinosValidosCtx,
  descartar: (codigo: string) => boolean,
  locale: Locale,
): DestinoValido[] {
  const { hierarchy } = ctx;
  const raiz = hierarchy.raiz;
  const fuente = ctx.unidadesNivel;
  const conRama = hierarchy.childLevels(nivelPadre).length > 1;
  const vistos = new Set<string>();
  const reales: DestinoValido[] = [];
  for (const u of fuente) {
    // Las listas efectivas ya traen las virtuales: van aparte, con su marca.
    if (esVirtual(u.codigo) || descartar(u.codigo)) continue;
    if (conRama && hierarchy.childLevel(nivelPadre, u.codigo) !== nivelHijo) continue;
    const k = canon({ nivel: nivelPadre, codigo: u.codigo }, raiz).codigo;
    if (vistos.has(k)) continue;
    vistos.add(k);
    reales.push({ codigo: u.codigo, nombre: u.nombre });
  }
  reales.sort((a, b) => compararTexto(a.nombre, b.nombre, locale));
  return reales;
}

/**
 * A qué padres se puede mover `hijo`: las unidades del nivel inmediatamente superior
 * bajo las que el hijo CABE (con ramas: una comunidad solo bajo España o un país virtual
 * de su rama) y las virtuales de ese nivel que admiten su nivel (vacías o con hijos de
 * su mismo nivel: `nivelContenidoDe`), sin su padre actual efectivo. Las reales van por
 * nombre y las virtuales detrás, marcadas.
 *
 * El propio hijo se excluye comparando NIVEL y código, no solo código: la provincia 09
 * (Burgos) y la comunidad 09 (Cataluña) no son la misma unidad, y quitar «09» por código
 * dejaría a Burgos sin poder irse a Cataluña.
 */
export function destinosValidos(
  hijo: Miembro,
  ctx: DestinosValidosCtx & { reasignaciones: readonly UbicacionReasignada[] },
  locale: Locale = "es",
): DestinoValido[] {
  const { hierarchy, virtuales, reasignaciones } = ctx;
  const nivelPadre = hierarchy.parentLevel(hijo.nivel);
  if (!nivelPadre) return [];
  const raiz = hierarchy.raiz;
  const h = canon(hijo, raiz);
  const actualCod = hierarchy.parentOf(h.codigo, h.nivel);
  const actual = actualCod ? canon({ nivel: nivelPadre, codigo: actualCod }, raiz) : null;
  const descartar = (codigo: string) => {
    const m = canon({ nivel: nivelPadre, codigo }, raiz);
    return (actual !== null && claveDe(m) === claveDe(actual)) || claveDe(m) === claveDe(h);
  };

  const reales = destinosReales(nivelPadre, hijo.nivel, ctx, descartar, locale);
  const virtualesOk: DestinoValido[] = virtuales
    .filter(
      (v) =>
        v.nivel === nivelPadre &&
        !descartar(virtualCode(v.id)) &&
        admiteNivel(v, hijo.nivel, reasignaciones, virtuales),
    )
    .map((v) => ({ codigo: virtualCode(v.id), nombre: v.label, virtual: true }));
  return [...reales, ...virtualesOk];
}

/**
 * A qué padres se puede mover la virtual `v` («Mover a otra …» sobre `VIR:x`): las
 * unidades reales del nivel de encima en las que cabe una unidad de SU nivel —la rama
 * la fija el nivel de la virtual, como para una real: una comunidad virtual solo bajo
 * España (o un país virtual de comunidades), una división virtual bajo cualquier otro
 * país— y las virtuales de ese nivel que la admiten, sin la propia `v`, sin sus
 * descendientes (meterla bajo una hija suya cerraría un ciclo) y sin su padre actual.
 * Vacío para una virtual del nivel más alto: no tiene de quién colgar.
 */
export function destinosValidosVirtual(
  v: UbicacionVirtual,
  ctx: DestinosValidosCtx & { reasignaciones: readonly UbicacionReasignada[] },
  locale: Locale = "es",
): DestinoValido[] {
  const { hierarchy, virtuales, reasignaciones } = ctx;
  const nivelPadre = hierarchy.parentLevel(v.nivel);
  if (!nivelPadre) return [];
  const raiz = hierarchy.raiz;
  const actual = v.padre ? canon(v.padre, raiz) : null;
  const esActual = (codigo: string) =>
    actual !== null && claveDe(canon({ nivel: nivelPadre, codigo }, raiz)) === claveDe(actual);

  const reales = destinosReales(nivelPadre, v.nivel, ctx, esActual, locale);

  const virPorId = new Map(virtuales.map((w) => [w.id, w]));
  const yo = { nivel: v.nivel, codigo: virtualCode(v.id) };
  const subeDeVirtual = (m: Miembro): Miembro[] => {
    const id = idDeVirtual(codigoOficial(m.codigo));
    const w = id === null ? null : virPorId.get(id);
    return w?.padre ? [canon(w.padre, raiz)] : [];
  };
  const otras = virtuales.filter((w) => w.id !== v.id);
  const virtualesOk: DestinoValido[] = otras
    .filter(
      (w) =>
        w.nivel === nivelPadre &&
        !esActual(virtualCode(w.id)) &&
        !llegaA({ nivel: w.nivel, codigo: virtualCode(w.id) }, yo, subeDeVirtual) &&
        admiteNivel(w, v.nivel, reasignaciones, otras),
    )
    .map((w) => ({ codigo: virtualCode(w.id), nombre: w.label, virtual: true }));
  return [...reales, ...virtualesOk];
}

// ─── Nueva virtual a partir de unos hijos ──────────────────────────────────────

/**
 * Por qué no se puede crear una unidad virtual con estos hijos (todos estructurales):
 * - `sin_hijos`: no hay ninguno.
 * - `niveles`: son de niveles distintos; una virtual tiene UNA rama por debajo.
 * - `sin_nivel_superior`: ya son del nivel más alto del catálogo; no hay nivel en el
 *   que crear la unidad que los agrupe.
 * - `reasignada`: algún hijo real ya tiene una reasignación SIN fechas: rige siempre y
 *   la nueva chocaría con ella en todos los años. Una con tramo no bloquea: la virtual
 *   puede regir fuera de él (el slice rechaza la escritura si los tramos se pisan).
 * - `sin_padre`: de alguno no se sabe de quién cuelga su padre (no hay abuelo): ni la
 *   jerarquía ni las propiedades de la feature (`padresDeclarados`) lo dicen.
 * - `padres_distintos`: los abuelos no coinciden; la virtual solo puede colgar de uno.
 * - `tope_virtuales` / `tope_reasignaciones`: no caben (todas o ninguna).
 */
export type MotivoNuevaVirtual =
  | "sin_hijos"
  | "niveles"
  | "sin_nivel_superior"
  | "reasignada"
  | "sin_padre"
  | "padres_distintos"
  | "tope_virtuales"
  | "tope_reasignaciones";

export interface PlanNuevaVirtualCtx {
  /** La jerarquía EFECTIVA: el abuelo es el del escenario, no el de la BD. */
  hierarchy: Hierarchy;
  reasignaciones: readonly UbicacionReasignada[];
  virtuales: readonly UbicacionVirtual[];
  /**
   * El padre que DECLARA cada unidad, por `"nivel:codigo"`, para donde la jerarquía calla:
   * las divisiones del mundo no tienen aristas y su país (o división de encima) solo viaja
   * en la feature (`pais_iso3`, `padre`). Lo rellena quien tiene las features.
   */
  padresDeclarados?: ReadonlyMap<string, Miembro>;
}

export type PlanNuevaVirtual =
  | { ok: true; nivel: string; padre: Miembro | null }
  | { ok: false; motivo: MotivoNuevaVirtual };

/**
 * De qué nivel es la virtual que agrupa a `hijos` y de quién cuelga: el nivel de su padre
 * (un municipio → una provincia; una provincia → una comunidad; un país → una subregión)
 * y el padre de ese padre (la provincia virtual de Treviño cuelga de Castilla y León). Si
 * ese nivel es el más alto, la virtual no cuelga de nadie (`padre: null`). Los hijos
 * pueden ser virtuales (anidadas): su padre es su `padre`. Es lo que «Independizar» y
 * «Nueva … a partir de la selección» comparten; el slice vuelve a comprobar topes y
 * solapes al escribir, pero aquí se averigua el MOTIVO, que es lo que la interfaz tiene
 * que poder decir antes de que se pulse nada.
 */
export function planNuevaVirtual(hijos: readonly Miembro[], ctx: PlanNuevaVirtualCtx): PlanNuevaVirtual {
  const { hierarchy, reasignaciones, virtuales, padresDeclarados } = ctx;
  const no = (motivo: MotivoNuevaVirtual): PlanNuevaVirtual => ({ ok: false, motivo });
  if (hijos.length === 0) return no("sin_hijos");
  const nivelHijo = hijos[0].nivel;
  if (hijos.some((h) => h.nivel !== nivelHijo)) return no("niveles");
  const nivel = hierarchy.parentLevel(nivelHijo);
  if (!nivel) return no("sin_nivel_superior");
  const raiz = hierarchy.raiz;
  const reales = hijos.filter((h) => !esVirtual(codigoOficial(h.codigo)));
  // CUALQUIER reasignación del hijo real bloquea, también la fechada: el slice rechaza por
  // solape todo tramo contra la que ya tiene (la virtual rige siempre o con su `desde`), y
  // un plan `ok` que luego no se pudiera escribir fallaría sin decir por qué.
  if (reales.some((h) => reasignaciones.some((r) => mismaUnidad(r.hijo, h, raiz)))) {
    return no("reasignada");
  }

  const nivelAbuelo = hierarchy.parentLevel(nivel);
  let padre: Miembro | null = null;
  if (nivelAbuelo) {
    const virPorId = new Map(virtuales.map((v) => [v.id, v]));
    // El padre efectivo de `m`: el de la virtual si lo es; si no, el de la jerarquía y,
    // donde calla (divisiones del mundo), el que declara la feature.
    const padreDe = (m: Miembro): Miembro | null => {
      const c = codigoOficial(m.codigo);
      const id = idDeVirtual(c);
      if (id !== null) {
        const v = virPorId.get(id);
        return v?.padre ? canon(v.padre, raiz) : null;
      }
      const nivelP = hierarchy.parentLevel(m.nivel);
      const p = nivelP ? hierarchy.parentOf(c, m.nivel) : null;
      if (nivelP && p) return canon({ nivel: nivelP, codigo: p }, raiz);
      const d = padresDeclarados?.get(`${m.nivel}:${m.codigo}`) ?? padresDeclarados?.get(`${m.nivel}:${c}`);
      return d ? canon(d, raiz) : null;
    };
    for (const h of hijos) {
      const p = padreDe(h);
      const abuelo = p ? padreDe(p) : null;
      if (!abuelo || abuelo.nivel !== nivelAbuelo) return no("sin_padre");
      if (padre && claveDe(padre) !== claveDe(abuelo)) return no("padres_distintos");
      padre = abuelo;
    }
  }
  if (virtuales.length >= MAX_VIRTUALES) return no("tope_virtuales");
  // Solo los hijos reales cuestan una reasignación; los virtuales se recuelgan.
  if (reasignaciones.length + reales.length > MAX_REASIGNACIONES) return no("tope_reasignaciones");
  return { ok: true, nivel, padre };
}

// ─── Textos ────────────────────────────────────────────────────────────────────

/**
 * El tramo de años en que rige, para leer: «desde 2015», «1980–1999», «hasta 1999»,
 * «1999» (un solo año) o "" (siempre). Se enseña el último año INCLUSIVO: `hasta` es
 * exclusivo en el dato, pero «1980–2000» leído por una persona incluye el 2000.
 */
export function textoVigencia(r: Pick<UbicacionReasignada, "desde" | "hasta">, locale: Locale = "es"): string {
  const desde = r.desde ?? null;
  const hasta = r.hasta ?? null;
  // No hay año 0: el año anterior al 1 es el 1 a. C. (`-1`), y los negativos se leen
  // «44 a. C.», como en la cinta.
  const ultimo = hasta === null ? null : hasta - 1 === 0 ? -1 : hasta - 1;
  if (desde !== null && ultimo !== null) {
    return ultimo === desde ? textoAnio(desde, locale) : `${textoAnio(desde, locale)}–${textoAnio(ultimo, locale)}`;
  }
  if (desde !== null) return t("nucleo.comun.desde", { anio: textoAnio(desde, locale) }, locale);
  if (ultimo !== null) return t("nucleo.comun.hasta", { anio: textoAnio(ultimo, locale) }, locale);
  return "";
}

/** «Burgos → La Rioja · desde 2015». */
export function etiquetaReasignacion(
  r: UbicacionReasignada,
  nombreDe: (m: Miembro) => string,
  locale: Locale = "es",
): string {
  const base = `${nombreDe(r.hijo)} → ${nombreDe(r.padre)}`;
  const tramo = textoVigencia(r, locale);
  return tramo ? `${base} · ${tramo}` : base;
}

/**
 * Las líneas que el Inspector pone bajo la ficha de `foco` para que nadie lea la cifra
 * como la de la fuente: qué le entra, qué le sale y si la propia ubicación se ha movido.
 */
export function notasReasignacion(
  foco: Miembro,
  afectados: Afectados,
  nombreDe: (m: Miembro) => string,
  locale: Locale = "es",
): string[] {
  const f = { nivel: foco.nivel, codigo: codigoOficial(foco.codigo) };
  const notas: string[] = [];
  for (const h of afectados.entradasDe(f)) {
    notas.push(t("nucleo.reasignacion.incluye", { nombre: nombreDe(h) }, locale));
  }
  for (const h of afectados.salidasDe(f)) {
    const d = afectados.destinoDe(h);
    notas.push(
      d
        ? t("nucleo.reasignacion.sinDestino", { nombre: nombreDe(h), destino: nombreDe(d) }, locale)
        : t("nucleo.reasignacion.sinNombre", { nombre: nombreDe(h) }, locale),
    );
  }
  const destino = afectados.destinoDe(f);
  if (destino) notas.push(t("nucleo.reasignacion.reasignadaA", { destino: nombreDe(destino) }, locale));
  return notas;
}

/**
 * `porCodigo` sin las claves de `codigos`. Devuelve el MISMO objeto si no quita nada:
 * se usa dentro de memos sobre respuestas del servidor y una copia igual sería un
 * render de más en cada consumidor.
 */
export function quitarCodigos<T>(porCodigo: Record<string, T>, codigos: Set<string>): Record<string, T> {
  let out: Record<string, T> | null = null;
  for (const c of codigos) {
    if (!Object.prototype.hasOwnProperty.call(porCodigo, c)) continue;
    out ??= { ...porCodigo };
    delete out[c];
  }
  return out ?? porCodigo;
}

// ─── Ajuste por delta de padres con dato observado (F2) ───────────────────────

/**
 * El valor OBSERVADO de un padre corregido por lo que el escenario le quita y le añade:
 * `valor' = valor − Σ salidas + Σ entradas`. Es lo único honesto para una provincia o un
 * país, que publican dato propio: recomponerlos desde sus hijos perdería lo que solo
 * ellos publican (y los hijos rara vez están todos cargados).
 *
 * - El BLOQUE de cada dominio (el electoral: votos y escaños por sigla, y participación) lo
 *   corrige el propio dominio (`Dominio.reasignacion.ajustarBloque`, por el catálogo) con las mismas
 *   piezas y sus signos; si ni el padre ni ninguna pieza lo traen, el padre no lo lleva.
 * - Indicadores extensivos (`suma`): delta. Intensivos (`media_ponderada`): se recompone
 *   la media con los pesos de `clavesDePeso` —los mismos de `agregar()`—:
 *   `(v·w − Σ v_s·w_s + Σ v_e·w_e) / (w − Σ w_s + Σ w_e)`. `no_agregable`: intacto.
 * - Si a algún hijo movido le falta el valor (o el peso), el indicador se QUITA del
 *   padre: un delta a medias es una cifra inventada. Si la licencia de alguno no deja
 *   derivar, se quita y se marca `bloqueado`, como en `agregar()`.
 *
 * El item sale marcado con `reasignacion` (acumulando la que ya trajese). Las piezas se
 * nombran con `nivelHijos`, o con `nivelDe(pieza)` si se pasa: con entradas y salidas
 * PROFUNDAS (una provincia que gana una sección y pierde un municipio) cada pieza es de
 * su nivel, y la nota del Inspector tiene que poder decir cuál.
 *
 * `aproximar` (fase 3 del reparto, `lib/core/aproximacion.ts`): en un extensivo, a la
 * pieza que NO trae el valor se le pregunta su parte aproximada por proxy antes de
 * quitar el indicador. Con valor, se usa y el indicador sale `aproximado` (con la
 * licencia combinada si no es permisiva); con `bloqueado`, se quita y se marca; con
 * `null`, se quita como siempre. Sin `aproximar`, exactamente lo de antes.
 */
export function ajustarPorReasignacion<T extends Fila>(
  padre: T,
  salidas: readonly Fila[],
  entradas: readonly Fila[],
  opts: { nivelHijos: string; nivelDe?: (pieza: Fila) => string; aproximar?: Aproximar },
): T {
  if (salidas.length === 0 && entradas.length === 0) return padre;
  const movidos: PiezaMovida[] = [
    ...salidas.map((s): PiezaMovida => [s, -1]),
    ...entradas.map((e): PiezaMovida => [e, 1]),
  ];
  // El bloque de cada dominio (el resultado electoral), corregido por el dominio que lo aporta.
  const bloques: object = {};
  for (const ajustar of catalogo().ajustadoresBloque()) {
    const b = ajustar(padre, movidos);
    if (b) Object.assign(bloques, b);
  }

  const comoMiembro = (it: Fila): Miembro => ({
    nivel: opts.nivelDe?.(it) ?? opts.nivelHijos,
    codigo: it.clave,
  });

  // Indicadores: las celdas con valor del padre, en su orden.
  // Sin ajuste, las del padre tal cual (`valores()` devuelve las de partida si nada cambia).
  const editor = EditorValores.de(padre);
  let clavesDecididas: Set<ClaveMedida> | null = null;
  if (tieneValores(padre)) {
    const todos = [padre, ...salidas, ...entradas];
    // Toda celda sobre la que el ajuste decide algo (ajustada o quitada), para que el
    // enriquecedor no le devuelva el valor oficial (`Fila.reasignacion.claves`).
    const decididas = new Set<ClaveMedida>();
    // Quitar el valor deja la licencia (y nada más): como antes, cuando se borraba de las columnas
    // del valor, la procedencia y la fuente.
    const quitar = (cod: ClaveMedida) => editor.cambiar(cod, { v: null, origen: undefined, fuente: undefined });
    for (const [cod, celda] of celdasDeFila(padre)) {
      const v = celda.v;
      const ranura = ranuraDeClave(cod);
      if (typeof v !== "number" || ranura === null) continue;
      const { codigo, dimensiones } = partirClaveEfectiva(ranura);
      const agg = indicadorAgg(codigo, dimensiones);
      if (agg.modo === "no_agregable") continue;
      decididas.add(cod);
      // Las cifras por fuente describen el valor SIN ajustar: ya no son comparables.
      editor.cambiar(cod, { porFuente: undefined });
      if (todos.some((it) => { const l = celdaDe(it, cod)?.licencia; return !!l && !puedeDerivar(l); })) {
        quitar(cod);
        editor.cambiar(cod, { origen: bloqueado({ fuente: null }) });
        continue;
      }
      let nuevo: number | null = null;
      const aproximadas: Extract<Aproximacion, { valor: number }>[] = [];
      let bloqueo: string | null | undefined;
      if (agg.modo === "suma") {
        nuevo = v;
        for (const [it, k] of movidos) {
          let x = numeroDe(it, cod);
          if (x == null && opts.aproximar) {
            const a = opts.aproximar(comoMiembro(it), it, ranura, padre, k < 0 ? -1 : 1);
            if (a && "bloqueado" in a) {
              bloqueo = a.fuente;
            } else if (a) {
              x = a.valor;
              aproximadas.push(a);
            }
          }
          if (x == null) {
            nuevo = null;
            break;
          }
          nuevo += k * x;
        }
      } else {
        const claves = clavesDePesoEnFila(ranura);
        const pesoDe = (it: Fila) => {
          const kw = claves.find((c) => numeroDe(it, c) != null);
          return kw === undefined ? null : numeroDe(it, kw)!;
        };
        const w = pesoDe(padre);
        if (w != null) {
          let num = v * w;
          let den = w;
          let completo = true;
          for (const [it, k] of movidos) {
            const x = numeroDe(it, cod);
            const wx = pesoDe(it);
            if (x == null || wx == null) {
              completo = false;
              break;
            }
            num += k * x * wx;
            den += k * wx;
          }
          nuevo = completo && den > 0 ? num / den : null;
        }
      }
      if (bloqueo !== undefined) {
        quitar(cod);
        editor.cambiar(cod, { origen: bloqueado({ fuente: bloqueo }) });
        continue;
      }
      if (nuevo == null || !Number.isFinite(nuevo)) {
        quitar(cod);
        continue;
      }
      editor.cambiar(cod, { v: nuevo });
      if (aproximadas.length > 0) {
        editor.cambiar(cod, {
          origen: aproximado({ proxy: aproximadas[0]!.proxy, piezas: aproximadas.map((a) => a.pieza) }),
        });
        const flags = combinarFlagsDe([celdaDe(padre, cod)?.licencia, ...aproximadas.map((a) => a.licencia)]);
        if (flags && !esPermisiva(flags)) editor.cambiar(cod, { licencia: flags });
      }
      const fuente = editor.celda(cod)?.fuente;
      const deFuera = entradas.map((e) => celdaDe(e, cod)?.fuente).filter((x): x is string => !!x);
      if (deFuera.some((x) => x !== fuente) && fuente !== undefined) editor.cambiar(cod, { fuente: FUENTE_MIXTA });
    }
    clavesDecididas = decididas;
  }

  const out: T = conValores(
    {
      ...padre,
      ...bloques,
      reasignacion: {
        entradas: [...(padre.reasignacion?.entradas ?? []), ...entradas.map(comoMiembro)],
        salidas: [...(padre.reasignacion?.salidas ?? []), ...salidas.map(comoMiembro)],
        // Ajustes acumulados: se unen las claves de los anteriores a las de éste.
        ...(clavesDecididas || padre.reasignacion?.claves
          ? { claves: [...new Set([...(padre.reasignacion?.claves ?? []), ...(clavesDecididas ?? [])])] }
          : {}),
      },
    },
    editor.valores(),
  );
  return out;
}

/**
 * `it` con los indicadores de `neto` (una virtual que, en el electoral, se queda con sus votos y
 * toma de sus piezas solo los indicadores; ver `conDatoDeVirtuales` en `useTerritoryData`): los
 * valores son todos los de `neto`, en su orden; el origen, la fuente y la licencia, los de `neto`
 * si `neto` trae alguno de ese campo, y si no los de `it`; lo que publica cada fuente, el de `it`.
 * Es, celda a celda, lo que hacían las columnas planas antes de la fase 4 (D6c).
 */
export function conIndicadoresDe<T extends Fila>(it: T, neto: Fila): T {
  const algunoEnNeto = (campo: "origen" | "fuente" | "licencia") =>
    celdasDeFila(neto).some(([, c]) => c[campo] !== undefined);
  const deNeto = { origen: algunoEnNeto("origen"), fuente: algunoEnNeto("fuente"), licencia: algunoEnNeto("licencia") };
  const editor = new EditorValores(undefined);
  const poner = (clave: ClaveMedida) => {
    const n = celdaDe(neto, clave);
    const i = celdaDe(it, clave);
    editor.poner(clave, {
      v: n?.v ?? null,
      origen: (deNeto.origen ? n : i)?.origen,
      fuente: (deNeto.fuente ? n : i)?.fuente,
      licencia: (deNeto.licencia ? n : i)?.licencia,
      porFuente: i?.porFuente,
    });
  };
  // Los valores, en el orden de `neto`; luego el resto de celdas de una y otra.
  for (const [clave, c] of celdasDeFila(neto)) if (c.v !== null) poner(clave);
  for (const [clave] of celdasDeFila(it)) if (editor.celda(clave) === undefined) poner(clave);
  for (const [clave] of celdasDeFila(neto)) if (editor.celda(clave) === undefined) poner(clave);
  return conValores(it, editor.valores());
}

/**
 * De `codigos` (unidades de `nivel`, reales o `VIR:`), las que siguen colgando de la RAÍZ en la
 * jerarquía `hierarchy` (la efectiva): su ancestro del nivel de la raíz es la raíz, por
 * cualquiera de sus dos códigos. León llevado a una comunidad virtual colgada de un país
 * virtual ya no es España: la suma nacional no la cuenta (y, en el electoral, no es
 * circunscripción de estas elecciones). Una unidad cuya cadena no llega a ningún país (dato
 * incompleto) se da por dentro: excluirla bajaría el total por un hueco de la carga, no por el
 * escenario. Sin raíz en la jerarquía no hay otro país al que irse: todas.
 *
 * Devuelve los códigos tal como vinieron.
 */
export function bajoLaRaiz(codigos: readonly string[], nivel: string, hierarchy: Hierarchy): Set<string> {
  const raiz = hierarchy.raiz;
  if (!raiz) return new Set(codigos);
  const deRaiz = new Set([raiz.codigo.trim()]);
  const out = new Set<string>();
  for (const c of codigos) {
    const pais = hierarchy
      .ancestros(codigoOficial(c).trim(), nivel)
      .find((a) => a.nivel === raiz.nivel);
    if (!pais || deRaiz.has(codigoOficial(pais.codigo).trim())) out.add(c);
  }
  return out;
}

/**
 * La marca `reasignacion` de un padre ajustado por delta: lo que le entra y le sale a
 * CUALQUIER profundidad (`Afectados.entradasProfundasDe`/`salidasProfundasDe`), no solo sus
 * hijos directos: una provincia que gana una sección lo dice.
 */
export function marcaReasignacion(afectados: Afectados, p: Miembro): { entradas: Miembro[]; salidas: Miembro[] } {
  return { entradas: [...afectados.entradasProfundasDe(p)], salidas: [...afectados.salidasProfundasDe(p)] };
}

/**
 * La fila sin el bloque de ningún dominio (`Dominio.reasignacion.sinBloque`, por el catálogo): su
 * identidad y sus valores generales. La MISMA fila si no trae ninguno. Es lo que se le pasa a quien no
 * debe contar lo de un dominio dos veces (el delta de un padre cuyo bloque ya ajustó el dominio por su
 * cuenta: `ajustarPadresObservados`).
 */
export function sinBloquesDeDominio(f: Fila): Fila {
  let out = f;
  for (const quitar of catalogo().quitadoresBloque()) out = quitar(out);
  return out;
}
