"use client";

import { useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useAppStore } from "@/lib/store";
import { Aviso } from "@/components/ui/Aviso";
import { Spinner } from "@/components/ui/Spinner";
import { exportCSV } from "@/components/charts/export";
import { CAMPO_CODIGO_EXPORTADO } from "@/lib/export/campoCodigo";
import { filasCsvDeFronteras } from "@/lib/dominios/historico/atribucionFronteras";
import { useFronterasHist } from "@/lib/query/useFronterasHist";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useCrossEleccionData } from "@/lib/query/useCrossEleccionData";
import { useDatoActivo, metricaDelDato } from "@/lib/query/useDatoActivo";
import { useIndicadores } from "@/lib/query/useIndicadores";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { consultaAplicable, kindsAplicablesEn } from "@/lib/core/dominioActivo";
import { lenteDelDato } from "@/lib/core/datoActivo";
import { formatMetricValue, getDescriptor } from "@/lib/core/metrics";
import { catalogo, claveMedida, medidaPorDefecto, type IdDominio } from "@/lib/core/medida";
import { nombreMetrica } from "@/lib/core/nombreMetrica";
import {
  evaluateQuery,
  collectReferencedElecciones,
  getMetricValue,
  metricasDeConsulta,
  type CrossContext,
} from "@/lib/query/evaluateQuery";
import { useSavedViews } from "@/lib/query/useSavedViews";
import { plantillasDeConsulta, type PlantillaConsulta } from "@/lib/query/queryTemplates";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import MetricPicker from "@/components/panels/MetricPicker";
import { isBaseMetric } from "@/lib/core/expr";
import type { MetricExpr } from "@/lib/core/expr";
import { MAX_GROUPS } from "@/lib/store/selectionSlice";
import type { QueryCondition, QueryDef, QueryMetric, QueryNode, QueryOperator } from "@/lib/store/types";
import { marcaDeFila, type Fila } from "@/lib/core/fila";
import type { Locale } from "@/lib/i18n";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { conMarcas } from "./textosPaneles";

// ─── helpers ──────────────────────────────────────────────────────────────────

const OPERATOR_LABELS: Record<QueryOperator, string> = {
  gt: ">", gte: "≥", lt: "<", lte: "≤", eq: "=", neq: "≠", en: "∈",
};
const NUMERIC_OPERATORS: QueryOperator[] = ["gt", "gte", "lt", "lte", "eq", "neq"];
const STRING_OPERATORS: QueryOperator[]  = ["eq", "neq"];

/** Una métrica de texto (una sigla) o categórica solo se compara por igualdad: lo dice su tipo. */
const esDeTexto = (kind: QueryMetric["kind"]) => {
  const tipo = catalogo().medida(kind)?.tipo;
  return tipo === "texto" || tipo === "categoria";
};
function isStringMetric(m: QueryMetric) { return esDeTexto(m.kind); }

// Lo que ofrece el constructor de condiciones: UNA lista para todos los dominios, la de las
// medidas que su descriptor ofrece en `consulta` (sin grupos; esos son del panel de
// clasificación) filtrada por lo que se puede leer mirando lo que se mira
// (`kindsAplicablesEn`): las del núcleo (cualquier indicador del almacén) y las del dominio
// activo. Con una elección, sus métricas y además cualquier indicador (cruzar «ganó el PP» con
// «renta > X»); con un indicador o sin dato, solo las del núcleo: no hay elección de la que leer
// votos. La consulta declara lo que necesita (`consultaAplicable`). El gradiente además excluye
// las métricas de texto.
export function kindsDeConsulta(activo: IdDominio | null): readonly QueryMetric["kind"][] {
  return kindsAplicablesEn("consulta", activo);
}
function kindsDeGradiente(activo: IdDominio | null): readonly QueryMetric["kind"][] {
  return kindsDeConsulta(activo).filter((k) => !esDeTexto(k));
}

/**
 * La métrica con la que arranca una condición nueva (o el gradiente): la que se mira si se
 * ofrece; si no, la primera ofrecida (`medidaPorDefecto`: con una elección, la participación;
 * sin dato, «Indicador…»).
 */
function metricaInicial(kinds: readonly QueryMetric["kind"][], metricaActiva: QueryMetric | null): QueryMetric | null {
  return medidaPorDefecto(kinds, metricaActiva);
}

/** La métrica activa del gestor, con sus dimensiones (`null` = sin coropleta: sin dato o el resultado). */
function useMetricaActiva(): QueryMetric | null {
  const metrica = useAppStore((s) => s.dato.metrica);
  const dimensiones = useAppStore((s) => s.dato.dimensiones);
  return useMemo(() => metricaDelDato({ metrica, dimensiones }), [metrica, dimensiones]);
}

