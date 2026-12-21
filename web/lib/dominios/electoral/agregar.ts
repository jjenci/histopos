/**
 * El BLOQUE electoral del agregado de unas filas (`BloqueElectoral`, `tipos.ts`): una comunidad desde
 * sus provincias, el país, un grupo, una fusión. Desde la fase 5 (P6a3) las cifras NO las suma el
 * módulo: las suma el agregador del núcleo (`agregarCifras`, `lib/core/agregado.ts`) con la regla de
 * cada medida del catálogo (migración 180), y aquí solo queda lo electoral:
 *  1. Qué cifras trae cada miembro: sus medidas (`MEDIDA`, `celdas.ts`) —votos y escaños por partido,
 *     censo, votantes, válidos, blancos, nulos y escaños en juego— y la regla de cada una (`REGLA`):
 *     todas se suman, salvo los votos de una jurisdicción de voto limitado (el Senado: cada elector
 *     vota a varios candidatos), `no_agregable`. La fila dice que es de voto limitado con
 *     `votos_no_aditivos` (lo pone quien la arma, desde las capacidades de la elección).
 *  2. RECOMPONER el bloque desde las cifras agregadas: las razones son medias ponderadas con su peso
 *     (`RAZON`: la participación, votantes con peso censo; el porcentaje de un partido, sus votos con
 *     peso los válidos) y se recomponen exactas de sus componentes (`mediaRecompuesta`); los partidos
 *     en orden (por votos; sin votos agregables, por escaños) y el ganador, el primero. La base de los
 *     porcentajes cae a la suma de votos a candidaturas si algún miembro trae votos sin participación o
 *     los válidos quedan por debajo de ella (no cubren lo mismo que el numerador).
 *  3. Los escaños en juego del agregado: la capacidad de sus miembros (una unidad territorial: una
 *     comunidad, la nación, una fusión) o, si es un conjunto superpuesto (un grupo:
 *     `OpcionesAgregado.conjunto`), los repartidos.
 * El RE-REPARTO (un grupo o una fusión como una sola circunscripción) ya no es del agregado: es una
 * operación del escenario sobre el agregado compuesto (fase 5, P7c: `operacionDistritoUnico`,
 * `rereparto.ts`), que recompone aquí (`rerepartirAgregado`) con las mismas cifras que el agregado.
 *
 * Solo agrega los miembros que traen el bloque (`resultadoDe`): sin ninguno no hay bloque, y el
 * agregado no lleva la ranura electoral (fase 5, P6d: el bloque se lee y se pone por `tipos.ts`).
 */
import { apportion, DEFAULT_METHOD } from "./motor/apportion";
import { agregarCifras, mediaRecompuesta, type OpcionesAgregado } from "@/lib/core/agregado";
import type { ApportionMethod } from "./motor/apportion";
import type { Fila } from "@/lib/core/fila";
import { NO_AGREGABLE, type IndicadorAgg } from "@/lib/core/metaDato";
import { combinarProcedencia } from "@/lib/core/procedencia";
import type { Participacion, VotosPartido } from "@/lib/types";
import { MEDIDA } from "./celdas";
import { BARRERA_POR_DEFECTO } from "./reglas";
import { conBloqueElectoral, ranuraElectoral, resultadoDe, type BloqueElectoral } from "./tipos";

type Medida = (typeof MEDIDA)[keyof typeof MEDIDA];

/** Una cifra del bloque: una medida y, si se abre por partido, la sigla. */
interface Cifra {
  medida: Medida;
  sigla?: string;
}

const SUMA: IndicadorAgg = Object.freeze({ modo: "suma" });

/**
 * La regla de agregación de cada medida que el bloque suma, como la declara el catálogo (migración
 * 180: `indicador.agregacion`). El cliente no recibe el catálogo de las medidas de un dominio (ni
 * `/api/datos` ni el registro de metadatos lo traen): esta es su copia, en el único sitio del módulo.
 */
const REGLA: Readonly<Partial<Record<Medida, IndicadorAgg>>> = {
  [MEDIDA.votos]: SUMA,
  [MEDIDA.escanos]: SUMA,
  [MEDIDA.escanosEnJuego]: SUMA,
  [MEDIDA.censo]: SUMA,
  [MEDIDA.votantes]: SUMA,
  [MEDIDA.validos]: SUMA,
  [MEDIDA.blancos]: SUMA,
  [MEDIDA.nulos]: SUMA,
};

/**
 * Las razones del bloque (catálogo: `media_ponderada` con su peso) y el numerador del que se
 * recomponen: la media ponderada por su denominador es Σnumerador/Σpeso.
 */
const RAZON = {
  participacion: { de: MEDIDA.votantes, peso: MEDIDA.censo },
  pctVotos: { de: MEDIDA.votos, peso: MEDIDA.validos },
} as const;

/**
 * Las cifras de una fila con su clave (una por medida y sigla: la misma `Cifra` para todos los
 * miembros, para que el agregador las junte por identidad).
 */
