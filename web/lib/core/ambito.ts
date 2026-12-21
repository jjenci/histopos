// ─────────────────────────────────────────────────────────────────────────────
// Capa Ámbito — adaptadores, códigos de agregado y agregación.
//
// `agregar()` es la ÚNICA agregación de filas: la nación, las CCAA, los grupos, las
// fusiones, las virtuales y las subregiones pasan por ella. Compone las columnas
// generales de la fila (`agregarValores`, `core/agregado.ts`) con el bloque de cada
// dominio encendido (generalización, fase 2, E8). La jerarquía y los grupos se guardan
// como el MISMO tipo `Ambito`.
// ─────────────────────────────────────────────────────────────────────────────

import type { Miembro, SelectionGroup } from "@/lib/types";
import type { Nivel } from "@/lib/store/types";
import type { Hierarchy } from "./hierarchy";
import { agregarValores, recordarBaseRanuras, type OpcionesAgregado } from "./agregado";
import { tieneValores, type Fila } from "./fila";
import { catalogo } from "./medida";

/**
 * Un recorte territorial con nombre: la jerarquía oficial (canónica) y los grupos de
 * selección (virtuales) son el MISMO tipo; difieren solo en `tipo`.
 */
export interface Ambito {
  tipo: "canonico" | "virtual";
  nivel: Nivel;
  /** clave de las unidades que lo componen. */
  codigos: string[];
  label?: string;
}

// ─── Persistencia unificada de ámbitos (Fase 4, paso 4) ────────────────────────
//
// Cualquier `Ambito` con nombre —un grupo virtual o una CCAA canónica— se guarda por
// el MISMO camino `saved_view` (kind='group'; un grupo ES un ámbito virtual). El
// payload lleva la forma `Ambito` + color; la lectura tolera el formato antiguo
// `{ color, codigos }` (grupos guardados antes de la Fase 4).

/**
 * El nivel con el que se LEE lo guardado sin nivel (un grupo de antes de la Fase 4, `{ color,
 * codigos }`) y el que se ESCRIBE para el lector antiguo cuando los miembros son de niveles distintos
 * (NIV-23): las provincias, el único nivel de los grupos de entonces. Es compatibilidad de lectura de
 * `saved_view`, no un defecto del modelo: la verdad viaja en `miembros`, con el nivel de cada uno, y lo
 * guardado sin ellos se migra al leerlo (`readAmbitoPayload`, `restoreGroup`). Aislado aquí, en un solo
 * sitio (fase 3, C6b).
 */
export const NIVEL_DE_LO_GUARDADO_SIN_NIVEL = "provincia" as Nivel;

/** Lo que se persiste de un ámbito: su forma + color de pintado. */
export interface AmbitoPayload {
  tipo: Ambito["tipo"];
  /**
   * Nivel del ámbito. Con miembros multinivel deja de haber uno solo; se conserva
   * porque es lo que lee un build anterior y porque un ámbito de un solo nivel sigue
   * teniéndolo.
   */
  nivel: Nivel;
  codigos: string[];
  /** Los miembros con su nivel. Fuente de verdad desde este bloque; `codigos` es su
   *  espejo, escrito para que un build anterior siga leyendo lo guardado hoy. */
  miembros?: Miembro[];
  label?: string;
  color?: string;
}

/** Payload de un grupo de selección (ámbito virtual). */
export function ambitoPayloadFromGroup(group: SelectionGroup): AmbitoPayload {
  const [primero, ...resto] = group.miembros;
  // El nivel declarado sólo es verdad si TODOS los miembros lo comparten. Si no, se
  // deja el histórico (`NIVEL_DE_LO_GUARDADO_SIN_NIVEL`) para el lector antiguo —que no sabe
  // leer otra cosa— y la verdad viaja en `miembros`.
  const nivel =
    primero && resto.every((m) => m.nivel === primero.nivel)
      ? (primero.nivel as Nivel)
      : NIVEL_DE_LO_GUARDADO_SIN_NIVEL;
  return {
    tipo: "virtual",
    nivel,
    // El espejo del PAYLOAD sobrevive al del tipo en memoria: es lo que deja legibles
    // los grupos guardados para un build anterior a este bloque. Se deriva de los
    // miembros, así que no puede desalinearse.
    codigos: group.miembros.map((m) => m.codigo),
    miembros: group.miembros,
    label: group.label,
    color: group.color,
  };
}

