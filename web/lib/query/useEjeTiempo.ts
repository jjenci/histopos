"use client";

// El eje del tiempo, montado: junta el estado, el catálogo, las marcas de los dominios
// (`Dominio.marcasTiempo`) y el mapa histórico y se los da al núcleo puro
// (`lib/core/ejeTiempo.ts`). Es el ÚNICO sitio
// del que la interfaz saca «qué años hay», «en cuál estamos» y «cómo se va a otro»:
// la cinta, el chip «Tiempo», el Gestor y la leyenda leen de aquí.

import { useCallback, useEffect, useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useIndicadores } from "@/lib/query/useIndicadores";
import { useTiempoDominios } from "@/lib/hooks/useTiempoDominios";
import { useHistorico } from "@/lib/query/useHistorico";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { cartografiaDe, tieneInterpretacion } from "@/lib/core/cartografia";
import { aniosComunes, rangosDeAnios } from "@/lib/core/formula";
import { EJE_INTERPRETACIONES } from "@/lib/core/historico";
import { EJE_ASENTAMIENTOS } from "@/lib/core/puntos";
import { ordenEfectivo } from "@/lib/core/resolucionFuente";
import {
  anioAlCambiarDeMapa,
  anioDelCursor,
  anioEnEje,
  coberturaDe,
  colorDeDataset,
  construirEje,
  esMarca,
  lecturaDeMarcas,
  type ContextoEje,
  type CursorDominio,
  type MarcaTiempo,
  type TickEje,
} from "@/lib/core/ejeTiempo";
import type { CambioTiempo } from "@/lib/store/types";
import { useT } from "@/lib/i18n/navegacion";
import { useEscaleraDeLaVista, useNivelDatoActivo } from "@/lib/query/useIndicadorData";

/** La «fuente» de la cobertura de una fórmula en la línea temporal. */
const FUENTE_CALCULO = "calculo";

/** Primer año de la lente «Gobierno» en la cinta: el corte de la medición de la tarea 08. */
export const ANIO_DESDE_GOBIERNO = 1900;
const SIN_ANIOS: readonly number[] = [];

