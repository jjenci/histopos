// ─────────────────────────────────────────────────────────────────────────────
// Linaje: de dónde sale un número, hasta el final.
//
// La app tiene ya dos ejes de procedencia, ortogonales entre sí, y ninguno de los
// dos responde a la pregunta completa:
//
//   · `origen.ts`      → qué le hizo el ESCENARIO (real | swing | edit | derivada)
//   · `procedencia.ts` → de qué NIVEL territorial se agregó (observado | reconstruido)
//
// Faltaban el tercero y el cuarto: de qué FUENTE viene (serie, proveedor, licencia)
// y, si es calculado, con qué FÓRMULA y a partir de qué operandos — que a su vez
// tienen su propia procedencia. Por eso el linaje es un ÁRBOL y no una etiqueta.
//
// Este módulo no sustituye a los otros dos: los COMPONE. Un valor puede ser a la
// vez reconstruido desde las provincias, derivado por una identidad y editado en
// una simulación, y las tres cosas son ciertas a la vez.
//
// ── Por qué se construye bajo demanda ────────────────────────────────────────
//
// El linaje NO viaja pegado a cada celda. Hay cinco puntos de enriquecimiento y
// miles de ubicaciones por vista; colgar un árbol de cada valor obligaría a tocar
// todos los caminos de pintado y multiplicaría la memoria para algo que se mira de
// uno en uno. En su lugar, `construirLinaje` es una función PURA que recompone el
// árbol a partir de las mismas entradas que produjeron el valor.
//
// Eso tiene un riesgo —que el camino de pintado y el de linaje se separen— y por
// eso lo único que NO se puede volver a deducir se guarda: qué relación disparó,
// con qué operandos y con qué constante (`VersionEscenario.derivados`, schema 3). El
// resto (la regla de agregación, la fórmula legible, la cadena de escenarios) sale
// de catálogos que ya son fuente única.
// ─────────────────────────────────────────────────────────────────────────────

import { padreDe, type VersionEscenario } from "./escenario";
import type { FuenteDataset, Miembro, SerieProcedencia } from "@/lib/types";
import type { Origen } from "./types";
import type { Aproximado, Procedencia, Reconstruido, Repartido } from "./procedencia";
import type { Derivado, Relacion } from "./relaciones";
import { arranqueReparto, esAproximado, esBloqueado, esReconstruido, esRepartido } from "./procedencia";
import {
  esCopyleft,
  etiquetaCopyleft,
  licenciaConfirmada,
  puedeDerivar,
  type FlagsLicencia,
} from "./licencias";
import { campoEditadoPorDominio, origenEnCadena, rotuloDeOrigen } from "./origen";
import {
  campoLabel,
  codigoIndicador,
  etiquetaRelacion,
  type CampoKey,
  formulaDe,
  relaciones,
} from "./relaciones";
import { indicadorAgg } from "./indicadores";
import { partirClaveEfectiva } from "./claveIndicador";
import { tieneOverride } from "./overrides";
import { t, type ClaveI18n, type Locale } from "@/lib/i18n";

/** La simulación bajo la que se está mirando el dato. */
export interface LinajeVersion {
  /** Id efímero de la `VersionEscenario`. */
  id: string;
  label: string;
  /** Escenario del que deriva, si deriva de otro (`base.kind === "escenario"`). */
  derivaDe?: string;
  /**
   * Escenario guardado en BD y su número de versión, cuando el análisis viene de
   * uno. Es lo único de todo el linaje que es citable: una `VersionEscenario` solo
   * existe en esta sesión.
   */
  escenario?: { id: string; nombre: string; version: number };
}

/** Cómo se agregó un valor a partir de varios miembros. */
export type ModoAgregacion = "suma" | "media_ponderada" | "no_agregable";

/**
 * Cómo se obtuvo el número. Los casos son excluyentes y cubren los caminos por los
 * que hoy un valor puede llegar a la pantalla; `desconocido` existe para no mentir
 * cuando falta información (p. ej. un escenario guardado antes del schema 3).
 */
