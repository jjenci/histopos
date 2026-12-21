/**
 * PRUEBA DIFERENCIAL DEL TIEMPO ÚNICO (generalización, fase 4, D8).
 *
 * Las MISMAS secuencias de acciones del usuario se aplican a dos stores: uno con los reductores de
 * HOY (copiados tal cual de `origin/main` antes de D8 en `fixtures/tiempoHoy/`: los slices de la
 * vista, la elección, el dato, el workspace y las vistas, la URL y los escritores que vivían en
 * `useEjeTiempo`) y otro con los de D8 (el slice del tiempo con su único escritor `setTiempo`). Tras
 * cada acción, y tras asentarse los efectos de la línea temporal (`useLineaTemporalUnica`), se
 * compara lo observable: el año de la cinta, la elección en vigor, el periodo que se pide de cada
 * dato, la fecha del mapa con año, los apuntes de la cinta y la URL, también leída de vuelta en un
 * store nuevo de cada lado. Cero diferencias.
 *
 * El entorno es real (`fixtures/tiempoHoy/entorno.json`: las elecciones y las fichas del catálogo de
 * producción), más tres elecciones inventadas para lo que hoy no hay en la BD (el Senado el mismo día
 * que el Congreso, unas europeas y una de fuera). La carga asíncrona (la lista de elecciones, la
 * respuesta del dato, el arranque de la URL) son acciones más, para que salgan los estados a medias.
 *
 * Desde D10 (la cinta se arma con las marcas de cada medida y de cada dominio; fuera los modos del eje)
 * el lado «hoy» monta además la cinta con el núcleo de antes (`fixtures/tiempoHoy/ejeTiempoHoy.ts`, con
 * `ModoEje`) y lo que pintaba (`cintaHoy.ts`), y el de ahora con las marcas y el cursor que declara el
 * dominio electoral (`Dominio.marcasTiempo`). Lo observable suma la cinta entera: cada año (si es marca,
 * si está vacío, el salto, la muesca, los puntos de las elecciones con su nombre y si están pulsados, las
 * fuentes), el cursor, a dónde saltan ⏮ ⏭ y cómo se llaman, el `aria-valuetext`, las fichas de los años
 * junto al cursor, la ficha «Tiempo» y el periodo de los avisos.
 */