/**
 * Lee un payload de `saved_view` kind='group' como `AmbitoPayload`, tolerando el
 * formato antiguo (`{ color, codigos }` sin `tipo`/`nivel`). Devuelve null si no hay
 * códigos válidos.
 */
export function readAmbitoPayload(raw: unknown): AmbitoPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const codigos = Array.isArray(r.codigos) ? r.codigos.filter((c): c is string => typeof c === "string") : [];
  const miembros = Array.isArray(r.miembros)
    ? r.miembros.filter(
        (m): m is Miembro =>
          !!m &&
          typeof m === "object" &&
          typeof (m as Miembro).nivel === "string" &&
          typeof (m as Miembro).codigo === "string",
      )
    : [];
  // Vacío de verdad = nada que cargar. Se comprueban LOS DOS: un payload que sólo
  // trajese `miembros` se caía por aquí en silencio.
  if (codigos.length === 0 && miembros.length === 0) return null;

  const tipo = r.tipo === "canonico" ? "canonico" : "virtual";
  const nivel = (typeof r.nivel === "string" ? r.nivel : NIVEL_DE_LO_GUARDADO_SIN_NIVEL) as Nivel;
  return {
    tipo,
    nivel,
    // Sin miembros guardados (lo anterior a este bloque) se derivan del nivel del
    // ámbito, que es contra lo que sus códigos se han interpretado siempre.
    miembros:
      miembros.length > 0
        ? miembros
        : codigos.map((c) => ({ nivel: nivelDeAgregado(c) ?? nivel, codigo: codigoOficial(c) })),
    codigos: codigos.length > 0 ? codigos : miembros.map((m) => m.codigo),
    label: typeof r.label === "string" ? r.label : undefined,
    color: typeof r.color === "string" ? r.color : undefined,
  };
}

// ─── Agregación unificada ──────────────────────────────────────────────────────

/**
 * `clavesDePeso` vive con `agregarValores` (`core/agregado.ts`); se reexporta aquí, donde la
 * buscan los tests de la capa Ámbito.
 */
export { clavesDePeso } from "./agregado";

/**
 * Agrega un conjunto de filas en una sola: la COMPOSICIÓN de lo que sabe agregar el núcleo y lo
 * que sabe agregar cada dominio encendido (generalización, fase 2, E8).
 * - Las celdas de la fila (`Fila.valores`: cada indicador con su regla, su origen, su licencia y
 *   su fuente) las agrega `agregarValores` (`core/agregado.ts`), que cierra cada cifra con la regla única
 *   (`cerrar`, `core/agregacion.ts`, fase 4, D1b): aquí no hay aritmética propia.
 * - El bloque de cada dominio (el resultado electoral: votos, escaños, participación…) lo compone su
 *   dominio (`Dominio.agregar`), que el registro pone en el catálogo (`catalogo().agregadores()`),
 *   con sus cifras sumadas por el núcleo con la regla de cada medida (`agregarCifras`,
 *   `core/agregado.ts`; fase 5, P6a3). Un dominio apagado no aporta su bloque, y el agregado no
 *   lleva sus campos. Lo que el escenario hace después sobre el agregado (un re-reparto) no es una
 *   opción de aquí: es una operación del dominio (`OperacionAgregado`), que aplica quien compone.
 *
 * La fila resultante tiene la identidad de `opts`. Se tipa como sus miembros: es la fila que
 * esperan los llamantes, que la leen como resultado electoral hasta que lean el bloque por
 * `esResultado` (fase 2, E9). Devuelve null si no hay items.
 */
