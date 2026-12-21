/**
 * EL RE-REPARTO COMO OPERACIÓN DEL ESCENARIO (generalización, fase 5, P7c): lo que el escenario le hace al
 * reparto de escaños cuando cambia el TERRITORIO, no el voto. Tres casos, todos del módulo:
 *
 *  1. Un GRUPO o una FUSIÓN «como un distrito único» (el conmutador Suma / Distrito único de la pestaña
 *     Grupos): el agregado de sus miembros reparte la capacidad combinada sobre el voto combinado con la
 *     regla del escenario. Es una operación sobre el agregado ya compuesto (`OperacionAgregado`,
 *     `operacionDistritoUnico`), que aplican sin saber qué es `selectGroupAggregate` y
 *     `fusionarUbicaciones`; el agregado (`agregar.ts`) ya no re-reparte.
 *  2. Las REASIGNACIONES (Treviño a Álava, un municipio a una provincia virtual): el núcleo compone la
 *     jerarquía efectiva y dice qué entra y sale de cada padre (`Afectados`); aquí se ajusta el bloque de
 *     una fila por esas piezas (`ajustarBloqueElectoral`, que el módulo registra en el núcleo como
 *     `Dominio.reasignacion`), se ajustan las circunscripciones (`ajustarCircunscripciones`) con la
 *     circunscripción virtual de 0 escaños de una provincia virtual (`circunscripcionesVirtuales`) y se
 *     re-reparten en «Real» las que cambian (`reapportionarAfectadas`, desde `simulacionAjustada`).
 *  3. El nivel de las circunscripciones no se da por sabido: lo pasa quien llama (hoy, el de la base de
 *     la raíz).
 *
 * Todo con las mismas cifras y el mismo orden que antes de P7c. Puro.
 */
import type { OperacionAgregado, PiezaMovida } from "@/lib/core/agregado";
import type { Fila } from "@/lib/core/fila";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { virtualCode } from "@/lib/core/ambito";
import { bajoLaRaiz, claveUnidad, marcaReasignacion, type Afectados } from "@/lib/core/reasignacion";
import type { CircunscripcionBase, Participacion, UbicacionVirtual, VotosPartido } from "@/lib/types";
import { rerepartirAgregado } from "./agregar";
import type { ApportionMethod } from "./motor/apportion";
import { conBloqueElectoral, esResultado, ranuraElectoral, resultadoDe, type BloqueElectoral } from "./tipos";

// ─── 1. Grupos y fusiones como un distrito único ─────────────────────────────

/**
 * La operación «distrito único» sobre el agregado de un grupo o de una fusión: re-reparte la capacidad
 * combinada de sus miembros sobre su voto combinado, con la regla del escenario (`method`, `umbralPct`; sin
 * ella, la de por defecto: `rerepartirAgregado`). Sustituye los escaños sumados; en un conjunto (un grupo),
 * los escaños en juego pasan a ser los repartidos. Sin votos que sumar (voto limitado) no re-reparte.
 */
export function operacionDistritoUnico(method?: ApportionMethod, umbralPct?: number): OperacionAgregado {
  return {
    sobreAgregado: (agregado, miembros, o) => rerepartirAgregado(agregado, miembros, { method, umbralPct }, o.conjunto),
  };
}

// ─── 2. Reasignaciones ───────────────────────────────────────────────────────

/**
 * El bloque electoral de `padre` corregido por las piezas que le entran (`+1`) y le salen (`−1`)
 * (`Dominio.reasignacion.ajustarBloque`; lo pide `ajustarPorReasignacion` del núcleo):
 * - votos y escaños por sigla, y participación (censo, votantes, válidos, blancos, nulos): delta, sin
 *   bajar de 0. `pct` por sigla se recompone sobre los válidos ajustados, con la misma salvaguarda que el
 *   agregado (si alguna pieza trae votos sin participación, o los válidos quedan por debajo de los votos,
 *   sobre la suma de votos);
 * - `escanos_circunscripcion` no se toca: la capacidad la fija la ley, no el territorio.
 * Solo si el padre o alguna pieza trae el bloque (una pieza sin él no aporta votos; un padre sin él parte
 * de cero). Sin bloque en ninguno, `null`: no se le fabrica uno vacío.
 */
