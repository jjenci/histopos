"use client";

// El compositor de una fórmula: una plantilla (per cápita, porcentaje, deflactar,
// rebase o libre), sus operandos con su fuente y su periodo, un factor opcional con
// rótulo y un nombre. Enseña la unidad de cada operando y la del resultado, bloquea lo
// que las reglas de tipo no admiten y avisa de lo que solo conviene saber. Antes de
// componer un per cápita o un deflactado, ofrece la expresión que ya publica la ingesta.

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Aviso } from "@/components/ui/Aviso";
import OperandoEditor from "./OperandoEditor";
import {
  desmontarArbol,
  etiquetaNodo,
  idFormula,
  montarArbol,
  MAX_NOMBRE_FORMULA,
  nombreOperando,
  nombresOperador,
  nombresPlantilla,
  OPERADORES,
  publicadoEquivalente,
  tiparFormula,
  unidadDesdeCatalogo,
  type EstadoCompositor,
  type Formula,
  type OperadorFormula,
  type OperandoDato,
  type PlantillaFormula,
} from "@/lib/core/formula";
import { etiquetaIndicador } from "@/lib/core/etiquetaIndicador";
import type { ClaveI18n } from "@/lib/i18n";
import { etiquetaUnidad } from "@/lib/i18n/catalogo";
import { formatearNumero } from "@/lib/i18n/formato";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { IndicadorDisponible } from "@/lib/types";
import { conMarcas } from "../textosPaneles";

const POBLACION: OperandoDato = { tipo: "dato", codigo: "poblacion" };

const ESTADO_INICIAL: EstadoCompositor = {
  plantilla: "per_capita",
  a: { tipo: "dato", codigo: "pib" },
  b: POBLACION,
  op: "cociente",
  anioBase: null,
  factor: null,
};

// Cómo se llama el segundo operando en cada plantilla. El rebase no tiene; en la libre es la letra.
const ETIQUETA_B: Partial<Record<PlantillaFormula | "libre", ClaveI18n>> = {
  per_capita: "paneles.calculos.compositor.bPerCapita",
  porcentaje: "paneles.calculos.compositor.bPorcentaje",
  deflactar: "paneles.calculos.compositor.bDeflactar",
};

export interface ComposerFormulaProps {
  /** La fórmula que se edita; ausente = una nueva. */
  inicial?: Formula;
  indicadores: readonly IndicadorDisponible[];
  nivel: string;
  onGuardar: (f: Formula, verEnMapa: boolean) => void;
  onCancelar: () => void;
  /** «Ya existe publicado»: pinta la expresión de la ingesta en vez de componer. */
  onUsarPublicado: (codigo: string, dimensiones: Record<string, string>) => void;
}

