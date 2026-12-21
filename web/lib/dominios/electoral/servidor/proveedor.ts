/**
 * EL PROVEEDOR ELECTORAL de `/api/datos` (generalización, fase 5, P2): votos, escaños, censo,
 * participación… de cualquier elección, en cualquier nivel con resultado, por la ruta general del dato.
 * Lo registra el módulo en `lib/dominios/servidor.ts` (`PROVEEDORES_DATOS`); con el dominio apagado sus
 * medidas son un 404 sin llegar aquí. Sin consumidores todavía (P6a los conecta).
 *
 *   · LAS MEDIDAS son las del catálogo con el `dominio` del módulo (migración 180): qué medidas hay, su
 *     regla de agregación, su peso, sus ejes y cuáles se abren son DATO. Lo único de aquí es de qué
 *     columna de las funciones de la BD sale cada una (`LECTURAS`); una medida del catálogo sin lectura
 *     no se sirve, y una lectura sin medida en el catálogo, tampoco.
 *   · LOS PERIODOS son las elecciones (`periodos.ts`); jurisdicción, vuelta y tier, ejes de la expresión
 *     (sin ellos: todas, la primera vuelta, el primer tier); partido y candidatura, ejes abiertos que se
 *     fijan (`dimensiones`) o se abren (`desglose`). El valor del eje `partido` es el id del partido
 *     canónico (lo que la app enseña hoy) y el de `candidatura`, el de la candidatura.
 *   · LA LECTURA, en lote: una llamada a `resultado_de` o `participacion_de` por elección y nivel con la
 *     lista de entidades (`sql.ts`). Las derivadas (participación y porcentaje de voto) son el cociente de
 *     su numerador entre su PESO del catálogo, en tanto por ciento (0–100, como los demás porcentajes
 *     del catálogo): el cociente exacto en cada unidad y, agregadas hacia arriba por el núcleo con ese
 *     peso, la media ponderada exacta.
 *   · HACIA ARRIBA (`completar`): el núcleo reconstruye desde los niveles donde `sirve(medida, nivel)`;
 *     aquí, los de las circunscripciones, los únicos cuyas sumas son el total de la elección (los votos
 *     del extranjero solo están en la circunscripción, no en sus municipios ni secciones).
 *   · LAS MESAS no están en ninguna cartografía: se piden con el ámbito de una sección
 *     (`entidadesFueraDeCartografia`); bajo otro ámbito, 400.
 *   · LAS CIRCUNSCRIPCIONES de cualquier elección (P9), en el nivel de la cartografía del módulo
 *     (`NIVEL_CIRCUNSCRIPCIONES`) bajo el país de la elección: las de la elección y el tier de la
 *     medida que tienen resultado en su vuelta, sin las que contienen a otra del mismo tier (ELL-61),
 *     cada una con su código (el de la elección) y su nombre (`leerCircunscripciones`). La vuelta y el
 *     tier son ejes de la medida (`dimensiones`), como cualquier otro: el núcleo no sabe de ellos.
 *   · Una jurisdicción que no existe es un 404; un eje que la medida no tiene o un valor mal formado, 400.
 */
import { contiene } from "@/lib/core/claveIndicador";
import { aIndicadorAgg, NO_AGREGABLE, type IndicadorAgg, type ReglaAgregacion } from "@/lib/core/metaDato";
import { memoria } from "@/lib/datos/memoria";
import { ErrorDatos } from "@/lib/datos/servir";
import type { ValorDeEje } from "@/lib/core/datos";
import type {
  CeldaProveedor,
  Disponible,
  LoteLectura,
  MedidaDeProveedor,
  PreguntaFueraDeCartografia,
  PreguntaPeriodos,
  ProveedorDatos,
  UnidadFueraDeCartografia,
} from "@/lib/datos/proveedores";
import { MEDIDA } from "../celdas";
import { manifiestoElectoral } from "../manifiesto";
import { EJE, NIVEL_CIRCUNSCRIPCIONES, disponibleDe, eleccionesDe, eleccionesDelPeriodo, type ExpresionElectoral } from "./periodos";
import { coloresPorPartido } from "./colores";
import {
  leerCatalogo,
  leerCircunscripciones,
  leerElecciones,
  leerJurisdicciones,
  leerMagnitud,
  entidadesDelNivel,
  leerMesasDe,
  leerParticipacion,
  leerPartidos,
  leerResultado,
  type CatalogoBd,
  type EleccionBd,
  type FilaParticipacion,
  type Lote,
  type MedidaBd,
  type ReglaBd,
} from "./sql";

