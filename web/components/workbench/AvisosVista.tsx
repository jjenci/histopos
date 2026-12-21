"use client";

/**
 * Lo que cambia en el mapa, dicho en voz alta.
 *
 * El mapa es un `<canvas>`: para quien usa un lector de pantalla, cambiar el dato,
 * el nivel o el año no produce NINGUNA señal — la pantalla se repinta y no se
 * anuncia nada. Esta es la región `status` del lienzo (diseño §9.3, punto 3):
 *
 *  · al mover la cinta dice el periodo, la fuente que lo sirve y cuánto cubre
 *    («2022 · Eurostat · 19 de 19 con dato», «2023 · sin dato en Eurostat, se usa
 *    INE»): lo mismo que enseñan la leyenda de la fuente y el mapa;
 *  · al cambiar de dato, de nivel o de lente lo dice entero («Ahora: Paro por
 *    provincias, 2024 · INE · 52 de 52 con dato»).
 *
 * Habla cuando la vista se QUEDA QUIETA: con el dato ya llegado y 600 ms sin cambios.
 * Mientras se arrastra la cinta o se pulsan las flechas no se dice cada año de paso,
 * y nada se anuncia con el dato a medio cargar (sería la fuente del año anterior).
 * La primera vista quieta es la de llegada: anunciarla sería ruido.
 *
 * Es `polite` a propósito: estos cambios no interrumpen, se cuentan cuando el lector
 * termina lo que está diciendo.
 *
 * Por la misma región habla el modo «Ubicaciones» del mapa (§9.3, punto 2): cada salto
 * del foco del teclado dice la ubicación, su valor, de dónde es y su puesto en el orden de
 * la Tabla («Soria, provincia. 9,8 %. INE 2024. 3 de 52 en el orden actual»). Eso no
 * espera a que la vista se quede quieta: lo pide el usuario tecla a tecla. El mapa solo
 * publica qué pasó (`useCanalUbicaciones`); el texto se redacta aquí, que es donde se
 * sabe del dato, del periodo y de la fuente.
 *
 * Además deja el RESUMEN del mapa (`ID_RESUMEN_LIENZO`), que el lienzo usa como
 * `aria-describedby`: lo que se oye al llegar al mapa, sin esperar a un cambio.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "@/lib/store";
import { grupoContiene } from "@/lib/store/selectors";
import { useCanalUbicaciones, type AnuncioUbicaciones } from "@/lib/map/modoUbicaciones";
import { etiquetaNivel, etiquetaNivelFeature } from "@/lib/map/nombresMapa";
import { formatearValor } from "@/lib/core/tooltip";
import { getDescriptor } from "@/lib/core/metrics";
import { medidaDeLente } from "@/lib/core/datoActivo";
import type { Locale } from "@/lib/i18n";
import { useLocale, useT, type TFn } from "@/lib/i18n/navegacion";
import { useIndicadores } from "@/lib/query/useIndicadores";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { useDatoActivo, type DatoActivoResuelto } from "@/lib/query/useDatoActivo";
import { useEjeTiempo } from "@/lib/query/useEjeTiempo";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { nombreMetrica } from "@/lib/core/nombreMetrica";
import { lensLabel } from "@/lib/core/lens";
import { textoAnio } from "@/lib/core/historico";
import { fuentesDelTick } from "@/lib/core/ejeTiempo";
import type { Fila } from "@/lib/core/fila";
import type { AppState, Lens, QueryMetric } from "@/lib/store/types";
import { etiquetaDeNivel, type Hierarchy } from "@/lib/core/hierarchy";
import {
  textoAvisoPeriodo,
  textoAvisoUbicacion,
  textoAvisoVista,
  textoResumenMapa,
  type AvisoPeriodo,
} from "@/lib/core/avisoPeriodo";

/** El `id` del resumen del mapa, para el `aria-describedby` del lienzo. */
export const ID_RESUMEN_LIENZO = "lienzo-resumen";
/** Lo que la vista tiene que estar quieta antes de anunciarla. */
export const ESPERA_AVISO_MS = 600;

