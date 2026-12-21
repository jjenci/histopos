"use client";

// Puente desde el mapa: `/explorador/ir?nivel=municipio&codigo=28079` resuelve el
// par (nivel, código) con el que el mapa nombra una ubicación y salta a su agente,
// con los filtros que traiga (`anyo=` desde el mapa histórico).

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useLocale, useRouter, useT } from "@/lib/i18n/navegacion";
import { Suspense, useEffect } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { resolverAgente } from "@/lib/agentes/cliente";
import { mensajeErrorAgentes } from "@/lib/agentes/etiquetas";
import { urnAPath } from "@/lib/agentes/urn";
import { esRespuestaDefinitiva, reintentarSiTransitorio } from "@/lib/query/errorHttp";

function Ir() {
  const t = useT();
  const locale = useLocale();
  const sp = useSearchParams();
  const router = useRouter();
  const nivel = sp.get("nivel") ?? "";
  const codigo = sp.get("codigo") ?? "";
  const { data, error } = useQuery({
    queryKey: ["agentes", "resolver", nivel, codigo],
    queryFn: () => resolverAgente(nivel, codigo),
    enabled: nivel !== "" && codigo !== "",
    // Un 5xx o la red se reintentan; solo un 4xx dice «no hay agente» (fase 7, R10: un 503 con la BD
    // cargada salía como si la ubicación no tuviera agente).
    retry: reintentarSiTransitorio,
  });
  // Lo demás de la query (el `anyo` del mapa histórico) son filtros del explorador:
  // se pasan tal cual a la ficha.
  const resto = new URLSearchParams(sp.toString());
  resto.delete("nivel");
  resto.delete("codigo");
  const filtros = resto.toString();
  useEffect(() => {
    if (data?.urn) router.replace(`/explorador/${urnAPath(data.urn)}${filtros ? `?${filtros}` : ""}`);
  }, [data, router, filtros]);

  if (!nivel || !codigo) return <EmptyState title={t("explorar.ir.faltan")} />;
  if (error) {
    const titulo = esRespuestaDefinitiva(error) ? t("explorar.ir.sinAgente") : t("explorar.ir.fallo");
    return <EmptyState title={titulo} hint={mensajeErrorAgentes(error, locale)} />;
  }
  return (
    <main className="flex-1 grid place-items-center">
      <Spinner />
    </main>
  );
}

export default function IrPage() {
  return (
    <Suspense fallback={null}>
      <Ir />
    </Suspense>
  );
}
