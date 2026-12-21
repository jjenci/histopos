// ─────────────────────────────────────────────────────────────────────────────
// Los peldaños de la ficha «Ámbito»: uno por nivel, de lo más alto de la jerarquía al nivel en el que
// se está, cada uno con las unidades de su nivel bajo la elegida en el anterior.
//
// Generalización, fase 3, C12a (NIV-26, NIV-27, NIV-28, UI-60, UI-61):
//  - Los peldaños salen de la JERARQUÍA, no de siete fijos («Subregión, País, Subnivel 1…5»): el
//    primero es su nivel más alto (`baseLevel`) y cada uno el que cuelga de la unidad elegida en el
//    anterior (`childLevel`, que elige la rama por el código: bajo España, sus comunidades; bajo
//    Francia, sus regiones). Un nivel por encima de la subregión o una sexta división caben solos.
//    El rótulo de cada peldaño es el de su nivel («Comunidad autónoma», «Región»).
//  - El valor de cada peldaño sale de la UBICACIÓN en la que se está (el último paso del camino de
//    drill o, en una vista de la rama de la raíz sin camino, la raíz) y de sus antepasados (el paso
//    anterior del camino o, si no, la jerarquía): el país ya no va «implícito» por estar en la rama de
//    la raíz, se lee de dónde cuelga el ámbito.
//  - Las unidades de cada peldaño se listan IGUAL para cualquier nivel: las que sirve
//    `/api/ubicaciones` bajo la unidad elegida en el anterior (`lib/query/territorio/unidadesDeNivel.ts`),
//    con el escenario aplicado (`opcionesDePeldano`). Antes dependía del nivel y los municipios, las
//    secciones y las divisiones solo se podían elegir dibujándolos.
//  - Un peldaño cuyo padre NO eligió quien mira (lo hereda del sitio en el que se está: la subregión de
//    España en la vista de sus comunidades) no pierde alcance: lista todas las unidades de su nivel —los
//    países del mundo; bajo el país, las de todo el país—, con las de su padre primero
//    (`ambitosDeLasOpciones`, `opcionesConSuPadre`, C12a ronda 1).
//
// Puro: recibe lo ya cargado y no pide nada.
// ─────────────────────────────────────────────────────────────────────────────

import { etiquetaDeNivel, type Hierarchy } from "./hierarchy";
import { codigoOficial, esVirtual, virtualCode } from "./ambito";
import { PROFUNDIDAD_PAIS } from "./clave";
import { nivelesValenEnLaVista, profundidadDelNivel } from "./inferiores";
import { enLaRamaDeLaRaiz } from "./raiz";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import type { Locale } from "@/lib/i18n";
import { compararTexto } from "@/lib/i18n/formato";
import type { Miembro } from "@/lib/types";

export interface OpcionAmbito {
  codigo: string;
  nombre: string;
}

/** Un peldaño antes de saber sus unidades: su nivel, de quién cuelgan y la elegida. */
export interface PeldanoAmbito {
  /** La clave de su nivel: la identidad del peldaño. */
  nivel: string;
  /** La unidad elegida en el peldaño anterior, de la que cuelgan sus unidades (`null` = el mundo). */
  padre: Miembro | null;
  /** La unidad elegida en este peldaño (su código, sin prefijos), si la hay. */
  valor: string | null;
  /**
   * Su padre lo da el sitio en el que se está, no lo eligió quien mira (no es un paso del camino de
   * drill): la subregión de España en la vista de sus comunidades.
   */
  padreHeredado?: boolean;
}

export interface PasoAmbito extends PeldanoAmbito {
  /** El rótulo de su nivel en el idioma pedido: solo para enseñarlo. */
  etiqueta: string;
  /** Sus unidades, ordenadas por nombre (las de su padre primero si `delPadre`). */
  opciones: OpcionAmbito[];
  /**
   * Con el padre heredado y la lista ampliada (`ambitosDeLasOpciones`): cuántas de las primeras
   * `opciones` son las de su padre; las demás, las de otros sitios.
   */
  delPadre?: number;
  /** Sus unidades aún no han llegado. */
  cargando: boolean;
}

const clave = (m: Miembro) => `${m.nivel}:${codigoOficial(m.codigo).trim()}`;

/**
 * La UBICACIÓN en la que se está y sus antepasados, de arriba abajo: el último paso del camino de drill
 * (o, en una vista de la rama de la raíz sin camino, la raíz, que es su ámbito por defecto, el mismo
 * que el Inspector) y, subiendo, el padre de cada uno: el paso anterior del camino si lo hay (cada paso
 * es el padre del siguiente) y, si no, el de la jerarquía (sus aristas, con el escenario y los padres
 * servidos de las unidades sueltas). Hasta donde se sepa: un padre que no se conoce corta el camino.
 * Pura.
 */