import { describe, expect, it } from "vitest";
import { createStore, type StoreApi } from "zustand";
import "@/lib/dominios/registro";
import { REGISTRO } from "@/lib/dominios/registro";
import type { AppState, DatoActivo, Lens, QueryMetric, WorkspacePayload } from "@/lib/store/types";
import type { Eleccion, IndicadorDisponible } from "@/lib/types";
import { createSelectionSlice } from "@/lib/store/selectionSlice";
import { createFusionSlice } from "@/lib/store/fusionSlice";
import { createReasignacionSlice } from "@/lib/store/reasignacionSlice";
import { createUiSlice } from "@/lib/store/uiSlice";
import { createVersionsSlice } from "@/lib/store/versionsSlice";
import { crearAccionesEscenarioElectoral } from "@/lib/dominios/electoral/escenarioSlice";
import { createQuerySlice } from "@/lib/store/querySlice";
import { createClassificationSlice } from "@/lib/store/classificationSlice";
import { createClasesDatoSlice } from "@/lib/store/clasesDatoSlice";
import { createFormulasSlice } from "@/lib/store/formulasSlice";
import { createWorkbenchSlice } from "@/lib/store/workbenchSlice";
import { createInspectorSlice } from "@/lib/store/inspectorSlice";
// D8
import { createViewSlice } from "@/lib/store/viewSlice";
import { createTiempoSlice } from "@/lib/store/tiempoSlice";
import { createEleccionSlice } from "@/lib/store/eleccionSlice";
import { createContextoSlice } from "@/lib/store/contextoSlice";
import { createWorkspaceSlice, SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import { createVistasSlice } from "@/lib/store/vistasSlice";
import * as urlNueva from "@/lib/vista/urlVista";
import { estadoVistaDe } from "@/lib/vista/useVistaUrl";
import { apuntarAnioVisto, resolverPendiente } from "@/lib/query/useEjeTiempo";
import type { TiempoDominio } from "@/lib/dominios/tipos";
import { anioDeEleccion } from "@/lib/dominios/electoral/tiempo";
import { cintaHoy, fichaTiempoHoy, rotuloHoy } from "./fixtures/tiempoHoy/cintaHoy";
import * as ejeHoy from "./fixtures/tiempoHoy/ejeTiempoHoy";
import { ordenEfectivo } from "@/lib/core/resolucionFuente";
import type { Locale } from "@/lib/i18n";
// Hoy
import { createViewSlice as viewHoy } from "./fixtures/tiempoHoy/viewSlice";
import { createEleccionSlice as eleccionHoy } from "./fixtures/tiempoHoy/eleccionSlice";
import { createContextoSlice as contextoHoy } from "./fixtures/tiempoHoy/contextoSlice";
import { createWorkspaceSlice as workspaceHoy, SCHEMA_WORKSPACE as SCHEMA_HOY } from "./fixtures/tiempoHoy/workspaceSlice";
import { createVistasSlice as vistasHoy } from "./fixtures/tiempoHoy/vistasSlice";
import * as urlHoy from "./fixtures/tiempoHoy/urlVista";
import {
  efectoPendienteHoy,
  efectoVistoHoy,
  estadoVistaDeHoy,
  irAAnioHoy,
  irAEleccionHoy,
  irAHermanaHoy,
} from "./fixtures/tiempoHoy/ejeHoy";
import entorno from "./fixtures/tiempoHoy/entorno.json";
import dorado from "../../e2e/vistas-comparar.json";
// El eje, como lo monta `useEjeTiempo` (no cambia en D8).
import { vistaParaCartografia, metricaCoropleta } from "@/lib/core/datoActivo";
import { eleccionesDeJurisdiccion, jurisdiccionDe } from "@/lib/core/eleccion";
import { esFuenteHistInterpretacion } from "@/lib/core/asOf";
import { tieneFecha } from "@/lib/core/cartografia";
import { EJE_INTERPRETACIONES } from "@/lib/core/historico";
import { EJE_ASENTAMIENTOS } from "@/lib/core/puntos";
import {
  anioAlCambiarDeMapa,
  anioDelCursor,
  anioEnEje,
  aplicarAnio,
  anioVacio,
  coberturaDe,
  construirEje,
  esMarca,
  fuentesDelTick,
  lecturaDeMarcas,
  marcasDe,
  ORIGEN_ANIO,
  siguienteMarca,
  type ContextoEje,
  type LecturaMarcas,
  type MarcasDominio,
  type TickEje,
} from "@/lib/core/ejeTiempo";
import { textoAnio } from "@/lib/core/historico";
import { t as tI18n } from "@/lib/i18n";
import { bDeGuardada, comparacionAGuardar, nuevaComparacion, type CoordenadaB } from "@/lib/core/compare";
import * as compareHoy from "./fixtures/tiempoHoy/compareHoy";
import { claveDato } from "@/lib/core/seleccionDatos";
import { vistasSistema } from "@/lib/core/vistasSistema";
// P8a1 (fase 5): la elección que se ve, derivada del tiempo.
import { eleccionDelTiempo, eleccionVistaDe, type PorQueEleccion } from "@/lib/dominios/electoral/eleccionVista";
import { eleccionPorDefecto } from "@/lib/store/tiempo";
// P8a2 (fase 5): el resultado lleva su vuelta y su tier en la medida; lo guardado, schema 22.
import { medidaResultado, tierDeResultado, vueltaDeResultado } from "@/lib/dominios/electoral/resultado";
import { sanearTier, sanearVuelta } from "@/lib/core/eleccion";
// P9b (fase 5): los niveles de cada elección, del catálogo.
import { registrarNivelesDe } from "./_nivelesCatalogo";

// ─── El entorno ──────────────────────────────────────────────────────────────

const ANIO_ACTUAL = 2026;
const ANIO_DESDE_GOBIERNO = 1900;
const REALES = entorno.elecciones as unknown as Eleccion[];
const INVENTADAS: Eleccion[] = [
  { ...REALES.find((e) => e.id === "generales-2019-04-28")!, id: "senado-2019-04-28", tipo: "senado", jurisdiccion_id: "ES-SE", denominacion: "Senado 28A 2019", camara: "Senado" },
  { ...REALES.find((e) => e.id === "generales-2019-04-28")!, id: "europeas-2019-05-26", tipo: "europeas", fecha: "2019-05-26", jurisdiccion_id: "ES-EU", denominacion: "Europeas 2019", camara: "Parlamento Europeo" },
  { ...REALES[0], id: "de-bundestag-2021-09-26", tipo: "bundestag", fecha: "2021-09-26", jurisdiccion_id: "DE-BT", pais: "DE", pais_iso3: "DEU", pais_clave: "id:281400", denominacion: "Bundestag 2021", camara: "Bundestag", tiers: [1, 2] },
];
const TODAS: Eleccion[] = [...REALES, ...INVENTADAS];
// Los niveles de cada una los declara el catálogo (P9b), registrado en la app antes de pintar.
registrarNivelesDe(TODAS);
const FICHAS = entorno.fichas as unknown as Record<string, IndicadorDisponible>;
const ANIOS_OHM = [1500, 1600, 1700, 1789, 1800, 1850, 1880, 1900, 1914, 1920, 1938, 1945, 1960, 1975, 1990, 2000, 2010];

interface Entorno {
  /** Ha llegado `/api/elections`. */
  lista: boolean;
  /** Ha llegado la respuesta del dato (el periodo servido de «lo último»). */
  servido: boolean;
}

/** Lo que `useEjeTiempo` saca de un estado y del entorno (el render), de cada lado. */
interface Render {
  /** El contexto del eje que viaja en `setTiempo({tipo:"cinta"})` (el de hoy, con `modo`, en su lado). */
  ctx: unknown;
  /** Hoy: el eje montado y lo que pedían sus efectos. */
  hoy: {
    modo: ejeHoy.ModoEje;
    ejeDeDatos: boolean;
    elecciones: Eleccion[];
    acompanantes: Eleccion[];
    eje: ejeHoy.EjeTiempo;
  } | null;
  /** Ahora: las marcas de cada dominio y el del cursor. */
  nuevo: { dominios: readonly TiempoDominio[]; delCursor: TiempoDominio | null; lectura: LecturaMarcas } | null;
  mapaConTiempo: boolean;
  anio: number;
  anioSabido: boolean;
  dato: DatoActivo;
  vistaUrlPendiente: boolean;
  anioPendiente: number | null;
  /** La cinta como se ve (ver `cinta`), para lo observable. */
  cinta: unknown;
}

function aniosDeFicha(codigo: string): number[] {
  const f = FICHAS[codigo];
  const out = new Set<number>();
  for (const c of f?.cobertura ?? []) for (const [d, h] of c.rangos) for (let a = d; a <= h; a++) out.add(a);
  return [...out].sort((a, b) => a - b);
}

/** Lo común a los dos lados: el mapa con año, los años del histórico, la cobertura y el periodo servido. */
function entradaComun(s: AppState, env: Entorno) {
  const vista = vistaParaCartografia(s.dato.metrica, { kind: s.lens.kind } as Lens, s.fuenteFronteras);
  const historicoActivo = tieneFecha(s.fuenteFronteras);
  const conPuntos = s.representacion === "puntos";
  const mapaConTiempo = historicoActivo || conPuntos;
  const ejeLargo = esFuenteHistInterpretacion(s.fuenteFronteras) ? EJE_INTERPRETACIONES : conPuntos ? EJE_ASENTAMIENTOS : null;
  const aniosOhm = historicoActivo ? ANIOS_OHM : [];
  const aniosHist = ejeLargo ? [...new Set([...ejeLargo, ...aniosOhm])].sort((a, b) => a - b) : aniosOhm;
  const codigo = s.dato.metrica?.kind === "indicador" ? s.dato.metrica.codigo : null;
  const ficha = codigo ? (FICHAS[codigo] ?? null) : null;
  const fijada = s.dato.vintage.modo === "fijado" ? s.dato.vintage.sourceId : null;
  const coberturaSin = coberturaDe(ficha, { nivel: "pais", escalera: null, variante: s.dato.variante, dimensiones: s.dato.dimensiones });
  // El periodo que sirve el punto único: el pedido o, con «lo último», el último año de la ficha.
  const anios = codigo ? aniosDeFicha(codigo) : [];
  const periodoServido =
    env.servido && metricaCoropleta(s.dato.metrica) !== null
      ? (s.dato.periodo ?? (anios.length > 0 ? String(anios[anios.length - 1]) : null))
      : null;
  // Qué se mira, para el `aria-valuetext`: un indicador con fuentes que nombrar (la regla de los avisos).
  const conFuente = metricaCoropleta(s.dato.metrica)?.kind === "indicador";
  return { vista, mapaConTiempo, aniosHist, codigo, fijada, coberturaSin, periodoServido, conFuente };
}

function aniosGobiernoSi(sinIndicador: boolean): number[] {
  return sinIndicador
    ? Array.from({ length: ANIO_ACTUAL - ANIO_DESDE_GOBIERNO + 1 }, (_, k) => ANIO_DESDE_GOBIERNO + k)
    : [];
}

/** El render de HOY: el eje con `ModoEje` (`ejeTiempoHoy.ts`), como lo montaba `useEjeTiempo` antes de D10. */
function renderHoy(s: AppState, env: Entorno, locale: Locale): Render {
  const c = entradaComun(s, env);
  const modo: ejeHoy.ModoEje =
    (REGISTRO.dominioActivo(c.vista.metrica, c.vista.lens)?.id === "electoral" ? "elecciones" : undefined) ?? ejeHoy.MODO_EJE_NUCLEO;
  const todas = env.lista ? TODAS : [];
  const activa = todas.find((e) => e.id === s.eleccionId) ?? null;
  const deJur = eleccionesDeJurisdiccion(todas, jurisdiccionDe(activa));
  const elecciones = deJur.length === todas.length ? todas : deJur;
  const acompanantes = ejeHoy.eleccionesHermanas(todas, activa);
  const cobertura = ejeHoy.conPreferencia(c.coberturaSin, { dataset: s.dato.dataset, sourceId: c.fijada });
  const ejeDeDatos = modo === ejeHoy.MODO_EJE_NUCLEO;
  const sinIndicador = ejeDeDatos && s.dato.metrica === null;
  const ctx: ejeHoy.ContextoEje = {
    modo, historicoActivo: c.mapaConTiempo, periodo: s.dato.periodo, periodoServido: c.periodoServido, asOf: s.asOf,
    elecciones, eleccionId: s.eleccionId, anioEje: s.anioEje, sinIndicador,
  };
  const anioCursor = ejeHoy.anioDelCursor(ctx);
  const eje = ejeHoy.construirEje({
    cobertura, elecciones, aniosHist: c.aniosHist, historicoActivo: c.mapaConTiempo, anioActual: ANIO_ACTUAL, anioCursor, acompanantes,
    aniosExtra: aniosGobiernoSi(sinIndicador),
  });
  const marcas = eje.ticks.filter((t) => ejeHoy.esMarca(t, modo, c.mapaConTiempo));
  const ultimaMarca = marcas[marcas.length - 1]?.anio ?? eje.anios[eje.anios.length - 1] ?? ANIO_ACTUAL;
  const anio = ejeHoy.anioEnEje(eje, anioCursor ?? ultimaMarca) ?? ultimaMarca;
  const vistaCinta = { modo, mapaConTiempo: c.mapaConTiempo, eje, anio, elecciones, eleccionId: s.eleccionId, conFuente: c.conFuente };
  return {
    ctx, hoy: { modo, ejeDeDatos, elecciones, acompanantes, eje }, nuevo: null,
    mapaConTiempo: c.mapaConTiempo, anio, anioSabido: anioCursor !== null,
    dato: s.dato, vistaUrlPendiente: s.vistaUrlPendiente, anioPendiente: s.anioPendiente,
    cinta: {
      ...(cintaHoy(vistaCinta, locale) as object),
      tiempo: fichaTiempoHoy(vistaCinta, locale),
      rotulo: rotuloHoy(vistaCinta, locale),
    },
  };
}

/** Los nombres de ⏮ ⏭ sin dominio en el cursor (los de `Timeline.tsx`). */
const ETIQUETAS_NUCLEO = {
  anterior: "timeline.anteriorConDato",
  sinAntes: "timeline.motivo.sinDatoAntes",
  siguiente: "timeline.siguienteConDato",
  sinDespues: "timeline.motivo.sinDatoDespues",
} as const;

/**
 * El render de AHORA, como `useEjeTiempo` + `useTiempoDominios`: las marcas de cada dominio del registro
 * (`Dominio.marcasTiempo`, con la respuesta de su consulta y lo que lee del estado) y el cursor del de lo
 * que se mira. La cinta, como la pinta `Timeline.tsx` con las funciones del núcleo.
 */
function renderNuevo(s: AppState, env: Entorno, locale: Locale): Render {
  const c = entradaComun(s, env);
  const dominios = REGISTRO.dominios
    .filter((d) => d.marcasTiempo)
    .map((d) => d.marcasTiempo!({ respuesta: env.lista ? TODAS : undefined, estado: d.estadoTiempo?.(s) ?? null }));
  const activo = REGISTRO.dominioActivo(c.vista.metrica, c.vista.lens)?.id ?? null;
  const delCursor = dominios.find((d) => d.dominio === activo) ?? null;
  const cursor = delCursor?.cursor ?? null;
  const cobertura = ordenEfectivo(c.coberturaSin, { dataset: s.dato.dataset, sourceId: c.fijada }).orden;
  const sinIndicador = cursor === null && s.dato.metrica === null;
  const ctx: ContextoEje = {
    historicoActivo: c.mapaConTiempo, periodo: s.dato.periodo, periodoServido: c.periodoServido, asOf: s.asOf,
    anioEje: s.anioEje, sinIndicador, dominio: cursor,
  };
  const anioCursor = anioDelCursor(ctx);
  const eje = construirEje({
    cobertura, medida: c.codigo, dominios, aniosHist: c.aniosHist, historicoActivo: c.mapaConTiempo, anioActual: ANIO_ACTUAL, anioCursor,
    aniosExtra: aniosGobiernoSi(sinIndicador),
  });
  const lectura = lecturaDeMarcas(delCursor, c.mapaConTiempo);
  const marcas = eje.ticks.filter((t) => esMarca(t, lectura));
  const ultimaMarca = marcas[marcas.length - 1]?.anio ?? eje.anios[eje.anios.length - 1] ?? ANIO_ACTUAL;
  const anio = anioEnEje(eje, anioCursor ?? ultimaMarca) ?? ultimaMarca;

  // Lo que pinta `Timeline.tsx`.
  const marca = (tk: TickEje) => esMarca(tk, lectura);
  const ticks = eje.ticks.map((tk) => {
    const activoTk = tk.anio === anio;
    const apagado = anioVacio(tk, lectura);
    const propias = cursor ? marcasDe(tk, cursor.dominio) : [];
    const deDominio = cursor !== null && propias.length > 0;
    const hueco = deDominio ? propias.map((m) => (cursor!.marcaActiva(m.clave) ? "g" : "p")).join("") : null;
    const punto = deDominio ? null : activoTk ? "activo" : apagado || cursor !== null ? "minimo" : "normal";
    const puntos = deDominio
      ? [
          ...propias.filter((m) => !m.acompana).map((m) => `${m.clave}:${cursor!.nombreMarca(m.clave, locale)}:${cursor!.marcaActiva(m.clave) ? "pulsado" : "suelto"}`),
          ...propias.filter((m) => m.acompana).map((m) => `${m.clave}:${cursor!.nombreMarca(m.clave, locale)}:hermana`),
        ]
      : [];
    return [tk.anio, tk.salto, c.mapaConTiempo && tk.historico, marca(tk), apagado, hueco, punto, puntos.join(","), fuentesDelTick(tk).join("+")].join("|");
  });
  const etiquetas = cursor?.etiquetas ?? ETIQUETAS_NUCLEO;
  const tickCursor = eje.ticks.find((tk) => tk.anio === anio);
  const aviso = (() => {
    const periodo = textoAnio(anio, locale);
    if (cursor) return cursor.textoCursor(anio, locale);
    if (!c.conFuente) return { periodo };
    const fuentes = fuentesDelTick(tickCursor);
    return { periodo, fuente: fuentes[0] ?? null, sustituye: null, sinDato: fuentes.length === 0 };
  })();
  const idx = Math.max(0, eje.anios.indexOf(anio));
  const fichas = eje.ticks.slice(Math.max(0, idx - 3), idx + 4).map((tk) => {
    const cabecera = textoAnio(tk.anio, locale);
    if (cursor) return [cabecera, ...cursor.fichaAnio(tk, locale)];
    const fuentes = fuentesDelTick(tk);
    return [
      cabecera,
      ...(fuentes.length === 0
        ? [tI18n(marcasDe(tk, ORIGEN_ANIO).length > 0 ? "timeline.ficha.gobiernos" : "timeline.ficha.sinDato", undefined, locale)]
        : fuentes.map((d) => `${d}${d === fuentes[0] ? " (en uso)" : ""}`)),
    ];
  });
  const tiempo = cursor
    ? (({ valor, seleccion, opciones }) => ({ valor, seleccion, opciones: opciones.map((o) => [o.valor, o.texto]) }))(cursor.fichaTiempo(locale))
    : null;
  return {
    ctx, hoy: null, nuevo: { dominios, delCursor, lectura },
    mapaConTiempo: c.mapaConTiempo, anio, anioSabido: anioCursor !== null,
    dato: s.dato, vistaUrlPendiente: s.vistaUrlPendiente, anioPendiente: s.anioPendiente,
    cinta: {
      ticks,
      anterior: siguienteMarca(eje, anio, -1, marca),
      siguiente: siguienteMarca(eje, anio, 1, marca),
      nombres: [etiquetas.anterior, etiquetas.sinAntes, etiquetas.siguiente, etiquetas.sinDespues],
      aviso,
      fichas,
      tiempo,
      rotulo: cursor ? cursor.rotulo(anio, locale) : null,
    },
  };
}

/** El idioma de la prueba en curso (las secuencias alternan `es` y `en`). */
let IDIOMA: Locale = "es";

function render(lado: Lado, s: AppState, env: Entorno): Render {
  return lado === "hoy" ? renderHoy(s, env, IDIOMA) : renderNuevo(s, env, IDIOMA);
}

// ─── Los dos stores ──────────────────────────────────────────────────────────

type Store = StoreApi<AppState>;
type Lado = "hoy" | "d8";

function comunes(a: Parameters<typeof createSelectionSlice>) {
  return {
    ...createSelectionSlice(...a),
    ...createFusionSlice(...a),
    ...createReasignacionSlice(...a),
    ...createUiSlice(...a),
    ...createVersionsSlice(...a),
    ...crearAccionesEscenarioElectoral(...a),
    ...createQuerySlice(...a),
    ...createClassificationSlice(...a),
    ...createClasesDatoSlice(...a),
    ...createFormulasSlice(...a),
    ...createWorkbenchSlice(...a),
    ...createInspectorSlice(...a),
  };
}

function storeDe(lado: Lado): Store {
  if (lado === "hoy") {
    return createStore<AppState>()((...a) => ({
      ...viewHoy(...a), ...eleccionHoy(...a), ...contextoHoy(...a), ...comunes(a), ...workspaceHoy(...a), ...vistasHoy(...a),
    }) as AppState);
  }
  return createStore<AppState>()((...a) => ({
    ...createViewSlice(...a), ...createTiempoSlice(...a), ...createEleccionSlice(...a), ...createContextoSlice(...a),
    ...comunes(a), ...createWorkspaceSlice(...a), ...createVistasSlice(...a),
  }) as AppState);
}

/** El render de hoy con lo de su eje arriba, como lo leen los escritores de hoy (`ejeHoy.ts`). */
const comoHoy = (v: Render) => ({ ...v, ...v.hoy });

/**
 * Pulsar el punto de una elección: lo que el dominio electoral dice que hace (`alElegirMarca`). Con
 * el cursor del núcleo la cinta no pinta los puntos, pero la prueba los pulsa igual (estados a medias):
 * con las reglas del dominio electoral, aunque no lleve el cursor.
 */
function pulsarMarca(st: Store, v: Render, e: Eleccion, acompana: boolean) {
  const electoral = v.nuevo!.dominios.find((d) => d.dominio === "electoral")!;
  const m = { origen: electoral.dominio, clave: e.id, ...(acompana ? { acompana: true } : {}) };
  st.getState().setTiempo(electoral.cursor.alElegirMarca(m, anioDeEleccion(e), v.mapaConTiempo));
}

/** Los escritores del tiempo que hoy vivían en hooks, de cada lado. */
const escritores = {
  irAAnio(lado: Lado, st: Store, v: Render, anio: number) {
    if (lado === "hoy") irAAnioHoy(st, comoHoy(v), anio);
    else st.getState().setTiempo({ tipo: "cinta", anio, ctx: v.ctx as ContextoEje });
  },
  irAEleccion(lado: Lado, st: Store, v: Render, e: Eleccion) {
    if (lado === "hoy") irAEleccionHoy(st, comoHoy(v), e.id, anioDeEleccion(e));
    else pulsarMarca(st, v, e, false);
  },
  irAHermana(lado: Lado, st: Store, v: Render, e: Eleccion) {
    if (lado === "hoy") irAHermanaHoy(st, comoHoy(v), e, anioDeEleccion(e));
    else pulsarMarca(st, v, e, true);
  },
  /** Un punto de una Serie electoral, o el selector de la ficha con un id que la lista no tiene. */
  eleccionSuelta(lado: Lado, st: Store, id: string) {
    if (lado === "hoy") (st.getState() as unknown as { setEleccionId(id: string): void }).setEleccionId(id);
    else st.getState().setTiempo({ tipo: "eleccion", id });
  },
  /** El periodo del dato elegido a mano (Gestor, ficha «Tiempo», un punto de una Serie). */
  periodo(lado: Lado, st: Store, periodo: string | null) {
    if (lado === "hoy") st.getState().setDato({ periodo });
    else st.getState().setTiempo({ tipo: "periodo", periodo });
  },
};

/** Los efectos de `useLineaTemporalUnica` hasta que dejan de cambiar nada. */
function asentar(lado: Lado, st: Store, env: Entorno): void {
  for (let i = 0; i < 20; i++) {
    const antes = st.getState();
    const v = render(lado, antes, env);
    if (lado === "hoy") {
      efectoVistoHoy(st, comoHoy(v));
      efectoPendienteHoy(st, comoHoy(v));
    } else {
      const setTiempo = st.getState().setTiempo;
      apuntarAnioVisto({ anio: v.anio, anioSabido: v.anioSabido, pendiente: v.anioPendiente, vistaUrlPendiente: v.vistaUrlPendiente }, setTiempo);
      resolverPendiente(
        { pendiente: v.anioPendiente, cursor: v.nuevo!.delCursor?.cursor ?? null },
        setTiempo,
        (anio) => escritores.irAAnio(lado, st, v, anio),
      );
    }
    if (st.getState() === antes) return;
  }
  throw new Error("la línea temporal no se asienta");
}

function urlDe(lado: Lado, s: AppState): string {
  return lado === "hoy"
    ? urlHoy.vistaAParams(estadoVistaDeHoy(s)).toString()
    : urlNueva.vistaAParams(estadoVistaDe(s)).toString();
}

/** Abre una URL en una pestaña nueva de cada lado, como el arranque de `useVistaUrl` (un enlace ajeno). */
function abrirUrl(lado: Lado, query: string, env: Entorno, marcar = true): Store {
  const st = storeDe(lado);
  const u = lado === "hoy" ? urlHoy : urlNueva;
  const leida = u.paramsAVista(new URLSearchParams(query));
  if (u.hayVista(new URLSearchParams(query))) {
    st.getState().aplicarWorkspace(
      { schema: lado === "hoy" ? SCHEMA_HOY : SCHEMA_WORKSPACE, vista: leida.vista } as WorkspacePayload,
      u.APLICAR_ENLACE,
    );
    st.setState(u.parcheDeEnlace(leida, true) as Partial<AppState>);
  }
  if (marcar) st.getState().marcarVistaUrlAplicada();
  asentar(lado, st, env);
  return st;
}

/** Lo observable de un lado. */
function observable(lado: Lado, st: Store, env: Entorno, conCinta = true) {
  const s = st.getState();
  const v = render(lado, s, env);
  return {
    cinta: v.anio,
    cintaSabida: v.anioSabido,
    eleccionId: s.eleccionId,
    asOf: s.asOf,
    mapaConTiempo: v.mapaConTiempo,
    periodo: s.dato.periodo,
    metrica: s.dato.metrica,
    seleccion: s.datosSeleccion.map((d) => [claveDato(d), d.periodo]),
    datoEnMapa: s.datoEnMapa,
    anioEje: s.anioEje,
    anioVisto: s.anioVisto,
    anioPendiente: s.anioPendiente,
    // La comparación (P8c1): hoy, la B de otra elección es `{ eleccionId, vuelta?, tier? }` en memoria; ahora
    // es otro periodo con su medida, y se compara en su forma guardada, que es la de hoy.
    comparacion: lado === "hoy" ? s.comparacion : comparacionAGuardar(s.comparacion),
    // El resultado que se mira (P8a2): hoy, `vuelta` y `tier` sueltos; ahora, los de su medida.
    vuelta: lado === "hoy" ? s.vuelta : vueltaDeResultado(s.resultado),
    tier: lado === "hoy" ? s.tier : tierDeResultado(s.resultado),
    nivel: s.nivel,
    drillPath: s.drillPath,
    lente: s.lens,
    versiones: s.simVersions.map((x) => x.label),
    enReal: s.activeVersionId === "real",
    url: urlDe(lado, s),
    // La cinta como se ve (D10): cada año, ⏮ ⏭, el asa, las fichas, la ficha «Tiempo» y los avisos.
    ...(conCinta ? { pintada: v.cinta } : {}),
  };
}

// ─── Las acciones ────────────────────────────────────────────────────────────

/** Un generador con semilla (mulberry32). */
function rng(semilla: number) {
  let a = semilla >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    r,
    int: (n: number) => Math.floor(r() * n),
    de: <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!,
  };
}
type Rng = ReturnType<typeof rng>;

