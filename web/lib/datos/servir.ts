// ─────────────────────────────────────────────────────────────────────────────
// `servirDatos(peticion)`: la ruta general del dato entera, sin HTTP (generalización, fase 4, D2).
// Es lo que llaman `GET /api/datos` y, después, el adaptador de `/api/indicadores` (D3), las facetas
// y el SEO (D4, D5). Orquesta, en este orden:
//
//   1. el contexto (`contexto.ts`): el ámbito, su cartografía, el nivel y las ubicaciones de `u=` con
//      SU nivel; los metadatos del dato (alias, regla de agregación, expresión por defecto);
//   2. por medida y por nivel (el pedido y el de cada grupo de `u=`), lo que se sirve
//      (`resolver.ts`): edición, variante, frecuencia y periodos, año a año. La resolución NUNCA
//      depende de `u=` (solo de la medida, el nivel, el camino del ámbito, el eje y la regla);
//   3. la licencia (`licencia.ts`): 451 si todo lo que tiene dato está bloqueado;
//   4. el tope (`tope.ts`): las celdas estimadas antes de leer, y el turno si es grande;
//   5. la lectura (`leer.ts`) o la reconstrucción (`rollup.ts`) de cada plan, volcada por lotes en
//      las columnas de la respuesta (`RespuestaDatos`, `lib/core/datos.ts`).
//
// Un fallo de la BD sube tal cual (la ruta da 503): nunca una respuesta a medias.
//
// LA HERENCIA (`herencia.ts`): donde la regla nueva cambiaría lo que hoy se ve, se sirve lo de hoy con un
// interruptor encendido por defecto. Desde D6a también lo que hasta entonces hacía el adaptador de
// `/api/indicadores` antes y después de llamar aquí (`resolverConHerencia`, `respuestaSinNivel`, y lo que
// se declaraba en `MedidaEnNivel.hoy`): la misma petición da lo mismo por `/api/datos` (el punto único) y
// por la ruta vieja.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { filasEnteras } from "@/lib/errorBd";
import { asegurarMetaDato } from "@/lib/catalogo/metaDatoServidor";
import type { BBox } from "@/lib/core/bbox";
import { claveDeEntidad } from "@/lib/core/clave";
import type { Categoria } from "@/lib/core/categoria";
import {
  claveDePedida,
  estadoDeMedida,
  urlDatos,
  VERSION_DATOS,
  type CapturaServida,
  type ErrorPeticion,
  type EjePedido,
  type MedidaEnNivel,
  type MedidaPedida,
  type MedidaServida,
  type PeriodoServido,
  type PeticionDatos,
  type ProcedenciaSerie,
  type RespuestaDatos,
  type SerieServida,
  type UbicacionServida,
  type ValorDeEje,
} from "@/lib/core/datos";
import { esAutocompletable } from "@/lib/core/indicadores";
import { combinarFlagsDe, type FlagsLicencia } from "@/lib/core/licencias";
import { esAlias, metaIndicador, resolverAlias } from "@/lib/core/metaDato";
import type { Procedencia } from "@/lib/core/procedencia";
import type { SustitucionReferencia } from "@/lib/core/resolucionFuente";
import { FRECUENCIA_DE_DIA } from "@/lib/core/respuestaIndicadores";
import { anioDeFecha, intervaloDePeriodo, tiempoDeAnio, type Frecuencia, type ReglaTiempo } from "@/lib/core/tiempo";
import type { FuenteDataset, LicenciaConsulta, SerieDerivacion } from "@/lib/types";
import {
  aliasDe,
  cartografiaConCanonicas,
  leerContexto,
  leerGeoCatalogo,
  localEnProfundidad,
  profundidadDeNivel,
  type ContextoDatos,
  type GeoCatalogo,
} from "./contexto";
import { consultaLectura, filasEnLotes, repartosDe, type FiltroUbicaciones } from "./leer";
import {
  enEscaleraDeHoy,
  entidadesFueraDeLaJerarquiaDe,
  esRaizDeEscaleraDeHoy,
  herenciaCon,
  peldanosDeHoy,
  type Herencia,
} from "./herencia";
import { edicionDeHoy, frecuenciaDeDia, licenciaDeEdicion, nivelDelDatoDeHoy, referenciaDeHoy, resolucionSinNivel } from "./hoy";
import { resueltoSinFiltroDeFuente } from "./sinFiltroDeFuente";
import { comprobarLicencia, type AnioDecidido } from "./licencia";
import {
  esDeDominio,
  entidadesDondeLeer,
  erroresDesglose,
  filasDeProveedor,
  LecturaConjunta,
  loteDe,
  MedidaDeDominioApagado,
  autocompletable,
  prepararProveedores,
  proveedorDeDominio,
  PROVEEDOR_OBSERVACION,
  type CeldaProveedor,
  type DondeLeer,
  type EdicionDisponible,
  type Proveedor,
  type ProveedorDatos,
  type ProveedorRegistrado,
  type UnidadFueraDeCartografia,
} from "./proveedores";
import { claveTextos } from "./orden";
import {
  fichaIndicador,
  medidaEnNivelDe,
  resolverDisponible,
  resolverEnNivel,
  type EdicionInfo,
  type FichaIndicador,
  type PlanLectura,
  type ResueltoEnNivel,
} from "./resolver";
import { cerrarFila, codigosDe, consultaRollup, nivelesConDato, type FilaRollup, type Peldano } from "./rollup";
import { comprobarTope, conTurno, unidadesEn } from "./tope";
import { entidadesEnBbox } from "@/lib/territorios/geometria";

type Textos = Record<string, string>;

/** Lo que se le puede pedir a `servirDatos` por dentro (nunca desde la URL: la URL canónica no cambia). */
export interface OpcionesServir {
  /** Los interruptores de la herencia (`herencia.ts`); por defecto, lo de hoy. */
  herencia?: Partial<Herencia>;
  /**
   * Una entrada de `series` por `fuente_serie` (con su id) aunque no se pida `procedencia=1`, sin el
   * resto de la procedencia: lo que necesita el adaptador de `/api/indicadores` (D3) para dar el
   * `serieId` de cada fila. Sin esto (y sin procedencia), `series` va agrupada por edición.
   */
  detalleSeries?: boolean;
  /**
   * Las filas leídas (no las reconstruidas, que ya van así) por su código guardado y luego por
   * entidad, en la colación de la BD: el orden de `/api/indicadores`, que su adaptador (D3) conserva
   * para que la misma petición dé el mismo cuerpo y la misma ETag. Sin esto, por entidad.
   */
  ordenPorCodigo?: boolean;
  /**
   * Los proveedores de los dominios (`proveedoresDeDatos`, `lib/dominios/servidor.ts`; fase 5, P1),
   * que pasa la ruta: el núcleo no importa dominios. Sin ellos, todo es de `indicadores.observacion`.
   */
  proveedores?: readonly ProveedorRegistrado[];
}

/** Un error de la petición que no es de la BD: 400, 404 o 503 (sin metadatos), con su cuerpo. */
export class ErrorDatos extends Error {
  constructor(
    readonly estado: 400 | 404 | 503,
    readonly cuerpo: { error: string; message?: string; errores?: readonly ErrorPeticion[]; tope?: number },
    readonly reintentar = false,
  ) {
    super(`${estado} ${cuerpo.error}: ${cuerpo.message ?? ""}`);
    this.name = "ErrorDatos";
  }
}

/** Un grupo de ubicaciones de un nivel: el nivel pedido en el ámbito, o las de `u=` de un nivel. */
interface Grupo {
  nivel: string;
  cartografia: string;
  /** De la raíz a la ubicación o al ámbito: quién manda en `nivel_local`. */
  cadena: number[];
  profundidad: number | null;
  /** Lectura sin reconstruir. */
  filtro: FiltroUbicaciones;
  /** Reconstrucción: dónde suben las aristas (todo, o lo que cuelga de unas unidades). */
  filtroRollup: FiltroUbicaciones;
  /** Solo estas entidades en la salida (las de `u=`), o todas. */
  salida: number[] | null;
  /** La clave con la que se sirve una entidad del grupo. */
  claveDe: (entidad: number) => string;
  /** Es el grupo del nivel pedido (no uno de `u=`). */
  principal: boolean;
  /** Las ubicaciones estimadas (para el tope). */
  estimadas: () => Promise<number>;
}

/** Lo resuelto de una medida: su pedida, su indicador vivo, su expresión y cada nivel. */
interface MedidaResuelta {
  pedida: MedidaPedida;
  /** De dónde sale su dato (fase 5, P1): `observacion` o un proveedor de dominio. */
  proveedor: Proveedor;
  clave: string;
  indicador: string;
  dimensiones: Textos | undefined;
  ficha: FichaIndicador;
  porNivel: Map<string, ResueltoEnNivel>;
  /** Lo que hoy declaraba la ruta vieja de cada nivel (herencia), si algo. */
  hoy: Map<string, HoyEnNivel>;
  /**
   * Las entidades del nivel pedido cuando no está en la cartografía y las da el proveedor de la
   * medida (`entidadesFueraDeCartografia`: las mesas de una sección), o nada.
   */
  fueraDeCartografia?: readonly UnidadFueraDeCartografia[];
}

