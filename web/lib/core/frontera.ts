// ─────────────────────────────────────────────────────────────────────────────
// Frontera de detalle (paso 2): composición de una vista de mapa con niveles de detalle MIXTOS.
// Sobre la vista entera de un nivel, el usuario puede, por unidad:
//   - agrupar una unidad del nivel padre → un único polígono agregado (oculta sus unidades);
//   - desplegar una unidad → sus hijas (y, desde una hija, sus nietas).
// Estas dos operaciones son los "overrides" (gestos) que normalizan a una frontera
// válida (antichain que parte el ámbito sin huecos ni solapes). Ver `docs/ux-workbench.md`.
//
// Dónde opera y en qué padre se agrupa lo dice la jerarquía (`fronteraOpera`, `padreAgrupable`;
// generalización, fase 3, C11): en cualquier nivel con hijas que la vista sepa componer, no en una
// lista de niveles.
//
// Funciones PURAS: reciben las piezas ya cargadas (features + items de cada nivel) y
// devuelven el conjunto heterogéneo a pintar. El fetching/caché vive en
// `useTerritoryData`; aquí solo se compone. Los items son filas (`Fila`) y salen del
// tipo con que entran (sin decirlo, la fila neutra).
// ─────────────────────────────────────────────────────────────────────────────

import type { GeoFeatureCollection, Miembro, SelectionGroup } from "@/lib/types";
import type { Fila } from "./fila";
import { aggCode, codigoOficial, esAgregado, esFusion, esVirtual } from "./ambito";
import { esClaveEntidad, profundidadDeNivel } from "./clave";
import type { Hierarchy } from "./hierarchy";
import { enLaRamaDeLaRaiz, nivelCompuestoEnCliente, nivelConFrontera } from "./raiz";

type GeoFeature = GeoFeatureCollection["features"][number];

/**
 * ¿Opera la frontera de detalle (desplegar una unidad en sus hijas, agruparla en su padre) en la vista
 * de `nivel` con `ambito`? Donde el nivel tiene hijas en la jerarquía y la vista sabe componerlas:
 *  - un nivel SERVIDO (las divisiones de un país; su clave es su profundidad), siempre con ámbito;
 *  - un nivel de la rama de la raíz (las comunidades, las provincias, los municipios), con ámbito o sin
 *    él (dentro de una comunidad, las provincias se despliegan en sus municipios; en la vista de
 *    municipios, cada uno en sus secciones);
 *  - el de los países del mapa mundial, sin ámbito (`nivelConFrontera`).
 * Lo comparten el punto único, el gesto (`useTerritoryInteraction`), la barra de la frontera y la
 * navegación por zoom (fase 3, C11: antes, provincia, comunidad o país sin drill, y las divisiones).
 * La cartografía histórica no tiene jerarquía bajo sus polities: eso lo mira quien la conoce. Pura.
 */
export function fronteraOpera(
  nivel: string,
  ambito: { nivel: string; codigo: string } | null | undefined,
  hierarchy: Hierarchy,
): boolean {
  if (hierarchy.childLevels(nivel).length === 0) return false;
  if (profundidadDeNivel(nivel) !== null) return ambito != null;
  if (enLaRamaDeLaRaiz(nivel, hierarchy)) return true;
  return ambito == null && nivelConFrontera(nivel, hierarchy);
}

/**
 * El nivel en que se AGRUPAN las unidades de la vista (la frontera colapsa una unidad de él en un
 * polígono agregado), o `null` si la vista no agrupa: solo sin ámbito (con él, el padre suele ser el
 * ámbito mismo) y en un padre que el cliente sabe componer de sus hijas (`nivelCompuestoEnCliente`: las
 * comunidades de sus provincias, las subregiones de sus países). Lo leen el punto único y la navegación
 * por zoom (C11). Pura.
 */
export function padreAgrupable(
  nivel: string,
  ambito: { nivel: string; codigo: string } | null | undefined,
  hierarchy: Hierarchy,
): string | null {
  if (ambito != null) return null;
  const padre = hierarchy.parentLevel(nivel);
  return padre !== null && nivelCompuestoEnCliente(padre, hierarchy) ? padre : null;
}

