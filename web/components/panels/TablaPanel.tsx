"use client";

// ─────────────────────────────────────────────────────────────────────────────
// TablaPanel — la forma `tabla`: N filas = SUJETOS × métricas elegidas.
//
// Un sujeto es aquello de lo que se cuenta un valor: las ubicaciones del ámbito
// (como siempre), pero también los grupos y fusiones del usuario y el total de lo
// visible, que hasta ahora solo enseñaba el Inspector. Los agregados van FIJADOS
// bajo la cabecera (no entran en la ordenación: son otra cosa que las filas).
//
// No cablea datos: consume `useAmbitoSlice` (filas resueltas, con `sujeto`),
// `useTerritoryInteraction` (hover/clic enrutados) y `useEdicionCampo` (doble clic →
// solver del escenario, la misma vía que el Inspector). Ordenar, filtrar y formatear
// son funciones puras de `lib/core/tabla.ts`. Las filas se virtualizan: a nivel
// municipio son 8.100 y el DOM no aguanta una por territorio.
// ─────────────────────────────────────────────────────────────────────────────

import { claveEfectiva } from "@/lib/core/claveIndicador";
import { etiquetaIndicador } from "@/lib/core/etiquetaIndicador";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { metricaDelDato, reqDe } from "@/lib/query/useDatoActivo";
import { esMetricaDeDato } from "@/lib/core/datoValor";
import { catalogo, medidaPorDefecto } from "@/lib/core/medida";
import { kindsAplicablesEn } from "@/lib/core/dominioActivo";
import { Map as MapIcon } from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useAppStore } from "@/lib/store";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import { useAmbitoSlice } from "@/lib/query/useSlice";
import { TerritoryDataContext } from "@/lib/query/useTerritoryData";
import { useLocale, useT, type TFn } from "@/lib/i18n/navegacion";
import { etiquetaUnidad } from "@/lib/i18n/catalogo";
import type { Locale } from "@/lib/i18n";
import { textoDeConflictos, useIndicadoresPintados } from "@/components/panels/pintadoDatos";
import { useEdicionCampo } from "@/lib/query/useEdicionCampo";
import { useTerritoryInteraction } from "@/lib/store/useTerritoryInteraction";
import { SkeletonRows } from "@/components/ui/Skeleton";
import { CeldaEditable, PuntoOrigen } from "@/components/ui/CeldaEditable";
import { Aviso } from "@/components/ui/Aviso";
import MetricPicker from "@/components/panels/MetricPicker";
import { bloqueadoLabel, describirProcedencia, esBloqueado, esDerivadoTerritorial } from "@/lib/core/procedencia";
import { etiquetaServidaDeNivel } from "@/lib/core/hierarchy";
import { motivoRepartoLabels } from "@/lib/core/repartoEdicion";
import { BadgeProcedencia, MarcasProcedencia } from "@/components/procedencia/BadgeProcedencia";
import { patronDe } from "@/lib/core/fuentes";
import { useFuentesNombradas } from "@/lib/query/useFuentesNombradas";
import { publicarOrdenTabla } from "@/lib/map/modoUbicaciones";
import { baseMetricsOf, exprLabel, exprTipo, isBaseMetric } from "@/lib/core/expr";
import type { MetricExpr } from "@/lib/core/expr";
import { codigoIndicador, claveCampo } from "@/lib/core/relaciones";
import {
  claveOperando, formatearNumero, hojasDato, nombreFormula, nombreOperando,
  type Formula, type TrazaFormula as Traza,
} from "@/lib/core/formula";
import { useTrazaFormula } from "@/lib/query/useTrazaFormula";
import { esSujetoAgregado, etiquetaSujeto, miembrosDeSujeto, resolverSujeto, type Sujeto } from "@/lib/core/sujeto";
import {
  alternarSort,
  filasACsv,
  filtrarFilas,
  fmtCelda,
  maxAbsColumna,
  ordenarFilas,
  repartirSujetos,
  type Sort,
} from "@/lib/core/tabla";
import type { FilaAmbito } from "@/lib/core/projection";
import { exportCSV } from "@/components/charts/export";
import { filasCsvDeFronteras } from "@/lib/dominios/historico/atribucionFronteras";
import { useFronterasHist } from "@/lib/query/useFronterasHist";
import { EditorValores, celdaDe, claveDeRanura, conValores, type Fila } from "@/lib/core/fila";

const ALTO_FILA = 28;
/** «+ columna» y las acciones de columna de los dominios. */
const BOTON_COLUMNA =
  "self-start text-2xs rounded border border-dashed border-border px-1.5 py-0.5 text-fg-subtle hover:bg-surface-2 disabled:opacity-40 disabled:cursor-not-allowed";
// Anchos mínimos (rem) de las columnas: la de posición, la del nombre y cada métrica.
// La rejilla nunca se estrecha por debajo de su suma: si no cabe, se desplaza en
// horizontal (con la posición y el nombre fijos a la izquierda).
const ANCHO_POSICION = 2.75;
const ANCHO_NOMBRE = 11;
const ANCHO_METRICA = 7;
const SIN_ITEMS: readonly Fila[] = [];
const SIN_COLUMNAS: readonly MetricExpr[] = [];

/** Aviso de una edición que no pudo hacerse (conflicto del solver o rechazo del reparto). */
type Aviso = { texto: string };

/**
 * Intro o Espacio sobre el propio elemento (no sobre un botón o un campo de dentro, que
 * tienen el suyo) hace lo mismo que el clic: filas y cabeceras de la tabla son `div`.
 */
