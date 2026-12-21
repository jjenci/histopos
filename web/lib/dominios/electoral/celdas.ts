/**
 * EL RESULTADO ELECTORAL DESDE LAS CELDAS de `/api/datos` (generalización, fase 5, P6a1). Dos piezas,
 * puras (sin red ni React), para que el punto único pueda dejar `/api/results` (P6a2):
 *
 *   · QUÉ PEDIR (`peticionDelResultado`): el resultado de una elección (jurisdicción, vuelta y tier) en
 *     un nivel y un ámbito, en la fecha de la elección, en UNA petición: los votos y los escaños
 *     abiertos por partido, la magnitud y la participación por sus componentes (`MEDIDA`, el único
 *     sitio del módulo con los códigos de las medidas del catálogo).
 *   · EL ADAPTADOR (`filasDeCeldas`): de la respuesta a las filas con su bloque electoral
 *     (`BloqueElectoral`) IDÉNTICAS a las que hoy arma el cliente desde `/api/results` (`groupResultRows`
 *     y, en las comunidades con `completar`, `agregarBloqueElectoral`): mismas claves, tipos, orden de
 *     partidos, siglas y colores y los mismos `null`. Los porcentajes se recalculan desde sus
 *     componentes (votantes/censo, votos/válidos), nunca dividiendo entre 100 el servido.
 *
 * La identidad de cada fila (su id, su clave, su nombre, su código para mostrar) no es del resultado:
 * la pone quien llama (la fila de la ubicación que ya tiene), y el adaptador le añade el bloque.
 * Lo de cada partido (sigla, nombre, color) llega en la misma respuesta (`RespuestaDatos.valoresEje`).
 */
import {
  ubicacionDeFila,
  urlDatos,
  type MedidaPedida,
  type PeticionDatos,
  type RespuestaDatos,
  type TokenUbicacion,
} from "@/lib/core/datos";
import type { BBox } from "@/lib/core/bbox";
import type { UbicacionFila } from "@/lib/core/fila";
import type { Procedencia } from "@/lib/core/procedencia";
import { tiempoDeInstante } from "@/lib/core/tiempo";
import type { Participacion, VotosPartido } from "@/lib/types";
import { EJE } from "./servidor/periodos";
import { conBloqueElectoral, type BloqueElectoral } from "./tipos";

/**
 * LAS MEDIDAS DEL CATÁLOGO del módulo (migración 180), por su papel: el único sitio con sus códigos.
 * Las lee también el proveedor del servidor (`servidor/proveedor.ts`).
 */
export const MEDIDA = {
  votos: "votos",
  escanos: "escanos",
  escanosEnJuego: "escanos_en_juego",
  censo: "censo_electoral",
  votantes: "votantes",
  validos: "votos_validos",
  blancos: "votos_blancos",
  nulos: "votos_nulos",
  participacion: "participacion",
  pctVotos: "pct_votos",
} as const;

type Papel = keyof typeof MEDIDA;

/** Las medidas que forman el bloque (los porcentajes no: se recalculan desde sus componentes). */
const DEL_BLOQUE = ["votos", "escanos", "escanosEnJuego", "censo", "votantes", "validos", "blancos", "nulos"] as const satisfies readonly Papel[];
/** Las que se abren por partido. */
const POR_PARTIDO: ReadonlySet<Papel> = new Set<Papel>(["votos", "escanos"]);

/** Qué resultado: el de una elección (sus ejes; sin ellos, los del servidor) en un nivel y un ámbito. */
export interface PreguntaResultado {
  /** La jurisdicción de la elección (`ES-CD`). Sin ella, la única de su fecha. */
  jurisdiccion?: string;
  vuelta?: number;
  tier?: number;
  /** La fecha de la elección (`AAAA-MM-DD`): su periodo. */
  fecha: string;
  /** El nivel del dato (`nivelDato` de `/api/ubicaciones`). */
  nivel: string;
  ambito: TokenUbicacion;
  cartografia: string;
  /** Reconstruir de abajo arriba lo que no tiene dato propio (las comunidades desde sus provincias). */
  completar?: boolean;
  /** Solo las unidades del nivel cuyo contorno toca este encuadre (las secciones de la pantalla, P6a4). */
  bbox?: BBox;
  /**
   * Sin las medidas de la participación (censo, votantes, válidos, blancos, nulos): el resultado por
   * circunscripciones de hoy no la trae (P9; ver `circunscripciones.ts`).
   */
  sinParticipacion?: boolean;
}

/** Las del reparto: sin las de la participación (`PreguntaResultado.sinParticipacion`). */
const DEL_REPARTO = ["votos", "escanos", "escanosEnJuego"] as const satisfies readonly Papel[];