/** Lo que hoy declaraba la ruta vieja de una medida en un nivel (va a `MedidaEnNivel.hoy`). */
interface HoyEnNivel {
  /** Herencia `licenciaComoHoy`: la licencia con filas y sin filas. */
  licencia?: { conFilas: LicenciaConsulta | null; sinFilas: LicenciaConsulta | null };
  /** Herencia `datasetQueNoAplicaSinFiltro`: el periodo que se ecoaba. */
  periodo?: string | null;
}

/** Lo que entra a resolver una medida en el nivel de un grupo, con la herencia. */
interface EntradaConHerencia {
  medida: { pedida: MedidaPedida; indicador: string; dimensiones: Textos | undefined };
  ficha: FichaIndicador;
  grupo: Grupo;
  ctx: ContextoDatos;
  eje: EjePedido;
  /** `completar` en este nivel, ya con la herencia `completarSoloEnEscaleraDeHoy`. */
  completar: boolean;
  /** `completar` tal como se pidió (la licencia y la edición de hoy lo miran así). */
  pedidoCompletar: boolean;
  escalera: Peldano[];
  regla: ReglaTiempo;
  /** El `margen` de `regla=vigente` pedido (años), si se pidió. */
  margen?: number;
  herencia: Herencia;
  soloPeriodos?: { frecuencia: Frecuencia; etiquetas: readonly string[] };
}

/** La medida sin la frecuencia pedida. */
function sinFrecuencia(m: MedidaPedida): MedidaPedida {
  const { frecuencia: _fuera, ...resto } = m;
  void _fuera;
  return resto;
}

/**
 * Lo resuelto de una medida en el nivel de un grupo (`resolverEnNivel`), con la herencia que hasta D6a
 * aplicaba el adaptador de `/api/indicadores` antes o después de `servirDatos` (`herencia.ts`, cada
 * punto con su interruptor): la referencia de la época decidida antes (`referenciaComoHoy`), la
 * etiqueta (`etiquetaComoHoy`), la edición fijada sin año (`edicionFijadaSinAnio`), el dataset que no
 * aplica (`datasetQueNoAplicaSinFiltro`, solo en el grupo del nivel pedido: su lectura no mira el
 * ámbito) y la licencia que se declaraba (`licenciaComoHoy`).
 */
async function resolverConHerencia(e: EntradaConHerencia): Promise<{ resuelto: ResueltoEnNivel; hoy: HoyEnNivel | null }> {
  const { medida: m, ficha, grupo: g, herencia, eje, completar } = e;
  const agregable = completar && esAutocompletable(m.indicador, m.dimensiones);
  // La referencia de la época de hoy: con los niveles de debajo de la escalera de hoy. Su expresión
  // (`dims`) es la de la licencia y la edición de hoy; el resolvedor sigue recibiendo la pedida (la
  // sustitución que él decide va dentro de cada `resolucion`, como hoy) y la que se DICE es esta.
  let dims = m.dimensiones;
  let referencia: SustitucionReferencia | null = null;
  if (herencia.referenciaComoHoy) {
    const r = await referenciaDeHoy(ficha, { indicador: m.indicador, dimensiones: dims, variante: m.pedida.variante }, g.nivel, agregable);
    dims = r.dimensiones;
    referencia = r.referencia;
  }
  // La etiqueta de hoy: un corte con día y la frecuencia de la etiqueta (la de un día, `FRECUENCIA_DE_DIA`).
  const etiqueta = herencia.etiquetaComoHoy && eje.tipo === "corte" && eje.tiempo.instante !== null && eje.tiempo.anio !== null
    && m.pedida.frecuencia
    ? { dia: eje.tiempo.instante, anio: eje.tiempo.anio, frecuencia: m.pedida.frecuencia }
    : null;
  let pedida = m.pedida;
  if (etiqueta) {
    // La frecuencia de la etiqueta no elige series: hoy se servía la de defecto, salvo un día, que va
    // en la frecuencia de la serie que lo tiene.
    const delDia = etiqueta.frecuencia === FRECUENCIA_DE_DIA ? frecuenciaDeDia(ficha, etiqueta.dia, g.nivel) : null;
    pedida = delDia ? { ...m.pedida, frecuencia: delDia } : sinFrecuencia(m.pedida);
  }
  // Sin año, la edición fijada (`fuente`) o la del `dataset`: la de hoy (`edicionDeHoy`).
  const sinAnio = eje.tipo === "corte" && eje.tiempo.anio === null;
  const hoyEd = sinAnio && (m.pedida.fuente || m.pedida.dataset)
    && (herencia.edicionFijadaSinAnio || herencia.datasetQueNoAplicaSinFiltro)
    ? await edicionDeHoy(ficha, dims, m.pedida, e.pedidoCompletar ? null : g.nivel)
    : undefined;
  // Un `dataset` sin ninguna edición con la expresión no filtraba nada.
  const noAplica = hoyEd === null && !m.pedida.fuente;
  const sinFiltro = noAplica && herencia.datasetQueNoAplicaSinFiltro && g.principal
    ? await resueltoSinFiltroDeFuente({
        ficha, dimensiones: dims, referencia, variante: m.pedida.variante, nivel: g.nivel, pideCompletar: completar, agregable,
      })
    : null;

  const autocompletable = esAutocompletable(m.indicador, m.dimensiones);
  const sinCompletar = !completar ? null : !autocompletable ? "no_agregable" : e.escalera.length === 0 ? "sin_escalera" : null;
  // Herencia: `completar` en un nivel de la escalera de hoy ordena por la preferencia comodín.
  const comodin = herencia.completarPorComodin && completar && autocompletable && await enEscaleraDeHoy(g.nivel);
  const resolver = (pd: MedidaPedida, ejeR: EjePedido) => resolverEnNivel({
    pedida: pd,
    indicador: m.indicador,
    dimensiones: m.dimensiones,
    nivel: g.nivel,
    alias: aliasDe(e.ctx.geo, g.nivel),
    debajo: completar && sinCompletar === null ? e.escalera.map((x) => x.nivel) : [],
    sinCompletar,
    pideCompletar: completar,
    comodin,
    frecuenciaUltima: herencia.frecuenciaPorUltimoPeriodo,
    resolucionHoy: herencia.resolucionComoHoy,
    ...(e.margen !== undefined ? { margenVigente: e.margen } : {}),
    camino: e.ctx.ambito.camino,
    eje: ejeR,
    regla: e.regla,
    ...(e.soloPeriodos ? { soloPeriodos: e.soloPeriodos } : {}),
  });
  let resuelto = sinFiltro ? sinFiltro.resuelto : await resolver(pedida, eje);
  // Si lo servido no es la etiqueta pedida (otra, o ninguna), hoy se resolvía el AÑO y se servía el
  // último periodo de ese año. Lo que entero niega la licencia no se reintenta: es un 451, como hoy.
  if (etiqueta) {
    const bloqueada = resuelto.decididos.length > 0 && resuelto.decididos.every((d) => d.bloqueo !== null);
    const p = resuelto.periodoServido;
    const esLaEtiqueta = !!resuelto.resolucion[etiqueta.anio]?.usada && p !== null && (etiqueta.frecuencia === FRECUENCIA_DE_DIA
      ? p === etiqueta.dia
      : resuelto.frecuencia === etiqueta.frecuencia && resuelto.inicioServido === etiqueta.dia);
    if (!esLaEtiqueta && !bloqueada) resuelto = await resolver(sinFrecuencia(m.pedida), { tipo: "corte", tiempo: tiempoDeAnio(etiqueta.anio) });
  }
  // Sin año, si se serviría (o se negaría) otra edición que la fijada o la del dataset: nada, y sin 451.
  if (herencia.edicionFijadaSinAnio && hoyEd !== undefined && !noAplica && resuelto.decididos.some((d) => d.sourceId !== hoyEd)) {
    resuelto = { ...resuelto, planes: [], decididos: [], bloqueados: {} };
  }
  if (herencia.referenciaComoHoy) resuelto = { ...resuelto, referencia };

  if (eje.tipo !== "corte" || (!herencia.licenciaComoHoy && !sinFiltro)) return { resuelto, hoy: null };
  const hoy: HoyEnNivel = sinFiltro ? { periodo: sinFiltro.periodo } : {};
  if (herencia.licenciaComoHoy) {
    // La de la edición que hoy la habría servido (la del año pedido, la fijada o la titular) sin filas;
    // con filas, la de la edición servida, toda (sin filtro de fuente, la de sin filas).
    const anio = eje.tiempo.anio;
    const res = anio !== null ? resuelto.resolucion[anio] : undefined;
    const delAnio = res ? ((res.usada ?? res.preferida)?.sourceId ?? null) : null;
    const sinFilas = licenciaDeEdicion(ficha, delAnio ?? await edicionDeHoy(ficha, dims, res ? {} : m.pedida, e.pedidoCompletar ? null : g.nivel));
    const plan = resuelto.planes[0];
    hoy.licencia = { sinFilas, conFilas: sinFiltro || !plan ? sinFilas : licenciaDeEdicion(ficha, plan.sourceId) };
  }
  return { resuelto, hoy };
}

/** La edición de un proveedor de dominio como la nombra la respuesta (`SerieServida`). */
function edicionInfo(ed: EdicionDisponible): EdicionInfo {
  return {
    sourceId: ed.sourceId, dataset: ed.dataset, nombre: ed.nombre ?? null, vintage: ed.vintage ?? null, estado: ed.estado ?? null,
    ...(ed.atribucion ? { atribucion: ed.atribucion } : {}),
  };
}