type Textos = Record<string, string>;

/** De dónde sale cada medida: una columna de `resultado_de`, de `participacion_de`, la magnitud o un cociente. */
type Lectura =
  | { de: "resultado"; columna: "votos" | "escanos"; soloCircunscripcion?: true }
  | { de: "participacion"; columna: Exclude<keyof FilaParticipacion, "entidad"> }
  | { de: "magnitud"; soloCircunscripcion: true }
  /** `escala` · numerador / el peso de la medida en el catálogo (`peso_indicador`). */
  | { de: "cociente"; numerador: string; escala: number };

/** Las columnas de las medidas del catálogo (los códigos de la 180, de `MEDIDA`). */
export const LECTURAS: Readonly<Record<string, Lectura>> = {
  [MEDIDA.votos]: { de: "resultado", columna: "votos" },
  [MEDIDA.escanos]: { de: "resultado", columna: "escanos", soloCircunscripcion: true },
  [MEDIDA.escanosEnJuego]: { de: "magnitud", soloCircunscripcion: true },
  [MEDIDA.censo]: { de: "participacion", columna: "censo" },
  [MEDIDA.votantes]: { de: "participacion", columna: "votantes" },
  [MEDIDA.validos]: { de: "participacion", columna: "votos_validos" },
  [MEDIDA.blancos]: { de: "participacion", columna: "votos_blancos" },
  [MEDIDA.nulos]: { de: "participacion", columna: "votos_nulos" },
  [MEDIDA.participacion]: { de: "cociente", numerador: MEDIDA.votantes, escala: 100 },
  [MEDIDA.pctVotos]: { de: "cociente", numerador: MEDIDA.votos, escala: 100 },
};

/** El catálogo leído (`preparar`): lo que hace falta para contestar en síncrono. */
interface Catalogo {
  bd: CatalogoBd;
  medidas: Map<string, MedidaBd>;
}

/** Las elecciones leídas: las lee lo asíncrono (`periodos`, `leer`), no `preparar`. */
interface Elecciones {
  elecciones: EleccionBd[];
  jurisdicciones: Set<string>;
  /** Los niveles de las circunscripciones de alguna elección (desde donde se reconstruye hacia arriba). */
  nivelesCircunscripcion: Set<string>;
  /** Todos los niveles con resultado de alguna elección. */
  niveles: Set<string>;
}

type Estado = Catalogo & Elecciones;

/**
 * El catálogo vale lo que los metadatos del dato (lo espera toda petición de `/api/datos`: tres
 * consultas pequeñas cada 5 minutos). Las elecciones, más (su vista de niveles cuesta ~2 s), y solo
 * las lee una petición de una medida electoral.
 */
const memoriaCatalogo = memoria<CatalogoBd>(1);
const memoriaElecciones = memoria<{ elecciones: EleccionBd[]; jurisdicciones: string[] }>(1, 30 * 60 * 1000);

/**
 * Las lecturas de un lote, un momento: una petición con votos y escaños, o con censo, votantes y
 * participación, lee UNA vez `resultado_de` y UNA `participacion_de` por elección y nivel (las medidas
 * de una petición se resuelven una detrás de otra, en segundos). Pocas entradas: un lote de secciones
 * por partido pesa.
 */
const memoriaLotes = memoria<unknown>(6, 15_000);
const claveLote = (tipo: string, l: Lote, extra: unknown = null) =>
  `${tipo} ${l.eleccion} ${l.vuelta} ${l.tier} ${JSON.stringify(extra)} ${l.entidades.join(",")}`;