export interface FronteraInput<T extends Fila = Fila> {
  /** Resolver de jerarquía (decide nivel padre y pertenencia hijo→padre). */
  hierarchy: Hierarchy;
  /** Nivel base de la vista sobre el que se compone la frontera. */
  baseNivel: string;
  /** Unidades del nivel base (las del ámbito) — base de la frontera. */
  baseFeatures: GeoFeature[];
  baseItems: T[];
  /** Hijos de cada unidad base EXPANDIDA, por su `codigo` oficial. */
  childFeaturesByParent: Map<string, GeoFeature[]>;
  childItemsByParent: Map<string, T[]>;
  /** Agregados del nivel PADRE (colapsados), indexados por su código sintético `aggCode`. */
  parentFeatures: Map<string, GeoFeature>;
  parentItems: Map<string, T>;
  /** Unidades base a expandir a sus hijos (`codigo` oficial). */
  expandidas: string[];
  /** Unidades de nivel PADRE a colapsar (`codigo` oficial del padre, sin prefijo). */
  colapsadas: string[];
}

export interface FronteraOutput<T extends Fila = Fila> {
  features: GeoFeature[];
  items: T[];
}

/**
 * Compone una vista de niveles MIXTOS sobre un nivel base arbitrario (dirigida por la
 * jerarquía del grafo). Precedencia: **colapsar el padre gana sobre expandir** una de
 * sus unidades (si el padre está colapsado, sus unidades base —y sus hijos— no se
 * pintan). Una unidad base expandida sustituye su polígono por sus hijos. Las piezas
 * sin datos cargados se omiten con elegancia (el llamante decide no marcar como
 * expandida una unidad cuyos hijos aún cargan).
 *
 * Ejemplos: nivel base `provincia` → expandir provincia→municipios, colapsar CCAA;
 * nivel base `ccaa` → expandir CCAA→provincias (la CCAA no tiene padre que colapsar).
 */
export function componerFrontera<T extends Fila>(input: FronteraInput<T>): FronteraOutput<T> {
  const {
    hierarchy, baseNivel, baseFeatures, baseItems,
    childFeaturesByParent, childItemsByParent, parentFeatures, parentItems,
    expandidas, colapsadas,
  } = input;

  const parentNivel = hierarchy.parentLevel(baseNivel);
  const colapsadasSet = new Set(colapsadas);

  // Unidades base ocultas porque su padre está colapsado.
  const ocultas = new Set<string>();
  if (parentNivel) {
    for (const f of baseFeatures) {
      const cod = codigoOficial(f.properties.clave);
      const padre = hierarchy.parentOf(cod, baseNivel);
      if (padre && colapsadasSet.has(padre)) ocultas.add(cod);
    }
  }

  // Expandidas efectivas: las que no están bajo un padre colapsado (colapsar gana).
  const expandidasSet = new Set(expandidas.filter((c) => !ocultas.has(c)));

  const features: GeoFeature[] = [];
  const items: T[] = [];

  // 1) Unidades base en su nivel: ni ocultas por colapso ni expandidas.
  for (const f of baseFeatures) {
    const cod = codigoOficial(f.properties.clave);
    if (ocultas.has(cod) || expandidasSet.has(cod)) continue;
    features.push(f);
  }
  for (const it of baseItems) {
    const cod = codigoOficial(it.clave);
    if (ocultas.has(cod) || expandidasSet.has(cod)) continue;
    items.push(it);
  }

  // 2) Padres colapsados → polígono + agregado.
  if (parentNivel) {
    for (const padre of colapsadasSet) {
      const key = aggCode(parentNivel, padre);
      const f = parentFeatures.get(key);
      if (f) features.push(f);
      const it = parentItems.get(key);
      if (it) items.push(it);
    }
  }

  // 3) Unidades base expandidas → sus hijos, marcados con su nivel y su origen para que
  //    el menú y el gesto sepan seguir bajando desde ellos.
  for (const code of expandidasSet) {
    const fs = childFeaturesByParent.get(code);
    if (fs) features.push(...marcarHijos(fs, hierarchy.childLevel(baseNivel, code), code, [{ nivel: baseNivel, codigo: code }]));
    const its = childItemsByParent.get(code);
    if (its) items.push(...its);
  }

  return { features, items };
}

/** Un antepasado de una hija pintada: su nivel y su código, tal cual viaja en el mapa. */
export interface Antepasado {
  nivel: string;
  codigo: string;
}

/**
 * Los antepasados que la composición estampa en cada hija pintada (`ancestros`), del padre hacia
 * arriba: los de una división desplegada desde el mundo (país → región → departamento) no están
 * en el camino de drill ni en la jerarquía, y sin ellos «Independizar» no sabía de quién colgar
 * la unidad nueva (el país estampado, `pais_iso3`, lo cubría antes de C2b). Viajan como texto
 * JSON porque MapLibre pasa a texto las propiedades que no son escalares: el clic derecho (las
 * propiedades de MapLibre) y el teclado (las de la geometría) leen lo mismo. `[]` si no hay.
 */
