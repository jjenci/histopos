// Lo que la cinta, su ficha de cada año, el `aria-valuetext` del asa, la ficha «Tiempo» y los avisos del
// lienzo DECIDÍAN antes de D10 (fase 4; `d9edf4cf`), copiado de `components/workbench/Timeline.tsx`,
// `components/workbench/FichasVista.tsx` y `lib/dominios/electoral/periodo.ts` sobre el eje de hoy
// (`ejeTiempoHoy.ts`), para la prueba diferencial del tiempo (`tiempoDiferencial.test.ts`). Las ramas por
// modo son las de entonces; lo que era JSX es ahora el texto que pintaba (las clases, por su nombre). No se
// edita.
import { textoAnio } from "@/lib/core/historico";
import { t, type Locale } from "@/lib/i18n";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import type { AvisoPeriodo } from "@/lib/core/avisoPeriodo";
import type { Eleccion } from "@/lib/types";
import {
  anioDeEleccion,
  eleccionesPorFecha,
  eleccionVigente,
  esMarca,
  MODO_EJE_NUCLEO,
  siguienteMarca,
  type EjeTiempo,
  type ModoEje,
  type TickEje,
} from "./ejeTiempoHoy";

export interface VistaCintaHoy {
  modo: ModoEje;
  mapaConTiempo: boolean;
  eje: EjeTiempo;
  anio: number;
  elecciones: readonly Eleccion[];
  eleccionId: string;
  /** Hay un indicador que nombrar en el `aria-valuetext` (ni fórmula, ni sin dato, ni sin coropleta). */
  conFuente: boolean;
}

const denominacion = (e: { id: string; denominacion: string }, locale: Locale) =>
  etiquetaCatalogo("eleccion", e.id, "denominacion", e.denominacion, locale);

/** Lo que pinta la cinta (`Timeline`): cada año, el cursor, ⏮ ⏭ y sus nombres, el asa y sus fichas. */
export function cintaHoy(v: VistaCintaHoy, locale: Locale): unknown {
  const porPeriodos = v.modo === MODO_EJE_NUCLEO;
  const primeraEleccion = v.elecciones.length > 0 ? Math.min(...v.elecciones.map(anioDeEleccion)) : null;
  const vacio = (tk: TickEje) => {
    if (porPeriodos) return tk.fuentes.length === 0 && !tk.gobierno;
    return primeraEleccion === null || tk.anio < primeraEleccion;
  };
  const marca = (tk: TickEje) => esMarca(tk, v.modo, v.mapaConTiempo);
  const idx = Math.max(0, v.eje.anios.indexOf(v.anio));
  const ticks = v.eje.ticks.map((tk) => {
    const activo = tk.anio === v.anio;
    const apagado = vacio(tk);
    const deElecciones = !porPeriodos && (tk.elecciones.length > 0 || tk.otras.length > 0);
    const hueco = deElecciones
      ? [...tk.elecciones, ...tk.otras].map((e) => (e.id === v.eleccionId ? "g" : "p")).join("")
      : null;
    const punto = deElecciones
      ? null
      : activo ? "activo" : apagado || !porPeriodos ? "minimo" : "normal";
    const puntos = deElecciones
      ? [
          ...tk.elecciones.map((e) => `${e.id}:${denominacion(e, locale)}:${e.id === v.eleccionId ? "pulsado" : "suelto"}`),
          ...tk.otras.map((e) => `${e.id}:${denominacion(e, locale)}:hermana`),
        ]
      : [];
    return [tk.anio, tk.salto, v.mapaConTiempo && tk.historico, marca(tk), apagado, hueco, punto, puntos.join(","), tk.fuentes.join("+")].join("|");
  });
  return {
    ticks,
    anterior: siguienteMarca(v.eje, v.anio, -1, marca),
    siguiente: siguienteMarca(v.eje, v.anio, 1, marca),
    nombres: [
      porPeriodos ? "timeline.anteriorConDato" : "timeline.eleccionAnterior",
      porPeriodos ? "timeline.motivo.sinDatoAntes" : "timeline.motivo.sinEleccionAntes",
      porPeriodos ? "timeline.siguienteConDato" : "timeline.eleccionSiguiente",
      porPeriodos ? "timeline.motivo.sinDatoDespues" : "timeline.motivo.sinEleccionDespues",
    ],
    aviso: avisoDelCursorHoy(v, locale),
    fichas: v.eje.ticks.slice(Math.max(0, idx - 3), idx + 4).map((tk) => fichaAnioHoy(tk, v, locale)),
  };
}

