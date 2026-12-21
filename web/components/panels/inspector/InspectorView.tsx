"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { CeldaEditable, PuntoOrigen } from "@/components/ui/CeldaEditable";
import { IconButton } from "@/components/ui/IconButton";
import { esDerivadoTerritorial } from "@/lib/core/procedencia";
import { Badge } from "@/components/ui/Badge";
import { BadgeProcedencia } from "@/components/procedencia/BadgeProcedencia";
import FranjaCifra, { type FranjaCifraProps } from "@/components/panels/inspector/FranjaCifra";
import { EtiquetaBeta } from "@/components/ui/EtiquetaBeta";
import { huecosInspector, itemKey, RELACION_INFERIORES, RELACIONES_NUCLEO } from "@/lib/core/inspectorFields";
import type { HuecoId, InspectorItem } from "@/lib/core/inspectorFields";
import { getDescriptor } from "@/lib/core/metrics";
import type { QueryMetric } from "@/lib/store/types";
import type { Origen } from "@/lib/core/types";
import type { Fila } from "@/lib/core/fila";
import { INTERFAZ, type InterfazRegistrada } from "@/lib/dominios/interfaz";
import type { ContextoInspector } from "@/lib/dominios/tipos";
import { resultadoDe } from "@/lib/dominios/electoral/tipos";
import { esCodigoHistInterno } from "@/lib/core/tooltip";
import { esClaveEntidad } from "@/lib/core/clave";
import { codigoDeFila, type CodigoConEsquema, type RutaUbicacion } from "@/lib/core/identidadUbicacion";
import { nivelDeAgregado } from "@/lib/core/ambito";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";

// Vista de la ubicación enfocada: cabecera (nombre, ruta, código, navegación) + la SELECCIÓN
// de campos y relaciones que el usuario haya compuesto. Es presentacional: los valores
// ya vienen resueltos por `InspectorPanel` (`valorDe`), que es quien conoce el foco, el
// escenario activo y los indicadores cargados.
//
// Una relación es la del núcleo (las ubicaciones inferiores, que pinta el panel) o una
// sección que registra un dominio encendido (`InterfazDominio.seccionesInspector`): la pinta
// su componente con el contexto del foco, bajo una cabecera común (rótulo, cifra, «beta» si
// el dominio lo está y «×»). Una que nadie registra (la de un dominio apagado) no sale.

/**
 * Candado de «campo principal». Un campo fijado NO se mueve al recalcular: es un dato
 * de entrada del what-if. Solo aparece en campos que participan en alguna relación.
 */
function BotonFijar({
  fijado,
  onClick,
  campo,
}: {
  fijado: boolean;
  onClick: () => void;
  campo: string;
}) {
  const t = useT();
  return (
    <button
      onClick={onClick}
      aria-pressed={fijado}
      title={
        fijado
          ? t("panelesDatos.inspector.vista.fijadoTitulo", { campo })
          : t("panelesDatos.inspector.vista.fijarTitulo", { campo })
      }
      aria-label={
        fijado ? t("panelesDatos.inspector.vista.soltar", { campo }) : t("panelesDatos.inspector.vista.fijar", { campo })
      }
      className={`shrink-0 text-2xs leading-none px-1 ${
        fijado ? "text-accent" : "text-fg-subtle/50 hover:text-fg-subtle"
      }`}
    >
      {fijado ? "🔒" : "🔓"}
    </button>
  );
}

/** Botón «×» que quita un campo o una relación de la vista. */
function BotonQuitar({ onClick, que }: { onClick: () => void; que: string }) {
  const t = useT();
  return (
    <button
      onClick={onClick}
      title={t("panelesDatos.inspector.vista.quitarTitulo", { que })}
      aria-label={t("panelesDatos.inspector.vista.quitar", { que })}
      className="shrink-0 text-fg-subtle hover:text-danger text-xs leading-none px-1"
    >
      ×
    </button>
  );
}

/**
 * Chip «Fijado · × soltar» de un grupo fijado en el Inspector (§6.4): mientras dure, ni el
 * hover ni la selección del mapa lo sustituyen, así que soltarlo es explícito.
 */
