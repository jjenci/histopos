"use client";

// BadgeProcedencia (D8, §5.1): la forma ÚNICA de «¿de dónde sale esta cifra?».
//
// Disparador: ⓘ · [trama] · fuente · periodo · [≈ reconstruido] · [Lock]. A la vista va
// lo que se sabe sin pedir nada (la procedencia territorial que ya trae el dato, la fuente
// y el periodo servidos); el resto —serie, edición, licencia, atribución, linaje— va en la
// ficha, que se pide al abrirla. Mientras nadie la abra, pintar el badge no cuesta una
// petición.
//
// Variantes, por sitio:
//   · `inline`   tras una cifra (los campos del Inspector, su cabecera);
//   · `fila`     la línea de procedencia de una cifra principal (la franja del Inspector,
//                la cabecera de una lista de ubicaciones);
//   · `cabecera` en la cabecera de una columna de la Tabla: compacta (ⓘ, trama y marcas,
//                sin texto), un badge por fuente.
//
// La ficha NO se reimplementa: es la de `LinajePopover` (linaje de un valor, fuentes de
// una serie, fuente de una elección), con la traza de una fórmula (`TrazaFormula`) y el
// texto de la procedencia de `lib/core/procedencia.ts` encima.
//
// Las celdas de la Tabla no llevan disparador: serían cientos de paradas de tabulador, y
// la fuente se declara por columna (ux-workbench). Llevan `MarcasProcedencia`, las mismas
// marcas sin ficha.

import type { KeyboardEvent, MouseEvent } from "react";
import { Lock } from "lucide-react";
import { Popover } from "@/components/ui/Popover";
import MarcaFuente from "@/components/ui/MarcaFuente";
import { cn } from "@/components/ui/cn";
import { useAppStore } from "@/lib/store";
import { etiquetaServidaDeNivel } from "@/lib/core/hierarchy";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { PatronFuente } from "@/lib/core/fuentes";
import type { TrazaFormula as Traza } from "@/lib/core/formula";
import {
  bloqueadoLabel,
  describirProcedencia,
  esBloqueado,
  esDerivadoTerritorial,
  rotuloProcedencia,
  type Procedencia,
} from "@/lib/core/procedencia";
import {
  FichaElectoral,
  FichaLinaje,
  FichaSerieDato,
  TRIGGER,
  type ProcedenciaProps,
  type PropsFichaSerie,
} from "./LinajePopover";
import TrazaFormula from "./TrazaFormula";

export type VarianteBadge = "inline" | "fila" | "cabecera";

/** Qué cuenta la ficha: el linaje de un valor, la serie de una columna o una elección. */
export type FichaProcedencia =
  | { tipo: "valor"; valor: ProcedenciaProps }
  | { tipo: "serie"; serie: PropsFichaSerie }
  | { tipo: "electoral"; eleccionId: string | null; etiqueta?: string };

/**
 * Varias cifras a la vez (la cabecera de una lista): el «≈» con su recuento y la
 * explicación, sin una procedencia concreta que describir.
 */
export interface ResumenProcedencia {
  /** Lo que se ve tras el «≈»: «19 de 19 reconstruidos». */
  rotulo: string;
  /** Lo que explica la ficha. */
  detalle: string;
}

export interface BadgeProcedenciaProps {
  variante?: VarianteBadge;
  /** Qué cifra se describe («PIB», «PIB · Eurostat»): nombra el botón y titula la ficha. */
  etiqueta: string;
  ficha?: FichaProcedencia;
  /** Procedencia territorial del valor: «≈» si es derivada, `Lock` si la licencia la bloquea. */
  procedencia?: Procedencia | null;
  resumen?: ResumenProcedencia;
  /** Nombre legible de la fuente que sirvió la cifra, si se sabe sin pedir nada. */
  fuente?: string | null;
  /** Periodo servido. */
  periodo?: string | null;
  /** Muestra de la trama de la fuente (`null` = primaria, lisa; ausente = sin muestra). */
  trama?: PatronFuente | null;
  /** Traza de una fórmula: va en la ficha, y su bloqueo pone el `Lock`. */
  traza?: Traza | null;
  /** Sin cifra por licencia aunque la procedencia no lo diga. */
  bloqueado?: boolean;
  className?: string;
}