/** Las medidas que forman el resultado de una elección, con sus ejes fijados (los que se den). */
export function medidasDelResultado(x: Pick<PreguntaResultado, "jurisdiccion" | "vuelta" | "tier" | "sinParticipacion">): MedidaPedida[] {
  const dims: Record<string, string> = {};
  if (x.jurisdiccion !== undefined) dims[EJE.jurisdiccion] = x.jurisdiccion;
  if (x.vuelta !== undefined) dims[EJE.vuelta] = String(x.vuelta);
  if (x.tier !== undefined) dims[EJE.tier] = String(x.tier);
  const conDims = Object.keys(dims).length > 0;
  return (x.sinParticipacion ? DEL_REPARTO : DEL_BLOQUE).map((papel) => ({
    indicador: MEDIDA[papel],
    ...(conDims ? { dimensiones: { ...dims } } : {}),
    ...(POR_PARTIDO.has(papel) ? { desglose: [EJE.partido] } : {}),
  }));
}

/** La petición del resultado de una elección en un nivel: UNA, con todas sus medidas. */
export function peticionDelResultado(p: PreguntaResultado): PeticionDatos {
  const tiempo = tiempoDeInstante(p.fecha);
  if (!tiempo) throw new Error(`fecha de elección no válida: ${p.fecha}`);
  return {
    medidas: medidasDelResultado(p),
    ambito: p.ambito,
    cartografia: p.cartografia,
    nivel: p.nivel,
    eje: { tipo: "corte", tiempo },
    ...(p.completar ? { completar: true } : {}),
    ...(p.bbox ? { bbox: p.bbox } : {}),
  };
}

/** Su URL canónica (la clave de caché que compartirá quien la pida). */
export function urlDelResultado(p: PreguntaResultado): string {
  return urlDatos(peticionDelResultado(p));
}

// ─── El adaptador ────────────────────────────────────────────────────────────

/** Lo leído de una entidad, por papel. */
interface Leido {
  votos: Map<string, number>;
  escanos: Map<string, number>;
  censo?: number;
  votantes?: number;
  validos?: number;
  blancos?: number;
  nulos?: number;
  escanosEnJuego?: number;
  /** La de las cifras de participación si es reconstruida (una comunidad desde sus provincias). */
  procedencia?: Procedencia;
}

export interface OpcionesCeldas {
  /**
   * Los votos de la elección no se suman entre circunscripciones (voto limitado:
   * `capacidadesEleccion(e).votosAditivos === false`): cada fila lleva `votos_no_aditivos`, como hoy.
   */
  votosNoAditivos?: boolean;
}

const PAPEL_DE: ReadonlyMap<string, Papel> = new Map(Object.entries(MEDIDA).map(([papel, codigo]) => [codigo, papel as Papel]));

/** Lo que trae la respuesta de cada entidad, por papel. Ignora las medidas que no son del bloque. */
function leer(r: RespuestaDatos): Map<number, Leido> {
  const papeles = r.medidas.map((m) => PAPEL_DE.get(m.indicador) ?? null);
  const out = new Map<number, Leido>();
  const { s, v, o } = r.filas;
  for (let i = 0; i < s.length; i++) {
    const se = r.series[s[i]!]!;
    const papel = papeles[se.medida];
    if (!papel) continue;
    const entidad = r.ubicaciones[ubicacionDeFila(r.filas, i)]!.entidad;
    let x = out.get(entidad);
    if (!x) out.set(entidad, (x = { votos: new Map(), escanos: new Map() }));
    const valor = v[i]!;
    if (papel === "votos" || papel === "escanos") {
      const partido = se.dimensiones?.[EJE.partido];
      if (partido !== undefined) x[papel].set(partido, valor);
    } else if (papel !== "participacion" && papel !== "pctVotos") {
      x[papel] = valor;
      const pr = o?.[i];
      if (papel === "censo" && pr && pr.tipo !== "observado") x.procedencia = pr;
    }
  }
  return out;
}

/** El id del partido (numérico; si no lo es, como texto): el último desempate. */
const porId = (a: string, b: string) => Number(a) - Number(b) || (a < b ? -1 : a > b ? 1 : 0);