/**
 * Lo resuelto de una medida de un proveedor de dominio en el nivel de un grupo (fase 5, P1): lo que
 * tiene (`ProveedorDatos.periodos`) en el nivel y, con `completar`, en los de debajo, y desde ahí las
 * reglas del núcleo (`resolverDisponible`). `completar` y la escalera son los mismos que para cualquier
 * medida; la regla que dice si se agrega, la del proveedor. Sin la herencia de `observacion`.
 */
async function resolverDeProveedor(e: {
  medida: { pedida: MedidaPedida; indicador: string; dimensiones: Textos | undefined };
  proveedor: ProveedorDatos;
  grupo: Grupo;
  ctx: ContextoDatos;
  eje: EjePedido;
  completar: boolean;
  pideCompletar: boolean;
  escalera: Peldano[];
  regla: ReglaTiempo;
  margen?: number;
  soloPeriodos?: { frecuencia: Frecuencia; etiquetas: readonly string[] };
  /** Las ediciones que va diciendo el proveedor (las nombra la respuesta). */
  ediciones: Map<string, EdicionInfo>;
}): Promise<ResueltoEnNivel> {
  const { medida: m, proveedor, grupo: g } = e;
  const sinCompletar = !e.completar
    ? null
    : !autocompletable(proveedor, m.indicador, m.dimensiones) ? "no_agregable" : e.escalera.length === 0 ? "sin_escalera" : null;
  const debajo = e.completar && sinCompletar === null ? e.escalera.map((x) => x.nivel) : [];
  const disponible = await proveedor.periodos({
    medida: { pedida: m.pedida, indicador: m.indicador, dimensiones: m.dimensiones },
    niveles: [g.nivel, ...debajo],
    camino: e.ctx.ambito.camino,
  });
  for (const ed of disponible.ediciones) if (!e.ediciones.has(ed.sourceId)) e.ediciones.set(ed.sourceId, edicionInfo(ed));
  return resolverDisponible({
    pedida: m.pedida,
    indicador: m.indicador,
    dimensiones: m.dimensiones,
    nivel: g.nivel,
    debajo,
    sinCompletar,
    pideCompletar: e.pideCompletar,
    eje: e.eje,
    regla: e.regla,
    ...(e.margen !== undefined ? { margenVigente: e.margen } : {}),
    ...(e.soloPeriodos ? { soloPeriodos: e.soloPeriodos } : {}),
  }, disponible);
}

/**
 * Herencia `nivelSinDatoComoHoy`: la respuesta de un nivel que no es del dato, como la daba la ruta
 * vieja: cada medida sin series en él, con la resolución del año pedido (`sinDato`, en el orden de hoy
 * con la preferencia de ese nombre) y la licencia de la edición de hoy.
 */
async function respuestaSinNivel(
  p: PeticionDatos,
  nivel: string,
  medidas: readonly { pedida: MedidaPedida; indicador: string; dimensiones: Textos | undefined; proveedor: Proveedor }[],
  herencia: Herencia,
): Promise<RespuestaDatos> {
  const anio = p.eje.tipo === "corte" ? p.eje.tiempo.anio : null;
  const servidas: MedidaServida[] = [];
  for (const m of medidas) {
    // Una medida de dominio no tiene un «hoy» que declarar: sin serie en el nivel, sin más.
    if (esDeDominio(m.proveedor)) {
      const enNivel: MedidaEnNivel = { estado: "sin_serie_en_nivel", frecuencia: null, anioServido: null, periodoServido: null, resolucion: {}, cobertura: [] };
      servidas.push({
        clave: claveDePedida(m.pedida), pedida: m.pedida, indicador: m.indicador, dimensiones: m.dimensiones ?? {},
        estado: "sin_serie_en_nivel", porNivel: { [nivel]: enNivel },
      });
      continue;
    }
    const ficha = await fichaIndicador(m.indicador);
    const { dimensiones: dims, referencia } = herencia.referenciaComoHoy
      ? await referenciaDeHoy(ficha, { indicador: m.indicador, dimensiones: m.dimensiones, variante: m.pedida.variante }, nivel, false)
      : { dimensiones: m.dimensiones, referencia: null };
    const resolucion = anio !== null ? await resolucionSinNivel(ficha, m.pedida, dims, anio, referencia, nivel) : undefined;
    const delAnio = resolucion ? ((resolucion.usada ?? resolucion.preferida)?.sourceId ?? null) : null;
    const licencia = herencia.licenciaComoHoy
      ? licenciaDeEdicion(ficha, delAnio ?? await edicionDeHoy(ficha, dims, resolucion ? {} : m.pedida, p.completar ? null : nivel))
      : undefined;
    const enNivel: MedidaEnNivel = {
      estado: "sin_serie_en_nivel",
      frecuencia: null,
      anioServido: null,
      periodoServido: null,
      resolucion: resolucion && anio !== null ? { [anio]: resolucion } : {},
      cobertura: [],
      ...(referencia ? { referencia } : {}),
      ...(licencia !== undefined ? { hoy: { licencia } } : {}),
    };
    servidas.push({
      clave: claveDePedida(m.pedida),
      pedida: m.pedida,
      indicador: m.indicador,
      dimensiones: dims ?? {},
      estado: "sin_serie_en_nivel",
      porNivel: { [nivel]: enNivel },
    });
  }
  return { v: VERSION_DATOS, periodos: [], ubicaciones: [], series: [], medidas: servidas, filas: { s: [], p: [], v: [] } };
}

/** Los pisos de debajo de un nivel en su cartografía, contiguos (vacío = no se reconstruye). */
function escaleraDe(geo: GeoCatalogo, g: Pick<Grupo, "cartografia" | "cadena" | "profundidad">): Peldano[] {
  if (g.profundidad === null) return [];
  const out: Peldano[] = [];
  for (let d = g.profundidad + 1; ; d++) {
    const l = localEnProfundidad(geo, g.cartografia, d, g.cadena);
    if (!l) break;
    out.push({ nivel: l.nivel, profundidad: d, esquema: geo.niveles.get(l.nivel)?.esquema ?? null, conMiembros: false });
  }
  // Del ámbito que declara la escalera solo cuelgan las unidades de su primer peldaño con hijas.
  for (const [i, p] of out.entries()) {
    const l = localEnProfundidad(geo, g.cartografia, p.profundidad, g.cadena)!;
    p.conMiembros = l.rel === 1 && i + 1 < out.length;
  }
  return out;
}

/** Los grupos de una petición: el nivel pedido en el ámbito y las ubicaciones de `u=` por nivel. */
function gruposDe(ctx: ContextoDatos, canonicas: boolean, fuera: readonly number[], enEncuadre: readonly number[] | null = null): Grupo[] {
  const out: Grupo[] = [];
  const { geo, ambito } = ctx;
  if (ctx.nivel !== null && enEncuadre !== null) {
    // Por el encuadre (`bbox`, fase 5, P6a4): solo las unidades del nivel que lo tocan, como una lista.
    const entidades = [...enEncuadre];
    out.push({
      nivel: ctx.nivel,
      cartografia: ctx.cartografia,
      cadena: ambito.camino,
      profundidad: profundidadDeNivel(geo, ctx.cartografia, ctx.nivel, ambito.camino),
      filtro: { tipo: "entidades", entidades },
      filtroRollup: { tipo: "entidades", entidades },
      salida: entidades,
      claveDe: claveDeEntidad,
      principal: true,
      estimadas: async () => entidades.length,
    });
  } else if (ctx.nivel !== null) {
    const nivel = ctx.nivel;
    const profundidad = profundidadDeNivel(geo, ctx.cartografia, nivel, ambito.camino);
    // Bajo un país (profundidad 0), por su `pais_id`; la lectura del nivel, solo su profundidad.
    // Herencia `entidadesFueraDeLaJerarquia`: con el ámbito raíz de su escalera, también las entidades
    // con dato que no cuelgan de nadie (`fuera`), como entidades sueltas del ámbito.
    const anclas = { tipo: "anclas", cartografia: ctx.cartografia, anclas: [ambito.unidad], entidades: [ambito.entidad, ...fuera],
      porPais: ambito.profundidad === 0, canonicas } as const;
    const filtro: FiltroUbicaciones = ambito.raiz ? { tipo: "todo" } : { ...anclas, profundidad };
    out.push({
      nivel,
      cartografia: ctx.cartografia,
      cadena: ambito.camino,
      profundidad,
      filtro,
      filtroRollup: ambito.raiz ? { tipo: "todo" } : anclas,
      salida: null,
      claveDe: claveDeEntidad,
      principal: true,
      estimadas: () => unidadesEn({
        cartografia: ctx.cartografia,
        profundidad,
        esquema: geo.niveles.get(nivel)?.esquema ?? null,
        anclas: ambito.raiz ? null : [ambito.unidad],
        ambitoAEsaProfundidad: !ambito.raiz && ambito.profundidad === profundidad,
      }),
    });
  }
  const porNivel = new Map<string, typeof ctx.ubicaciones>();
  for (const u of ctx.ubicaciones) {
    const k = `${u.nivel} ${u.cartografia ?? ctx.cartografia}`;
    porNivel.set(k, [...(porNivel.get(k) ?? []), u]);
  }
  for (const us of porNivel.values()) {
    const primera = us[0]!;
    const cartografia = primera.cartografia ?? ctx.cartografia;
    const claves = new Map(us.map((u) => [u.entidad, u.clave]));
    const entidades = [...claves.keys()];
    out.push({
      nivel: primera.nivel,
      cartografia,
      cadena: primera.cadena,
      profundidad: profundidadDeNivel(geo, cartografia, primera.nivel, primera.cadena),
      filtro: { tipo: "entidades", entidades },
      filtroRollup: { tipo: "anclas", cartografia, anclas: us.map((u) => u.unidad), entidades },
      salida: entidades,
      claveDe: (e) => claves.get(e) ?? claveDeEntidad(e),
      principal: false,
      estimadas: async () => entidades.length,
    });
  }
  return out;
}