export function ChipFijado({ onSoltar }: { onSoltar: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onSoltar}
      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2 py-0.5 text-xs text-fg-muted hover:text-fg focus-visible:foco"
      title={t("inspector.grupo.soltarTitulo")}
    >
      <span className="font-medium text-fg">{t("inspector.grupo.fijado")}</span>
      {" · "}
      <span>{t("inspector.grupo.soltar")}</span>
    </button>
  );
}

/** Entre los pasos de la ruta bajo el nombre («España › Castilla y León › Provincia»). */
const SEPARADOR_RUTA = " › ";

/**
 * El código oficial de la ubicación, con su esquema, a un clic (§6.4: la línea bajo el
 * nombre es la ruta, no el código). La etiqueta, que es también su tooltip, dice el
 * esquema y el código; el clic copia solo el código, que es lo que se pega en otra fuente.
 * Si el navegador niega el portapapeles no hay más que hacer: el código sigue en la etiqueta.
 */
function BotonCopiarCodigo({ codigo }: { codigo: CodigoConEsquema }) {
  const t = useT();
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(codigo.codigo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
    } catch {
      /* sin portapapeles */
    }
  };
  return (
    <IconButton
      size="sm"
      // Sin crecer la fila: el botón (28) se come el aire de la interlínea del nombre (24).
      className="-my-0.5 shrink-0"
      data-testid="inspector-copiar-codigo"
      label={
        copiado
          ? t("inspector.cabecera.codigoCopiado", { codigo: codigo.codigo })
          : t("inspector.cabecera.copiarCodigo", {
              esquema: t(`inspector.cabecera.esquema.${codigo.esquema}`),
              codigo: codigo.codigo,
            })
      }
      icon={copiado ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
      onClick={copiar}
    />
  );
}

/**
 * Una relación de la selección: la del núcleo (las ubicaciones inferiores) o la sección que
 * registra un dominio encendido, bajo la misma cabecera. Una sección con `aplica` que no aplica
 * a esta ubicación se queda en su cabecera y lo dice, sin montar su componente. Una que nadie
 * registra no se pinta.
 */
function SeccionRelacion({
  id,
  secciones,
  ctx,
  renderInferiores,
  onQuitar,
}: {
  id: string;
  secciones: Pick<InterfazRegistrada, "seccionInspector">;
  ctx: ContextoInspector;
  renderInferiores?: () => ReactNode;
  onQuitar: () => void;
}) {
  const t = useT();
  const deDominio = Object.hasOwn(RELACIONES_NUCLEO, id) ? null : secciones.seccionInspector(id);
  if (!deDominio && !Object.hasOwn(RELACIONES_NUCLEO, id)) return null;
  const rotulo = t(deDominio ? deDominio.claveRotulo : RELACIONES_NUCLEO[id].claveRotulo);
  const resumen = deDominio?.resumen?.(ctx.fila) ?? null;
  const aplica = deDominio?.aplica?.(ctx.nivel, ctx.fila) ?? true;
  return (
    <section className="border-b border-border" data-testid={`inspector-seccion-${id}`}>
      <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-1">
        <span className="text-2xs uppercase tracking-wide text-fg-subtle">
          {rotulo}
          {resumen !== null && (
            <span className="ml-1.5 normal-case tracking-normal num text-fg-muted">{resumen}</span>
          )}
          {deDominio && <EtiquetaBeta dominio={deDominio.dominio} />}
        </span>
        <BotonQuitar onClick={onQuitar} que={rotulo} />
      </div>
      {!deDominio ? (
        id === RELACION_INFERIORES ? (renderInferiores?.() ?? null) : null
      ) : aplica ? (
        <deDominio.Componente ctx={ctx} />
      ) : (
        <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.inspector.vista.noAplica")}</p>
      )}
    </section>
  );
}