export type Calculo =
  /**
   * Publicado tal cual por una fuente para esta ubicación y este periodo. Un campo de un dominio no tiene
   * serie (`serie: null`): lleva la fuente de lo que sirve su dominio (`dominio`).
   */
  | { tipo: "observado"; serie: SerieProcedencia | null; dominio?: ProcedenciaDominio }
  /**
   * Calculado EN LA INGESTA a partir de otras series de la misma captura, y
   * publicado como serie propia (`fuente_serie.calculo='derivado'`, migración 048).
   *
   * No es `formula`, aunque las dos digan «esto es una cuenta»: aquella la hace el
   * solver de `relaciones.ts` cuando el usuario edita un campo en una simulación, y
   * existe solo en esa sesión. Esta ya venía calculada de la base de datos, es la
   * misma para todo el mundo y no depende de ningún escenario. Tampoco es el
   * `origen: "derivada"`, que es el eje del escenario.
   *
   * El caso que la estrena: el PIB real histórico del Maddison Project, que el
   * proveedor no publica y sale de multiplicar población por PIB per cápita.
   */
  | {
      tipo: "derivado_en_origen";
      /** Fórmula legible, tal y como la declaró la ingesta. */
      formula: string;
      /** Códigos de indicador de los operandos, en orden. */
      operandos: string[];
      /** Constante de conversión de unidad aplicada al valor, si hubo. */
      factor?: number;
      /** La serie derivada: fuente, licencia y captura de la que salieron los operandos. */
      serie: SerieProcedencia | null;
    }
  /** Agregado desde las ubicaciones de un nivel inferior (autocompletado). */
  | {
      tipo: "reconstruido";
      detalle: Reconstruido;
      modo: ModoAgregacion;
      /** Indicador por el que se ponderó, si la agregación es una media. */
      peso?: string;
      /** Serie que sirve el dato en el nivel del que se agregó. */
      serie?: SerieProcedencia | null;
    }
  /**
   * Repartido a las fronteras de la época desde la serie de país actual (migración
   * 143, `fuente_serie.calculo='repartido'`). Como `derivado_en_origen`, la cuenta se
   * hizo en la ingesta; a diferencia de él, el valor no es de esta ubicación tal como
   * la publica la fuente sino un trozo de otras. `detalle` llega con el dato del mapa
   * (`observacion_reparto`); puede faltar si solo se conoce la serie.
   */
  | { tipo: "repartido"; detalle: Repartido | null; serie: SerieProcedencia | null }
  /**
   * APROXIMADO en el escenario por un proxy (fase 3 del reparto, `lib/core/aproximacion.ts`):
   * una pieza que cambia de país se lleva la parte del dato de su origen que le toca por
   * otra serie (el PIB regional de Eurostat). La cuenta es de esta sesión, como `formula`,
   * pero territorial, como `repartido`. `serie` es la del dato que se prorrateó.
   */
  | { tipo: "aproximado"; detalle: Aproximado; serie: SerieProcedencia | null }
  /** Suma o media de un conjunto explícito (una CCAA, un grupo de ubicaciones). */
  | {
      tipo: "agregado";
      modo: ModoAgregacion;
      nivelMiembros: string;
      nMiembros: number;
      peso?: string;
    }
  /** Despejado de una identidad entre campos por el solver de `relaciones.ts`. */
  | {
      tipo: "formula";
      relacionId: string;
      /** Fórmula legible («= PIB / población»), o null si no se sabe cuál fue. */
      formula: string | null;
      label: string | null;
      k: number;
      operandos: Linaje[];
    }
  /**
   * NO se calculó: la licencia de la serie de origen no permite obras derivadas
   * (Bloque 5). Existe para que un hueco en un agregado, una fusión o una fórmula
   * diga por qué está vacío en vez de parecer «no hay dato».
   */
  | { tipo: "bloqueado"; motivo: "no_derivable"; fuente: string | null; serie: SerieProcedencia | null }
  /** Escrito por el usuario en la simulación activa. */
  | { tipo: "editado"; fijado: boolean }
  /** Sin información suficiente para afirmar nada. */
  | { tipo: "desconocido" };

