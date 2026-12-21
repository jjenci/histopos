"use client";

// Pestaña «JSON» del panel de datos: lo que la app tiene activo, EN CRUDO, para
// depurar. Cuatro volcados, cada uno con su «Copiar»:
//
//   1. Vista        — la coordenada activa, el contexto y la URL que la expresa.
//   2. Dato activo  — cómo se ha resuelto el dato (métrica, periodo, fuente,
//                     licencia, combinación) y un resumen del pipeline territorial.
//   3. Ubicación    — el `ResultadoAmbito` de la ubicación seleccionada, el mismo
//                     objeto que lee el Inspector (antes de promoverlo a grupo).
//   4. Agente       — la ficha del explorador de agentes de esa ubicación y sus
//                     facetas, lo mismo que «Ver en el explorador →» pero sin salir.
//
// Solo lectura y sin lógica propia: todo se lee de los mismos hooks que usan las
// demás pestañas, y se serializa con `lib/core/volcadoJson` (Maps, ciclos, GeoJSON).
// Cada sección serializa SOLO cuando está abierta: el panel se re-renderiza con cada
// cambio del store y un `JSON.stringify` de todo por render se notaría.

import { useMemo, useState, type ReactNode } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useShallow } from "zustand/react/shallow";
import { Check, ChevronDown, ChevronRight, Copy, ExternalLink } from "lucide-react";
import { Link, useLocale, useT } from "@/lib/i18n/navegacion";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { formatearNumero } from "@/lib/i18n/formato";
import { useAppStore } from "@/lib/store";
import { selectContextoActivo } from "@/lib/store/selectors";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { useCoordenadaActiva, useTerritoryData } from "@/lib/query/useTerritoryData";
import { partidosDeVista } from "@/lib/dominios/electoral/vista";
import { comoFilaPlana } from "@/lib/dominios/electoral/tipos";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { estadoVistaDe } from "@/lib/vista/useVistaUrl";
import { vistaAParams } from "@/lib/vista/urlVista";
import { codigoOficial, esAgregado, esFusion, esVirtual } from "@/lib/core/ambito";
import { anioDeAsOf, asOfEfectivo } from "@/lib/core/asOf";
import { volcarJson } from "@/lib/core/volcadoJson";
import { getFaceta, getFicha, resolverAgente } from "@/lib/agentes/cliente";
import { FILTROS_VACIOS, type FiltrosAgentes } from "@/lib/agentes/filtros";
import type { Faceta, FichaAgente } from "@/lib/agentes/tipos";
import { urnAPath } from "@/lib/agentes/urn";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { LoadingRow } from "@/components/ui/Spinner";
import { useEleccionVista } from "@/lib/dominios/electoral/useEleccionVista";

/** Filas por página de cada faceta: `hijos` de España son miles y un `<pre>` sin
 *  tope tumba el panel. Con el cursor keyset, «Cargar más» trae las siguientes. */
const FILAS_POR_PAGINA = 50;