/** FNV-1a de 32 bits (sin signo) de un texto, por unidades UTF-16. */
export function fnv1a32(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * DESEMPATE PROVISIONAL entre partidos con los mismos votos en UNA unidad (fase 5, P6a2; qué se pinta
 * en un empate lo decide el dueño, decisión 25): ascendente por `fnv1a32("<entidad>|<partido>")`, el id
 * de la entidad de la unidad (`ubicaciones[].entidad` de `/api/datos`, el mismo se pida la unidad como
 * se pida: toda España, su provincia, por padres) y el id del partido; si el hash empata, el id del
 * partido. Determinista, sin favorito fijo (el orden de dos partidos cambia de una unidad a otra) y
 * para todas las posiciones empatadas, no solo la cabeza.
 */
export function ordenDeEmpate(entidad: number, a: string, b: string): number {
  return fnv1a32(`${entidad}|${a}`) - fnv1a32(`${entidad}|${b}`) || porId(a, b);
}

/**
 * El bloque de una entidad. Una ubicación con dato propio, como `groupResultRows` (porcentaje sobre
 * los válidos, o sobre los votos a candidaturas sin participación, redondeado a 6 decimales); una
 * reconstruida desde abajo, como `agregarBloqueElectoral` en modo suma (porcentaje sin redondear sobre
 * los válidos agregados, o sobre la suma de votos si quedan por debajo; la magnitud, la suma; su
 * procedencia, la reconstruida).
 */
function bloqueDe(entidad: number, x: Leido, r: RespuestaDatos, o: OpcionesCeldas): BloqueElectoral {
  const agregado = x.procedencia !== undefined;
  const meta = r.valoresEje?.[EJE.partido] ?? {};
  const partidos: (VotosPartido & { id: string })[] = [];
  for (const [id, votos] of [...x.votos].sort(([a], [b]) => porId(a, b))) {
    const m = meta[id];
    // Hoy, un partido sin sigla o sin color no entra en el bloque (`groupResultRows`).
    if (!m?.etiqueta || !m.color) continue;
    partidos.push({ id, sigla: m.etiqueta, color: m.color, votos, pct: 0, escanos: x.escanos.get(id) ?? 0 });
  }
  partidos.sort((a, b) => b.votos - a.votos || ordenDeEmpate(entidad, a.id, b.id));
  const participacion: Participacion | null = x.censo
    ? {
        censo: x.censo,
        votantes: x.votantes ?? 0,
        validos: x.validos ?? 0,
        blancos: x.blancos ?? 0,
        nulos: x.nulos ?? 0,
        pct: (x.votantes ?? 0) / x.censo,
      }
    : null;
  const sumaVotos = partidos.reduce((t, p) => t + p.votos, 0);
  const base = agregado
    ? participacion ? (participacion.validos < sumaVotos ? sumaVotos : participacion.validos) : 0
    : participacion ? participacion.validos : sumaVotos;
  const limpios: VotosPartido[] = partidos.map(({ id: _id, ...p }) => {
    void _id;
    if (base > 0) p.pct = agregado ? p.votos / base : Math.round((p.votos / base) * 1e6) / 1e6;
    return p;
  });
  const primero = limpios[0];
  return {
    ganador: primero ? { ...primero } : null,
    partidos: limpios,
    participacion,
    ...(agregado ? { escanos_circunscripcion: x.escanosEnJuego ?? 0 } : x.escanosEnJuego !== undefined ? { escanos_circunscripcion: x.escanosEnJuego } : {}),
    ...(agregado ? { procedencia: x.procedencia! } : {}),
    ...(o.votosNoAditivos ? { votos_no_aditivos: true as const } : {}),
  };
}

/** El bloque de una ubicación sin ninguna cifra (hoy: sin partidos ni participación). */
function bloqueVacio(o: OpcionesCeldas): BloqueElectoral {
  return { ganador: null, partidos: [], participacion: null, ...(o.votosNoAditivos ? { votos_no_aditivos: true as const } : {}) };
}

/** El bloque electoral de cada entidad con alguna cifra en la respuesta. */
export function bloquesDeCeldas(r: RespuestaDatos, o: OpcionesCeldas = {}): Map<number, BloqueElectoral> {
  const out = new Map<number, BloqueElectoral>();
  for (const [entidad, x] of leer(r)) out.set(entidad, bloqueDe(entidad, x, r, o));
  return out;
}

/**
 * LAS FILAS DEL RESULTADO: cada fila de `identidades` (en su orden) con el bloque de su entidad
 * (`entidad_id`) o, sin cifras, el bloque vacío de hoy. Pura: la misma entrada da filas iguales (objetos
 * nuevos en cada llamada; quien la llame en un render, que la memorice por la respuesta).
 */
export function filasDeCeldas<T extends UbicacionFila>(
  r: RespuestaDatos,
  identidades: readonly T[],
  o: OpcionesCeldas = {},
): T[] {
  const bloques = bloquesDeCeldas(r, o);
  return identidades.map((f) => conBloqueElectoral(f, (f.entidad_id != null ? bloques.get(f.entidad_id) : undefined) ?? bloqueVacio(o)));
}

/**
 * LA IDENTIDAD DE LAS UNIDADES QUE SOLO NOMBRA LA RESPUESTA (fase 5, P6a4): las de un nivel sin contorno
 * ni `/api/ubicaciones` (las mesas de una sección; desde P9, las circunscripciones de una elección), que
 * `/api/datos` sirve todas, con dato o sin él. Cada una por su código, como las servía `/api/results`
 * (clave, el código; nombre, el que sirve la respuesta o, sin él —las mesas—, el código; en el orden del
 * código), y con su entidad para casar sus celdas. Pura.
 */
export function identidadesDeLaRespuesta(r: RespuestaDatos, nivel: string): UbicacionFila[] {
  const out: UbicacionFila[] = [];
  for (const u of r.ubicaciones) {
    if (u.nivel !== nivel || !u.codigo) continue;
    out.push({ id: u.entidad, entidad_id: u.entidad, clave: u.codigo, nombre: u.nombre ?? u.codigo });
  }
  return out.sort((a, b) => (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : a.id - b.id));
}
