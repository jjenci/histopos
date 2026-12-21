// ─────────────────────────────────────────────────────────────────────────────
// Jerarquía territorial dirigida por dato (Falta 3). Sustituye la escalera
// ccaa/provincia/municipio hardcodeada por un resolver construido a partir de los niveles y las
// unidades que sirve `/api/ubicaciones` (fase 3, C9b: `jerarquiaDeUbicaciones`; antes, el catálogo
// `geo.nivel` y las aristas de `/api/hierarchy`).
//
// Función PURA: no hace fetching. `useHierarchy` carga los datos y construye el
// resolver; drill, frontera, gestos y agregación lo consumen para preguntar
// "¿cuál es el nivel de debajo/encima?" y "¿quiénes son los hijos/el padre?".
//
// La relación leaf (provincia↔municipio) NO viaja en las aristas (≈8k filas): el
// resolver responde el ÁLGEBRA de niveles (childLevel/parentLevel) para cualquier
// nivel, pero `childrenOf`/`parentOf` solo cubren las unidades que traen las aristas
// (los niveles coarse y las aristas sueltas que añaden el escenario y los padres
// servidos de unidades sueltas). El padre de un municipio o de una sección no se saca
// de su código (fase 3, C7, NIV-11): lo dice el `padre` que el servidor pone en cada
// feature y en cada ubicación, y lo lee quien la tiene.
// ─────────────────────────────────────────────────────────────────────────────

import type { CodigoPropio, HierarchyData, HierarchyEdge, NivelDesc, RaizDesc } from "@/lib/types";
import type { AmbitoPropio, NivelUbicaciones, RespuestaUbicaciones, Ubicacion } from "@/lib/territorios/ubicaciones";
import { aggCode, codigoOficial, esVirtual } from "./ambito";
import { PROFUNDIDAD_PAIS, profundidadDeNivel } from "./clave";
import { t, type Locale } from "@/lib/i18n";

export interface Hierarchy {
  /** Niveles ordenados por `depth` (0 = más agregado). */
  levels: NivelDesc[];
  /** Nivel raíz (más agregado) y hoja (más detallado). */
  baseLevel: string | null;
  leafLevel: string | null;
  /** Ubicación raíz de la jerarquía (data-driven), o null si hay varias/ninguna. */
  raiz: RaizDesc | null;
  /** Descriptor de un nivel por su clave. */
  level(nivel: string): NivelDesc | null;
  /**
   * Nivel inmediatamente inferior (más detalle), o null si es la hoja.
   *
   * `codigo` es la unidad DESDE la que se baja, y hace falta cuando el nivel tiene más de
   * un hijo: bajo "Países", España baja a sus comunidades y cualquier otro país a sus
   * divisiones. Sin código y con bifurcación devuelve **null** a propósito, en vez de
   * elegir una rama al azar: en este modelo, elegir mal no da error, deja de casar en
   * silencio (ver la cabecera de `codigoRender`).
   */
  childLevel(nivel: string, codigo?: string): string | null;
  /** Todos los niveles que cuelgan de `nivel` (vacío si es la hoja). */
  childLevels(nivel: string): string[];
  /** Nivel inmediatamente superior (más agregado), o null si es la raíz. */
  parentLevel(nivel: string): string | null;
  /** Si `nivel` está por debajo de `ancestro` SIGUIENDO LAS RAMAS (no comparando `depth`). */
  esDescendiente(nivel: string, ancestro: string): boolean;
  /** Hijos coarse de una unidad (vacío para niveles no incluidos en las aristas).
   *  Enumerar hijos exige conocer el universo de códigos, que el resolver no tiene:
   *  para agregar hijos ya cargados, usa `agregarPorPadre` con `parentOf`.
   *  Con `HierarchyData.nivelesEnumerados`, solo responde para los niveles hijo cuyas
   *  aristas están completas; una unidad virtual (`VIR:`) responde siempre, porque sus
   *  hijos son exactamente las reasignaciones que apuntan a ella. */
  childrenOf(codigo: string, nivel: string): string[];
  /**
   * Las unidades de un nivel que las aristas enumeran (el gate de `childrenOf`: un nivel cuyas
   * aristas están completas, con las virtuales que el escenario le añade), cuelguen de quien
   * cuelguen, en el orden de las aristas. Con la jerarquía EFECTIVA son las del escenario:
   * una que se queda sin hijas no está (su arista se quita, regla 5 de `core/reasignacion.ts`), una
   * que se va a un país virtual sigue estando. Es la lista de las comunidades desde la fase 3 (C5b):
   * ya no hay otra (`/api/ccaa`). Vacío para un nivel que las aristas no enumeran.
   */
  unidadesDe(nivel: string): string[];
  /** Padre de una unidad por arista (las del servidor, las del escenario y las sueltas de los
   *  padres servidos). Null si no hay arista: nunca se corta el código (fase 3, C7, NIV-11). */
  parentOf(codigo: string, nivel: string): string | null;
  /**
   * La clave (`id:N`) de la unidad de `nivel` cuyo código propio es `codigo` (`HierarchyData.codigos`:
   * el INE `09` de una provincia es `id:283101`), o `null` si ese nivel no se nombra por su clave o
   * el código no está. Para lo que nombra una unidad por su código (un enlace o una vista de antes;
   * desde la fase 3, C8, ninguna feature del mapa).
   */
  claveDeCodigo(codigo: string, nivel: string): string | null;
  /**
   * La inversa: el código propio (el que se enseña) de la unidad cuya clave es `clave` (`id:283101`
   * es la provincia `09`), o `null` si no está en `HierarchyData.codigos`. Para lo que sale de la
   * aplicación (la exportación), donde una clave no dice nada a nadie.
   */
  codigoDeClave(clave: string): string | null;
  /** Código sintético del agregado de `codigo` en su nivel padre (null si es raíz). */
  parentAggCode(codigo: string, nivel: string): string | null;
  /**
   * Los ancestros de una unidad, del padre hacia arriba, hasta donde se pueda resolver.
   * `parentOf` da UN salto; contener una CCAA a un municipio son dos, y ésa es la
   * comprobación que hace falta para no sumar un ámbito consigo mismo.
   */
  ancestros(codigo: string, nivel: string): Array<{ nivel: string; codigo: string }>;
}