/**
 * Las entidades del nivel pedido cuyo contorno toca `bbox` (fase 5, P6a4): las de la capa del encuadre,
 * por la misma regla y con los mismos topes que su geometría (`entidadesEnBbox`). Un nivel que no está
 * en la cartografía (las mesas) no tiene contorno: 400.
 */
async function entidadesDelEncuadre(ctx: ContextoDatos, bbox: BBox): Promise<number[]> {
  const profundidad = ctx.nivel !== null ? profundidadDeNivel(ctx.geo, ctx.cartografia, ctx.nivel, ctx.ambito.camino) : null;
  if (profundidad === null) {
    throw new ErrorDatos(400, { error: "bad_request", message: `bbox: el nivel ${ctx.nivel} no tiene contorno en la cartografía ${ctx.cartografia}` });
  }
  const r = await entidadesEnBbox({ ambito: ctx.ambito.clave, cartografia: ctx.cartografia, nivel: profundidad, bbox, fecha: null });
  if (!r.ok) throw new ErrorDatos(r.estado, { error: r.error, message: r.mensaje, ...(typeof r.detalle?.tope === "number" ? { tope: r.detalle.tope } : {}) });
  return r.entidades;
}

/**
 * El eje de las ubicaciones de `u=` de otro nivel en una ventana: el rango de los años de los periodos
 * servidos en el nivel pedido, y esas etiquetas para quien tenga su misma frecuencia. Sin periodos en el
 * nivel, una ventana vacía (nada que compartir).
 */
function ejeDeVentana(r: ResueltoEnNivel): { eje: PeticionDatos["eje"]; solo?: { frecuencia: Frecuencia; etiquetas: string[] } } {
  const anios = r.planes.flatMap((pl) => pl.anios);
  const etiquetas = r.planes.flatMap((pl) => pl.periodos);
  if (anios.length === 0 || !r.frecuencia) return { eje: { tipo: "rango", desde: 1, hasta: 1 }, solo: { frecuencia: "anual", etiquetas: [] } };
  return {
    eje: { tipo: "rango", desde: Math.min(...anios), hasta: Math.max(...anios) },
    solo: { frecuencia: r.frecuencia, etiquetas },
  };
}

/**
 * Lo que se pidió de una medida, con su proveedor y el alias resuelto (o un 404 si el indicador no
 * existe, o es de un dominio apagado). La de un proveedor de dominio no pasa por los alias del catálogo.
 */
function medidaViva(
  m: MedidaPedida,
  registro: readonly ProveedorRegistrado[],
): { indicador: string; dimensiones: Textos | undefined; proveedor: Proveedor } {
  try {
    const dom = proveedorDeDominio(m.indicador, registro);
    if (dom) return { indicador: m.indicador, dimensiones: m.dimensiones, proveedor: dom };
  } catch (e) {
    if (e instanceof MedidaDeDominioApagado) throw new ErrorDatos(404, { error: "not_found", message: e.message });
    throw e;
  }
  const { codigo, dimensiones } = esAlias(m.indicador)
    ? resolverAlias(m.indicador, m.dimensiones)
    : { codigo: m.indicador, dimensiones: m.dimensiones ?? null };
  if (!metaIndicador(codigo)) throw new ErrorDatos(404, { error: "not_found", message: `indicador desconocido: ${m.indicador}` });
  return { indicador: codigo, dimensiones: dimensiones ?? undefined, proveedor: PROVEEDOR_OBSERVACION };
}

/**
 * Sirve una petición ya validada (`leerPeticion`). Lanza `ErrorDatos` (400, 404, 503 sin metadatos),
 * `DemasiadasCeldas`, `SinTurno`, `LicenciaDenegada` o el error de la BD tal cual.
 */
export function servirDatos(p: PeticionDatos, opciones: OpcionesServir = {}): Promise<RespuestaDatos> {
  return servirDatosCon(p, async (r) => r, opciones);
}

/** Lo que acompaña a la respuesta: su URL canónica (`urlDatos` con cada token por lo que es). */
export interface InfoRespuesta {
  url: string;
}

/**
 * Como `servirDatos`, y además `conRespuesta(respuesta)` DENTRO del turno de las peticiones grandes:
 * la ruta serializa y comprime ahí, para que el pico de memoria de una grande (objeto, texto y gzip)
 * cuente en el semáforo.
 */