export function leerAncestros(props: Record<string, unknown> | null | undefined): Antepasado[] {
  const v = props?.ancestros;
  if (typeof v !== "string") return [];
  try {
    const xs: unknown = JSON.parse(v);
    if (!Array.isArray(xs)) return [];
    return xs.filter(
      (x): x is Antepasado =>
        typeof x === "object" && x !== null && typeof x.nivel === "string" && typeof x.codigo === "string",
    );
  } catch {
    return [];
  }
}

/**
 * Marca cada hijo con `nivel_hijo` (su nivel), `desplegado_de` (la clave de expansión
 * que lo ha pintado) y `ancestros` (su cadena de padres, `leerAncestros`). Es lo que permite
 * seguir bajando desde un hijo: sin ello, un municipio pintado dentro de su provincia solo
 * sabía deshacer el despliegue del padre.
 */
function marcarHijos(fs: GeoFeature[], nivelHijo: string | null, desplegadoDe: string, ancestros: Antepasado[]): GeoFeature[] {
  if (!nivelHijo) return fs;
  const cadena = JSON.stringify(ancestros);
  return fs.map((f) =>
    conPropiedades(f, `${nivelHijo}\u0000${desplegadoDe}\u0000${cadena}`, () => ({
      nivel_hijo: nivelHijo,
      desplegado_de: desplegadoDe,
      ancestros: cadena,
    })),
  );
}

/** Las features ya marcadas, por la feature de origen y su marca. */
const MARCADAS = new WeakMap<GeoFeature, Map<string, GeoFeature>>();

/**
 * `f` con las propiedades `extra()` encima, la MISMA feature cada vez que se pide con la misma `marca`
 * (que tiene que decir todo lo que `extra` pone). Lo compuesto se rehace cada vez que cambia el dato (lleva
 * las filas); con features nuevas en cada vuelta, lo que se pinta cambiaba de identidad sin haber
 * cambiado y el mapa lo volvía a subir entero (fase 3, C9g). Pura en lo que devuelve.
 */
export function conPropiedades(f: GeoFeature, marca: string, extra: () => Record<string, unknown>): GeoFeature {
  let porMarca = MARCADAS.get(f);
  if (!porMarca) MARCADAS.set(f, (porMarca = new Map()));
  let marcada = porMarca.get(marca);
  if (!marcada) {
    marcada = { ...f, properties: { ...f.properties, ...extra() } } as GeoFeature;
    porMarca.set(marca, marcada);
  }
  return marcada;
}

/** Clave de una expansión por debajo del nivel base: `nivel:codigo` (código tal cual viaja
 *  en el mapa, p. ej. `ccaa:id:N`). Lleva el nivel porque los códigos de comunidad y de
 *  provincia chocan (`01..19` ⊂ `01..52`). Las expansiones del nivel base no llevan clave. */
export function claveProfunda(nivel: string, codigo: string): string {
  return `${nivel}:${codigo}`;
}

/**
 * Inversa de `claveProfunda`; `null` si es una expansión del nivel base.
 *
 * Los códigos del mapa que llevan `:` dentro —`id:N` (una unidad por su entidad: las de los
 * niveles servidos, y las comunidades), `AGG:…`, `FUS:…`, `VIR:…`— NO son claves profundas: son la unidad
 * base misma, con su espacio de códigos delante. Sin esta guarda, desplegar una región de
 * Francia se leía como «bajar desde el nivel `id`», que no existe, y la expansión se perdía en
 * silencio.
 */
export function partirClaveProfunda(clave: string): { nivel: string; codigo: string } | null {
  if (esClaveEntidad(clave) || esAgregado(clave) || esFusion(clave) || esVirtual(clave)) return null;
  const i = clave.indexOf(":");
  return i > 0 ? { nivel: clave.slice(0, i), codigo: clave.slice(i + 1) } : null;
}

export interface ExpansionProfunda<T extends Fila = Fila> {
  nivel: string;
  /** Código de la feature a sustituir, tal cual viaja en el mapa. */
  codigo: string;
  features: GeoFeature[];
  items: T[];
}

/**
 * Despliega, sobre una composición ya hecha, unidades que son HIJAS de otra expansión
 * (comunidad→provincias→municipios→secciones). Cada expansión sustituye a la feature con
 * su `codigo` Y su `nivel_hijo`, y las expansiones se aplican en el orden dado (de arriba
 * abajo), de modo que una expansión cuyo padre no está pintada no hace nada. Pura.
 */