export default function AvisosVista() {
  const t = useT();
  const locale = useLocale();
  const nivel = useAppStore((s) => s.nivel);
  const lens = useAppStore((s) => s.lens);
  const vistaUrlPendiente = useAppStore((s) => s.vistaUrlPendiente);
  const { indicadores, loading: cargandoCatalogo } = useIndicadores();
  const { hierarchy, isLoading: cargandoJerarquia } = useHierarchy();
  const { items, loading: cargandoTerritorio } = useTerritoryData();
  const { metrica, enriquecer } = useDatoActivo();
  // El mismo eje que la cinta y la leyenda de la fuente: qué año, qué fuente lo sirve
  // y a cuál sustituye salen de aquí, no de otra cuenta.
  const eje = useEjeTiempo();
  const { anio, ejeDeDatos, resolucion, tick, datasets, cargando: cargandoDato } = eje;
  // El dominio que lleva el cursor nombra el periodo (con una elección, ella): un texto, que es lo
  // que se compara entre renders.
  const periodoPropio = eje.cursor ? eje.cursor.rotulo(anio, locale) : null;

  // Con un dato, su nombre con la expresión; sin él, la lente es lo que pinta el mapa.
  const nombreDato = metrica ? nombreMetrica(metrica, indicadores, locale) : lensLabel(lens, locale);
  // La etiqueta del catálogo, no su clave: "por adm1" no se lo dice a nadie.
  const nombreNivel = etiquetaNivel(nivel, etiquetaDeNivel(hierarchy, nivel, "plur", locale), "plur", locale);

  // Lo barato, ya resuelto. La cobertura se cuenta al final, cuando la vista está quieta.
  const periodo = useMemo<AvisoPeriodo>(() => {
    // El eje de un dominio (las elecciones): el periodo lo nombra él, sin fuente que resolver.
    if (periodoPropio !== null) return { periodo: periodoPropio };
    // La lente «Gobierno» sin dato, o una fórmula: no hay una fuente que nombrar (la
    // de una fórmula es «el cálculo», que no dice nada que no diga el dato).
    if (!metrica || metrica.kind === "formula") return { periodo: textoAnio(anio, locale) };
    // Misma regla que la leyenda de la fuente: manda la respuesta del servidor y,
    // mientras no llega, la previsión del catálogo.
    const fuentes = fuentesDelTick(tick);
    const usada = resolucion ? (resolucion.usada?.dataset ?? null) : (fuentes[0] ?? null);
    const sinDato = resolucion ? resolucion.sinDato : fuentes.length === 0;
    const sust = resolucion?.sustitucion ?? null;
    return {
      periodo: textoAnio(anio, locale),
      fuente: usada ? datasets.nombre(usada) : null,
      sustituye: sust ? { fuente: datasets.nombre(sust.de.dataset), motivo: sust.motivo } : null,
      sinDato,
    };
  }, [periodoPropio, anio, metrica, resolucion, tick, datasets, locale]);

  const cargando =
    vistaUrlPendiente || cargandoCatalogo || cargandoJerarquia || cargandoTerritorio || cargandoDato;

  const [aviso, setAviso] = useState("");
  const [resumen, setResumen] = useState("");
  /** Lo último que se dio por visto: qué se mira y su texto de periodo. */
  const visto = useRef<{ contexto: string; texto: string } | null>(null);

  useEffect(() => {
    if (cargando) return;
    const espera = setTimeout(() => {
      const cobertura =
        ejeDeDatos && metrica && !periodo.sinDato ? contarCobertura(enriquecer(items), metrica) : null;
      const vista = { dato: nombreDato, nivel: nombreNivel, periodo: { ...periodo, cobertura } };
      setResumen(textoResumenMapa(vista, locale));

      const contexto = `${nombreDato}\n${nombreNivel}`;
      const texto = textoAvisoPeriodo(vista.periodo, locale);
      const antes = visto.current;
      visto.current = { contexto, texto };
      if (!antes) return;
      if (antes.contexto !== contexto) setAviso(textoAvisoVista(vista, locale));
      else if (antes.texto !== texto) setAviso(texto);
    }, ESPERA_AVISO_MS);
    return () => clearTimeout(espera);
  }, [cargando, periodo, ejeDeDatos, metrica, enriquecer, items, nombreDato, nombreNivel, locale]);

  // ── El modo «Ubicaciones» del mapa ──
  // Lo que hace falta para redactar sus avisos, al día tras cada render: el aviso llega
  // por una suscripción, fuera del ciclo de React.
  const contextoTeclado = useRef<ContextoTeclado | null>(null);
  useEffect(() => {
    contextoTeclado.current = { items, metrica, enriquecer, lens, periodo, hierarchy, nivel, t, locale };
  });
  useEffect(
    () =>
      useCanalUbicaciones.subscribe((s, antes) => {
        const ctx = contextoTeclado.current;
        if (!s.anuncio || s.anuncio === antes.anuncio || !ctx) return;
        const texto = textoTeclado(s.anuncio, ctx);
        // Dos avisos iguales seguidos (la misma flecha contra el borde) también se dicen:
        // un texto que no cambia no lo vuelve a leer nadie.
        setAviso((previo) => (previo === texto ? `${texto}\u00a0` : texto));
      }),
    [],
  );

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {aviso}
      </div>
      {/* `hidden`: no se lee al recorrer la página (lo dice el lienzo al enfocarlo),
          pero `aria-describedby` lo sigue usando. */}
      <p id={ID_RESUMEN_LIENZO} hidden>
        {resumen}
      </p>
    </>
  );
}

