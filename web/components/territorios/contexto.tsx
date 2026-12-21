"use client";

// Estado compartido entre el panel central (Entidades / Fronteras) y el mapa de
// /admin/territorios: la fuente efectiva de la entidad abierta y el modo «elegir en
// el mapa» (al mover o transferir, un clic en un polígono elige el destino).

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { fuenteEfectiva, type Cartografia } from "@/lib/core/territorios";
import { resolverAgente } from "@/lib/agentes/cliente";
import { useT } from "@/lib/i18n/navegacion";
import { useFicha, useFuentes, useSeleccion, type Seleccion } from "./datos";
import type { FichaGestion } from "@/lib/territorios/consulta";

export interface Eleccion {
  /** Texto que se muestra sobre el mapa mientras se elige. */
  mensaje: string;
  elegir: (id: number, nombre: string) => void;
}

interface Ctx {
  sel: Seleccion;
  ficha: FichaGestion | undefined;
  cargandoFicha: boolean;
  /**
   * Llegando el catálogo de cartografías: la ficha espera, porque sus listas eligen su primera
   * fuente al montarse y con otro orden elegirían otra.
   */
  cargandoCatalogo: boolean;
  errorFicha: Error | null;
  /**
   * Fuente de jerarquía en uso: la pedida en la URL si la entidad está en ella, o la primera por el
   * orden del catálogo de cartografías (null mientras llega el catálogo).
   */
  fuente: string | null;
  /** Fuentes en las que la entidad tiene padre o hijos. */
  fuentesEntidad: string[];
  /** El catálogo de cartografías que nombra y ordena las fuentes (vacío mientras llega). */
  cartografias: readonly Cartografia[];
  eleccion: Eleccion | null;
  setEleccion: (e: Eleccion | null) => void;
  /** Resolviendo `?nivel=&codigo=` (llegada desde el mapa): null, «buscando» o el error. */
  estadoIr: { buscando: true } | { buscando: false; error: string } | null;
}

const TerritoriosContext = createContext<Ctx | null>(null);

/** Una sola referencia para «aún sin catálogo»: no rompe los `useMemo` en cada render. */
const SIN_CATALOGO: readonly Cartografia[] = [];

export function TerritoriosProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const sel = useSeleccion();
  const { data: ficha, isLoading, error } = useFicha(sel.entidad, sel.fecha);
  const fuentesQ = useFuentes(sel.fecha);
  // Si la petición falla, sin catálogo (ids y orden alfabético) en vez de esperar para siempre.
  const catalogo = fuentesQ.data?.cartografias ?? (fuentesQ.isError ? SIN_CATALOGO : undefined);
  const [eleccion, setEleccion] = useState<Eleccion | null>(null);
  const [errorIr, setErrorIr] = useState<{ clave: string; error: string } | null>(null);

  // Llegada desde el mapa (clic derecho, Funcionalidades): el par (nivel, código) se
  // traduce a su entidad con el mismo resolutor que usa el explorador, y se abre.
  const ir = sel.entidad == null ? sel.ir : null;
  const claveIr = ir ? `${ir.nivel}:${ir.codigo}` : null;
  const { seleccionar } = sel;
  useEffect(() => {
    if (!ir || !claveIr) return;
    let vigente = true;
    resolverAgente(ir.nivel, ir.codigo)
      .then(({ urn }) => {
        const id = Number(urn.split(":").pop());
        if (!vigente) return;
        if (Number.isInteger(id) && id > 0) seleccionar(id);
        else setErrorIr({ clave: claveIr, error: t("territorios.abierta.respuestaInesperada", { urn }) });
      })
      .catch((e: unknown) => {
        if (vigente) setErrorIr({ clave: claveIr, error: e instanceof Error ? e.message : t("territorios.comun.errorDesconocido") });
      });
    return () => {
      vigente = false;
    };
    // `ir` cambia de identidad en cada render; la clave es lo que importa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveIr, seleccionar, t]);
  const estadoIr = useMemo<Ctx["estadoIr"]>(
    () =>
      !claveIr
        ? null
        : errorIr?.clave === claveIr
          ? { buscando: false, error: errorIr.error }
          : { buscando: true },
    [claveIr, errorIr],
  );

  const fuentesEntidad = useMemo(() => {
    if (!ficha) return [];
    return [...new Set([...ficha.padres.map((p) => p.fuente_id), ...ficha.hijos.map((h) => h.fuente_id)])];
  }, [ficha]);
  const fuente = ficha ? fuenteEfectiva(sel.fuente, fuentesEntidad, catalogo) : sel.fuente;
  const cartografias = catalogo ?? SIN_CATALOGO;

  const valor = useMemo(
    () => ({
      sel,
      ficha,
      cargandoFicha: isLoading,
      cargandoCatalogo: catalogo === undefined,
      errorFicha: (error as Error) ?? null,
      fuente,
      fuentesEntidad,
      cartografias,
      eleccion,
      setEleccion,
      estadoIr,
    }),
    [sel, ficha, isLoading, catalogo, error, fuente, fuentesEntidad, cartografias, eleccion, estadoIr],
  );
  return <TerritoriosContext.Provider value={valor}>{children}</TerritoriosContext.Provider>;
}

export function useTerritorios(): Ctx {
  const c = useContext(TerritoriosContext);
  if (!c) throw new Error("useTerritorios fuera de TerritoriosProvider");
  return c;
}