const ind = (codigo: string): QueryMetric => ({ kind: "indicador", codigo });
const METRICAS: (QueryMetric | null)[] = [
  ind("pib"), ind("poblacion"), ind("paro_registrado"), ind("renta"), ind("tipo_interes"), ind("esperanza_vida"),
  ind("efectivos_militares"), { kind: "resultado" } as QueryMetric, { kind: "pct_votos", sigla: "PSOE" } as QueryMetric, null,
];
const LENTES: Lens[] = [{ kind: "ganador" }, { kind: "participacion" }, { kind: "politico" }, { kind: "gobierno" }] as Lens[];
/**
 * Todas las cartografías con fecha de la foto (D9: entrar y salir de CADA una), una con fecha en la BD y
 * sin lindes (ChronoAtlas: para el navegador, una más sin fecha, como antes) y una que no existe. Desde
 * D9 el lado «hoy» decide con las listas escritas a mano (`fixtures/tiempoHoy/asOfHoy.ts`) y el de ahora
 * con lo declarado en la BD (`lib/core/cartografias.ts`).
 */
const FRONTERAS: (string | null)[] = [
  null, "openhistoricalmap", "cliopatria", "cshapes_2_0", "historical_basemaps", "natural_earth", "geoboundaries_cgaz",
  "chronoatlas", "atlantis",
];

/** Periodos que el Gestor o una Serie pueden pedir del dato que se mira (y alguno raro). */
function periodosDe(s: AppState): (string | null)[] {
  const codigo = s.dato.metrica?.kind === "indicador" ? s.dato.metrica.codigo : null;
  const anios = codigo ? aniosDeFicha(codigo) : [2015, 2019];
  const a = anios.length > 0 ? anios : [2015];
  const pick = (k: number) => a[Math.min(a.length - 1, Math.max(0, k))]!;
  return [
    null, String(pick(0)), String(pick(a.length - 1)), String(pick(Math.floor(a.length / 2))),
    `${pick(a.length - 2)}-M06`, `${pick(a.length - 3)}-T2`, `${pick(a.length - 1)}-06-03`, "2019-04-28", "1850", "2031",
  ];
}

/** URLs de tiempo de hoy, combinando sus parámetros (también algunos que solo se escriben a mano). */
function urlAleatoria(g: Rng): string {
  const p = new URLSearchParams();
  const opcion = (k: string, vs: (string | null)[]) => {
    const v = g.de(vs);
    if (v !== null) p.set(k, v);
  };
  opcion("d", [null, "ind:pib", "ind:paro_registrado", "ind:poblacion", "resultado", "pct_votos:PSOE", "ind:efectivos_militares"]);
  opcion("t", [null, null, "2015", "2019", "1990", "2024-M06", "2019-04-28", "2008", "1700", "2031", "-44", "2023-T2"]);
  opcion("el", [null, null, ...TODAS.map((e) => e.id), "no-existe-2000"]);
  opcion("as", [null, null, "1700", "1914-06-28", "2015", "ayer", "-0044", "0"]);
  opcion("ae", [null, null, "2021", "2016", "1999", "-100", "x", "1950"]);
  opcion("fr", [null, null, "openhistoricalmap", "cliopatria", "cshapes_2_0", "historical_basemaps", "natural_earth", "chronoatlas"]);
  opcion("rp", [null, null, null, "puntos"]);
  opcion("cmp", [null, null, null, "p:2010", "t:generales-2015-12-20", "t:generales-2019-04-28"]);
  opcion("l", [null, null, null, "gobierno", "participacion", "ganador"]);
  opcion("n", [null, "pais", "provincia", "ccaa"]);
  return p.toString();
}

interface Paso {
  nombre: string;
  /** Aplica la acción en un lado (puede devolver un store nuevo: una recarga). */
  hacer: (lado: Lado, st: Store, env: Entorno) => Store | void;
  /** Cambia el entorno (la carga asíncrona), igual para los dos lados. */
  entorno?: (env: Entorno) => void;
}

/** Un payload guardado en cada lado (un escenario), para abrirlo después. */
interface Guardados {
  hoy: WorkspacePayload | null;
  d8: WorkspacePayload | null;
}

function pasoAleatorio(g: Rng, s: AppState, env: Entorno, guardados: Guardados): Paso {
  const v = render("hoy", s, env);
  const tipo = g.de([
    "cinta", "cinta", "cinta", "cinta", "puntoEleccion", "hermana", "elegir", "eleccionSuelta", "dato", "dato", "verDato",
    "anadir", "mostrar", "quitar", "elegirEntrada", "periodo", "periodo", "lente", "fronteras", "fronteras", "representacion",
    "url", "guardar", "abrirGuardado", "abrirGuardadoDeHoy", "vista", "deshacerVista", "comparar", "quitarComparacion",
    "escenario", "escenarioReal", "resetear", "llegaLista", "llegaDato", "recargaDato", "arranque",
  ] as const);
  switch (tipo) {
    case "cinta": {
      const destino = g.r() < 0.8 ? g.de(v.hoy!.eje.anios) : g.de([1850, 1999, 2017, 2021, 2026]);
      return { nombre: `cinta ${destino}`, hacer: (lado, st) => escritores.irAAnio(lado, st, render(lado, st.getState(), env), destino) };
    }
    case "puntoEleccion": {
      const es = v.hoy!.eje.ticks.flatMap((t) => t.elecciones);
      if (es.length === 0) return pasoAleatorio(g, s, env, guardados);
      const e = g.de(es);
      return { nombre: `punto ${e.id}`, hacer: (lado, st) => escritores.irAEleccion(lado, st, render(lado, st.getState(), env), e) };
    }
    case "hermana": {
      if (v.hoy!.acompanantes.length === 0) return pasoAleatorio(g, s, env, guardados);
      const e = g.de(v.hoy!.acompanantes);
      return { nombre: `hermana ${e.id}`, hacer: (lado, st) => escritores.irAHermana(lado, st, render(lado, st.getState(), env), e) };
    }
    case "elegir": {
      const e = g.de(TODAS);
      return { nombre: `elegir ${e.id}`, hacer: (_l, st) => st.getState().elegirEleccion(e) };
    }
    case "eleccionSuelta": {
      const id = g.de([...TODAS.map((e) => e.id), "no-existe-2000"]);
      return { nombre: `eleccionSuelta ${id}`, hacer: (lado, st) => escritores.eleccionSuelta(lado, st, id) };
    }
    case "dato": {
      const m = g.de(METRICAS);
      return { nombre: `dato ${JSON.stringify(m)}`, hacer: (_l, st) => st.getState().setDato({ metrica: m }), entorno: (e) => void (e.servido = false) };
    }
    case "verDato": {
      const m = g.de(METRICAS.filter((x): x is QueryMetric => x !== null));
      return { nombre: `verDato ${JSON.stringify(m)}`, hacer: (_l, st) => st.getState().verDato(m), entorno: (e) => void (e.servido = false) };
    }
    case "anadir": {
      const m = g.de(METRICAS.filter((x): x is QueryMetric => x !== null));
      return { nombre: `anadir ${JSON.stringify(m)}`, hacer: (_l, st) => st.getState().anadirDatoSeleccion(m) };
    }
    case "mostrar": {
      const i = g.int(4);
      return { nombre: `mostrar ${i}`, hacer: (_l, st) => st.getState().mostrarDatoSeleccion(i) };
    }
    case "quitar": {
      const i = g.int(4);
      return { nombre: `quitar ${i}`, hacer: (_l, st) => st.getState().quitarDatoSeleccion(i) };
    }
    case "elegirEntrada": {
      const i = g.int(4);
      const m = g.de(METRICAS.filter((x): x is QueryMetric => x !== null));
      return { nombre: `elegirEntrada ${i} ${JSON.stringify(m)}`, hacer: (_l, st) => st.getState().elegirDatoSeleccion(i, { metrica: m }) };
    }
    case "periodo": {
      const p = g.de(periodosDe(s));
      return { nombre: `periodo ${p}`, hacer: (lado, st) => escritores.periodo(lado, st, p), entorno: (e) => void (e.servido = g.r() < 0.5) };
    }
    case "lente": {
      const l = g.de(LENTES);
      return { nombre: `lente ${l.kind}`, hacer: (_l, st) => st.getState().setLens(l) };
    }
    case "fronteras": {
      const f = g.de(FRONTERAS);
      return { nombre: `fronteras ${f}`, hacer: (_l, st) => st.getState().setFuenteFronteras(f) };
    }
    case "representacion": {
      const r = g.de(["puntos", "areas"] as const);
      return { nombre: `representacion ${r}`, hacer: (_l, st) => st.getState().setRepresentacion(r) };
    }
    case "url": {
      const q = urlAleatoria(g);
      const marcar = g.r() < 0.85;
      return { nombre: `url ${q}${marcar ? "" : " (sin arrancar)"}`, hacer: (lado, _st, e) => abrirUrl(lado, q, e, marcar), entorno: (e) => { e.lista = g.r() < 0.6; e.servido = g.r() < 0.5; } };
    }
    case "guardar":
      return {
        nombre: "guardar escenario",
        hacer: (lado, st) => {
          guardados[lado] = JSON.parse(JSON.stringify(st.getState().capturarWorkspace())) as WorkspacePayload;
        },
      };
    case "abrirGuardado":
      if (!guardados.hoy) return pasoAleatorio(g, s, env, guardados);
      return { nombre: "abrir escenario guardado", hacer: (lado, st) => void st.getState().aplicarWorkspace(guardados[lado]!) };
    case "abrirGuardadoDeHoy":
      // Lo guardado con el schema de hoy (21, cursor en `anioEje`) se abre igual en D8.
      if (!guardados.hoy) return pasoAleatorio(g, s, env, guardados);
      return { nombre: "abrir escenario guardado HOY (schema 21) en los dos", hacer: (_l, st) => void st.getState().aplicarWorkspace(JSON.parse(JSON.stringify(guardados.hoy)) as WorkspacePayload) };
    case "vista": {
      const p = g.de(vistasSistema());
      return { nombre: `vista ${p.id}`, hacer: (_l, st) => st.getState().aplicarVista(p, { origen: "defecto" }), entorno: (e) => void (e.servido = false) };
    }
    case "deshacerVista":
      return { nombre: "deshacer vista", hacer: (_l, st) => st.getState().deshacerVista() };
    case "comparar": {
      const b = g.de([{ periodo: g.de(["2010", "2015", "2024-M06"]) }, { eleccionId: g.de(TODAS).id }, { versionId: "real" }]);
      // La B de otra elección se escribe en cada lado en su forma (P8c1): hoy tal cual; ahora, la que lee su dominio.
      return {
        nombre: `comparar ${JSON.stringify(b)}`,
        hacer: (lado, st) =>
          st.getState().setComparacion(
            lado === "hoy"
              ? (compareHoy.nuevaComparacion(b as compareHoy.CoordenadaB, "delta") as never)
              : nuevaComparacion(bDeGuardada(b) ?? (b as CoordenadaB), "delta"),
          ),
      };
    }
    case "quitarComparacion":
      return { nombre: "quitar comparación", hacer: (_l, st) => st.getState().quitarComparacion() };
    case "escenario":
      return {
        nombre: "escenario nuevo",
        hacer: (_l, st) => {
          const id = st.getState().createVersion();
          st.getState().setActiveVersion(id);
        },
      };
    case "escenarioReal":
      return { nombre: "volver a Real", hacer: (_l, st) => st.getState().setActiveVersion("real") };
    case "resetear":
      return { nombre: "resetear todo", hacer: (lado, _st, e) => abrirUrl(lado, "", e), entorno: (e) => { e.lista = false; e.servido = false; } };
    case "llegaLista":
      return { nombre: "llega la lista de elecciones", hacer: () => undefined, entorno: (e) => void (e.lista = true) };
    case "llegaDato":
      return { nombre: "llega el dato", hacer: () => undefined, entorno: (e) => void (e.servido = true) };
    case "recargaDato":
      return { nombre: "el dato vuelve a cargar", hacer: () => undefined, entorno: (e) => void (e.servido = false) };
    case "arranque":
      return { nombre: "arranque aplicado", hacer: (_l, st) => st.getState().marcarVistaUrlAplicada() };
  }
}