const EMPTY: Hierarchy = {
  levels: [],
  baseLevel: null,
  leafLevel: null,
  raiz: null,
  level: () => null,
  childLevel: () => null,
  childLevels: () => [],
  parentLevel: () => null,
  esDescendiente: () => false,
  childrenOf: () => [],
  unidadesDe: () => [],
  parentOf: () => null,
  claveDeCodigo: () => null,
  codigoDeClave: () => null,
  parentAggCode: () => null,
  ancestros: () => [],
};

/**
 * Niveles que se pueden "ver por debajo" desde el ámbito actual: los que cuelgan del
 * ancestro más profundo del `drillPath`, BAJANDO POR SU RAMA (o todos si el path está
 * vacío = vista de toda la raíz). Alimenta el selector "Ver por: …" para saltar a
 * cualquier nivel inferior sin pasos intermedios.
 *
 * Baja por `childLevel`/`childLevels` en vez de comparar `depth`, que es lo que hacía
 * mientras la jerarquía fue una escalera: con ramas, "tener más profundidad" ya no
 * significa "estar debajo" —las comunidades autónomas y las divisiones del mundo
 * comparten profundidad y no se ven la una a la otra— y ofrecer "Comunidades autónomas"
 * estando dentro de Francia es justo el fallo que esto evita.
 */
/**
 * ¿Este nivel se alcanza desde la ubicación raíz de la jerarquía? Falso para los que
 * cuelgan de la OTRA rama de una bifurcación: las divisiones del mundo existen bajo
 * cualquier país menos España, así que desde España no se llega a ellas.
 */
function enRamaDeLaRaiz(hierarchy: Hierarchy, nivel: string): boolean {
  let n = nivel;
  for (let i = 0; i < hierarchy.levels.length; i++) {
    const padre = hierarchy.parentLevel(n);
    if (!padre) return true;
    const hayRama = hierarchy.childLevels(padre).length > 1;
    if (hayRama && !(hierarchy.level(n)?.soloRaiz ?? false)) return false;
    n = padre;
  }
  return true;
}

export function nivelesPorDebajo(
  hierarchy: Hierarchy,
  drillPath: { nivel: string; codigo?: string }[],
): string[] {
  // El ancestro MÁS PROFUNDO manda, aunque el path no venga ordenado. Comparar `depth`
  // sigue valiendo aquí y sólo aquí: todas las entradas de un `drillPath` están en una
  // misma raíz→hoja, así que no hay dos ramas que confundir.
  // Sin ámbito se ofrece la jerarquía entera SALVO las ramas que sólo existen colgando de
  // una unidad concreta: "Ver por divisiones" sin decir de qué país pediría las 3.224 del
  // planeta, que es justo lo que `/api/geom` rechaza. Mirando España, ofrecer "Divisiones"
  // sería el mismo error que ofrecer "Comunidades autónomas" mirando Francia.
  // Qué se puede pedir desde un ámbito ya no lo dice una lista de «ámbitos mínimos» por nivel (las
  // secciones solo desde una provincia o un municipio, `AMBITO_MINIMO_NIVEL`, NIV-15): lo decide el
  // tope del servidor al pedirlo (todas de una vez, por padres o el aviso de que no caben; fase 3, C8).
  if (drillPath.length === 0) {
    return hierarchy.levels.filter((l) => enRamaDeLaRaiz(hierarchy, l.key)).map((l) => l.key);
  }

  const desde = drillPath.reduce<{ nivel: string; codigo?: string } | null>((mejor, d) => {
    const dd = hierarchy.level(d.nivel)?.depth;
    if (dd == null) return mejor;
    const md = mejor ? hierarchy.level(mejor.nivel)?.depth ?? -Infinity : -Infinity;
    return dd >= md ? d : mejor;
  }, null);
  if (!desde) return hierarchy.levels.map((l) => l.key);

  const out: string[] = [];
  const vistos = new Set<string>();
  // La primera bajada usa el CÓDIGO del ámbito (elige rama); a partir de ahí ya se está
  // dentro de una rama y los hijos son únicos, así que se recorren todos.
  let frente = [hierarchy.childLevel(desde.nivel, desde.codigo)].filter(
    (n): n is string => n != null,
  );
  // Tope = número de niveles: un ciclo por una arista mal cargada no cuelga la interfaz.
  for (let i = 0; i < hierarchy.levels.length && frente.length > 0; i++) {
    const siguiente: string[] = [];
    for (const n of frente) {
      if (vistos.has(n)) continue;
      vistos.add(n);
      out.push(n);
      siguiente.push(...hierarchy.childLevels(n));
    }
    frente = siguiente;
  }
  return out;
}

/**
 * Un nivel SERVIDO por `/api/ubicaciones` para un ámbito y una cartografía: un elemento de su
 * `niveles` (`lib/territorios/ubicaciones.ts`, `NivelUbicaciones`), con lo que la jerarquía lee.
 * La clave es la profundidad declarada como texto (`"1"`, `"2"`…).
 */