interface ContextoTeclado {
  items: readonly Fila[];
  metrica: QueryMetric | null;
  enriquecer: DatoActivoResuelto["enriquecer"];
  lens: Lens;
  periodo: AvisoPeriodo;
  hierarchy: Hierarchy;
  nivel: string;
  t: TFn;
  locale: Locale;
}

/** El texto de un aviso del modo «Ubicaciones» (ver `lib/map/modoUbicaciones.ts`). */
function textoTeclado(a: AnuncioUbicaciones, ctx: ContextoTeclado): string {
  const { t, locale } = ctx;
  switch (a.tipo) {
    case "ubicacion": {
      const texto = textoAvisoUbicacion(
        {
          nombre: a.nombre,
          nivel: etiquetaNivelFeature(a.codigo, a.props, ctx.nivel, ctx.hierarchy, locale),
          valor: valorDe(a.codigo, ctx),
          periodo: ctx.periodo,
          posicion: { indice: a.indice, total: a.total },
        },
        locale,
      );
      return a.entrada ? `${t("avisos.ubicacion.entrar")}. ${texto}` : texto;
    }
    case "salir":
      return t("avisos.ubicacion.salir");
    case "sinUbicaciones":
      return t("avisos.ubicacion.sinUbicaciones");
    case "noDisponible":
      return t("avisos.ubicacion.noDisponible");
    case "sinVecina":
      return t("avisos.ubicacion.sinVecina");
    case "seleccion":
      return t("avisos.ubicacion.seleccionada", { nombre: a.nombre });
    case "grupo": {
      // Ya alternada: se lee el grupo tal y como ha quedado.
      const s = useAppStore.getState() as Pick<AppState, "selectionGroups" | "activeGroupId" | "nivel">;
      const grupo = s.selectionGroups.find((g) => g.id === s.activeGroupId);
      if (!grupo) return t("avisos.ubicacion.sinGrupo", { nombre: a.nombre });
      const clave = grupoContiene(grupo, a.codigo, s.nivel) ? "avisos.ubicacion.enGrupo" : "avisos.ubicacion.fueraDeGrupo";
      return t(clave, { nombre: a.nombre, grupo: grupo.label });
    }
  }
}

/**
 * El valor que pinta el mapa en una ubicación, formateado como en la Tabla y el tooltip: el de la
 * coropleta o, sin ella, el de la medida que pinta la lente (`DescriptorLente.valor`: el ganador,
 * la participación). `null` = sin dato; `undefined` = el mapa no pinta un valor que se pueda decir
 * (el mapa político, el podio, el Gobierno).
 */
function valorDe(codigo: string, ctx: ContextoTeclado): string | null | undefined {
  const medida = ctx.metrica ?? medidaDeLente(ctx.lens);
  if (!medida) return undefined;
  const item = ctx.items.find((i) => i.clave === codigo);
  const v = item ? getMetricValue(ctx.enriquecer([item])[0], medida) : null;
  return v === null || v === undefined ? null : formatearValor(getDescriptor(medida, ctx.locale).tipo, v, ctx.locale);
}

/** Ubicaciones pintadas con valor del dato activo, de cuántas. */
function contarCobertura(items: readonly Fila[], metrica: QueryMetric): { conDato: number; total: number } {
  let conDato = 0;
  for (const it of items) if (getMetricValue(it, metrica) != null) conDato++;
  return { conDato, total: items.length };
}