// ─── La prueba ───────────────────────────────────────────────────────────────

interface Resultado {
  secuencias: number;
  pasos: number;
  diferencias: { semilla: number; paso: number; traza: string[]; hoy: unknown; d8: unknown; que: string }[];
}

/** Lee de vuelta la URL de cada lado en una pestaña nueva y devuelve lo observable. */
function urlLeidaDeVuelta(lado: Lado, st: Store, env: Entorno) {
  const leida = abrirUrl(lado, urlDe(lado, st.getState()), env);
  return observable(lado, leida, env, false);
}

/** Cuántas veces se vio cada cosa (que la prueba no pase de largo por los casos que importan). */
const cobertura: Record<string, number> = {};
const contar = (k: string) => void (cobertura[k] = (cobertura[k] ?? 0) + 1);

// ─── P8a1: la elección derivada del tiempo frente a la guardada ──────────────

/** Los periodos de la jurisdicción de cada elección (lo que da el catálogo), por su id. */
const PERIODOS_DE: ReadonlyMap<string, { id: string; fecha: string }[]> = new Map(
  TODAS.map((e) => [e.id, eleccionesDeJurisdiccion(TODAS, jurisdiccionDe(e)).map((x) => ({ id: x.id, fecha: x.fecha }))]),
);
/** En cada paso, por qué la derivada es la que es. */
const derivadas: Partial<Record<PorQueEleccion, number>> = {};
/** Los pasos en que el tiempo dice otra elección que la guardada, con lo que se ve (la guardada). */
const discrepancias: { semilla: number; paso: number; ultimo: string; guardada: string; delTiempo: string | null; anioEje: number | null; cinta: number; electoral: boolean; lista: boolean; mapaConTiempo: boolean }[] = [];

/**
 * La elección derivada en el estado de D8 tras un paso: la del tiempo (`eleccionDelTiempo` sobre los
 * periodos de la jurisdicción de la guardada), y la que se ve (`eleccionVistaDe`), que tiene que ser la
 * guardada (lo de hoy) en todos los pasos. Devuelve qué falla, o `null`.
 */
function compararDerivada(semilla: number, paso: number, traza: string[], st: Store, env: Entorno): string | null {
  const s = st.getState();
  const d = eleccionDelTiempo(PERIODOS_DE.get(s.eleccionId) ?? null, s.eleccionId, s.tiempo, eleccionPorDefecto() || null);
  derivadas[d.por] = (derivadas[d.por] ?? 0) + 1;
  if (eleccionVistaDe(s) !== s.eleccionId) return `se ve ${eleccionVistaDe(s)} y la guardada es ${s.eleccionId}`;
  if (d.por !== "discrepa" && d.id !== s.eleccionId) return `la derivada (${d.id}, ${d.por}) no es la guardada (${s.eleccionId})`;
  if (d.por === "discrepa") {
    const v = render("d8", s, env);
    discrepancias.push({
      semilla, paso, ultimo: traza[traza.length - 1]!, guardada: s.eleccionId, delTiempo: d.id, anioEje: s.anioEje, cinta: v.anio,
      electoral: v.nuevo?.delCursor?.dominio === "electoral", lista: env.lista, mapaConTiempo: v.mapaConTiempo,
    });
  }
  return null;
}

function correr(semilla: number, longitud: number): Resultado["diferencias"][number] | null {
  const g = rng(semilla);
  // La cinta en los dos idiomas (sus nombres y sus fichas salen del catálogo traducido).
  IDIOMA = semilla % 2 === 0 ? "es" : "en";
  const env: Entorno = { lista: g.r() < 0.7, servido: g.r() < 0.5 };
  const guardados: Guardados = { hoy: null, d8: null };
  const inicio = g.r() < 0.5 ? "" : urlAleatoria(g);
  let hoy = abrirUrl("hoy", inicio, env, g.r() < 0.8);
  let d8 = abrirUrl("d8", inicio, env, hoy.getState().vistaUrlPendiente === false);
  const traza = [`inicio ${inicio || "(sin URL)"}`];
  for (let k = 0; k < longitud; k++) {
    const paso = pasoAleatorio(g, hoy.getState(), env, guardados);
    traza.push(paso.nombre);
    paso.entorno?.(env);
    const [antesHoy, antesD8, stHoy, stD8] = [hoy.getState(), d8.getState(), hoy, d8];
    hoy = (paso.hacer("hoy", hoy, env) as Store | undefined) ?? hoy;
    d8 = (paso.hacer("d8", d8, env) as Store | undefined) ?? d8;
    contar(`accion:${paso.nombre.split(" ")[0]}`);
    if (hoy.getState().anioPendiente !== null) contar("pendiente antes de asentar");
    if (hoy.getState().anioVisto === null) contar("sin año visto");
    if (hoy.getState().vistaUrlPendiente) contar("arranque sin aplicar");
    asentar("hoy", hoy, env);
    asentar("d8", d8, env);
    const a = observable("hoy", hoy, env);
    const b = observable("d8", d8, env);
    if (a.anioPendiente !== null) contar("pendiente sin resolver (sin lista)");
    if (a.mapaConTiempo) contar("mapa con año");
    if (!a.cintaSabida) contar("cinta sin saber");
    if (a.eleccionId !== "generales-2023-07-23") contar("otra elección");
    if (a.periodo?.includes("-")) contar("periodo de dentro del año o de un día");
    if (a.comparacion) contar("con comparación");
    const pintada = a.pintada as { tiempo: unknown; ticks: string[] };
    contar(pintada.tiempo ? "cinta de elecciones" : "cinta de periodos");
    if (pintada.ticks.some((x) => x.includes(":hermana"))) contar("cinta con hermanas");
    if (JSON.stringify(a) !== JSON.stringify(b)) return { semilla, paso: k, traza, hoy: a, d8: b, que: "estado" };
    const derivada = compararDerivada(semilla, k, traza, d8, env);
    if (derivada) return { semilla, paso: k, traza, hoy: a.eleccionId, d8: derivada, que: "elección derivada (P8a1)" };
    // Identidad de los memos: lo que leen el mapa, la Tabla y el Inspector no cambia de referencia
    // en D8 donde hoy no cambiaba (solo `tiempo`, que es nuevo).
    if (hoy === stHoy && d8 === stD8) {
      const cambiados = (x: AppState, y: AppState) =>
        // Solo lo que es una referencia (objetos y listas: lo que memoriza un `useMemo`); los valores
        // simples ya los compara lo observable, y los ids de las simulaciones son de cada store.
        Object.keys(y).filter((c) => {
          const v = (y as never)[c] as unknown;
          return v !== null && typeof v === "object" && (x as never)[c] !== v;
        });
      const deHoy = new Set(cambiados(antesHoy, hoy.getState()));
      const deMas = cambiados(antesD8, d8.getState()).filter((c) => c !== "tiempo" && !deHoy.has(c));
      if (deMas.length > 0) return { semilla, paso: k, traza, hoy: [...deHoy], d8: deMas, que: "identidad" };
      for (const c of deHoy) contar(`identidad cambiada hoy: ${c}`);
    }
    // Lo guardado: (c) el mismo JSON en los dos lados, y (a) lo que guarda D8 lo abre igual la base.
    if (paso.nombre === "guardar escenario" && guardados.hoy && guardados.d8) {
      contar("guardado comparado");
      if (guardadoComparable(guardados.d8) !== guardadoComparable(guardados.hoy)) {
        return { semilla, paso: k, traza, hoy: guardados.hoy, d8: guardados.d8, que: "lo guardado" };
      }
      // La base abre lo que guarda P8a2 si admite el número (`comoSchema21`: la vuelta atrás).
      const abrirEn = (lado: Lado) => {
        const st = abrirUrl(lado, "", env);
        const p = lado === "hoy" ? comoSchema21(guardados.d8!) : guardados.d8!;
        st.getState().aplicarWorkspace(JSON.parse(JSON.stringify(p)) as WorkspacePayload);
        asentar(lado, st, env);
        return observable(lado, st, env);
      };
      const enBase = abrirEn("hoy");
      const enD8 = abrirEn("d8");
      if (JSON.stringify(enBase) !== JSON.stringify(enD8)) return { semilla, paso: k, traza, hoy: enBase, d8: enD8, que: "lo guardado por D8, abierto en la base" };
    }
    const ua = urlLeidaDeVuelta("hoy", hoy, env);
    const ub = urlLeidaDeVuelta("d8", d8, env);
    if (JSON.stringify(ua) !== JSON.stringify(ub)) return { semilla, paso: k, traza, hoy: ua, d8: ub, que: "url leída de vuelta" };
  }
  return null;
}

const N_SECUENCIAS = Number(process.env.DM_TIEMPO_SECUENCIAS ?? 3000);