/**
 * De dónde sale un campo de un DOMINIO (un resultado electoral), según su dominio
 * (`CreditosDominio.procedenciaCampo`): no tiene serie en el catálogo de indicadores, así que su
 * procedencia es la FUENTE de lo que sirve el dominio (la de su respuesta de `/api/datos` con
 * `procedencia=1`, como la de un indicador), sin serie ni captura, y la dice con sus textos.
 */
export interface ProcedenciaDominio {
  /** La fuente; `null` = no hay ninguna registrada (o aún no se sabe). */
  fuente: FuenteDataset | null;
  /** Cómo se nombra el dato en el resumen («Resultado electoral»). */
  claveRotulo: ClaveI18n;
  /** Lo que dice la ficha sin fuente. */
  claveSinFuente: ClaveI18n;
  /** La nota de la ficha: hasta dónde llega la trazabilidad (sin captura). */
  claveNota: ClaveI18n;
}

/** Un nodo del árbol: un valor, con su escenario y cómo se obtuvo. */
export interface Linaje {
  campo: CampoKey;
  etiqueta: string;
  valor: number | null;
  /**
   * Unidad REAL del dato, la de la serie que lo sirvió, no la de defecto del
   * indicador: el mismo indicador llega en personas desde el INE y en millones de
   * personas desde el FMI.
   */
  unidad?: string | null;
  origen: Origen;
  version?: LinajeVersion;
  calculo: Calculo;
  /**
   * Licencia efectiva del valor (los cuatro flags), si se conoce: la de la serie
   * que lo sirvió o, en un agregado/fórmula, la combinación de sus piezas. Es lo
   * que permite decir «derivado con componente CC BY-SA».
   */
  licencia?: FlagsLicencia | null;
  /**
   * Hijos que el ESCENARIO le ha metido o sacado a esta ubicación («Mover a otra …»).
   * No es un `Calculo` ni un `Origen`: el valor sigue siendo reconstruido u observado,
   * y la reasignación es un AJUSTE de su composición, ortogonal a ambos (el eje `Origen`
   * se calcula solo desde `VersionEscenario` y la reasignación vive en el workspace). Ausente =
   * nada que decir.
   */
  reasignacion?: { entradas: Miembro[]; salidas: Miembro[] };
}

// ── Construcción ─────────────────────────────────────────────────────────────

/** Todo lo que hace falta para reconstruir el linaje de un valor. */
export interface CtxLinaje {
  campo: CampoKey;
  valor: number | null;
  /** Código de la ubicación (INE, o ISO-3 a nivel país). */
  codigo: string;
  /** Simulación activa; `null` = datos reales. */
  version: VersionEscenario | null;
  /**
   * Periodo que se está MIRANDO del campo. Las ediciones y las derivaciones se
   * guardan por periodo (`lib/core/overrides.ts`): sin él solo cuentan las que
   * valen para todos, igual que en `origenDeCampo`.
   */
  periodo?: string | null;
  /** Para recorrer la cadena de derivación de escenarios. */
  versionsById?: Map<string, VersionEscenario>;
  /** Escenario de BD activo, si el análisis viene de uno. */
  escenario?: { id: string; nombre: string; version: number } | null;
  /** Procedencia territorial del valor, tal y como la emitió el dato. */
  procedencia?: Procedencia | null;
  /** Ficha de la serie, ya resuelta por quien la haya pedido al servidor. */
  serie?: SerieProcedencia | null;
  /**
   * Series de los operandos, para no volver a pedirlas por cada rama del árbol.
   * Indexadas por `CampoKey`.
   */
  seriesPorCampo?: Map<CampoKey, SerieProcedencia | null>;
  /** Agregado explícito (CCAA compuesta, grupo de ubicaciones). */
  agregado?: { nivelMiembros: string; nMiembros: number };
  /**
   * La procedencia de un campo de un dominio (votos, censo…), ya resuelta por quien la haya pedido
   * (`CreditosDominio.procedenciaCampo`). Ausente en un indicador.
   */
  dominio?: ProcedenciaDominio | null;
  /**
   * Licencia efectiva del valor tal y como la emitió el dato (`item.licencias[cod]`,
   * Bloque 5). Ausente = permisiva, o se toma de la serie si se conoce.
   */
  licencia?: FlagsLicencia | null;
  /**
   * Lo que las reasignaciones del escenario le añaden y le quitan a esta ubicación
   * (`Afectados.entradasDe/salidasDe`). Vacío o ausente = no la toca ninguna.
   */
  reasignacion?: { entradas: Miembro[]; salidas: Miembro[] };
}