export interface NivelServido {
  clave: string;
  /** Singular y plural (`null` = sin nombre en el catálogo: se rotula en genérico). */
  etiqueta: string | null;
  etiquetaPlural: string | null;
  nUnidades: number;
  /** Alguna unidad tiene contorno en la cartografía (`null` = no se sabe). */
  conFrontera: boolean | null;
  /** El nivel del dato: el token con el que se piden sus valores (`null` = sin dato). */
  nivelDato: string | null;
}

/**
 * COMPATIBILIDAD (fase 3, C9b; hasta que las claves de nivel sean su profundidad, § 0.2 del plan): el
 * nombre del nivel de encima de los países (las subregiones M49: sin nivel del dato, su valor se
 * compone de los países), que `/api/ubicaciones` no puede dar y que media aplicación (fichas,
 * Inspector, enlaces, vistas guardadas, el módulo electoral) sigue usando. Antes lo ponía `geo.nivel`
 * por `/api/hierarchy`; ahora solo esta constante, y nada más lo escribe. (La vista de la raíz como
 * una sola unidad tuvo aquí el suyo hasta la fase 4, D14: ahora lo declara `/api/ubicaciones`.)
 */
const NIVEL_ENCIMA_DE_LOS_PAISES = "subregion";

/**
 * Lo que compone la jerarquía (fase 3, C9b): respuestas de `/api/ubicaciones`, y nada más. Fuera
 * `/api/hierarchy`, `getNiveles` (`geo.nivel`, la escalera española como catálogo global) y la
 * composición del cliente que la renombraba y le colgaba el mundo encima.
 */
export interface UbicacionesDeLaJerarquia {
  /**
   * El mundo con sus países: `/api/ubicaciones?nivel=<país>&campos=padre&propios=…` en la cartografía
   * de defecto. Sus `niveles` (los del esqueleto y los de las divisiones del mundo), sus `ubicaciones`
   * (los países con su padre en el esqueleto; basta la clave y el padre) y sus `ambitosPropios` (los
   * ámbitos con cartografía propia: la raíz).
   */
  mundo: RespuestaUbicaciones;
  /**
   * Las unidades del nivel de encima de los países (`/api/ubicaciones?nivel=<país − 1>`), con su
   * código: el orden de las aristas de los países, como antes (por el código de su padre).
   */
  encima?: RespuestaUbicaciones | null;
  /** La raíz: `/api/ubicaciones?ambito=<ella>` (sus niveles y las unidades del primero, con su padre). */
  raiz?: RespuestaUbicaciones | null;
  /** Las unidades del segundo nivel bajo la raíz, con su padre (`…&nivel=<país + 2>`). */
  segundo?: RespuestaUbicaciones | null;
}

/** La profundidad declarada de un nivel servido (`"−1"` → −1). */
const profundidadServida = (n: NivelUbicaciones): number => Number(n.clave);

/**
 * Por (código del padre, código del hijo, clave del hijo): el orden de las aristas. Los países llegan
 * sin su código (`campos=padre`): entre ellos, por su clave.
 */
const porCodigos = (a: { padre: string; hijo: string; clave: string }, b: { padre: string; hijo: string; clave: string }) =>
  (a.padre < b.padre ? -1 : a.padre > b.padre ? 1 : 0) ||
  (a.hijo < b.hijo ? -1 : a.hijo > b.hijo ? 1 : 0) ||
  (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0);

/**
 * La jerarquía de las respuestas de `/api/ubicaciones` (fase 3, C9b), con la forma que el resto del
 * cliente ya leía (`HierarchyData`, la que antes se componía sobre `/api/hierarchy`):
 *
 * 1. EL ESQUELETO: los niveles del mundo con contorno hasta el de los países (la subregión −1 y el
 *    país 0; la región −2 no se dibuja). Cada uno se nombra por su nivel del dato (el de los países,
 *    `pais`) o, sin él, por su compatibilidad (`NIVEL_ENCIMA_DE_LOS_PAISES`) o su profundidad; cada uno
 *    cuelga del anterior. Sus aristas: cada país con su padre servido.
 * 2. LA RAÍZ, el ámbito con cartografía propia que se mira (lo elige quien llama): sus niveles bajo
 *    ella, nombrados por su nivel del dato (`ccaa`, `provincia`…: la escalera que la app aún nombra
 *    así) o, sin él, por su profundidad; el primero cuelga solo de ella (`soloRaiz`) del nivel de los
 *    países, y los demás, del anterior. Sus aristas: las unidades de sus dos primeros niveles con su
 *    padre servido, y su código propio (el INE) aparte (`codigos`). Ella misma, por su clave
 *    (`RaizDesc`), con su nombre en el idioma de la respuesta y su código de país (el que le da
 *    `/api/ubicaciones` como ámbito: el ISO-3).
 *
 * Profundidad declarada = `depth` = `profundidad`; todos por su clave (`porEntidad`). Lo de debajo de
 * los países que no es de la raíz lo cuelga `conNivelesServidos` por el país del drill. Sin raíz (la
 * BD no tiene ámbitos con cartografía propia), solo el esqueleto. Pura.
 */