/** Marca ámbar «≈ Reconstruido» / «🔒 sin dato · licencia»: 11 px, con texto, no solo color. */
const CHIP =
  "inline-flex items-center gap-0.5 rounded border border-warning/30 bg-warning/10 px-1 py-px font-medium text-warning";

/** Marca el botón que abre la ficha (ver `abrirConEnter`). */
const ATRIBUTO_DISPARADOR = "data-disparador-procedencia";

/**
 * Enter abre la ficha (§9.2). El navegador ya convierte Enter en un clic sobre un botón;
 * aquí se hace explícito, cancelando el nativo para no abrir y cerrar en el mismo gesto, de
 * modo que la regla no dependa de quién sintetice ese clic. Solo cuenta en el disparador:
 * las teclas pulsadas dentro de la ficha (que vive en un portal) también llegan aquí.
 */
function abrirConEnter(e: KeyboardEvent<HTMLElement>) {
  const objetivo = e.target;
  if (e.key !== "Enter" || !(objetivo instanceof HTMLElement) || !objetivo.hasAttribute(ATRIBUTO_DISPARADOR)) return;
  e.preventDefault();
  objetivo.click();
}

/**
 * El clic no sube: el badge vive en cabeceras que ordenan y en filas que seleccionan, y los
 * clics dentro de la ficha también burbujean por el árbol de React aunque estén en un
 * portal. Las teclas sí suben: `Esc` lo escucha el popover en el documento.
 */
function pararClic(e: MouseEvent<HTMLElement>) {
  e.stopPropagation();
}

export function BadgeProcedencia(props: BadgeProcedenciaProps) {
  const t = useT();
  const locale = useLocale();
  const { variante = "inline", etiqueta, procedencia, resumen, fuente, periodo, trama, traza, className } = props;
  const compacta = variante === "cabecera";
  const rotulo = resumen?.rotulo ?? (esDerivadoTerritorial(procedencia) ? rotuloProcedencia(procedencia, locale) : undefined);
  const bloqueado = !!props.bloqueado || esBloqueado(procedencia) || !!traza?.bloqueada;

  return (
    <span
      className={cn("inline-flex min-w-0", className)}
      onClick={pararClic}
      onKeyDown={abrirConEnter}
      data-testid="badge-procedencia"
      data-variante={variante}
    >
      <Popover content={() => <FichaBadge {...props} />}>
        <button
          type="button"
          data-disparador-procedencia=""
          title={t("procedencia.badge.titulo")}
          className={cn(TRIGGER, "gap-1")}
        >
          <span aria-hidden>ⓘ</span>
          {/* El nombre accesible empieza por el que no se ve y sigue con lo que sí se lee
              (2.5.3, etiqueta en el nombre): «Procedencia de PIB 2022 ≈ Reconstruido». */}
          <span className="sr-only">{t("procedencia.badge.nombre", { etiqueta })}</span>
          {trama !== undefined && <MarcaFuente patron={trama} className="h-2.5 w-2.5" />}
          {!compacta && fuente && (
            <span className={cn("truncate", variante === "fila" ? "max-w-48 text-fg-muted" : "max-w-24")}>
              {fuente}
            </span>
          )}
          {!compacta && periodo && (
            <span className={cn("num", variante === "fila" && "text-fg-muted")}>{periodo}</span>
          )}
          {rotulo &&
            (compacta ? (
              <>
                <span aria-hidden>≈</span>
                <span className="sr-only">{rotulo}</span>
              </>
            ) : (
              <span className={CHIP}>≈ {rotulo}</span>
            ))}
          {bloqueado &&
            (compacta ? (
              <>
                <Lock aria-hidden className="h-3 w-3" />
                <span className="sr-only">{bloqueadoLabel(locale)}</span>
              </>
            ) : (
              <span className={CHIP}>
                <Lock aria-hidden className="h-3 w-3" />
                {bloqueadoLabel(locale)}
              </span>
            ))}
        </button>
      </Popover>
    </span>
  );
}