/** `avisoDelCursor` de `Timeline.tsx` (sin la resolución del servidor: la prueba no la tiene). */
function avisoDelCursorHoy(v: VistaCintaHoy, locale: Locale): AvisoPeriodo {
  const periodo = textoAnio(v.anio, locale);
  if (v.modo !== MODO_EJE_NUCLEO) {
    const activa = v.elecciones.find((x) => x.id === v.eleccionId);
    if (!activa || anioDeEleccion(activa) > v.anio) return { periodo, sinDato: true };
    return { periodo, fuente: denominacion(activa, locale) };
  }
  if (!v.conFuente) return { periodo };
  const tick = v.eje.ticks.find((tk) => tk.anio === v.anio);
  const usada = tick?.fuentes[0] ?? null;
  return { periodo, fuente: usada, sustituye: null, sinDato: (tick?.fuentes.length ?? 0) === 0 };
}

/** `FichaAnio` de `Timeline.tsx`: sus líneas bajo el año (sin la resolución del servidor). */
function fichaAnioHoy(tick: TickEje, v: VistaCintaHoy, locale: Locale): string[] {
  const conDenominacion = <E extends { id: string; denominacion: string }>(e: E): E => ({ ...e, denominacion: denominacion(e, locale) });
  const cabecera = textoAnio(tick.anio, locale);
  if (v.modo !== MODO_EJE_NUCLEO) {
    const vigente = eleccionVigente(v.elecciones, tick.anio);
    return [
      cabecera,
      ...(tick.elecciones.length > 0 || tick.otras.length > 0
        ? eleccionesPorFecha({ elecciones: tick.elecciones.map(conDenominacion), otras: tick.otras.map(conDenominacion) })
        : vigente
          ? [t("timeline.ficha.enVigor", { eleccion: denominacion(vigente, locale) }, locale)]
          : [t("timeline.ficha.sinEleccionesAun", undefined, locale)]),
    ];
  }
  const usada = tick.fuentes[0];
  return [
    cabecera,
    ...(tick.fuentes.length === 0
      ? [t(tick.gobierno ? "timeline.ficha.gobiernos" : "timeline.ficha.sinDato", undefined, locale)]
      : tick.fuentes.map((d) => `${d}${d === usada ? " (en uso)" : ""}`)),
  ];
}

/** La ficha «Tiempo» de `FichasVista.tsx` mirando una elección (su valor y su desplegable); `null` con periodos. */
export function fichaTiempoHoy(v: VistaCintaHoy, locale: Locale): unknown {
  if (v.modo === MODO_EJE_NUCLEO) return null;
  const eleccion = v.elecciones.find((e) => e.id === v.eleccionId);
  return {
    valor: eleccion ? denominacion(eleccion, locale) : v.eleccionId,
    seleccion: v.eleccionId,
    opciones: v.elecciones.map((e) => [e.id, denominacion(e, locale)]),
  };
}

/** El periodo de los avisos del lienzo (`AvisosVista` con `rotuloPeriodoElectoral`); `null` con periodos. */
export function rotuloHoy(v: VistaCintaHoy, locale: Locale): string | null {
  if (v.modo === MODO_EJE_NUCLEO) return null;
  const activa = v.elecciones.find((e) => e.id === v.eleccionId);
  return activa ? denominacion(activa, locale) : textoAnio(v.anio, locale);
}