export function ajustarBloqueElectoral(
  padre: Fila,
  movidos: readonly PiezaMovida[],
): object | null {
  // El bloque electoral del padre, si lo trae; y si alguien lo trae (el padre o una pieza).
  const bloquePadre = resultadoDe(padre);
  const conBloque = bloquePadre !== null || movidos.some(([it]) => esResultado(it));
  if (!conBloque) return null;

  // Partidos.
  const bySigla = new Map<string, VotosPartido>((bloquePadre?.partidos ?? []).map((p) => [p.sigla, { ...p }]));
  let votosSinParticipacion = false;
  for (const [pieza, k] of movidos) {
    const it = resultadoDe(pieza);
    if (!it) continue;
    for (const p of it.partidos) {
      const cur = bySigla.get(p.sigla) ?? { sigla: p.sigla, color: p.color, votos: 0, pct: 0, escanos: 0 };
      cur.votos += k * p.votos;
      cur.escanos += k * p.escanos;
      if (!cur.color && p.color) cur.color = p.color;
      bySigla.set(p.sigla, cur);
    }
    if (!it.participacion && it.partidos.some((p) => p.votos > 0)) votosSinParticipacion = true;
  }

  // Participación.
  let participacion: Participacion | null = bloquePadre?.participacion ?? null;
  if (participacion) {
    const acc = { ...participacion };
    for (const [pieza, k] of movidos) {
      const it = resultadoDe(pieza);
      if (!it || !it.participacion) continue;
      acc.censo += k * it.participacion.censo;
      acc.votantes += k * it.participacion.votantes;
      acc.validos += k * it.participacion.validos;
      acc.blancos += k * it.participacion.blancos;
      acc.nulos += k * it.participacion.nulos;
    }
    acc.censo = Math.max(0, acc.censo);
    acc.votantes = Math.max(0, acc.votantes);
    acc.validos = Math.max(0, acc.validos);
    acc.blancos = Math.max(0, acc.blancos);
    acc.nulos = Math.max(0, acc.nulos);
    acc.pct = acc.censo > 0 ? acc.votantes / acc.censo : 0;
    participacion = acc;
  }

  const crudos = [...bySigla.values()]
    .map((p) => ({ ...p, votos: Math.max(0, p.votos), escanos: Math.max(0, p.escanos) }))
    .filter((p) => p.votos > 0 || p.escanos > 0);
  const sumaVotos = crudos.reduce((t, p) => t + p.votos, 0);
  const baseParcial = !participacion || votosSinParticipacion || participacion.validos < sumaVotos;
  const baseVotos = baseParcial ? sumaVotos : participacion!.validos;
  const partidos = crudos
    .map((p) => ({ ...p, pct: baseVotos > 0 ? p.votos / baseVotos : 0 }))
    .sort((a, b) => b.votos - a.votos);

  // El bloque del padre (o, sin él, uno nuevo) con lo ajustado; lo demás (escaños en juego, procedencia), igual.
  return ranuraElectoral({ ...bloquePadre, partidos, ganador: partidos[0] ?? null, participacion });
}

/**
 * El mismo delta sobre las CIRCUNSCRIPCIONES de la base de la simulación, antes de simular: sus votos
 * vienen de la base, así que mover un municipio a otra circunscripción no cambiaría el reparto si no se
 * corrigiera aquí.
 *
 * Solo toca las circunscripciones de `afectados.porNivel.get(nivel)` (las reales y las virtuales que
 * `circunscripcionesVirtuales` haya inyectado). Cada una se corrige por sus entradas y salidas PROFUNDAS:
 * un municipio que cambia de provincia, una sección que cruza a un municipio de otra provincia (resta en
 * una y suma en la otra), un municipio que se va a una provincia VIRTUAL (sale de la real y entra en la
 * virtual, que empieza en cero). Lo que sale hacia una virtual que NO es circunscripción (colgada fuera de
 * la raíz: se ha ido a otro país) sale y no entra en ninguna: el país pierde esos votos, que es lo que dice
 * el escenario.
 *
 * `items`: el resultado de cada pieza movida por `claveUnidad` (`"nivel:codigo"`). Un movido sin item no se
 * aplica en NINGÚN lado (ni sale del origen ni entra en el destino): así la suma nacional se conserva
 * aunque falte un dato. `escanos` intacto (la capacidad es por ley). `nivel`: el de las circunscripciones.
 */