export async function servirDatosCon<T>(
  p: PeticionDatos,
  conRespuesta: (r: RespuestaDatos, info: InfoRespuesta) => Promise<T>,
  opciones: OpcionesServir = {},
): Promise<T> {
  const herencia = herenciaCon(opciones.herencia);
  const meta = await asegurarMetaDato();
  if (!meta) throw new ErrorDatos(503, { error: "meta_no_disponible" }, true);
  // Los proveedores de dominio leen su catálogo antes de decir qué medidas sirven (fase 5, P2).
  await prepararProveedores(opciones.proveedores ?? []);
  const medidasVivas = p.medidas.map((m) => ({ pedida: m, ...medidaViva(m, opciones.proveedores ?? []) }));
  // Un desglose por un eje que el proveedor de la medida no declara: 400, antes de leer nada.
  const malDesglose = erroresDesglose(medidasVivas);
  if (malDesglose.length > 0) throw new ErrorDatos(400, { error: "bad_request", errores: malDesglose });

  // Herencia `nivelDeLaRaizComoUnidad`: el nombre que da hoy el cliente a la raíz como una sola unidad
  // se sirve con su nivel del dato.
  const nivelPedido = p.nivel !== undefined && herencia.nivelDeLaRaizComoUnidad ? await nivelDelDatoDeHoy(p.nivel) : p.nivel;
  // Herencia `nivelSinDatoComoHoy`: un nivel que no es del dato, vacío con lo que hoy se declaraba.
  // Un nivel que un proveedor de las medidas sirve fuera del catálogo de niveles (P9:
  // `nivelesFueraDelCatalogo`) sí es del dato: lo sirve ese proveedor.
  const nivelesFueraDelCatalogo = medidasVivas.flatMap((m) => (esDeDominio(m.proveedor) ? (m.proveedor.nivelesFueraDelCatalogo ?? []) : []));
  if (herencia.nivelSinDatoComoHoy && nivelPedido !== undefined && (p.ubicaciones?.length ?? 0) === 0
    && p.eje.tipo === "corte" && !(await leerGeoCatalogo()).niveles.has(nivelPedido)
    && !nivelesFueraDelCatalogo.includes(nivelPedido)) {
    // El ámbito y la cartografía se validan igual (un 404, un 400).
    const donde = await leerContexto({ ambito: p.ambito, cartografia: p.cartografia });
    if (!donde.ok) throw new ErrorDatos(donde.estado, { error: donde.error, message: donde.mensaje });
    const r = await respuestaSinNivel(p, nivelPedido, medidasVivas, herencia);
    return conRespuesta(r, { get url() { return urlDatos(p); } });
  }

  // (Fase 6, H7.) Una ubicación de `u=` sin nivel del dato se sirve por entidad si TODAS las medidas
  // la saben contestar (`sirveSinPosicion`); si no, se omite. Nunca tumba la petición.
  const sinPosicion = medidasVivas.length > 0
    && medidasVivas.every((m) => esDeDominio(m.proveedor) && m.proveedor.sirveSinPosicion === true);
  const lectura = await leerContexto({
    ambito: p.ambito,
    cartografia: p.cartografia,
    ...(nivelPedido !== undefined ? { nivel: nivelPedido } : {}),
    ...(p.ubicaciones ? { ubicaciones: p.ubicaciones } : {}),
    ...(nivelesFueraDelCatalogo.length > 0 ? { nivelesFueraDelCatalogo } : {}),
    ...(sinPosicion ? { sinPosicion } : {}),
  });
  if (!lectura.ok) throw new ErrorDatos(lectura.estado, { error: lectura.error, message: lectura.mensaje });
  const ctx = lectura.contexto;
  if (ctx.nivel === null && ctx.ubicaciones.length === 0 && (p.ubicaciones?.length ?? 0) === 0) {
    throw new ErrorDatos(400, { error: "bad_request", message: "falta nivel o u: no hay ubicaciones que servir" });
  }
  const canonicas = await cartografiaConCanonicas(ctx.cartografia);
  const fuera = herencia.entidadesFueraDeLaJerarquia && ctx.nivel !== null && !ctx.ambito.raiz
    && await esRaizDeEscaleraDeHoy(ctx.ambito.entidad, ctx.nivel)
    ? await entidadesFueraDeLaJerarquiaDe(ctx.cartografia, ctx.nivel, canonicas)
    : [];
  const grupos = gruposDe(ctx, canonicas, fuera, p.bbox ? await entidadesDelEncuadre(ctx, p.bbox) : null);
  const regla = p.regla ?? "exacto";
  // Herencia `completarSoloEnEscaleraDeHoy`: fuera de una escalera de hoy, `completar` no se pidió.
  const completarEn = new Map<Grupo, boolean>();
  for (const g of grupos) {
    completarEn.set(g, p.completar === true && (!herencia.completarSoloEnEscaleraDeHoy || await enEscaleraDeHoy(g.nivel)));
  }
  // Los peldaños de debajo de cada grupo. Herencia `sinReconstruirDesdeDebajoDelPais`: solo los de la
  // escalera de hoy y, por encima del país, hasta el país (`peldanosDeHoy`).
  const escaleras = new Map<Grupo, Peldano[]>();
  for (const g of grupos) {
    const todos = escaleraDe(ctx.geo, g);
    escaleras.set(g, herencia.sinReconstruirDesdeDebajoDelPais ? await peldanosDeHoy(todos, g) : todos);
  }

  // 2. Lo resuelto de cada medida en cada nivel (uno por nivel: la resolución no depende de `u=`).
  //    En una ventana, las ubicaciones de `u=` de otro nivel se sirven en los periodos del nivel
  //    pedido (el contrato: Series comparte un eje entre el nivel y el Mundo): el rango de sus años,
  //    y, si tienen la misma frecuencia, solo esas etiquetas.
  const medidas: MedidaResuelta[] = [];
  for (const m of medidasVivas) {
    // Una medida de dominio no tiene ficha en el catálogo de `observacion`: sus ediciones las dice su
    // proveedor (`resolverDeProveedor`).
    const ediciones = new Map<string, EdicionInfo>();
    const ficha: FichaIndicador = esDeDominio(m.proveedor)
      ? { indicador: m.indicador, catalogo: [], grupos: [], ediciones }
      : await fichaIndicador(m.indicador);
    const porNivel = new Map<string, ResueltoEnNivel>();
    const hoy = new Map<string, HoyEnNivel>();
    let ejeDeU: { eje: PeticionDatos["eje"]; solo?: { frecuencia: Frecuencia; etiquetas: string[] } } | null = null;
    for (const g of grupos) {
      if (porNivel.has(g.nivel)) continue;
      if (esDeDominio(m.proveedor)) {
        const resuelto = await resolverDeProveedor({
          medida: m,
          proveedor: m.proveedor,
          grupo: g,
          ctx,
          eje: !g.principal && ejeDeU ? ejeDeU.eje : p.eje,
          completar: completarEn.get(g)!,
          pideCompletar: p.completar === true,
          escalera: escaleras.get(g)!,
          regla,
          ...(p.margen !== undefined ? { margen: p.margen } : {}),
          ...(!g.principal && ejeDeU?.solo ? { soloPeriodos: ejeDeU.solo } : {}),
          ediciones,
        });
        porNivel.set(g.nivel, resuelto);
        if (g.principal && p.eje.tipo === "ventana") ejeDeU = ejeDeVentana(resuelto);
        continue;
      }
      const r = await resolverConHerencia({
        medida: m,
        ficha,
        grupo: g,
        ctx,
        eje: !g.principal && ejeDeU ? ejeDeU.eje : p.eje,
        completar: completarEn.get(g)!,
        pedidoCompletar: p.completar === true,
        escalera: escaleras.get(g)!,
        regla,
        ...(p.margen !== undefined ? { margen: p.margen } : {}),
        herencia,
        ...(!g.principal && ejeDeU?.solo ? { soloPeriodos: ejeDeU.solo } : {}),
      });
      porNivel.set(g.nivel, r.resuelto);
      if (r.hoy) hoy.set(g.nivel, r.hoy);
      if (g.principal && p.eje.tipo === "ventana") ejeDeU = ejeDeVentana(r.resuelto);
    }
    medidas.push({
      pedida: m.pedida, proveedor: m.proveedor, clave: claveDePedida(m.pedida), indicador: m.indicador, dimensiones: m.dimensiones, ficha, porNivel, hoy,
    });
  }

  // 3. La licencia: 451 si todo lo que tiene dato está bloqueado.
  const decididos: AnioDecidido[] = [];
  for (const m of medidas) {
    for (const [nivel, r] of m.porNivel) {
      for (const d of r.decididos) decididos.push({ medida: m.clave, nivel, ...d });
    }
  }
  comprobarLicencia(decididos);

  // 4. El tope, con lo resuelto: ubicaciones por periodos, por medida y grupo.
  //    Un nivel pedido que no está en la cartografía (sin profundidad), de una medida cuyo proveedor
  //    da sus entidades bajo el ámbito (las mesas de una sección): esas, o un 400 si no se sirve ahí.
  for (const m of medidas) {
    const g = grupos.find((x) => x.principal);
    if (!g || g.profundidad !== null || !esDeDominio(m.proveedor) || !m.proveedor.entidadesFueraDeCartografia) continue;
    // (P9.) Con la medida y sus periodos resueltos en el nivel: las unidades pueden depender de ellos.
    const periodos = m.porNivel.get(g.nivel)?.planes.flatMap((pl) => pl.periodos) ?? [];
    const medida = { pedida: m.pedida, indicador: m.indicador, dimensiones: m.dimensiones };
    const ents = await m.proveedor.entidadesFueraDeCartografia(g.nivel, ctx.ambito.entidad, { medida, periodos });
    if (ents === null) {
      throw new ErrorDatos(400, { error: "bad_request", message: `${m.indicador}: el nivel ${g.nivel} no se sirve bajo el ámbito ${ctx.ambito.clave}` });
    }
    m.fueraDeCartografia = ents.map((u) => (typeof u === "number" ? { entidad: u } : u));
  }
  let estimadas = 0;
  for (const g of grupos) {
    const n = await g.estimadas();
    for (const m of medidas) {
      const r = m.porNivel.get(g.nivel)!;
      const periodos = r.vigente ? Math.min(1, r.planes.length) : r.planes.reduce((a, pl) => a + pl.periodos.length, 0);
      // Con desglose, cada celda trae una fila por valor de los ejes abiertos (lo dice el proveedor).
      const nm = g.principal && m.fueraDeCartografia ? m.fueraDeCartografia.length : n;
      estimadas += nm * periodos * (r.valoresPorCelda ?? 1);
    }
  }
  comprobarTope(estimadas);

  // 5. La lectura, con turno si es grande.
  // La URL canónica de lo que se sirve: con cada token por lo que es (`u=subregion:150` es `region:150`).
  // Solo si la lee quien llama (`/api/datos`, cuya petición ya es del contrato): el adaptador de
  // `/api/indicadores` (D3) no la lee, y una petición de hoy puede no ser del contrato (un `fuente=` con
  // espacios, un `dim` largo), que `urlDatos` rechaza; hoy era una fuente o una expresión sin datos.
  const info: InfoRespuesta = {
    get url() {
      return urlDatos({
        ...p,
        ambito: ctx.ambito.clave,
        ...(p.ubicaciones ? { ubicaciones: ctx.ubicaciones.map((u) => u.clave) } : {}),
      });
    },
  };
  return conTurno(estimadas, async () => conRespuesta(await leerTodo(p, ctx, grupos, escaleras, medidas, {
    detalleSeries: opciones.detalleSeries === true,
    porCodigo: opciones.ordenPorCodigo === true,
  }), info));
}

/** La respuesta en construcción: tablas con su índice y las columnas de las filas. */
class Respuesta {
  readonly periodos: PeriodoServido[] = [];
  readonly ubicaciones: UbicacionServida[] = [];
  readonly series: SerieServida[] = [];
  readonly s: number[] = [];
  readonly u: number[] = [];
  readonly p: number[] = [];
  readonly v: number[] = [];
  readonly k: number[] = [];
  readonly o: Record<number, Procedencia> = {};
  /** (H6.) El detalle del dominio de las filas que lo traen (`filas.d`). */
  readonly d: Record<number, unknown> = {};
  readonly capturas: CapturaServida[] = [];
  /**
   * (H6.) El diccionario de cada medida categórica: UNO por medida, compartido por todas sus series (así
   * `agruparSeries` puede juntarlas sin tocar los índices de `filas.v`). Por orden de aparición.
   */
  private readonly diccionarios = new Map<number, { lista: Categoria[]; indice: Map<string, number> }>();
  private readonly iPeriodo = new Map<string, number>();
  private readonly iUbicacion = new Map<string, number>();
  private readonly iSerie = new Map<string, number>();
  private readonly iCaptura = new Map<string, number>();
  /**
   * Las celdas ya puestas de las ubicaciones VIGILADAS (las que también llegan por `u=`): una entidad
   * del ámbito pedida además en `u=` con la misma clave no da dos filas en la misma celda. Solo esas:
   * un conjunto por celda de una respuesta de un millón costaría cien megas.
   */
  private readonly puestas = new Set<string>();
  private readonly vigiladas = new Set<number>();
  constructor(private readonly clavesVigiladas: ReadonlySet<string>) {}
  /** Las series observadas: su id → sus índices en `series`. */
  readonly idsSerie = new Map<number, number[]>();