class Claves {
  private readonly simples = new Map<Medida, Cifra>();
  private readonly porSigla = new Map<Medida, Map<string, Cifra>>();
  de(medida: Medida, sigla?: string): Cifra {
    if (sigla === undefined) {
      let c = this.simples.get(medida);
      if (!c) this.simples.set(medida, (c = { medida }));
      return c;
    }
    let m = this.porSigla.get(medida);
    if (!m) this.porSigla.set(medida, (m = new Map()));
    let c = m.get(sigla);
    if (!c) m.set(sigla, (c = { medida, sigla }));
    return c;
  }
}

/** Lo que una fila con resultado aporta al agregado, por cifra. */
function cifrasDe(it: BloqueElectoral, k: Claves): Map<Cifra, number> {
  const m = new Map<Cifra, number>();
  const sumar = (c: Cifra, v: number) => m.set(c, (m.get(c) ?? 0) + v);
  for (const p of it.partidos) {
    sumar(k.de(MEDIDA.votos, p.sigla), p.votos);
    sumar(k.de(MEDIDA.escanos, p.sigla), p.escanos);
  }
  const pa = it.participacion;
  if (pa) {
    m.set(k.de(MEDIDA.censo), pa.censo);
    m.set(k.de(MEDIDA.votantes), pa.votantes);
    m.set(k.de(MEDIDA.validos), pa.validos);
    m.set(k.de(MEDIDA.blancos), pa.blancos);
    m.set(k.de(MEDIDA.nulos), pa.nulos);
  }
  m.set(k.de(MEDIDA.escanosEnJuego), it.escanos_circunscripcion ?? 0);
  return m;
}

/** Las cifras agregadas de unos miembros, y lo que se deriva de ellas para recomponer el bloque. */
interface Compuesto {
  items: BloqueElectoral[];
  votoLimitado: boolean;
  colores: Map<string, string>;
  /** Las siglas en el orden en que aparecen. */
  siglas: string[];
  cifra: (medida: Medida, sigla?: string) => number | undefined;
  votosDe: (s: string) => number;
  hayParticipacion: boolean;
  censo: number;
  votantes: number;
  validos: number;
  capacidad: number;
  sumaVotos: number;
  baseVotos: number;
}

/** Las cifras del agregado de `miembros` (sumadas por el núcleo); `null` si ninguno trae resultado electoral. */
function componer(miembros: readonly Fila[]): Compuesto | null {
  const items = miembros.map(resultadoDe).filter((b): b is BloqueElectoral => b !== null);
  if (items.length === 0) return null;

  // Voto limitado: los votos (y su porcentaje) de esa jurisdicción no se agregan.
  const votoLimitado = items.some((it) => it.votos_no_aditivos);
  const k = new Claves();
  const cifras = agregarCifras(
    items.map((it) => cifrasDe(it, k)),
    (c) => (votoLimitado && c.medida === MEDIDA.votos ? NO_AGREGABLE : (REGLA[c.medida] ?? NO_AGREGABLE)),
  );
  const cifra = (medida: Medida, sigla?: string) => cifras.get(k.de(medida, sigla));

  // Los partidos (sigla y color) en el orden en que aparecen; de color, el primero que haya.
  const colores = new Map<string, string>();
  for (const it of items) {
    for (const p of it.partidos) {
      const c = colores.get(p.sigla);
      if (c === undefined || (!c && p.color)) colores.set(p.sigla, p.color);
    }
  }
  const siglas = [...colores.keys()];
  const votosDe = (s: string) => cifra(MEDIDA.votos, s) ?? 0;

  const hayParticipacion = cifra(RAZON.participacion.peso) !== undefined;
  const censo = cifra(MEDIDA.censo) ?? 0;
  const votantes = cifra(MEDIDA.votantes) ?? 0;
  const validos = cifra(MEDIDA.validos) ?? 0;
  const capacidad = cifra(MEDIDA.escanosEnJuego) ?? 0;

  // Base de los porcentajes (el peso de `pct_votos`): los válidos agregados salvo que algún miembro
  // traiga votos SIN participación (entonces los válidos solo cubren a una parte de los miembros y los
  // votos se han sumado de todos: cuotas por encima del 100 %) o que queden por debajo de la suma de
  // votos a candidaturas; entonces, esa suma, que cubre lo mismo que el numerador.
  const votosSinParticipacion = items.some((it) => !it.participacion && it.partidos.some((p) => p.votos > 0));
  const sumaVotos = siglas.reduce((t, s) => t + votosDe(s), 0);
  const baseParcial = hayParticipacion && (votosSinParticipacion || validos < sumaVotos);
  const baseVotos = baseParcial ? sumaVotos : validos;
  return { items, votoLimitado, colores, siglas, cifra, votosDe, hayParticipacion, censo, votantes, validos, capacidad, sumaVotos, baseVotos };
}