describe("tiempo único: los reductores de D8 y la cinta de D10 dan lo mismo que los de hoy (fase 4, D8 y D10)", () => {
  it(`${N_SECUENCIAS} secuencias generadas con semilla, de 5 a 25 acciones: cero diferencias`, async () => {
    const diferencias: Resultado["diferencias"] = [];
    let pasos = 0;
    const desde = Number(process.env.DM_TIEMPO_DESDE ?? 0);
    for (let i = desde; i < desde + N_SECUENCIAS; i++) {
      const semilla = 0xd8 * 100_000 + i;
      const longitud = 5 + (i % 21);
      pasos += longitud;
      // Cede el hilo de vez en cuando: el trabajador de vitest tiene que poder contestar.
      if (i % 50 === 0) await new Promise((r) => setTimeout(r, 0));
      const d = correr(semilla, longitud);
      if (d) {
        diferencias.push(d);
        break;
      }
    }
    // La primera diferencia, entera, para poder reproducirla.
    expect(diferencias.slice(0, 1)).toEqual([]);
    if (diferencias.length === 0) expect(pasos).toBeGreaterThanOrEqual(N_SECUENCIAS * 5);
    // Lo que recorrieron (para el informe: que las secuencias pasan por los estados a medias).
    console.info(`tiempo único: ${N_SECUENCIAS} secuencias, ${pasos} pasos`, JSON.stringify(cobertura));
    // P8a1: por qué la elección derivada es la guardada en cada paso, y dónde el tiempo dice otra.
    const resumen: Record<string, number> = {};
    for (const x of discrepancias) {
      const k = `${x.electoral ? "mirando lo electoral" : "mirando otra cosa"}${x.mapaConTiempo ? ", mapa con año" : ""}${x.lista ? "" : ", sin lista"}; cinta ${x.cinta === x.anioEje ? "en el año del cursor" : "en otro"}`;
      resumen[k] = (resumen[k] ?? 0) + 1;
    }
    console.info(`elección derivada (P8a1): ${JSON.stringify(derivadas)}; discrepa en ${discrepancias.length} pasos ${JSON.stringify(resumen)}`);
    console.info(`ejemplos: ${JSON.stringify(discrepancias.filter((x) => x.electoral).slice(0, 5))} ${JSON.stringify(discrepancias.filter((x) => !x.electoral).slice(0, 3))}`);
    // Mirando lo electoral sobre un mapa sin año y con la lista ya llegada, lo que se ve es la guardada y
    // la cinta está en su año (el cursor que no casa con ella no se enseña). Con el mapa con año, la
    // cinta es la del mapa; sin la lista, no hay elecciones en la cinta.
    for (const x of discrepancias.filter((y) => y.electoral && y.lista && !y.mapaConTiempo)) {
      const guardada = TODAS.find((e) => e.id === x.guardada);
      if (guardada) expect(x.cinta).toBe(anioDeEleccion(guardada));
    }
  }, 600_000);

  /** Secuencias escritas a mano: los casos que el encargo nombra. */
  const env = (): Entorno => ({ lista: true, servido: true });
  const ambos = (pasos: ((lado: Lado, st: Store, e: Entorno) => Store | void)[], inicio = "", e = env()) => {
    let hoy = abrirUrl("hoy", inicio, e);
    let d8 = abrirUrl("d8", inicio, e);
    const vistos: unknown[] = [];
    for (const p of pasos) {
      hoy = (p("hoy", hoy, e) as Store | undefined) ?? hoy;
      d8 = (p("d8", d8, e) as Store | undefined) ?? d8;
      asentar("hoy", hoy, e);
      asentar("d8", d8, e);
      const a = observable("hoy", hoy, e);
      expect(observable("d8", d8, e)).toEqual(a);
      expect(urlLeidaDeVuelta("d8", d8, e)).toEqual(urlLeidaDeVuelta("hoy", hoy, e));
      vistos.push(a);
    }
    return vistos as ReturnType<typeof observable>[];
  };
  const cinta = (anio: number) => (lado: Lado, st: Store, e: Entorno) => escritores.irAAnio(lado, st, render(lado, st.getState(), e), anio);
  const dato = (m: QueryMetric | null) => (_l: Lado, st: Store) => st.getState().setDato({ metrica: m });
  const periodo = (p: string | null) => (lado: Lado, st: Store) => escritores.periodo(lado, st, p);
  const fronteras = (f: string | null) => (_l: Lado, st: Store) => st.getState().setFuenteFronteras(f);
  const eleccion = (id: string) => (lado: Lado, st: Store, e: Entorno) =>
    escritores.irAEleccion(lado, st, render(lado, st.getState(), e), TODAS.find((x) => x.id === id)!);

  it("el día de una elección: la de abril y la de noviembre de 2019", () => {
    const v = ambos([dato({ kind: "resultado" }), eleccion("generales-2019-04-28"), cinta(2020), cinta(2019), eleccion("generales-2019-04-28")]);
    expect(v[1]!.eleccionId).toBe("generales-2019-04-28");
    expect(v[2]!.eleccionId).toBe("generales-2019-11-10");
    expect(v[4]!.cinta).toBe(2019);
  });

  it("un año sin elección y antes de la primera", () => {
    const v = ambos([dato({ kind: "resultado" }), cinta(2021), cinta(1996), dato(ind("pib")), cinta(1980), dato({ kind: "resultado" })]);
    expect(v[1]).toMatchObject({ eleccionId: "generales-2019-11-10", cinta: 2021 });
    // De 1980 a lo electoral: no hay elecciones de 1980, va a la primera.
    expect(v[5]).toMatchObject({ eleccionId: "generales-1996-03-03", cinta: 1996 });
  });

  it("un dato mensual y un dato sin ese año", () => {
    const v = ambos([dato(ind("paro_registrado")), periodo("2024-M06"), cinta(2024), cinta(2010), dato(ind("renta")), cinta(2011)]);
    expect(v[1]!.periodo).toBe("2024-M06");
    expect(v[2]!.periodo).toBe("2024-M06");
    expect(v[3]!.periodo).toBe("2010");
    // La renta empieza en 2015: el dato se queda en 2010, sin dato, no salta al último.
    expect(v[4]!.periodo).toBe("2010");
  });

  it("el histórico con fecha anterior al año 1 y vuelta al mapa de hoy", () => {
    const v = ambos([fronteras("cliopatria"), cinta(-500), fronteras(null), dato({ kind: "resultado" })], "?t=2015&d=ind:pib");
    expect(v[1]!.asOf).toBe("-500");
    expect(v[2]!.asOf).toBe("-500");
  });

  it("la comparación B con su propio tiempo, y una URL de hoy con todo a la vez", () => {
    ambos(
      [(_l, st) => st.getState().setComparacion(nuevaComparacion({ periodo: "2010" }, "delta")), cinta(2015), dato({ kind: "resultado" }), cinta(2016)],
      "?d=ind:pib&t=2019&el=generales-2015-12-20&as=1914-06-28&ae=2021&fr=openhistoricalmap",
    );
  });

  it("sin dato (la lente «Gobierno») tras un periodo del Gestor: la cinta vuelve a donde se soltó", () => {
    const v = ambos([dato(ind("pib")), cinta(2015), periodo("2005"), dato(null), (_l, st) => st.getState().setLens({ kind: "gobierno" } as Lens)]);
    expect(v[2]!.cinta).toBe(2005);
    expect(v[3]!.cinta).toBe(2015);
  });
});

describe("las URL de hoy siguen abriendo lo mismo, y la que escribe D8 vuelve a abrir lo mismo", () => {
  const env: Entorno = { lista: true, servido: true };
  const g = rng(0x0d8);
  const generadas = Array.from({ length: 300 }, () => urlAleatoria(g));
  const urls = [...dorado.vistas.map((v) => v.url.replace(/^\/(en)?\??/, "")), ...generadas];

  /** Lo del tiempo de lo observable: tiene que volver tal cual por la URL que escribe D8. */
  const DEL_TIEMPO = ["cinta", "cintaSabida", "eleccionId", "asOf", "mapaConTiempo", "periodo", "anioEje", "anioVisto", "anioPendiente", "comparacion"] as const;

  it(`${urls.length} URL (las ${dorado.vistas.length} del comparador y 300 de tiempo generadas)`, async () => {
    // 438 + las 12 de los puntos de D13b (`rp=puntos`, al final del dorado) + las 54 electorales de P0b
    // (fase 5: lentes, paneles y escenarios) + las 2 de P7b (Editar y Pactos con escenario) + las 5 de
    // P7c (cada re-reparto del territorio con un swing, y el distrito único con otra regla) + las 12 de
    // H0 (fase 6: la lente de gobierno, el Inspector histórico, la segunda opinión y un dato de época).
    expect(dorado.vistas.length).toBe(523);
    const fallos: string[] = [];
    /** Las que hoy tampoco vuelven tal cual por su URL (lo que no es del tiempo), con qué cambia. */
    const deHoy = new Map<string, number>();
    for (const [n, q] of urls.entries()) {
      if (n % 50 === 0) await new Promise((r) => setTimeout(r, 0));
      const hoySt = abrirUrl("hoy", q, env);
      const hoy = observable("hoy", hoySt, env);
      const d8st = abrirUrl("d8", q, env);
      const d8 = observable("d8", d8st, env);
      if (JSON.stringify(hoy) !== JSON.stringify(d8)) fallos.push(`leída: ${q}`);
      // Ida y vuelta: la URL que escribe D8 para ese estado abre el mismo estado del tiempo, y lo
      // mismo que la ida y vuelta de hoy en todo lo demás.
      const vueltaD8 = observable("d8", abrirUrl("d8", urlDe("d8", d8st.getState()), env), env);
      const vueltaHoy = observable("hoy", abrirUrl("hoy", urlDe("hoy", hoySt.getState()), env), env);
      if (JSON.stringify(vueltaD8) !== JSON.stringify(vueltaHoy)) fallos.push(`ida y vuelta distinta de la de hoy: ${q}`);
      const tiempo = DEL_TIEMPO.filter((k) => JSON.stringify(d8[k]) !== JSON.stringify(vueltaD8[k]));
      if (tiempo.length > 0) fallos.push(`ida y vuelta del tiempo: ${q} [${tiempo.join(", ")}]`);
      for (const k of Object.keys(d8) as (keyof typeof d8)[]) {
        if (JSON.stringify(d8[k]) !== JSON.stringify(vueltaD8[k])) deHoy.set(k, (deHoy.get(k) ?? 0) + 1);
      }
    }
    expect(fallos).toEqual([]);
    // Hoy, lo que no vuelve tal cual por la URL no es del tiempo: el nivel de una vista que la URL
    // escribe vacía (vuelve al aterrizaje) y la selección de datos, que no viaja en el enlace.
    expect([...deHoy.keys()].every((k) => ["nivel", "url", "seleccion", "datoEnMapa"].includes(k))).toBe(true);
  }, 120_000);

  /**
   * P8a1 (fase 5): la elección por defecto ya no es un literal. 60 enlaces escogidos (con y sin `el=`, con
   * año, con `as=`, con comparación, de otras elecciones, los de `/en` —el idioma va en la ruta: la
   * consulta es la misma— y enlaces viejos del dorado del comparador) abren el mismo estado que hoy (el
   * lado «hoy», con el literal) y escriben la misma URL; y su URL, abierta otra vez, el mismo estado.
   */
  const ENLACES_P8A1 = [
    // Sin `el=`: la por defecto.
    "", "d=resultado", "d=resultado&n=ccaa", "d=resultado&n=provincia&l=participacion", "l=ganador", "d=pct_votos%3APSOE",
    "d=ind:pib&n=provincia", "n=pais", "d=resultado&panel=tabla", "d=resultado&sel=id:283130",
    // Con año de la cinta o periodo.
    "d=resultado&ae=2021", "d=resultado&ae=2010", "d=resultado&ae=1990", "d=resultado&t=2019", "d=ind:pib&ae=2016", "ae=2019",
    // Con la fecha del mapa.
    "d=resultado&as=1914-06-28&fr=openhistoricalmap", "n=pais&fr=openhistoricalmap&as=1900", "d=resultado&rp=puntos",
    // Con comparación.
    "d=resultado&cmp=t:generales-2019-11-10", "d=resultado&cmp=t:generales-2023-07-23", "d=resultado&cmp=p:2010", "d=ind:pib&cmp=p:2015",
    "d=resultado&el=generales-2019-11-10&cmp=t:generales-2023-07-23&cmpm=delta",
    // Con `el=`: la por defecto escrita a mano, las demás, las de otra cámara, de fuera y una que no existe.
    "el=generales-2023-07-23", "d=resultado&el=generales-2023-07-23&n=ccaa",
    ...TODAS.filter((e) => e.id !== "generales-2023-07-23").map((e) => `d=resultado&el=${e.id}`),
    "d=resultado&el=no-existe-2000", "el=", "d=resultado&el=generales-2019-04-28&ae=2019", "d=resultado&el=generales-2015-12-20&ae=2021",
    "d=resultado&el=de-bundestag-2021-09-26&n=circunscripcion", "d=resultado&el=senado-2019-04-28&ae=2020",
    "d=ind:poblacion&el=generales-2008-03-09&ae=2010", "d=resultado&el=generales-2019-11-10&ae=2021", "d=resultado&el=europeas-2019-05-26&ae=2019",
  ];
  // Los de `/en` (la misma consulta) y enlaces viejos del dorado con y sin elección.
  const VIEJOS = dorado.vistas.map((v) => v.url).filter((u) => u.includes("d=resultado") || u.includes("el="));
  const enlaces = [
    ...ENLACES_P8A1,
    ...["d=resultado", "d=resultado&el=generales-2016-06-26", "d=resultado&ae=2021&cmp=t:generales-2019-11-10"].map((q) => `/en?${q}`),
    ...VIEJOS.filter((_, i) => i % Math.ceil(VIEJOS.length / 10) === 0).slice(0, 10),
  ].map((u) => u.replace(/^\/(en)?\??/, ""));

  it("60 enlaces (P8a1): mismo estado resuelto y misma URL canónica que con la elección por defecto literal", () => {
    expect(eleccionPorDefecto()).toBe("generales-2023-07-23");
    expect(enlaces.length).toBe(60);
    const fallos: string[] = [];
    for (const q of enlaces) {
      const hoySt = abrirUrl("hoy", q, env);
      const d8st = abrirUrl("d8", q, env);
      const hoy = observable("hoy", hoySt, env);
      const d8 = observable("d8", d8st, env);
      if (JSON.stringify(hoy) !== JSON.stringify(d8)) fallos.push(`leída: ${q}`);
      if (urlDe("d8", d8st.getState()) !== urlDe("hoy", hoySt.getState())) fallos.push(`URL canónica: ${q}`);
      const vueltaD8 = observable("d8", abrirUrl("d8", urlDe("d8", d8st.getState()), env), env);
      const vueltaHoy = observable("hoy", abrirUrl("hoy", urlDe("hoy", hoySt.getState()), env), env);
      if (JSON.stringify(vueltaD8) !== JSON.stringify(vueltaHoy)) fallos.push(`ida y vuelta: ${q}`);
    }
    expect(fallos).toEqual([]);
  });

  /**
   * P8a2 (fase 5): la vuelta y el tier viven en la medida del resultado, y la URL no cambia. 20 enlaces con
   * `vu`/`ti` (de una elección que los tiene, de una que no —el arranque los corrige— y de una que la lista
   * no trae) y con la B de la comparación con vuelta y tier (`t:<id>:v2:t2`): el mismo estado resuelto
   * (con la vuelta y el tier) que hoy, la misma URL canónica, y la misma otra vez por su URL.
   */
  const ENLACES_P8A2 = [
    "d=resultado&el=de-bundestag-2021-09-26&n=circunscripcion&ti=2",
    "d=resultado&el=de-bundestag-2021-09-26&n=circunscripcion&vu=2",
    "d=resultado&el=de-bundestag-2021-09-26&n=circunscripcion&vu=2&ti=2",
    "d=resultado&el=de-bundestag-2021-09-26&ti=2&ae=2021",
    "d=ind:pib&el=de-bundestag-2021-09-26&ti=2",
    "d=resultado&vu=2", "d=resultado&ti=2", "d=pct_votos%3APSOE&vu=2&ti=2", "d=resultado&vu=3&ti=x",
    "d=resultado&el=fr-presidentielle-2022&vu=2",
    "d=resultado&el=fr-presidentielle-2022&n=circunscripcion&vu=2&ti=2",
    "d=resultado&el=fr-presidentielle-2022&vu=2&ae=2022&l=participacion",
    "d=resultado&cmp=t:generales-2019-11-10:v2",
    "d=resultado&cmp=t:generales-2019-11-10:t2",
    "d=resultado&cmp=t:generales-2019-11-10:v2:t2&cmpm=delta",
    "d=resultado&el=fr-presidentielle-2022&vu=2&cmp=t:fr-presidentielle-2017:v2",
    "d=resultado&el=fr-presidentielle-2022&vu=2&ti=2&cmp=t:fr-presidentielle-2022&cmpm=delta",
    "d=resultado&el=de-bundestag-2021-09-26&n=circunscripcion&ti=2&cmp=t:de-bundestag-2017-09-24:t2",
    "d=resultado&el=de-bundestag-2021-09-26&n=circunscripcion&ti=2&cmp=t:generales-2019-11-10:v2:t2&cmpm=delta",
    "/en?d=resultado&el=de-bundestag-2021-09-26&n=circunscripcion&ti=2",
  ].map((u) => u.replace(/^\/(en)?\??/, ""));

  it("20 enlaces con `vu`/`ti` y con la B de la comparación con vuelta y tier (P8a2): mismo estado y misma URL", () => {
    expect(ENLACES_P8A2.length).toBe(20);
    const fallos: string[] = [];
    let conVueltaOTier = 0;
    for (const q of ENLACES_P8A2) {
      const hoySt = abrirUrl("hoy", q, env);
      const d8st = abrirUrl("d8", q, env);
      const hoy = observable("hoy", hoySt, env);
      const d8 = observable("d8", d8st, env);
      if (hoy.vuelta === 2 || hoy.tier === 2) conVueltaOTier++;
      // Los derivados que leen otros pasos (`s.vuelta`, `s.tier`) son los de la medida.
      const s = d8st.getState();
      if (s.vuelta !== vueltaDeResultado(s.resultado) || s.tier !== tierDeResultado(s.resultado)) fallos.push(`derivados: ${q}`);
      if (JSON.stringify(hoy) !== JSON.stringify(d8)) fallos.push(`leída: ${q}`);
      if (urlDe("d8", d8st.getState()) !== urlDe("hoy", hoySt.getState())) fallos.push(`URL canónica: ${q}`);
      const vueltaD8 = observable("d8", abrirUrl("d8", urlDe("d8", d8st.getState()), env), env);
      const vueltaHoy = observable("hoy", abrirUrl("hoy", urlDe("hoy", hoySt.getState()), env), env);
      if (JSON.stringify(vueltaD8) !== JSON.stringify(vueltaHoy)) fallos.push(`ida y vuelta: ${q}`);
      for (const k of ["vuelta", "tier", "comparacion", "eleccionId"] as const) {
        if (JSON.stringify(vueltaD8[k]) !== JSON.stringify(d8[k])) fallos.push(`no vuelve igual (${k}): ${q}`);
      }
    }
    expect(fallos).toEqual([]);
    // La red mira de verdad vueltas y tiers distintos de 1 (los demás los corrige el arranque, igual que hoy).
    expect(conVueltaOTier).toBeGreaterThanOrEqual(10);
  });
});