export function agregar<T extends Fila>(items: readonly T[], opts: OpcionesAgregado): T | null {
  if (items.length === 0) return null;
  const agregado: Fila = { id: opts.id, clave: opts.clave, nombre: opts.nombre };
  for (const agregarBloque of catalogo().agregadores()) {
    const bloque = agregarBloque(items, opts);
    if (bloque) Object.assign(agregado, bloque);
  }
  Object.assign(agregado, agregarValores(items, opts));
  // Para las fórmulas: sus operandos se recomponen sobre los MISMOS miembros (`agregadoConjunto`).
  if (tieneValores(agregado)) recordarBaseRanuras(agregado, items, opts, items);
  return agregado as T;
}

// ─── Agregados: el código de un padre colapsado ─────────────────────────────────

/** Prefijo del código de una unidad agregada (un padre colapsado: `AGG:<nivel>:<codigo>`). */
const AGG_PREFIX = "AGG:";

/**
 * Código sintético de una unidad agregada de `nivel` a partir de su `codigo`: el de un PADRE
 * COLAPSADO pintado entre sus hijos (una comunidad agrupada en la vista por provincias, una
 * subregión agrupada en el mapa mundial). Lleva el nivel delante porque la frontera de detalle, el
 * gesto y el menú reconocen por él a un padre colapsado (`nivelDeAgregado`). Las unidades de un
 * nivel ya migrado se nombran por su clave (`id:N`), que no choca con nada; el prefijo solo dice
 * «agrupada». Las comunidades tenían un prefijo propio hasta la fase 3 (C5a): ahora son una unidad
 * más con su clave y, agrupadas, un agregado como cualquier otro.
 */
export function aggCode(nivel: string, codigo: string): string {
  return `${AGG_PREFIX}${nivel}:${codigo}`;
}

/** ¿Es `codigo` un código de unidad agregada (un padre colapsado de cualquier nivel)? */
export function esAgregado(codigo: string): boolean {
  return codigo.startsWith(AGG_PREFIX);
}

/**
 * Nivel del que `codigo` es agregado, o `null` si no lo es. La contrapartida de
 * `aggCode`: hace falta porque con niveles mixtos un agregado puede aparecer en el mapa
 * como PADRE colapsado o como HIJO ya desplegado, y son cosas opuestas. En el mapa mundial
 * `AGG:subregion:id:N` es una subregión agrupada; en la vista por provincias,
 * `AGG:ccaa:id:N` es una comunidad agrupada.
 */
export function nivelDeAgregado(codigo: string): string | null {
  if (!codigo.startsWith(AGG_PREFIX)) return null;
  const rest = codigo.slice(AGG_PREFIX.length);
  const i = rest.indexOf(":");
  return i > 0 ? rest.slice(0, i) : null;
}

/**
 * Prefijo del código de una UBICACIÓN FUSIONADA. Deliberadamente fuera de `esAgregado`
 * y de `codigoOficial`: una fusión no es el agregado de una unidad oficial, no hay
 * código oficial detrás que devolver. Dejarla fuera es lo que hace que `hijosDe`,
 * `enriquecerConIndicadores` y `parentOf` la ignoren sin tener que tocarlos.
 */
const FUS_PREFIX = "FUS:";

/** Código sintético de la ubicación resultante de fusionar (id de la fusión). */
export function fusionCode(id: string): string {
  return `${FUS_PREFIX}${id}`;
}

/** ¿Es `codigo` el de una ubicación fusionada? */
export function esFusion(codigo: string): boolean {
  return codigo.startsWith(FUS_PREFIX);
}

/** Id de la fusión a partir de su código, o `null` si no es un código de fusión. */
export function idDeFusion(codigo: string): string | null {
  return esFusion(codigo) ? codigo.slice(FUS_PREFIX.length) : null;
}

// ─── Unidades virtuales (reasignar ubicaciones) ────────────────────────────────

/**
 * Prefijo del código de una UNIDAD VIRTUAL: una comunidad o un país que solo existen en
 * el escenario (`UbicacionVirtual`, `core/reasignacion.ts`). Como `FUS:`, fuera de
 * `esAgregado` y de `codigoOficial` a propósito: no hay código oficial detrás, el
 * `VIR:<id>` ES el nombre de la unidad. Por eso `codigoOficial("AGG:ccaa:VIR:x")` devuelve
 * `VIR:x` —quita el prefijo de agregado y se para ahí—: su padre solo lo dice su arista.
 *
 * A diferencia de una fusión, una virtual SÍ tiene padre y nivel: ocupa un hueco en la
 * jerarquía (cuelga de su padre por arista y sus hijos cuelgan de ella).
 */