export interface InspectorViewProps {
  item: Fila | null;
  emptyMessage: string;
  onBack?: () => void;
  backLabel?: string;
  onDrill?: () => void;
  drillLabel?: string;
  /** Selección a pintar (campos y relaciones, en orden). */
  items: InspectorItem[];
  onRemoveItem: (index: number) => void;
  /** Valor ya formateado del campo en el foco (con su unidad si la tiene). */
  valorDe: (m: QueryMetric) => ReactNode;
  /** Etiqueta legible del campo (resuelve el nombre del indicador). */
  labelDe: (m: QueryMetric) => string;
  /** Pista opcional del campo (p. ej. a qué niveles se publica el indicador). */
  hintDe?: (m: QueryMetric) => string | undefined;
  // ── Relaciones entre campos (ver `lib/core/relaciones.ts`) ─────────────────
  /** ¿El campo participa en alguna relación? Solo esos llevan candado y son editables. */
  relacionable?: (m: QueryMetric) => boolean;
  /** ¿Está fijado como principal? */
  fijado?: (m: QueryMetric) => boolean;
  onFijar?: (m: QueryMetric) => void;
  /** Valor numérico crudo del campo (para poblar el input al editar). */
  valorCrudo?: (m: QueryMetric) => number | null;
  /** Confirma la edición del campo; sin esto el campo no es editable. */
  onEditar?: (m: QueryMetric, valor: number) => void;
  /** Procedencia del campo: «edit» (editado) o «derivada» (lo movió una relación). */
  origenDe?: (m: QueryMetric) => Origen;
  /** Identidad aplicada al campo, para el tooltip («= PIB / población»). */
  relacionDe?: (m: QueryMetric) => string | undefined;
  /** Motivo por el que el campo NO se edita en esta ubicación (se enseña al pasar por él). */
  bloqueoDe?: (m: QueryMetric) => string | undefined;
  /**
   * Disparador de la ficha «¿de dónde sale este dato?». Lo aporta el panel porque
   * necesita la ubicación enfocada y la fuente activa, que aquí no se conocen.
   */
  procedenciaDe?: (m: QueryMetric) => ReactNode;
  /** Contenido de la relación «ubicaciones inferiores», la del núcleo (lo aporta el panel:
   *  sabe qué ubicación se enfoca, a qué nivel y qué dato está activo). */
  renderInferiores?: () => ReactNode;
  /**
   * Las secciones registradas por los dominios encendidos; por defecto, las de este build
   * (`INTERFAZ`). Un test pasa las de un registro sintético.
   */
  secciones?: Pick<InterfazRegistrada, "seccionInspector">;
  /**
   * Lo que el panel sabe del foco, para las secciones de los dominios (la fila es `item`). Sin
   * él, el de una ubicación del mapa en `nivelFoco`, sin selección, geometría ni país.
   */
  contexto?: Omit<ContextoInspector, "fila">;
  /** Barra de selecciones predeterminadas + «+ añadir». */
  selector: ReactNode;
  // ── Cabecera (un grupo de ubicaciones se identifica por color, no por código) ──
  /** Punto de color a la izquierda del título. */
  badgeColor?: string;
  /**
   * Sustituye la ruta bajo el nombre: un grupo, una fusión o una circunscripción de fuera
   * se describen de otra manera («5 de 6 ubicaciones con datos»).
   */
  subtitulo?: ReactNode;
  /**
   * Dónde está la ubicación (§6.4): «España › Castilla y León › Provincia». La calcula el
   * panel (`rutaDeUbicacion`), que tiene la jerarquía y los nombres.
   */
  ruta?: RutaUbicacion | null;
  /**
   * El nivel de la ubicación enfocada. Decide el esquema de su código oficial
   * (`codigoConEsquema`): «09» es INE de comunidad o de provincia según el nivel, `ESP`
   * es ISO y `ADM:503` no es nada que se pueda copiar. Sin nivel no se ofrece código.
   */
  nivelFoco?: string | null;
  /** Acción a la derecha de la cabecera (p. ej. «× soltar» el grupo fijado). */
  accionCabecera?: ReactNode;
  /**
   * Lo que los dominios enseñan siempre de la ubicación, encima de los campos
   * (`InterfazDominio.fichaInspector`: el histórico, quién la gobierna y su ficha de
   * `hist.*`). Entra como nodo: lo monta el panel, y esta vista no sabe qué es un polity.
   */
  seccionDominio?: ReactNode;
  /**
   * Líneas que explican lo que las reasignaciones del escenario han hecho a esta
   * ubicación («Incluye Burgos (reasignada en este escenario)»). Salen de
   * `notasReasignacion` y se pintan bajo el badge «≈ Reconstruido»: es ahí donde alguien
   * se pregunta por qué la cifra no es la de la fuente.
   */
  notasReasignacion?: string[];
  /**
   * La cifra principal del dato activo en el foco (§6.4): va tras la cabecera, antes de
   * los campos. Sin dato activo (el escenario electoral manda) no hay franja.
   */
  franja?: FranjaCifraProps | null;
}