function alTeclear(accion: () => void) {
  return (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    accion();
  };
}

export default function TablaPanel() {
  // El virtualizador devuelve funciones que el React Compiler no puede memoizar sin
  // dejar la UI rancia: este componente queda fuera del compilador.
  "use no memo";
  const t = useT();
  const locale = useLocale();
  const { hoverTerritory, selectTerritory } = useTerritoryInteraction();
  const nivel = useAppStore((s) => s.nivel);
  // El nombre de los niveles en el texto de la procedencia: el que sirve la jerarquía (C9c).
  const hierarchy = useAppStore((s) => s.hierarchy);
  const etiquetaPlural = (n: string) => (hierarchy ? etiquetaServidaDeNivel(hierarchy, n, "plur") : null);
  const selectedCodigo = useAppStore((s) => s.selectedCodigo);
  const setInspectorFocoGrupo = useAppStore((s) => s.setInspectorFocoGrupo);

  // Las columnas son DOS listas seguidas:
  //  1. La SELECCIÓN DE DATOS ACTIVOS (`lib/core/seleccionDatos.ts`), del store: una
  //     columna por dato elegido, con su recorte. Es la misma lista que la sección
  //     «Dato» del gestor; elegir un indicador en una de estas columnas lo pone en el
  //     mapa, y quitarla lo saca de la selección.
  //  2. Columnas LOCALES de la tabla (lo electoral: participación, ganador, bloques…).
  //     Siguen al dominio que se mira mientras el usuario no las toca (`null` = sin tocar):
  //     las de partida que registra (`TablaDominio.columnasPartida`: con una elección,
  //     participación y censo); mirando un indicador, ninguna (ya está el dato), y sin dato
  //     tampoco: la tabla lista las ubicaciones y ofrece añadir columnas. Una local a la que
  //     se le elige un indicador pasa a la selección.
  const dominioActivo = useDominioActivo()?.id ?? null;
  const tablaDominio = INTERFAZ.tabla(dominioActivo);
  // Lo que ofrecen sus selectores: las medidas de la Tabla que se leen mirando lo que se mira
  // (las del núcleo y las del dominio activo; `kindsAplicablesEn`).
  const kindsTabla = kindsAplicablesEn("tabla", dominioActivo);
  const dato = useAppStore((s) => s.dato);
  const datosSeleccion = useAppStore((s) => s.datosSeleccion);
  const datoEnMapa = useAppStore((s) => s.datoEnMapa);
  const anadirDatoSeleccion = useAppStore((s) => s.anadirDatoSeleccion);
  const mostrarDatoSeleccion = useAppStore((s) => s.mostrarDatoSeleccion);
  const elegirDatoSeleccion = useAppStore((s) => s.elegirDatoSeleccion);
  const quitarDatoSeleccion = useAppStore((s) => s.quitarDatoSeleccion);
  const setDato = useAppStore((s) => s.setDato);
  // Con su expresión: la columna lee el valor por la misma clave que el mapa.
  const datoMetrica = useMemo(
    () => metricaDelDato({ metrica: dato.metrica, dimensiones: dato.dimensiones }),
    [dato.metrica, dato.dimensiones],
  );
  // La del mapa, como la pide el mapa (`useAmbitoSlice` le aplica el recorte del
  // gestor); las demás, con el suyo (variante, expresión, fuente) y sin periodo: el
  // tiempo es el de la cinta, común a todas.
  const columnasSeleccion = useMemo<MetricExpr[]>(
    () =>
      datosSeleccion.flatMap((d, i): MetricExpr[] => {
        if (i === datoEnMapa) return datoMetrica ? [datoMetrica as MetricExpr] : [];
        const m = d.metrica;
        if (!m) return [];
        if (m.kind !== "indicador") return [m];
        const recorte = reqDe(d, m.codigo);
        delete recorte.periodo;
        return [{ ...m, ...recorte }];
      }),
    [datosSeleccion, datoEnMapa, datoMetrica],
  );
  const nSel = columnasSeleccion.length;
  // Las de partida las da el dominio con las filas de la vista (una elección de fuera, sin
  // participación, abre con votos y escaños por partido). Del resultado compartido del
  // Workbench (el contexto): fuera de él no hay vista que mirar, y pedirla aquí calcularía
  // otra vez todo el pipeline.
  const itemsVista = useContext(TerritoryDataContext)?.itemsBase ?? SIN_ITEMS;
  // Aparte del filtro: mirando una elección que publica participación son siempre la misma
  // lista, y así cambiar las filas no rehace las columnas.
  const partida = useMemo(
    () => tablaDominio?.columnasPartida({ vista: "tabla", nivel, filas: itemsVista }) ?? SIN_COLUMNAS,
    [tablaDominio, nivel, itemsVista],
  );
  const localesDefecto = useMemo<MetricExpr[]>(() => {
    // Sin repetir lo que ya trae la selección (la participación elegida como dato).
    const ya = new Set(columnasSeleccion.map((m) => JSON.stringify(m)));
    return partida.filter((m) => !ya.has(JSON.stringify(m)));
  }, [partida, columnasSeleccion]);
  const [columnasUsuario, setColumnasUsuario] = useState<MetricExpr[] | null>(null);
  const locales = columnasUsuario ?? localesDefecto;
  // Sin dato puede no haber ninguna: «Añadir columna» sigue ahí para elegir.
  const metricas = useMemo<MetricExpr[]>(() => [...columnasSeleccion, ...locales], [columnasSeleccion, locales]);
  const setLocales = (actualiza: (cols: MetricExpr[]) => MetricExpr[]) =>
    setColumnasUsuario((cols) => actualiza(cols ?? localesDefecto));
  const [sort, setSort] = useState<Sort>(null);
  const [filtro, setFiltro] = useState("");
  const [conSujetos, setConSujetos] = useState(true);
  const [aviso, setAviso] = useState<Aviso | null>(null);

  const { rows: filasSlice, filasSujetos, items, itemsBase, itemsGrupos, ctxSujetos, registry, periodoByCodigo, fuenteResueltaByCodigo, loading } =
    useAmbitoSlice(metricas, { conSujetos });
  // Cada unidad se llama como llega, ya en el idioma de la página (el servidor la nombra con su
  // geometría, fase 3, C4): se busca y se ordena por el nombre que se ve, y es el del CSV.
  const rows = filasSlice;
  // Columnas FÓRMULA (tarea 10): el catálogo para elegirlas y la traza de cada celda
  // visible (la rejilla está virtualizada: solo se traza lo que se pinta).
  const formulas = useAppStore((s) => s.formulas);
  const trazar = useTrazaFormula(periodoByCodigo, fuenteResueltaByCodigo);
  const edicion = useEdicionCampo();

  // Varias fuentes para el dato activo: la columna del dato lleva un ⓘ por fuente y
  // las celdas que no vienen de la primaria, una marca discreta con su trama.
  const fuentesNombradas = useFuentesNombradas();
  const claveActiva = datoMetrica?.kind === "indicador" ? claveEfectiva(datoMetrica.codigo, datoMetrica.dimensiones) : null;
  const itemPorCodigo = useMemo(() => new Map(items.map((it) => [it.clave, it])), [items]);
  const esColActiva = (m: MetricExpr) =>
    fuentesNombradas.length > 1 &&
    isBaseMetric(m) &&
    m.kind === "indicador" &&
    claveEfectiva(m.codigo, m.dimensiones) === claveActiva;
  /** La fuente NO primaria de una celda del dato activo (`null` = primaria o una sola). */
  const fuenteDeCelda = (codigo: string, m: MetricExpr) => {
    if (!claveActiva || !esColActiva(m)) return null;
    const item = itemPorCodigo.get(codigo);
    const id = item ? celdaDe(item, claveDeRanura(claveActiva))?.fuente : undefined;
    const pos = fuentesNombradas.findIndex((f) => f.id === id);
    return pos > 0 ? { nombre: fuentesNombradas[pos].nombre, patron: patronDe(pos) } : null;
  };

  const tipos = useMemo(() => metricas.map((m) => exprTipo(m, registry)), [metricas, registry]);

  // Nombre de columna: para un indicador, el del catálogo con su expresión («PIB»,
  // «PIB per cápita»: dos columnas del mismo `pib` no pueden llamarse igual); la
  // etiqueta de la expresión para todo lo demás.
  const { indicadores } = useIndicadoresPintados();
  const etiquetaCol = (m: MetricExpr) => {
    if (m.kind === "formula") return nombreFormula(m.formula, indicadores, locale);
    if (m.kind === "indicador") {
      const ind = indicadores.find((i) => i.codigo === m.codigo);
      if (ind) return etiquetaIndicador(ind, m.dimensiones, locale);
    }
    return exprLabel(m, registry, locale);
  };

  // Ordenada por un valor, los grupos bajan de la cabecera y se colocan donde su
  // valor los pone, entre las ubicaciones; por nombre o sin ordenar, siguen fijados.
  // El filtro no les afecta (como cuando están fijados): un grupo siempre se ve.
  const { fijadas, intercaladas } = useMemo(() => repartirSujetos(filasSujetos, sort), [filasSujetos, sort]);
  const filasVisibles = useMemo(
    () => ordenarFilas([...filtrarFilas(rows, filtro), ...intercaladas], sort, locale),
    [rows, filtro, sort, intercaladas, locale],
  );
  const sortColMaxAbs = useMemo(
    () => (sort && sort.col !== "nombre" ? maxAbsColumna(rows, sort.col) : 0),
    [rows, sort],
  );
  // El modo «Ubicaciones» del mapa recorre con Tab este mismo orden, y lo dice («3 de 52
  // en el orden actual», §9.3): las ubicaciones ordenadas como aquí, sin el filtro (que
  // esconde filas, no las ordena). Al cerrarse la Tabla vuelve a su orden sin ordenar.
  const ordenUbicaciones = useMemo(() => ordenarFilas(rows, sort, locale).map((r) => r.clave), [rows, sort, locale]);
  // El ranking: la posición de cada ubicación en ese mismo orden. Sin el filtro, para que
  // filtrar no renumere (Madrid sigue siendo la 3.ª aunque sea la única que se ve); los
  // grupos y el total no llevan número, no compiten con las ubicaciones.
  const posicion = useMemo(() => new Map(ordenUbicaciones.map((c, i) => [c, i + 1])), [ordenUbicaciones]);
  const posicionDe = (r: FilaAmbito) =>
    !r.sujeto || r.sujeto.tipo === "ubicacion" ? (posicion.get(r.clave) ?? null) : null;
  useEffect(() => {
    publicarOrdenTabla(ordenUbicaciones);
    return () => publicarOrdenTabla(null);
  }, [ordenUbicaciones]);

  // El orden apunta a la columna por ÍNDICE: al quitar una hay que correrlo, o la
  // tabla pasa a ordenarse por la columna de al lado.
  const correrSort = (i: number) =>
    setSort((s) =>
      !s || s.col === "nombre" ? s : s.col === i ? null : s.col > i ? { ...s, col: s.col - 1 } : s,
    );
  const setColumna = (i: number, m: MetricExpr) => {
    if (i < nSel) {
      // Columna de la selección. Otro indicador (o el mismo con otra expresión o
      // variante) la cambia Y la pone en el mapa; una métrica que no es un dato
      // (ganador, bloques…) la saca de la selección y se queda como local.
      if (isBaseMetric(m) && m.kind === "indicador") {
        if (!m.codigo) return;
        elegirDatoSeleccion(i, {
          metrica: { kind: "indicador", codigo: m.codigo },
          variante: m.variante ?? null,
          dimensiones: m.dimensiones ?? null,
        });
      } else if (isBaseMetric(m) && esMetricaDeDato(m)) {
        elegirDatoSeleccion(i, { metrica: m });
      } else {
        // Cambia de sitio (pasa a la primera local): el orden por índice ya no vale.
        setSort(null);
        quitarDatoSeleccion(i);
        setLocales((cols) => [m, ...cols]);
      }
      return;
    }
    const j = i - nSel;
    // Una fórmula elegida en una local pasa a la selección, como un indicador.
    if (m.kind === "formula") {
      setLocales((cols) => cols.filter((_, k) => k !== j));
      correrSort(i);
      anadirDatoSeleccion(m);
      return;
    }
    // Una local a la que se le elige un indicador pasa a ser un dato elegido, y el
    // mapa lo pinta. Con el código aún vacío («indicador…») sigue siendo local.
    if (isBaseMetric(m) && m.kind === "indicador" && m.codigo) {
      setLocales((cols) => cols.filter((_, k) => k !== j));
      correrSort(i);
      anadirDatoSeleccion({ kind: "indicador", codigo: m.codigo });
      const d = { variante: m.variante ?? null, dimensiones: m.dimensiones ?? null };
      if (d.variante || d.dimensiones) setDato(d);
      return;
    }
    setLocales((cols) => cols.map((c, k) => (k === j ? m : c)));
  };
  // Una columna local con la primera medida que se ofrece (con una elección, participación;
  // si no, «Indicador…»): elegirle un indicador la convierte en un dato elegido.
  const columnaNueva = medidaPorDefecto(kindsTabla);
  const addColumna = () => {
    if (columnaNueva) setLocales((cols) => [...cols, columnaNueva]);
  };
  // Las acciones de columna que registra el dominio que se mira (el electoral, «+ bloques»).
  const anadirColumnas = (nuevas: readonly MetricExpr[]) => setLocales((cols) => [...cols, ...nuevas]);
  const removeColumna = (i: number) => {
    if (metricas.length <= 1) return; // mantener al menos una columna
    correrSort(i);
    if (i < nSel) quitarDatoSeleccion(i);
    else setLocales((cols) => cols.filter((_, k) => k !== i - nSel));
  };

  const arrow = (col: number | "nombre") => (sort && sort.col === col ? (sort.dir === "asc" ? " ▲" : " ▼") : "");

  // El CSV sale de LO QUE SE VE: las columnas elegidas, los sujetos fijados y las filas
  // filtradas y ordenadas, con valores crudos. Con una fuente histórica, esos nombres son suyos,
  // y su licencia obliga a que el fichero lo diga.
  const { creditos: creditosFronteras } = useFronterasHist();
  const onCSV = () => {
    const todas = [...fijadas, ...filasVisibles];
    const { header, rows: filas } = filasACsv(metricas.map(etiquetaCol), todas, locale);
    exportCSV(
      "tabla.csv",
      ["#", ...header],
      [...filasCsvDeFronteras(creditosFronteras, locale), ...filas.map((f, k) => [posicionDe(todas[k]) ?? "", ...f])],
    );
  };

  // ── Edición ────────────────────────────────────────────────────────────────
  const periodoDeCol = (m: MetricExpr): string | null => {
    const campo = isBaseMetric(m) ? claveCampo(m) : null;
    const cod = campo ? codigoIndicador(campo) : null;
    return cod ? (periodoByCodigo.get(cod) ?? null) : null;
  };

  // El agregado de un grupo o del total no vive en `items`: se recompone a partir de
  // la propia fila (los valores que se VEN), para que el «valor actual» del reparto
  // sea exactamente el que la celda enseñaba. Es una fila neutra: identidad y esos valores.
  const itemDeFilaAgregada = (sujeto: Sujeto, r: FilaAmbito): Fila => {
    const valores = new EditorValores(undefined);
    metricas.forEach((m, i) => {
      const cod = isBaseMetric(m) ? codigoIndicador(claveCampo(m) ?? "") : null;
      const v = r.valores[i];
      if (cod && typeof v === "number") valores.cambiar(claveDeRanura(cod), { v });
    });
    const { nombre } = etiquetaSujeto(sujeto, ctxSujetos, itemsBase, locale);
    const fila: Fila = { id: -1, clave: r.clave, nombre };
    return conValores(fila, valores.valores());
  };

  const onEditar = (r: FilaAmbito, i: number, valor: number) => {
    const m = metricas[i];
    const sujeto = r.sujeto ?? { tipo: "ubicacion", codigo: r.clave };
    if (!isBaseMetric(m)) return;
    // El item del sujeto tal como se ve: una ubicación o fusión tiene su fila en
    // `items`; un grupo o el total se recomponen desde la fila.
    const item =
      sujeto.tipo === "ubicacion" || sujeto.tipo === "fusion"
        ? (items.find((it) => it.clave === r.clave) ?? null)
        : itemDeFilaAgregada(sujeto, r);
    const res = edicion.editar({
      sujeto, metrica: m, valor, periodo: periodoDeCol(m), item, itemsBase, ctx: ctxSujetos,
    });
    if (res.motivo) setAviso({ texto: t("panelesDatos.comun.noSeEdito", { motivo: motivoRepartoLabels(locale)[res.motivo] }) });
    else if (res.conflictos.length > 0) setAviso({ texto: textoDeConflictos(res.conflictos, t, locale) });
    else setAviso(null);
  };

  // El item de una fila tal como se ve: una ubicación o fusión está en `items`; un
  // grupo o el total se resuelven con la misma función que compone su fila.
  const trazaDeFila = (r: FilaAmbito, sujeto: Sujeto, f: Formula): Traza | null => {
    const it =
      sujeto.tipo === "ubicacion" || sujeto.tipo === "fusion"
        ? itemPorCodigo.get(r.clave)
        : sujeto.tipo === "mundo"
          ? null
          // Un grupo, con sus miembros de otro nivel (los de su fila, D6b).
          : resolverSujeto(sujeto, sujeto.tipo === "grupo" ? itemsGrupos : itemsBase, ctxSujetos);
    return it ? trazar(it, f) : null;
  };

  const codigosMiembros = (sujeto: Sujeto): string[] =>
    miembrosDeSujeto(sujeto, itemsBase, ctxSujetos).map((m) => m.codigo);

  // ── Virtualización ─────────────────────────────────────────────────────────
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizador = useVirtualizer({
    count: filasVisibles.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ALTO_FILA,
    overscan: 20,
  });

  // La fila seleccionada en el mapa se trae a la vista (solo scroll: sin estado).
  useEffect(() => {
    if (!selectedCodigo) return;
    const idx = filasVisibles.findIndex((r) => r.clave === selectedCodigo);
    if (idx >= 0) virtualizador.scrollToIndex(idx, { align: "auto" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCodigo]);

  // `repeat(0, …)` no es CSS válido y tiraría la plantilla entera: sin columnas de dato, nada.
  const columnas =
    `${ANCHO_POSICION}rem minmax(${ANCHO_NOMBRE}rem, 1.6fr)` +
    (metricas.length > 0 ? ` repeat(${metricas.length}, minmax(${ANCHO_METRICA}rem, 1fr))` : "");
  const anchoMinimo = `${ANCHO_POSICION + ANCHO_NOMBRE + ANCHO_METRICA * metricas.length}rem`;

  // ── Una fila ───────────────────────────────────────────────────────────────
  const renderFila = (r: FilaAmbito, opts: { fijada: boolean; style?: React.CSSProperties }) => {
    const sujeto = r.sujeto ?? { tipo: "ubicacion" as const, codigo: r.clave };
    const esUbicacion = sujeto.tipo === "ubicacion";
    const esAgregado = esSujetoAgregado(sujeto);
    const seleccionada = esUbicacion && selectedCodigo === r.clave;
    const etiqueta = etiquetaSujeto(sujeto, ctxSujetos, undefined, locale);
    // «Mundo» es una fila fija, no un dato: su fila trae el nombre en español.
    const nombreFila = sujeto.tipo === "mundo" ? etiqueta.nombre : r.nombre;
    const chip = esUbicacion ? r.color : etiqueta.color;
    const miembros = esAgregado ? codigosMiembros(sujeto) : undefined;
    // Un grupo se ve como agregado también cuando va intercalado entre ubicaciones.
    const destacada = opts.fijada || sujeto.tipo === "grupo";
    const alPulsar = esUbicacion
      ? () => selectTerritory(r.clave)
      : sujeto.tipo === "grupo"
        ? () => setInspectorFocoGrupo(sujeto.id)
        : undefined;
    // Las dos primeras celdas van fijas a la izquierda al desplazarse en horizontal: con
    // fondo opaco (lo de debajo no se transparenta) y encima el mismo tinte que la fila.
    const tinte = seleccionada
      ? "bg-accent/10"
      : destacada
        ? "bg-surface-2/60"
        : "group-hover:bg-surface-2";
    const capaTinte = <span aria-hidden className={`pointer-events-none absolute inset-0 ${tinte}`} />;
    const pos = posicionDe(r);
    return (
      <div
        key={r.clave}
        role="row"
        // Una fila que se pulsa también se alcanza con el tabulador y se activa con
        // Intro o Espacio: sin esto la tabla solo servía con ratón.
        tabIndex={alPulsar ? 0 : undefined}
        onKeyDown={alPulsar ? alTeclear(alPulsar) : undefined}
        data-sujeto={sujeto.tipo}
        style={{ ...opts.style, gridTemplateColumns: columnas }}
        className={`group grid items-center border-b border-border/60 text-xs ${
          destacada ? "bg-surface-2/60 font-medium" : "hover:bg-surface-2 cursor-pointer"
        } ${seleccionada ? "bg-accent/10 ring-1 ring-inset ring-accent/40" : ""}`}
        onMouseEnter={esUbicacion ? () => hoverTerritory(r.clave) : undefined}
        onMouseLeave={esUbicacion ? () => hoverTerritory(null) : undefined}
        onClick={alPulsar}
      >
        <div role="cell" className="sticky left-0 z-[1] self-stretch flex items-center justify-end bg-surface-1 px-2 py-1 num text-fg-subtle">
          {capaTinte}
          <span className="relative">{pos ?? ""}</span>
        </div>
        <div
          role="cell"
          className="sticky z-[1] self-stretch flex items-center min-w-0 bg-surface-1 px-2 py-1 border-r border-border/60"
          style={{ left: `${ANCHO_POSICION}rem` }}
        >
          {capaTinte}
          <span className="relative flex min-w-0 items-center gap-1.5">
            {chip && <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: chip }} />}
            <span className="truncate text-fg">{nombreFila}</span>
            {esAgregado && <MarcasProcedencia agregado />}
          </span>
        </div>
        {r.valores.map((v, i) => {
          const m = metricas[i];
          const isSortCol = sort && sort.col === i;
          const databar =
            isSortCol && typeof v === "number" && sortColMaxAbs > 0 ? (Math.abs(v) / sortColMaxAbs) * 100 : 0;
          const proc = r.procedencias?.[i];
          // Una medida categórica (fase 6, H5): su etiqueta con una muestra de su color.
          const categoria = r.categorias?.[i] ?? null;
          // Reconstruido o repartido (143): mismo «≈»; el texto lo pone la procedencia.
          const reconstruido = esDerivadoTerritorial(proc);
          const periodo = periodoDeCol(m);
          const bloqueo =
            typeof v === "string"
              ? t("panelesDatos.tabla.bloqueoTexto")
              : isBaseMetric(m)
                ? edicion.bloqueoDe(sujeto, m, proc)
                : t("panelesDatos.tabla.bloqueoExpresion");
          const origen = isBaseMetric(m) ? edicion.origenDe(sujeto, m, periodo, miembros) : "real";
          const deFuente = esUbicacion ? fuenteDeCelda(r.clave, m) : null;
          // Una fórmula: su traza («a / b = r» y la fuente de cada operando) en el
          // título de la celda, calculada solo para las filas que se pintan.
          const traza = m.kind === "formula" ? trazaDeFila(r, sujeto, m.formula) : null;
          const contenido = esBloqueado(proc) ? (
            <span className="italic text-fg-subtle">{bloqueadoLabel(locale)}</span>
          ) : traza?.bloqueada ? (
            <span className="italic text-fg-subtle">{bloqueadoLabel(locale)}</span>
          ) : categoria ? (
            <span className="inline-flex items-center gap-1" data-testid="celda-categoria">
              <span
                aria-hidden
                className="inline-block h-2.5 w-2.5 rounded-xs border border-border-strong shrink-0"
                style={{ background: categoria.color }}
              />
              {categoria.etiqueta}
            </span>
          ) : m.kind === "formula" && typeof v === "number" && tipos[i] !== "porcentaje" ? (
            formatearNumero(v, locale)
          ) : (
            fmtCelda(tipos[i], v, locale)
          );
          return (
            <div
              key={i}
              role="cell"
              className="relative px-2 py-1 text-right num whitespace-nowrap text-fg"
              title={traza ? textoTraza(traza, t, locale) : describirProcedencia(proc, locale, etiquetaPlural)}
              onClick={(e) => e.stopPropagation()}
            >
              {databar > 0 && (
                <span aria-hidden className="absolute inset-y-0.5 right-0 rounded-xs bg-accent/15" style={{ width: `${databar}%` }} />
              )}
              <span className={`relative inline-flex items-center gap-1 ${reconstruido ? "italic text-fg-muted" : ""}`}>
                <PuntoOrigen origen={origen} />
                {/* Sin ficha por celda (la lleva la cabecera): la trama de la fuente que no es
                    la primaria, el «≈» de lo derivado y el candado de lo bloqueado. */}
                <MarcasProcedencia procedencia={proc} fuente={deFuente} bloqueado={!!traza?.bloqueada} />
                {typeof v === "string" || (v === null && bloqueo) ? (
                  <span>{contenido}</span>
                ) : (
                  <CeldaEditable
                    valor={typeof v === "number" ? v : null}
                    onCommit={(nv) => onEditar(r, i, nv)}
                    campo={t("panelesDatos.tabla.campoDeFila", { columna: etiquetaCol(m), nombre: nombreFila })}
                    disparo="dblclick"
                    bloqueado={bloqueo}
                    porcentaje={tipos[i] === "porcentaje"}
                  >
                    {contenido}
                  </CeldaEditable>
                )}
              </span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full overflow-hidden text-sm">
      {/* Selector de columnas (métricas) */}
      <div className="shrink-0 p-3 flex flex-col gap-1.5 border-b border-border">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-semibold text-fg-subtle uppercase tracking-wide">{t("panelesDatos.tabla.titulo")}</span>
          {loading && <span className="text-2xs text-accent">{t("panelesDatos.comun.cargando")}</span>}
        </div>
        <div className="flex flex-col gap-1">
          {metricas.map((m, i) => (
            <div key={i} className={`flex items-center gap-1 ${i === datoEnMapa ? "rounded bg-accent/10" : ""}`}>
              <MetricPicker metric={m} onChange={(nm) => setColumna(i, nm)} kinds={kindsTabla} formulas={formulas} axisLabel={`#${i + 1}`} agruparPorDominio />
              {i < nSel && (
                // Las columnas de la selección: cuál pinta el mapa, y pulsar para
                // llevar otra al mapa sin volver a elegirla.
                <button
                  type="button"
                  onClick={() => mostrarDatoSeleccion(i)}
                  aria-pressed={i === datoEnMapa}
                  title={i === datoEnMapa ? t("panelesDatos.tabla.esDatoMapa") : t("panelesDatos.tabla.pintarMapa")}
                  className={`shrink-0 px-0.5 leading-none ${i === datoEnMapa ? "text-accent" : "text-fg-subtle hover:text-fg"}`}
                >
                  <MapIcon className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                onClick={() => removeColumna(i)}
                disabled={metricas.length <= 1}
                title={i < nSel ? t("panelesDatos.tabla.quitarSeleccion") : t("panelesDatos.tabla.quitarColumna")}
                className="shrink-0 text-fg-subtle hover:text-danger disabled:opacity-30 disabled:cursor-not-allowed text-xs px-1 leading-none"
              >
                ×
              </button>
            </div>
          ))}
          <div className="flex items-center gap-1 flex-wrap">
            <button onClick={addColumna} disabled={!columnaNueva} className={BOTON_COLUMNA}>
              {t("panelesDatos.tabla.anadirColumna")}
            </button>
            {tablaDominio?.acciones?.map((a) => (
              <a.Componente key={a.id} anadir={anadirColumnas} className={BOTON_COLUMNA} />
            ))}
            <span className="flex-1" />
            <input
              type="search"
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              placeholder={t("panelesDatos.tabla.filtrar")}
              aria-label={t("panelesDatos.tabla.filtrarAria")}
              className="h-6 w-32 rounded border border-border bg-surface-2 px-1.5 text-2xs text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            />
            <label className="flex items-center gap-1 text-2xs text-fg-subtle cursor-pointer" title={t("panelesDatos.tabla.gruposTitulo")}>
              <input type="checkbox" checked={conSujetos} onChange={(e) => setConSujetos(e.target.checked)} />
              {t("panelesDatos.tabla.grupos")}
            </label>
            <button
              onClick={onCSV}
              title={t("panelesDatos.tabla.csvTitulo")}
              className="text-2xs rounded border border-border px-1.5 py-0.5 text-fg-subtle hover:bg-surface-2"
            >
              {t("panelesDatos.comun.csv")}
            </button>
          </div>
        </div>
        <p className="text-2xs text-fg-subtle">{t("panelesDatos.tabla.ayudaEditar")}</p>
      </div>

      {aviso && (
        <div className="shrink-0 px-3 py-1.5 text-2xs border-b border-border flex items-start justify-between gap-2">
          <Aviso tono="warning" compacto>{aviso.texto}</Aviso>
          <button onClick={() => setAviso(null)} aria-label={t("panelesDatos.comun.descartarAviso")} className="shrink-0 leading-none px-1 text-fg-muted hover:text-fg">×</button>
        </div>
      )}

      {/* Rejilla */}
      <div ref={scrollRef} className="flex-1 overflow-auto">
        {rows.length === 0 ? (
          loading ? (
            <SkeletonRows rows={8} />
          ) : (
            <div className="grid place-items-center h-full text-fg-subtle text-xs text-center px-4">{t("panelesDatos.tabla.sinTerritorios")}</div>
          )
        ) : (
          <div role="table" className="w-full text-xs" style={{ minWidth: anchoMinimo }}>
            <div role="rowgroup" className="sticky top-0 z-10 bg-surface-1">
              <div role="row" className="grid text-left text-fg-subtle border-b border-border" style={{ gridTemplateColumns: columnas }}>
                <div
                  role="columnheader"
                  title={t("panelesDatos.tabla.posicionTitulo")}
                  className="sticky left-0 z-[1] bg-surface-1 px-2 py-1.5 text-right font-medium"
                >
                  #
                </div>
                <div
                  role="columnheader"
                  tabIndex={0}
                  aria-sort={sort && sort.col === "nombre" ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                  className="sticky z-[1] bg-surface-1 px-2 py-1.5 font-medium cursor-pointer hover:text-fg border-r border-border/60"
                  style={{ left: `${ANCHO_POSICION}rem` }}
                  onClick={() => setSort((s) => alternarSort(s, "nombre"))}
                  onKeyDown={alTeclear(() => setSort((s) => alternarSort(s, "nombre")))}
                >
                  {t("panelesDatos.tabla.territorio")}{arrow("nombre")}
                </div>
                {metricas.map((m, i) => {
                  // La fuente se declara por COLUMNA, no por celda: una tabla tiene
                  // miles de celdas y un ⓘ en cada una sería ruido.
                  const bases = baseMetricsOf(m, registry);
                  const inds = bases.filter((b) => b.kind === "indicador");
                  // Las de un dominio (con una elección, de dónde salen sus cifras) las pone él.
                  const procedenciasDominio = [
                    ...new Set(bases.flatMap((b) => catalogo().medida(b.kind)?.dominio ?? [])),
                  ].flatMap((d) => {
                    const Procedencia = INTERFAZ.tabla(d)?.ProcedenciaColumna;
                    return Procedencia ? [{ d, Procedencia }] : [];
                  });
                  // Una columna de la selección de datos: su NOMBRE la pinta en el mapa y
                  // el orden pasa a la flecha. Las demás ordenan con toda la cabecera.
                  const esDato = i < nSel;
                  const ordenar = () => setSort((s) => alternarSort(s, i));
                  return (
                    <div
                      key={i}
                      role="columnheader"
                      aria-sort={sort && sort.col === i ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                      // En fila y alineada a la derecha: si no cabe, se trunca el nombre (su
                      // título lo dice entero) y los ⓘ se quedan a la vista, sin desbordar.
                      className={`flex min-w-0 items-center justify-end gap-0.5 px-2 py-1.5 font-medium whitespace-nowrap ${esDato ? "" : "cursor-pointer hover:text-fg"} ${sort && sort.col === i ? "text-fg" : ""} ${i === datoEnMapa ? "text-accent" : ""}`}
                      onClick={esDato ? undefined : ordenar}
                      // Las de la selección ya llevan sus dos botones dentro.
                      tabIndex={esDato ? undefined : 0}
                      onKeyDown={esDato ? undefined : alTeclear(ordenar)}
                      title={esDato ? undefined : etiquetaCol(m)}
                    >
                      {esDato ? (
                        <>
                          <button
                            type="button"
                            onClick={() => mostrarDatoSeleccion(i)}
                            aria-pressed={i === datoEnMapa}
                            title={
                              i === datoEnMapa
                                ? t("panelesDatos.tabla.columnaEnMapa", { columna: etiquetaCol(m) })
                                : t("panelesDatos.tabla.pintarColumna", { columna: etiquetaCol(m) })
                            }
                            className="min-w-0 truncate font-medium hover:text-fg hover:underline"
                          >
                            {etiquetaCol(m)}
                          </button>
                          <button
                            type="button"
                            onClick={ordenar}
                            title={t("panelesDatos.tabla.ordenarPor", { columna: etiquetaCol(m) })}
                            aria-label={t("panelesDatos.tabla.ordenarPor", { columna: etiquetaCol(m) })}
                            className="shrink-0 px-0.5 hover:text-fg"
                          >
                            {arrow(i).trim() || "↕"}
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="min-w-0 truncate">{etiquetaCol(m)}</span>
                          {arrow(i) && <span className="shrink-0">{arrow(i)}</span>}
                        </>
                      )}
                      {/* `BadgeProcedencia` de cabecera: un ⓘ por fuente (con su trama, la
                          misma de las celdas y la leyenda), por operando o por elección. */}
                      {esColActiva(m)
                        ? fuentesNombradas.map((f, pos) => {
                            const etiqueta = `${etiquetaCol(m)} · ${f.nombre}`;
                            return (
                              <BadgeProcedencia
                                key={f.id}
                                variante="cabecera"
                                className="shrink-0"
                                etiqueta={etiqueta}
                                fuente={f.nombre}
                                trama={patronDe(pos)}
                                ficha={{
                                  tipo: "serie",
                                  serie: {
                                    indicador: claveActiva!,
                                    nivel,
                                    etiqueta,
                                    variante: inds[0]?.variante,
                                    periodo: inds[0]?.periodo ?? periodoByCodigo.get(claveActiva!) ?? null,
                                    fuente: f.fuente.sourceId ?? null,
                                    dataset: f.fuente.sourceId ? null : f.fuente.dataset,
                                  },
                                }}
                              />
                            );
                          })
                        : m.kind === "formula"
                        ? // Un ⓘ por OPERANDO: la fuente, la licencia y la cita de cada uno.
                          hojasDato(m.formula.raiz).map((op) => {
                            const etiqueta = `${etiquetaCol(m)} · ${nombreOperando(op, indicadores, locale)}`;
                            return (
                              <BadgeProcedencia
                                key={claveOperando(op)}
                                variante="cabecera"
                                className="shrink-0"
                                etiqueta={etiqueta}
                                ficha={{
                                  tipo: "serie",
                                  serie: {
                                    indicador: claveEfectiva(op.codigo, op.dimensiones),
                                    nivel,
                                    etiqueta,
                                    variante: op.variante,
                                    periodo: op.periodo ?? periodoByCodigo.get(claveOperando(op)) ?? null,
                                    fuente: op.fuente ?? null,
                                    dataset: op.fuente ? null : (op.dataset ?? null),
                                  },
                                }}
                              />
                            );
                          })
                        : inds.map((b) => (
                            <BadgeProcedencia
                              key={claveEfectiva(b.codigo, b.dimensiones)}
                              variante="cabecera"
                              className="shrink-0"
                              etiqueta={etiquetaCol(m)}
                              ficha={{
                                tipo: "serie",
                                serie: {
                                  indicador: claveEfectiva(b.codigo, b.dimensiones),
                                  nivel,
                                  etiqueta: etiquetaCol(m),
                                  variante: b.variante,
                                  periodo: b.periodo,
                                  fuente: b.fuente,
                                },
                              }}
                            />
                          ))}
                      {procedenciasDominio.map((x) => (
                        <x.Procedencia key={x.d} etiqueta={etiquetaCol(m)} />
                      ))}
                    </div>
                  );
                })}
              </div>
              {/* Sujetos agregados, fijados bajo la cabecera */}
              {fijadas.map((r) => renderFila(r, { fijada: true }))}
            </div>
            <div role="rowgroup" className="relative" style={{ height: virtualizador.getTotalSize() }}>
              {virtualizador.getVirtualItems().map((vi) =>
                renderFila(filasVisibles[vi.index], {
                  fijada: false,
                  style: { position: "absolute", top: 0, left: 0, width: "100%", height: vi.size, transform: `translateY(${vi.start}px)` },
                }),
              )}
            </div>
            {filasVisibles.length === 0 && (
              <div className="px-3 py-4 text-fg-subtle text-xs text-center">{t("panelesDatos.tabla.sinCoincidencias", { filtro })}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** La traza en el título de una celda: la operación, y una línea por operando. */
function textoTraza(traza: Traza, t: TFn, locale: Locale): string {
  return [
    traza.texto,
    ...traza.operandos.map(
      (o) =>
        `${o.etiqueta}: ${formatearNumero(o.valor, locale)}${o.unidad ? ` ${etiquetaUnidad(o.unidad, locale)}` : ""}` +
        `${o.periodo ? ` · ${o.periodo}${o.fijo ? ` ${t("panelesDatos.tabla.trazaFijo")}` : ""}` : ""}${o.fuente ? ` · ${o.fuente}` : ""}`,
    ),
    ...traza.avisos,
  ].join("\n");
}
