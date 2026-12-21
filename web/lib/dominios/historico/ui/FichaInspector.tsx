"use client";

// Lo que el dominio histórico enseña siempre de la ubicación enfocada, encima de los campos del
// Inspector (`InterfazDominio.fichaInspector`): quién la gobierna en la fecha del mapa, su ficha
// de `hist.*` (o, con una interpretación, lo que dice la fuente de su unidad) y, de la
// seleccionada, lo que dice cada fuente. Vivía cableado en `InspectorPanel`.

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useHistorico } from "@/lib/query/useHistorico";
import { codigoOficial, esFusion, esVirtual, nivelDeAgregado } from "@/lib/core/ambito";
import { entidadIdDe } from "@/lib/core/itemsDesdeGeom";
import { esClaveEntidad } from "@/lib/core/clave";
import { tokenDeUnidad, unidadesDeGeom } from "@/lib/core/unidadesDeLente";
import { LENTE_GOBIERNO } from "../descriptoresLente";
import type { ContextoInspector, PropsSeccionInspector } from "@/lib/dominios/tipos";
import SeccionFuentesEntidad from "./SeccionFuentesEntidad";
import SeccionGobiernoEn from "./SeccionGobiernoEn";
import SeccionHistoria from "./SeccionHistoria";
import SeccionUnidadHist from "./SeccionUnidadHist";

/**
 * La unidad enfocada como se pide su gobierno (`u=` de `/api/datos`): la MISMA traducción que hace la lente con la
 * feature pintada (`tokensDelMapa`: su `entidad_id`, el nivel de un hijo desplegado…) y, si no está
 * en la geometría (el ámbito de un drill), su nivel y su código oficial (una unidad por su clave, por
 * su clave sola: `tokenDeUnidad`); la raíz, por su clave (`claveRaiz`). Un grupo o una
 * fusión no son una unidad que gobierne nadie, ni la de una interpretación sin entidad.
 */
export function tokenGobiernoDelFoco(ctx: ContextoInspector, tokensDelMapa: ReadonlyMap<string, string>): string | null {
  if (ctx.foco === "grupo" || ctx.foco === "fusion") return null;
  const c = ctx.fila.clave;
  if (ctx.foco === "ubicacion") {
    const delMapa = tokensDelMapa.get(c);
    if (delMapa) return delMapa;
  }
  if (ctx.interpretacion) return null;
  // La raíz, por su clave (la de su fila desde la fase 3, C9a).
  if (ctx.foco === "raiz" && ctx.claveRaiz && esClaveEntidad(ctx.claveRaiz)) return ctx.claveRaiz;
  const n = ctx.foco === "ubicacion" ? ctx.nivelVista : ctx.nivel;
  if (!n || esFusion(c) || esVirtual(codigoOficial(c))) return null;
  return tokenDeUnidad({ nivel: nivelDeAgregado(c) ?? n, codigo: codigoOficial(c) });
}

export default function FichaInspectorHistorica({ ctx }: PropsSeccionInspector) {
  const { activo } = useHistorico();
  const asOf = useAppStore((s) => s.asOf);
  // Indexadas una vez por geometría: el foco cambia con cada hover.
  const propsPorCodigo = useMemo(
    () => new Map((ctx.geom?.features ?? []).map((f) => [f.properties.clave, f.properties] as const)),
    [ctx.geom],
  );
  const tokensDelMapa = useMemo(
    () => unidadesDeGeom(ctx.geom, ctx.nivelVista, (c) => LENTE_GOBIERNO.admiteCartografia(c)),
    [ctx.geom, ctx.nivelVista],
  );
  const { codigoMapa, seleccionado } = ctx;
  return (
    <>
      <SeccionGobiernoEn token={tokenGobiernoDelFoco(ctx, tokensDelMapa)} />
      {ctx.interpretacion ? (
        <SeccionUnidadHist propiedades={codigoMapa ? propsPorCodigo.get(codigoMapa) : null} />
      ) : (
        <SeccionHistoria codigo={codigoMapa} activo={activo} />
      )}
      {/* Solo de lo pulsado: al pasar el cursor por doscientos países serían doscientas consultas. */}
      {activo && seleccionado && codigoMapa === seleccionado && propsPorCodigo.has(seleccionado) && (
        <SeccionFuentesEntidad entidadId={entidadIdDe(propsPorCodigo.get(seleccionado)!)} asOf={asOf} />
      )}
    </>
  );
}