export function caminoDelAmbito(
  hierarchy: Hierarchy,
  drillPath: readonly Miembro[],
  nivel: string,
): Miembro[] {
  const raiz = hierarchy.raiz;
  const ultimo = drillPath[drillPath.length - 1];
  // Sin camino, la raíz es el ámbito de las vistas de su rama y de la de ella como una sola unidad
  // (`nivelComoUnidad`, un dato de la jerarquía).
  const deLaRaiz = raiz != null && (enLaRamaDeLaRaiz(nivel, hierarchy) || nivel === raiz.nivelComoUnidad);
  const ancla: Miembro | null = ultimo
    ? { nivel: ultimo.nivel, codigo: codigoOficial(ultimo.codigo).trim() }
    : raiz && deLaRaiz
      ? { nivel: raiz.nivel, codigo: raiz.codigo.trim() }
      : null;
  if (!ancla) return [];
  const delCamino = new Map<string, Miembro>();
  for (let i = 1; i < drillPath.length; i++) {
    const p = drillPath[i - 1];
    delCamino.set(clave(drillPath[i]), { nivel: p.nivel, codigo: codigoOficial(p.codigo).trim() });
  }
  const camino: Miembro[] = [ancla];
  const vistos = new Set([clave(ancla)]);
  let actual = ancla;
  // Tope = número de niveles: un ciclo (una arista mal cargada) no cuelga la interfaz.
  for (let i = 0; i <= hierarchy.levels.length; i++) {
    const declarado = delCamino.get(clave(actual));
    const nivelPadre = declarado?.nivel ?? hierarchy.parentLevel(actual.nivel);
    const codigoPadre = declarado?.codigo ?? (nivelPadre ? hierarchy.parentOf(actual.codigo, actual.nivel) : null);
    if (!nivelPadre || !codigoPadre) break;
    const padre = { nivel: nivelPadre, codigo: codigoOficial(codigoPadre).trim() };
    if (vistos.has(clave(padre))) break;
    vistos.add(clave(padre));
    camino.unshift(padre);
    actual = padre;
  }
  return camino;
}

/**
 * Los peldaños: del nivel más alto de la jerarquía hacia abajo, cada uno con el valor que le da el
 * camino del ámbito (`caminoDelAmbito`). Tras un peldaño con valor sigue el nivel que cuelga de esa
 * unidad (`childLevel` con su código: la rama). Tras uno sin valor no se baja más (sin unidad elegida
 * no se sabe la rama ni de quién listar), salvo tras el primero: no elegir nada en lo más alto es
 * mirar el mundo entero, y su nivel de debajo se lista entero (los países sin subregión elegida).
 * Pura.
 */
export function peldanosAmbito(
  hierarchy: Hierarchy,
  drillPath: readonly Miembro[],
  nivel: string,
): PeldanoAmbito[] {
  const valores = new Map(caminoDelAmbito(hierarchy, drillPath, nivel).map((m) => [m.nivel, m.codigo] as const));
  // Lo que eligió quien mira: los pasos del camino de drill.
  const elegidos = new Set(drillPath.map((d) => clave({ nivel: d.nivel, codigo: d.codigo })));
  const out: PeldanoAmbito[] = [];
  let n = hierarchy.baseLevel;
  let padre: Miembro | null = null;
  for (let i = 0; n !== null && i < hierarchy.levels.length; i++) {
    const valor: string | null = valores.get(n) ?? null;
    out.push({ nivel: n, padre, valor, padreHeredado: padre !== null && !elegidos.has(clave(padre)) });
    if (valor !== null) {
      padre = { nivel: n, codigo: valor };
      n = hierarchy.childLevel(n, valor);
    } else if (i === 0) {
      const hijos = hierarchy.childLevels(n);
      n = hijos.length === 1 ? hijos[0] : null;
    } else {
      n = null;
    }
  }
  return out;
}

/** Lo que el escenario cambia de las unidades de un peldaño. */
export interface EscenarioDePeldano {
  hierarchy: Hierarchy;
  /** Las que salen de una unidad y las que entran en ella (`Afectados` del escenario). */
  salidasDe: (p: Miembro) => Miembro[];
  entradasDe: (p: Miembro) => Miembro[];
  /** Las unidades virtuales vivas, con su rótulo ya en el idioma. */
  virtuales: ReadonlyArray<{ id: string; nivel: string; padre?: Miembro | null; nombre: string }>;
  /** El nombre de una unidad que entra en el peldaño desde otra (no viene en su lista). */
  nombreDe: (m: Miembro) => string | null;
}

