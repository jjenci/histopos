"use client";

// Un nodo del árbol de linaje, recursivo.
//
// El árbol es la forma honesta de contarlo: un PIB derivado no «viene» de una
// fuente, viene de una fórmula cuyos operandos vienen cada uno de la suya. Aplanar
// eso a una línea obligaría a escoger una de las fuentes y callar las demás.
//
// Los operandos van PLEGADOS por defecto: lo primero que se quiere saber es cómo
// se obtuvo el número, y solo después de dónde salió cada pieza.

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { describirCalculo, type Calculo, type Linaje } from "@/lib/core/linaje";
import { rotuloDeOrigen } from "@/lib/core/origen";
import { cobertura, describirProcedencia } from "@/lib/core/procedencia";
import { etiquetaServidaDeNivel } from "@/lib/core/hierarchy";
import { useAppStore } from "@/lib/store";
import { FichaFuente, FichaSerie } from "./FichaFuente";
import type { Origen } from "@/lib/core/types";
import type { Locale } from "@/lib/i18n";
import { etiquetaUnidad } from "@/lib/i18n/catalogo";
import { conPorcentaje, formatearFijo, formatearNumero } from "@/lib/i18n/formato";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { etiquetaNivel } from "@/lib/map/nombresMapa";
import type { Miembro } from "@/lib/types";

/** Misma paleta que las insignias del Inspector, para que se lean como lo mismo. */
const ORIGEN_TONO: Record<Origen, "neutro" | "aviso" | "error" | "acento"> = {
  real: "neutro",
  transformado: "aviso",
  edit: "error",
  derivada: "acento",
};

function fmt(v: number | null, locale: Locale): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return formatearNumero(v, { maximumFractionDigits: 3 }, locale);
}

/** Una fracción como porcentaje, con los decimales de cada sitio. */
function pct(fraccion: number, decimales: number, locale: Locale): string {
  return conPorcentaje(formatearFijo(fraccion * 100, decimales, locale), locale);
}