export function jerarquiaDeUbicaciones(u: UbicacionesDeLaJerarquia, locale: Locale = "es"): HierarchyData {
  // 1. El esqueleto. (Una respuesta sin listas, como si no tuviera nada.)
  const esqueleto = (u.mundo.niveles ?? [])
    .filter((n) => profundidadServida(n) <= PROFUNDIDAD_PAIS && n.conFrontera !== false)
    .sort((a, b) => profundidadServida(a) - profundidadServida(b));
  const claveDeEsqueleto = (n: NivelUbicaciones) =>
    n.nivelDato ?? (profundidadServida(n) === PROFUNDIDAD_PAIS - 1 ? NIVEL_ENCIMA_DE_LOS_PAISES : n.clave);
  const niveles: NivelDesc[] = [];
  let padre: string | null = null;
  for (const n of esqueleto) {
    const key = claveDeEsqueleto(n);
    const p = profundidadServida(n);
    niveles.push({
      key,
      depth: p,
      entityType: key,
      labelSing: n.etiqueta ?? key,
      labelPlur: n.etiquetaPlural ?? key,
      tieneGeom: n.conFrontera !== false,
      ...(padre ? { padre } : {}),
      profundidad: p,
      porEntidad: true,
    });
    padre = key;
  }
  const nivelPaises = niveles.find((n) => n.profundidad === PROFUNDIDAD_PAIS)?.key ?? null;
  const nivelEncima = niveles.find((n) => n.profundidad === PROFUNDIDAD_PAIS - 1)?.key ?? null;

  // Las aristas de los países con su padre (el de encima), por el código del padre y el suyo.
  const codigoEncima = new Map((u.encima?.ubicaciones ?? []).map((x) => [x.clave, x.codigo ?? ""] as const));
  const edges: HierarchyEdge[] = [];
  if (nivelPaises && nivelEncima) {
    // La lista de la jerarquía trae de cada país solo su clave y su padre (`campos=padre`, C9c): sin
    // profundidad, la de la petición; sin código, el orden es el de su clave.
    const paises = (u.mundo.ubicaciones ?? [])
      .filter((x) => (x.profundidad ?? PROFUNDIDAD_PAIS) === PROFUNDIDAD_PAIS && x.padre)
      .map((x) => ({ padre: codigoEncima.get(x.padre!) ?? "", hijo: x.codigo ?? "", clave: x.clave, x }))
      .sort(porCodigos);
    for (const { x } of paises) {
      edges.push({ hijoCodigo: x.clave, hijoNivel: nivelPaises, padreCodigo: x.padre!, padreNivel: nivelEncima });
    }
  }

  // 2. La raíz, con su escalera también en una cartografía con fecha: las vistas históricas por sus
  // niveles (las comunidades, las provincias en el mapa de 1900) la usan como en prod. Que esos niveles
  // no valgan para desglosar o entrar en una vista con fecha lo decide quien desglosa, con la respuesta
  // de la unidad en esa cartografía y esa fecha (`nivelesValenEnLaVista`, C12b).
  const ambito = u.raiz?.ambito ?? null;
  if (!ambito || !nivelPaises) return { niveles, edges };
  const bajo = (u.raiz!.niveles ?? [])
    .filter((n) => profundidadServida(n) > PROFUNDIDAD_PAIS)
    .sort((a, b) => profundidadServida(a) - profundidadServida(b));
  const claveDe = new Map<number, string>();
  padre = nivelPaises;
  for (const n of bajo) {
    const p = profundidadServida(n);
    const key = n.nivelDato ?? n.clave;
    const k = p - PROFUNDIDAD_PAIS;
    niveles.push({
      key,
      depth: p,
      entityType: key,
      labelSing: n.etiqueta ?? etiquetaGenericaDivision(k, "sing", locale),
      labelPlur: n.etiquetaPlural ?? etiquetaGenericaDivision(k, "plur", locale),
      tieneGeom: n.conFrontera !== false,
      padre,
      // La escalera de la raíz cuelga entera de ella: solo su primer peldaño necesita decirlo.
      ...(padre === nivelPaises ? { soloRaiz: true } : {}),
      profundidad: p,
      porEntidad: true,
      nUnidades: n.nUnidades,
    });
    claveDe.set(p, key);
    padre = key;
  }
  // Las unidades de los dos primeros niveles con su padre, y su código propio aparte.
  const codigos: CodigoPropio[] = [];
  const primero = (u.raiz!.ubicaciones ?? []).filter((x) => x.padre === ambito.clave);
  const codigoPrimero = new Map(primero.map((x) => [x.clave, x.codigo ?? ""] as const));
  // Las del segundo cuelgan de una del primero (las que colgaran de la raíz misma, de ninguna).
  const segundo = (u.segundo?.ubicaciones ?? []).filter((x) => x.padre && x.padre !== ambito.clave);
  const tandas = [
    { lista: primero, padreNivel: nivelPaises, codigoPadre: () => "" },
    { lista: segundo, padreNivel: null as string | null, codigoPadre: (x: Ubicacion) => codigoPrimero.get(x.padre!) ?? "" },
  ];
  for (const t of tandas) {
    const filas = t.lista
      .map((x) => ({ padre: t.codigoPadre(x), hijo: x.codigo ?? "", clave: x.clave, x }))
      .sort(porCodigos);
    for (const { x } of filas) {
      const hijoNivel = claveDe.get(x.profundidad);
      const padreNivel = t.padreNivel ?? claveDe.get(x.profundidad - 1);
      if (!hijoNivel || !padreNivel || !x.padre) continue;
      edges.push({ hijoCodigo: x.clave, hijoNivel, padreCodigo: x.padre, padreNivel });
      if (x.codigo) codigos.push({ nivel: hijoNivel, clave: x.clave, codigo: x.codigo });
    }
  }
  // Su código de país para mostrarlo: el suyo en el esquema del nivel del dato de los países (el
  // ISO-3), que es el que `/api/ubicaciones` da al ámbito de un país.
  // Ella como UNA sola unidad (fase 4, D14): la clave de esa vista y el nivel de su dato, los que
  // declara el mundo para el ámbito propio (`AmbitoPropio.nivel`/`nivelDato`); su nombre, el del nivel
  // de los países (es un país), tal como lo sirve el mundo en el idioma de la respuesta.
  const unidad = (u.mundo.ambitosPropios ?? []).find((a) => a.clave === ambito.clave);
  const paises = niveles.find((n) => n.key === nivelPaises);
  const raiz: RaizDesc = {
    codigo: ambito.clave,
    nombre: ambito.nombre,
    nivel: nivelPaises,
    ...(unidad?.nivel && unidad.nivelDato
      ? {
          nivelComoUnidad: unidad.nivel,
          nivelDato: unidad.nivelDato,
          ...(paises ? { etiqueta: paises.labelSing, etiquetaPlural: paises.labelPlur } : {}),
        }
      : {}),
    ...(ambito.codigo ? { codigoPais: ambito.codigo } : {}),
  };
  return { niveles, edges, raiz, codigos };
}

