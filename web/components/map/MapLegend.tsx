"use client";

import { claveEfectiva } from "@/lib/core/claveIndicador";
import { createElement, useEffect, useMemo, useRef } from "react";
import { useAppStore } from "@/lib/store";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { nombreMetrica } from "@/lib/core/nombreMetrica";
import { useIndicadores } from "@/lib/query/useIndicadores";
import { consultaAplicable } from "@/lib/core/dominioActivo";
import { coherenciaDatoLente } from "@/lib/core/datoActivo";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { metricasDeConsulta } from "@/lib/query/evaluateQuery";
import { useClasesDelDato } from "@/lib/hooks/useClasesDelDato";
import { colorDeClase, rotuloTramo, tramosDe } from "@/lib/core/clasesDato";
import { escalaDe, formatMetricValue, getDescriptor } from "@/lib/core/metrics";
import { formatDelta } from "@/lib/core/compare";
import type { QueryMetric } from "@/lib/store/types";
import { BotonFuenteDato } from "@/components/procedencia/LinajePopover";
import { ANCLAJE, EN_MOVIL } from "@/components/map/anclajes";
import { useDesde } from "@/lib/hooks/usePuntoCorte";
import { useCreditos } from "@/lib/query/useCreditos";
import { CreditosFuentes } from "@/components/procedencia/CreditosFuentes";
import { useFronterasHist } from "@/lib/query/useFronterasHist";
import { useHistorico } from "@/lib/query/useHistorico";
import { rotuloCobertura } from "@/lib/core/historico";
import { tieneInterpretacion } from "@/lib/core/cartografia";
import { useCartografia } from "@/lib/query/useCartografias";
import { LeyendaFronterasHist } from "@/components/map/LeyendaFronterasHist";
import MarcaFuente from "@/components/ui/MarcaFuente";
import { EtiquetaBeta } from "@/components/ui/EtiquetaBeta";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import { MuestraLeyenda as Swatch, TituloLeyenda as Title } from "@/components/map/piezasLeyenda";
import type { PatronFuente } from "@/lib/core/fuentes";
import type { FuenteElegida } from "@/lib/store/types";
import { LeyendaFuenteActiva } from "@/components/map/LeyendaFuente";
import LeyendaCategorica from "@/components/map/LeyendaCategorica";
import { esMedidaCategorica, leyendaCategorica } from "@/lib/core/categoria";
import { medidaCategoricaDeLente } from "@/lib/core/lens";
import type { LeyendaCategorica as DatosLeyendaCategorica } from "@/lib/core/categoria";
import type { TextosLeyendaCategorica } from "@/lib/core/medida";
import { colorAtlasEnTema, colorDependencia } from "@/lib/core/paletaPolitica";
import { NO_DATA_GRIS } from "@/lib/colors";
import { useTokensMapa, type TemaMapa } from "@/lib/map/tokensMapa";
import {
  colorDeMuestra,
  degradadoCss,
  esDominioDivergente,
  posicionEnDominio,
  type DominioDivergente,
  type DominioRobusto,
} from "@/lib/map/rampas";
import { formatearNumero } from "@/lib/i18n";
import { useLocale, useT, type TFn } from "@/lib/i18n/navegacion";