export function useEjeTiempo() {
  const t = useT();
  const dato = useAppStore((s) => s.dato);
  // El nivel del DATO (el de un nivel servido es su `nivelDato`, fase 3 C2b): pregunta al catálogo.
  const nivel = useNivelDatoActivo();
  // De qué niveles sale la reserva de un dato que ese nivel no publica (`coberturaDe`).
  const escalera = useEscaleraDeLaVista();
  const asOf = useAppStore((s) => s.asOf);
  const anioEje = useAppStore((s) => s.anioEje);
  // El único escritor del tiempo de la vista (`lib/store/tiempoSlice.ts`).
  const setTiempo = useAppStore((s) => s.setTiempo);

  const representacion = useAppStore((s) => s.representacion);

  // Las marcas de los dominios (`Dominio.marcasTiempo`: el electoral, sus convocatorias) y el que
  // lleva el cursor: el de lo que se mira, si lo declara. Sin él, el cursor es el del núcleo.
  const { marcas: marcasDominios, cursor: delCursor } = useTiempoDominios();
  const cursor = delCursor?.cursor ?? null;
  const { indicadores } = useIndicadores();
  const { activo: historicoActivo, aniosNumeros: aniosOhm } = useHistorico();

  // El año del MAPA lo mueve la cinta cuando el mapa tiene fecha: con las fronteras
  // históricas, y con los asentamientos, que tienen fecha propia aunque las fronteras
  // sean las de hoy. Con puntos el eje baja hasta donde llegan los asentamientos.
  const conPuntos = representacion === "puntos";
  const mapaConTiempo = historicoActivo || conPuntos;
  // Una interpretación llega más atrás que las lindes de OHM (Cliopatria, al 3401 a. C.;
  // Historical Basemaps, al 4000 a. C.), y limitarla al eje de OHM escondería justo lo que
  // aporta. Es el único caso en que el eje baja del 3000 a. C. de los asentamientos.
  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);
  const cartografia = cartografiaDe(fuenteFronteras);
  const conInterpretacion = cartografia?.conFecha === true && tieneInterpretacion(cartografia);
  const ejeLargo = conInterpretacion ? EJE_INTERPRETACIONES : conPuntos ? EJE_ASENTAMIENTOS : null;
  const aniosHist = useMemo(
    () => (ejeLargo ? [...new Set([...ejeLargo, ...aniosOhm])].sort((a, b) => a - b) : aniosOhm),
    [ejeLargo, aniosOhm],
  );
  const { resolucionActiva, periodoActivo, loading } = useDatoActivo();

  const codigo = dato.metrica?.kind === "indicador" ? dato.metrica.codigo : null;
  const ficha = useMemo(
    () => (codigo ? (indicadores.find((i) => i.codigo === codigo) ?? null) : null),
    [codigo, indicadores],
  );
  const fijada = dato.vintage.modo === "fijado" ? dato.vintage.sourceId : null;

  // Qué años tiene cada fuente para lo que se mira, con la preferencia del usuario
  // por delante: es el orden en el que el servidor las probaría (`ordenEfectivo`).
  const formula = dato.metrica?.kind === "formula" ? dato.metrica.formula : null;
  const cobertura = useMemo(
    () =>
      formula
        ? // Una fórmula tiene dato los años en que lo tienen TODOS sus operandos de la
          // cinta: una sola «fuente», la del cálculo.
          [{
            sourceId: FUENTE_CALCULO, dataset: FUENTE_CALCULO, estado: "vigente" as const,
            rangos: rangosDeAnios(aniosComunes(formula, indicadores, nivel, escalera)), orden: 0,
          }]
        : ordenEfectivo(
            coberturaDe(ficha, { nivel, escalera, variante: dato.variante, dimensiones: dato.dimensiones }),
            { dataset: dato.dataset, sourceId: fijada },
          ).orden,
    [formula, indicadores, ficha, nivel, escalera, dato.variante, dato.dimensiones, dato.dataset, fijada],
  );
  // La clave de las marcas de la medida servida: el indicador, o el cálculo de una fórmula.
  const medida = formula ? FUENTE_CALCULO : codigo;

  // Sin dominio que lleve el cursor, el eje es el de las fuentes del dato (o el año a secas, sin
  // dato). Lo leen la leyenda de la fuente y los avisos del lienzo.
  const ejeDeDatos = cursor === null;
  // Sin dato (el mapa político, la lente «Gobierno»): el cursor es el `anioEje` y los años con
  // mandatos (1900, el corte de la tarea 08, hasta hoy) son marcas del año a secas, para que ⏮ ⏭
  // y la cinta no los den por vacíos.
  const sinIndicador = ejeDeDatos && dato.metrica === null;
  const anioActual = new Date().getFullYear();
  const aniosGobierno = useMemo(
    () => (sinIndicador ? Array.from({ length: anioActual - ANIO_DESDE_GOBIERNO + 1 }, (_, k) => ANIO_DESDE_GOBIERNO + k) : SIN_ANIOS),
    [sinIndicador, anioActual],
  );

  // `historicoActivo` del núcleo significa «el mapa tiene año»: se le pasa
  // `mapaConTiempo`, que es esa pregunta, y no solo si las fronteras son las de OHM.
  const ctx = useMemo<ContextoEje>(
    () => ({
      historicoActivo: mapaConTiempo, periodo: dato.periodo,
      periodoServido: periodoActivo, asOf, anioEje, sinIndicador, dominio: cursor,
    }),
    [mapaConTiempo, dato.periodo, periodoActivo, asOf, anioEje, sinIndicador, cursor],
  );

  const anioCursor = anioDelCursor(ctx);
  const eje = useMemo(
    () =>
      construirEje({
        cobertura, medida, dominios: marcasDominios, aniosHist, historicoActivo: mapaConTiempo, anioActual, anioCursor,
        aniosExtra: aniosGobierno,
      }),
    [cobertura, medida, marcasDominios, aniosHist, mapaConTiempo, anioActual, anioCursor, aniosGobierno],
  );

  // Cómo se leen las marcas: las de lo que se mira cuentan; con el mapa con fecha, sus lindes.
  const lectura = useMemo(() => lecturaDeMarcas(delCursor, mapaConTiempo), [delCursor, mapaConTiempo]);

  // Si todavía no se sabe dónde está el cursor (un dato en «el más reciente» cuya
  // respuesta no ha llegado), se coloca en la última marca: es donde va a acabar.
  const ultimaMarca = useMemo(() => {
    const marcas = eje.ticks.filter((t) => esMarca(t, lectura));
    return marcas[marcas.length - 1]?.anio ?? eje.anios[eje.anios.length - 1] ?? anioActual;
  }, [eje, lectura, anioActual]);
  const anio = anioEnEje(eje, anioCursor ?? ultimaMarca) ?? ultimaMarca;

  /** Lleva el cursor a un año: lo que cambia lo decide el slice del tiempo con el contexto del eje. */
  const irAAnio = useCallback((destino: number) => setTiempo({ tipo: "cinta", anio: destino, ctx }), [ctx, setTiempo]);

  /**
   * Pulsar el punto de una marca del dominio que lleva el cursor, en su año (un año puede tener
   * dos elecciones; una hermana cambia de jurisdicción): lo que hace lo dice el dominio.
   */
  const irAMarca = useCallback(
    (m: MarcaTiempo, anioDeLaMarca: number) => {
      if (cursor) setTiempo(cursor.alElegirMarca(m, anioDeLaMarca, mapaConTiempo));
    },
    [cursor, mapaConTiempo, setTiempo],
  );

  // Nombre y color de cada dataset del indicador. El color es el mismo en la barra y
  // en la leyenda: es lo que permite leer una franja sin abrir nada.
  const datasets = useMemo(() => {
    const codigos = [...new Set((ficha?.cobertura ?? []).map((c) => c.dataset))];
    const nombres = new Map<string, string>();
    for (const f of ficha?.fuentes ?? []) {
      if (f.dataset && !nombres.has(f.dataset)) nombres.set(f.dataset, f.datasetNombre ?? f.nombre);
    }
    if (formula) codigos.push(FUENTE_CALCULO);
    nombres.set(FUENTE_CALCULO, t("datos.ejeTiempo.calculo"));
    return {
      codigos,
      nombre: (dataset: string) => nombres.get(dataset) ?? dataset,
      color: (dataset: string) => `var(--fuente-${colorDeDataset(dataset, codigos)})`,
    };
  }, [ficha, formula, t]);

  const tick: TickEje | undefined = eje.ticks.find((t) => t.anio === anio);

  return {
    eje,
    /** El año en el que está el cursor (siempre uno del eje). */
    anio,
    /** `false` mientras `anio` es solo el final del eje porque el dato aún no ha llegado. */
    anioSabido: anioCursor !== null,
    tick,
    irAAnio,
    irAMarca,
    /** Cómo se leen las marcas de lo que se mira (`esMarca`, `anioVacio`). */
    lectura,
    /**
     * El cursor del dominio de lo que se mira, si lo lleva él (`Dominio.marcasTiempo`): sus reglas,
     * sus marcas y cómo se nombran. `null` = el del núcleo, el periodo del dato.
     */
    cursor,
    /**
     * Ningún dominio lleva el cursor: el eje es el de las fuentes del dato (o el año a secas, sin
     * dato). Con uno, no hay fuente que resolver ni que contar.
     */
    ejeDeDatos,
    historicoActivo,
    /** El mapa tiene año (fronteras históricas o asentamientos): la cinta lo mueve. */
    mapaConTiempo,
    /** Cobertura por fuente de la celda activa, en el orden en que se probarían. */
    cobertura,
    datasets,
    /** Lo que el servidor dice del año activo: fuente usada, sustitución, alternativas. */
    resolucion: ejeDeDatos ? resolucionActiva : null,
    /** La etiqueta de periodo que se está sirviendo (`2024-M12` para el año 2024). */
    periodoServido: periodoActivo,
    cargando: loading,
  };
}

