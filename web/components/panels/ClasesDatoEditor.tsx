"use client";

// ─────────────────────────────────────────────────────────────────────────────
// «Clasificar» del núcleo: clases de valor del dato activo.
//
// Lo que se clasifica es el VALOR de cada ubicación en tramos con etiqueta y color
// («renta baja / media / alta»), de cualquier dato numérico: un indicador, una fórmula,
// el % de un partido (`claveClases`). El mapa pinta por clase en lugar de en gradiente,
// la leyenda lista los tramos, y cada clase se puede volcar a un grupo de ubicaciones.
// (Mirando una elección, el panel pinta lo que pone el dominio en su hueco: los partidos
// en bloques.)
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from "react";
import { useAppStore } from "@/lib/store";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useDatoActivo, metricaDelDato } from "@/lib/query/useDatoActivo";
import { useIndicadores } from "@/lib/query/useIndicadores";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { formatMetricValue, getDescriptor } from "@/lib/core/metrics";
import { nombreMetrica } from "@/lib/core/nombreMetrica";
import {
  claseDe,
  claveClases,
  clasesOrdenadas,
  colorDeClase,
  contarPorClase,
  generarClases,
  rotuloTramo,
  tramosDe,
  type MetodoClases,
} from "@/lib/core/clasesDato";
import { MAX_GROUPS } from "@/lib/store/selectionSlice";
import { useTokensMapa } from "@/lib/map/tokensMapa";
import { Spinner } from "@/components/ui/Spinner";
import { TriangleAlert } from "lucide-react";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { conMarcas } from "./textosPaneles";

// Como en Consultas y Grupos (PRs 24 y 25): campos sobre superficie con el borde de control,
// acciones como la variante `default` de `Button` y lo destructivo en `danger`. El color de
// cada clase es un dato (su paso de la rampa, o el que elige el usuario): va en el `value`
// del selector de color, nunca en una clase.
const CAMPO = "border border-control rounded px-1.5 py-0.5 bg-surface-1 text-xs";
const inputCls = `${CAMPO} text-fg`;
const ACCION =
  "border rounded text-xs bg-surface-2 text-fg border-border enabled:hover:bg-surface-1 enabled:hover:border-border-strong disabled:opacity-40 disabled:cursor-not-allowed";
/** Una acción a la altura de los campos de al lado. */
const BOTON_ACCION = `${ACCION} px-1.5 py-0.5`;