export interface PropsLeyenda {
  /**
   * La rampa que pinta el mapa (la del dato o la de la consulta en gradiente) y su escala,
   * la MISMA que el color: la calcula `MapCanvas`. `escala` es `null` sin gradiente (clases,
   * lentes electorales): entonces solo se usa el color de muestra de los puntos.
   */
  rampa?: { pasos: readonly string[]; escala: DominioRobusto | null } | null;
  /**
   * Una lente que pinta por unidad (`DescriptorLente.deUnidades`; la de Gobierno): sus categorías
   * presentes con recuento, sus textos y su atribución. Lo cuenta `MapCanvas`, que tiene la geometría.
   */
  deUnidades?: {
    datos: DatosLeyendaCategorica;
    textos: TextosLeyendaCategorica;
    atribucion: readonly string[];
    cargando: boolean;
  } | null;
  /** Mapa por asentamientos: cuántos se ven y si hay más de los que se sirven. */
  puntos?: {
    n: number;
    truncado: boolean;
    cargando: boolean;
    /** De dónde sale el color: heredado si hace falta, nunca (un total) o el valor propio del punto (su población). */
    regla: "hereda" | "total" | "propia";
  } | null;
  /**
   * Con varias fuentes para el dato: cuántos territorios pintados aporta cada una (con
   * su trama) y cuántos quedan sin dato. Lo cuenta `MapCanvas`, que tiene los items.
   */
  fuentes?: {
    fuentes: { id: string; fuente: FuenteElegida; nombre: string; patron: PatronFuente | null; n: number }[];
    sinDato: number;
  } | null;
  /** El mapa político no pudo calcular vecindades (demasiada geometría): dos vecinas
   *  pueden compartir color. Lo sabe `MapCanvas`, que tiene la geometría pintada. */
  politicoDegradado?: boolean;
  /** Hay dependencias (colonias, protectorados, territorios…) pintadas con un color de la
   *  familia del de su metrópoli. */
  politicoDependencias?: boolean;
  /** Cuántas unidades del mapa político llevan color de atlas (las que son un país de hoy):
   *  ninguna (niveles subnacionales), todas o parte (el histórico). */
  politicoAtlas?: "ninguno" | "todos" | "parte";
  /** Con la comparación activa: cómo se llaman la A y la B. La escala es una para los dos. */
  comparacion?: { a: string; b: string } | null;
}

/** Id de la hoja móvil de la leyenda: el botón de la BottomBar la nombra con `aria-controls`. */
export const ID_HOJA_LEYENDA = "hoja-leyenda";

/**
 * Leyenda visual del mapa: la de la consulta resaltada, la del dato (rampa o clases) o, si lo
 * pinta una lente, la suya: la del núcleo (el mapa político) o la pieza que registra el dominio
 * de la lente (`InterfazDominio.leyendas`: los ganadores, la participación, el podio…).
 * Presentacional (lee store + datos cacheados); no toca el mapa.
 *
 * Es el CONTENIDO, sin posición: en escritorio lo envuelve el overlay de la esquina y en
 * móvil la hoja que despliega la BottomBar (§8). Un solo componente para que la leyenda no
 * pueda contar dos cosas distintas según el ancho.
 *
 * Lo reconstruido no tiene línea aquí: el mapa ya no lo raya (se retiró a petición del
 * usuario) y lo marcan con «≈» la ficha, el Inspector, la Tabla y la lista.
 */