/**
 * P8c1 (fase 5): comparar con otra elección es comparar con otro periodo. En memoria la B es
 * `{ periodo, medida }`; en la URL sigue siendo `t:<id>[:v2][:t2]` o `p:<periodo>`. 40 enlaces con B de
 * tiempo (otra elección de las generales, con 2.ª vuelta y con tier 2, de fuera, otro periodo de un
 * indicador y las que no casan con el dato), cada uno abierto y, después, con un cambio de dato o de
 * elección: el mismo estado (la comparación en su forma guardada, que es la de hoy) y la misma URL
 * canónica que hoy, y la misma otra vez por su URL.
 */
describe("P8c1: la B de tiempo en enlaces, con cambio de dato o de elección después", () => {
  const env: Entorno = { lista: true, servido: true };
  const GENERALES = REALES.filter((e) => e.id.startsWith("generales-")).map((e) => e.id);
  const ENLACES_P8C1 = [
    // La 2023 contra cada una de las otras nueve generales.
    ...GENERALES.filter((id) => id !== "generales-2023-07-23").map((id) => `d=resultado&cmp=t:${id}`),
    // Otra A, otros modos, otro nivel y otra medida electoral.
    "d=resultado&el=generales-2019-11-10&cmp=t:generales-2016-06-26&cmpm=delta",
    "d=resultado&el=generales-2015-12-20&cmp=t:generales-2011-11-20&cmpm=ratio",
    "d=resultado&el=generales-2008-03-09&cmp=t:generales-2004-03-14&cmpm=flip&n=ccaa",
    "d=pct_votos%3APSOE&cmp=t:generales-2019-04-28&cmpm=delta",
    "d=participacion&el=generales-1996-03-03&cmp=t:generales-2000-03-12",
    "d=resultado&el=generales-2023-07-23&cmp=t:generales-2023-07-23",
    "d=resultado&n=municipio&dr=provincia:28&cmp=t:generales-2019-11-10",
    "d=resultado&el=generales-2019-04-28&n=provincia&cmp=t:generales-2019-11-10",
    // Una medida cruzada en el mapa (su texto lleva la elección de referencia), con y sin B.
    "d=delta_pct_votos%3APSOE%3Agenerales-2019-04-28&cmp=t:generales-2016-06-26&cmpm=delta",
    "d=flip_vs%3Agenerales-2019-11-10",
    // Con 2.ª vuelta y con tier 2 (de fuera y de las generales, que no los tienen).
    "d=resultado&cmp=t:generales-2016-06-26:v2", "d=resultado&cmp=t:generales-2016-06-26:t2",
    "d=resultado&cmp=t:generales-2016-06-26:v2:t2&cmpm=ratio",
    "d=resultado&el=generales-2016-06-26&cmp=t:generales-2016-06-26:v2",
    "d=resultado&el=de-bundestag-2021-09-26&n=circunscripcion&cmp=t:de-bundestag-2021-09-26:t2",
    "d=resultado&el=de-bundestag-2021-09-26&n=circunscripcion&ti=2&cmp=t:de-bundestag-2021-09-26",
    "d=resultado&el=fr-presidentielle-2022&vu=2&cmp=t:fr-presidentielle-2022",
    "d=resultado&el=fr-presidentielle-2022&cmp=t:fr-presidentielle-2022:v2&cmpm=delta",
    // Otra cámara, otra jurisdicción, y una elección que no existe.
    "d=resultado&el=senado-2019-04-28&cmp=t:generales-2019-04-28",
    "d=resultado&el=europeas-2019-05-26&cmp=t:generales-2019-04-28",
    "d=resultado&cmp=t:no-existe-2000",
    // Otro periodo de un indicador, y las B que no casan con el dato (un enlace editado a mano).
    "d=ind:pib&cmp=p:2015", "d=ind:poblacion&cmp=p:2010&cmpm=delta", "d=ind:pib&ae=2021&cmp=p:2019&cmpm=ratio",
    "d=ind:pib&cmp=t:generales-2019-11-10", "d=resultado&cmp=p:2015", "cmp=t:generales-2019-11-10", "cmp=p:2015",
    "/en?d=resultado&cmp=t:generales-2019-11-10", "/en?d=resultado&el=de-bundestag-2021-09-26&n=circunscripcion&cmp=t:de-bundestag-2021-09-26:t2",
    "/en?d=ind:pib&cmp=p:2015&cmpm=delta",
  ].map((u) => u.replace(/^\/(en)?\??/, ""));
  /** Lo que se hace después de abrir el enlace: cambiar de dato o de elección (y nada). */
  const DESPUES: Array<[string, (st: Store) => void]> = [
    ["nada", () => {}],
    ["dato pct_votos:PSOE", (st) => st.getState().setDato({ metrica: { kind: "pct_votos", sigla: "PSOE" } as QueryMetric })],
    ["dato ind:pib", (st) => st.getState().setDato({ metrica: ind("pib") })],
    ["dato resultado", (st) => st.getState().setDato({ metrica: { kind: "resultado" } as QueryMetric })],
    ["elegir 2019-11", (st) => st.getState().elegirEleccion(TODAS.find((e) => e.id === "generales-2019-11-10")!)],
    ["elegir 2016", (st) => st.getState().elegirEleccion(TODAS.find((e) => e.id === "generales-2016-06-26")!)],
    ["elegir Bundestag", (st) => st.getState().elegirEleccion(TODAS.find((e) => e.id === "de-bundestag-2021-09-26")!)],
    ["elegir Senado", (st) => st.getState().elegirEleccion(TODAS.find((e) => e.id === "senado-2019-04-28")!)],
  ];

  it("40 enlaces × 8 continuaciones: mismo estado, misma URL canónica y la misma otra vez por su URL", () => {
    expect(ENLACES_P8C1.length).toBe(40);
    const fallos: string[] = [];
    let conB = 0;
    for (const q of ENLACES_P8C1) {
      for (const [que, hacer] of DESPUES) {
        const hoySt = abrirUrl("hoy", q, env);
        const d8st = abrirUrl("d8", q, env);
        hacer(hoySt);
        hacer(d8st);
        asentar("hoy", hoySt, env);
        asentar("d8", d8st, env);
        const hoy = observable("hoy", hoySt, env);
        const d8 = observable("d8", d8st, env);
        if (hoy.comparacion) conB++;
        if (JSON.stringify(hoy) !== JSON.stringify(d8)) fallos.push(`leída (${que}): ${q}`);
        if (urlDe("d8", d8st.getState()) !== urlDe("hoy", hoySt.getState())) fallos.push(`URL canónica (${que}): ${q}`);
        const vueltaD8 = observable("d8", abrirUrl("d8", urlDe("d8", d8st.getState()), env), env);
        const vueltaHoy = observable("hoy", abrirUrl("hoy", urlDe("hoy", hoySt.getState()), env), env);
        if (JSON.stringify(vueltaD8) !== JSON.stringify(vueltaHoy)) fallos.push(`ida y vuelta (${que}): ${q}`);
      }
    }
    expect(fallos).toEqual([]);
    // La red mira de verdad estados con comparación (las demás las quita el cambio, igual que hoy).
    expect(conB).toBeGreaterThanOrEqual(150);
  });
});

/**
 * P8c1: las medidas cruzadas llevan `periodo` en memoria, y se GUARDAN como siempre, con `eleccionId`:
 * lo que guarda D8 para un estado con medidas cruzadas (el dato, la selección, una consulta, un campo del
 * Inspector) es, byte a byte, lo que guarda la base para el mismo estado, y la base lo abre (su `validar`,
 * copiado aquí de `e9afa65e`, lo acepta tal cual).
 */
describe("P8c1: las medidas cruzadas se guardan como en la base", () => {
  const env: Entorno = { lista: true, servido: true };
  const REFS = [...REALES.filter((e) => e.id.startsWith("generales-")).map((e) => e.id), "de-bundestag-2021-09-26", "no-existe-2000"];
  /** Cada medida cruzada contra `ref`: la de memoria de la base (`eleccionId`) y la de D8 (`periodo`). */
  const cruzadas = (ref: string): Array<[Record<string, unknown>, Record<string, unknown>]> => [
    ...["ganador_en", "delta_participacion", "flip_vs"].map((kind): [Record<string, unknown>, Record<string, unknown>] => [
      { kind, eleccionId: ref },
      { kind, periodo: ref },
    ]),
    ...["PSOE", "PP"].map((sigla): [Record<string, unknown>, Record<string, unknown>] => [
      { kind: "delta_pct_votos", sigla, eleccionId: ref },
      { kind: "delta_pct_votos", sigla, periodo: ref },
    ]),
  ];
  /** El `validar` de la base (`e9afa65e`, `dominios/electoral/descriptores.ts`): devuelve la medida tal cual o `null`. */
  const esTexto = (x: unknown) => typeof x === "string" && x.length > 0;
  const validarBase = (raw: Record<string, unknown>) =>
    raw.kind === "delta_pct_votos" ? (esTexto(raw.sigla) && esTexto(raw.eleccionId) ? raw : null) : esTexto(raw.eleccionId) ? raw : null;
  /** Un estado con la medida en todos los sitios que se guardan. */
  const conMedida = (lado: Lado, m: Record<string, unknown>) => {
    const st = storeDe(lado);
    const s = st.getState();
    st.setState({
      dato: { ...s.dato, metrica: m as unknown as QueryMetric },
      datosSeleccion: [{ ...s.dato, metrica: m }] as never,
      savedQueries: [
        { id: "q1", label: "Q", root: { kind: "leaf", condition: { metric: m, operator: "eq", value: 1 } }, periodo: null, nivel: null, color: "#000" },
      ] as never,
      inspectorItems: [{ tipo: "campo", metrica: m }] as never,
    });
    return st;
  };

  it("guarda el mismo JSON que la base, y la base lo abre", () => {
    const fallos: string[] = [];
    let casos = 0;
    for (const ref of REFS)
      for (const [deBase, deD8] of cruzadas(ref)) {
        const hoySt = conMedida("hoy", deBase);
        // En D8, la de memoria (`periodo`) y una de antes que llegó tal cual (una consulta de la BD, `eleccionId`).
        for (const m of [deD8, deBase]) {
          const d8st = conMedida("d8", m);
          const guardado = d8st.getState().capturarWorkspace();
          const guardadoHoy = hoySt.getState().capturarWorkspace();
          const que = `${JSON.stringify(m)}`;
          // El escenario, salvo las consultas (P8a2 cambió su ancla), contra el escenario de la base.
          if (guardadoComparable({ ...guardado, gruposDatos: undefined }) !== guardadoComparable({ ...guardadoHoy, gruposDatos: undefined }))
            fallos.push(`escenario: ${que}`);
          // Las consultas: la base las guarda tal cual estaban en memoria (con `eleccionId`).
          if (JSON.stringify(guardado.gruposDatos) !== JSON.stringify(hoySt.getState().savedQueries)) fallos.push(`consultas: ${que}`);
          const textoMedida = JSON.stringify(deBase);
          if (!JSON.stringify(guardado).includes(textoMedida) || JSON.stringify(guardado).includes('"periodo":"' + ref + '"'))
            fallos.push(`no va en la forma de la base: ${que}`);
          // La base lo valida tal cual (no cae).
          const metricas = [guardado.vista?.dato?.metrica, guardado.vista?.datosSeleccion?.[0]?.metrica, guardado.gruposDatos?.[0]?.root];
          const enConsulta = (guardado.gruposDatos?.[0]?.root as { condition?: { metric?: Record<string, unknown> } })?.condition?.metric;
          for (const x of [metricas[0], metricas[1], enConsulta] as Array<Record<string, unknown> | undefined>)
            if (!x || JSON.stringify(validarBase(x)) !== textoMedida) fallos.push(`la base no la valida: ${que} ${JSON.stringify(x)}`);
          // Y la base (el store de hoy) lo abre igual que lo suyo.
          const abrir = (p: WorkspacePayload) => {
            const st = storeDe("hoy");
            st.getState().aplicarWorkspace(JSON.parse(JSON.stringify(comoSchema21(p))) as WorkspacePayload);
            st.getState().marcarVistaUrlAplicada();
            asentar("hoy", st, env);
            return st;
          };
          const a = abrir(guardado);
          const b = abrir(guardadoHoy);
          if (JSON.stringify(observable("hoy", a, env, false)) !== JSON.stringify(observable("hoy", b, env, false))) fallos.push(`la base lo abre distinto: ${que}`);
          casos++;
        }
      }
    expect(fallos).toEqual([]);
    expect(casos).toBe(REFS.length * 5 * 2);
  });
});