export function expandirDescendientes<T extends Fila>(
  base: FronteraOutput<T>,
  expansiones: ExpansionProfunda<T>[],
  hierarchy: Hierarchy,
): FronteraOutput<T> {
  let { features, items } = base;
  for (const e of expansiones) {
    const esLa = (f: GeoFeature) =>
      f.properties.clave === e.codigo && f.properties.nivel_hijo === e.nivel;
    const hay = features.some(esLa);
    if (!hay) continue;
    const padre = features.find(esLa);
    const desplegadoDe = claveProfunda(e.nivel, e.codigo);
    const hijos = marcarHijos(
      e.features,
      hierarchy.childLevel(e.nivel, codigoOficial(e.codigo)),
      desplegadoDe,
      [{ nivel: e.nivel, codigo: e.codigo }, ...leerAncestros(padre!.properties)],
    );
    features = [...features.filter((f) => !esLa(f)), ...hijos];
    // Los items no llevan nivel: se quitan por código solo porque la feature estaba.
    items = [...items.filter((it) => it.clave !== padre!.properties.clave), ...e.items];
  }
  return { features, items };
}

// ─────────────────────────────────────────────────────────────────────────────
// Capa del ENCUADRE sobre una composición ya hecha: para la navegación por zoom (LOD), cuando un nivel
// pasa del tope de una petición, sus unidades de la pantalla se cargan por bbox y sustituyen a su
// padre (las secciones de España a sus municipios; fase 3, C11: cualquier nivel). Es una capa SOBRE la
// salida de `componerFrontera`, porque la frontera compone UN nivel base y sus hijos. Función pura.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Sustituye, en una composición ya hecha (`base`), cada unidad con hijas del encuadre cargadas
 * por esas hijas (agrupadas por la clave de su padre). Las que no tienen (no cargadas o fuera del
 * encuadre) se dejan intactas. Alinea por `clave`.
 */
export function inyectarDelEncuadre<T extends Fila>(
  base: FronteraOutput<T>,
  featuresPorPadre: Map<string, GeoFeature[]>,
  itemsPorPadre: Map<string, T[]>,
): FronteraOutput<T> {
  const padres = new Set(featuresPorPadre.keys());
  const features = base.features.filter((f) => !padres.has(f.properties.clave));
  const items = base.items.filter((it) => !padres.has(it.clave));
  for (const fs of featuresPorPadre.values()) features.push(...fs);
  for (const its of itemsPorPadre.values()) items.push(...its);
  return { features, items };
}

// ─────────────────────────────────────────────────────────────────────────────
// Modo libre (paso 4, opción C): el mapa deja de ser una partición del ámbito y pasa a mostrar SOLO
// un conjunto arbitrario de ubicaciones yuxtapuestas (los grupos de selección), permitiendo huecos. No
// exige cubrir todo el territorio. En cualquier nivel (fase 3, C11: antes solo las provincias): se pintan
// los miembros de los grupos que son del nivel de la vista. Funciones puras.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Lo que el modo libre pinta en la vista de `nivel`: los miembros de los grupos de ese nivel (un
 * miembro de otro nivel no tiene con qué dibujarse aquí), sin repetir. Vacío = el modo libre no tiene
 * nada que aislar y la vista se pinta entera.
 */
export function codigosDelModoLibre(grupos: readonly Pick<SelectionGroup, "miembros">[], nivel: string): string[] {
  return [
    ...new Set(
      grupos.flatMap((g) => g.miembros.filter((m: Miembro) => m.nivel === nivel).map((m: Miembro) => m.codigo)),
    ),
  ];
}

export interface LibreInput<T extends Fila = Fila> {
  /** Las features y las filas de la vista (homogénea: sin frontera de detalle). */
  baseFeatures: GeoFeature[];
  baseItems: T[];
  /** Códigos a mostrar (unión de los grupos en el lienzo). El orden no importa. */
  codigos: Iterable<string>;
}

/** Recorta la vista a `codigos` (huecos permitidos; sin reordenar). */
export function componerLibre<T extends Fila>({ baseFeatures, baseItems, codigos }: LibreInput<T>): FronteraOutput<T> {
  const set = new Set(codigos);
  return {
    features: baseFeatures.filter((f) => set.has(f.properties.clave)),
    items: baseItems.filter((it) => set.has(it.clave)),
  };
}