export function ContenidoLeyenda({
  politicoDegradado = false,
  politicoDependencias = false,
  politicoAtlas = "ninguno",
  comparacion = null,
  puntos = null,
  fuentes = null,
  deUnidades = null,
  rampa = null,
  conCreditos = true,
}: PropsLeyenda & {
  /** La hoja móvil no repite los créditos: siguen en la fila de la BottomBar, que es licencia. */
  conCreditos?: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  // La lente que casa con el dato, como la pinta `MapCanvas`: sin dato no hay leyenda de partidos.
  const lens = useAppStore((s) => coherenciaDatoLente(s.dato.metrica, s.lens));
  const nivel = useAppStore((s) => s.nivel);
  const savedQueries = useAppStore((s) => s.savedQueries);
  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);
  // La cartografía de la vista, por sus capacidades (su interpretación, su dominio).
  const cartografiaVista = useCartografia(fuenteFronteras);
  const dominioActivo = useDominioActivo();
  const { items } = useTerritoryData();
  const tokens = useTokensMapa();
  const pasos = rampa?.pasos ?? tokens.seq;
  const escala = rampa?.escala ?? null;

  // La atribución viaja con el mapa, no con el chrome: la barra inferior que la
  // enseñaba se retira en el rediseño y la licencia la sigue exigiendo.
  const creditos = useCreditos();

  // El mapa histórico no cubre el mundo, y lo que no cubre sale en blanco. Sin este
  // rótulo, el blanco se lee como «aquí no había nada» en vez de «esto no lo tenemos»:
  // es la diferencia entre un mapa y una afirmación falsa.
  const { activo: historicoActivo, cobertura } = useHistorico();
  const bloqueLicencia = useFronterasHist().creditos.length > 0;

  // La pieza de la leyenda de la lente que pinta el mapa, si la registra el dominio de la lente.
  // Se pinta con `createElement` (como `EditorParametro`): escrito como etiqueta JSX, el
  // compilador de React tomaría el componente buscado al pintar por uno creado al pintar.
  const leyendaLente = INTERFAZ.leyendaLente(lens.kind);

  // El dato activo, ya resuelto (mismo periodo/edición que pintó la coropleta).
  const { metrica, reqProcedencia, periodoDe } = useDatoActivo();
  // El dato con su expresión («PIB PPA per cápita»), no «Indicador pib».
  const { indicadores } = useIndicadores();
  const varias = !!fuentes && fuentes.fuentes.length > 1;

  // La consulta resaltada, si el mapa la está pintando (misma regla que `MapCanvas`:
  // existe y se puede evaluar en el dominio ACTIVO, el de la medida o el de la lente). Precede
  // al gradiente del dato, porque es lo que está encima.
  const idDominio = dominioActivo?.id ?? null;
  const consulta = useMemo(() => {
    if (lens.kind !== "query") return null;
    const q = savedQueries.find((sq) => sq.id === lens.queryId) ?? null;
    if (!q) return null;
    return consultaAplicable(metricasDeConsulta(q), idDominio) ? q : null;
  }, [lens, savedQueries, idDominio]);

  // Clases del dato aplicadas al mapa: la leyenda lista los tramos en vez de la rampa.
  const clasesDelDato = useClasesDelDato(metrica);
  // El color con que se muestra el dato de un punto: el de muestra de la rampa del mapa.
  const muestra = colorDeMuestra(pasos);

  // Una medida CATEGÓRICA (fase 6, H5), la del dato o la que pinta la lente: sus categorías con
  // recuento en vez de una rampa. Hoy ninguna medida registrada lo es.
  const categorica = metrica ? (esMedidaCategorica(metrica) ? metrica : null) : medidaCategoricaDeLente(lens);
  const datosCategorica = useMemo(
    () => (categorica ? leyendaCategorica(items, categorica) : null),
    [categorica, items],
  );

  return (
    <>
      {comparacion && (
        <div className="mb-1.5 pb-1.5 border-b border-border text-2xs leading-snug text-fg-muted" data-testid="leyenda-comparacion">
          <div><span className="font-medium text-fg">{"A"}</span> · {comparacion.a}</div>
          <div><span className="font-medium text-fg">{"B"}</span> · {comparacion.b}</div>
          <div className="text-fg-subtle">{t("mapa.leyendaMapa.mismaEscala")}</div>
        </div>
      )}
      {consulta ? (
        <div data-testid="leyenda-consulta">
          <Title>{t("mapa.leyendaMapa.consulta")}</Title>
          {consulta.mode === "gradient" && consulta.gradientMetric ? (
            <Gradient title={consulta.label} pasos={pasos} escala={escala} metrica={consulta.gradientMetric} />
          ) : (
            <div className="mt-1 flex items-center gap-1.5">
              <Swatch color={consulta.highlightColor} />
              <span className="text-fg-muted leading-snug">{consulta.label}</span>
            </div>
          )}
          <div className="mt-1 text-2xs text-fg-subtle">{t("mapa.leyendaMapa.noCumple")}</div>
        </div>
      ) : metrica ? (
        <div>
          {clasesDelDato ? (
            <div data-testid="leyenda-clases">
              <Title>{nombreMetrica(metrica, indicadores, locale)} · {clasesDelDato.label}</Title>
              <div className="mt-1 flex flex-col gap-0.5">
                {tramosDe(clasesDelDato.clases).map(({ clase, desde, hasta }) => (
                  <span key={clase.id} className="flex items-center gap-1.5">
                    <Swatch color={colorDeClase(clase, tokens.seq)} />
                    <span className="min-w-0 truncate text-fg">{clase.label}</span>
                    <span className="ml-auto num text-fg-subtle text-2xs">
                      {rotuloTramo(desde, hasta, (n) => formatMetricValue(getDescriptor(metrica, locale).tipo, n, locale), locale)}
                    </span>
                  </span>
                ))}
                <span className="flex items-center gap-1.5">
                  {/* Sin relleno, como el mapa pinta lo que no tiene clase (§4.2.4). */}
                  <MarcaFuente patron={null} vacia />
                  <span className="text-fg-subtle">{t("mapa.leyendaMapa.sinClase")}</span>
                </span>
              </div>
            </div>
          ) : datosCategorica ? (
            <LeyendaCategorica titulo={nombreMetrica(metrica, indicadores, locale)} datos={datosCategorica} />
          ) : (
          <Gradient title={nombreMetrica(metrica, indicadores, locale)} pasos={pasos} escala={escala} metrica={metrica} />
          )}
          {/* La leyenda es un overlay sin eventos; este trozo los recupera para que
              la ficha de la fuente se pueda abrir sin bloquear el mapa alrededor. */}
          {reqProcedencia && (
            <div className="pointer-events-auto mt-1.5 pt-1.5 border-t border-border space-y-1">
              {/* Varias fuentes: de cuál sale cada territorio. La trama es la señal (el
                  color sigue siendo la magnitud), y siempre con el nombre al lado. Es
                  la cabecera de la leyenda de la fuente: la de abajo ya no repite qué
                  fuente se usa, solo a cuál sustituye la principal y qué más hay. */}
              {varias && fuentes && (
                <div className="space-y-0.5 text-2xs text-fg-muted" data-testid="leyenda-fuentes">
                  {fuentes.fuentes.map((f) => (
                    <div key={f.id} className="flex items-center gap-1.5">
                      <MarcaFuente patron={f.patron} />
                      <span className="min-w-0 truncate text-fg">{f.nombre}</span>
                      <span className="num">{f.n}</span>
                      <BotonFuenteDato
                        indicador={claveEfectiva(reqProcedencia.codigo, reqProcedencia.dimensiones)}
                        nivel={nivel}
                        etiqueta={`${nombreMetrica(metrica, indicadores, locale)} · ${f.nombre}`}
                        variante={reqProcedencia.variante}
                        periodo={reqProcedencia.periodo ?? periodoDe(claveEfectiva(reqProcedencia.codigo, reqProcedencia.dimensiones))}
                        fuente={f.fuente.sourceId ?? null}
                        dataset={f.fuente.sourceId ? null : f.fuente.dataset}
                      />
                    </div>
                  ))}
                  <div className="flex items-center gap-1.5">
                    <MarcaFuente patron={null} vacia />
                    <span className="text-fg-subtle">{t("mapa.leyendaMapa.sinDato")}</span>
                    <span className="num">{fuentes.sinDato}</span>
                  </div>
                </div>
              )}
              {/* Qué fuente sirve el año que se mira, a cuál sustituye y cuáles más
                  lo tienen: la otra mitad de la señalización de la línea temporal. */}
              <LeyendaFuenteActiva
                sinCabecera={varias}
                excluirAlternativas={varias && fuentes ? fuentes.fuentes.map((f) => f.fuente.dataset ?? f.id) : undefined}
              >
                <BotonFuenteDato
                  indicador={claveEfectiva(reqProcedencia.codigo, reqProcedencia.dimensiones)}
                  nivel={nivel}
                  etiqueta={nombreMetrica(metrica, indicadores, locale)}
                  variante={reqProcedencia.variante}
                  periodo={reqProcedencia.periodo ?? null}
                  fuente={reqProcedencia.fuente}
                  dataset={reqProcedencia.dataset}
                />
              </LeyendaFuenteActiva>
            </div>
          )}
        </div>
      ) : leyendaLente ? (
        createElement(leyendaLente, { lente: lens, filas: items })
      ) : categorica && datosCategorica ? (
        <LeyendaCategorica titulo={nombreMetrica(categorica, indicadores, locale)} datos={datosCategorica} />
      ) : deUnidades ? (
        <LeyendaCategorica
          titulo={t(deUnidades.textos.titulo)}
          datos={deUnidades.datos}
          textos={deUnidades.textos}
          atribucion={deUnidades.atribucion}
          cargando={deUnidades.cargando}
        />
      ) : lens.kind === "politico" ? (
        <div data-testid="leyenda-politico">
          <Title>{t("leyenda.politico.titulo")}</Title>
          <div className="mt-1 text-fg-muted leading-snug">
            {t(politicoAtlas === "ninguno" ? "leyenda.politico.vecinas" : "leyenda.politico.atlas")}
          </div>
          {politicoAtlas === "parte" && (
            <div className="mt-1 text-2xs leading-snug text-fg-subtle">{t("leyenda.politico.sinAtlas")}</div>
          )}
          {politicoDependencias && (
            <div className="mt-1.5 pt-1.5 border-t border-border flex items-start gap-2">
              <DependenciaSwatch tema={tokens.tema} />
              <span className="text-fg-muted leading-snug text-2xs">{t("leyenda.politico.dependencia")}</span>
            </div>
          )}
          {politicoDegradado && (
            <div className="mt-1 text-2xs leading-snug text-fg-subtle">{t("leyenda.politico.degradado")}</div>
          )}
        </div>
      ) : null}
      {puntos && (
        <div
          className="mt-1.5 pt-1.5 border-t border-border text-2xs leading-snug text-fg-muted"
          data-testid="leyenda-puntos"
        >
          <Title>{t("lienzo.opcionesMapa.asentamientos")}</Title>
          {/* Los tres glifos deben leerse igual que la capa `asentamientos-circle`. */}
          <div className="mt-1 flex flex-col gap-0.5">
            <span className="flex items-center gap-1.5">
              <PuntoSwatch relleno={muestra} borde="var(--map-borde)" />
              {t("mapa.leyendaMapa.puntos.propio")}
            </span>
            {puntos.regla === "hereda" && (
              <span className="flex items-center gap-1.5">
                <PuntoSwatch
                  relleno={`color-mix(in srgb, ${muestra} 30%, transparent)`}
                  borde={muestra}
                  grueso
                />
                {t("mapa.leyendaMapa.puntos.contenedor")}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <PuntoSwatch relleno={NO_DATA_GRIS} borde="var(--map-borde)" />
              {t("mapa.leyendaMapa.puntos.sinDato")}
            </span>
          </div>
          {puntos.regla === "total" && (
            <div className="mt-1 text-fg-muted">
              {t("mapa.leyendaMapa.puntos.total")}
            </div>
          )}
          {puntos.regla === "propia" && (
            <div className="mt-1 text-fg-muted">
              {t("mapa.leyendaMapa.puntos.poblacion")}
            </div>
          )}
          <div className="mt-1 text-fg-subtle">
            {puntos.cargando && puntos.n === 0
              ? t("mapa.leyendaMapa.puntos.cargando")
              : puntos.truncado
                ? t("mapa.leyendaMapa.puntos.truncados", { n: formatearNumero(puntos.n, undefined, locale) })
                : t("mapa.leyendaMapa.puntos.enEncuadre", { n: formatearNumero(puntos.n, undefined, locale) })}
          </div>
        </div>
      )}
      {historicoActivo && (
        <div
          className="mt-1.5 pt-1.5 border-t border-border text-2xs leading-snug text-fg-muted"
          data-testid="leyenda-cobertura"
        >
          {/* La cobertura mide las lindes de OHM: de una interpretación no diría nada cierto. */}
          {!(cartografiaVista?.conFecha && tieneInterpretacion(cartografiaVista)) && rotuloCobertura(cobertura, locale)}
          {/* El rótulo lleva la etiqueta del dominio de la cartografía si está en beta. */}
          <EtiquetaBeta dominio={cartografiaVista?.dominio} />
          <div className="text-fg-subtle">
            {t("mapa.leyendaMapa.sinDivisiones")}
          </div>
        </div>
      )}
      {historicoActivo && <LeyendaFronterasHist />}
      {/* La leyenda es un overlay sin eventos; este trozo los recupera para que la
          ficha de las fuentes se pueda abrir sin bloquear el mapa alrededor. */}
      {conCreditos && (
        <div className="pointer-events-auto mt-1.5 pt-1.5 border-t border-border">
          <CreditosFuentes
            creditos={creditos}
            lineas={2}
            // `block` pisa el `display` de `line-clamp-2`, así que con él se lee entero. Sin él, se
            // corta: solo donde hace falta, junto al bloque de licencia de una fuente histórica.
            className={`${bloqueLicencia ? "" : "block "}w-full text-2xs leading-snug text-fg-subtle hover:text-fg`}
          />
        </div>
      )}
    </>
  );
}

/**
 * La leyenda en el lienzo: en escritorio, el overlay de la esquina inferior derecha; en
 * móvil (§8), donde ese overlay tapaba medio mapa, una hoja sobre la parte baja del
 * lienzo que despliega la BottomBar (`leyendaMovilAbierta`). El CSS decide cuál se ve al
 * cargar (`hidden sm:block` / `sm:hidden`); la hoja solo se monta abierta.
 */
export default function MapLegend(props: PropsLeyenda) {
  const t = useT();
  const abierta = useAppStore((s) => s.leyendaMovilAbierta);
  const setAbierta = useAppStore((s) => s.setLeyendaMovilAbierta);
  const desdeSm = useDesde("sm");
  const hoja = useRef<HTMLDivElement>(null);
  const bloqueLicencia = useFronterasHist().creditos.length > 0;

  // Si la ventana crece hasta `sm` con la hoja abierta, el overlay ya la cuenta: se cierra.
  useEffect(() => {
    if (abierta && desdeSm) setAbierta(false);
  }, [abierta, desdeSm, setAbierta]);

  // Cierre: Esc (el foco vuelve al botón de la BottomBar) y tocar fuera. No basta un
  // `onBlur`: el mapa se lleva los toques en su canvas (como `FuenteFronterasSelector`).
  useEffect(() => {
    if (!abierta) return;
    const cerrar = () => setAbierta(false);
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      cerrar();
      document.querySelector<HTMLElement>(`[aria-controls="${ID_HOJA_LEYENDA}"]`)?.focus();
    };
    const fuera = (e: PointerEvent) => {
      const destino = e.target as Node;
      if (hoja.current?.contains(destino)) return;
      // El botón que la abre ya la cierra él mismo: no hay que cerrarla dos veces.
      if ((destino as Element).closest?.(`[aria-controls="${ID_HOJA_LEYENDA}"]`)) return;
      cerrar();
    };
    document.addEventListener("keydown", alTeclear);
    document.addEventListener("pointerdown", fuera);
    return () => {
      document.removeEventListener("keydown", alTeclear);
      document.removeEventListener("pointerdown", fuera);
    };
  }, [abierta, setAbierta]);

  return (
    <>
      <div
        data-testid="leyenda"
        // Una fuente con licencia propia trae atribución, condiciones y aviso, y con segunda opinión
        // dos veces: la leyenda subía hasta tapar «Áreas» y «Mapa base». Se queda por debajo de esa
        // columna (`derecha6` acaba a unos 23 rem del borde de arriba, más los 2,5 de `abajoDerecha`)
        // y se desplaza por dentro; por eso aquí sí recibe eventos. Sin tope en lo demás (OHM sola
        // tampoco lo lleva): su lista de partidos no recibe eventos y quedaría cortada sin poder bajar.
        className={`hidden sm:block ${bloqueLicencia ? "pointer-events-auto max-h-[max(calc(100%-26rem),12rem)] overflow-y-auto" : "pointer-events-none"} ${ANCLAJE.abajoDerecha} z-30 max-w-[240px] rounded-lg border border-border-strong bg-surface-1/95 backdrop-blur px-3 py-2 shadow-lg text-xs`}
      >
        <ContenidoLeyenda {...props} />
      </div>
      {abierta && (
        <div
          ref={hoja}
          id={ID_HOJA_LEYENDA}
          role="region"
          aria-label={t("leyenda.movil.hoja")}
          // `z-popover` gana a la cinta (z-30): la hoja es temporal y va encima de todo el lienzo.
          className={`${EN_MOVIL.soloMovil} pointer-events-auto absolute inset-x-0 bottom-0 z-popover max-h-[50%] overflow-auto border-t border-border-strong bg-surface-1 px-3 py-2 text-xs shadow-lg`}
        >
          <ContenidoLeyenda {...props} conCreditos={false} />
        </div>
      )}
    </>
  );
}

/**
 * La rampa continua del mapa (§4.2): sus nueve pasos, y debajo los extremos de la escala y
 * la mediana con sus cifras. La escala es la robusta (p2–p98): si hay valores fuera, los
 * extremos dicen «◂ menor que» / «mayor que ▸» en vez de «mín» / «máx», porque esos valores
 * también llevan el color del extremo. Una marca en la barra dice dónde cae la mediana.
 */
function Gradient({
  title,
  pasos,
  escala,
  metrica,
}: {
  title: string;
  pasos: readonly string[];
  escala: DominioRobusto | null;
  /** Con qué formato se escriben las cifras (el tipo de la métrica). */
  metrica?: QueryMetric | null;
}) {
  const t = useT();
  const locale = useLocale();
  const tipo = metrica ? getDescriptor(metrica, locale).tipo : "numero";
  // En la leyenda, las cifras grandes en compacto («47 M», «12 mil», §4.3): la completa está
  // en la ficha, el Inspector y la Tabla.
  const fmt = (n: number) =>
    tipo !== "porcentaje" && Math.abs(n) >= 10_000
      ? formatearNumero(n, { notation: "compact", maximumFractionDigits: 1 }, locale)
      : formatMetricValue(tipo, n, locale);
  // Un Δ: la rampa divergente, con su centro escrito (§4.2).
  if (esDominioDivergente(escala) || (!escala && escalaDe(metrica) === "divergente")) {
    return (
      <GradienteDivergente
        title={title}
        pasos={pasos}
        escala={esDominioDivergente(escala) ? escala : null}
        fmtCentro={fmt}
        fmtExtremo={(n) => formatDelta(n, tipo, locale)}
      />
    );
  }
  const posMediana = escala ? posicionEnDominio(escala.mediana, [escala.min, escala.max]) : null;
  return (
    <div data-testid="leyenda-rampa">
      <Title>{title}</Title>
      <div
        className="relative mt-1 h-2 w-full rounded-full border border-border-strong"
        style={{ background: degradadoCss(pasos) }}
      >
        {posMediana !== null && (
          <span
            aria-hidden
            className="absolute -top-0.5 -bottom-1 w-px -translate-x-1/2 bg-fg"
            style={{ left: `${(posMediana * 100).toFixed(2)}%` }}
          />
        )}
      </div>
      {escala ? (
        <div className="mt-1 grid grid-cols-3 gap-x-1 text-2xs leading-tight">
          <Cifra
            rotulo={escala.porDebajo > 0 ? t("leyenda.menorQue") : t("leyenda.min")}
            valor={fmt(escala.min)}
            className="text-left"
          />
          <Cifra rotulo={t("leyenda.mediana")} valor={fmt(escala.mediana)} className="text-center" />
          <Cifra
            rotulo={escala.porEncima > 0 ? t("leyenda.mayorQue") : t("leyenda.max")}
            valor={fmt(escala.max)}
            className="text-right"
          />
        </div>
      ) : (
        <div className="mt-0.5 flex justify-between text-2xs text-fg-subtle">
          <span>{t("leyenda.min")}</span>
          <span>{t("leyenda.max")}</span>
        </div>
      )}
    </div>
  );
}

/**
 * La rampa divergente de un Δ (§4.2): morado ↔ naranja con el gris neutro en el centro, que es
 * el punto medio DECLARADO y se escribe («0 = sin cambio»). Debajo, los extremos de la escala
 * con su signo; si hay valores más allá, «◂ menor que» / «mayor que ▸», como la secuencial.
 */
function GradienteDivergente({
  title,
  pasos,
  escala,
  fmtCentro,
  fmtExtremo,
}: {
  title: string;
  pasos: readonly string[];
  escala: DominioDivergente | null;
  fmtCentro: (n: number) => string;
  /** Con signo: «−4,2 pp», «+4,2 pp». */
  fmtExtremo: (n: number) => string;
}) {
  const t = useT();
  const centro = escala?.centro ?? 0;
  const extremos = extremosDivergentes(escala, fmtExtremo, t);
  return (
    <div data-testid="leyenda-divergente">
      <Title>{title}</Title>
      <div
        className="relative mt-1 h-2 w-full rounded-full border border-border-strong"
        style={{ background: degradadoCss(pasos) }}
      >
        <span aria-hidden className="absolute -top-0.5 -bottom-1 left-1/2 w-px -translate-x-1/2 bg-fg" />
      </div>
      <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-end gap-x-1 text-2xs leading-tight">
        {extremos ? (
          <Cifra {...extremos.abajo} className="text-left" testId="leyenda-divergente-extremo" />
        ) : (
          <span />
        )}
        <span className="num text-center text-fg-muted">
          {t("leyenda.sinCambio", { centro: centro === 0 ? "0" : fmtCentro(centro) })}
        </span>
        {extremos ? (
          <Cifra {...extremos.arriba} className="text-right" testId="leyenda-divergente-extremo" />
        ) : (
          <span />
        )}
      </div>
    </div>
  );
}

/**
 * Los extremos de la rampa divergente, `centro ± semiancho`, con su signo. Sin escala (aún sin
 * valores) o con todo en el centro, ninguno: solo se escribe el centro. Con valores más allá de
 * un extremo, su «menor / mayor que»; el otro lleva un hueco para que las dos cifras queden a la
 * misma altura.
 */
function extremosDivergentes(escala: DominioDivergente | null, fmt: (n: number) => string, t: TFn) {
  if (!escala || !(escala.semiancho > 0)) return null;
  const fuera = escala.porDebajo > 0 || escala.porEncima > 0;
  const rotulo = (n: number, texto: string) => (fuera ? (n > 0 ? texto : "\u00a0") : null);
  return {
    abajo: { rotulo: rotulo(escala.porDebajo, t("leyenda.menorQue")), valor: fmt(escala.centro - escala.semiancho) },
    arriba: { rotulo: rotulo(escala.porEncima, t("leyenda.mayorQue")), valor: fmt(escala.centro + escala.semiancho) },
  };
}

/** Un extremo (o la mediana) de la escala: qué es, y su cifra debajo. Sin `rotulo`, solo la cifra. */
function Cifra({
  rotulo,
  valor,
  className,
  testId,
}: {
  rotulo: string | null;
  valor: string;
  className: string;
  testId?: string;
}) {
  return (
    <span className={`min-w-0 ${className}`} data-testid={testId}>
      {rotulo !== null && <span className="block truncate text-fg-subtle">{rotulo}</span>}
      <span className="num block truncate text-fg-muted">{valor}</span>
    </span>
  );
}

/** Muestra de un punto del mapa de asentamientos (disco, anillo o neutro). */
function PuntoSwatch({ relleno, borde, grueso = false }: { relleno: string; borde: string; grueso?: boolean }) {
  return (
    <span
      className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
      style={{ background: relleno, border: `${grueso ? 2 : 1}px solid ${borde}` }}
      aria-hidden
    />
  );
}

/** Muestra de una dependencia del mapa político: una metrópoli (Francia, con su color de
 *  atlas) y, pegada, una dependencia suya con el color de su familia, como los pinta
 *  `ElectionMap` en el tema vigente. */
function DependenciaSwatch({ tema }: { tema: TemaMapa }) {
  const metropoli = colorAtlasEnTema("FRA", tema) ?? "transparent";
  const dependencia = colorDependencia(metropoli, [], tema);
  return (
    <span className="mt-0.5 inline-flex h-3 w-6 shrink-0 overflow-hidden rounded-xs border border-border-strong" aria-hidden>
      <span className="h-full w-1/2" style={{ backgroundColor: metropoli }} />
      <span className="h-full w-1/2 border-l border-border-strong" style={{ backgroundColor: dependencia }} />
    </span>
  );
}