  /** `inicio`: el primer día del periodo, del catálogo (D11a); sin él, el de su etiqueta. */
  periodo(periodo: string, frecuencia: Frecuencia, inicio?: string): number {
    const k = `${frecuencia} ${periodo}`;
    let i = this.iPeriodo.get(k);
    if (i === undefined) {
      const fecha = inicio ?? intervaloDePeriodo(periodo, frecuencia)?.inicio ?? periodo;
      i = this.periodos.push({ periodo, fecha, anio: anioDeFecha(fecha) ?? 0, frecuencia }) - 1;
      this.iPeriodo.set(k, i);
    }
    return i;
  }

  ubicacion(clave: string, entidad: number, codigo: string | null, nivel: string, nombre?: string): number {
    let i = this.iUbicacion.get(clave);
    if (i === undefined) {
      i = this.ubicaciones.push({ clave, entidad, codigo: codigo ?? "", nivel, ...(nombre ? { nombre } : {}) }) - 1;
      this.iUbicacion.set(clave, i);
      if (this.clavesVigiladas.has(clave)) this.vigiladas.add(i);
    } else {
      const u = this.ubicaciones[i]!;
      if (!u.codigo && codigo) u.codigo = codigo;
      if (nombre && !u.nombre) u.nombre = nombre;
    }
    return i;
  }

  /**
   * La entrada de una serie observada (o la del agregado de una edición, `serie: null`). Con los
   * valores de un desglose (`dimensiones`), una por (edición, valores).
   */
  serie(medida: number, serie: number | null, plan: PlanLectura, ficha: FichaIndicador, dimensiones?: Textos): number {
    const k = dimensiones
      ? `${medida} ${serie ?? `r ${plan.sourceId}`} ${claveTextos(dimensiones)}`
      : `${medida} ${serie ?? `r ${plan.sourceId}`}`;
    let i = this.iSerie.get(k);
    if (i === undefined) {
      const ed = ficha.ediciones.get(plan.sourceId);
      i = this.series.push({
        medida,
        serie,
        sourceId: plan.sourceId,
        dataset: ed?.dataset ?? plan.sourceId,
        nombre: ed?.nombre ?? null,
        vintage: ed?.vintage ?? null,
        // Lo de una serie observada se completa con su fila de `fuente_serie` (`completarSeries`).
        unidad: serie === null ? plan.unidad : null,
        licencia: plan.flags ?? { redistribuible: null, derivable: null, comercial: null, copyleft: null, clasificacion: null },
        // La de una serie observada, de su `fuente_serie` (`completarSeries`); la de una edición de un
        // proveedor de dominio, la que declara (`EdicionDisponible.atribucion`).
        atribucion: serie === null ? (ed?.atribucion ?? null) : null,
        ...(dimensiones ? { dimensiones: Object.fromEntries(Object.entries(dimensiones).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) } : {}),
      }) - 1;
      this.iSerie.set(k, i);
      if (serie !== null) this.idsSerie.set(serie, [...(this.idsSerie.get(serie) ?? []), i]);
    }
    return i;
  }

  /** El índice de una categoría en el diccionario de su medida (y la serie `s` lo lleva). */
  categoria(medida: number, s: number, c: Categoria): number {
    let dic = this.diccionarios.get(medida);
    if (!dic) this.diccionarios.set(medida, (dic = { lista: [], indice: new Map() }));
    const se = this.series[s]!;
    if (!se.categorias) se.categorias = dic.lista;
    let i = dic.indice.get(c.valor);
    if (i === undefined) {
      i = dic.lista.push(c) - 1;
      dic.indice.set(c.valor, i);
    }
    return i;
  }

  captura(snapshot: string | null, tipoDato: string | null): number {
    if (snapshot === null && tipoDato === null) return -1;
    const k = `${snapshot ?? ""} ${tipoDato ?? ""}`;
    let i = this.iCaptura.get(k);
    if (i === undefined) {
      i = this.capturas.push({ snapshotId: snapshot, fetchedAt: null, tipoDato }) - 1;
      this.iCaptura.set(k, i);
    }
    return i;
  }

  /**
   * Añade una fila si su celda no está ya puesta. Devuelve su índice, o −1. `valores`: la clave de los
   * valores de un desglose (una celda por cada uno).
   */
  fila(medida: number, s: number, u: number, p: number, v: number, k: number | null, valores?: string): number {
    if (this.vigiladas.has(u)) {
      const celda = valores ? `${medida} ${u} ${p} ${valores}` : `${medida} ${u} ${p}`;
      if (this.puestas.has(celda)) return -1;
      this.puestas.add(celda);
    }
    this.s.push(s);
    this.u.push(u);
    this.p.push(p);
    this.v.push(v);
    if (k !== null) this.k.push(k);
    return this.s.length - 1;
  }
}

/**
 * Los índices de las tablas de la respuesta para las filas de un plan, con memoria por plan: una
 * respuesta de un millón de filas no crea una clave de texto por fila (la ubicación va por su
 * entidad, el periodo por su etiqueta en la frecuencia del plan y la serie por su id).
 */
function indices(r: Respuesta, g: Grupo, plan: PlanLectura, im: number, ficha: FichaIndicador) {
  const ubicaciones = new Map<number, number>();
  const periodos = new Map<string, number>();
  const series = new Map<number | null, number>();
  // El primer día de cada periodo del plan (del catálogo), para no leerlo de la etiqueta.
  const inicios = new Map<string, string>();
  plan.periodos.forEach((x, k) => {
    const f = plan.fechas?.[k];
    if (f !== undefined) inicios.set(x, f);
  });
  return {
    ubicacion(entidad: number, codigo: string | null): number {
      let i = ubicaciones.get(entidad);
      if (i === undefined) ubicaciones.set(entidad, (i = r.ubicacion(g.claveDe(entidad), entidad, codigo, g.nivel)));
      return i;
    },
    periodo(etiqueta: string): number {
      let i = periodos.get(etiqueta);
      if (i === undefined) periodos.set(etiqueta, (i = r.periodo(etiqueta, plan.frecuencia, inicios.get(etiqueta))));
      return i;
    },
    serie(serie: number | null): number {
      let i = series.get(serie);
      if (i === undefined) series.set(serie, (i = r.serie(im, serie, plan, ficha)));
      return i;
    },
  };
}

