/**
 * Los descriptores de las medidas electorales (`DescriptorMedida`, `lib/core/medida.ts`): cómo
 * se rotula cada una, cómo viaja en un enlace, cómo se valida, cómo se crea desde otra, dónde se
 * ofrece y cómo se lee. Antes eran tablas y `switch` por `kind` repartidos por la app (los
 * descriptores de métricas, la forma de cada una al sanear, la lectura, el texto del enlace, el
 * cambio de `kind` y las listas de cada vista).
 *
 * El orden de la lista es el de oferta en los selectores.
 */
import type { AgregacionMedida, DescriptorMedida, TipoMedida, VistaQueOfrece } from "@/lib/core/medida";
import { SEP_LISTA_MEDIDA, SEP_MEDIDA, textoInseguro } from "@/lib/core/textoMedida";
import { t, type ClaveI18n, type Locale } from "@/lib/i18n";
import { periodoDeCruzada } from "./comparacion";
import { manifiestoElectoral } from "./manifiesto";
import type { MedidaElectoral } from "./medidas";
import { CAMPOS_ELECTORALES } from "./relaciones";
import { admiteCartografiaElectoral } from "./cartografia";
import { KIND_RESULTADO, MEDIDA_RESULTADO } from "./resultado";
import { leerElectoral, origenElectoral } from "./valor";

type KindElectoral = MedidaElectoral["kind"];
type De<K extends KindElectoral> = Extract<MedidaElectoral, { kind: K }>;

/**
 * La sigla con que nace una medida por partido cuando ni la medida anterior ni la vista dan una
 * (sin elección activa con partidos).
 */
const SIGLA_DEFECTO = "PP";

const esTexto = (x: unknown): x is string => typeof x === "string";
const sonTextos = (x: unknown) => Array.isArray(x) && x.every(esTexto);

/** La sigla de la medida anterior, o la primera categoría de la vista, o la de defecto. */
const siglaDe = (prev: unknown, categorias?: readonly string[]): string =>
  (prev as { sigla?: string } | null)?.sigla ?? categorias?.[0] ?? SIGLA_DEFECTO;
const siglasDe = (prev: unknown, categorias?: readonly string[]): string[] =>
  (prev as { siglas?: string[] } | null)?.siglas ?? [siglaDe(prev, categorias)];
/** El periodo (la elección) de la medida cruzada anterior; lo guardado antes lo decía en `eleccionId`. */
const periodoDe = (prev: unknown): string => periodoDeCruzada(prev);

/** Las siglas de un grupo, para su rótulo (`PSOE+SUMAR`). */
const unidas = (siglas: readonly string[] | undefined) => (siglas ?? []).join("+");

type Propio<M extends MedidaElectoral> = Omit<
  DescriptorMedida<M>,
  "kind" | "dominio" | "pintado" | "leer" | "origen" | "campo" | "admiteCartografia"
>;

/**
 * Lo común a todas: del dominio electoral, coropleta, se leen del resultado y no valen sobre
 * fronteras históricas (`cartografia.ts`). Va aquí, y no en cada medida, para que una nueva no
 * pueda olvidarlo.
 */
function medida<M extends MedidaElectoral>(kind: M["kind"], propio: Propio<M>): DescriptorMedida<M> {
  const campo = CAMPOS_ELECTORALES[kind];
  return {
    kind,
    dominio: manifiestoElectoral.id,
    pintado: "coropleta",
    ...propio,
    ...(campo ? { campo } : {}),
    leer: leerElectoral,
    origen: origenElectoral,
    admiteCartografia: admiteCartografiaElectoral,
  };
}

interface Rotulos {
  tipo: TipoMedida;
  agregacion: AgregacionMedida;
  /** Rótulo; también el de la opción si no se da `opcion`. */
  rotulo: ClaveI18n;
  opcion?: ClaveI18n;
  en: readonly VistaQueOfrece[];
}

type KindSimple = "escanos_total" | "participacion" | "censo" | "votantes" | "validos" | "blancos" | "nulos" | "ganador";

/** Sin parámetros: el texto es el `kind` tal cual. */
function simple(kind: KindSimple, r: Rotulos): DescriptorMedida<De<KindSimple>> {
  const nueva = () => ({ kind }) as De<KindSimple>;
  return medida<De<KindSimple>>(kind, {
    tipo: r.tipo,
    agregacion: r.agregacion,
    ofrecidaEn: new Set(r.en),
    param: "none",
    label: (_m, locale) => t(r.rotulo, undefined, locale),
    optionLabel: (locale) => t(r.opcion ?? r.rotulo, undefined, locale),
    aTexto: () => kind,
    deTexto: (resto) => (resto ? undefined : nueva()),
    validar: (raw) => raw as De<KindSimple>,
    crear: nueva,
  });
}

