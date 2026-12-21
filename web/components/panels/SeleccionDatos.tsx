"use client";

// La SELECCIÓN DE DATOS ACTIVOS (`lib/core/seleccionDatos.ts`) en la sección «Dato»
// del gestor: los datos elegidos, uno por fila, y cuál pinta el mapa. Cada fila
// cambia de dato con su propio desplegable; el resto del gestor (recorte, fuente,
// color) edita el del mapa, y lo que se le cambie se queda en su fila.
//
// La tabla enseña esta misma lista como columnas: añadir aquí es añadir allí.

import { Map as MapIcon, X } from "lucide-react";
import { metricaDeValor, valorDeMetrica } from "@/lib/core/datoValor";
import { nombreMetrica } from "@/lib/core/nombreMetrica";
import { soloEnNivel } from "@/lib/core/serie";
import { NIVEL_MUNDO } from "@/lib/core/sujeto";
import { MAX_DATOS_SELECCION } from "@/lib/core/seleccionDatos";
import { medidasDeDatoOfrecidas, medidasDeLenteOfrecidas } from "@/lib/core/datoActivo";
import { metricaDelDato } from "@/lib/query/useDatoActivo";
import { useAppStore } from "@/lib/store";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { t as traducir, type Locale } from "@/lib/i18n";
import { useIndicadoresPintados } from "./pintadoDatos";
import { usePartidosEleccion } from "@/lib/dominios/electoral/usePartidosEleccion";
import { porDominio } from "@/lib/dominios/porDominio";
import { Select } from "@/components/ui/Select";
import { EtiquetaBeta } from "@/components/ui/EtiquetaBeta";
import { cn } from "@/components/ui/cn";
import type { DatoActivo } from "@/lib/store/types";
import type { IndicadorDisponible } from "@/lib/types";
import { useMemo } from "react";
import { nombreFormula, type Formula } from "@/lib/core/formula";

/**
 * Las opciones de un selector de dato (sin la del escenario): las medidas que cada dominio
 * ofrece como dato (`medidasDeDatoOfrecidas`: la participación, el % de un partido…), bajo su
 * nombre y solo las que valen sobre las fronteras de la vista, y los indicadores, separando los
 * que solo existen para el mundo. Antes eran cuatro métricas electorales escritas a mano que se
 * ofrecían también sobre un mapa histórico (UI-14, IND-76). Los valores son los de
 * `lib/core/datoValor.ts`.
 */
export function OpcionesDato({
  indicadores,
  formulas = [],
}: {
  indicadores: readonly IndicadorDisponible[];
  /** Las fórmulas del catálogo («Cálculos»), como `fx:<id>`. */
  formulas?: readonly Formula[];
}) {
  const t = useT();
  const locale = useLocale();
  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);
  const { grupos } = porDominio(medidasDeDatoOfrecidas(fuenteFronteras), (d) => d.dominio);
  const deMapa = indicadores.filter((i) => !soloEnNivel(i, NIVEL_MUNDO));
  const deMundo = indicadores.filter((i) => soloEnNivel(i, NIVEL_MUNDO));
  return (
    <>
      {grupos.map((g) => (
        <optgroup key={g.id} label={g.claveNombre ? t(g.claveNombre) : g.id}>
          {g.elementos.map((d) => (
            <option key={d.kind} value={`met:${d.kind}`}>{d.optionLabel(locale)}</option>
          ))}
        </optgroup>
      ))}
      {deMapa.length > 0 && (
        <optgroup label={t("panelesDatos.seleccion.datos")}>
          {deMapa.map((i) => (
            <option key={i.codigo} value={`ind:${i.codigo}`}>{i.nombre}</option>
          ))}
        </optgroup>
      )}
      {formulas.length > 0 && (
        <optgroup label={t("panelesDatos.seleccion.calculos")}>
          {formulas.map((f) => (
            <option key={f.id} value={`fx:${f.id}`}>ƒ {nombreFormula(f, indicadores, locale)}</option>
          ))}
        </optgroup>
      )}
      {deMundo.length > 0 && (
        <optgroup label={t("panelesDatos.seleccion.mundo")}>
          {deMundo.map((i) => (
            <option key={i.codigo} value={`ind:${i.codigo}`}>{i.nombre}</option>
          ))}
        </optgroup>
      )}
    </>
  );
}

/**
 * Las fórmulas que ofrece un selector de dato: las del catálogo y, si no está, la que
 * pinta el mapa o una entrada de la selección (su copia): sin ella el desplegable
 * quedaría en blanco.
 */
export function useFormulasConDato(): Formula[] {
  const catalogo = useAppStore((s) => s.formulas);
  const dato = useAppStore((s) => s.dato);
  const datosSeleccion = useAppStore((s) => s.datosSeleccion);
  return useMemo(() => {
    const out = [...(catalogo ?? [])];
    for (const d of [dato, ...datosSeleccion]) {
      const m = d.metrica;
      if (m?.kind === "formula" && !out.some((f) => f.id === m.formula.id)) out.push(m.formula);
    }
    return out;
  }, [catalogo, dato, datosSeleccion]);
}