export type EjeTiempoMontado = ReturnType<typeof useEjeTiempo>;

/**
 * LA LÍNEA TEMPORAL ES UNA para el mapa electoral, el de datos y el histórico. Cada
 * uno guarda su año en su caché del tiempo (`eleccionId`, `dato.periodo`, `asOf`), y sin
 * esto pasar de uno a otro dejaba el cursor en el año propio del que entraba: las
 * elecciones de 2023, el último año del indicador, el 1900 del mapa histórico.
 *
 * Hace dos cosas, y se monta UNA vez (en el workbench):
 *  · Apunta en el store el año que enseña la cinta (`anioVisto`), para que las
 *    acciones que cambian de mapa pongan el que entra en ese año sin tener que saber
 *    de dónde sale.
 *  · Resuelve lo que el store no puede resolver solo (`anioPendiente`): volver a lo
 *    electoral en un año pide saber qué elección estaba en vigor, y eso lo sabe la
 *    lista de elecciones. Se lleva la cinta a ese año con el mismo `irAAnio` de
 *    siempre, cuando la lista ya está.
 *
 * Ni un enlace ni un escenario apuntan nada: traen su propio año y se respeta.
 *
 * Sigue haciendo falta con un solo escritor del tiempo (fase 4, D8): el año que ENSEÑA la cinta
 * sale de lo que llega tarde (el periodo servido de «lo último», las elecciones del eje) y el
 * store no lo tiene; y la elección de un año la sabe la lista de elecciones. Escribe solo por
 * `setTiempo`.
 */