/**
 * Lo que guarda P8a2 (schema 22) en la forma de la base (21): el mismo JSON sin `vista.resultado` y con
 * el número 21. Es lo que vería un build anterior que solo admitiera el 22 (la vuelta atrás). La medida
 * tiene que ser la de su copia `vista.vuelta`/`vista.tier`, o no es la misma pregunta.
 */
function comoSchema21(p: WorkspacePayload): WorkspacePayload {
  if (p.schema !== 22) return p;
  if (!p.vista) return { ...p, schema: 21 };
  const { resultado, ...vista } = p.vista;
  const deLaCopia = medidaResultado({ vuelta: sanearVuelta(vista.vuelta), tier: sanearTier(vista.tier) });
  if (JSON.stringify(resultado) !== JSON.stringify(deLaCopia)) {
    throw new Error(`la medida guardada no es la de su copia: ${JSON.stringify(p.vista)}`);
  }
  return { ...p, schema: 21, vista };
}

/**
 * Lo que guarda un build sin D8 y uno con D8, para el mismo estado, en forma comparable: los ids de
 * las simulaciones (`uid()`, distintos en cada store) cambiados por su puesto.
 */
function guardadoComparable(p: WorkspacePayload): string {
  let txt = JSON.stringify(comoSchema21(p));
  (p.simulaciones ?? []).forEach((v, i) => {
    txt = txt.split(JSON.stringify(v.id)).join(JSON.stringify(`#sim${i}`));
  });
  return txt;
}

describe("lo guardado: la base lo abre igual que D8 y D8 lo abre igual que la base (vuelta atrás segura)", () => {
  const env: Entorno = { lista: true, servido: true };
  /** Abre un payload en una pestaña nueva de cada lado. */
  const abrir = (lado: Lado, p: WorkspacePayload) => {
    const st = storeDe(lado);
    st.getState().aplicarWorkspace(JSON.parse(JSON.stringify(p)) as WorkspacePayload);
    st.getState().marcarVistaUrlAplicada();
    asentar(lado, st, env);
    return st;
  };

  // Cada combinación de campos del tiempo que hoy se puede guardar en un escenario.
  const ELECCIONES = [undefined, "generales-2019-04-28", "senado-2019-04-28", "no-existe-2000"];
  const ASOF = [undefined, null, "1700", "1914-06-28", "-0044", "basura"];
  const ANIO_EJE = [undefined, null, 2021, 1950, "2016", "x"];
  const PERIODO: (string | null)[] = [null, "2015", "2024-M06", "2019-04-28"];
  const FRONTERAS_G: (string | null)[] = [null, "openhistoricalmap", "cliopatria", "cshapes_2_0", "historical_basemaps", "chronoatlas"];
  const METRICA: (QueryMetric | null)[] = [ind("pib"), { kind: "resultado" } as QueryMetric, null];
  const casos: WorkspacePayload[] = [];
  for (const eleccionId of ELECCIONES)
    for (const asOf of ASOF)
      for (const anioEje of ANIO_EJE)
        for (const periodo of PERIODO)
          for (const fuenteFronteras of FRONTERAS_G)
            for (const metrica of METRICA) {
              const vista: Record<string, unknown> = {
                nivel: "provincia",
                dato: { metrica, variante: null, dimensiones: null, periodo, dataset: null, vintage: { modo: "vigente" } },
                fuenteFronteras,
                comparacion: periodo ? nuevaComparacion({ periodo: "2010" }, "delta") : null,
              };
              if (eleccionId !== undefined) vista.eleccionId = eleccionId;
              if (asOf !== undefined) vista.asOf = asOf;
              if (anioEje !== undefined) vista.anioEje = anioEje;
              casos.push({ schema: 21, vista } as unknown as WorkspacePayload);
            }

  it(`${casos.length} escenarios del schema 21 y los mismos del 20: (b) abren igual en D8; (c) D8 guarda el mismo JSON que la base; (a) lo que guarda D8 lo abre igual la base`, async () => {
    expect(casos.length).toBe(4 * 6 * 6 * 4 * 6 * 3);
    const fallos: string[] = [];
    for (const [n, p] of casos.entries()) {
      if (n % 100 === 0) await new Promise((r) => setTimeout(r, 0));
      for (const schema of [21, 20] as const) {
        const q = { ...p, schema } as WorkspacePayload;
        const hoy = observable("hoy", abrir("hoy", q), env);
        const d8st = abrir("d8", q);
        const d8 = observable("d8", d8st, env);
        if (JSON.stringify(hoy) !== JSON.stringify(d8)) fallos.push(`abre distinto: ${JSON.stringify(q.vista)}`);
        // (c) Lo que guarda D8 es el JSON que guarda la base para el mismo estado: mismo schema (21),
        // mismos campos (el cursor en `anioEje`), mismos valores.
        const guardado = d8st.getState().capturarWorkspace();
        const guardadoHoy = abrir("hoy", q).getState().capturarWorkspace();
        if (guardadoComparable(guardado) !== guardadoComparable(guardadoHoy)) fallos.push(`guarda otro JSON: ${JSON.stringify(q.vista)}`);
        // (a) Lo que guarda D8, abierto con la base, da lo mismo que abierto con D8. Desde P8a2 la base
        // rechaza el 22 por el número; con solo admitirlo (`comoSchema21`) lo abre igual.
        const enBase = observable("hoy", abrir("hoy", comoSchema21(guardado)), env);
        const enD8 = observable("d8", abrir("d8", guardado), env);
        if (JSON.stringify(enBase) !== JSON.stringify(enD8)) fallos.push(`la base lo abre distinto: ${JSON.stringify(q.vista)}`);
        if (JSON.stringify(enD8) !== JSON.stringify(d8)) fallos.push(`no vuelve igual: ${JSON.stringify(q.vista)}`);
      }
    }
    expect(fallos).toEqual([]);
  }, 300_000);

  it("P8a2 guarda el 22 (la base, el 21), y la base rechaza el 22 sin tocar nada (la vuelta atrás)", () => {
    expect(SCHEMA_HOY).toBe(21);
    expect(SCHEMA_WORKSPACE).toBe(22);
    const st = abrirUrl("d8", "d=resultado&el=de-bundestag-2021-09-26&n=circunscripcion&ti=2", env);
    const guardado = st.getState().capturarWorkspace();
    expect(guardado.schema).toBe(22);
    expect(guardado.vista?.resultado).toEqual({ kind: "resultado", tier: 2 });
    const base = abrirUrl("hoy", "d=ind:pib&ae=2015", env);
    const antes = observable("hoy", base, env);
    expect(base.getState().aplicarWorkspace(JSON.parse(JSON.stringify(guardado)) as WorkspacePayload)).toBe(false);
    asentar("hoy", base, env);
    expect(observable("hoy", base, env)).toEqual(antes);
  });

  it("migracion-tiempo-invalido-no-toca: un `vista.tiempo` (mal formado, o bueno pero distinto de `anioEje`) no cuenta; manda lo de hoy", () => {
    const TIEMPOS: unknown[] = ["basura", 2019, null, {}, { anio: "x" }, { anio: 1.5 }, { anio: 1990, instante: null }, { anio: null, instante: null }, { anio: 2021, instante: "2021-03-01" }];
    for (const tiempo of TIEMPOS) {
      for (const anioEje of [undefined, null, 2016, "x"]) {
        const vista: Record<string, unknown> = { nivel: "provincia", dato: { metrica: { kind: "resultado" }, variante: null, dimensiones: null, periodo: null, dataset: null, vintage: { modo: "vigente" } }, tiempo };
        if (anioEje !== undefined) vista.anioEje = anioEje;
        const q = { schema: 21, vista } as unknown as WorkspacePayload;
        const sinTiempo = { schema: 21, vista: { ...vista, tiempo: undefined } } as unknown as WorkspacePayload;
        // Con un cursor previo (ae=2005), para ver que un `tiempo` raro no lo toca cuando `anioEje` falta.
        const abrirSobre = (lado: Lado, p: WorkspacePayload) => {
          const st = abrirUrl(lado, "d=resultado&ae=2005", env);
          st.getState().aplicarWorkspace(JSON.parse(JSON.stringify(p)) as WorkspacePayload);
          asentar(lado, st, env);
          return observable(lado, st, env);
        };
        const d8 = abrirSobre("d8", q);
        expect(d8, JSON.stringify(vista)).toEqual(abrirSobre("hoy", q));
        expect(d8, JSON.stringify(vista)).toEqual(abrirSobre("d8", sinTiempo));
      }
    }
  });

  it("una vista guardada (sin análisis) y el deshacer de una vista: igual que hoy, con el cursor que había", () => {
    for (const p of vistasSistema()) {
      const pasos = (lado: Lado) => {
        const st = abrirUrl(lado, "d=ind:pib&t=2015&ae=2015", env);
        st.getState().aplicarWorkspace({ schema: lado === "hoy" ? SCHEMA_HOY : SCHEMA_WORKSPACE, vistaGuardada: p } as WorkspacePayload);
        asentar(lado, st, env);
        const tras = observable(lado, st, env);
        st.getState().deshacerVista();
        asentar(lado, st, env);
        return [tras, observable(lado, st, env)];
      };
      expect(pasos("d8")).toEqual(pasos("hoy"));
    }
  });
});

/**
 * P8a2 (fase 5): lo guardado con la forma de antes se TRADUCE. Escenarios del schema 20 y 21 con `vuelta` y
 * `tier` distintos de 1 (y mal escritos), de elecciones con dos tiers, sin ellos o que la lista no trae, y
 * con consultas ancladas a una elección (`eleccionId`) o a la activa: (b) abren igual que en la base, con
 * la misma vuelta y el mismo tier, sin aviso; las consultas, las mismas con su elección como `periodo`;
 * (d) volver a guardar (22) y abrir da lo mismo, y guardar otra vez, el mismo JSON; (a) lo que se guarda,
 * con el número 21, lo abre igual la base. Y una vista guardada (sin análisis) con vuelta y tier.
 */