/**
 * Las unidades de un peldaño con el escenario aplicado: las que sirve la cartografía bajo su padre
 * (`servidas`, de `/api/ubicaciones`), sin las que el escenario saca de él, más las que mete (con su
 * nombre) y las virtuales vivas que cuelgan de él. Bajo una unidad virtual (que la BD no conoce), sus
 * hijas son las de la jerarquía efectiva. Ordenadas por nombre. Pura.
 */
export function opcionesDePeldano(
  p: PeldanoAmbito,
  servidas: ReadonlyArray<{ clave: string; nombre: string }> | null,
  esc: EscenarioDePeldano,
  locale: Locale = "es",
): OpcionAmbito[] {
  const out = new Map<string, string>();
  const padre = p.padre;
  if (padre && esVirtual(codigoOficial(padre.codigo).trim())) {
    for (const c of esc.hierarchy.childrenOf(padre.codigo, padre.nivel)) {
      const nombre = esc.nombreDe({ nivel: p.nivel, codigo: c });
      if (nombre) out.set(codigoOficial(c).trim(), nombre);
    }
  } else {
    const salen = new Set(
      padre ? esc.salidasDe(padre).filter((m) => m.nivel === p.nivel).map((m) => codigoOficial(m.codigo).trim()) : [],
    );
    for (const u of servidas ?? []) if (!salen.has(u.clave)) out.set(u.clave, u.nombre);
    for (const m of padre ? esc.entradasDe(padre) : []) {
      const c = codigoOficial(m.codigo).trim();
      if (m.nivel !== p.nivel || out.has(c) || esVirtual(c)) continue;
      const nombre = esc.nombreDe(m);
      if (nombre) out.set(c, nombre);
    }
  }
  for (const v of esc.virtuales) {
    if (v.nivel !== p.nivel) continue;
    const suPadre = v.padre ? codigoOficial(v.padre.codigo).trim() : null;
    if (padre && suPadre !== codigoOficial(padre.codigo).trim()) continue;
    out.set(virtualCode(v.id), v.nombre);
  }
  return [...out]
    .map(([codigo, nombre]) => ({ codigo, nombre }))
    .sort((a, b) => compararTexto(a.nombre, b.nombre, locale));
}

/** Los peldaños con su rótulo y sus unidades (`opcionesDe`, ya con el escenario). Pura. */
export function pasosAmbito(
  hierarchy: Hierarchy,
  peldanos: readonly PeldanoAmbito[],
  opcionesDe: (p: PeldanoAmbito, i: number) => { opciones: OpcionAmbito[]; cargando: boolean },
  locale: Locale = "es",
): PasoAmbito[] {
  return peldanos.map((p, i) => ({
    ...p,
    etiqueta: etiquetaDeNivel(hierarchy, p.nivel, "sing", locale),
    ...opcionesDe(p, i),
  }));
}

/** Un grupo de ubicaciones con las que comparar, por nivel (UI-59). */
export interface GrupoComparable {
  nivel: string;
  /** El rótulo plural de su nivel. */
  etiqueta: string;
  opciones: OpcionAmbito[];
}

/**
 * Con qué otras ubicaciones se puede comparar la vista (el eje «otra ubicación», UI-59): las mismas que
 * ofrece la ficha «Ámbito» en cada peldaño (cualquier nivel, cualquier país) y, si el nivel de la vista
 * no es uno de ellos, sus propias unidades (las provincias de España mirándolas todas). Solo las de un
 * nivel con otro por debajo: la comparación enseña la otra ubicación por dentro. Pura.
 */
export function gruposComparables(
  hierarchy: Hierarchy,
  pasos: readonly PasoAmbito[],
  vista: { nivel: string; unidades: readonly OpcionAmbito[] },
  locale: Locale = "es",
): GrupoComparable[] {
  const conHijas = (n: string) => hierarchy.childLevels(n).length > 0;
  const grupos: GrupoComparable[] = pasos
    .filter((p) => p.opciones.length > 0 && conHijas(p.nivel))
    .map((p) => ({ nivel: p.nivel, etiqueta: etiquetaDeNivel(hierarchy, p.nivel, "plur", locale), opciones: p.opciones }));
  if (!pasos.some((p) => p.nivel === vista.nivel) && vista.unidades.length > 0 && conHijas(vista.nivel)) {
    grupos.push({
      nivel: vista.nivel,
      etiqueta: etiquetaDeNivel(hierarchy, vista.nivel, "plur", locale),
      opciones: [...vista.unidades].sort((a, b) => compararTexto(a.nombre, b.nombre, locale)),
    });
  }
  return grupos;
}

/** Desde dónde se listan las unidades de un peldaño: bajo `ambito` (`null` = el mundo). */
export interface AmbitoDeOpciones {
  ambito: Miembro | null;
  /** Más allá de su padre (heredado): sus unidades van primero (`opcionesConSuPadre`). */
  ampliado: boolean;
}