/** La identidad del catálogo instalado con ese id (las de los dominios llegan al registrarse). */
const relacionPorId = (id: string): Relacion | undefined => relaciones().find((r) => r.id === id);

/**
 * El `Derivado` de un campo en una ubicación, si el solver lo movió EN EL PERIODO
 * que se mira. Misma precedencia que los overrides: el del periodo manda; si no lo
 * hay, el que no lleva periodo (histórico, vale para todos). El de OTRO periodo no
 * cuenta: la ficha diría «calculado» de una celda que `origenDeCampo` pinta real.
 */
function derivadoDe(
  version: VersionEscenario | null,
  codigo: string,
  campo: CampoKey,
  periodo: string | null | undefined,
): Derivado | null {
  const delCampo = version?.derivados[codigo]?.filter((d) => d.campo === campo) ?? [];
  return (
    (periodo != null ? delCampo.find((d) => d.periodo === periodo) : undefined) ??
    delCampo.find((d) => d.periodo == null) ??
    null
  );
}

function versionDe(ctx: CtxLinaje): LinajeVersion | undefined {
  const v = ctx.version;
  if (!v) return undefined;
  const padre = padreDe(v);
  return {
    id: v.id,
    label: v.label,
    ...(padre !== null ? { derivaDe: ctx.versionsById?.get(padre)?.label ?? padre } : {}),
    ...(ctx.escenario ? { escenario: ctx.escenario } : {}),
  };
}

/** Modo de agregación de un campo, cuando se conoce (los electorales se suman). */
function modoDe(campo: CampoKey): { modo: ModoAgregacion; peso?: string } {
  const clave = codigoIndicador(campo);
  if (!clave) return { modo: "suma" };
  // El campo lleva la clave EFECTIVA: la regla depende de la expresión.
  const { codigo, dimensiones } = partirClaveEfectiva(clave);
  const agg = indicadorAgg(codigo, dimensiones);
  return agg.modo === "media_ponderada"
    ? { modo: "media_ponderada", peso: agg.peso }
    : { modo: agg.modo };
}

/**
 * Árbol de linaje de un valor. `profundidad` corta la recursión de los operandos:
 * el catálogo de relaciones es finito y acíclico por construcción, pero un campo
 * derivado cuyos operandos son a su vez derivados encadena, y la ficha solo
 * necesita bajar hasta donde el usuario va a mirar.
 */
export function construirLinaje(ctx: CtxLinaje, profundidad = 3, locale: Locale = "es"): Linaje {
  const origen = origenEnCadena(ctx.version, ctx.codigo, ctx.versionsById ?? new Map());
  const serie = ctx.serie ?? ctx.seriesPorCampo?.get(ctx.campo) ?? null;
  const licencia = ctx.licencia ?? serie?.fuente.licencia.flags ?? null;
  return {
    campo: ctx.campo,
    etiqueta: campoLabel(ctx.campo, locale),
    valor: ctx.valor,
    unidad: serie?.unidad ?? null,
    origen,
    version: versionDe(ctx),
    calculo: calculoDe(ctx, serie, profundidad, locale),
    ...(licencia ? { licencia } : {}),
    ...(ctx.reasignacion && (ctx.reasignacion.entradas.length > 0 || ctx.reasignacion.salidas.length > 0)
      ? { reasignacion: ctx.reasignacion }
      : {}),
  };
}