describe("lo guardado de antes se traduce: vuelta y tier a la medida, la elección de una consulta a su periodo (P8a2)", () => {
  const env: Entorno = { lista: true, servido: true };
  const abrir = (lado: Lado, p: WorkspacePayload) => {
    const st = storeDe(lado);
    const ok = st.getState().aplicarWorkspace(JSON.parse(JSON.stringify(p)) as WorkspacePayload);
    st.getState().marcarVistaUrlAplicada();
    asentar(lado, st, env);
    return { st, ok };
  };
  /** Las consultas de un lado, en la forma de hoy (`eleccionId`), para compararlas. */
  const consultasComoHoy = (lado: Lado, st: Store) =>
    st.getState().savedQueries.map((q) => {
      if (lado === "hoy") return q;
      const { periodo, ...resto } = q;
      return { ...resto, eleccionId: periodo };
    });
  const sinConsultas = (p: WorkspacePayload) => ({ ...p, gruposDatos: undefined });
  /** JSON con las claves en orden: la traducción pone `periodo` donde estaba `eleccionId`. */
  const canon = (x: unknown): string =>
    JSON.stringify(x, (_k, v: unknown) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
        : v,
    );

  const q = (id: string, eleccionId: string | null) => ({
    id, label: `consulta ${id}`, root: { kind: "and", children: [] }, eleccionId, nivel: null,
    highlightColor: "#f59e0b", mode: "match", gradientMetric: null,
  });
  const ELECCIONES = [undefined, "generales-2019-11-10", "de-bundestag-2021-09-26", "fr-presidentielle-2022"];
  const VUELTAS: unknown[] = [undefined, 2, "2"];
  const TIERS: unknown[] = [undefined, 2];
  const NIVELES = ["provincia", "circunscripcion"];
  const CONSULTAS = [undefined, [q("a", "generales-2019-04-28")], [q("b", null)], [q("c", "de-bundestag-2021-09-26"), q("d", null)]];
  const METRICAS: (QueryMetric | null)[] = [{ kind: "resultado" } as QueryMetric, ind("pib")];
  const casos: WorkspacePayload[] = [];
  for (const schema of [20, 21])
    for (const eleccionId of ELECCIONES)
      for (const vuelta of VUELTAS)
        for (const tier of TIERS)
          for (const nivel of NIVELES)
            for (const gruposDatos of CONSULTAS)
              for (const metrica of METRICAS) {
                const vista: Record<string, unknown> = {
                  nivel,
                  dato: { metrica, variante: null, dimensiones: null, periodo: null, dataset: null, vintage: { modo: "vigente" } },
                };
                if (eleccionId !== undefined) vista.eleccionId = eleccionId;
                if (vuelta !== undefined) vista.vuelta = vuelta;
                if (tier !== undefined) vista.tier = tier;
                casos.push({ schema, vista, ...(gruposDatos ? { gruposDatos, activeQueryId: gruposDatos[0]!.id } : {}) } as unknown as WorkspacePayload);
              }

  it(`${casos.length} escenarios del schema 20 y 21: abren igual, se traducen, y lo guardado de nuevo vuelve igual`, async () => {
    expect(casos.length).toBe(2 * 4 * 3 * 2 * 2 * 4 * 2);
    const fallos: string[] = [];
    let conVueltaOTier = 0;
    let consultasAncladas = 0;
    for (const [n, p] of casos.entries()) {
      if (n % 100 === 0) await new Promise((r) => setTimeout(r, 0));
      const que = JSON.stringify(p);
      const hoy = abrir("hoy", p);
      const nuevo = abrir("d8", p);
      if (!hoy.ok || !nuevo.ok) fallos.push(`no se abre: ${que}`);
      const oHoy = observable("hoy", hoy.st, env, false);
      const oNuevo = observable("d8", nuevo.st, env, false);
      if (oNuevo.vuelta === 2 || oNuevo.tier === 2) conVueltaOTier++;
      // (b) Igual que en la base, con la misma vuelta y tier, y las consultas con su elección como periodo.
      if (JSON.stringify(oHoy) !== JSON.stringify(oNuevo)) fallos.push(`abre distinto: ${que}`);
      if (canon(consultasComoHoy("hoy", hoy.st)) !== canon(consultasComoHoy("d8", nuevo.st))) fallos.push(`consultas: ${que}`);
      if (nuevo.st.getState().savedQueries.some((x) => "eleccionId" in x)) fallos.push(`eleccionId suelto en una consulta: ${que}`);
      consultasAncladas += nuevo.st.getState().savedQueries.filter((x) => x.periodo !== null).length;
      if (nuevo.st.getState().activeQueryId !== hoy.st.getState().activeQueryId) fallos.push(`consulta activa: ${que}`);
      // (d) Guardar (22) y abrir: lo mismo; guardar otra vez: el mismo JSON.
      const guardado = nuevo.st.getState().capturarWorkspace();
      if (guardado.schema !== 22) fallos.push(`schema: ${que}`);
      const reabierto = abrir("d8", guardado);
      if (JSON.stringify(observable("d8", reabierto.st, env, false)) !== JSON.stringify(oNuevo)) fallos.push(`no vuelve igual: ${que}`);
      if (JSON.stringify(reabierto.st.getState().savedQueries) !== JSON.stringify(nuevo.st.getState().savedQueries)) fallos.push(`consultas al volver: ${que}`);
      if (guardadoComparable(reabierto.st.getState().capturarWorkspace()) !== guardadoComparable(guardado)) fallos.push(`guarda otro JSON: ${que}`);
      // (c) Lo que guarda es lo que guarda la base, salvo la medida y el nombre del periodo de las consultas.
      const guardadoHoy = hoy.st.getState().capturarWorkspace();
      if (guardadoComparable(sinConsultas(guardado)) !== guardadoComparable(sinConsultas(guardadoHoy))) fallos.push(`otro JSON que la base: ${que}`);
      // (a) La base, con solo admitir el número, lo abre igual.
      const enBase = abrir("hoy", comoSchema21(guardado));
      if (JSON.stringify(observable("hoy", enBase.st, env, false)) !== JSON.stringify(oNuevo)) fallos.push(`la base lo abre distinto: ${que}`);
    }
    expect(fallos).toEqual([]);
    expect(conVueltaOTier).toBeGreaterThan(100);
    expect(consultasAncladas).toBeGreaterThan(100);
  }, 300_000);

  it("una vista guardada (schema 21) con vuelta y tier se abre igual, y su paquete se guarda igual", () => {
    const fallos: string[] = [];
    for (const [eleccionId, nivel] of [["fr-presidentielle-2022", "circunscripcion"], ["de-bundestag-2021-09-26", "circunscripcion"], ["generales-2019-11-10", "provincia"]] as const)
      for (const vuelta of [1, 2] as const)
        for (const tier of [1, 2] as const) {
          const v = { ...vistasSistema()[0]!, id: "x", nombre: "x", eleccionId, nivel, drillPath: [], vuelta, tier };
          const lados = (["hoy", "d8"] as const).map((lado) => {
            const st = abrirUrl(lado, "d=ind:pib&t=2015", env);
            st.getState().aplicarWorkspace({ schema: lado === "hoy" ? SCHEMA_HOY : 21, vistaGuardada: v } as WorkspacePayload);
            asentar(lado, st, env);
            return observable(lado, st, env, false);
          });
          if (JSON.stringify(lados[0]) !== JSON.stringify(lados[1])) fallos.push(`${eleccionId} v${vuelta} t${tier}`);
        }
    expect(fallos).toEqual([]);
  });
});

/**
 * La cinta sobre el CATÁLOGO REAL (D10): para cada ficha, cada nivel con cobertura, cada escalera
 * (desconocida, solo ese nivel, todos), cada variante (ninguna o la de cada serie) y cada preferencia de
 * edición (ninguna o cada dataset), los ticks del núcleo de hoy y los de ahora, con y sin las elecciones
 * en el eje: el año, el salto, las fuentes en su orden y si es marca. El catálogo se baja de producción
 * (`GET /api/indicadores`) a un fichero y se pasa por `DM_CATALOGO_REAL`; sin él, se salta.
 */
describe("la cinta sobre el catálogo real: hoy y D10 dan los mismos ticks", () => {
  const ruta = process.env.DM_CATALOGO_REAL;
  it.skipIf(!ruta)("todas las fichas, niveles, escaleras, variantes y preferencias", async () => {
    const { readFileSync } = await import("node:fs");
    const fichas = (JSON.parse(readFileSync(ruta!, "utf8")) as { indicadores: IndicadorDisponible[] }).indicadores;
    const electoral = REGISTRO.dominios.find((d) => d.id === "electoral")!;
    const marcasElectorales = electoral.marcasTiempo!({ respuesta: TODAS, estado: "generales-2019-11-10" });
    let casos = 0;
    const fallos: string[] = [];
    for (const [n, f] of fichas.entries()) {
      if (n % 20 === 0) await new Promise((r) => setTimeout(r, 0));
      const niveles = [...new Set((f.cobertura ?? []).map((c) => c.nivel))];
      const variantes: (Record<string, string> | null)[] = [null, ...new Set((f.cobertura ?? []).map((c) => c.variante))]
        .map((v) => (v === null ? null : (JSON.parse(v) as Record<string, string>)));
      const datasets: (string | null)[] = [null, ...new Set((f.cobertura ?? []).map((c) => c.dataset))];
      for (const nivel of niveles)
        for (const escalera of [null, [nivel], niveles])
          for (const variante of variantes)
            for (const dataset of datasets)
              for (const conElecciones of [false, true]) {
                casos++;
                const celda = { nivel, escalera, variante, dimensiones: null };
                const hoy = ejeHoy.construirEje({
                  cobertura: ejeHoy.conPreferencia(ejeHoy.coberturaDe(f, celda), { dataset }),
                  elecciones: conElecciones ? TODAS : [], aniosHist: [], historicoActivo: false, anioActual: ANIO_ACTUAL,
                });
                const ahora = construirEje({
                  cobertura: ordenEfectivo(coberturaDe(f, celda), { dataset }).orden, medida: f.codigo,
                  dominios: conElecciones ? [marcasElectorales] : [], aniosHist: [], historicoActivo: false, anioActual: ANIO_ACTUAL,
                });
                const lectura = lecturaDeMarcas(null, false);
                const a = hoy.ticks.map((t) => [t.anio, t.salto, t.fuentes.join("+"), ejeHoy.esMarca(t, "periodos", false)].join("|"));
                const b = ahora.ticks.map((t) => [t.anio, t.salto, fuentesDelTick(t).join("+"), esMarca(t, lectura)].join("|"));
                if (a.join("\n") !== b.join("\n")) fallos.push(`${f.codigo} ${nivel} ${JSON.stringify(escalera)} ${JSON.stringify(variante)} ${dataset} ${conElecciones}`);
              }
    }
    console.info(`catálogo real: ${fichas.length} fichas, ${casos} casos`);
    expect(fallos.slice(0, 5)).toEqual([]);
    expect(casos).toBeGreaterThan(fichas.length);
  }, 300_000);
});

/**
 * El caso de mañana (D10): un dominio que no existe declara sus marcas (fechas de censos) y la cinta las
 * pinta y salta por ellas sin tocar el núcleo; y una medida mensual nueva pone las suyas.
 */
describe("el caso de mañana: un dominio de censos y una medida mensual nueva", () => {
  const censos: MarcasDominio = {
    dominio: "censos",
    marcas: [1857, 1877, 1900, 1950, 2001, 2021].map((anio) => ({ anio, clave: `censo-${anio}` })),
  };
  it("las marcas del dominio alargan el eje y, mirando lo suyo, son las marcas de ⏮ ⏭; sin mirarlo, no", () => {
    const eje = construirEje({
      cobertura: [], dominios: [censos], aniosHist: [], historicoActivo: false, anioActual: ANIO_ACTUAL, anioCursor: 1960,
    });
    expect(eje.anios[0]).toBe(1857);
    const suyo = lecturaDeMarcas(censos, false);
    const marca = (t: TickEje) => esMarca(t, suyo);
    expect(siguienteMarca(eje, 1960, 1, marca)).toBe(2001);
    expect(siguienteMarca(eje, 1960, -1, marca)).toBe(1950);
    expect(marcasDe(eje.ticks.find((t) => t.anio === 1900)!, "censos").map((m) => m.clave)).toEqual(["censo-1900"]);
    // Sus marcas valen solo su año: 1960 está vacío.
    expect(anioVacio(eje.ticks.find((t) => t.anio === 1960)!, suyo)).toBe(true);
    // Mirando otra cosa (el núcleo, sin medida ni año a secas) sus años no son marcas.
    const nucleo = lecturaDeMarcas(null, false);
    expect(eje.ticks.some((t) => esMarca(t, nucleo))).toBe(false);
    // Si valieran hasta el siguiente censo, 1960 no estaría vacío y 1850 sí.
    const vigentes = lecturaDeMarcas({ ...censos, vigentesHastaLaSiguiente: true }, false);
    expect(anioVacio(eje.ticks.find((t) => t.anio === 1960)!, vigentes)).toBe(false);
  });
  it("su cursor mueve su coordenada con sus reglas, sin rama en el núcleo", () => {
    const cursor = {
      dominio: "censos",
      anioDelCursor: (anioEje: number | null) => anioEje ?? 2021,
      aplicarAnio: () => ({}),
      anioAlEntrar: (anio: number) => Math.max(anio, 1857),
    };
    const ctx: ContextoEje = { historicoActivo: false, periodo: "2015", asOf: null, anioEje: null, dominio: cursor };
    expect(anioDelCursor(ctx)).toBe(2021);
    expect(aplicarAnio(1900, ctx)).toEqual({ anioEje: 1900 });
    expect(anioAlCambiarDeMapa(1800, cursor)).toBe(1857);
  });
  it("una medida mensual nueva: sus años con dato son marcas, con sus ediciones en orden", () => {
    const cobertura = [
      { sourceId: "s1", dataset: "nueva_a", estado: "vigente" as const, rangos: [[2024, 2026]] as [number, number][], orden: 0 },
      { sourceId: "s2", dataset: "nueva_b", estado: "vigente" as const, rangos: [[2020, 2026]] as [number, number][], orden: 1 },
    ];
    const eje = construirEje({ cobertura: ordenEfectivo(cobertura, {}).orden, medida: "paro_mensual_nuevo", aniosHist: [], historicoActivo: false, anioActual: ANIO_ACTUAL });
    const t2025 = eje.ticks.find((t) => t.anio === 2025)!;
    expect(fuentesDelTick(t2025)).toEqual(["nueva_a", "nueva_b"]);
    expect(t2025.marcas[0]).toEqual({ origen: "medida", clave: "paro_mensual_nuevo", dataset: "nueva_a" });
    const l = lecturaDeMarcas(null, false);
    expect(siguienteMarca(eje, 2026, -1, (t) => esMarca(t, l))).toBe(2025);
    expect(eje.ticks.filter((t) => esMarca(t, l)).map((t) => t.anio)).toEqual([2020, 2021, 2022, 2023, 2024, 2025, 2026]);
  });
});