/** Una columna de la tabla de coincidencias (y del CSV). */
interface ColumnaCoincidencia {
  /** Identidad de la columna (`claveMedida`). */
  clave: string;
  label: string;
  valor: (m: Fila) => string;
  /** Color del texto (el de la marca de la fila: el partido ganador); `undefined` = el de siempre. */
  color?: (m: Fila) => string | undefined;
  /** Valor crudo para el CSV (como el de la Tabla). */
  csv: (m: Fila) => string | number;
}

/** Cuántas columnas enseña la tabla de coincidencias además de las del dominio (el panel es estrecho). */
const MAX_COLUMNAS_EXTRA = 3;

/**
 * Las columnas de la tabla de coincidencias, con la misma regla para todos los dominios: las de
 * partida del dominio que se mira (`TablaDominio.columnasPartida` en `consulta`: con una
 * elección, ganador, participación y censo; sin dominio, ninguna) y, sin repetir, la medida
 * activa y las que leen las condiciones, para que se vea POR QUÉ coincide cada ubicación (con una
 * elección, una consulta que cruza «renta > X» enseña la renta). Un valor de texto que es la
 * marca de su fila (la sigla del ganador) va con su color.
 */
export function columnasDeCoincidencias(
  partida: readonly QueryMetric[],
  metricaActiva: QueryMetric | null,
  metricasConsulta: readonly QueryMetric[],
  /** Nombre de una métrica, con su expresión si es un indicador (`nombreMetrica`). */
  nombrar: (m: QueryMetric) => string,
  ctx?: CrossContext,
  locale: Locale = "es",
): ColumnaCoincidencia[] {
  const vistas = new Set<string>();
  const elegidas: QueryMetric[] = [];
  const anadir = (m: QueryMetric | null) => {
    if (!m) return false;
    const clave = claveMedida(m);
    if (vistas.has(clave)) return false;
    vistas.add(clave);
    elegidas.push(m);
    return true;
  };
  for (const m of partida) anadir(m);
  let extra = 0;
  for (const m of [metricaActiva, ...metricasConsulta]) {
    if (extra >= MAX_COLUMNAS_EXTRA) break;
    if (anadir(m)) extra++;
  }
  return elegidas.map((m) => {
    const tipo = getDescriptor(m, locale).tipo;
    const leer = (f: Fila) => getMetricValue(f, m, ctx);
    return {
      clave: claveMedida(m),
      label: nombrar(m),
      valor: (f) => formatMetricValue(tipo, leer(f), locale),
      csv: (f) => leer(f) ?? "",
      ...(tipo === "texto"
        ? {
            color: (f: Fila) => {
              const marca = marcaDeFila(f);
              return marca && leer(f) === marca.etiqueta ? marca.color : undefined;
            },
          }
        : {}),
    };
  });
}

// Flatten a root node into editor rows: [{negated, condition}]
// Supports: and/or root → leaf children or not(leaf) children
type EditorRow = { negated: boolean; condition: QueryCondition };

function rootToRows(root: QueryNode): { logic: "and" | "or"; rows: EditorRow[] } {
  const logic: "and" | "or" = root.kind === "or" ? "or" : "and";
  const children: QueryNode[] =
    root.kind === "and" || root.kind === "or" ? root.children : [root];

  const rows: EditorRow[] = [];
  for (const c of children) {
    if (c.kind === "leaf") {
      rows.push({ negated: false, condition: c.condition });
    } else if (c.kind === "not" && c.child.kind === "leaf") {
      rows.push({ negated: true, condition: c.child.condition });
    }
    // skip nested groups (not editable in Phase 2 UI)
  }
  // Special case: root is a bare leaf or not(leaf)
  if (root.kind === "leaf") return { logic: "and", rows: [{ negated: false, condition: root.condition }] };
  if (root.kind === "not" && root.child.kind === "leaf") return { logic: "and", rows: [{ negated: true, condition: root.child.condition }] };

  return { logic, rows };
}

function rowsToRoot(logic: "and" | "or", rows: EditorRow[]): QueryNode {
  const children: QueryNode[] = rows.map((r) => {
    const leaf: QueryNode = { kind: "leaf", condition: r.condition };
    return r.negated ? { kind: "not", child: leaf } : leaf;
  });
  return { kind: logic, children };
}