/** Cuerpo específico de cada forma de cálculo. */
function CuerpoCalculo({ calculo, profundidad }: { calculo: Calculo; profundidad: number }) {
  const t = useT();
  const locale = useLocale();
  const hierarchy = useAppStore((s) => s.hierarchy);
  switch (calculo.tipo) {
    case "observado":
      if (calculo.serie) return <FichaSerie serie={calculo.serie} />;
      // Un campo de un dominio: la fuente de lo que sirve, sin serie, y hasta dónde llega su traza.
      if (calculo.dominio) {
        return (
          <div className="space-y-1.5">
            {calculo.dominio.fuente ? (
              <FichaFuente fuente={calculo.dominio.fuente} />
            ) : (
              <p className="text-2xs text-fg-subtle">{t(calculo.dominio.claveSinFuente)}</p>
            )}
            <p className="text-2xs text-fg-subtle">{t(calculo.dominio.claveNota)}</p>
          </div>
        );
      }
      return <p className="text-2xs text-fg-subtle">{t("analisis.linaje.sinFuente")}</p>;

    case "derivado_en_origen":
      // El dato existe en la BD como serie propia, así que su ficha (fuente,
      // licencia, captura) es la de la serie derivada: los operandos salieron de
      // esa misma captura. Lo que se añade arriba es la cuenta, para que nadie lea
      // este número como una observación del proveedor.
      return (
        <div className="space-y-1.5">
          <p className="text-2xs">
            <span className="font-mono">= {calculo.formula}</span>
          </p>
          <p className="text-2xs text-fg-muted">
            {t("analisis.linaje.derivadoOrigen", {
              operandos: new Intl.ListFormat(locale, { type: "conjunction" }).format(calculo.operandos),
            })}
            {calculo.factor != null &&
              calculo.factor !== 1 &&
              ` ${t("analisis.linaje.derivadoFactor", { factor: calculo.factor })}`}
          </p>
          {calculo.serie && <FichaSerie serie={calculo.serie} />}
        </div>
      );

    case "reconstruido": {
      const cob = cobertura({ tipo: "reconstruido", ...calculo.detalle });
      // De qué nivel salen las piezas, con el nombre que le da la jerarquía (fase 3, C9c, UI-76: ni
      // un nivel por su nombre); un nivel que no nombra, «sus ubicaciones inferiores».
      const origen = calculo.detalle.nivelOrigen;
      const niveles = origen ? etiquetaServidaDeNivel(hierarchy, origen, "plur")?.toLocaleLowerCase(locale) : null;
      return (
        <div className="space-y-1.5">
          <p className="text-2xs text-fg-muted">
            {calculo.modo === "media_ponderada"
              ? niveles
                ? t("analisis.linaje.reconstruido.promedioDe", { peso: calculo.peso, niveles })
                : t("analisis.linaje.reconstruido.promedioInferiores", { peso: calculo.peso })
              : niveles
                ? t("analisis.linaje.reconstruido.sumaDe", { niveles })
                : t("analisis.linaje.reconstruido.sumaInferiores")}
            {cob !== null && t("analisis.linaje.cobertura", { pct: pct(cob, 0, locale) })}
          </p>
          {calculo.serie && <FichaSerie serie={calculo.serie} />}
        </div>
      );
    }

    case "repartido":
      // Sin nombres inventados: el desglose sale tal cual del sidecar de la ingesta.
      return (
        <div className="space-y-1.5">
          <p className="text-2xs text-fg-muted">
            {t("analisis.linaje.repartidoNota", {
              descripcion: calculo.detalle
                ? describirProcedencia({ tipo: "repartido", ...calculo.detalle }, locale)
                : t("analisis.linaje.repartidoDefecto"),
            })}
          </p>
          {calculo.detalle?.origenes && calculo.detalle.origenes.length > 0 && (
            <ul className="text-2xs text-fg-muted list-disc pl-4">
              {calculo.detalle.origenes.map((o) => (
                <li key={o.entidadId}>
                  {o.valor != null
                    ? t("analisis.linaje.origenPesoDe", {
                        nombre: o.nombre ?? o.codigo,
                        pct: pct(o.peso, 1, locale),
                        valor: fmt(o.valor, locale),
                      })
                    : t("analisis.linaje.origenPeso", { nombre: o.nombre ?? o.codigo, pct: pct(o.peso, 1, locale) })}
                </li>
              ))}
            </ul>
          )}
          {calculo.serie && <FichaSerie serie={calculo.serie} />}
        </div>
      );

    case "aproximado":
      // Existe solo en el escenario: el dato del país de origen, prorrateado por el proxy.
      return (
        <div className="space-y-1.5">
          <p className="text-2xs text-fg-muted">
            {t("analisis.linaje.aproximadoNota", {
              descripcion: describirProcedencia({ tipo: "aproximado", ...calculo.detalle }, locale),
            })}
          </p>
          <ul className="text-2xs text-fg-muted list-disc pl-4">
            {calculo.detalle.piezas.map((p) => (
              <li key={`${p.signo}:${p.miembro.nivel}:${p.miembro.codigo}`}>
                {p.signo < 0 ? "\u2212" : "+"}
                {t("analisis.linaje.piezaCuota", {
                  nombre: p.nombre ?? p.miembro.codigo,
                  pct: pct(p.cuota, 1, locale),
                  origen: p.origen.nombre ?? p.origen.codigo,
                })}
              </li>
            ))}
          </ul>
          {calculo.serie && <FichaSerie serie={calculo.serie} />}
        </div>
      );

    case "agregado":
      return (
        <p className="text-2xs text-fg-muted">
          {calculo.modo === "media_ponderada"
            ? t("analisis.linaje.mediaMiembros", {
                n: calculo.nMiembros,
                nivel: etiquetaNivel(calculo.nivelMiembros, calculo.nivelMiembros, "sing", locale),
                peso: calculo.peso,
              })
            : calculo.modo === "no_agregable"
              ? t("analisis.linaje.noAgregable")
              : t("analisis.linaje.sumaMiembros", {
                  n: calculo.nMiembros,
                  nivel: etiquetaNivel(calculo.nivelMiembros, calculo.nivelMiembros, "sing", locale),
                })}
        </p>
      );

    case "bloqueado":
      return (
        <div className="space-y-1.5">
          <p className="text-2xs text-fg-muted">
            {t("analisis.linaje.bloqueado")}
          </p>
          {calculo.serie && <FichaSerie serie={calculo.serie} />}
        </div>
      );

    case "formula":
      return (
        <div className="space-y-1.5">
          <p className="text-2xs">
            {calculo.formula ? (
              <span className="font-mono">{calculo.formula}</span>
            ) : (
              <span className="text-fg-muted">{t("analisis.linaje.formulaSinRegistro")}</span>
            )}
            {Number.isFinite(calculo.k) && calculo.k !== 1 && (
              <span className="text-fg-subtle">{t("analisis.linaje.constante", { k: calculo.k })}</span>
            )}
          </p>
          {calculo.operandos.length > 0 && (
            <ul className="space-y-1 border-l border-border pl-2">
              {calculo.operandos.map((o) => (
                <li key={o.campo}>
                  <LinajeNodo linaje={o} profundidad={profundidad - 1} />
                </li>
              ))}
            </ul>
          )}
        </div>
      );

    case "editado":
      return (
        <p className="text-2xs text-fg-muted">
          {t(calculo.fijado ? "analisis.linaje.editadoFijado" : "analisis.linaje.editadoLibre")}
        </p>
      );

    case "desconocido":
      return (
        <p className="text-2xs text-fg-subtle">{t("analisis.linaje.desconocido")}</p>
      );
  }
}