export const VIR_PREFIX = "VIR:";

/** Código sintético de una unidad virtual a partir de su id. */
export function virtualCode(id: string): string {
  return `${VIR_PREFIX}${id}`;
}

/** ¿Es `codigo` el de una unidad virtual (pelado, sin `AGG:` delante)? */
export function esVirtual(codigo: string): boolean {
  return codigo.startsWith(VIR_PREFIX);
}

/** Id de la virtual a partir de su código, o `null` si no lo es. */
export function idDeVirtual(codigo: string): string | null {
  return esVirtual(codigo) ? codigo.slice(VIR_PREFIX.length) : null;
}

/**
 * Id de la virtual a la que apunta un código que puede llevar prefijo de agregado
 * (`VIR:x`, `AGG:<nivel>:VIR:x`), o `null`. Es la ÚNICA forma de
 * preguntarlo desde el store: un `startsWith("VIR:")` deja fuera el espejo del mapa.
 */
export function idVirtualDe(codigo: string): string | null {
  return idDeVirtual(codigoOficial(codigo));
}

// Las divisiones del mundo ya no tienen prefijo propio en el cliente (fase 3, C2b): se nombran por
// su entidad (`id:N`, `lib/core/clave.ts`). El `ADM:<id>` de la forma vieja vive en
// `./divisionVieja`, para los adaptadores del servidor.

/** Devuelve el `codigo` oficial de un código agregado, o el propio si no lo es. */
export function codigoOficial(codigo: string): string {
  if (codigo.startsWith(AGG_PREFIX)) {
    const rest = codigo.slice(AGG_PREFIX.length);
    const i = rest.indexOf(":");
    return i >= 0 ? rest.slice(i + 1) : rest;
  }
  return codigo;
}

/** Cómo agregar unos hijos en sus padres. */
export interface AgregarPorPadreOpts {
  /** Nivel de los items que se reciben. */
  nivelHijos: string;
  /** Nivel de los agregados que se producen. */
  nivelPadre: string;
  /** Padre (código OFICIAL, sin prefijo) de cada hijo; null si no se conoce. */
  padreDe: (codigoHijo: string) => string | null;
  /** Nombre legible del padre; por defecto, su código. */
  nombreDe?: (codigoPadre: string) => string | undefined;
  /** Cuántos hijos EXISTEN bajo ese padre (para la cobertura «N de M»). */
  totalHijos?: (codigoPadre: string) => number | undefined;
  /**
   * El código de la fila del agregado (y su clave en el mapa) a partir del del padre. Por defecto,
   * el de agregado (`aggCode`): el padre se pinta AGRUPADO entre unidades de otro nivel. Quien
   * compone las unidades de un nivel por su clave (las comunidades, desde la base electoral
   * provincial: `agregarEnSusPadres` del módulo electoral) da el del propio padre.
   */
  codigoDe?: (codigoPadre: string) => string;
}

/**
 * Agrega unos items en sus PADRES: agrupa por el padre que devuelva `padreDe` y
 * compone cada grupo con `agregar()`. Sirve para cualquier par de niveles de la jerarquía
 * (provincias→comunidad, municipios→provincia, países→subregión…), y de ella cuelga la
 * etiqueta de valor reconstruido, porque `agregar()` recibe el nivel de los miembros.
 *
 * La clave del mapa es el código SINTÉTICO del agregado (`aggCode`), el de un padre que se
 * pinta agrupado entre unidades de otro nivel, salvo que `codigoDe` dé otro (el del propio padre).
 * Los hijos sin padre conocido se ignoran.
 */