/**
 * La clave del ámbito con cartografía propia que hace de raíz en la vista (fase 3, C9b: la raíz es la
 * del ámbito que se mira, no «la» raíz del contrato): el que está en el camino de drill o, si no hay
 * ninguno, el primero (el país implícito de una vista sin país: el mapa mundial, la escalera de un
 * enlace sin ámbito). `null` si no hay ninguno. Pura.
 */
export function raizDeLaVista(
  propios: readonly AmbitoPropio[] | null | undefined,
  drillPath: ReadonlyArray<{ codigo: string }>,
): string | null {
  if (!propios || propios.length === 0) return null;
  const enDrill = new Set(drillPath.map((d) => codigoOficial(d.codigo).trim()));
  return (propios.find((p) => enDrill.has(p.clave)) ?? propios[0]).clave;
}

/**
 * Cuelga de la raíz los niveles SERVIDOS por `/api/ubicaciones` (fase 3, C2b): los de un país en
 * una cartografía (o, sin país, los del mundo en ella), los que quedan por debajo de la
 * profundidad de la raíz. Cada uno cuelga del anterior y el primero de la raíz; su clave es su
 * profundidad, su etiqueta la del catálogo (`geo.nivel_local`) y, sin ella, la genérica
 * («División», «División (nivel k)»): llamarla «Departamento» sería mentira con otra
 * cartografía. Sin niveles (o sin raíz), EL MISMO objeto.
 *
 * Se aplica sobre la jerarquía de `/api/ubicaciones` (`jerarquiaDeUbicaciones`); conserva
 * `nivelesEnumerados` y `ramaRaiz`.
 */
export function conNivelesServidos(
  data: HierarchyData | undefined,
  servidos: readonly NivelServido[] | null | undefined,
  locale: Locale = "es",
): HierarchyData | undefined {
  const raiz = data?.raiz ? data.niveles.find((n) => n.key === data.raiz!.nivel) : undefined;
  if (!data || !raiz || !servidos || servidos.length === 0) return data;
  const desde = raiz.profundidad ?? PROFUNDIDAD_PAIS;
  const yaEstan = new Set(data.niveles.map((n) => n.key));
  const debajo = servidos
    .map((n) => ({ n, p: profundidadDeNivel(n.clave) }))
    .filter((x): x is { n: NivelServido; p: number } => x.p !== null && x.p > desde && !yaEstan.has(x.n.clave))
    .sort((a, b) => a.p - b.p);
  if (debajo.length === 0) return data;
  const nuevos: NivelDesc[] = [];
  let padre = raiz.key;
  for (const { n, p } of debajo) {
    const k = p - desde;
    nuevos.push({
      key: n.clave,
      depth: raiz.depth + k,
      entityType: n.clave,
      labelSing: n.etiqueta ?? etiquetaGenericaDivision(k, "sing", locale),
      labelPlur: n.etiquetaPlural ?? etiquetaGenericaDivision(k, "plur", locale),
      tieneGeom: n.conFrontera !== false,
      padre,
      profundidad: p,
      nivelDato: n.nivelDato,
      porEntidad: true,
      nUnidades: n.nUnidades,
    });
    padre = n.clave;
  }
  return { ...data, niveles: [...data.niveles, ...nuevos] };
}

/**
 * La etiqueta genérica de un nivel servido `k` niveles por debajo de su raíz: «División(es)» el
 * primero, «División(es) de nivel k» los demás. Es la de un nivel sin etiqueta curada en
 * `geo.nivel_local` (`/api/ubicaciones` la da null) y la de uno que la jerarquía no tiene.
 */
export function etiquetaGenericaDivision(k: number, numero: "sing" | "plur", locale: Locale = "es"): string {
  if (numero === "sing") {
    return k === 1 ? t("nucleo.hierarchy.division", undefined, locale) : t("nucleo.hierarchy.divisionNivel", { k }, locale);
  }
  return k === 1 ? t("nucleo.hierarchy.divisiones", undefined, locale) : t("nucleo.hierarchy.divisionesNivel", { k }, locale);
}

/**
 * La etiqueta de un nivel: la de la jerarquía; si no la tiene y es un nivel servido (su clave es
 * una profundidad bajo el país: Francia nivel 2 con una cartografía que solo sirve el 1), la
 * genérica por su profundidad, la misma que le pondría `conNivelesServidos`; si no, la clave.
 * Mientras la jerarquía no ha llegado (`esJerarquiaSinCargar`), «…»: la clave cruda de un nivel no se
 * enseña nunca mientras carga (C9c). Si su carga falló (`JERARQUIA_FALLIDA`), lo de siempre.
 */
