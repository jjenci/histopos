// ─────────────────────────────────────────────────────────────────────────────
// Pesos por PROXY, portados línea a línea de la ingesta.
//
// `pesosProxy` y `eligePeriodo` son `pesos_proxy` y `elige_periodo` de
// `datamaps-ingest/ingest/datamaps_ingest/hist_reparto.py` (migración 149): el valor
// de un origen (país actual) se reparte a sus destinos en proporción a otra serie que
// sí tiene dato por destino, en vez de por área. La app los usa para APROXIMAR en el
// escenario (`lib/core/aproximacion.ts`): una comunidad que se va de España se lleva
// la parte del PIB del FMI que le toca por su PIB regional de Eurostat.
//
// Es una COPIA deliberada de código (no de datos): las dos tienen que dar lo mismo
// al último decimal. Lo garantizan los casos dorados de
// `lib/__tests__/fixtures/reparto_proxy_casos.json`, que la ingesta recorre con la
// misma copia (`ingest/tests/fixtures/`). Dos detalles de Python que hay que imitar:
//
//   · `round` redondea al PAR en los empates exactos (0,0078125 → 0,007812); el
//     `toFixed` de JS, al alza. `redondeaComoPython`.
//   · `sum` de floats (3.12) es la suma compensada de Neumaier, no la ingenua.
//     `sumaComoPython`.
// ─────────────────────────────────────────────────────────────────────────────

/** Decimales de los pesos (`DECIMALES_PESO` de la ingesta). */
export const DECIMALES_PESO = 6;
/** Tolerancia de Σ peso_origen ≤ 1 (`TOLERANCIA_SUMA`). */
export const TOLERANCIA_SUMA = 1e-4;

export type IdUnidad = number | string;

/** El peso de área de un (origen, destino): lo que el proxy redistribuye. */
export interface PesoBase {
  origen: IdUnidad;
  destino: IdUnidad;
  pesoOrigen: number;
}

/** Lo que `pesos_proxy` escribe en `detalles` de cada peso proxy. */
export interface DetallePesoProxy {
  bloque: number | null;
  masa: number;
  masa_bloque: number;
  peso_area: number;
  anio_proxy: number | null;
}

export interface FilaPesoProxy {
  origen: IdUnidad;
  destino: IdUnidad;
  /** El peso nuevo (fracción del origen que va al destino). */
  pesoOrigen: number;
  detalles: DetallePesoProxy;
}

export interface ResultadoProxy {
  filas: FilaPesoProxy[];
  origenesConProxy: number;
  /** Menos de 2 destinos con masa, o masa total 0: se quedan por área. */
  origenesSinBloque: number;
  /** Orígenes con algún proxy < 0 (se quedan por área). */
  negativos: IdUnidad[];
  /** Orígenes cuya Σ superaba 1 + tolerancia y se truncaron: (origen, Σ). */
  corregidos: [IdUnidad, number][];
}

/** `round(x, decimales)` de Python: correcto sobre el valor exacto y al par en los empates. */
export function redondeaComoPython(x: number, decimales: number): number {
  if (!Number.isFinite(x) || Math.abs(x) >= 1e21) return x;
  // `toFixed` usa el valor EXACTO del double (con 100 cifras sale entero para cualquier
  // peso o masa de aquí), así que fuera de un empate exacto ya redondea bien.
  const exacto = Math.abs(x).toFixed(100);
  const [ent, frac] = exacto.split(".") as [string, string];
  const resto = frac.slice(decimales);
  if (!/^50*$/.test(resto)) return Number(x.toFixed(decimales));
  let n = BigInt(ent + frac.slice(0, decimales));
  if (n % BigInt(2) === BigInt(1)) n += BigInt(1);
  const cifras = n.toString().padStart(decimales + 1, "0");
  const txt = decimales > 0 ? `${cifras.slice(0, -decimales)}.${cifras.slice(-decimales)}` : cifras;
  return (x < 0 ? -1 : 1) * Number(txt);
}

/** `sum()` de Python 3.12 sobre floats: Neumaier (Kahan–Babuška mejorado). */
export function sumaComoPython(xs: Iterable<number>): number {
  let s = 0;
  let c = 0;
  for (const x of xs) {
    const t = s + x;
    if (Math.abs(s) >= Math.abs(x)) c += s - t + x;
    else c += x - t + s;
    s = t;
  }
  return c !== 0 && Number.isFinite(c) ? s + c : s;
}

/** `_trunca`: da lo mismo en los dos lenguajes (mismas operaciones IEEE). */
function trunca(x: number, decimales: number): number {
  const f = 10 ** decimales;
  return Math.floor(x * f) / f;
}