export function agregarPorPadre<T extends Fila>(
  hijos: readonly T[],
  opts: AgregarPorPadreOpts,
): Map<string, T> {
  const { nivelHijos, nivelPadre, padreDe, nombreDe, totalHijos, codigoDe } = opts;
  const grupos = new Map<string, T[]>();
  for (const it of hijos) {
    const padre = padreDe(it.clave);
    if (!padre) continue;
    const arr = grupos.get(padre);
    if (arr) arr.push(it);
    else grupos.set(padre, [it]);
  }
  const out = new Map<string, T>();
  for (const [padre, miembros] of grupos) {
    const codigo = codigoDe ? codigoDe(padre) : aggCode(nivelPadre, padre);
    const agg = agregar(miembros, {
      id: -2,
      clave: codigo,
      nombre: nombreDe?.(padre) ?? padre,
      // El padre no publica dato propio: lo que se ve es la suma de sus hijos.
      nivelMiembros: nivelHijos,
      nMiembrosTotal: totalHijos?.(padre) ?? miembros.length,
    });
    if (agg) out.set(codigo, agg);
  }
  return out;
}

// ─── Agregación jerárquica con fallback descendente (Falta 4) ──────────────────

/** Función que devuelve el dato DIRECTO de una unidad (o undefined si no lo hay). */
export type ResultadoLookup<T extends Fila = Fila> = (nivel: string, codigo: string) => T | undefined;

/** Cómo agregar desde abajo una unidad sin dato directo. */
export interface AgregarJerarquicoOpts {
  id?: number;
  nombre: string;
  /** `clave` del resultado agregado (por defecto el `aggCode` del nivel/código). */
  codigoIne?: string;
  /** Lo que se agrega es un conjunto superpuesto (el miembro de un grupo): `OpcionesAgregado.conjunto`. */
  conjunto?: boolean;
}

/**
 * Valor de una unidad territorial con **fallback descendente**: devuelve su dato directo
 * si existe (`lookup`); si no, agrega recursivamente los hijos que sí tengan dato
 * (`hierarchy.childrenOf`), bajando de nivel hasta encontrarlo. Generaliza el caso
 * "una CCAA sin datos en unas generales agrega los de sus provincias; una provincia sin
 * datos, los de sus municipios". Null si no hay dato directo ni hijos con dato.
 *
 * Nota: el descenso usa las aristas coarse del grafo; el nivel hoja (municipio) solo se
 * alcanza si `hierarchy.childrenOf` incluye esa relación (hoy se resuelve en el data layer).
 */
export function agregarJerarquico<T extends Fila>(
  codigo: string,
  nivel: string,
  hierarchy: Hierarchy,
  lookup: (nivel: string, codigo: string) => T | undefined,
  opts: AgregarJerarquicoOpts,
): T | null {
  const directo = lookup(nivel, codigo);
  if (directo) return directo;

  const childNivel = hierarchy.childLevel(nivel);
  if (!childNivel) return null;
  const hijos = hierarchy.childrenOf(codigo, nivel);
  if (hijos.length === 0) return null;

  const partes = hijos
    .map((c) => agregarJerarquico(c, childNivel, hierarchy, lookup, { ...opts, codigoIne: undefined }))
    .filter((r): r is T => r !== null);
  if (partes.length === 0) return null;

  const { id, nombre, codigoIne, conjunto } = opts;
  return agregar(partes, {
    ...(conjunto !== undefined ? { conjunto } : {}),
    id: id ?? -3,
    clave: codigoIne ?? aggCode(nivel, codigo),
    nombre,
    // Se ha llegado aquí por FALLBACK: no había dato directo y se ha bajado un nivel.
    nivelMiembros: childNivel,
    nMiembrosTotal: hijos.length,
  });
}

/**
 * `nivel:codigo` → `{ nivel, codigo }`, partiendo por el PRIMER separador: el código
 * puede llevar dos puntos dentro (`pais:id:12`, un país por su clave desde la fase 3, C3) y
 * `split(":")` lo truncaba a `entidad`. `null` si falta cualquiera de las dos partes.
 */
export function partirNivelCodigo(txt: string): { nivel: string; codigo: string } | null {
  const i = txt.indexOf(":");
  if (i <= 0 || i === txt.length - 1) return null;
  return { nivel: txt.slice(0, i), codigo: txt.slice(i + 1) };
}