export default function DepuracionPanel() {
  const t = useT();
  const locale = useLocale();
  // ── 1. Vista ────────────────────────────────────────────────────────────────
  // El id del dominio de lo que se mira (`null`: sin dato, un indicador).
  const dominio = useDominioActivo()?.id ?? null;
  const coordenada = useCoordenadaActiva();
  const estadoVista = useAppStore(useShallow(estadoVistaDe));
  const url = useMemo(() => `/?${vistaAParams(estadoVista).toString()}`, [estadoVista]);

  const hierarchy = useAppStore((s) => s.hierarchy);
  const eleccionId = useEleccionVista();
  const nivel = useAppStore((s) => s.nivel);
  const drillPath = useAppStore((s) => s.drillPath);
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  const dato = useAppStore((s) => s.dato);
  const lens = useAppStore((s) => s.lens);
  const contexto = useMemo(
    () => selectContextoActivo({ eleccionId, nivel, drillPath, activeVersionId, dato, lens }, hierarchy),
    [eleccionId, nivel, drillPath, activeVersionId, dato, lens, hierarchy],
  );

  const representacion = useAppStore((s) => s.representacion);
  const fronterasVisibles = useAppStore((s) => s.fronterasVisibles);
  const comparacion = useAppStore((s) => s.comparacion);
  const activeGlobalVersionId = useAppStore((s) => s.activeGlobalVersionId);
  const seleccion = useAppStore((s) => s.seleccion);
  const selectedCodigo = useAppStore((s) => s.selectedCodigo);
  const activeGroupId = useAppStore((s) => s.activeGroupId);
  const wbVista = useAppStore((s) => s.wbVista);
  const wbPanelTab = useAppStore((s) => s.wbPanelTab);

  // `hoveredCodigo` queda fuera a propósito: cambia con cada movimiento del ratón.
  const vista = useMemo(
    () => ({
      url,
      dominio,
      contexto,
      coordenada,
      representacion,
      fronterasVisibles,
      comparacion,
      activeGlobalVersionId,
      seleccion,
      selectedCodigo,
      activeGroupId,
      workbench: { vista: wbVista, pestana: wbPanelTab },
      // La jerarquía entera son métodos y tablas: solo su raíz dice algo.
      hierarchy: { raiz: hierarchy.raiz },
    }),
    [
      url, dominio, contexto, coordenada, representacion, fronterasVisibles, comparacion,
      activeGlobalVersionId, seleccion, selectedCodigo, activeGroupId, wbVista, wbPanelTab,
      hierarchy,
    ],
  );

  // ── 2. Dato activo ──────────────────────────────────────────────────────────
  // El hook devuelve un objeto nuevo en cada render: se memoiza campo a campo y se
  // dejan fuera las funciones (`enriquecer*`, `tramasDe`…).
  const {
    metrica, reqs, loading: cargandoDato, periodoActivo, fuenteResuelta, resolucionActiva,
    combinacion, licenciaActiva, reqProcedencia, periodoByCodigo,
  } = useDatoActivo();
  const territorio = useTerritoryData();
  const datoActivo = useMemo(
    () => ({
      metrica,
      periodoActivo,
      fuenteResuelta,
      resolucionActiva,
      combinacion,
      licenciaActiva,
      reqProcedencia,
      reqs,
      periodoByCodigo,
      loading: cargandoDato,
      // Resumen del pipeline: cuántos items de cada clase, nunca las listas enteras
      // (la ubicación seleccionada va aparte) ni la geometría (el volcado la resume).
      territorio: {
        loading: territorio.loading,
        error: territorio.error,
        items: territorio.items.length,
        itemsBase: territorio.itemsBase.length,
        // Las filas por nivel que conoce el punto único (fase 3, C6b): cuántas de cada uno.
        filasNivel: Object.fromEntries(
          territorio.nivelesConFilas.map((n) => [n, territorio.filasNivel(n).length] as const),
        ),
        paisItems: territorio.paisItems.length,
        partidos: partidosDeVista(territorio).length,
        fusionesAplicadas: territorio.fusionesAplicadas,
        geom: territorio.geom,
      },
    }),
    [
      metrica, reqs, cargandoDato, periodoActivo, fuenteResuelta, resolucionActiva, combinacion,
      licenciaActiva, reqProcedencia, periodoByCodigo, territorio,
    ],
  );

  // ── 3. Ubicación seleccionada ───────────────────────────────────────────────
  // Igualdad exacta de `clave`, como hace el Inspector con la ubicación
  // (`hoverSelFocus`): `items` ya trae las fusiones y el enriquecimiento aplicados.
  const item = useMemo(
    () => (selectedCodigo ? territorio.items.find((it) => it.clave === selectedCodigo) ?? null : null),
    [territorio.items, selectedCodigo],
  );
  const ubicacion = useMemo(
    () => (seleccion || selectedCodigo ? { seleccion, selectedCodigo, item: item && comoFilaPlana(item) } : null),
    [seleccion, selectedCodigo, item],
  );

  // ── 4. Agente del explorador ────────────────────────────────────────────────
  // Misma regla que «Ver en el explorador →» (`enlaceExploradorDeFeature`): las
  // fusiones y los agregados no tienen agente; el año solo cuenta en el mapa histórico.
  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);
  const asOf = useAppStore((s) => s.asOf);
  const anio = anioDeAsOf(asOfEfectivo(fuenteFronteras, asOf));
  const filtros = useMemo<FiltrosAgentes>(() => ({ ...FILTROS_VACIOS, desde: anio, hasta: anio }), [anio]);
  // Una unidad virtual solo existe en el escenario: no hay agente que resolver.
  const sinAgente =
    seleccion !== null && (esFusion(seleccion.codigo) || esAgregado(seleccion.codigo) || esVirtual(seleccion.codigo));
  const destino = seleccion && !sinAgente ? { nivel: seleccion.nivel, codigo: codigoOficial(seleccion.codigo) } : null;
  const agente = useAgente(destino, filtros);

  const todo = useMemo(
    () => ({ vista, datoActivo, ubicacion, agente: { urn: agente.urn, ficha: agente.ficha } }),
    [vista, datoActivo, ubicacion, agente.urn, agente.ficha],
  );

  return (
    <div className="flex flex-col gap-2 p-3 text-xs">
      <div className="flex items-center gap-2">
        <p className="flex-1 text-fg-subtle">
          {t("panelesDatos.depuracion.intro")}
        </p>
        <BotonCopiar valor={todo} label={t("panelesDatos.depuracion.copiarTodo")} />
      </div>

      <SeccionJson titulo={t("panelesDatos.depuracion.vista")} detalle={`${dominio ?? "—"} · ${nivel}`} abiertaPorDefecto>
        <Volcado valor={vista} />
      </SeccionJson>

      <SeccionJson titulo={t("panelesDatos.depuracion.datoActivo")} detalle={dato.metrica ? dato.metrica.kind : t("panelesDatos.depuracion.sinDato")}>
        <Volcado valor={datoActivo} />
      </SeccionJson>

      <SeccionJson
        titulo={t("panelesDatos.depuracion.ubicacion")}
        detalle={item?.nombre ?? seleccion?.codigo ?? t("panelesDatos.depuracion.ninguna")}
      >
        {!ubicacion ? (
          <EmptyState compact title={t("panelesDatos.depuracion.sinUbicacion")} hint={t("panelesDatos.depuracion.clicMapa")} />
        ) : (
          <>
            {seleccion && !selectedCodigo && (
              <Nota>{t("panelesDatos.depuracion.noSeDibuja")}</Nota>
            )}
            {selectedCodigo && !item && (
              <Nota>{t("panelesDatos.depuracion.noCargada")}</Nota>
            )}
            <Nota>{t("panelesDatos.depuracion.antesDeGrupo")}</Nota>
            <Volcado valor={ubicacion} />
          </>
        )}
      </SeccionJson>

      <SeccionJson
        titulo={t("panelesDatos.depuracion.agente")}
        detalle={agente.ficha?.nombre ?? (destino ? `${destino.nivel} ${destino.codigo}` : t("panelesDatos.depuracion.ninguno"))}
        extra={
          agente.urn && (
            <Link
              href={`/explorador/${urnAPath(agente.urn)}${anio === null ? "" : `?anyo=${anio}`}`}
              className="inline-flex items-center gap-1 text-fg-muted hover:text-fg"
              title={t("panelesDatos.depuracion.abrirExplorador")}
            >
              <ExternalLink className="h-3 w-3" />
              {t("panelesDatos.depuracion.explorador")}
            </Link>
          )
        }
      >
        {!seleccion ? (
          <EmptyState compact title={t("panelesDatos.depuracion.sinUbicacion")} hint={t("panelesDatos.depuracion.agenteDeUbicacion")} />
        ) : sinAgente ? (
          <EmptyState compact title={t("panelesDatos.depuracion.sinAgente")} hint={seleccion.codigo} />
        ) : agente.error ? (
          <EmptyState compact title={t("panelesDatos.depuracion.noHayAgente")} hint={agente.error} />
        ) : !agente.ficha ? (
          <LoadingRow />
        ) : (
          <div className="flex flex-col gap-1 p-1.5">
            <SeccionJson titulo={t("panelesDatos.depuracion.ficha")} detalle={agente.urn ?? undefined} abiertaPorDefecto anidada>
              <Volcado valor={agente.ficha} />
            </SeccionJson>
            {agente.ficha.tipo.facetas
              .filter((f) => f.tipo !== "ficha")
              .map((f) => (
                <SeccionJson
                  key={f.clave}
                  titulo={etiquetaCatalogo("meta_faceta", `${agente.ficha!.tipo.clave}/${f.clave}`, "label", f.label, locale)}
                  detalle={
                    f.rol
                      ? t("panelesDatos.depuracion.conteoComoRol", {
                          n: formatearNumero(agente.ficha!.conteos[f.clave] ?? 0, undefined, locale),
                          rol: f.rol,
                        })
                      : formatearNumero(agente.ficha!.conteos[f.clave] ?? 0, undefined, locale)
                  }
                  anidada
                >
                  <FacetaJson urn={agente.ficha!.urn} faceta={f} filtros={filtros} />
                </SeccionJson>
              ))}
          </div>
        )}
      </SeccionJson>
    </div>
  );
}