/**
 * Con qué se leen las tablas en una lectura: por clave, una vez (la memoria de arriba comparte la
 * promesa en curso, así que los lotes de `leerJuntas` que leen la misma tabla hacen UNA llamada).
 */
const leerUna = <T>(k: string, f: () => Promise<T>): Promise<T> => memoriaLotes.leer(k, f) as Promise<T>;

/** Los partidos (pocos centenares; cambian con una carga): su sigla, nombre y color, por id. */
const memoriaPartidos = memoria<ReadonlyMap<string, ValorDeEje>>(1);

let catalogo: Catalogo | null = null;
let elecciones: (Elecciones & { de: EleccionBd[] }) | null = null;

async function prepararCatalogo(): Promise<Catalogo> {
  const bd = await memoriaCatalogo.leer("catalogo", () => leerCatalogo(manifiestoElectoral.id));
  if (catalogo?.bd !== bd) {
    catalogo = { bd, medidas: new Map(bd.medidas.filter((m) => LECTURAS[m.codigo]).map((m) => [m.codigo, m])) };
  }
  return catalogo;
}

/** El catálogo y las elecciones (lo que necesita lo asíncrono). */
async function cargar(): Promise<Estado> {
  const [c, el] = await Promise.all([
    prepararCatalogo(),
    memoriaElecciones.leer("elecciones", async () => {
      const [es, jurisdicciones] = await Promise.all([leerElecciones(), leerJurisdicciones()]);
      return { elecciones: es, jurisdicciones };
    }),
  ]);
  if (elecciones?.de !== el.elecciones) {
    const niveles = el.elecciones.flatMap((e) => e.niveles);
    elecciones = {
      de: el.elecciones,
      elecciones: el.elecciones,
      jurisdicciones: new Set(el.jurisdicciones),
      nivelesCircunscripcion: new Set(niveles.filter((n) => n.esCircunscripcion).map((n) => n.nivel)),
      niveles: new Set(niveles.map((n) => n.nivel)),
    };
  }
  return { ...c, ...elecciones };
}

/** El catálogo preparado (sin preparar, nada: el proveedor no reclama ninguna medida). */
function listo(): Catalogo | null {
  return catalogo;
}

/** La regla de la BD en la forma del núcleo. */
const reglaDe = (r: ReglaBd): ReglaAgregacion => ({
  agregacion: r.agregacion,
  ...(r.peso_indicador ? { pesoIndicador: r.peso_indicador } : {}),
  ...(r.peso_dimensiones && Object.keys(r.peso_dimensiones).length > 0 ? { pesoDimensiones: r.peso_dimensiones } : {}),
  ...(r.peso_hereda && r.peso_hereda.length > 0 ? { pesoHereda: r.peso_hereda } : {}),
});

const malo = (message: string) => new ErrorDatos(400, { error: "bad_request", message });

/** Un entero positivo de un eje (`vuelta=1`, `partido=12`), o un 400. */
function entero(indicador: string, eje: string, v: string): number {
  if (!/^[1-9]\d{0,9}$/.test(v)) throw malo(`${indicador}: ${eje}=${v} no es un valor de ${eje}`);
  return Number(v);
}

/** La expresión pedida de una medida, validada contra sus ejes del catálogo. */
function expresion(s: Estado, m: MedidaDeProveedor): ExpresionElectoral {
  const med = s.medidas.get(m.indicador)!;
  const ejes = new Set(med.ejes ?? []);
  const d = m.dimensiones ?? {};
  for (const eje of Object.keys(d)) {
    if (!ejes.has(eje)) throw malo(`${m.indicador} no tiene el eje ${eje} (admite: ${[...ejes].join(", ") || "ninguno"})`);
  }
  const jurisdiccion = d[EJE.jurisdiccion] ?? null;
  if (jurisdiccion !== null && !s.jurisdicciones.has(jurisdiccion)) {
    throw new ErrorDatos(404, { error: "not_found", message: `jurisdicción desconocida: ${jurisdiccion}` });
  }
  return {
    jurisdiccion,
    vuelta: d[EJE.vuelta] !== undefined ? entero(m.indicador, EJE.vuelta, d[EJE.vuelta]) : 1,
    tier: d[EJE.tier] !== undefined ? entero(m.indicador, EJE.tier, d[EJE.tier]) : 1,
    partido: d[EJE.partido] !== undefined ? entero(m.indicador, EJE.partido, d[EJE.partido]) : null,
    candidatura: d[EJE.candidatura] !== undefined ? entero(m.indicador, EJE.candidatura, d[EJE.candidatura]) : null,
  };
}