function calculoDe(ctx: CtxLinaje, serie: SerieProcedencia | null, profundidad: number, locale: Locale): Calculo {
  const { campo, codigo, version } = ctx;

  // 1. ¿Lo movió el solver? Es lo más específico que se puede decir, y tiene
  //    precedencia porque implica que hubo una edición que lo provocó.
  const derivado = derivadoDe(version, codigo, campo, ctx.periodo);
  if (derivado) {
    const rel = derivado.relacion ? relacionPorId(derivado.relacion) : undefined;
    const operandos: Linaje[] = profundidad <= 0
      ? []
      : Object.entries(derivado.operandos).map(([c, v]) =>
          construirLinaje(
            { ...ctx, campo: c, valor: v, serie: ctx.seriesPorCampo?.get(c) ?? null },
            profundidad - 1,
            locale,
          ),
        );
    return {
      tipo: "formula",
      relacionId: derivado.relacion,
      // Sin relación conocida (escenario guardado antes del schema 3) se dice que
      // no se sabe, en vez de escoger la primera identidad en la que el campo
      // aparece: para `votantes` hay dos y solo una lo movió.
      formula: rel ? formulaDe(rel, campo, locale) : null,
      label: rel ? etiquetaRelacion(rel, locale) : null,
      k: derivado.k,
      operandos,
    };
  }

  // 2. ¿Lo escribió el usuario en esta simulación?
  if (version && valorEditado(version, codigo, campo, ctx.periodo)) {
    return { tipo: "editado", fijado: version.fijados.includes(campo) };
  }

  // 3. ¿Lo impidió la licencia? Va antes que «agregado» y «reconstruido» porque
  //    es la razón de que NO haya ninguno de los dos: la pieza que falta no se
  //    puede derivar, y decir «suma de N ubicaciones» de un hueco sería mentir.
  if (esBloqueado(ctx.procedencia)) {
    return { tipo: "bloqueado", motivo: "no_derivable", fuente: ctx.procedencia.fuente ?? null, serie };
  }

  // 4. ¿Es un agregado explícito de un conjunto de ubicaciones?
  if (ctx.agregado) {
    return { tipo: "agregado", ...modoDe(campo), ...ctx.agregado };
  }

  // 4. ¿Se completó desde las ubicaciones de un nivel inferior?
  if (esReconstruido(ctx.procedencia)) {
    const p = ctx.procedencia;
    const detalle: Reconstruido = {
      nivelOrigen: p.nivelOrigen,
      nHijos: p.nHijos,
      nHijosTotal: p.nHijosTotal,
      ...(p.coberturaPeso != null ? { coberturaPeso: p.coberturaPeso } : {}),
    };
    return { tipo: "reconstruido", detalle, ...modoDe(campo), serie };
  }

  // 4c. ¿Se aproximó por proxy en el escenario? Va antes del repartido: es lo último que
  //     se le hizo al valor, y lo que explica que exista.
  if (esAproximado(ctx.procedencia)) {
    const { tipo: _t, ...detalle } = ctx.procedencia;
    void _t;
    return { tipo: "aproximado", detalle, serie };
  }

  // 4b. ¿Se repartió desde las fronteras actuales (143)? Por la procedencia del dato o,
  //     sin ella (la ficha aún sin el sidecar), por la marca de la serie: nunca debe
  //     caer en «observado».
  if (esRepartido(ctx.procedencia) || serie?.calculo === "repartido") {
    const p = esRepartido(ctx.procedencia) ? ctx.procedencia : null;
    const detalle: Repartido | null = p
      ? {
          metodo: p.metodo, cobertura: p.cobertura, nOrigenes: p.nOrigenes,
          ...(p.origenes ? { origenes: p.origenes } : {}),
          ...(p.proxy ? { proxy: p.proxy } : {}),
        }
      : null;
    return { tipo: "repartido", detalle, serie };
  }

  // 5. ¿La serie que lo sirve está calculada en la ingesta? Va ANTES que
  //    «observado» porque es el mismo camino —el dato viene de una serie de la
  //    BD— pero la afirmación es distinta: decir «observado» de un PIB que nadie
  //    publicó sería exactamente la mentira que el linaje existe para evitar.
  if (serie?.calculo === "derivado" && serie.derivacion) {
    return {
      tipo: "derivado_en_origen",
      formula: serie.derivacion.formula,
      operandos: serie.derivacion.operandos,
      ...(serie.derivacion.factor != null ? { factor: serie.derivacion.factor } : {}),
      serie,
    };
  }

  // 6. Observado. `serie` puede ser null si aún no se ha pedido la ficha: la UI
  //    distingue «no lo sabemos todavía» de «no hay fuente registrada».
  if (codigoIndicador(campo)) return { tipo: "observado", serie };

  // 6b. Un campo de un dominio también es observado: lo publica la fuente de lo que sirve su dominio,
  //     aunque no tenga serie. Sin ella caería en «desconocido», que sería falso.
  if (ctx.dominio) return { tipo: "observado", serie: null, dominio: ctx.dominio };

  return { tipo: "desconocido" };
}