/**
 * Los partidos del agregado, en orden: por votos o, sin votos que sumar (voto limitado), sin votos ni
 * porcentaje y por escaños (el ganador es el de más escaños). Los escaños, los sumados o, con
 * `reReparto`, los re-repartidos.
 */
function partidosDe(c: Compuesto, reReparto: Record<string, number> | null): VotosPartido[] {
  return c.votoLimitado
    ? c.siglas
        .map((s) => ({ sigla: s, color: c.colores.get(s)!, votos: 0, pct: 0, escanos: c.cifra(MEDIDA.escanos, s) ?? 0 }))
        .sort((a, b) => b.escanos - a.escanos || a.sigla.localeCompare(b.sigla))
    : c.siglas
        .map((s) => ({
          sigla: s,
          color: c.colores.get(s)!,
          votos: c.votosDe(s),
          pct: mediaRecompuesta(c.votosDe(s), c.baseVotos),
          escanos: reReparto ? (reReparto[s] ?? 0) : (c.cifra(MEDIDA.escanos, s) ?? 0),
        }))
        .sort((a, b) => b.votos - a.votos);
}

/** El bloque electoral del agregado de `miembros`; `null` si ninguno trae resultado electoral. */
export function agregarBloqueElectoral(miembros: readonly Fila[], opts: OpcionesAgregado): BloqueElectoral | null {
  const c = componer(miembros);
  if (!c) return null;
  const { items, votoLimitado, cifra, hayParticipacion, censo, votantes, validos, capacidad } = c;
  const partidos = partidosDe(c, null);
  const asignados = partidos.reduce((s, p) => s + p.escanos, 0);

  const participacion: Participacion | null = hayParticipacion
    ? {
        censo,
        votantes,
        validos,
        blancos: cifra(MEDIDA.blancos) ?? 0,
        nulos: cifra(MEDIDA.nulos) ?? 0,
        pct: mediaRecompuesta(cifra(RAZON.participacion.de) ?? 0, censo),
      }
    : null;

  return {
    ganador: partidos[0] ?? null,
    partidos,
    participacion,
    // Un conjunto superpuesto (un grupo) cuenta los escaños repartidos; una unidad, su capacidad.
    escanos_circunscripcion: opts.conjunto ? asignados : capacidad,
    ...(votoLimitado ? { votos_no_aditivos: true as const, votos_sin_sumar: true as const } : {}),
    // El resultado ELECTORAL del agregado también es reconstruido: no hay una observación propia de
    // esta unidad, es la suma de sus miembros (los que traen resultado, de cuantos existen).
    ...(opts.nivelMiembros !== undefined
      ? {
          procedencia: combinarProcedencia({
            nivelMiembros: opts.nivelMiembros,
            nHijos: items.length,
            nHijosTotal: opts.nMiembrosTotal ?? miembros.length,
          }),
        }
      : {}),
  };
}

/** `Dominio.agregar`: lo que el agregado de `miembros` lleva del dominio, su ranura con el bloque. */
export function agregarElectoral(miembros: readonly Fila[], opts: OpcionesAgregado): object | null {
  const b = agregarBloqueElectoral(miembros, opts);
  return b && ranuraElectoral(b);
}

/**
 * El agregado de `miembros` (el de `agregarBloqueElectoral`) con sus escaños RE-REPARTIDOS como un distrito
 * único: la capacidad total sobre los votos combinados, con la barrera sobre los válidos agregados (sin
 * participación en ningún miembro, sobre la suma de votos: si no, la barrera desaparecía), con la regla
 * `regla` (sin ella, D'Hondt y la barrera por defecto). Sustituye los escaños sumados y el ganador; en un
 * conjunto (`conjunto`: un grupo), los escaños en juego pasan a ser los repartidos. Sin votos agregables
 * (voto limitado) o sin resultado, el MISMO agregado. Lo aplica la operación del escenario
 * (`operacionDistritoUnico`, `rereparto.ts`).
 */
export function rerepartirAgregado<T extends Fila>(
  agregado: T,
  miembros: readonly Fila[],
  regla: { method?: ApportionMethod; umbralPct?: number },
  conjunto: boolean,
): T {
  const c = componer(miembros);
  const bloque = resultadoDe(agregado);
  if (!c || c.votoLimitado || !bloque) return agregado;
  const reReparto = apportion(
    Object.fromEntries(c.siglas.map((s) => [s, c.votosDe(s)])),
    c.capacidad,
    c.baseVotos > 0 ? c.baseVotos : c.sumaVotos,
    regla.method ?? DEFAULT_METHOD,
    regla.umbralPct ?? BARRERA_POR_DEFECTO,
  );
  const partidos = partidosDe(c, reReparto);
  return conBloqueElectoral(agregado, {
    ...bloque,
    ganador: partidos[0] ?? null,
    partidos,
    ...(conjunto ? { escanos_circunscripcion: partidos.reduce((s, p) => s + p.escanos, 0) } : {}),
  });
}