// Lo pulsado (la lógica, el modo del mapa, la consulta abierta, la lente puesta) va en
// acento, como el rail y el `Button` activo; lo demás, sobre superficie.
const SEGMENTO_ACTIVO = "bg-accent text-accent-fg";
const SEGMENTO_INACTIVO = "bg-surface-1 text-fg-muted hover:bg-surface-2 hover:text-fg";
/** Los botones de acción del editor, como la variante `default` de `Button`. */
const BOTON_ACCION =
  "px-2 py-1 rounded text-xs font-medium border transition-colors disabled:opacity-40 disabled:cursor-not-allowed";
const BOTON_ACCION_REPOSO =
  "bg-surface-2 text-fg border-border enabled:hover:bg-surface-1 enabled:hover:border-border-strong";

// ─── condition row editor ─────────────────────────────────────────────────────

function ConditionRow({
  row,
  kinds,
  onChange,
  onDelete,
}: {
  row: EditorRow;
  /** Kinds base que ofrece el picker (`kindsDeConsulta`). */
  kinds: readonly QueryMetric["kind"][];
  onChange: (r: EditorRow) => void;
  onDelete: () => void;
}) {
  const t = useT();
  const { negated, condition: cond } = row;
  const isStr = isStringMetric(cond.metric);
  const ops = isStr ? STRING_OPERATORS : NUMERIC_OPERATORS;

  function setCond(c: QueryCondition) { onChange({ negated, condition: c }); }

  // Al cambiar la métrica (kind o parámetros), ajusta operador/valor si pasa a/desde texto.
  // Las condiciones solo usan métricas base (no refs/combinadores guardados).
  function setMetric(m: MetricExpr) {
    if (!isBaseMetric(m)) return;
    const metric = m;
    const op = (isStringMetric(metric) && !["eq", "neq"].includes(cond.operator)) ? "eq" : cond.operator;
    const value = isStringMetric(metric) ? "" : typeof cond.value === "number" ? cond.value : 0;
    setCond({ metric, operator: op, value });
  }

  return (
    <div className="flex items-start gap-1.5 flex-wrap text-xs">
      {/* NOT toggle */}
      <button
        onClick={() => onChange({ ...row, negated: !negated })}
        aria-pressed={negated}
        className={`rounded px-1.5 py-0.5 font-mono font-bold border transition-colors ${
          negated
            ? "bg-danger-soft text-danger border-danger"
            : "bg-surface-1 text-fg-subtle border-control hover:border-danger hover:text-danger"
        }`}
        title={negated ? t("paneles.consultas.negada") : t("paneles.consultas.negar")}
      >
        {t("paneles.consultas.not")}
      </button>

      {/* Métrica (kind + parámetros): picker compartido */}
      <MetricPicker metric={cond.metric} onChange={setMetric} kinds={kinds} className="text-xs" />

      {/* Operador */}
      <select
        className="border border-control rounded px-1.5 py-0.5 bg-surface-1 text-fg"
        value={cond.operator}
        onChange={(e) => setCond({ ...cond, operator: e.target.value as QueryOperator })}
      >
        {ops.map((op) => <option key={op} value={op}>{OPERATOR_LABELS[op]}</option>)}
      </select>

      {/* Value */}
      {isStr ? (
        <input
          className="border border-control rounded px-1.5 py-0.5 w-16 bg-surface-1 text-fg placeholder:text-fg-subtle uppercase"
          placeholder={t("paneles.consultas.sigla")}
          value={String(cond.value)}
          onChange={(e) => setCond({ ...cond, value: e.target.value.toUpperCase() })}
        />
      ) : (
        <input
          type="number"
          step="any"
          className="border border-control rounded px-1.5 py-0.5 w-20 bg-surface-1 text-fg num"
          value={typeof cond.value === "number" ? cond.value : 0}
          onChange={(e) => setCond({ ...cond, value: parseFloat(e.target.value) || 0 })}
        />
      )}

      <button onClick={onDelete} className="text-fg-subtle hover:text-danger px-1" title={t("paneles.consultas.eliminarCondicion")}>✕</button>
    </div>
  );
}

// ─── gradient metric editor ───────────────────────────────────────────────────

function GradientMetricEditor({
  metric,
  kinds,
  porDefecto,
  onChange,
}: {
  metric: QueryMetric | null;
  kinds: readonly QueryMetric["kind"][];
  /** Con qué métrica se pinta si el usuario aún no eligió ninguna (lo que se mira, o la primera ofrecida). */
  porDefecto: QueryMetric | null;
  onChange: (m: QueryMetric) => void;
}) {
  const m = metric ?? porDefecto;
  if (!m) return null;
  // El gradiente solo admite métricas base numéricas (sin ganador/ganador_en ni refs).
  return <MetricPicker metric={m} onChange={(e) => { if (isBaseMetric(e)) onChange(e); }} kinds={kinds} />;
}