/**
 * ¿El usuario escribió este campo a mano en esta ubicación? Un indicador se edita
 * por periodo (`pib@2015`): se pregunta por el que se mira, con la clave pelada
 * valiendo para todos.
 */
function valorEditado(
  version: VersionEscenario,
  codigo: string,
  campo: CampoKey,
  periodo: string | null | undefined,
): boolean {
  const cod = codigoIndicador(campo);
  if (cod) return tieneOverride(version.indicadores[codigo], cod, periodo);
  // Un campo de dominio, por el canal de sus operaciones (con una elección, la participación).
  return campoEditadoPorDominio(version, codigo, campo) === true;
}

// ── Texto ────────────────────────────────────────────────────────────────────

/**
 * Resumen de una línea del linaje. Punto ÚNICO del que salen los textos cortos de
 * todas las superficies, igual que `describirProcedencia` para el eje territorial:
 * si la Tabla y el Inspector escribieran cada uno el suyo, acabarían diciendo
 * cosas distintas del mismo número.
 */
export function describirLinaje(l: Linaje, nombreDe?: (m: Miembro) => string, locale: Locale = "es"): string {
  const partes = [describirCalculo(l.calculo, locale)];
  // El ajuste va pegado al cálculo: es una precisión de CÓMO se compuso el valor, no una
  // circunstancia del escenario (que va al final). Sin `nombreDe` se dicen los códigos.
  if (l.reasignacion) {
    const nombre = nombreDe ?? ((m: Miembro) => m.codigo);
    const cambios = [
      ...l.reasignacion.entradas.map((m) => `+${nombre(m)}`),
      ...l.reasignacion.salidas.map((m) => `\u2212${nombre(m)}`),
    ];
    if (cambios.length > 0) partes.push(t("nucleo.linaje.ajustado", { cambios: cambios.join(", ") }, locale));
  }
  // Copyleft se MARCA, no se aísla: un agregado, una reconstrucción o una fórmula
  // con una pieza CC BY-SA lo dice; un valor observado lo lleva en su ficha.
  if (esCopyleft(l.licencia) && ES_DERIVACION.has(l.calculo.tipo)) {
    partes.push(t("nucleo.linaje.derivado", { licencia: etiquetaCopyleft(null) }, locale));
  }
  if (l.origen !== "real") partes.push(rotuloDeOrigen(l.origen, locale));
  if (l.version) {
    partes.push(
      l.version.escenario
        ? t("nucleo.linaje.escenario", { nombre: l.version.escenario.nombre, version: l.version.escenario.version }, locale)
        : t("nucleo.linaje.simulacion", { label: l.version.label }, locale),
    );
  }
  return partes.join(" · ");
}

/** Tipos de cálculo que son obras DERIVADAS de sus piezas (a efectos de copyleft). */
const ES_DERIVACION = new Set<Calculo["tipo"]>(["reconstruido", "repartido", "aproximado", "agregado", "formula"]);