/**
 * Del par (nivel, código) a la ficha del agente, en dos pasos con las MISMAS claves de
 * react-query que el puente `/explorador/ir` y que `FichaAgente`: saltar al explorador
 * después no vuelve a pedir nada.
 */
function useAgente(
  destino: { nivel: string; codigo: string } | null,
  filtros: FiltrosAgentes,
): { urn: string | null; ficha: FichaAgente | null; error: string | null } {
  const resolucion = useQuery({
    queryKey: ["agentes", "resolver", destino?.nivel ?? "", destino?.codigo ?? ""],
    queryFn: () => resolverAgente(destino!.nivel, destino!.codigo),
    enabled: destino !== null,
    retry: false,
  });
  const urn = resolucion.data?.urn ?? null;
  const ficha = useQuery({
    queryKey: ["agentes", "ficha", urn, filtros],
    queryFn: () => getFicha(urn!, filtros),
    enabled: urn !== null,
  });
  const error = (resolucion.error ?? ficha.error) as Error | null;
  return { urn, ficha: ficha.data ?? null, error: error ? error.message : null };
}

/** Una faceta, página a página. Solo se monta con la sección abierta: es lo que la pide. */
function FacetaJson({ urn, faceta, filtros }: { urn: string; faceta: Faceta; filtros: FiltrosAgentes }) {
  const t = useT();
  // Clave distinta a la de `TablaFaceta` (que pide sin límite): no comparten páginas.
  const { data, error, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["agentes", "faceta", urn, faceta.clave, filtros, "json", FILAS_POR_PAGINA],
    queryFn: ({ pageParam }) =>
      getFaceta(urn, faceta.clave, filtros, { cursor: pageParam, limite: FILAS_POR_PAGINA }),
    initialPageParam: null as string | null,
    getNextPageParam: (ultima) => ultima.cursor,
  });
  const valor = useMemo(
    () =>
      data
        ? {
            faceta: data.pages[0]?.faceta ?? faceta,
            columnas: data.pages[0]?.columnas ?? [],
            filas: data.pages.flatMap((p) => p.filas),
            cursor: data.pages[data.pages.length - 1]?.cursor ?? null,
            paginas: data.pages.length,
          }
        : null,
    [data, faceta],
  );

  if (error) return <EmptyState compact title={t("panelesDatos.depuracion.noConsulta")} hint={(error as Error).message} />;
  if (isLoading || !valor) return <LoadingRow />;
  return (
    <>
      <Volcado valor={valor} />
      {hasNextPage && (
        <div className="px-2 pb-2">
          <Button size="sm" variant="ghost" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
            {isFetchingNextPage ? t("panelesDatos.comun.cargandoFrase") : t("panelesDatos.depuracion.cargarMas", { n: FILAS_POR_PAGINA })}
          </Button>
        </div>
      )}
    </>
  );
}