/**
 * Desde dónde se listan las unidades de cada peldaño. Bajo su padre si lo eligió quien mira, o si no
 * tiene (el mundo). Con el padre heredado (`padreHeredado`: lo da el sitio en el que se está), el
 * peldaño no se queda en él: un nivel del país o de encima (los países, las subregiones) se lista
 * entero, el del mundo; uno de debajo, en todo su país (el peldaño del país del camino: las provincias
 * de España, los departamentos de Francia), que acota la lista a lo que tiene sentido elegir sin
 * cambiar de país. Si su país es el propio padre, nada cambia. Sin nombrar ningún nivel: por su
 * profundidad declarada (`profundidadDelNivel`). Pura.
 */
export function ambitosDeLasOpciones(peldanos: readonly PeldanoAmbito[], hierarchy: Hierarchy): AmbitoDeOpciones[] {
  const delPais = peldanos.find((p) => p.valor !== null && profundidadDelNivel(p.nivel, hierarchy) === PROFUNDIDAD_PAIS);
  const pais: Miembro | null = delPais?.valor ? { nivel: delPais.nivel, codigo: delPais.valor } : null;
  return peldanos.map((p) => {
    if (!p.padre || !p.padreHeredado) return { ambito: p.padre, ampliado: false };
    const prof = profundidadDelNivel(p.nivel, hierarchy);
    if (prof === null) return { ambito: p.padre, ampliado: false };
    if (prof <= PROFUNDIDAD_PAIS) return { ambito: null, ampliado: true };
    if (!pais || clave(pais) === clave(p.padre)) return { ambito: p.padre, ampliado: false };
    return { ambito: pais, ampliado: true };
  });
}

/**
 * Las unidades de un peldaño de lista ampliada (`ambitosDeLasOpciones`): primero las de su padre, con el
 * escenario aplicado como siempre (`opcionesDePeldano`), y después las demás que sirve la cartografía
 * (sin repetir ninguna), cada grupo por nombre. `delPadre`: cuántas son las de su padre. Pura.
 */
export function opcionesConSuPadre(
  p: PeldanoAmbito,
  servidas: ReadonlyArray<{ clave: string; nombre: string; padre?: string | null }>,
  esc: EscenarioDePeldano,
  locale: Locale = "es",
): { opciones: OpcionAmbito[]; delPadre: number } {
  const suPadre = p.padre ? codigoOficial(p.padre.codigo).trim() : null;
  const deEl = servidas.filter((u) => (u.padre ?? null) === suPadre);
  const primero = opcionesDePeldano(p, deEl, esc, locale);
  const ya = new Set(primero.map((o) => o.codigo));
  const resto = servidas
    .filter((u) => (u.padre ?? null) !== suPadre && !ya.has(u.clave))
    .map((u) => ({ codigo: u.clave, nombre: u.nombre }))
    .sort((a, b) => compararTexto(a.nombre, b.nombre, locale));
  return { opciones: [...primero, ...resto], delPadre: primero.length };
}

/**
 * El peldaño de las unidades del NIVEL DE LA VISTA cuando ese nivel no es un peldaño (las provincias de
 * toda España: tras «Comunidad autónoma» sin elegir no se baja): bajo la unidad elegida más honda (el
 * país), sin valor. `null` si el nivel de la vista ya es un peldaño. Lo que lista es lo que la vista
 * mira entero, sin depender de cómo se dibuje (una comparación colapsa las provincias en sus
 * comunidades: sus filas ya no son las provincias). Pura.
 */
export function peldanoDeLaVista(peldanos: readonly PeldanoAmbito[], nivel: string): PeldanoAmbito | null {
  if (peldanos.some((p) => p.nivel === nivel)) return null;
  const hondo = [...peldanos].reverse().find((p) => p.valor !== null);
  return { nivel, padre: hondo?.valor ? { nivel: hondo.nivel, codigo: hondo.valor } : null, valor: null };
}

/**
 * ¿Se ENTRA en una unidad al elegirla, por lo que `/api/ubicaciones` dice de ella? Si la cartografía le
 * sirve algún nivel con unidades por debajo (Gibraltar o Guam no tienen ninguno: se seleccionan, como
 * el «ver …» del Inspector, que no se ofrece) y, en una vista con fecha, si esos niveles valen ese año
 * (`nivelesValenEnLaVista`, C12b). Sin respuesta, no. Pura.
 */
export function entraEnLaUnidad(
  respuesta: Pick<RespuestaUbicaciones, "niveles" | "cartografia"> | null | undefined,
  fechada: boolean,
): boolean {
  if (!respuesta) return false;
  const conUnidades = (respuesta.niveles ?? []).some((n) => n.nUnidades !== 0);
  return conUnidades && nivelesValenEnLaVista(respuesta, fechada) === true;
}