export default function ClasesDatoEditor() {
  const t = useT();
  const locale = useLocale();
  const metricaBase = useAppStore((s) => s.dato.metrica);
  const dimensiones = useAppStore((s) => s.dato.dimensiones);
  const metrica = useMemo(() => metricaDelDato({ metrica: metricaBase, dimensiones }), [metricaBase, dimensiones]);
  // Cualquier dato numérico: la clave es la de su valor (`claveClases`).
  const clave = metrica ? claveClases(metrica) : null;

  const { indicadores } = useIndicadores();
  const nombreDato = metrica ? nombreMetrica(metrica, indicadores, locale) : t("paneles.clases.elDato");
  const tipo = metrica ? getDescriptor(metrica, locale).tipo : "numero";
  const fmt = (n: number) => formatMetricValue(tipo, n, locale);

  // Los valores que se ven ahora (nivel y periodo activos): con ellos se generan
  // los tramos y se cuenta cuántas ubicaciones caen en cada clase.
  const { items: itemsBase } = useTerritoryData();
  const { enriquecer, loading } = useDatoActivo();
  const valores = useMemo(() => {
    if (!metrica) return [];
    return enriquecer(itemsBase).map((it) => getMetricValue(it, metrica));
  }, [itemsBase, enriquecer, metrica]);
  const numericos = useMemo(() => valores.filter((v): v is number => typeof v === "number"), [valores]);

  const todas = useAppStore((s) => s.clasificacionesDato);
  const activaId = useAppStore((s) => s.clasificacionDatoActivaId);
  const setActiva = useAppStore((s) => s.setClasificacionDatoActiva);
  const crear = useAppStore((s) => s.createClasificacionDato);
  const borrar = useAppStore((s) => s.deleteClasificacionDato);
  const renombrar = useAppStore((s) => s.renameClasificacionDato);
  const setClases = useAppStore((s) => s.setClasesDato);
  const addClase = useAppStore((s) => s.addClaseDato);
  const removeClase = useAppStore((s) => s.removeClaseDato);
  const updateClase = useAppStore((s) => s.updateClaseDato);
  // El color de cada clase, como lo pinta el mapa: el de su paso en la rampa del tema.
  const rampa = useTokensMapa().seq;

  const createGroup = useAppStore((s) => s.createGroup);
  const nGrupos = useAppStore((s) => s.selectionGroups.length);
  const setActiveGroup = useAppStore((s) => s.setActiveGroup);
  const toggleInActiveGroup = useAppStore((s) => s.toggleInActiveGroup);

  const { confirm, dialog } = useConfirm();
  const [n, setN] = useState(4);
  const [metodo, setMetodo] = useState<MetodoClases>("cuantiles");
  // La que se EDITA: la activa si es de este dato, y si no la primera de este dato.
  const [editandoId, setEditandoId] = useState<string | null>(null);

  const deEsteDato = useMemo(() => todas.filter((c) => c.clave === clave), [todas, clave]);
  const clasif =
    deEsteDato.find((c) => c.id === editandoId) ??
    deEsteDato.find((c) => c.id === activaId) ??
    deEsteDato[0] ??
    null;
  const aplicada = clasif !== null && clasif.id === activaId;

  const conteo = useMemo(() => (clasif ? contarPorClase(valores, clasif.clases) : new Map<string, number>()), [clasif, valores]);
  const sinClase = useMemo(
    () => (clasif ? numericos.filter((v) => claseDe(v, clasif.clases) === null).length : 0),
    [clasif, numericos],
  );

  if (!clave || !metrica) {
    return (
      <div className="flex-1 grid place-items-center p-3 text-center text-fg-subtle text-xs">
        {t("paneles.clases.sinDato")}
      </div>
    );
  }

  const onNueva = () => {
    const id = crear(clave, t("paneles.clases.clasesDe", { nombre: nombreDato }), generarClases(numericos, n, metodo, locale));
    setEditandoId(id);
  };
  const onGenerar = () => {
    if (!clasif) return;
    setClases(clasif.id, generarClases(numericos, n, metodo, locale));
  };
  const onBorrar = async () => {
    if (!clasif) return;
    if (await confirm({ title: t("paneles.clases.borrarConfirm", { nombre: clasif.label }), message: t("paneles.clases.borrarMensaje"), danger: true, confirmLabel: t("paneles.comun.borrar") })) {
      borrar(clasif.id);
      setEditandoId(null);
    }
  };

  // Un grupo de selección por clase, con las ubicaciones que caen en ella. Con el
  // máximo de grupos alcanzado no se crea ninguno a medias.
  const huecos = MAX_GROUPS - nGrupos;
  const nClasesConMiembros = clasif ? clasif.clases.filter((c) => (conteo.get(c.id) ?? 0) > 0).length : 0;
  const puedeAGrupos = clasif !== null && nClasesConMiembros > 0 && huecos >= nClasesConMiembros;
  const onAGrupos = () => {
    if (!clasif || !puedeAGrupos) return;
    const items = enriquecer(itemsBase);
    for (const clase of clasesOrdenadas(clasif.clases)) {
      const miembros = items.filter((it) => claseDe(getMetricValue(it, metrica), clasif.clases)?.id === clase.id);
      if (miembros.length === 0) continue;
      const gid = createGroup(`${clasif.label}: ${clase.label}`);
      setActiveGroup(gid);
      for (const m of miembros) toggleInActiveGroup(m.clave);
    }
    setActiveGroup(null);
  };

  return (
    <div className="flex flex-col h-full overflow-auto p-3 gap-3 text-sm">
      {dialog}
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-fg-muted uppercase tracking-wide">{t("paneles.clases.titulo")}</span>
        <p className="text-2xs text-fg-subtle leading-snug">
          {conMarcas(t("paneles.clases.ayuda", { nombre: nombreDato }), {
            b: (s) => <b className="text-fg-muted">{s}</b>,
          })}
        </p>
        <div className="flex items-center gap-1 flex-wrap text-2xs">
          <select
            className={`${inputCls} max-w-[11rem]`}
            value={clasif?.id ?? ""}
            onChange={(e) => setEditandoId(e.target.value || null)}
            aria-label={t("paneles.clases.clasificacion")}
          >
            {deEsteDato.length === 0 && <option value="">{t("paneles.clases.ninguna")}</option>}
            {deEsteDato.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
          <button className={BOTON_ACCION} onClick={onNueva} title={t("paneles.clases.nuevaTitle")}>
            {t("paneles.comun.nueva")}
          </button>
        </div>
      </div>

      {/* Generador de tramos */}
      <section className="flex items-center gap-1 flex-wrap text-2xs">
        <label className="flex items-center gap-1">
          <span className="text-fg-subtle">{t("paneles.clases.clases")}</span>
          <input
            type="number"
            min={1}
            max={12}
            className={`${inputCls} w-12 num`}
            value={n}
            onChange={(e) => setN(Math.max(1, Math.min(12, parseInt(e.target.value, 10) || 1)))}
            aria-label={t("paneles.clases.numeroClases")}
          />
        </label>
        <select className={inputCls} value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoClases)} aria-label={t("paneles.comun.metodo")}>
          <option value="cuantiles">{t("paneles.clases.cuantiles")}</option>
          <option value="iguales">{t("paneles.clases.iguales")}</option>
        </select>
        {clasif && (
          <button className={BOTON_ACCION} onClick={onGenerar} disabled={loading} title={t("paneles.clases.generarTitle")}>
            {t("paneles.clases.generar")}
          </button>
        )}
        {loading && (
          <span className="flex items-center gap-1 text-fg-subtle">
            <Spinner className="h-3 w-3" /> {t("paneles.clases.cargandoValores")}
          </span>
        )}
      </section>

      {!clasif ? (
        <div className="flex-1 grid place-items-center text-fg-subtle text-xs text-center">
          {metodo === "cuantiles"
            ? t("paneles.clases.sinClasificacionCuantiles", { count: n })
            : t("paneles.clases.sinClasificacionIguales", { count: n })}
        </div>
      ) : (
        <>
          {/* Nombre + aplicar + borrar */}
          <div className="flex items-center gap-1.5">
            <input
              className={`${inputCls} flex-1`}
              value={clasif.label}
              onChange={(e) => renombrar(clasif.id, e.target.value)}
              aria-label={t("paneles.clases.nombreClasificacion")}
            />
            <button
              className={`text-2xs rounded px-1.5 py-0.5 border transition-colors ${
                aplicada
                  ? "bg-accent text-accent-fg border-accent"
                  : "bg-surface-2 text-fg-subtle border-border hover:border-border-strong"
              }`}
              onClick={() => setActiva(aplicada ? null : clasif.id)}
              title={aplicada ? t("paneles.clases.enMapaTitle") : t("paneles.clases.aplicarTitle")}
            >
              {aplicada ? t("paneles.clases.enMapa") : t("paneles.clases.aplicar")}
            </button>
            <button
              className="text-2xs text-danger underline underline-offset-2 hover:decoration-2"
              onClick={() => void onBorrar()}
            >
              {t("paneles.clases.borrar")}
            </button>
          </div>

          {/* Clases */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between">
              <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.clases.clases")}</h3>
              <button
                className="text-2xs text-fg-muted hover:text-fg underline underline-offset-2"
                onClick={() => addClase(clasif.id)}
              >
                {t("paneles.clases.anadirClase")}
              </button>
            </div>
            {clasif.clases.length === 0 && (
              <p className="text-2xs text-fg-subtle">{t("paneles.clases.vacio")}</p>
            )}
            <ul className="space-y-1">
              {tramosDe(clasif.clases).map(({ clase: c, desde, hasta }) => (
                <li key={c.id} className="flex items-center gap-1.5">
                  <input
                    type="color"
                    className="w-6 h-6 rounded border border-control bg-transparent cursor-pointer shrink-0"
                    value={colorDeClase(c, rampa)}
                    onChange={(e) => updateClase(clasif.id, c.id, { color: e.target.value })}
                    aria-label={t("paneles.clases.colorDe", { nombre: c.label })}
                  />
                  <input
                    className={`${inputCls} flex-1 min-w-0`}
                    value={c.label}
                    onChange={(e) => updateClase(clasif.id, c.id, { label: e.target.value })}
                    aria-label={t("paneles.clases.etiquetaClase")}
                  />
                  <span className="text-2xs text-fg-subtle num shrink-0" title={rotuloTramo(desde, hasta, fmt, locale)}>
                    {desde === null ? "≤" : t("paneles.clases.tramoDesde", { desde: fmt(desde) })}
                  </span>
                  {hasta === null ? (
                    <button
                      className={`${CAMPO} w-16 text-fg-subtle`}
                      onClick={() => updateClase(clasif.id, c.id, { hasta: desde ?? 0 })}
                      title={t("paneles.clases.sinLimite")}
                    >
                      ∞
                    </button>
                  ) : (
                    <input
                      type="number"
                      step="any"
                      className={`${inputCls} w-16 num`}
                      value={hasta}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        updateClase(clasif.id, c.id, { hasta: Number.isFinite(v) ? v : 0 });
                      }}
                      aria-label={t("paneles.clases.limiteDe", { nombre: c.label })}
                    />
                  )}
                  <span className="text-2xs text-fg-subtle num w-7 text-right" title={t("paneles.clases.enClase")}>
                    {conteo.get(c.id) ?? 0}
                  </span>
                  <button
                    className="text-2xs text-danger hover:bg-danger-soft rounded px-1"
                    onClick={() => removeClase(clasif.id, c.id)}
                    title={t("paneles.clases.eliminar")}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-2xs text-fg-subtle">
              {t("paneles.clases.conDato", { count: numericos.length })}
              {sinClase > 0 && (
                <>
                  {" · "}
                  <b className="text-warning">
                    <TriangleAlert className="inline h-3 w-3 mr-0.5 -mt-px" aria-hidden />
                    {t("paneles.clases.sinClase", { n: sinClase })}
                  </b>{" "}
                  {t("paneles.clases.fueraDeTramos")}
                </>
              )}
            </p>
          </section>

          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={onAGrupos}
              disabled={!puedeAGrupos}
              title={
                !puedeAGrupos && clasif.clases.length > 0
                  ? t("paneles.clases.faltanGrupos", { count: nClasesConMiembros, max: MAX_GROUPS })
                  : t("paneles.clases.grupoPorClase")
              }
              className={`${ACCION} px-2 py-1 font-medium`}
            >
              {t("paneles.clases.aGrupos")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