export function LinajeNodo({
  linaje,
  profundidad = 3,
  raiz = false,
  nombreDe,
}: {
  linaje: Linaje;
  profundidad?: number;
  raiz?: boolean;
  /** Nombre de un miembro movido por el escenario; sin él se enseña el código. */
  nombreDe?: (m: Miembro) => string;
}) {
  const t = useT();
  const locale = useLocale();
  // La raíz nace desplegada (es lo que se ha ido a mirar); los operandos, plegados.
  const [abierto, setAbierto] = useState(raiz);
  const hayCuerpo = profundidad > 0;

  return (
    <div>
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        disabled={!hayCuerpo}
        aria-expanded={abierto}
        className="flex w-full items-baseline gap-1.5 text-left disabled:cursor-default"
      >
        {hayCuerpo && (
          <span className="text-fg-subtle text-2xs leading-none pt-1">
            {abierto ? "▾" : "▸"}
          </span>
        )}
        <span className={raiz ? "font-semibold" : "font-medium"}>{linaje.etiqueta}</span>
        <span className="num">{fmt(linaje.valor, locale)}</span>
        {linaje.unidad && <span className="text-fg-subtle">{etiquetaUnidad(linaje.unidad, locale)}</span>}
        {linaje.origen !== "real" && (
          <Badge tono={ORIGEN_TONO[linaje.origen]}>{rotuloDeOrigen(linaje.origen, locale)}</Badge>
        )}
      </button>
      {!abierto && (
        <p className="pl-4 text-2xs text-fg-subtle">{describirCalculo(linaje.calculo, locale)}</p>
      )}
      {/* El ajuste del escenario («Mover a otra …») no es un cálculo ni un origen: se
          dice aparte, siempre, porque cambia qué suma la cifra aunque el cálculo sea el
          mismo. Solo lo trae la ubicación tocada (ver `CtxLinaje.reasignacion`). */}
      {linaje.reasignacion && (
        <p className="pl-4 text-2xs text-fg-subtle">
          {t("analisis.linaje.ajustado", {
            lista: [
              ...linaje.reasignacion.entradas.map((m) => `+${nombreDe ? nombreDe(m) : m.codigo}`),
              ...linaje.reasignacion.salidas.map((m) => `\u2212${nombreDe ? nombreDe(m) : m.codigo}`),
            ].join(", "),
          })}
        </p>
      )}
      {abierto && hayCuerpo && (
        <div className="mt-1 pl-4">
          <CuerpoCalculo calculo={linaje.calculo} profundidad={profundidad} />
        </div>
      )}
    </div>
  );
}
