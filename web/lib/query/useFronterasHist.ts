"use client";

// Lo que la interfaz sabe de las fuentes históricas que se están dibujando: la entrada del
// catálogo de la principal y de la segunda opinión, qué instantánea se ve, y si el mapa se
// ha quedado vacío porque la fuente no dice nada de esa fecha. De aquí beben la leyenda, los
// créditos, las exportaciones, el aviso del lienzo y la capa punteada, para que no puedan
// contar cosas distintas.

import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { anioDeAsOf } from "@/lib/core/asOf";
import { tieneInterpretacion } from "@/lib/core/cartografia";
import { useCartografia } from "@/lib/query/useCartografias";
import { creditosDeFronteras, fuenteDeGeom, instantaneaDe, type MetaGeomHist } from "@/lib/dominios/historico/atribucionFronteras";
import { segundaOpinionValida } from "@/lib/core/vistaHistorica";
import { consultaGeomPaises } from "@/lib/query/territorio/nivelServido";
import { useFuentesFronteras } from "@/lib/query/useFuentesFronteras";
import { useAppStore } from "@/lib/store";
import { useLocale } from "@/lib/i18n/navegacion";

/** Por qué el mapa no enseña nada de esta fuente, cuando no enseña nada. */
export type EstadoFronterasHist = "ok" | "antesDePrimera" | "sinUnidades" | "noDisponible";

export function useFronterasHist() {
  const nivel = useAppStore((s) => s.nivel);
  const fuente = useAppStore((s) => s.fuenteFronteras);
  const elegidaSegunda = useAppStore((s) => s.segundaOpinion);
  const asOf = useAppStore((s) => s.asOf);
  const locale = useLocale();
  const { fuentes, cargando, listo } = useFuentesFronteras();

  // Las fuentes históricas solo dibujan el nivel país: con otro nivel en pantalla, la fuente
  // guardada en el store no está pintando nada y no hay que acreditarla. Se pregunta por capacidad
  // del catálogo de cartografías (con fecha; con interpretación propia), no por el nombre.
  const enMundo = nivel === "pais";
  const cartografia = useCartografia(fuente);
  const historica = enMundo && cartografia?.conFecha === true;
  const interpretacion = historica && tieneInterpretacion(cartografia);
  const deCatalogo = (historica && fuentes.find((f) => f.sourceId === fuente)) || null;

  // Una fuente fuera del catálogo no se pide ni se acredita: el catálogo ya viene filtrado por la
  // puerta de licencia del servidor (`decidirCapa`); aquí no se decide nada de licencias, y un enlace
  // viejo con el `fr2` de una capa que no se sirve se queda sin ella.
  const idSegunda = enMundo ? segundaOpinionValida(elegidaSegunda, fuente) : null;
  const segunda = (idSegunda && fuentes.find((f) => f.sourceId === idSegunda)) || null;

  // La misma consulta que el mapa (`useTerritoryData`): misma clave, ninguna descarga más.
  const geomPrincipal = useQuery({ ...consultaGeomPaises({ fuente, asOf }, locale), enabled: interpretacion, retry: false });
  const geomSegunda = useQuery({
    ...consultaGeomPaises({ fuente: segunda?.sourceId ?? null, asOf }, locale),
    enabled: !!segunda,
    retry: false,
  });
  const fcPrincipal = (geomPrincipal.data ?? null) as MetaGeomHist | null;
  const fcSegunda = (geomSegunda.data ?? null) as MetaGeomHist | null;

  // Primero lo que dice la geometría: las lindes y su atribución llegan juntas, y las
  // exportaciones las toman de la misma respuesta. Del catálogo depender solo se podía a costa de
  // pintar y exportar sin crédito mientras tardaba o si fallaba.
  const deGeom = useMemo(() => (interpretacion ? fuenteDeGeom(fcPrincipal, fuente) : null), [interpretacion, fcPrincipal, fuente]);
  const principal = deGeom ?? deCatalogo;

  const instantanea = instantaneaDe(fcPrincipal, principal?.modoTemporal);
  const instantaneaSegunda = instantaneaDe(fcSegunda, segunda?.modoTemporal);

  const creditos = useMemo(
    () => creditosDeFronteras(principal, segunda, { principal: instantanea, segunda: instantaneaSegunda }),
    [principal, segunda, instantanea, instantaneaSegunda],
  );

  // `noDisponible`: una interpretación que el catálogo no lista (la capa no comercial con el flag
  // apagado, en un enlace compartido), que la API rechaza o sin atribución por ninguna parte. Sin
  // decirlo, sería un mapa vacío y mudo: justo lo que parece «aquí no había nada». Si el catálogo
  // contesta sin ella se sabe enseguida, sin esperar a los reintentos de la geometría; si falla, no
  // se sabe nada hasta que hable la geometría, que trae su propia atribución.
  let estado: EstadoFronterasHist = "ok";
  if (interpretacion) {
    const sinAtribucion = !principal && (listo || (!cargando && !geomPrincipal.isPending));
    if (sinAtribucion || geomPrincipal.isError) estado = "noDisponible";
    else if (fcPrincipal && (fcPrincipal.features?.length ?? 0) === 0) {
      estado = principal?.modoTemporal === "instantanea" ? "antesDePrimera" : "sinUnidades";
    }
  }

  return {
    /** Entrada del catálogo de la fuente histórica que se pinta; `null` si no hay. */
    principal,
    /** ¿La principal es una interpretación? (OHM y las modernas, no). */
    interpretacion,
    segunda,
    /** Los contornos de la segunda opinión, ya con su año. */
    geomSegunda: segunda ? (geomSegunda.data ?? null) : null,
    /** La segunda opinión ya contestó y no tiene lindes de esa fecha: no hay punteado que ver. */
    segundaVacia: !!segunda && !!fcSegunda && (fcSegunda.features?.length ?? 0) === 0,
    /** El año de la instantánea que se ve de la principal, si es de instantáneas. */
    instantanea,
    /** El año pedido, para decir de qué fecha no hay nada. */
    anio: anioDeAsOf(asOf),
    estado,
    creditos,
  };
}

/**
 * Quita del estado (y con él de la URL) una segunda opinión que el catálogo no ofrece, como una
 * capa no comercial en un enlace viejo con el flag apagado. No se pinta, pero el selector dice
 * «Ninguna» y, al estar ya marcada, no había forma de limpiarla. Solo con el catálogo a la vista:
 * mientras carga o si falla, no saberlo no es lo mismo que no estar.
 */
export function useSegundaOpinionVigente(): void {
  const nivel = useAppStore((s) => s.nivel);
  const segunda = useAppStore((s) => s.segundaOpinion);
  const setSegunda = useAppStore((s) => s.setSegundaOpinion);
  const { fuentes, listo } = useFuentesFronteras();
  const ofrecida = fuentes.some((f) => f.sourceId === segunda);
  useEffect(() => {
    if (nivel === "pais" && segunda && listo && !ofrecida) setSegunda(null);
  }, [nivel, segunda, listo, ofrecida, setSegunda]);
}