/** Lee todos los planes y arma la respuesta. */
async function leerTodo(
  p: PeticionDatos,
  ctx: ContextoDatos,
  grupos: Grupo[],
  escaleras: ReadonlyMap<Grupo, Peldano[]>,
  medidas: MedidaResuelta[],
  { detalleSeries, porCodigo }: { detalleSeries: boolean; porCodigo: boolean },
): Promise<RespuestaDatos> {
  const r = new Respuesta(new Set(ctx.ubicaciones.map((u) => u.clave)));
  const conProcedencia = p.procedencia === true;
  /** Filas por (medida, nivel), para el estado. */
  const conFilas = new Set<string>();
  /** Lo repartido pendiente: id de la observación → filas. */
  const repartidas = new Map<string, number[]>();

  // Las medidas de los proveedores de dominio (fase 5, P6a1): lo que comparten se resuelve una vez por
  // petición. Las entidades de cada grupo y sus códigos, una vez (no una por medida); y los lotes sin
  // reconstruir se anotan todos antes de leer ninguno, para que las medidas del mismo proveedor, nivel,
  // edición y periodos se lean juntas (`LecturaConjunta`).
  const conjunta = new LecturaConjunta();
  const dondes = new Map<string, { donde: DondeLeer; entidades: Promise<number[]>; codigos: Promise<ReadonlyMap<number, string>> | null }>();
  const dondeDe = async (gi: number, m: MedidaResuelta) => {
    const g = grupos[gi]!;
    const fuera = g.principal && m.fueraDeCartografia ? m.fueraDeCartografia : undefined;
    // Las de fuera de la cartografía las da el proveedor de la medida: la misma lista para todas las suyas.
    const k = `${gi} ${fuera ? (esDeDominio(m.proveedor) ? m.proveedor.id : "") : ""}`;
    let d = dondes.get(k);
    if (!d) {
      const donde: DondeLeer = {
        nivel: g.nivel,
        esquema: ctx.geo.niveles.get(g.nivel)?.esquema ?? null,
        cartografia: g.cartografia,
        profundidad: g.profundidad,
        filtro: g.filtro,
        filtroRollup: g.filtroRollup,
        salida: g.salida,
        ...(fuera ? { entidades: fuera.map((u) => u.entidad) } : {}),
        canonicas: await cartografiaConCanonicas(g.cartografia),
        escalera: escaleras.get(g)!,
      };
      d = { donde, entidades: entidadesDondeLeer(donde), codigos: null };
      dondes.set(k, d);
    }
    const dd = d;
    return {
      donde: dd.donde,
      entidades: await dd.entidades,
      // Los códigos que da el proveedor de las unidades de fuera de la cartografía (P9), si los da; si no, los del esquema del nivel.
      codigos: () => (dd.codigos ??= fuera && fuera.some((u) => u.codigo)
        ? Promise.resolve(new Map(fuera.flatMap((u) => (u.codigo ? [[u.entidad, u.codigo] as const] : []))))
        : dd.entidades.then((es) => codigosDe(es, dd.donde.esquema))),
    };
  };
  const anotadas = new Map<string, () => Promise<CeldaProveedor[]>>();
  for (const [im, m] of medidas.entries()) {
    if (!esDeDominio(m.proveedor)) continue;
    for (const [gi, g] of grupos.entries()) {
      for (const [ip, plan] of m.porNivel.get(g.nivel)!.planes.entries()) {
        if (plan.completar && g.profundidad !== null) continue;
        const { entidades } = await dondeDe(gi, m);
        const medida = { pedida: m.pedida, indicador: m.indicador, dimensiones: m.dimensiones };
        const vigente = m.porNivel.get(g.nivel)!.vigente;
        anotadas.set(`${im} ${gi} ${ip}`, conjunta.anotar(m.proveedor, loteDe(medida, plan, plan.nivelObs, entidades, { vigente, lang: p.lang })));
      }
    }
  }

  for (const [im, m] of medidas.entries()) {
    // Una medida de un proveedor de dominio: sus filas ya cerradas y en orden (`filasDeProveedor`), a las
    // mismas tablas de la respuesta; una serie por (edición, valores del desglose).
    if (esDeDominio(m.proveedor)) {
      for (const [gi, g] of grupos.entries()) {
        const res = m.porNivel.get(g.nivel)!;
        for (const [ip, plan] of res.planes.entries()) {
          const d = await dondeDe(gi, m);
          const leidas = anotadas.get(`${im} ${gi} ${ip}`);
          const filas = await filasDeProveedor({
            proveedor: m.proveedor,
            medida: { pedida: m.pedida, indicador: m.indicador, dimensiones: m.dimensiones },
            plan,
            donde: d.donde,
            vigente: res.vigente,
            entidades: d.entidades,
            codigos: d.codigos,
            ...(leidas ? { leidas } : {}),
            ...(p.lang ? { lang: p.lang } : {}),
          });
          const ix = indices(r, g, plan, im, m.ficha);
          const porValores = new Map<string, number>();
          let puestas = 0;
          for (const f of filas) {
            const kd = f.dimensiones ? claveTextos(f.dimensiones) : "";
            let is = porValores.get(kd);
            if (is === undefined) porValores.set(kd, (is = r.serie(im, null, plan, m.ficha, f.dimensiones)));
            // Una celda categórica (H6): su valor es el índice de su categoría en el diccionario de la medida.
            const v = f.categoria ? r.categoria(im, is, f.categoria) : f.valor;
            const i = r.fila(im, is, ix.ubicacion(f.entidad, f.codigo), ix.periodo(f.periodo), v, conProcedencia ? -1 : null, kd);
            if (i < 0) continue;
            puestas++;
            if (f.procedencia) r.o[i] = f.procedencia;
            if (f.detalle !== undefined) r.d[i] = f.detalle;
          }
          if (puestas > 0) conFilas.add(`${im} ${g.nivel}`);
        }
      }
      continue;
    }
    const regla = PROVEEDOR_OBSERVACION.regla(m.indicador, m.dimensiones);
    for (const g of grupos) {
      const res = m.porNivel.get(g.nivel)!;
      for (const plan of res.planes) {
        if (plan.completar) {
          const escalera = escaleras.get(g)!;
          const q = consultaRollup({
            indicador: m.indicador,
            dimensiones: res.dimensiones,
            plan,
            nivel: { nivel: g.nivel, profundidad: g.profundidad!, esquema: ctx.geo.niveles.get(g.nivel)?.esquema ?? null },
            escalera,
            conDato: nivelesConDato(m.ficha, plan, res.dimensiones, m.indicador, escalera.map((e) => e.nivel)),
            cartografia: g.cartografia,
            canonicas: await cartografiaConCanonicas(g.cartografia),
            filtro: g.filtroRollup,
            salida: g.salida,
            // El peso, el que dice el proveedor de la medida (el de la regla del catálogo).
            peso: PROVEEDOR_OBSERVACION.peso(m.indicador, res.dimensiones),
          });
          if (!q) continue;
          const ix = indices(r, g, plan, im, m.ficha);
          let puestas = 0;
          await filasEnLotes(q, (fila) => {
            const f = fila as FilaRollup;
            const cerrada = cerrarFila(f, regla);
            if (!cerrada) return;
            const i = r.fila(im, ix.serie(f[4] ? null : f[3]), ix.ubicacion(f[0], f[2]), ix.periodo(f[1]), cerrada.valor, conProcedencia ? -1 : null);
            if (i < 0) return;
            puestas++;
            if (cerrada.procedencia) r.o[i] = cerrada.procedencia;
          });
          if (puestas > 0) conFilas.add(`${im} ${g.nivel}`);
        } else {
          const q = consultaLectura({
            indicador: m.indicador,
            dimensiones: res.dimensiones,
            plan,
            filtro: g.filtro,
            vigente: res.vigente,
            procedencia: conProcedencia,
            porCodigo,
          });
          const ix = indices(r, g, plan, im, m.ficha);
          let puestas = 0;
          await filasEnLotes(q, (fila) => {
            const [entidad, codigo, periodo, valor, serie, calculo, obs, snapshot, tipoDato] = fila as [
              number, string | null, string, number, number, string | null, string, string | null, string | null,
            ];
            const k = conProcedencia ? r.captura(snapshot, tipoDato) : null;
            const i = r.fila(im, ix.serie(serie), ix.ubicacion(entidad, codigo), ix.periodo(periodo), valor, k);
            if (i < 0) return;
            puestas++;
            if (calculo === "repartido") repartidas.set(obs, [...(repartidas.get(obs) ?? []), i]);
          });
          if (puestas > 0) conFilas.add(`${im} ${g.nivel}`);
        }
      }
    }
  }

  // Un nivel fuera de la cartografía (las mesas de una sección, fase 5, P6a4): ninguna otra ruta nombra
  // sus unidades (no tienen contorno ni están en `/api/ubicaciones`), así que van TODAS en
  // `ubicaciones`, con dato o sin él (una mesa de otra elección), detrás de las que lo tienen.
  for (const [gi, g] of grupos.entries()) {
    const m = g.principal ? medidas.find((x) => x.fueraDeCartografia) : undefined;
    if (!m) continue;
    const d = await dondeDe(gi, m);
    const codigos = await d.codigos();
    // Su nombre, si el proveedor las nombra (P9: las circunscripciones de una elección).
    const nombres = new Map(m.fueraDeCartografia!.flatMap((u) => (u.nombre ? [[u.entidad, u.nombre] as const] : [])));
    for (const e of d.entidades) r.ubicacion(g.claveDe(e), e, codigos.get(e) ?? null, g.nivel, nombres.get(e));
  }

  // Lo repartido lleva su procedencia (una consulta, solo si alguna fila lo es).
  if (repartidas.size > 0) {
    const procedencias = await repartosDe([...repartidas.keys()]);
    for (const [obs, filas] of repartidas) {
      const proc = procedencias.get(obs);
      if (proc) for (const i of filas) r.o[i] = proc;
    }
  }
  await completarSeries(r, conProcedencia);
  if (conProcedencia) await completarCapturas(r);
  // Sin procedencia (ni el detalle interno de D3), una entrada de `series` por edición, no por serie.
  if (!conProcedencia && !detalleSeries) agruparSeries(r);

  const servidas: MedidaServida[] = medidas.map((m, im) => {
    const porNivel: Record<string, MedidaEnNivel> = {};
    for (const [nivel, res] of m.porNivel) {
      const conFilasAqui = conFilas.has(`${im} ${nivel}`);
      const enNivel = medidaEnNivelDe(res, conFilasAqui);
      // La herencia: lo que hoy se declaraba (la licencia, con filas o sin ellas; el periodo ecoado).
      const h = m.hoy.get(nivel);
      porNivel[nivel] = !h ? enNivel : {
        ...enNivel,
        hoy: {
          ...(h.licencia ? { licencia: conFilasAqui ? h.licencia.conFilas : h.licencia.sinFilas } : {}),
          ...(h.periodo !== undefined ? { periodo: h.periodo } : {}),
        },
      };
    }
    const primero = [...m.porNivel.values()][0];
    return {
      clave: m.clave,
      pedida: m.pedida,
      indicador: m.indicador,
      dimensiones: primero?.dimensionesServidas ?? m.dimensiones ?? {},
      estado: estadoDeMedida(porNivel),
      porNivel,
    };
  });
  if (conProcedencia) await completarFuentes(r, servidas);

  const valoresEje = await valoresDeEjes(r.series, medidas);
  const hayO = Object.keys(r.o).length > 0;
  // Lo que se deduce no viaja: la clave `id:<entidad>` de una ubicación, y el índice de ubicación
  // cuando la fila i es la ubicación i (una medida en un periodo). Con gzip, era un tercio del mapa.
  const ubicaciones = r.ubicaciones.map((x): UbicacionServida => ({
    ...(x.clave === claveDeEntidad(x.entidad) ? {} : { clave: x.clave }),
    entidad: x.entidad, codigo: x.codigo, nivel: x.nivel,
    ...(x.nombre ? { nombre: x.nombre } : {}),
  }));
  const uIdentidad = r.u.length === r.ubicaciones.length && r.u.every((x, i) => x === i);
  return {
    v: VERSION_DATOS,
    periodos: r.periodos,
    ubicaciones,
    series: r.series,
    medidas: servidas,
    ...(conProcedencia ? { capturas: r.capturas } : {}),
    ...(valoresEje ? { valoresEje } : {}),
    filas: {
      s: r.s, ...(uIdentidad ? {} : { u: r.u }), p: r.p, v: r.v,
      ...(hayO ? { o: r.o } : {}), ...(conProcedencia ? { k: r.k } : {}),
      ...(Object.keys(r.d).length > 0 ? { d: r.d } : {}),
    },
  };
}

