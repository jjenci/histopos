"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { useElecciones } from "@/lib/dominios/electoral/useElecciones";
import { codigosPaisEleccion } from "@/lib/store/eleccionSlice";
import { anioDeEleccion } from "@/lib/dominios/electoral/tiempo";
import { CARTOGRAFIA_ELECTORAL } from "@/lib/dominios/electoral/cartografia";
import { codigoOficial, esVirtual } from "@/lib/core/ambito";
import { useCartografia } from "@/lib/query/useCartografias";
import { PROFUNDIDAD_PAIS } from "@/lib/core/clave";
import { enLaRamaDeLaRaiz } from "@/lib/core/raiz";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { consultaUbicaciones, tokenDeAmbito } from "@/lib/query/territorio/nivelServido";
import { useLocale } from "@/lib/i18n/navegacion";
import { elegirTema } from "@/lib/marca/topo/elegir";
import { anioDeContexto, paisDeContexto } from "@/lib/marca/topo/contexto";
import Topo, { type TopoProps } from "./Topo";

/**
 * El topo que cambia con lo que se mira: la época sale del año que enseña la cinta
 * (`anioVisto`; si no, el mapa histórico, el dato, la elección) y la región del país
 * del ámbito, que dice la jerarquía (fase 3, C9b, NIV-84, UI-82): el del paso del drill en el
 * nivel de los países (su ISO-3: el de la raíz si es ella, o el del ámbito de los niveles servidos
 * del país, la misma consulta de la jerarquía; C9c), el de la raíz en su escalera o como una sola
 * unidad, el de la elección por circunscripciones; con una cartografía con fecha, el de su
 * `/api/ubicaciones?ambito=<él>`. Ningún nivel por su nombre. Solo tiene sentido en el workbench,
 * donde el store está rehidratado; las demás cabeceras usan `Topo` a secas.
 */
export default function TopoMarca(props: Omit<TopoProps, "tema">) {
  const anioVisto = useAppStore((s) => s.anioVisto);
  const asOf = useAppStore((s) => s.asOf);
  const periodo = useAppStore((s) => s.dato.periodo);
  const nivel = useAppStore((s) => s.nivel);
  const drillPath = useAppStore((s) => s.drillPath);
  const { activa } = useElecciones();
  const { hierarchy, ambitoDelContexto } = useHierarchy();
  const conFecha = useCartografia(useAppStore((s) => s.fuenteFronteras))?.conFecha === true;
  const locale = useLocale();

  // El país del paso del drill en el nivel de los países (su clave).
  const nivelPaises = hierarchy.levels.find((l) => l.profundidad === PROFUNDIDAD_PAIS)?.key ?? null;
  const paso = nivelPaises ? drillPath.find((d) => d.nivel === nivelPaises) : undefined;
  const clave = paso ? codigoOficial(paso.codigo).trim() : null;
  // Con una cartografía con fecha (la histórica) la jerarquía no pide los niveles servidos del país,
  // así que su código no llega con ellos: se lee de su `/api/ubicaciones?ambito=<él>` (unos cientos de
  // bytes, solo en esa vista; la portada no lo pide). La raíz lo trae consigo; una virtual no lo tiene.
  const pideSuAmbito =
    clave !== null && nivelPaises !== null && conFecha && clave !== hierarchy.raiz?.codigo && !esVirtual(clave);
  const suAmbito = useQuery({
    ...consultaUbicaciones(pideSuAmbito ? tokenDeAmbito({ nivel: nivelPaises!, codigo: clave! }) : null, null, locale),
    enabled: pideSuAmbito,
  }).data?.ambito;

  const tema = useMemo(() => {
    const raiz = hierarchy.raiz;
    const enLaRaiz = !!raiz && (nivel === raiz.nivelComoUnidad || enLaRamaDeLaRaiz(nivel, hierarchy));
    const delDrill =
      clave === null
        ? null
        : raiz && clave === raiz.codigo
          ? (raiz.codigoPais ?? null)
          : ambitoDelContexto?.clave === clave
            ? ambitoDelContexto.codigo
            : pideSuAmbito && suAmbito?.clave === clave
              ? suAmbito.codigo
              : null;
    // El nivel de la cartografía electoral (las circunscripciones de una elección, fase 3, C13): el que
    // declara el módulo (fase 5, P9). No se pregunta a la jerarquía: hasta que llega no lo tiene, y el
    // topo cambiaría un momento.
    const deUnDominio = nivel === CARTOGRAFIA_ELECTORAL.nivel;
    const pais = paisDeContexto({
      paisDelDrill: delDrill,
      paisDeLaRaiz: (enLaRaiz || deUnDominio) ? (raiz?.codigoPais ?? null) : null,
      enCircunscripciones: deUnDominio,
      paisEleccion: codigosPaisEleccion(activa)?.[0] ?? null,
    });
    const anio = anioDeContexto({
      anioVisto,
      asOf,
      periodo,
      anioEleccion: activa ? anioDeEleccion(activa) : null,
    });
    return elegirTema({ anio, iso3: pais });
  }, [anioVisto, asOf, periodo, nivel, clave, activa, hierarchy, ambitoDelContexto, pideSuAmbito, suAmbito]);

  return <Topo tema={tema} {...props} />;
}