export function describirCalculo(c: Calculo, locale: Locale = "es"): string {
  switch (c.tipo) {
    case "observado": {
      const base = t(c.dominio?.claveRotulo ?? "nucleo.linaje.observado", undefined, locale);
      const fuente = c.serie?.fuente ?? c.dominio?.fuente ?? null;
      return fuente ? `${base} · ${nombreFuente(fuente)}` : base;
    }
    case "derivado_en_origen": {
      // Se nombra la fuente igual que en «observado» porque los operandos SÍ son
      // suyos: lo que no es suyo es la cuenta.
      const base = t("nucleo.linaje.ingesta", { formula: c.formula }, locale);
      return c.serie ? `${base} · ${nombreFuente(c.serie.fuente)}` : base;
    }
    case "reconstruido": {
      const d = c.detalle;
      return t("nucleo.linaje.reconstruido", { n: d.nHijos, total: d.nHijosTotal }, locale);
    }
    case "repartido": {
      // Sin el detalle no se sabe con qué pesos: no se afirma «por área». Con el proxy
      // (149) se nombra la serie: «Repartido por población de 2014 (Eurostat)…».
      const arranque = c.detalle
        ? (arranqueReparto(c.detalle, locale) ??
          (c.detalle.metodo === "area" ? t("nucleo.procedencia.arranque.area", undefined, locale) : undefined))
        : undefined;
      const base = t(
        "nucleo.linaje.repartido",
        { arranque: arranque ?? t("nucleo.procedencia.arranque.generico", undefined, locale) },
        locale,
      );
      return c.serie ? `${base} · ${nombreFuente(c.serie.fuente)}` : base;
    }
    case "aproximado": {
      const base = t("nucleo.linaje.aproximado", { proxy: c.detalle.proxy.rotulo }, locale);
      return c.serie ? `${base} · ${nombreFuente(c.serie.fuente)}` : base;
    }
    case "agregado":
      return t(c.modo === "media_ponderada" ? "nucleo.linaje.media" : "nucleo.linaje.suma", { n: c.nMiembros }, locale);
    case "formula":
      return c.formula
        ? t("nucleo.linaje.calculado", { formula: c.formula }, locale)
        : t("nucleo.linaje.calculadoRelacion", undefined, locale);
    case "bloqueado":
      return c.fuente
        ? t("nucleo.linaje.bloqueadoFuente", { fuente: c.fuente }, locale)
        : t("nucleo.linaje.bloqueado", undefined, locale);
    case "editado":
      return t(c.fijado ? "nucleo.linaje.editadoFijado" : "nucleo.linaje.editado", undefined, locale);
    case "desconocido":
      return t("nucleo.linaje.desconocido", undefined, locale);
  }
}

/** Nombre con el que se cita una fuente: el proveedor, y si no, el dataset. */
export function nombreFuente(f: FuenteDataset): string {
  return f.proveedor ?? f.nombre ?? f.sourceId;
}

/**
 * Crédito exigible de una fuente, o `null` si no lo exige. Lo usa la atribución de
 * la interfaz, que debe salir de la BD y no de un literal escrito a mano.
 *
 * Una fuente copyleft lleva su marca en el propio crédito («… (CC BY-SA)»): el
 * crédito se quema en el PNG y encabeza el CSV, y es ahí donde la condición de
 * «compartir igual» tiene que viajar con el dato.
 */
export function creditoDe(f: FuenteDataset): string | null {
  if (!f.licencia.requerida) return null;
  const base = f.licencia.atribucion ?? nombreFuente(f);
  if (!esCopyleft(f.licencia.flags)) return base;
  // Por su identificador SPDX si lo tiene (una capa con licencia propia); si no, por el texto.
  const marca = `(${etiquetaCopyleft(f.licenciaSpdx ?? f.licencia.texto)})`;
  return base.includes(marca) ? base : `${base} ${marca}`;
}

/**
 * Texto único de una licencia clasificada: los ejes que importan para decidir, en
 * el orden en que se leen. Punto ÚNICO, como `describirLinaje`: ficha, catálogo,
 * Gestor e Inspector dicen lo mismo del mismo flag.
 */