/** Orden de `sorted()` sobre los orígenes: numérico si son números. */
function compara(a: IdUnidad, b: IdUnidad): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  const x = String(a);
  const y = String(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

const par = (o: IdUnidad, d: IdUnidad) => `${typeof o}:${o}\u0000${typeof d}:${d}`;

/**
 * Pesos proxy de un año a partir de los de área y de la masa del proxy por destino.
 *
 * Por origen o: D = sus destinos por área, S = Σ peso_area; P = los de D con masa
 * conocida y ≥ 0, S_P = Σ_P peso_area. Para d en P: peso(o, d) = S_P × masa(o, d) / Σ_P masa.
 * El proxy decide cómo se reparte el BLOQUE que cubre; los destinos sin masa conservan
 * su peso de área (no salen aquí). Con |P| < 2 o Σ masa = 0, nada; un proxy negativo
 * invalida el origen entero.
 *
 * `masas`: masa de cada (origen, destino); ausente = desconocida.
 */
export function pesosProxy(
  pesosArea: Iterable<PesoBase>,
  masas: (origen: IdUnidad, destino: IdUnidad) => number | undefined,
  opts: { anioProxy?: number | null; decimales?: number; tolerancia?: number } = {},
): ResultadoProxy {
  const decimales = opts.decimales ?? DECIMALES_PESO;
  const tolerancia = opts.tolerancia ?? TOLERANCIA_SUMA;
  const anioProxy = opts.anioProxy ?? null;
  const r: ResultadoProxy = { filas: [], origenesConProxy: 0, origenesSinBloque: 0, negativos: [], corregidos: [] };
  const porOrigen = new Map<string, { origen: IdUnidad; lista: PesoBase[] }>();
  for (const p of pesosArea) {
    const k = `${typeof p.origen}:${p.origen}`;
    (porOrigen.get(k) ?? porOrigen.set(k, { origen: p.origen, lista: [] }).get(k)!).lista.push(p);
  }
  const grupos = [...porOrigen.values()].sort((a, b) => compara(a.origen, b.origen));
  for (const { origen: o, lista } of grupos) {
    const con: [PesoBase, number][] = [];
    for (const p of lista) {
      const m = masas(o, p.destino);
      if (m !== undefined) con.push([p, m]);
    }
    if (con.some(([, m]) => m < 0)) {
      r.negativos.push(o);
      continue;
    }
    const total = sumaComoPython(con.map(([, m]) => m));
    if (con.length < 2 || total <= 0) {
      r.origenesSinBloque += 1;
      continue;
    }
    const sO = sumaComoPython(lista.map((p) => p.pesoOrigen));
    const sP = sumaComoPython(con.map(([p]) => p.pesoOrigen));
    let nuevos = con.map(([p, m]): [PesoBase, number, number] => [p, m, redondeaComoPython((sP * m) / total, decimales)]);
    const suma = sumaComoPython(nuevos.map(([, , w]) => w)) + (sO - sP);
    if (suma > 1 + tolerancia) {
      r.corregidos.push([o, suma]);
      nuevos = con.map(([p, m]): [PesoBase, number, number] => [p, m, trunca((sP * m) / total, decimales)]);
    }
    r.origenesConProxy += 1;
    for (const [p, m, w] of nuevos) {
      r.filas.push({
        origen: o,
        destino: p.destino,
        pesoOrigen: Math.min(1, w),
        detalles: {
          bloque: sO > 0 ? redondeaComoPython(sP / sO, decimales) : null,
          masa: redondeaComoPython(m, 3),
          masa_bloque: redondeaComoPython(total, 3),
          peso_area: p.pesoOrigen,
          anio_proxy: anioProxy,
        },
      });
    }
  }
  return r;
}

/** `masas` desde una lista [origen, destino, masa] (la forma de la fixture). */
export function masasDe(lista: Iterable<readonly [IdUnidad, IdUnidad, number]>) {
  const m = new Map<string, number>();
  for (const [o, d, v] of lista) m.set(par(o, d), v);
  return (o: IdUnidad, d: IdUnidad) => m.get(par(o, d));
}

/** Regla de periodo del catálogo: `fijo:AAAA` o `cercano:N` (`parse_periodo`). */
export type ReglaPeriodo = readonly ["fijo" | "cercano", number];

/**
 * El año del proxy que se usa para `anio` (`null` = ninguno válido). `fijo:AAAA` usa
 * siempre AAAA si tiene dato; `cercano:N`, el mismo año o el más cercano a como mucho N
 * años, y en empate el ANTERIOR (lo que ya se sabía ese año).
 */
export function eligePeriodo(regla: ReglaPeriodo, aniosConDato: Iterable<number>, anio: number): number | null {
  const [tipo, n] = regla;
  const anios = [...aniosConDato];
  if (tipo === "fijo") return anios.includes(n) ? n : null;
  let mejor: number | null = null;
  for (const a of anios) {
    if (Math.abs(a - anio) > n) continue;
    if (
      mejor === null ||
      Math.abs(a - anio) < Math.abs(mejor - anio) ||
      (Math.abs(a - anio) === Math.abs(mejor - anio) && a < mejor)
    ) {
      mejor = a;
    }
  }
  return mejor;
}