export function useLineaTemporalUnica(): void {
  const { anio, anioSabido, irAAnio, cursor } = useEjeTiempo();
  const vistaUrlPendiente = useAppStore((s) => s.vistaUrlPendiente);
  const pendiente = useAppStore((s) => s.anioPendiente);
  const setTiempo = useAppStore((s) => s.setTiempo);

  useEffect(
    () => apuntarAnioVisto({ anio, anioSabido, pendiente, vistaUrlPendiente }, setTiempo),
    [anio, anioSabido, pendiente, vistaUrlPendiente, setTiempo],
  );

  useEffect(
    () => resolverPendiente({ pendiente, cursor }, setTiempo, irAAnio),
    [pendiente, cursor, irAAnio, setTiempo],
  );
}

/**
 * El primer efecto de `useLineaTemporalUnica`, puro: apunta el año que enseña la cinta. Mientras
 * hay un cambio pendiente, el cursor enseña el año del mapa que entra, que no es el bueno: no se
 * apunta. (Exportado para la prueba diferencial del tiempo, `tiempoDiferencial.test.ts`.)
 */
export function apuntarAnioVisto(
  v: { anio: number; anioSabido: boolean; pendiente: number | null; vistaUrlPendiente: boolean },
  setTiempo: (c: CambioTiempo) => void,
): void {
  if (v.vistaUrlPendiente || !v.anioSabido || v.pendiente !== null) return;
  setTiempo({ tipo: "visto", anio: v.anio });
}

/**
 * El segundo efecto de `useLineaTemporalUnica`, puro: lleva la cinta al año pendiente con el mismo
 * `irAAnio` de siempre. Con un dominio en el cursor, al año que diga él (`anioAlEntrar`), cuando ya
 * lo sabe (el electoral, cuando ya sabe qué elecciones hay).
 */
export function resolverPendiente(
  v: { pendiente: number | null; cursor: CursorDominio | null },
  setTiempo: (c: CambioTiempo) => void,
  irAAnio: (anio: number) => void,
): void {
  if (v.pendiente === null) return;
  const destino = anioAlCambiarDeMapa(v.pendiente, v.cursor);
  if (destino === null) return;
  setTiempo({ tipo: "pendienteResuelto" });
  irAAnio(destino);
}