/**
 * Lo que se sabe de los valores de los ejes abiertos de las series servidas (`RespuestaDatos.valoresEje`,
 * fase 5, P6a1): lo pregunta al proveedor de cada medida desglosada, una vez por eje, con los valores
 * en el orden en que aparecen. `null` si ninguna medida va desglosada o su proveedor no lo dice.
 */
async function valoresDeEjes(
  series: readonly SerieServida[],
  medidas: readonly MedidaResuelta[],
): Promise<Record<string, Record<string, ValorDeEje>> | null> {
  const pedidos = new Map<ProveedorDatos, Map<string, Set<string>>>();
  for (const se of series) {
    const p = medidas[se.medida]?.proveedor;
    if (!se.dimensiones || !p || !esDeDominio(p) || !p.valoresDeEje) continue;
    const porEje = pedidos.get(p) ?? new Map<string, Set<string>>();
    for (const [eje, valor] of Object.entries(se.dimensiones)) porEje.set(eje, (porEje.get(eje) ?? new Set()).add(valor));
    pedidos.set(p, porEje);
  }
  if (pedidos.size === 0) return null;
  const out: Record<string, Record<string, ValorDeEje>> = {};
  for (const [p, porEje] of pedidos) {
    for (const eje of [...porEje.keys()].sort()) {
      const sabidos = await p.valoresDeEje!(eje, [...porEje.get(eje)!]);
      const suyo = (out[eje] ??= {});
      for (const v of porEje.get(eje)!) {
        const x = sabidos.get(v);
        if (x && !(v in suyo)) suyo[v] = { etiqueta: x.etiqueta, nombre: x.nombre, color: x.color };
      }
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Agrupa `series` por edición: una entrada por (medida, edición, dataset, edición fechada, unidad,
 * licencia, atribución), con `serie` y `nombre` nulos, y las filas apuntando a ella. Es lo que viaja
 * sin `procedencia=1`: el INE publica la renta como una serie por municipio, y 8.059 entradas iguales
 * salvo el id eran el 81 % del cuerpo del mapa municipal. Lo reconstruido se distingue por su
 * procedencia (`filas.o`), no por su entrada.
 */
function agruparSeries(r: Respuesta): void {
  const nuevas: SerieServida[] = [];
  const indice = new Map<string, number>();
  const mapa = r.series.map((se) => {
    // Los valores de un desglose separan entradas (solo si los hay: la clave de siempre no cambia).
    // El diccionario de una serie categórica es el de su medida (uno por medida): no separa entradas.
    const k = JSON.stringify(se.dimensiones
      ? [se.medida, se.sourceId, se.dataset, se.vintage, se.unidad, se.licencia, se.atribucion, se.dimensiones]
      : [se.medida, se.sourceId, se.dataset, se.vintage, se.unidad, se.licencia, se.atribucion]);
    let j = indice.get(k);
    if (j === undefined) {
      j = nuevas.push({
        medida: se.medida, serie: null, sourceId: se.sourceId, dataset: se.dataset, nombre: null,
        vintage: se.vintage, unidad: se.unidad, licencia: se.licencia, atribucion: se.atribucion,
        ...(se.dimensiones ? { dimensiones: se.dimensiones } : {}),
        ...(se.categorias ? { categorias: se.categorias } : {}),
      }) - 1;
      indice.set(k, j);
    }
    return j;
  });
  for (let i = 0; i < r.s.length; i++) r.s[i] = mapa[r.s[i]!]!;
  r.series.splice(0, r.series.length, ...nuevas);
}

/** Lo de cada serie observada servida: su unidad, su licencia y su atribución (y su procedencia). */
async function completarSeries(r: Respuesta, conProcedencia: boolean): Promise<void> {
  const ids = [...r.idsSerie.keys()];
  if (ids.length === 0) return;
  const filas = filasEnteras(
    await sql<{
      id: number; unidad: string | null; atribucion: string | null; nombre: string | null; serie_externa: string | null;
      metadata: Textos | null; calculo: string | null; derivacion: SerieDerivacion | Record<string, never> | null; url: string | null;
      redistribuible: boolean | null; derivable: boolean | null; comercial: boolean | null; copyleft: boolean | null;
      clasificacion: string | null;
    }[]>`
      SELECT fs.id::float8 AS id, NULLIF(btrim(fs.unidad), '') AS unidad, fs.atribucion, fs.nombre, fs.serie_externa,
             fs.metadata, fs.calculo, fs.derivacion, fs.url,
             COALESCE(fs.redistribuible, rs.redistribuible) AS redistribuible,
             COALESCE(fs.derivable, rs.derivable) AS derivable,
             COALESCE(fs.comercial, rs.comercial) AS comercial,
             COALESCE(fs.copyleft, rs.copyleft) AS copyleft,
             rs.licencia_clasificacion AS clasificacion
        FROM indicadores.fuente_serie fs
        LEFT JOIN raw.raw_sources rs ON rs.source_id = fs.source_id
       WHERE fs.id = ANY(${ids}::bigint[])`,
    "series servidas",
  );
  for (const f of filas) {
    const licencia: FlagsLicencia = {
      redistribuible: f.redistribuible,
      derivable: f.derivable,
      comercial: f.comercial,
      copyleft: f.copyleft,
      clasificacion: (f.clasificacion as FlagsLicencia["clasificacion"]) ?? null,
    };
    const esDerivacion = !!f.derivacion && typeof f.derivacion === "object" && "formula" in f.derivacion
      && Array.isArray((f.derivacion as SerieDerivacion).operandos);
    const procedencia: ProcedenciaSerie = {
      serieNombre: f.nombre,
      serieExterna: f.serie_externa,
      variante: f.metadata && Object.keys(f.metadata).length > 0 ? f.metadata : null,
      calculo: f.calculo === "derivado" && esDerivacion ? "derivado" : f.calculo === "repartido" ? "repartido" : "observado",
      derivacion: esDerivacion ? (f.derivacion as SerieDerivacion) : null,
      url: f.url,
    };
    for (const i of r.idsSerie.get(f.id) ?? []) {
      const se = r.series[i]!;
      r.series[i] = {
        ...se,
        unidad: f.unidad,
        licencia,
        atribucion: f.atribucion,
        ...(conProcedencia ? { procedencia } : {}),
      };
    }
  }
}

/** La fecha de captura de cada captura servida (`raw.raw_snapshots`). */
async function completarCapturas(r: Respuesta): Promise<void> {
  const ids = [...new Set(r.capturas.map((c) => c.snapshotId).filter((x): x is string => x !== null))];
  if (ids.length === 0) return;
  const filas = filasEnteras(
    await sql<{ id: string; fetched_at: string | null }[]>`
      SELECT sn.id::text AS id, sn.fetched_at::text AS fetched_at
        FROM raw.raw_snapshots sn WHERE sn.id = ANY(${ids}::uuid[])`,
    "capturas",
  );
  const en = new Map(filas.map((f) => [f.id, f.fetched_at]));
  for (const c of r.capturas) if (c.snapshotId) c.fetchedAt = en.get(c.snapshotId) ?? null;
}

/** Las fuentes de las series servidas de cada medida, con su licencia combinada (`procedencia=1`). */
async function completarFuentes(r: Respuesta, medidas: MedidaServida[]): Promise<void> {
  const ediciones = [...new Set(r.series.map((s) => s.sourceId))];
  if (ediciones.length === 0) return;
  const filas = filasEnteras(
    await sql<{
      source_id: string; name: string | null; provider: string | null; official_url: string | null;
      ingestion_status: string | null; license: string | null; attribution_required: boolean | null;
    }[]>`
      SELECT rs.source_id, rs.name, rs.provider, rs.official_url, rs.ingestion_status, rs.license,
             rs.attribution_required
        FROM raw.raw_sources rs WHERE rs.source_id = ANY(${ediciones}::text[])`,
    "fuentes",
  );
  const porId = new Map(filas.map((f) => [f.source_id, f]));
  medidas.forEach((m, im) => {
    const suyas = new Map<string, SerieServida[]>();
    for (const s of r.series) if (s.medida === im) suyas.set(s.sourceId, [...(suyas.get(s.sourceId) ?? []), s]);
    const fuentes: FuenteDataset[] = [];
    for (const [sourceId, ses] of [...suyas].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const f = porId.get(sourceId);
      const atribuciones = ses.map((s) => s.atribucion).filter((x): x is string => !!x).sort();
      fuentes.push({
        sourceId,
        nombre: f?.name ?? null,
        proveedor: f?.provider ?? null,
        urlOficial: f?.official_url ?? null,
        estado: f?.ingestion_status ?? null,
        licencia: {
          texto: f?.license ?? "",
          atribucion: atribuciones[0] ?? null,
          requerida: f?.attribution_required ?? true,
          flags: combinarFlagsDe(ses.map((s) => s.licencia)),
        },
      });
    }
    (m as { fuentes?: FuenteDataset[] }).fuentes = fuentes;
  });
}