export default function ComposerFormula({
  inicial, indicadores, nivel, onGuardar, onCancelar, onUsarPublicado,
}: ComposerFormulaProps) {
  const t = useT();
  const locale = useLocale();
  const desmontado = useMemo(
    () => (inicial ? desmontarArbol(inicial.raiz, inicial.plantilla) : null),
    [inicial],
  );
  const [estado, setEstado] = useState<EstadoCompositor>(desmontado ?? ESTADO_INICIAL);
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const editable = !inicial || desmontado !== null;

  const unidadDe = useMemo(() => unidadDesdeCatalogo(indicadores), [indicadores]);
  const raiz = useMemo(
    () => (editable ? montarArbol(estado) : inicial!.raiz),
    [editable, estado, inicial],
  );
  const tipo = useMemo(() => tiparFormula(raiz, unidadDe, locale), [raiz, unidadDe, locale]);
  const faltaIndicador = editable && (!estado.a.codigo || (estado.plantilla !== "rebase" && !estado.b?.codigo));
  const faltaAnio = editable && estado.plantilla === "rebase" && !estado.anioBase;
  const errores = [
    ...(faltaIndicador ? [t("paneles.calculos.compositor.errorIndicador")] : []),
    ...(faltaAnio ? [t("paneles.calculos.compositor.errorAnio")] : []),
    ...tipo.errores,
  ];
  const publicado =
    editable && estado.plantilla !== "libre" && estado.a.codigo
      ? publicadoEquivalente(estado.plantilla, estado.a, indicadores)
      : null;
  const fichaA = indicadores.find((i) => i.codigo === estado.a.codigo);
  const porDefecto = etiquetaNodo(raiz, (op) => nombreOperando(op, indicadores, locale), true, locale);
  const claveB = ETIQUETA_B[estado.plantilla];
  const nombresDePlantilla = nombresPlantilla(locale);
  const nombresDeOperador = nombresOperador(locale);

  const cambiar = (patch: Partial<EstadoCompositor>) => setEstado((e) => ({ ...e, ...patch }));
  const cambiarPlantilla = (p: PlantillaFormula | "libre") =>
    setEstado((e) => ({
      ...e,
      plantilla: p,
      b: p === "rebase" ? null : (e.b ?? (p === "per_capita" ? POBLACION : { tipo: "dato", codigo: "" })),
      anioBase: p === "deflactar" || p === "rebase" ? e.anioBase : null,
    }));

  const guardar = (verEnMapa: boolean) => {
    if (errores.length > 0) return;
    onGuardar(
      {
        id: inicial?.id ?? idFormula(),
        nombre: nombre.trim().slice(0, MAX_NOMBRE_FORMULA),
        raiz,
        ...(editable && estado.plantilla !== "libre" ? { plantilla: estado.plantilla } : {}),
      },
      verEnMapa,
    );
  };

  return (
    <div className="space-y-1.5 rounded-md border border-accent/40 bg-surface-2/40 p-2" data-testid="compositor-formula">
      {editable ? (
        <>
          <Select
            className="w-full"
            aria-label={t("paneles.calculos.compositor.plantilla")}
            value={estado.plantilla}
            onChange={(e) => cambiarPlantilla(e.target.value as PlantillaFormula | "libre")}
          >
            {(Object.keys(nombresDePlantilla) as (PlantillaFormula | "libre")[]).map((p) => (
              <option key={p} value={p}>{nombresDePlantilla[p]}</option>
            ))}
          </Select>
          <OperandoEditor
            etiqueta="A"
            operando={estado.a}
            onChange={(a) => cambiar({ a })}
            indicadores={indicadores}
            nivel={nivel}
            unidad={estado.a.codigo ? unidadDe(estado.a) : null}
          />
          {estado.plantilla === "libre" && (
            <Select
              className="w-full"
              aria-label={t("paneles.calculos.compositor.operacion")}
              value={estado.op}
              onChange={(e) => cambiar({ op: e.target.value as OperadorFormula })}
            >
              {OPERADORES.map((o) => (
                <option key={o} value={o}>{nombresDeOperador[o]}</option>
              ))}
            </Select>
          )}
          {estado.plantilla !== "rebase" && estado.b && (
            <OperandoEditor
              etiqueta={claveB ? t(claveB) : "B"}
              operando={estado.b}
              onChange={(b) => cambiar({ b })}
              indicadores={indicadores}
              nivel={nivel}
              unidad={estado.b.codigo ? unidadDe(estado.b) : null}
              conPeriodo={estado.plantilla !== "deflactar"}
            />
          )}
          {(estado.plantilla === "deflactar" || estado.plantilla === "rebase") && (
            <label className="flex items-center gap-1.5 text-2xs text-fg-muted">
              {estado.plantilla === "rebase" ? t("paneles.calculos.compositor.anioCien") : t("paneles.calculos.compositor.anioBase")}
              <input
                type="number"
                inputMode="numeric"
                className="h-6 w-20 rounded border border-control bg-surface-1 px-1 text-2xs text-fg placeholder:text-fg-subtle num"
                value={estado.anioBase ?? ""}
                placeholder={estado.plantilla === "deflactar" ? "×100" : "2015"}
                onChange={(e) => cambiar({ anioBase: /^\d{1,4}$/.test(e.target.value) ? e.target.value : null })}
              />
            </label>
          )}
          <div className="flex flex-wrap items-center gap-1 text-2xs text-fg-muted">
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={estado.factor !== null}
                onChange={(e) =>
                  cambiar({ factor: e.target.checked ? { tipo: "constante", valor: 1_000_000, rotulo: `×${formatearNumero(1_000_000, undefined, locale)}` } : null })
                }
              />
              {t("paneles.calculos.compositor.multiplicar")}
            </label>
            {estado.factor && (
              <>
                <input
                  type="number"
                  aria-label={t("paneles.calculos.compositor.factor")}
                  className="h-6 w-24 rounded border border-control bg-surface-1 px-1 text-2xs text-fg num"
                  value={Number.isFinite(estado.factor.valor) ? estado.factor.valor : ""}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v !== 0) cambiar({ factor: { ...estado.factor!, valor: v } });
                  }}
                />
                <input
                  type="text"
                  aria-label={t("paneles.calculos.compositor.rotuloFactor")}
                  maxLength={60}
                  className="h-6 flex-1 min-w-[6rem] rounded border border-control bg-surface-1 px-1 text-2xs text-fg placeholder:text-fg-subtle"
                  placeholder={t("paneles.calculos.compositor.rotuloPlaceholder")}
                  value={estado.factor.rotulo}
                  onChange={(e) => cambiar({ factor: { ...estado.factor!, rotulo: e.target.value } })}
                />
              </>
            )}
          </div>
        </>
      ) : (
        <p className="text-2xs text-fg-muted">
          {t("paneles.calculos.compositor.noMontable")}
        </p>
      )}
      <input
        type="text"
        aria-label={t("paneles.calculos.compositor.nombre")}
        maxLength={MAX_NOMBRE_FORMULA}
        className="h-7 w-full rounded border border-control bg-surface-1 px-1.5 text-xs text-fg placeholder:text-fg-subtle"
        placeholder={porDefecto}
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
      />
      <p className="text-2xs text-fg-subtle leading-snug">
        {conMarcas(t("paneles.calculos.compositor.resultado", { formula: porDefecto }), {
          m: (s) => <span className="font-mono">{s}</span>,
        })}
        {tipo.unidad ? (
          <>
            {" · "}
            {conMarcas(t("paneles.calculos.compositor.enUnidad", { unidad: etiquetaUnidad(tipo.unidad, locale) }), {
              b: (s) => <strong>{s}</strong>,
            })}
          </>
        ) : null}
        {tipo.magnitud === "intensiva" ? ` · ${t("paneles.calculos.compositor.recompone")}` : null}
        {tipo.magnitud === "indice" ? ` · ${t("paneles.calculos.compositor.noAgrega")}` : null}
      </p>
      {errores.map((e) => (
        <Aviso key={e} tono="danger" compacto className="leading-snug">{e}</Aviso>
      ))}
      {tipo.avisos.map((a) => (
        <Aviso key={a} tono="warning" compacto className="leading-snug">{a}</Aviso>
      ))}
      {publicado && fichaA && (
        <p className="text-2xs leading-snug rounded border border-accent/30 bg-accent-soft px-1.5 py-1 text-fg">
          {conMarcas(
            t("paneles.calculos.compositor.publicado", { nombre: etiquetaIndicador(fichaA, publicado.dimensiones, locale) }),
            { b: (s) => <strong>{s}</strong> },
          )}{" "}
          <button
            type="button"
            className="underline text-accent"
            onClick={() => onUsarPublicado(publicado.codigo, publicado.dimensiones)}
          >
            {t("paneles.calculos.compositor.usarPublicado")}
          </button>
        </p>
      )}
      <div className="flex flex-wrap gap-1 pt-0.5">
        <Button size="sm" variant="primary" disabled={errores.length > 0} onClick={() => guardar(true)}>
          {t("paneles.calculos.compositor.guardarPintar")}
        </Button>
        <Button size="sm" disabled={errores.length > 0} onClick={() => guardar(false)}>
          {t("paneles.calculos.compositor.guardar")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancelar}>
          {t("paneles.calculos.compositor.cancelar")}
        </Button>
      </div>
    </div>
  );
}