export default function InspectorView({
  item,
  emptyMessage,
  onBack,
  backLabel,
  onDrill,
  drillLabel,
  items,
  onRemoveItem,
  valorDe,
  labelDe,
  hintDe,
  relacionable,
  fijado,
  onFijar,
  valorCrudo,
  onEditar,
  origenDe,
  relacionDe,
  bloqueoDe,
  procedenciaDe,
  renderInferiores,
  secciones = INTERFAZ,
  contexto,
  selector,
  badgeColor,
  subtitulo,
  ruta,
  nivelFoco,
  accionCabecera,
  seccionDominio,
  notasReasignacion,
  franja,
}: InspectorViewProps) {
  const t = useT();
  const locale = useLocale();
  // El resultado electoral de la ubicación, si la fila lo trae: su procedencia dice si es
  // un agregado de sus ubicaciones inferiores.
  const resultado = item ? resultadoDe(item) : null;

  // Sin foco se sigue ofreciendo el selector: el usuario puede preparar qué quiere ver
  // antes de pasar el cursor por el mapa.
  // «Volver» no depende de la ficha: tras entrar en un país cuyas divisiones no tienen ubicación por
  // defecto (Francia por regiones), el Inspector queda sin ficha y tiene que poder volver igual que
  // con una (fase 3, C12b, ronda 1).
  const botonVolver = onBack && (
    <button onClick={onBack} className="text-left text-xs text-fg-muted hover:text-fg px-4 pt-3 shrink-0">
      ← {backLabel ?? t("panelesDatos.inspector.volver.defecto")}
    </button>
  );

  if (!item) {
    return (
      <aside className="flex flex-col h-full overflow-hidden">
        {botonVolver}
        {/* La acción de cabecera se pinta también sin foco: si el Inspector está
            fijado en un grupo vacío, «× soltar» tiene que seguir al alcance. */}
        {accionCabecera && (
          <div className="shrink-0 flex justify-end px-4 pt-3">{accionCabecera}</div>
        )}
        <div className="shrink-0">{selector}</div>
        <p className="p-4 text-sm text-fg-subtle">{emptyMessage}</p>
      </aside>
    );
  }

  // Los campos se agrupan en una sola rejilla (etiqueta · valor · ×) mientras sean
  // consecutivos; una relación corta el grupo y abre su propio bloque.
  const bloques: Array<
    | { tipo: "campos"; campos: Array<{ index: number; metrica: QueryMetric }> }
    | { tipo: "relacion"; index: number; relacion: InspectorItem & { tipo: "relacion" } }
    | { tipo: "huecos"; huecos: Array<{ index: number; id: HuecoId }> }
  > = [];
  for (const [index, it] of items.entries()) {
    if (it.tipo === "campo") {
      const ultimo = bloques[bloques.length - 1];
      if (ultimo && ultimo.tipo === "campos") ultimo.campos.push({ index, metrica: it.metrica });
      else bloques.push({ tipo: "campos", campos: [{ index, metrica: it.metrica }] });
    } else if (it.tipo === "hueco") {
      const ultimo = bloques[bloques.length - 1];
      if (ultimo && ultimo.tipo === "huecos") ultimo.huecos.push({ index, id: it.id });
      else bloques.push({ tipo: "huecos", huecos: [{ index, id: it.id }] });
    } else {
      bloques.push({ tipo: "relacion", index, relacion: it });
    }
  }

  // La línea bajo el nombre: sus ancestros y su nivel. Una entidad histórica sin ISO-3 no es un
  // país de hoy: se dice qué es en vez de su nivel en el mapa. Desde C3 se nombra por su clave
  // (`id:N`) sin código para mostrar (un país de hoy lleva su ISO-3; una división, el suyo).
  const sinCodigoQueMostrar = esClaveEntidad(item.clave) && !item.codigoMostrar;
  const rotuloNivel = esCodigoHistInterno(item.clave) || sinCodigoQueMostrar
    ? t("inspector.cabecera.entidadHistorica")
    : ruta?.nivel
      ? etiquetaCatalogo("nivel", nivelDeAgregado(item.clave) ?? nivelFoco, "label_sing", ruta.nivel, locale)
      : null;
  const nombreItem = item.nombre;
  const huecos = huecosInspector(locale);
  // Lo que las secciones de los dominios saben del foco.
  const ctx: ContextoInspector = {
    foco: "ubicacion",
    nivel: nivelFoco ?? null,
    nivelVista: nivelFoco ?? "",
    codigoMapa: item.clave,
    seleccionado: null,
    geom: null,
    codigoPais: null,
    interpretacion: false,
    ...contexto,
    fila: item,
  };
  const textoRuta = [...(ruta?.ancestros ?? []), ...(rotuloNivel ? [rotuloNivel] : [])].join(SEPARADOR_RUTA);
  const codigo = codigoDeFila(item, nivelFoco);

  return (
    <aside className="flex flex-col h-full overflow-hidden">
      {botonVolver}
      <header className="px-4 pt-2 pb-3 border-b border-border shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {badgeColor && (
            <span
              className="block w-3 h-3 rounded-full shrink-0"
              style={{ background: badgeColor }}
              aria-hidden
            />
          )}
          <h2 className="text-lg font-semibold tracking-tight truncate text-fg">{nombreItem}</h2>
          {codigo && <BotonCopiarCodigo codigo={codigo} />}
          {accionCabecera && <span className="ml-auto shrink-0">{accionCabecera}</span>}
        </div>
        <div className="flex items-center justify-between gap-2 mt-0.5">
          <p className="min-w-0 text-2xs text-fg-subtle flex items-center gap-1.5">
            {/* Dónde está y qué es, no su código: el código no siempre es INE (España es
                `ES`, ISO; un país del mundo, su ISO-3; una división, un id interno) y
                quien lo necesita lo copia con el botón de al lado del nombre. */}
            {subtitulo ??
              (textoRuta && (
                <span className="truncate" title={textoRuta} data-testid="inspector-ruta">
                  {textoRuta}
                </span>
              ))}
            {/* El resultado de esta ubicación no es un dato propio sino el agregado
                de sus ubicaciones inferiores (CCAA compuesta de provincias, grupo…). */}
            {resultado && esDerivadoTerritorial(resultado.procedencia) && (
              <BadgeProcedencia etiqueta={nombreItem} procedencia={resultado.procedencia} />
            )}
          </p>
          {onDrill && (
            <button onClick={onDrill} className="text-xs text-accent hover:underline underline-offset-2">
              {drillLabel ?? t("panelesDatos.inspector.ver.defecto")} →
            </button>
          )}
        </div>
        {/* Discreto a propósito: es una precisión de la cifra, no una alerta. */}
        {notasReasignacion && notasReasignacion.length > 0 && (
          <ul className="mt-1 space-y-0.5" aria-label={t("panelesDatos.inspector.vista.reasignaciones")}>
            {notasReasignacion.map((n) => (
              <li key={n} className="text-2xs leading-snug text-fg-subtle">
                {n}
              </li>
            ))}
          </ul>
        )}
      </header>

      {franja && <FranjaCifra {...franja} />}

      <div className="shrink-0">{selector}</div>

      <div className="flex-1 overflow-y-auto">
        {seccionDominio}
        {items.length === 0 && (
          <p className="px-4 py-4 text-xs text-fg-subtle">{t("panelesDatos.inspector.vista.vacia")}</p>
        )}
        {bloques.map((b, i) =>
          b.tipo === "huecos" ? (
            // Lo que la vista NO puede enseñar porque no hay fuente: se dice, no se calla.
            <div
              key={`huecos-${i}`}
              className="px-4 py-3 border-b border-border space-y-2 text-xs"
              data-testid="inspector-huecos"
            >
              {b.huecos.map(({ index, id }) => (
                <div key={id} data-testid={`inspector-hueco-${id}`}>
                  <div className="flex items-center gap-2">
                    <span className="text-fg-subtle flex-1 truncate">{huecos[id].label}</span>
                    <Badge tono="apagado" title={t("panelesDatos.inspector.vista.sinFuenteTitulo")}>
                      {t("panelesDatos.inspector.vista.sinFuente")}
                    </Badge>
                    <BotonQuitar onClick={() => onRemoveItem(index)} que={huecos[id].label} />
                  </div>
                  <p className="mt-0.5 text-2xs leading-snug text-fg-subtle">{huecos[id].motivo}</p>
                </div>
              ))}
            </div>
          ) : b.tipo === "campos" ? (
            <div key={`campos-${i}`} className="px-4 py-3 border-b border-border grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-2 gap-y-1 text-xs items-center">
              {b.campos.map(({ index, metrica }) => {
                const label = labelDe(metrica);
                const formula = relacionDe?.(metrica);
                // El tooltip suma la pista del dato y la identidad que lo ata a los demás.
                const hint = [hintDe?.(metrica), formula].filter(Boolean).join(" · ") || undefined;
                const origen = origenDe?.(metrica) ?? "real";
                const esRelacionable = relacionable?.(metrica) ?? false;
                const editable = esRelacionable && !!onEditar;
                return (
                  <div key={itemKey({ tipo: "campo", metrica })} className="contents">
                    <span className="text-fg-subtle truncate flex items-center gap-1.5" title={hint}>
                      <PuntoOrigen
                        origen={origen}
                        title={
                          origen === "derivada"
                            ? formula
                              ? t("panelesDatos.inspector.vista.valorRecalculadoCon", { formula })
                              : t("panelesDatos.inspector.vista.valorRecalculado")
                            : t("panelesDatos.inspector.vista.valorEditado")
                        }
                      />
                      {label}
                    </span>
                    {esRelacionable && onFijar ? (
                      <BotonFijar
                        fijado={fijado?.(metrica) ?? false}
                        onClick={() => onFijar(metrica)}
                        campo={label}
                      />
                    ) : (
                      <span />
                    )}
                    {editable ? (
                      <CeldaEditable
                        valor={valorCrudo?.(metrica) ?? null}
                        onCommit={(v) => onEditar(metrica, v)}
                        title={hint}
                        campo={label}
                        // Un campo bloqueado dice por qué en vez de aceptar un número
                        // que no movería ninguna cifra (p. ej. el censo de una CCAA).
                        bloqueado={bloqueoDe?.(metrica)}
                        porcentaje={getDescriptor(metrica).tipo === "porcentaje"}
                      >
                        {valorDe(metrica)}
                      </CeldaEditable>
                    ) : (
                      <span className="text-right num text-fg" title={hint}>
                        {valorDe(metrica)}
                      </span>
                    )}
                    {procedenciaDe?.(metrica) ?? <span />}
                    <BotonQuitar onClick={() => onRemoveItem(index)} que={label} />
                  </div>
                );
              })}
            </div>
          ) : (
            <SeccionRelacion
              key={itemKey(b.relacion)}
              id={b.relacion.relacion}
              secciones={secciones}
              ctx={ctx}
              renderInferiores={renderInferiores}
              onQuitar={() => onRemoveItem(b.index)}
            />
          ),
        )}
      </div>
    </aside>
  );
}