export function describirLicencia(
  f: FlagsLicencia | null | undefined,
  texto?: string | null,
  locale: Locale = "es",
): string {
  if (!f || f.clasificacion === null) return t("nucleo.licencias.sinClasificar", undefined, locale);
  const partes: string[] = [];
  if (texto) partes.push(texto);
  partes.push(
    t(
      f.redistribuible === true
        ? "nucleo.linaje.licencia.redistribuible"
        : f.redistribuible === false
          ? "nucleo.licencias.noRedistribuible"
          : "nucleo.linaje.licencia.redistribucionNoConsta",
      undefined,
      locale,
    ),
  );
  partes.push(
    t(
      puedeDerivar(f)
        ? "nucleo.linaje.licencia.derivable"
        : f.derivable === false
          ? "nucleo.licencias.noDerivable"
          : "nucleo.linaje.licencia.derivacionNoConsta",
      undefined,
      locale,
    ),
  );
  partes.push(
    t(
      f.comercial === true
        ? "nucleo.linaje.licencia.comercial"
        : f.comercial === false
          ? "nucleo.licencias.sinUsoComercial"
          : "nucleo.linaje.licencia.comercialNoConsta",
      undefined,
      locale,
    ),
  );
  if (esCopyleft(f)) partes.push(t("nucleo.linaje.licencia.copyleft", { licencia: etiquetaCopyleft(texto) }, locale));
  partes.push(
    licenciaConfirmada(f)
      ? t("nucleo.linaje.licencia.conEvidencia", undefined, locale)
      : f.clasificacion === "inferida"
        ? t("nucleo.linaje.licencia.clasificacionInferida", undefined, locale)
        : f.clasificacion === "manual"
          ? t("nucleo.linaje.licencia.clasificacionManual", undefined, locale)
          : t("nucleo.linaje.licencia.clasificacion", { clasificacion: f.clasificacion }, locale),
  );
  return partes.join(" · ");
}

/** El crédito de la fuente que sirvió una serie. */
export function atribucionDe(s: SerieProcedencia): string | null {
  return creditoDe(s.fuente);
}

/**
 * ¿La licencia de esta fuente está POR CONFIRMAR? Desde el Bloque 5 significa que
 * su clasificación no sale de un texto citable (`clasificacion !== 'evidencia'`):
 * inferida, manual o sin clasificar. Antes era un proxy por `ingestion_status`, que
 * dejó de valer el día que una fuente activa fue CC BY-SA con evidencia y la
 * fuente de todo lo electoral siguió `candidate` con condiciones sin verificar.
 */
export function licenciaPorConfirmar(f: { licencia: { flags: FlagsLicencia | null } }): boolean {
  return !licenciaConfirmada(f.licencia.flags);
}

/**
 * El basemap no está en la BD: son teselas de un tercero, no un dato ingerido, y su
 * crédito lo exige la licencia de OpenStreetMap igual que si fuera una imagen de
 * fondo. Es la ÚNICA atribución que sigue escrita a mano, y a propósito. Incluye el
 * relieve (`lib/map/geografiaBase.ts`): el sombreado de Natural Earth (dominio público,
 * se cita por cortesía) y el modelo de elevación de AWS Terrain Tiles, cuyas fuentes
 * (SRTM, GMTED, ETOPO1…) piden atribución.
 */
export function creditoBasemap(locale: Locale = "es"): string {
  return t("nucleo.linaje.creditoBasemap", undefined, locale);
}

/** @deprecated usa creditoBasemap(locale) */
export const CREDITO_BASEMAP = creditoBasemap("es");

/**
 * Los créditos de lo que hay en pantalla, en el orden en que se citan: geometría
 * del nivel, lo que acredita el dominio que se mira (con una elección, sus resultados),
 * fuentes del dato activo y el basemap. Es pura a propósito — quién la pinta (barra
 * inferior, leyenda del mapa) no debe poder cambiar A QUIÉN se acredita.
 *
 * Una fuente ya citada por otra vía no se repite: el INE puede servir a la vez la
 * cartografía seccionada y el indicador activo.
 */
export function componerCreditos(
  v: {
    geom?: FuenteDataset | null;
    /**
     * Las líneas del dominio que se mira (`InterfazDominio.creditos`), ya escritas y en su
     * orden: con una elección, la de sus resultados y la del índice por el que se llegó a su
     * fuente primaria.
     */
    dominio?: readonly string[] | null;
    fuentes?: FuenteDataset[] | null;
  },
  locale: Locale = "es",
): string[] {
  const out: string[] = [];
  if (v.geom?.licencia.requerida) out.push(t("nucleo.linaje.creditoGeometrias", { fuente: nombreFuente(v.geom) }, locale));
  out.push(...(v.dominio ?? []));
  for (const f of v.fuentes ?? []) {
    const credito = creditoDe(f);
    if (credito && !out.some((c) => c.endsWith(credito))) out.push(credito);
  }
  out.push(creditoBasemap(locale));
  return out;
}