/** Nombre legible de un dato de la selección: el del catálogo o la etiqueta genérica. */
export function nombreDato(d: DatoActivo, indicadores: readonly IndicadorDisponible[], locale: Locale = "es"): string {
  // Con la expresión de esa fila: dos PIB distintos en la selección no se llaman igual.
  const m = metricaDelDato(d);
  return m ? nombreMetrica(m, indicadores, locale) : traducir("panelesDatos.seleccion.escenario", undefined, locale);
}

export default function SeleccionDatos() {
  const t = useT();
  const locale = useLocale();
  const datosSeleccion = useAppStore((s) => s.datosSeleccion);
  const datoEnMapa = useAppStore((s) => s.datoEnMapa);
  const metricaMapa = useAppStore((s) => s.dato.metrica);
  // Las medidas que pintan las lentes (el resultado electoral) no son columnas de la
  // selección: van como opciones propias, junto a «Sin dato». Las aporta cada dominio, y solo
  // las que valen sobre estas fronteras; la de un dominio en beta, con su etiqueta.
  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);
  const deLente = medidasDeLenteOfrecidas(fuenteFronteras);
  const setDato = useAppStore((s) => s.setDato);
  const anadir = useAppStore((s) => s.anadirDatoSeleccion);
  const mostrar = useAppStore((s) => s.mostrarDatoSeleccion);
  const elegir = useAppStore((s) => s.elegirDatoSeleccion);
  const quitar = useAppStore((s) => s.quitarDatoSeleccion);
  const partidos = usePartidosEleccion();
  const { indicadores } = useIndicadoresPintados();
  const formulas = useFormulasConDato();
  const llena = datosSeleccion.length >= MAX_DATOS_SELECCION;

  return (
    <div className="flex flex-col gap-1" role="radiogroup" aria-label={t("panelesDatos.seleccion.queDato")}>
      <label className="flex items-center gap-1.5 text-xs text-fg cursor-pointer h-7">
        <input
          type="radio"
          name="dato-en-mapa"
          checked={metricaMapa === null}
          onChange={() => setDato({ metrica: null })}
        />
        {t("panelesDatos.seleccion.sinDato")}
      </label>
      {deLente.map((d) => (
        <label key={d.kind} className="flex items-center gap-1.5 text-xs text-fg cursor-pointer h-7">
          <input
            type="radio"
            name="dato-en-mapa"
            checked={datoEnMapa === null && metricaMapa?.kind === d.kind}
            onChange={() => {
              const m = d.crear(metricaMapa);
              if (m) setDato({ metrica: m });
            }}
          />
          {d.optionLabel(locale)}
          <EtiquetaBeta dominio={d.dominio} />
        </label>
      ))}
      {datosSeleccion.map((d, i) => {
        const enMapa = datoEnMapa === i;
        return (
          <div key={i} className={cn("flex items-center gap-1.5 rounded", enMapa && "bg-accent/10")}>
            <input
              type="radio"
              name="dato-en-mapa"
              checked={enMapa}
              onChange={() => mostrar(i)}
              aria-label={t("panelesDatos.seleccion.pintarDato", { dato: nombreDato(d, indicadores, locale) })}
              title={t("panelesDatos.seleccion.pintarMapa")}
            />
            <span className="flex-1 min-w-0 [&>span]:w-full">
              <Select
                className="w-full"
                value={valorDeMetrica(d.metrica)}
                onChange={(e) => {
                  const m = metricaDeValor(e.target.value, partidos, formulas);
                  if (m) elegir(i, { metrica: m });
                }}
              >
                <OpcionesDato indicadores={indicadores} formulas={formulas} />
              </Select>
            </span>
            {enMapa && <MapIcon className="h-3.5 w-3.5 shrink-0 text-accent" aria-label={t("panelesDatos.seleccion.enMapa")} />}
            <button
              type="button"
              onClick={() => quitar(i)}
              title={t("panelesDatos.seleccion.quitarSeleccion")}
              aria-label={t("panelesDatos.seleccion.quitarDato", { dato: nombreDato(d, indicadores, locale) })}
              className="shrink-0 text-fg-subtle hover:text-danger px-0.5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
      <span className="flex [&>span]:w-full">
        <Select
          className="w-full text-fg-subtle"
          value=""
          disabled={llena}
          title={llena ? t("panelesDatos.seleccion.llena", { max: MAX_DATOS_SELECCION }) : undefined}
          aria-label={t("panelesDatos.seleccion.anadirAria")}
          onChange={(e) => {
            const m = metricaDeValor(e.target.value, partidos, formulas);
            if (m) anadir(m);
          }}
        >
          <option value="">{t("panelesDatos.seleccion.anadir")}</option>
          <OpcionesDato indicadores={indicadores} formulas={formulas} />
        </Select>
      </span>
    </div>
  );
}