type KindSigla = "pct_votos" | "votos_abs" | "escanos";

/** Con una sigla: `pct_votos:PSOE`. */
function conSigla(kind: KindSigla, r: Rotulos): DescriptorMedida<De<KindSigla>> {
  return medida<De<KindSigla>>(kind, {
    tipo: r.tipo,
    agregacion: r.agregacion,
    ofrecidaEn: new Set(r.en),
    param: "sigla",
    label: (m, locale) => t(r.rotulo, { sigla: m.sigla ?? "" }, locale),
    optionLabel: (locale) => t(r.opcion ?? r.rotulo, undefined, locale),
    aTexto: (m) => (textoInseguro(m.sigla) ? null : `${kind}${SEP_MEDIDA}${m.sigla}`),
    deTexto: (resto) => (resto ? ({ kind, sigla: resto } as De<KindSigla>) : undefined),
    validar: (raw) => (esTexto(raw.sigla) ? (raw as De<KindSigla>) : null),
    crear: (prev, categorias) => ({ kind, sigla: siglaDe(prev, categorias) }) as De<KindSigla>,
  });
}

type KindSiglas = "coalicion_pct" | "grupo_votos" | "grupo_pct" | "grupo_escanos";

/** Con varias siglas: `grupo_pct:PSOE,SUMAR`. */
function conSiglas(
  kind: KindSiglas,
  r: Omit<Rotulos, "rotulo"> & { opcion: ClaveI18n; label: (siglas: string, locale: Locale) => string },
): DescriptorMedida<De<KindSiglas>> {
  return medida<De<KindSiglas>>(kind, {
    tipo: r.tipo,
    agregacion: r.agregacion,
    ofrecidaEn: new Set(r.en),
    param: "siglas",
    label: (m, locale) => r.label(unidas(m.siglas), locale),
    optionLabel: (locale) => t(r.opcion, undefined, locale),
    aTexto: (m) => (m.siglas.some(textoInseguro) ? null : `${kind}${SEP_MEDIDA}${m.siglas.join(SEP_LISTA_MEDIDA)}`),
    // Basta el separador: un grupo SIN siglas se escribe `grupo_pct:` y tiene que volver como
    // el mismo grupo vacío.
    deTexto: (resto) =>
      resto === null ? undefined : ({ kind, siglas: resto.split(SEP_LISTA_MEDIDA).filter(Boolean) } as De<KindSiglas>),
    validar: (raw) => (sonTextos(raw.siglas) ? (raw as De<KindSiglas>) : null),
    crear: (prev, categorias) => ({ kind, siglas: siglasDe(prev, categorias) }) as De<KindSiglas>,
  });
}

type KindEleccion = "ganador_en" | "delta_participacion" | "flip_vs";

/** Con otra elección: `ganador_en:generales-2019-11-10`. Leen las filas de esa elección. */
function conEleccion(kind: KindEleccion, r: Rotulos): DescriptorMedida<De<KindEleccion>> {
  return medida<De<KindEleccion>>(kind, {
    tipo: r.tipo,
    agregacion: r.agregacion,
    ofrecidaEn: new Set(r.en),
    param: "eleccion",
    cruzada: true,
    label: (_m, locale) => t(r.rotulo, undefined, locale),
    optionLabel: (locale) => t(r.opcion ?? r.rotulo, undefined, locale),
    periodoCruzado: (m) => periodoDeCruzada(m),
    // Se guarda como siempre, con `eleccionId`: un build anterior la abre igual (P8c1).
    aGuardada: (m) => ({ kind: m.kind, eleccionId: periodoDeCruzada(m) }),
    // El texto de siempre (`ganador_en:<elección>`): el periodo es el id de la elección.
    aTexto: (m) => {
      const p = periodoDeCruzada(m);
      return textoInseguro(p) ? null : `${kind}${SEP_MEDIDA}${p}`;
    },
    deTexto: (resto) => (resto ? ({ kind, periodo: resto } as De<KindEleccion>) : undefined),
    // Lo guardado antes de P8c1 trae `eleccionId`: se lee como su periodo.
    validar: (raw) => {
      const p = periodoDeCruzada(raw);
      return esTexto(raw.periodo) || esTexto(raw.eleccionId) ? ({ kind, periodo: p } as De<KindEleccion>) : null;
    },
    crear: (prev) => ({ kind, periodo: periodoDe(prev) }) as De<KindEleccion>,
  });
}

const etiqueta = (clave: ClaveI18n, locale: Locale) => t(clave, undefined, locale);
/** El nombre de un grupo sin siglas. */
const grupo = (siglas: string, locale: Locale) => siglas || etiqueta("nucleo.metrics.label.grupo", locale);