/** El contenido de la ficha: procedencia y traza encima, y la ficha de `LinajePopover`. */
function FichaBadge({ etiqueta, ficha, procedencia, resumen, traza }: BadgeProcedenciaProps) {
  const locale = useLocale();
  // El nombre de los niveles, el que sirve la jerarquía (la del store, la que pinta el mapa; C9c).
  const hierarchy = useAppStore((s) => s.hierarchy);
  // La ficha de un VALOR ya cuenta su procedencia en el linaje (`LinajeNodo`): repetirla
  // encima sería decirlo dos veces con palabras distintas.
  const texto =
    ficha?.tipo === "valor"
      ? undefined
      : (resumen?.detalle ??
        describirProcedencia(procedencia, locale, (n) => (hierarchy ? etiquetaServidaDeNivel(hierarchy, n, "plur") : null)));
  const rotulo = resumen?.rotulo ?? rotuloProcedencia(procedencia, locale);
  // Las fichas de valor, serie y elección se titulan solas; lo demás, con la etiqueta.
  const titular = !ficha || (ficha.tipo === "serie" && !ficha.serie.etiqueta);
  return (
    <div className="space-y-2" data-testid="ficha-procedencia">
      {titular && <p className="font-semibold">{etiqueta}</p>}
      {texto && (
        <p className="text-2xs leading-snug text-fg-muted">
          {rotulo && <span className="font-medium text-warning">≈ {rotulo}. </span>}
          {texto}
        </p>
      )}
      {traza && <TrazaFormula traza={traza} />}
      {ficha?.tipo === "valor" && <FichaLinaje {...ficha.valor} />}
      {ficha?.tipo === "serie" && <FichaSerieDato {...ficha.serie} />}
      {ficha?.tipo === "electoral" && (
        <FichaElectoral eleccionId={ficha.eleccionId} etiqueta={ficha.etiqueta} />
      )}
    </div>
  );
}

/**
 * Las marcas de procedencia de una cifra SIN ficha: las de las celdas de la Tabla, cuya
 * ficha va en la cabecera de la columna. Mismo vocabulario que el disparador: la trama de
 * la fuente que no es la primaria, el «≈» de lo derivado y el `Lock` de lo bloqueado.
 */
export function MarcasProcedencia({
  procedencia,
  fuente,
  agregado = false,
  bloqueado = false,
}: {
  procedencia?: Procedencia | null;
  /** La celda viene de una fuente que no es la primaria: su nombre y su trama. */
  fuente?: { nombre: string; patron: PatronFuente | null } | null;
  /** La fila es un agregado de sus miembros (el total, un grupo). */
  agregado?: boolean;
  bloqueado?: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const rotulo = esDerivadoTerritorial(procedencia) ? rotuloProcedencia(procedencia, locale) : undefined;
  return (
    <>
      {fuente && (
        <span
          role="img"
          aria-label={t("procedencia.marca.deFuente", { fuente: fuente.nombre })}
          title={t("procedencia.marca.valorDe", { fuente: fuente.nombre })}
          className="inline-flex"
        >
          <MarcaFuente patron={fuente.patron} className="h-2.5 w-2.5" />
        </span>
      )}
      {rotulo && (
        <span role="img" aria-label={t("procedencia.marca.derivado", { rotulo: rotulo.toLowerCase() })}>
          ≈
        </span>
      )}
      {agregado && (
        <span
          role="img"
          aria-label={t("procedencia.marca.agregado")}
          title={t("procedencia.marca.agregado")}
          className="shrink-0 text-2xs text-fg-subtle"
        >
          ≈
        </span>
      )}
      {(bloqueado || esBloqueado(procedencia)) && <Lock aria-hidden className="h-3 w-3 shrink-0" />}
    </>
  );
}
