/**
 * Qué topo corresponde a un año y a un país. Determinista y total: la misma entrada da
 * siempre el mismo tema, y cualquier entrada da alguno (nunca lanza).
 */
import { epocaDeAnio, type Epoca } from "./epocas";
import { regionDePais, type Region } from "./regiones";
import {
  ESTRATOS_POR_REGION,
  GORROS,
  HALLAZGOS,
  type ClaveEstratos,
  type Pieza,
} from "./catalogo";

export interface TemaTopo {
  epoca: Epoca;
  region: Region;
  /** `id` de `HALLAZGOS`. */
  hallazgo: string;
  /** `id` de `GORROS`, o sin gorro. */
  gorro: string | null;
  estratos: ClaveEstratos;
}

export interface EntradaTema {
  /** Año con signo (negativo = a. C.); `null` = hoy. */
  anio: number | null;
  /** ISO 3166-1 alpha-3 del país del ámbito; `null` = el mundo. */
  iso3: string | null;
}

/** El hallazgo que sale si no hay ninguno de la época (no debería pasar: hay uno genérico por época). */
export const HALLAZGO_RESERVA = "vasija-ondas";

/**
 * La mejor pieza para (época, región): las de la época cuya `regiones` incluye la región
 * ganan a las genéricas (sin `regiones`); una de otra región no vale. Empate: mayor
 * `prioridad`, luego el `id` alfabético, para que el resultado no dependa del orden del
 * catálogo.
 */
export function elegirPieza(piezas: readonly Pieza[], epoca: Epoca, region: Region): Pieza | null {
  const candidatas = piezas
    .filter((p) => p.epocas.includes(epoca))
    .filter((p) => !p.regiones || p.regiones.includes(region))
    .map((p) => ({ p, propia: p.regiones ? 1 : 0 }))
    .sort((a, b) => b.propia - a.propia || b.p.prioridad - a.p.prioridad || a.p.id.localeCompare(b.p.id));
  return candidatas[0]?.p ?? null;
}

export function elegirTema({ anio, iso3 }: EntradaTema): TemaTopo {
  const epoca = epocaDeAnio(anio);
  const region = regionDePais(iso3);
  return {
    epoca,
    region,
    hallazgo: elegirPieza(HALLAZGOS, epoca, region)?.id ?? HALLAZGO_RESERVA,
    gorro: elegirPieza(GORROS, epoca, region)?.id ?? null,
    estratos: ESTRATOS_POR_REGION[region],
  };
}

/** El topo de España hoy: el de las cabeceras sin store (Admin, Ingesta, Explorador) y el del favicon. */
export const TEMA_DEFECTO: TemaTopo = elegirTema({ anio: null, iso3: "ESP" });