/**
 * El resultado electoral entero (`resultado.ts`): lo que se mira al elegir una elección. No es
 * una coropleta, lo pintan las lentes electorales (`pintado: "lente"`, por defecto el ganador),
 * no es una columna de la selección de datos y solo se ofrece como dato. En una ubicación vale
 * su ganador (la exportación, la comparación). Como todas, no vale sobre fronteras históricas.
 */
const RESULTADO: DescriptorMedida<De<"resultado">> = {
  ...medida<De<"resultado">>(KIND_RESULTADO, {
    tipo: "texto",
    agregacion: "no_agregable",
    ofrecidaEn: new Set(["dato"]),
    param: "none",
    label: (_m, locale) => etiqueta("nucleo.metrics.label.resultado", locale),
    optionLabel: (locale) => etiqueta("nucleo.metrics.label.resultado", locale),
    aTexto: () => KIND_RESULTADO,
    deTexto: (resto) => (resto ? undefined : MEDIDA_RESULTADO),
    validar: () => MEDIDA_RESULTADO,
    crear: () => MEDIDA_RESULTADO,
  }),
  pintado: "lente",
  lenteDefecto: "ganador",
  // En una ubicación vale su ganador: así se llama su columna al exportar.
  rotuloValor: (_m, locale) => etiqueta("dominios.electoral.valorResultado", locale),
};