export function etiquetaDeNivel(hierarchy: Hierarchy, nivel: string, numero: "sing" | "plur", locale: Locale = "es"): string {
  const n = hierarchy.level(nivel);
  if (n) return numero === "sing" ? n.labelSing : n.labelPlur;
  const unidad = etiquetaDeLaRaizComoUnidad(hierarchy, nivel, numero);
  if (unidad) return unidad;
  if (esJerarquiaSinCargar(hierarchy)) return t("nucleo.hierarchy.nivelCargando", undefined, locale);
  const p = profundidadDeNivel(nivel);
  return p !== null && p > PROFUNDIDAD_PAIS ? etiquetaGenericaDivision(p - PROFUNDIDAD_PAIS, numero, locale) : nivel;
}

/**
 * La etiqueta SERVIDA de un nivel, por su clave o por su nivel del dato (el token con el que se piden
 * sus valores, el que traen los indicadores y la procedencia: `provincia`, `municipio`…): la de la
 * jerarquía (la de `geo.nivel_local`, por `/api/ubicaciones`); `null` si la jerarquía no lo nombra.
 * Para los textos genéricos que nombran un nivel (la procedencia, el linaje, «el dato se publica
 * en…»), en vez de una tabla propia por nivel (fase 3, C9c: NIV-74, UI-46, UI-76).
 */
export function etiquetaServidaDeNivel(hierarchy: Hierarchy, nivel: string, numero: "sing" | "plur"): string | null {
  const n = hierarchy.level(nivel) ?? hierarchy.levels.find((l) => l.nivelDato === nivel);
  return n ? (numero === "sing" ? n.labelSing : n.labelPlur) : etiquetaDeLaRaizComoUnidad(hierarchy, nivel, numero);
}

/**
 * La etiqueta de la vista de la raíz como UNA sola unidad, por su clave o por su nivel del dato
 * (`RaizDesc.etiqueta`: la del nivel de los países, que es lo que es; fase 4, D14). `null` si `nivel`
 * no es esa vista o la jerarquía no la nombra.
 */
export function etiquetaDeLaRaizComoUnidad(hierarchy: Hierarchy, nivel: string, numero: "sing" | "plur"): string | null {
  const r = hierarchy.raiz;
  if (!r || (nivel !== r.nivelComoUnidad && nivel !== r.nivelDato)) return null;
  return (numero === "sing" ? r.etiqueta : r.etiquetaPlural) ?? null;
}

/**
 * Un nivel que APORTA LA CARTOGRAFÍA DE UN DOMINIO (fase 3, C13): lo declara el dominio (su clave, sus
 * rótulos y cómo se piden sus unidades en su cartografía) y lo cuelga de unos países la vista (los
 * del dominio para lo que se mira). El núcleo no sabe de qué es: solo que cuelga de esos países.
 */
export interface NivelAportado {
  /** La clave del nivel en la vista (la del enlace, `n=`). */
  clave: string;
  labelSing: string;
  labelPlur: string;
  /** Los países de los que cuelga (sus códigos), y solo ellos. */
  ambitos: readonly string[];
  /** Cómo se piden sus unidades por el camino general (`NivelDesc.cartografia`). */
  cartografia: { nivel: string; contenedoras: string | null };
}

/**
 * Abre bajo «Países» la rama de un nivel que aporta la cartografía de un dominio (`NivelAportado`):
 * cuelga del nivel de los países solo para los suyos (`soloPais`), así que `childLevel(<países>,
 * <uno suyo>)` baja a él y el resto de países sigue bajando a sus divisiones (y la raíz a su
 * escalera). No tiene hijos: es la hoja. No declara profundidad: no está en el árbol del núcleo (su
 * grosor de frontera, el de por defecto).
 *
 * Sin nivel aportado, o sin ningún país, devuelve EL MISMO objeto: la jerarquía es idéntica, y los
 * ~10 memos del mapa que comparan por referencia no se enteran.
 *
 * Se aplica sobre la jerarquía de `/api/ubicaciones` (`jerarquiaDeUbicaciones`), que es donde está el
 * nivel de los países; conserva `nivelesEnumerados` y `ramaRaiz`, que no se tocan.
 */
export function conNivelAportado(
  data: HierarchyData | undefined,
  aportado: NivelAportado | null | undefined,
): HierarchyData | undefined {
  const cods = (aportado?.ambitos ?? []).map((c) => c.trim()).filter(Boolean);
  if (!data || !aportado || cods.length === 0) return data;
  // El nivel de los países: el de su profundidad declarada (ningún nivel por su nombre).
  const pais = data.niveles.find((n) => n.profundidad === PROFUNDIDAD_PAIS);
  if (!pais || data.niveles.some((n) => n.key === aportado.clave)) return data;
  return {
    ...data,
    niveles: [
      ...data.niveles,
      {
        key: aportado.clave,
        depth: pais.depth + 1,
        entityType: aportado.clave,
        labelSing: aportado.labelSing,
        labelPlur: aportado.labelPlur,
        tieneGeom: true,
        padre: pais.key,
        soloPais: cods,
        cartografia: { nivel: aportado.cartografia.nivel, contenedoras: aportado.cartografia.contenedoras },
      },
    ],
  };
}

/** Construye el resolver a partir de la jerarquía (`jerarquiaDeUbicaciones`). Puro y memoizable. */
/** La jerarquía de mientras llega (la vacía de `buildHierarchy(undefined)`): aún no se sabe nada. */
export function esJerarquiaSinCargar(h: Hierarchy): boolean {
  return h === EMPTY;
}