/** La medida de un código del catálogo con la expresión pedida recortada a sus ejes (sin desglose). */
function medidaDe(s: Estado, codigo: string, de: MedidaDeProveedor, desglose?: readonly string[]): MedidaDeProveedor {
  const ejes = new Set(s.medidas.get(codigo)?.ejes ?? []);
  const dims = Object.fromEntries(Object.entries(de.dimensiones ?? {}).filter(([k]) => ejes.has(k)));
  const conDims = Object.keys(dims).length > 0;
  return {
    pedida: { indicador: codigo, ...(conDims ? { dimensiones: dims } : {}), ...(desglose?.length ? { desglose } : {}) },
    indicador: codigo,
    dimensiones: conDims ? dims : undefined,
  };
}

/** Una cifra de una entidad, con los valores de los ejes abiertos si se piden. */
interface Celda {
  entidad: number;
  valor: number;
  dimensiones?: Textos;
}

/** Las celdas de una medida en una elección: por su lectura (y, un cociente, por las de sus dos lados). */
async function celdas(s: Estado, m: MedidaDeProveedor, lote: Omit<Lote, "vuelta" | "tier">): Promise<Celda[]> {
  const lectura = LECTURAS[m.indicador];
  const med = s.medidas.get(m.indicador);
  if (!lectura || !med) return [];
  const x = expresion(s, m);
  const l: Lote = { ...lote, vuelta: x.vuelta, tier: x.tier };
  const desglose = m.pedida.desglose ?? [];
  const porPartido = desglose.includes(EJE.partido);
  const porCandidatura = desglose.includes(EJE.candidatura);
  switch (lectura.de) {
    case "resultado": {
      const o = { porPartido, porCandidatura, partido: x.partido, candidatura: x.candidatura };
      const filas = await leerUna(claveLote("r", l, o), () => leerResultado(l, o));
      const out: Celda[] = [];
      // Un objeto de valores por (partido, candidatura), compartido por sus celdas (el núcleo memoriza su clave por objeto).
      const valores = new Map<string, Textos>();
      for (const f of filas) {
        const v = f[lectura.columna];
        if (v === null) continue;
        if (desglose.length === 0) {
          out.push({ entidad: f.entidad, valor: v });
          continue;
        }
        const kv = `${porPartido ? f.partido : ""} ${porCandidatura ? f.candidatura : ""}`;
        let dims = valores.get(kv);
        if (!dims) {
          dims = {};
          if (porPartido && f.partido !== null) dims[EJE.partido] = String(f.partido);
          if (porCandidatura && f.candidatura !== null) dims[EJE.candidatura] = String(f.candidatura);
          valores.set(kv, dims);
        }
        out.push({ entidad: f.entidad, valor: v, dimensiones: dims });
      }
      return out;
    }
    case "participacion": {
      const filas = await leerUna(claveLote("p", l), () => leerParticipacion(l));
      return filas.flatMap((f) => (f[lectura.columna] === null ? [] : [{ entidad: f.entidad, valor: f[lectura.columna]! }]));
    }
    case "magnitud": {
      const filas = await leerUna(claveLote("e", l), () => leerMagnitud(l));
      return filas.flatMap((f) => (f.escanos === null ? [] : [{ entidad: f.entidad, valor: f.escanos }]));
    }
    case "cociente": {
      const base = med.peso_indicador;
      if (!base) return [];
      const [num, den] = await Promise.all([
        celdas(s, medidaDe(s, lectura.numerador, m, desglose), lote),
        celdas(s, medidaDe(s, base, m), lote),
      ]);
      const porEntidad = new Map(den.map((c) => [c.entidad, c.valor]));
      const out: Celda[] = [];
      for (const c of num) {
        const d = porEntidad.get(c.entidad);
        if (d === undefined || !(d > 0)) continue;
        out.push({ ...c, valor: (lectura.escala * c.valor) / d });
      }
      return out;
    }
  }
}