/** Las medidas electorales, en orden de oferta. */
export const MEDIDAS_ELECTORALES: readonly DescriptorMedida[] = [
  RESULTADO,
  // ─ Participación y su desglose: las mismas cifras que enseña el Inspector ─
  simple("participacion", {
    tipo: "porcentaje", agregacion: "recomponer", rotulo: "nucleo.metrics.label.participacion",
    en: ["dato", "tabla", "dispersion", "consulta", "inspector", "operando"],
  }),
  simple("censo", {
    tipo: "entero", agregacion: "suma", rotulo: "nucleo.metrics.label.censo",
    en: ["dato", "tabla", "dispersion", "consulta", "inspector", "operando"],
  }),
  simple("votantes", { tipo: "entero", agregacion: "suma", rotulo: "nucleo.metrics.label.votantes", en: ["inspector"] }),
  simple("validos", {
    tipo: "entero", agregacion: "suma", rotulo: "nucleo.metrics.label.validos", opcion: "nucleo.metrics.opcion.validos",
    en: ["inspector"],
  }),
  simple("blancos", {
    tipo: "entero", agregacion: "suma", rotulo: "nucleo.metrics.label.blancos", opcion: "nucleo.metrics.opcion.blancos",
    en: ["inspector"],
  }),
  simple("nulos", {
    tipo: "entero", agregacion: "suma", rotulo: "nucleo.metrics.label.nulos", opcion: "nucleo.metrics.opcion.nulos",
    en: ["inspector"],
  }),
  simple("escanos_total", {
    tipo: "entero", agregacion: "suma", rotulo: "nucleo.metrics.label.escanosTotal",
    en: ["dato", "tabla", "dispersion", "consulta", "inspector", "operando"],
  }),
  simple("ganador", {
    tipo: "texto", agregacion: "no_agregable", rotulo: "nucleo.metrics.label.ganador",
    en: ["tabla", "consulta", "inspector"],
  }),
  // ─ Ganador de bloque: el grupo más votado de una clasificación (grupos embebidos). Lleva los
  // grupos con sus colores: es un objeto, no un identificador, y se comparte por escenario ─
  medida<De<"ganador_bloque">>("ganador_bloque", {
    tipo: "texto",
    agregacion: "no_agregable",
    ofrecidaEn: new Set(["tabla"]),
    param: "none",
    label: (_m, locale) => etiqueta("nucleo.metrics.label.ganadorBloque", locale),
    optionLabel: (locale) => etiqueta("nucleo.metrics.label.ganadorBloque", locale),
    aTexto: () => null,
    deTexto: () => undefined,
    validar: (raw) => (Array.isArray(raw.grupos) ? (raw as De<"ganador_bloque">) : null),
    crear: (prev) => ({
      kind: "ganador_bloque",
      grupos: (prev as { grupos?: De<"ganador_bloque">["grupos"] } | null)?.grupos ?? [],
    }),
  }),
  // ─ Por partido: por familia normalizada (casa las variantes históricas) ─
  conSigla("pct_votos", {
    tipo: "porcentaje", agregacion: "recomponer", rotulo: "nucleo.metrics.label.pctVotos",
    opcion: "nucleo.metrics.opcion.pctVotos", en: ["dato", "tabla", "dispersion", "consulta", "operando"],
  }),
  conSigla("votos_abs", {
    tipo: "entero", agregacion: "suma", rotulo: "nucleo.metrics.label.votos",
    opcion: "nucleo.metrics.opcion.votosAbs", en: ["tabla", "dispersion", "consulta", "operando"],
  }),
  conSigla("escanos", {
    tipo: "entero", agregacion: "suma", rotulo: "nucleo.metrics.label.escanos",
    opcion: "nucleo.metrics.opcion.escanos", en: ["tabla", "dispersion", "consulta", "operando"],
  }),
  // ─ Coalición y grupos: suma de varias siglas ─
  conSiglas("coalicion_pct", {
    tipo: "porcentaje", agregacion: "recomponer", opcion: "nucleo.metrics.opcion.coalicionPct",
    label: (siglas, locale) => `% ${siglas || etiqueta("nucleo.metrics.label.coalicion", locale)}`,
    en: ["tabla", "dispersion", "consulta", "operando"],
  }),
  conSiglas("grupo_votos", {
    tipo: "entero", agregacion: "suma", opcion: "nucleo.metrics.opcion.grupoVotos",
    label: (siglas, locale) => t("nucleo.metrics.label.votos", { sigla: grupo(siglas, locale) }, locale),
    en: ["tabla", "operando"],
  }),
  conSiglas("grupo_pct", {
    tipo: "porcentaje", agregacion: "recomponer", opcion: "nucleo.metrics.opcion.grupoPct",
    label: (siglas, locale) => `% ${grupo(siglas, locale)}`,
    en: ["tabla", "operando"],
  }),
  conSiglas("grupo_escanos", {
    tipo: "entero", agregacion: "suma", opcion: "nucleo.metrics.opcion.grupoEscanos",
    label: (siglas, locale) => t("nucleo.metrics.label.escanos", { sigla: grupo(siglas, locale) }, locale),
    en: ["tabla", "operando"],
  }),
  // ─ Contra otra elección: comparación en el eje del tiempo. Los Δ se pintan con la rampa
  // divergente (0 = sin cambio); el vuelco no, es categórico ─
  conEleccion("ganador_en", {
    tipo: "texto", agregacion: "no_agregable", rotulo: "nucleo.metrics.label.ganadorEn",
    opcion: "nucleo.metrics.opcion.ganadorEn", en: ["consulta"],
  }),
  medida<De<"delta_pct_votos">>("delta_pct_votos", {
    tipo: "porcentaje",
    agregacion: "no_agregable",
    escala: "divergente",
    ofrecidaEn: new Set(["dispersion", "consulta", "operando"]),
    param: "sigla_eleccion",
    cruzada: true,
    label: (m, locale) => t("nucleo.metrics.label.deltaPctVotos", { sigla: m.sigla ?? "" }, locale),
    optionLabel: (locale) => etiqueta("nucleo.metrics.opcion.deltaPctVotos", locale),
    periodoCruzado: (m) => periodoDeCruzada(m),
    aGuardada: (m) => ({ kind: "delta_pct_votos", sigla: m.sigla, eleccionId: periodoDeCruzada(m) }),
    aTexto: (m) => {
      const p = periodoDeCruzada(m);
      return textoInseguro(m.sigla) || textoInseguro(p) ? null : `delta_pct_votos${SEP_MEDIDA}${m.sigla}${SEP_MEDIDA}${p}`;
    },
    deTexto(resto) {
      const r = resto ?? "";
      const j = r.indexOf(SEP_MEDIDA);
      if (j <= 0) return undefined;
      return { kind: "delta_pct_votos", sigla: r.slice(0, j), periodo: r.slice(j + 1) };
    },
    // Lo guardado antes de P8c1 trae `eleccionId`: se lee como su periodo.
    validar: (raw) =>
      esTexto(raw.sigla) && (esTexto(raw.periodo) || esTexto(raw.eleccionId))
        ? { kind: "delta_pct_votos", sigla: raw.sigla, periodo: periodoDeCruzada(raw) }
        : null,
    crear: (prev, categorias) => ({ kind: "delta_pct_votos", sigla: siglaDe(prev, categorias), periodo: periodoDe(prev) }),
  }),
  { ...conEleccion("delta_participacion", {
    tipo: "porcentaje", agregacion: "no_agregable", rotulo: "nucleo.metrics.label.deltaParticipacion",
    opcion: "nucleo.metrics.opcion.deltaParticipacion", en: ["dispersion", "consulta", "operando"],
  }), escala: "divergente" },
  conEleccion("flip_vs", {
    tipo: "entero", agregacion: "no_agregable", rotulo: "nucleo.metrics.label.vuelco",
    opcion: "nucleo.metrics.opcion.vuelco", en: ["dispersion", "consulta", "operando"],
  }),
];