// ─── Piezas ───────────────────────────────────────────────────────────────────

/** Sección plegable; los hijos solo se montan abierta (así una faceta no se pide cerrada). */
function SeccionJson({
  titulo,
  detalle,
  abiertaPorDefecto = false,
  anidada = false,
  extra,
  children,
}: {
  titulo: string;
  detalle?: string;
  abiertaPorDefecto?: boolean;
  anidada?: boolean;
  /** Algo a la derecha de la cabecera (un enlace), fuera del botón de plegar. */
  extra?: ReactNode;
  children: ReactNode;
}) {
  const [abierta, setAbierta] = useState(abiertaPorDefecto);
  return (
    <section className={`rounded border border-border ${anidada ? "bg-surface-0" : ""}`}>
      <div className="flex items-center gap-2 pr-2">
        <button
          type="button"
          onClick={() => setAbierta((a) => !a)}
          aria-expanded={abierta}
          className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left hover:bg-surface-2/60"
        >
          {abierta ? (
            <ChevronDown className="h-3 w-3 shrink-0 text-fg-subtle" />
          ) : (
            <ChevronRight className="h-3 w-3 shrink-0 text-fg-subtle" />
          )}
          <span className="font-medium text-fg">{titulo}</span>
          {detalle && <span className="truncate font-mono text-2xs text-fg-subtle">{detalle}</span>}
        </button>
        {extra}
      </div>
      {abierta && <div className="border-t border-border">{children}</div>}
    </section>
  );
}

/** El JSON de un valor, con su «Copiar». Serializa solo al montarse (= sección abierta). */
function Volcado({ valor }: { valor: unknown }) {
  const t = useT();
  const texto = useMemo(() => volcarJson(valor), [valor]);
  return (
    <div className="relative">
      <div className="absolute right-1 top-1">
        <BotonCopiar texto={texto} label={t("panelesDatos.depuracion.copiarJson")} />
      </div>
      <pre
        data-testid="volcado-json"
        className="max-h-[28rem] select-text overflow-auto p-2 pr-9 font-mono text-2xs leading-snug text-fg-muted whitespace-pre-wrap break-words"
      >
        {texto}
      </pre>
    </div>
  );
}

/** Copia al portapapeles con confirmación breve (como `BotonCompartir`). Si el
 *  navegador lo niega, el `<pre>` sigue siendo seleccionable: no hay más que hacer. */
function BotonCopiar({ texto, valor, label }: { texto?: string; valor?: unknown; label: string }) {
  const t = useT();
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto ?? volcarJson(valor));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
    } catch {
      /* sin portapapeles: el texto se selecciona a mano */
    }
  };
  return (
    <IconButton
      size="sm"
      label={copiado ? t("panelesDatos.depuracion.copiado") : label}
      icon={copiado ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      onClick={copiar}
    />
  );
}

function Nota({ children }: { children: ReactNode }) {
  return <p className="px-2 pt-1.5 text-2xs leading-snug text-fg-subtle">{children}</p>;
}