export function ajustarCircunscripciones(
  circ: CircunscripcionBase[],
  afectados: Afectados,
  items: ReadonlyMap<string, Fila>,
  nivel: string,
): CircunscripcionBase[] {
  const provs = afectados.porNivel.get(nivel);
  if (!provs || provs.size === 0 || items.size === 0) return circ;
  let cambiado = false;
  const out = circ.map((c) => {
    if (!provs.has(c.clave)) return c;
    const p = { nivel, codigo: c.clave };
    // Solo las piezas con resultado electoral mueven votos (una sin él no tiene qué mover).
    const movidos: Array<[BloqueElectoral, number]> = [];
    for (const h of afectados.salidasProfundasDe(p)) {
      const it = items.get(claveUnidad(h));
      const b = it ? resultadoDe(it) : null;
      if (b) movidos.push([b, -1]);
    }
    for (const h of afectados.entradasProfundasDe(p)) {
      const it = items.get(claveUnidad(h));
      const b = it ? resultadoDe(it) : null;
      if (b) movidos.push([b, 1]);
    }
    if (movidos.length === 0) return c;
    cambiado = true;
    const votos = { ...c.votos_por_partido };
    let validos = c.votos_validos;
    let censo = c.censo, votantes = c.votantes, blancos = c.blancos, nulos = c.nulos;
    for (const [it, k] of movidos) {
      for (const pa of it.partidos) {
        const v = (votos[pa.sigla] ?? 0) + k * pa.votos;
        if (v > 0) votos[pa.sigla] = v;
        else delete votos[pa.sigla];
      }
      validos += k * (it.participacion?.validos ?? it.partidos.reduce((s, pa) => s + pa.votos, 0));
      const pt = it.participacion;
      if (pt) {
        if (censo != null) censo += k * pt.censo;
        if (votantes != null) votantes += k * pt.votantes;
        if (blancos != null) blancos += k * pt.blancos;
        if (nulos != null) nulos += k * pt.nulos;
      }
    }
    const nn = (x: number | undefined) => (x == null ? undefined : Math.max(0, x));
    const res: CircunscripcionBase = { ...c, votos_por_partido: votos, votos_validos: Math.max(0, validos) };
    if (c.censo != null) res.censo = nn(censo);
    if (c.votantes != null) res.votantes = nn(votantes);
    if (c.blancos != null) res.blancos = nn(blancos);
    if (c.nulos != null) res.nulos = nn(nulos);
    return res;
  });
  return cambiado ? out : circ;
}

/**
 * La base con una circunscripción NUEVA por cada virtual viva del nivel de las circunscripciones (`nivel`)
 * colgada de la raíz: `{ clave: "VIR:x", escanos: 0, votos_validos: 0, votos_por_partido: {} }` (y censo,
 * votantes, blancos y nulos a 0 si la base los trae, para que el delta de `ajustarCircunscripciones` tenga
 * sobre qué sumar la participación de sus piezas). Va ANTES de `ajustarCircunscripciones`: sus municipios
 * dejan de votar en la de origen y pasan a votar aquí.
 *
 * Cero escaños porque la capacidad la fija la ley, y la ley no conoce esta circunscripción: la de origen
 * conserva los suyos y los re-reparte. Quien quiera dárselos lo hace en el panel Editar
 * (`edits.escanos["VIR:x"]`), que ya la encuentra en la base. Un reparto con 0 escaños da ceros.
 *
 * Una virtual que ya esté en la lista no se duplica. La MISMA lista si no hay ninguna.
 */