/**
 * La jerarquía de una carga FALLIDA: vacía como la de mientras llega, pero otro objeto (no está «sin
 * cargar»: no va a llegar), para que lo que espera a la jerarquía no espere para siempre (C9c).
 */
export const JERARQUIA_FALLIDA: Hierarchy = { ...EMPTY };

export function buildHierarchy(data: HierarchyData | undefined): Hierarchy {
  if (!data || data.niveles.length === 0) return EMPTY;

  const levels = [...data.niveles].sort((a, b) => a.depth - b.depth);
  const byKey = new Map(levels.map((l) => [l.key, l]));
  const byDepth = new Map(levels.map((l) => [l.depth, l]));

  // Índices de aristas: padre→hijos y hijo→padre, por nivel.
  const childrenIdx = new Map<string, string[]>(); // `${nivel}:${codigo}` → hijos
  const parentIdx = new Map<string, string>(); // `${nivel}:${codigo}` → padreCodigo
  // Un hijo cuelga de UN padre: si el grafo trae dos aristas para el mismo hijo gana la
  // última, y `childrenIdx` se monta desde las ganadoras. Antes listaba al hijo bajo los
  // dos padres mientras `parentOf` devolvía solo uno, y `agregarJerarquico` lo sumaba
  // dos veces.
  const aristaDe = new Map<string, HierarchyEdge>(); // `${nivel}:${codigo}` del hijo → su arista
  for (const e of data.edges as HierarchyEdge[]) aristaDe.set(`${e.hijoNivel}:${e.hijoCodigo}`, e);
  // Gate de `childrenOf`: solo se enumeran los hijos de los niveles cuyas aristas están
  // completas. Las reasignaciones del escenario añaden aristas sueltas de niveles que el
  // servidor no envía (un municipio movido); esas valen para `parentOf` —el municipio
  // sabe de quién es— pero no para enumerar, porque la provincia no tiene en las aristas
  // a sus otros cien municipios. Ausente = todos completos (el payload de siempre).
  const enumerados = data.nivelesEnumerados ? new Set(data.nivelesEnumerados) : null;
  // Las unidades de cada nivel enumerado (`unidadesDe`), con el mismo gate: una arista suelta de un
  // nivel que el servidor no envía (un municipio movido) no hace de su nivel una lista.
  const unidadesIdx = new Map<string, string[]>(); // nivel → unidades
  for (const [hk, e] of aristaDe) {
    parentIdx.set(hk, e.padreCodigo);
    if (!enumerados || enumerados.has(e.hijoNivel)) {
      const us = unidadesIdx.get(e.hijoNivel);
      if (us) us.push(e.hijoCodigo);
      else unidadesIdx.set(e.hijoNivel, [e.hijoCodigo]);
    }
    if (enumerados && !enumerados.has(e.hijoNivel) && !esVirtual(e.padreCodigo)) continue;
    const pk = `${e.padreNivel}:${e.padreCodigo}`;
    const arr = childrenIdx.get(pk);
    if (arr) arr.push(e.hijoCodigo);
    else childrenIdx.set(pk, [e.hijoCodigo]);
  }

  const level = (nivel: string) => byKey.get(nivel) ?? null;

  // La clave de las unidades que se nombran por ella por su código propio (fase 3, C6a: las
  // provincias por `id:N` y su INE aparte), por nivel: el `09` de Cataluña no es el de Burgos.
  const clavePorCodigo = new Map<string, string>(); // `${nivel}:${codigo}` → clave
  for (const c of data.codigos ?? []) clavePorCodigo.set(`${c.nivel}:${c.codigo}`, c.clave);
  const claveDeCodigo = (codigo: string, nivel: string) => clavePorCodigo.get(`${nivel}:${codigo.trim()}`) ?? null;
  const codigoPorClave = new Map((data.codigos ?? []).map((c) => [c.clave, c.codigo] as const));

  // ¿Es `codigo` la ubicación raíz de la jerarquía? Por su clave (`id:N`): desde la fase 3 (C9a) la
  // nación es el país España, un país más, con UNA identidad en el grafo y en el mapa (antes la raíz
  // vivía en el grafo con el ISO-2 de su escalera, `ES`, y había que aceptar los dos).
  const esUnidadRaiz = (codigo: string) => {
    const r = data.raiz;
    return r != null && codigoOficial(codigo).trim() === r.codigo.trim();
  };

  // Además de la raíz, las unidades virtuales que el escenario cuelga de la rama de la
  // raíz (un país virtual hecho de comunidades). Se comparan por código oficial, como la
  // raíz: el mapa las nombra también con prefijo de agregado (`AGG:pais:VIR:x`).
  const ramaRaiz = new Set((data.ramaRaiz ?? []).map((c) => c.trim()));
  const bajaPorRamaRaiz = (codigo: string) =>
    esUnidadRaiz(codigo) || ramaRaiz.has(codigoOficial(codigo).trim());

  // Profundidades presentes, ordenadas y sin repetir: dos niveles hermanos comparten una.
  const profundidades = [...new Set(levels.map((l) => l.depth))].sort((a, b) => a - b);

  /**
   * El nivel inmediatamente por encima de una profundidad: el de la MAYOR profundidad
   * estrictamente menor que ella, que no tiene por qué ser `depth - 1`.
   *
   * Las profundidades de `geo.nivel` no son consecutivas —hoy mismo hay un hueco entre
   * `mesa` (4) y `barrio` (6)— y mientras esto fue `byDepth.get(depth - 1)` un hueco
   * devolvía `null`: el nivel de debajo del hueco quedaba sin padre y, con él, sin drill,
   * sin agregación hacia arriba y sin ámbito. No mordía porque los dos niveles del hueco
   * están inactivos y `getNiveles` los filtra, así que la escalera llegaba al cliente
   * consecutiva por CURACIÓN MANUAL del catálogo, no por ninguna garantía. Activar
   * `barrio` habría bastado para romperlo.
   */
  const nivelSobre = (depth: number): string | null => {
    let anterior: number | null = null;
    for (const d of profundidades) {
      if (d >= depth) break;
      anterior = d;
    }
    return anterior == null ? null : (byDepth.get(anterior)?.key ?? null);
  };

  // El padre de un NIVEL (no de una unidad): lo declara `padre` cuando hay ramas, y si no
  // se deduce de la profundidad. `byDepth` deja de ser el modelo —era él quien hacía que
  // dos niveles a la misma profundidad se pisaran en silencio— y queda como este fallback,
  // que sólo es fiable mientras no haya ramas: con ellas, quién cuelga de quién lo dice
  // `padre` y no la aritmética.
  const parentLevel = (nivel: string) => {
    const l = byKey.get(nivel);
    if (!l) return null;
    if (l.padre != null) return byKey.has(l.padre) ? l.padre : null;
    return nivelSobre(l.depth);
  };

  // Índice inverso hijo←padre, calculado una vez.
  const hijosDeNivel = new Map<string, string[]>();
  for (const l of levels) {
    const pl = parentLevel(l.key);
    if (!pl) continue;
    const arr = hijosDeNivel.get(pl);
    if (arr) arr.push(l.key);
    else hijosDeNivel.set(pl, [l.key]);
  }
  const childLevels = (nivel: string) => hijosDeNivel.get(nivel) ?? [];

  // ¿Cuelga `h` de la unidad `codigo`? Un nivel `soloRaiz` solo de la raíz (y de las unidades de su
  // rama); uno `soloPais`, solo de esos países; el resto, de cualquiera.
  const cuelgaDe = (h: string, codigo: string) => {
    const d = byKey.get(h);
    if (d?.soloPais) return d.soloPais.includes(codigoOficial(codigo).trim());
    return !d?.soloRaiz || bajaPorRamaRaiz(codigo);
  };

  const childLevel = (nivel: string, codigo?: string) => {
    const hijos = childLevels(nivel);
    // Un único hijo vale para cualquier unidad salvo que sea de una rama que no es la suya: bajo
    // «Países», sin los niveles servidos de los demás países (aún no han llegado), Francia no baja
    // a las comunidades de España.
    if (hijos.length <= 1) return hijos[0] !== undefined && (codigo == null || cuelgaDe(hijos[0], codigo)) ? hijos[0] : null;
    // Hay rama. Se elige por el CÓDIGO desde el que se baja: la ubicación raíz de la
    // jerarquía (España) tiene su propia escalera —la del catálogo `geo.nivel`— y el resto
    // de unidades del mismo nivel bajan por la otra. Sin código no se adivina.
    if (codigo == null) return null;
    // Una rama que solo cuelga de unos países concretos (la de un nivel que aporta la cartografía
    // de un dominio, `soloPais`) manda para esos países, y no existe para los demás.
    const oficial = codigoOficial(codigo).trim();
    const propia = hijos.find((h) => byKey.get(h)?.soloPais?.includes(oficial));
    if (propia) return propia;
    return (
      hijos.find(
        (h) => !byKey.get(h)?.soloPais && (byKey.get(h)?.soloRaiz ?? false) === bajaPorRamaRaiz(codigo),
      ) ?? null
    );
  };

  const esDescendiente = (nivel: string, ancestro: string) => {
    let n: string | null = nivel;
    for (let i = 0; i < levels.length; i++) {
      n = n ? parentLevel(n) : null;
      if (!n) return false;
      if (n === ancestro) return true;
    }
    return false;
  };
  // Solo por arista. Un municipio o una sección sin arista no tiene padre aquí: el suyo lo dice
  // su `padre` servido (la feature, la ubicación), que lee quien la tiene. Antes se cortaba su
  // código (`padrePorPrefijo`: municipio → provincia, sección → municipio), una regla de un país.
  const parentOf = (codigo: string, nivel: string) => parentIdx.get(`${nivel}:${codigo}`) ?? null;

  return {
    levels,
    baseLevel: levels[0]?.key ?? null,
    leafLevel: levels[levels.length - 1]?.key ?? null,
    raiz: data.raiz ?? null,
    level,
    childLevel,
    childLevels,
    parentLevel,
    esDescendiente,
    childrenOf: (codigo, nivel) => childrenIdx.get(`${nivel}:${codigo}`) ?? [],
    unidadesDe: (nivel) => unidadesIdx.get(nivel) ?? [],
    parentOf,
    claveDeCodigo,
    codigoDeClave: (clave) => codigoPorClave.get(clave.trim()) ?? null,
    parentAggCode: (codigo, nivel) => {
      const pl = parentLevel(nivel);
      const pc = parentOf(codigo, nivel);
      return pl && pc ? aggCode(pl, pc) : null;
    },
    ancestros: (codigo, nivel) => {
      const out: Array<{ nivel: string; codigo: string }> = [];
      let c = codigo;
      let n = nivel;
      // Tope = número de niveles: la escalera es finita y así un dato con un ciclo
      // (una arista mal cargada) no cuelga la interfaz.
      for (let i = 0; i < levels.length; i++) {
        const pn = parentLevel(n);
        const pc = parentOf(c, n);
        if (!pn || !pc) break;
        out.push({ nivel: pn, codigo: pc });
        c = pc;
        n = pn;
      }
      return out;
    },
  };
}