/**
 * Lee unos lotes del mismo nivel, edición, periodos y entidades (uno: `leer`; varios: `leerJuntas`) y
 * emite sus celdas en el orden de los lotes. Las lecturas de la BD, por `leerUna` (la memoria de lotes): cada tabla una vez.
 */
async function leerLotes(
  lotes: readonly LoteLectura[],
  emitir: (lote: number, c: CeldaProveedor) => void,
): Promise<void> {
  const l0 = lotes[0];
  if (!l0) return;
  const s = await cargar();
  // Las circunscripciones (P9) son las que el propio proveedor dio como unidades del nivel
  // (`entidadesFueraDeCartografia`): no hay que filtrarlas por el esquema de ningún nivel.
  const delNivel = l0.nivel === NIVEL_CIRCUNSCRIPCIONES
    ? new Set(l0.entidades)
    : await leerUna(`n ${l0.nivel} ${l0.entidades.join(",")}`, () => entidadesDelNivel(l0.entidades, l0.nivel));
  const entidades = l0.entidades.filter((e) => delNivel.has(e));
  if (entidades.length === 0) return;
  // Todas a la vez (cada tabla se lee una vez por `leerUna`); se emiten en el orden de los lotes.
  const porLote = await Promise.all(lotes.map(async (l) => {
    const x = expresion(s, l.medida);
    const out: CeldaProveedor[] = [];
    for (const periodo of l.periodos) {
      for (const e of eleccionesDelPeriodo(s.elecciones, x, l.sourceId, periodo)) {
        for (const c of await celdas(s, l.medida, { eleccion: e.id, entidades })) {
          out.push({ entidad: c.entidad, periodo, valor: c.valor, ...(c.dimensiones ? { dimensiones: c.dimensiones } : {}) });
        }
      }
    }
    return out;
  }));
  porLote.forEach((cs, i) => {
    for (const c of cs) emitir(i, c);
  });
}