export function circunscripcionesVirtuales(
  circ: CircunscripcionBase[],
  virtualesVivas: readonly UbicacionVirtual[],
  hierarchy: Hierarchy,
  nivel: string,
  nombreDe: (v: UbicacionVirtual) => string = (v) => v.label,
): CircunscripcionBase[] {
  const provincias = virtualesVivas.filter((v) => v.nivel === nivel);
  if (provincias.length === 0) return circ;
  const bajo = bajoLaRaiz(provincias.map((v) => virtualCode(v.id)), nivel, hierarchy);
  const ya = new Set(circ.map((c) => c.clave));
  const conCampo = (k: "censo" | "votantes" | "blancos" | "nulos") => circ.some((c) => c[k] != null);
  const ceros: Partial<CircunscripcionBase> = {};
  for (const k of ["censo", "votantes", "blancos", "nulos"] as const) if (conCampo(k)) ceros[k] = 0;
  const nuevas: CircunscripcionBase[] = [];
  for (const v of provincias) {
    const codigo = virtualCode(v.id);
    if (!bajo.has(codigo) || ya.has(codigo)) continue;
    nuevas.push({ clave: codigo, nombre: nombreDe(v), escanos: 0, votos_validos: 0, votos_por_partido: {}, ...ceros });
  }
  return nuevas.length > 0 ? [...circ, ...nuevas] : circ;
}

/**
 * El reparto de los escaños de una circunscripción entre sus candidaturas: votos por sigla, escaños y votos
 * válidos → escaños por sigla (`repartidor`, `escenario.ts`).
 */
export type Repartidor = (
  votos: Record<string, number>,
  escanos: number,
  validos: number,
) => Record<string, number>;

/**
 * En «Real» la simulación es la identidad (escaños de la base), así que con la base ajustada hay que
 * re-repartir a mano. Solo las circunscripciones de `codigos`: las demás conservan el reparto oficial, y
 * como cada una reparte su `escanos` entero, la Σ del conjunto (350 en generales) se conserva. Vuelca
 * escaños, `pct` y participación exactamente como la simulación. `afectados`, si se pasa, rellena la marca
 * `reasignacion` con las entradas y salidas de cada circunscripción (de `nivel`).
 *
 * Una fila sin bloque electoral (una provincia virtual) sale con el que le da su circunscripción, como en
 * la simulación; sin circunscripción, tal cual.
 */
export function reapportionarAfectadas<T extends Fila>(
  items: T[],
  circ: CircunscripcionBase[],
  codigos: Set<string>,
  repartir: Repartidor,
  nivel: string,
  afectados?: Afectados,
): T[] {
  if (codigos.size === 0) return items;
  const circBy = new Map(circ.map((c) => [c.clave, c]));
  const colorBy = new Map<string, string>();
  for (const it of items) {
    const b = resultadoDe(it);
    if (!b) continue;
    for (const p of b.partidos) if (!colorBy.has(p.sigla)) colorBy.set(p.sigla, p.color);
  }
  let cambiado = false;
  const out = items.map((it): T => {
    if (!codigos.has(it.clave)) return it;
    const c = circBy.get(it.clave);
    if (!c) return it;
    cambiado = true;
    const real = resultadoDe(it)?.participacion ?? null;
    const votos = c.votos_por_partido;
    const validos = c.votos_validos;
    const reparto = repartir(votos, c.escanos, validos);
    const partidos: VotosPartido[] = Object.entries(votos)
      .map(([sigla, v]) => ({
        sigla,
        color: colorBy.get(sigla) ?? "#888",
        votos: Math.round(v),
        pct: validos > 0 ? v / validos : 0,
        escanos: reparto[sigla] ?? 0,
      }))
      .filter((p) => p.votos > 0 || p.escanos > 0)
      .sort((a, b) => b.votos - a.votos);
    const participacion =
      c.censo != null || c.votantes != null
        ? {
            censo: c.censo ?? real?.censo ?? 0,
            votantes: c.votantes ?? real?.votantes ?? 0,
            validos,
            blancos: c.blancos ?? real?.blancos ?? 0,
            nulos: c.nulos ?? real?.nulos ?? 0,
            pct: c.censo && c.censo > 0 ? (c.votantes ?? 0) / c.censo : (real?.pct ?? 0),
          }
        : real;
    const p = { nivel, codigo: it.clave };
    return {
      ...conBloqueElectoral(it, { ...resultadoDe(it), partidos, ganador: partidos[0] ?? null, participacion, escanos_circunscripcion: c.escanos }),
      reasignacion: afectados ? marcaReasignacion(afectados, p) : (it.reasignacion ?? { entradas: [], salidas: [] }),
    };
  });
  return cambiado ? out : items;
}