// ─── query editor ─────────────────────────────────────────────────────────────

/** Extrae el payload persistible de una QueryDef (todo menos el id local). */
function queryPayload(q: QueryDef): Omit<QueryDef, "id"> {
  const rest = { ...q };
  delete (rest as { id?: string }).id;
  return rest;
}

function QueryEditor({ query }: { query: QueryDef }) {
  const t = useT();
  const locale = useLocale();
  const updateQuery = useAppStore((s) => s.updateQuery);
  const setLens     = useAppStore((s) => s.setLens);
  const lens        = useAppStore((s) => s.lens);
  const createGroup = useAppStore((s) => s.createGroup);
  const nGrupos = useAppStore((s) => s.selectionGroups.length);
  const toggleInActiveGroup = useAppStore((s) => s.toggleInActiveGroup);
  const setActiveGroup = useAppStore((s) => s.setActiveGroup);
  const { items: itemsBase } = useTerritoryData();
  const savedQueries = useSavedViews("query");
  const activo = useDominioActivo()?.id ?? null;
  const nivel = useAppStore((s) => s.nivel);
  const datoMetrica = useAppStore((s) => s.dato.metrica);
  const metricaActiva = useMetricaActiva();
  const kinds = kindsDeConsulta(activo);
  const { indicadores } = useIndicadores();

  // Carga las elecciones de referencia que usan las métricas cross-elección.
  const referenced = useMemo(() => collectReferencedElecciones(query), [query]);
  const { ctx: crossCtx, loading: crossLoading } = useCrossEleccionData(referenced);

  // Los items del territorio NO traen indicadores: se piden los que lean las
  // condiciones (y el gradiente) y se pegan aquí, igual que hace el mapa con el dato
  // activo. Con el mismo periodo del gestor, para que «renta > X» hable del año que
  // se está mirando.
  const metricas = useMemo(() => metricasDeConsulta(query), [query]);
  const extra = useMemo(() => metricas.filter((m) => m.kind === "indicador"), [metricas]);
  const { enriquecer, loading: cargandoIndicadores } = useDatoActivo({ extra });
  const items = useMemo(() => enriquecer(itemsBase), [itemsBase, enriquecer]);

  // Una consulta con métricas electorales no se puede evaluar mirando un indicador (ni sin
  // dato): nada en los items sabe quién ganó. Se enseña igual (es del análisis), pero no se
  // resalta en el mapa ni se cuentan coincidencias que serían un cero engañoso.
  const aplicable = consultaAplicable(metricas, activo);

  const isActive = lens.kind === "query" && lens.queryId === query.id;

  const { logic, rows } = useMemo(() => rootToRows(query.root), [query.root]);

  function setLogic(l: "and" | "or") {
    updateQuery(query.id, { root: rowsToRoot(l, rows) });
  }

  function setRows(next: EditorRow[]) {
    updateQuery(query.id, { root: rowsToRoot(logic, next) });
  }

  const matches = useMemo(
    () => (aplicable ? evaluateQuery(items, query, crossCtx) : []),
    [aplicable, items, query, crossCtx],
  );

  const columnas = useMemo(
    () =>
      columnasDeCoincidencias(
        INTERFAZ.tabla(activo)?.columnasPartida({ vista: "consulta", nivel, filas: items }) ?? [],
        metricaActiva,
        metricas,
        (m) => nombreMetrica(m, indicadores, locale),
        crossCtx,
        locale,
      ),
    [activo, nivel, items, metricaActiva, metricas, indicadores, crossCtx, locale],
  );

  function handleResaltar() {
    // Quitar el resaltado devuelve la lente del dato (el ganador con el resultado electoral).
    setLens(isActive ? lenteDelDato(datoMetrica) : { kind: "query", queryId: query.id });
  }

  // Con el máximo de grupos, `createGroup` no crea nada y devuelve el id del ÚLTIMO
  // que existe: seguir adelante alternaba las coincidencias dentro de un grupo ajeno.
  const sinHuecoDeGrupo = nGrupos >= MAX_GROUPS;

  function handleToGroup() {
    if (sinHuecoDeGrupo) return;
    const groupId = createGroup(t("paneles.consultas.grupoResultado", { nombre: query.label }));
    setActiveGroup(groupId);
    for (const m of matches) toggleInActiveGroup(m.clave);
    setActiveGroup(null);
  }

  // Usa `exportCSV` (components/charts/export.ts), que es el único generador de CSV
  // de la app. Esto era una reimplementación a mano que separaba por `;` en vez de
  // por coma y NO escapaba nada: un nombre con coma, comilla o punto y coma rompía
  // el fichero sin avisar.
  // Las columnas son las de la tabla de coincidencias, con sus valores crudos (como el CSV de
  // la Tabla). Con una fuente histórica, los nombres y los códigos son suyos, y el fichero
  // lleva su atribución.
  const { creditos: creditosFronteras } = useFronterasHist();
  function handleExportCSV() {
    if (matches.length === 0) return;
    exportCSV(
      `${query.label.replace(/\s+/g, "_")}.csv`,
      [CAMPO_CODIGO_EXPORTADO, t("paneles.consultas.csvNombre"), ...columnas.map((c) => c.label)],
      [
        ...filasCsvDeFronteras(creditosFronteras, locale),
        ...matches.map((m) => [m.clave, m.nombre, ...columnas.map((c) => c.csv(m))]),
      ],
    );
  }

  return (
    <div className="flex flex-col gap-3 p-3">
      {/* Label + color */}
      <div className="flex items-center gap-2">
        <input
          className="flex-1 border border-control rounded px-2 py-1 text-sm font-medium bg-surface-1 text-fg"
          value={query.label}
          onChange={(e) => updateQuery(query.id, { label: e.target.value })}
        />
        <input
          type="color"
          className="w-8 h-7 rounded cursor-pointer border border-control"
          value={query.highlightColor}
          title={t("paneles.consultas.colorResaltado")}
          onChange={(e) => updateQuery(query.id, { highlightColor: e.target.value })}
        />
      </div>

      {/* Conditions */}
      <div className="flex flex-col gap-2">
        {/* AND / OR toggle */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-fg-muted uppercase tracking-wide">{t("paneles.consultas.condiciones")}</span>
          <div className="flex rounded overflow-hidden border border-control text-xs">
            {(["and", "or"] as const).map((l) => (
              <button
                key={l}
                onClick={() => setLogic(l)}
                aria-pressed={logic === l}
                className={`px-2 py-0.5 font-semibold transition-colors ${
                  logic === l ? SEGMENTO_ACTIVO : SEGMENTO_INACTIVO
                }`}
              >
                {l === "and" ? t("paneles.consultas.todas") : t("paneles.consultas.alguna")}
              </button>
            ))}
          </div>
        </div>

        {rows.length === 0 && (
          <p className="text-xs text-fg-subtle italic">{t("paneles.consultas.sinCondiciones")}</p>
        )}
        {rows.map((row, i) => (
          <ConditionRow
            key={i}
            row={row}
            kinds={kinds}
            onChange={(r) => { const next = [...rows]; next[i] = r; setRows(next); }}
            onDelete={() => setRows(rows.filter((_, j) => j !== i))}
          />
        ))}
        <button
          onClick={() => {
            const metric = metricaInicial(kinds, metricaActiva);
            if (metric) setRows([...rows, { negated: false, condition: { metric, operator: "gte", value: 0 } }]);
          }}
          className="self-start text-xs text-accent hover:underline"
        >
          {t("paneles.consultas.anadirCondicion")}
        </button>
      </div>

      {/* Map mode */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-fg-muted uppercase tracking-wide">{t("paneles.consultas.modoMapa")}</span>
          <div className="flex rounded overflow-hidden border border-control text-xs">
            {(["match", "gradient"] as const).map((m) => (
              <button
                key={m}
                onClick={() => updateQuery(query.id, { mode: m })}
                aria-pressed={query.mode === m}
                className={`px-2 py-0.5 transition-colors ${
                  query.mode === m ? `${SEGMENTO_ACTIVO} font-semibold` : SEGMENTO_INACTIVO
                }`}
              >
                {m === "match" ? t("paneles.consultas.coincidencia") : t("paneles.consultas.gradiente")}
              </button>
            ))}
          </div>
        </div>
        {query.mode === "gradient" && (
          <div className="flex flex-col gap-1 pl-1">
            <span className="text-xs text-fg-muted">{t("paneles.consultas.metricaGradiente")}</span>
            <GradientMetricEditor
              metric={query.gradientMetric}
              kinds={kindsDeGradiente(activo)}
              porDefecto={metricaInicial(kindsDeGradiente(activo), metricaActiva)}
              onChange={(m) => updateQuery(query.id, { gradientMetric: m })}
            />
          </div>
        )}
      </div>

      {/* Results count */}
      {aplicable ? (
        <div className="text-xs text-fg-muted num">
          {conMarcas(
            items.length > 0
              ? t("paneles.consultas.coincidenciasDe", { count: matches.length, total: items.length })
              : t("paneles.consultas.coincidencias", { count: matches.length }),
            { n: (s) => <span className="font-semibold text-fg">{s}</span> },
          )}
          {/* Cargar no es un aviso: va en neutro y con el spinner de siempre. */}
          {crossLoading && (
            <span className="ml-1 inline-flex items-center gap-1 text-fg-subtle">
              · <Spinner className="h-3 w-3" /> {t("paneles.consultas.cargandoReferencia")}
            </span>
          )}
          {cargandoIndicadores && (
            <span className="ml-1 inline-flex items-center gap-1 text-fg-subtle">
              · <Spinner className="h-3 w-3" /> {t("paneles.consultas.cargandoIndicadores")}
            </span>
          )}
        </div>
      ) : (
        <Aviso tono="warning" role="note">
          {t("paneles.consultas.noAplicable")}
        </Aviso>
      )}

      {/* Action buttons */}
      <div className="flex flex-wrap gap-1.5">
        <button
          onClick={handleResaltar}
          disabled={!aplicable && !isActive}
          className={`${BOTON_ACCION} ${
            isActive ? "bg-accent text-accent-fg border-accent enabled:hover:bg-accent-hover" : BOTON_ACCION_REPOSO
          }`}
        >
          {isActive ? t("paneles.consultas.desactivarLente") : t("paneles.consultas.resaltar")}
        </button>
        <button
          onClick={handleToGroup}
          disabled={matches.length === 0 || sinHuecoDeGrupo}
          title={
            sinHuecoDeGrupo
              ? t("paneles.consultas.maxGrupos", { max: MAX_GROUPS })
              : undefined
          }
          className={`${BOTON_ACCION} ${BOTON_ACCION_REPOSO}`}
        >
          {t("paneles.consultas.aGrupo")}
        </button>
        <button
          onClick={handleExportCSV}
          disabled={matches.length === 0}
          className={`${BOTON_ACCION} ${BOTON_ACCION_REPOSO}`}
        >
          {t("paneles.consultas.exportar")}
        </button>
        <button
          onClick={() => savedQueries.create.mutate({ label: query.label, payload: queryPayload(query) })}
          disabled={savedQueries.create.isPending}
          className={`${BOTON_ACCION} ${BOTON_ACCION_REPOSO}`}
          title={t("paneles.consultas.guardarTitle")}
        >
          {savedQueries.create.isPending ? t("paneles.consultas.guardando") : t("paneles.consultas.guardarBd")}
        </button>
      </div>
      {/* `mutate` no rechaza, pero tampoco avisa: sin esto, un guardado fallido
          (sesión caducada, red) dejaba el botón como si hubiera ido bien. */}
      {savedQueries.create.error && (
        <Aviso tono="danger" role="alert">{savedQueries.create.error.message}</Aviso>
      )}

      {/* Results table */}
      {matches.length > 0 && <TablaCoincidencias matches={matches} columnas={columnas} />}
    </div>
  );
}

// ─── tabla de coincidencias ───────────────────────────────────────────────────

/** Alto estimado de una fila (`py-0.5` + `text-xs`); se mide de verdad al pintarla. */
const ALTO_FILA_COINCIDENCIA = 22;

/**
 * Las coincidencias, virtualizadas: a nivel sección pueden ser ~36.000 filas en una caja
 * de `max-h-64`, y pintarlas todas eran decenas de miles de nodos para enseñar una
 * docena. Solo se montan las visibles; dos filas espaciadoras arriba y abajo mantienen
 * la altura del scroll sin romper la tabla ni la cabecera fija.
 */
function TablaCoincidencias({
  matches,
  columnas,
}: {
  matches: readonly Fila[];
  columnas: ColumnaCoincidencia[];
}) {
  const t = useT();
  // El virtualizador devuelve funciones que el React Compiler no puede memoizar sin
  // dejar la UI rancia: este componente queda fuera del compilador.
  "use no memo";
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizador = useVirtualizer({
    count: matches.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ALTO_FILA_COINCIDENCIA,
    overscan: 20,
  });
  const visibles = virtualizador.getVirtualItems();
  const arriba = visibles.length > 0 ? visibles[0].start : 0;
  const abajo = visibles.length > 0 ? virtualizador.getTotalSize() - visibles[visibles.length - 1].end : 0;

  return (
    <div ref={scrollRef} className="overflow-auto max-h-64 rounded border border-border">
      <table className="w-full text-xs">
        <thead className="bg-surface-1 sticky top-0">
          <tr>
            <th className="text-left px-2 py-1 font-medium text-fg-muted">{t("paneles.consultas.territorio")}</th>
            {columnas.map((c) => (
              <th key={c.clave} className="text-right px-2 py-1 font-medium text-fg-muted">{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {arriba > 0 && <tr aria-hidden style={{ height: arriba }} />}
          {visibles.map((v) => {
            const m = matches[v.index];
            return (
              <tr
                key={m.clave}
                data-index={v.index}
                ref={virtualizador.measureElement}
                className="border-t border-border hover:bg-surface-2"
              >
                <td className="px-2 py-0.5 text-fg">{m.nombre}</td>
                {columnas.map((c) => {
                  // El color de una columna es el del partido ganador (dato, no tema): va
                  // por `style`, no por clase.
                  const color = c.color?.(m);
                  return (
                    <td
                      key={c.clave}
                      className={`px-2 py-0.5 text-right num ${color ? "font-semibold" : "text-fg-muted"}`}
                      style={color ? { color } : undefined}
                    >
                      {c.valor(m)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
          {abajo > 0 && <tr aria-hidden style={{ height: abajo }} />}
        </tbody>
      </table>
    </div>
  );
}

// ─── template picker ──────────────────────────────────────────────────────────

function TemplatePicker({
  plantillas,
  onSelect,
}: {
  plantillas: readonly PlantillaConsulta[];
  onSelect: (idx: number) => void;
}) {
  const t = useT();
  return (
    <div className="border border-border rounded overflow-hidden">
      <div className="text-xs font-semibold text-fg-muted uppercase tracking-wide px-2 py-1 bg-surface-1">
        {t("paneles.consultas.plantillas")}
      </div>
      {plantillas.map((p, i) => (
        <button
          key={i}
          onClick={() => onSelect(i)}
          className="w-full text-left px-2 py-1.5 text-xs border-t border-border hover:bg-surface-2 transition-colors"
        >
          <div className="font-medium text-fg">{p.label}</div>
          <div className="text-fg-subtle">{p.description}</div>
        </button>
      ))}
    </div>
  );
}

// ─── main panel ───────────────────────────────────────────────────────────────

export default function QueryPanel() {
  const t = useT();
  const locale = useLocale();
  const savedQueries   = useAppStore((s) => s.savedQueries);
  const activeQueryId  = useAppStore((s) => s.activeQueryId);
  const createQuery    = useAppStore((s) => s.createQuery);
  const deleteQuery    = useAppStore((s) => s.deleteQuery);
  const setActiveQuery = useAppStore((s) => s.setActiveQuery);
  const lens           = useAppStore((s) => s.lens);
  const setLens        = useAppStore((s) => s.setLens);
  const dbViews        = useSavedViews("query");
  const activo         = useDominioActivo()?.id ?? null;
  const datoMetrica    = useAppStore((s) => s.dato.metrica);
  const metricaActiva  = useMetricaActiva();
  const { indicadores } = useIndicadores();

  // Las plantillas, con la misma regla para todos los dominios (`plantillasDeConsulta`): las
  // que registra el dominio que se mira y las del dato del núcleo que se mira.
  const plantillas = useMemo(
    () =>
      plantillasDeConsulta(INTERFAZ, activo, {
        medida: metricaActiva,
        nombre:
          metricaActiva?.kind === "indicador"
            ? indicadores.find((i) => i.codigo === metricaActiva.codigo)?.nombre
            : undefined,
        locale,
      }),
    [activo, metricaActiva, indicadores, locale],
  );

  const [showTemplates, setShowTemplates] = useState(false);
  const [showSaved, setShowSaved] = useState(false);

  const activeQuery = savedQueries.find((q) => q.id === activeQueryId) ?? null;

  function handleLoadSaved(payload: unknown) {
    createQuery(payload as Partial<Omit<QueryDef, "id">>);
    setShowSaved(false);
  }

  function handleNew() {
    createQuery();
    setShowTemplates(false);
  }

  function handleFromTemplate(idx: number) {
    const plantilla = plantillas[idx];
    if (!plantilla) return;
    createQuery(plantilla.build());
    setShowTemplates(false);
  }

  function handleDelete(id: string) {
    if (lens.kind === "query" && lens.queryId === id) setLens(lenteDelDato(datoMetrica));
    deleteQuery(id);
  }

  return (
    <div className="flex flex-col h-full overflow-hidden text-sm">
      {/* Header: query list + new button */}
      <div className="flex items-center gap-1 px-2 pt-2 pb-1 flex-wrap">
        {savedQueries.map((q) => {
          const isLensActive = lens.kind === "query" && lens.queryId === q.id;
          return (
            <div key={q.id} className="flex items-center gap-0.5">
              <button
                onClick={() => setActiveQuery(q.id === activeQueryId ? null : q.id)}
                aria-pressed={q.id === activeQueryId}
                className={`px-2 py-0.5 rounded-l text-xs font-medium border transition-colors ${
                  q.id === activeQueryId
                    ? `${SEGMENTO_ACTIVO} border-accent`
                    : `${SEGMENTO_INACTIVO} border-control`
                }`}
              >
                {/* El color de resaltado de la consulta: lo elige el usuario, va por `style`. */}
                <span className="inline-block w-2 h-2 rounded-full mr-1" style={{ background: q.highlightColor }} />
                {q.label}
                {/* La lente puesta: en acento, o del color del texto sobre el acento. */}
                {isLensActive && (
                  <span className={`ml-1 ${q.id === activeQueryId ? "" : "text-accent"}`}>●</span>
                )}
              </button>
              <button
                onClick={() => handleDelete(q.id)}
                className="px-1 py-0.5 rounded-r text-xs border border-l-0 border-control text-fg-subtle hover:text-danger hover:border-danger bg-surface-1"
                title={t("paneles.consultas.eliminar")}
              >✕</button>
            </div>
          );
        })}
        <button
          onClick={handleNew}
          className="px-2 py-0.5 rounded text-xs font-medium border border-dashed border-control text-fg-muted hover:bg-surface-2 hover:text-fg"
        >
          {t("paneles.comun.nueva")}
        </button>
        <button
          onClick={() => setShowTemplates((v) => !v)}
          className="px-2 py-0.5 rounded text-xs border border-border text-fg-muted hover:border-border-strong hover:text-fg"
        >
          {t("paneles.consultas.plantillas")}
        </button>
        <button
          onClick={() => setShowSaved((v) => !v)}
          className="px-2 py-0.5 rounded text-xs border border-border text-fg-muted hover:border-border-strong hover:text-fg"
          title={t("paneles.consultas.guardadasTitle")}
        >
          {t("paneles.consultas.bd")} {dbViews.views.length > 0 && <span className="text-fg-subtle num">({dbViews.views.length})</span>}
        </button>
      </div>

      {showTemplates && (
        <div className="px-2 pb-2">
          <TemplatePicker plantillas={plantillas} onSelect={handleFromTemplate} />
        </div>
      )}

      {showSaved && (
        <div className="px-2 pb-2">
          <div className="border border-border rounded overflow-hidden">
            <div className="text-xs font-semibold text-fg-muted uppercase tracking-wide px-2 py-1 bg-surface-1">
              {t("paneles.consultas.guardadasEnBd")}
            </div>
            {dbViews.loading && <div className="px-2 py-1.5 text-xs text-fg-subtle">{t("paneles.comun.cargando")}</div>}
            {dbViews.error && <Aviso tono="danger" className="px-2 py-1.5">{t("paneles.consultas.errorCargar")}</Aviso>}
            {dbViews.remove.error && (
              <Aviso tono="danger" role="alert" className="px-2 py-1.5">{dbViews.remove.error.message}</Aviso>
            )}
            {!dbViews.loading && dbViews.views.length === 0 && (
              <div className="px-2 py-1.5 text-xs text-fg-subtle">{t("paneles.consultas.sinGuardadas")}</div>
            )}
            {dbViews.views.map((v) => {
              // Sin color guardado, la muestra va en el gris de los metadatos (`--fg-subtle`),
              // que cambia con el tema; antes era un gris fijo.
              const color = (v.payload as { highlightColor?: string })?.highlightColor ?? "var(--fg-subtle)";
              return (
                <div key={v.id} className="flex items-center gap-1 px-2 py-1 border-t border-border">
                  <button
                    onClick={() => handleLoadSaved(v.payload)}
                    className="flex-1 text-left text-xs hover:underline text-fg flex items-center gap-1"
                    title={t("paneles.consultas.cargarTitle")}
                  >
                    <span className="inline-block w-2 h-2 rounded-full" style={{ background: color }} />
                    {v.label}
                  </button>
                  <button
                    onClick={() => dbViews.remove.mutate(v.id)}
                    disabled={dbViews.remove.isPending}
                    className="text-fg-subtle hover:text-danger px-1 disabled:opacity-40"
                    title={t("paneles.comun.borrarDeBd")}
                  >✕</button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {activeQuery ? (
          <QueryEditor key={activeQuery.id} query={activeQuery} />
        ) : (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-fg-subtle px-4 text-center">
            <svg className="w-10 h-10 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
            </svg>
            <p className="text-sm">
              {savedQueries.length === 0
                ? t("paneles.consultas.vacioCrear")
                : t("paneles.consultas.vacioSeleccionar")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