/** El proveedor del módulo electoral. */
export const proveedorElectoral: ProveedorDatos = {
  id: manifiestoElectoral.id,

  async preparar() {
    await prepararCatalogo();
  },

  sirve(indicador: string, nivel?: string): boolean {
    const s = listo();
    if (!s || !s.medidas.has(indicador)) return false;
    // Con nivel, lo pregunta la reconstrucción hacia arriba (después de `periodos`, que lee las
    // elecciones): solo desde las circunscripciones (ver la cabecera).
    return nivel === undefined || (elecciones?.nivelesCircunscripcion.has(nivel) ?? false);
  },

  regla(indicador: string, dimensiones: Textos | undefined): IndicadorAgg {
    const s = listo();
    const med = s?.medidas.get(indicador);
    if (!s || !med) return NO_AGREGABLE;
    const dims = dimensiones ?? {};
    const porExpresion = s.bd.reglas.find((r) => r.indicador === indicador && contiene(dims, r.cuando));
    return aIndicadorAgg(reglaDe(porExpresion ?? med), dims);
  },

  peso(m: MedidaDeProveedor): MedidaDeProveedor | null {
    const s = listo();
    const agg = proveedorElectoral.regla(m.indicador, m.dimensiones);
    if (!s || agg.modo !== "media_ponderada") return null;
    const dims = agg.pesoDim && Object.keys(agg.pesoDim).length > 0 ? { ...agg.pesoDim } : undefined;
    return { pedida: { indicador: agg.peso, ...(dims ? { dimensiones: dims } : {}) }, indicador: agg.peso, dimensiones: dims };
  },

  desglosables(indicador: string): readonly string[] {
    const s = listo();
    const med = s?.medidas.get(indicador);
    if (!s || !med) return [];
    const abiertos = new Set(s.bd.abiertos);
    return (med.ejes ?? []).filter((e) => abiertos.has(e));
  },

  async periodos(p: PreguntaPeriodos): Promise<Disponible> {
    const s = await cargar();
    const lectura = LECTURAS[p.medida.indicador];
    if (!lectura || !s.medidas.has(p.medida.indicador)) return { frecuencia: "diaria", ediciones: [] };
    const x = expresion(s, p.medida);
    return disponibleDe(s.elecciones, x, p.niveles, {
      soloCircunscripcion: "soloCircunscripcion" in lectura && lectura.soloCircunscripcion === true,
      desglose: p.medida.pedida.desglose ?? [],
    });
  },

  async leer(l: LoteLectura, emitir: (c: CeldaProveedor) => void): Promise<void> {
    await leerLotes([l], (_, c) => emitir(c));
  },

  /**
   * Las medidas de una petición en el mismo nivel, elección y entidades (P6a1): las del mismo lado se
   * leen de UNA llamada (`resultado_de` para votos y escaños, `participacion_de` para el censo, los
   * votantes, los válidos, los blancos, los nulos y sus cocientes), y las entidades del nivel, una vez.
   */
  async leerJuntas(lotes: readonly LoteLectura[], emitir: (lote: number, c: CeldaProveedor) => void): Promise<void> {
    await leerLotes(lotes, emitir);
  },

  async valoresDeEje(eje: string, valores: readonly string[]): Promise<ReadonlyMap<string, ValorDeEje>> {
    if (eje !== EJE.partido) return new Map();
    // El color, el de `v_partido` (`servidor/colores.ts`); el de la tabla si es ese mismo o si el partido
    // no está en ninguna jurisdicción.
    const todos = await memoriaPartidos.leer("partidos", async () => {
      const [partidos, colores] = await Promise.all([leerPartidos(), coloresPorPartido()]);
      return new Map(partidos.map((p) =>
        [String(p.id), { etiqueta: p.sigla, nombre: p.nombre, color: colores.get(p.id) ?? p.color }] as const));
    });
    const out = new Map<string, ValorDeEje>();
    for (const v of valores) {
      const x = todos.get(v);
      if (x) out.set(v, x);
    }
    return out;
  },

  nivelesFueraDelCatalogo: [NIVEL_CIRCUNSCRIPCIONES],

  async entidadesFueraDeCartografia(nivel: string, ambito: number, de?: PreguntaFueraDeCartografia) {
    const s = await cargar();
    if (nivel === NIVEL_CIRCUNSCRIPCIONES) return de ? circunscripcionesDe(s, ambito, de) : null;
    // Solo los niveles con resultado que no son de circunscripción (las mesas): los demás están en la cartografía.
    if (!s.niveles.has(nivel) || s.nivelesCircunscripcion.has(nivel)) return null;
    // Una vez por petición (el núcleo lo pregunta por cada medida).
    const mesas = await (memoriaLotes.leer(`m ${nivel} ${ambito}`, () => leerMesasDe(ambito, nivel)) as Promise<number[]>);
    return mesas.length > 0 ? mesas : null;
  },
};

/**
 * Las circunscripciones de la elección de una medida (las de su expresión en sus periodos), en su tier
 * y su vuelta, bajo el país `ambito`, por su código (`leerCircunscripciones`). Una vez por petición (el
 * núcleo lo pregunta por cada medida).
 */
async function circunscripcionesDe(s: Estado, ambito: number, de: PreguntaFueraDeCartografia): Promise<UnidadFueraDeCartografia[]> {
  if (!s.medidas.has(de.medida.indicador)) return [];
  const x = expresion(s, de.medida);
  const ids = eleccionesDe(s.elecciones, x).filter((e) => de.periodos.includes(e.fecha)).map((e) => e.id);
  const k = `c ${ambito} ${x.tier} ${x.vuelta} ${ids.join(",")}`;
  return leerUna(k, () => leerCircunscripciones(ids, x.tier, x.vuelta, ambito));
}

/** Para los tests: olvida lo preparado. */
export function olvidarProveedorElectoral(): void {
  catalogo = null;
  elecciones = null;
}
