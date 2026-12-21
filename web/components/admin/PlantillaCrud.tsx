"use client";

// ─────────────────────────────────────────────────────────────────────────────
// La plantilla CRUD de Administración (docs/diseno-producto.md §6.11): una lista densa
// a la izquierda y el detalle a la derecha, con su propia ruta.
//
// - Lista: búsqueda en `?q=` y orden en `?orden=` (`-columna` = descendente), los dos en
//   la URL y en cada enlace, así que una búsqueda se comparte y sobrevive a abrir un
//   detalle. «Nuevo» abre el alta en `?nuevo=1`.
// - Detalle: `/admin/<entidad>/<id>`. Validación en línea al salir de cada campo;
//   «Guardar» deshabilitado CON motivo (§5.1: «Faltan 2 campos obligatorios»); borrar
//   pide confirmación de peligro con el impacto, y si algo impide borrar, el botón lo
//   dice en vez de abrir un diálogo que no podría confirmarse.
// - Éxito y fallo, con aviso (toast). Una edición se puede deshacer 10 s (la API lo
//   permite: es volver a guardar lo de antes); un alta o un borrado, no.
//
// Cada entidad (`PartidosAdmin`, …) pone sus datos, columnas, campos y llamadas; aquí no
// se sabe nada de partidos ni de bloques.
// ─────────────────────────────────────────────────────────────────────────────

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Link, useLocale, useRouter, useT, type TFn } from "@/lib/i18n/navegacion";
import { useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  CircleAlert,
  Inbox,
  MousePointerClick,
  Plus,
  Search,
  SearchX,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/components/ui/cn";
import { avisar } from "@/lib/store/toastSlice";
import { t as tBase, type ClaveI18n, type Locale } from "@/lib/i18n";
import { formatearNumero } from "@/lib/i18n/formato";
import type { TemaMapa } from "@/lib/map/tokensMapa";
import { CONTRASTE_MINIMO_COLOR, contrasteEnTemas } from "./contrasteColor";
import type { EntidadAdmin } from "./secciones";

// ── Tipos que rellena cada entidad ───────────────────────────────────────────

/** El formulario, como texto: lo que hay en cada campo. Cada entidad lo convierte al guardar. */
export type Borrador<K extends string> = Record<K, string>;

export interface ColumnaCrud<T> {
  clave: string;
  etiqueta: string;
  /** Por lo que se ordena (y lo que se pinta si no hay `celda`). */
  valor: (fila: T) => string | number;
  celda?: (fila: T) => ReactNode;
  /** Cifra: a la derecha y con `num`. */
  numerica?: boolean;
  /** Código o identificador: monoespaciada. */
  mono?: boolean;
}

/** Lo que recibe un control propio (`tipo: "propio"`): el valor como texto y cómo cambiarlo. */
export interface ControlPropio {
  /** Para el primer control del grupo: lo nombra la leyenda del campo. */
  id: string;
  valor: string;
  alCambiar: (valor: string) => void;
  alSalir: () => void;
  /** `aria-describedby` de la ayuda y el error del campo. */
  describe?: string;
}

export interface CampoCrud<K extends string> {
  clave: K;
  etiqueta: string;
  /**
   * `propio`: un grupo de controles que pinta la entidad (`control`), con el valor codificado
   * como texto (lo que guarda el borrador); va en un `fieldset` con la etiqueta de leyenda.
   */
  tipo?: "texto" | "area" | "numero" | "color" | "seleccion" | "propio";
  obligatorio?: boolean;
  /** El identificador: se escribe al dar de alta y luego es de solo lectura. */
  soloAlta?: boolean;
  /** Longitud máxima (la misma que valida la API). */
  maximo?: number;
  /** Lo tecleado, normalizado al momento (mayúsculas en una sigla, minúsculas en un id). */
  normalizar?: (valor: string) => string;
  /** El error de formato, o `null`. Solo se llama con el campo no vacío y ya recortado. */
  validar?: (valor: string, borrador: Borrador<K>) => string | null;
  opciones?: readonly { valor: string; etiqueta: string }[];
  ayuda?: string;
  ejemplo?: string;
  mono?: boolean;
  /**
   * Si el campo cuenta con lo que hay en el formulario (el peso, solo con media ponderada).
   * Oculto no se pinta, no es obligatorio, no da error y no cuenta como cambio. Sin esto, siempre.
   */
  visible?: (borrador: Borrador<K>) => boolean;
  /** El control de un campo `propio`. */
  control?: (p: ControlPropio) => ReactNode;
}

/** Lo que pierde quien borra: se ve en el detalle («Uso») y en el diálogo de borrado. */
export interface ImpactoCrud {
  resumen: string;
  /** Si impide borrar, por qué: el botón «Borrar» sale deshabilitado con este motivo. */
  bloquea?: string;
  /** Lo que se cuenta en el diálogo de peligro cuando sí se puede borrar. */
  aviso: string;
}

export interface TextosCrud {
  /** El nombre de la lista («Partidos»): título accesible de la tabla. */
  titulo: string;
  /** «Nuevo partido»: nombre del botón «Nuevo» y título del alta. */
  nuevo: string;
  /** Etiqueta y ejemplo del buscador. */
  buscar: string;
  /** La lista no tiene nada (sin búsqueda). */
  vacio: string;
  borrarTitulo: (nombre: string) => string;
}

export interface PlantillaCrudProps<T, K extends string> {
  entidad: EntidadAdmin;
  textos: TextosCrud;
  /** `undefined` mientras carga. */
  filas: readonly T[] | undefined;
  errorCarga?: unknown;
  /** Vuelve a pedir la lista tras un fallo de carga. */
  recargar: () => void;
  /** Invalida (y espera) lo que cambia al guardar o borrar. */
  refrescar: () => Promise<unknown>;
  idDe: (fila: T) => string;
  /** Contra qué se busca: se ignoran mayúsculas y tildes. */
  textoBusqueda: (fila: T) => string;
  /** La primera es el enlace al detalle. */
  columnas: readonly ColumnaCrud<T>[];
  ordenPorDefecto: string;
  /** El `[id]` de la ruta, si hay detalle abierto. */
  idSeleccionado?: string;
  campos: readonly CampoCrud<K>[];
  /** El formulario de una fila (`null`: el del alta, con sus valores por defecto). */
  borradorDe: (fila: T | null) => Borrador<K>;
  /** Cómo se llama lo que hay en el formulario («PSOE»), para títulos y avisos. */
  nombreDe: (borrador: Borrador<K>) => string;
  /** Alta (`original` = `null`) o edición. Devuelve el id de lo guardado. */
  guardar: (borrador: Borrador<K>, original: T | null) => Promise<string>;
  borrar?: (fila: T) => Promise<void>;
  impacto?: (fila: T) => ImpactoCrud;
  /** Si no se pueden crear desde aquí, por qué («Nuevo» sale deshabilitado con este motivo). */
  motivoNoCrear?: string;
  /** Una línea bajo el título del detalle. */
  nota?: string;
  /** Lo que el detalle de una fila añade debajo del formulario (las familias de un bloque). */
  extra?: (fila: T) => ReactNode;
}

// ── Piezas sueltas que usan también las entidades ────────────────────────────

/** Caja de texto, selector y área de los formularios de Administración (alto `md`, §4.4). */
export const CLASE_CONTROL =
  "h-8 w-full min-w-0 rounded-md border border-border-control bg-surface-1 px-2 text-xs text-fg placeholder:text-fg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60";

/** Una muestra de color con su código, para las celdas de la lista. */
export function MuestraColor({ color }: { color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden
        className="inline-block h-3 w-5 shrink-0 rounded-xs border border-border-strong"
        style={{ backgroundColor: color }}
      />
      <span className="font-mono text-fg-muted">{color}</span>
    </span>
  );
}

/** «PP, VOX, CS» o, si son muchas, «PP, VOX, CS, JxCat, ERC y 7 más». */
export function enumerar(lista: readonly string[], maximo = 5, locale: Locale = "es"): string {
  if (lista.length <= maximo) return lista.join(", ");
  return tBase("admin.crud.yMas", { lista: lista.slice(0, maximo).join(", "), n: lista.length - maximo }, locale);
}

/** Lo que se busca y donde se busca, sin mayúsculas ni tildes. */
export function normalizarBusqueda(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

// ── URL ──────────────────────────────────────────────────────────────────────

const PARAM_BUSQUEDA = "q";
const PARAM_ORDEN = "orden";
const PARAM_NUEVO = "nuevo";

/** Lo que dura el aviso con «Deshacer» (§6.11). */
export const DURACION_DESHACER_MS = 10_000;

/** `/admin/<entidad>[/<id>]` con la búsqueda y el orden (y lo que se añada). */
function hrefAdmin(entidad: EntidadAdmin, id: string | null, q: string, orden: string, extra?: Record<string, string>) {
  const p = new URLSearchParams();
  if (q) p.set(PARAM_BUSQUEDA, q);
  if (orden) p.set(PARAM_ORDEN, orden);
  for (const [k, v] of Object.entries(extra ?? {})) p.set(k, v);
  const consulta = p.toString();
  return `/admin/${entidad}${id === null ? "" : `/${encodeURIComponent(id)}`}${consulta ? `?${consulta}` : ""}`;
}

/** Cambia parámetros de la URL actual SIN navegar: Next sincroniza `useSearchParams`. */
function reescribirUrl(cambios: Record<string, string>) {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(cambios)) {
    if (v) p.set(k, v);
    else p.delete(k);
  }
  const consulta = p.toString();
  window.history.replaceState(null, "", `${window.location.pathname}${consulta ? `?${consulta}` : ""}`);
}

interface Orden {
  clave: string;
  desc: boolean;
}

function leerOrden(crudo: string, columnas: readonly { clave: string }[], porDefecto: string): Orden {
  const desc = crudo.startsWith("-");
  const clave = desc ? crudo.slice(1) : crudo;
  return columnas.some((c) => c.clave === clave) ? { clave, desc } : { clave: porDefecto, desc: false };
}

/** El orden como va en la URL; vacío si es el de por defecto (la URL más corta). */
function textoOrden(o: Orden, porDefecto: string): string {
  if (o.clave === porDefecto && !o.desc) return "";
  return `${o.desc ? "-" : ""}${o.clave}`;
}

function comparar(a: string | number, b: string | number, locale: Locale): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), locale, { sensitivity: "base", numeric: true });
}

// ── Foco tras una navegación propia ─────────────────────────────────────────
//
// Abrir un detalle desde la lista cambia de página (de `[entidad]` a `[entidad]/[id]`) y
// la plantilla se vuelve a montar: el enlace pulsado desaparece y el foco se iría al
// `body`. Quien navega deja dicho aquí adónde llevarlo, y lo recoge quien se monta.
let focoPendiente: "detalle" | "busqueda" | null = null;

const esClicNormal = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

const detalleError = (e: unknown, t: TFn) => (e instanceof Error && e.message ? e.message : t("admin.crud.falloDesconocido"));

// ── La plantilla ─────────────────────────────────────────────────────────────

export function PlantillaCrud<T, K extends string>(props: PlantillaCrudProps<T, K>) {
  const { entidad, textos, filas, columnas, idDe, idSeleccionado, motivoNoCrear } = props;
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const sp = useSearchParams();
  const [q, setQ] = useState(() => sp.get(PARAM_BUSQUEDA) ?? "");
  const [ordenCrudo, setOrdenCrudo] = useState(() => sp.get(PARAM_ORDEN) ?? "");
  const busqueda = useRef<HTMLInputElement>(null);

  // Atrás y adelante entre dos entradas de la misma página (dos detalles): manda la URL.
  useEffect(() => {
    const alVolver = () => {
      const p = new URLSearchParams(window.location.search);
      setQ(p.get(PARAM_BUSQUEDA) ?? "");
      setOrdenCrudo(p.get(PARAM_ORDEN) ?? "");
    };
    window.addEventListener("popstate", alVolver);
    return () => window.removeEventListener("popstate", alVolver);
  }, []);

  useEffect(() => {
    if (focoPendiente !== "busqueda") return;
    focoPendiente = null;
    busqueda.current?.focus();
  }, []);

  const orden = leerOrden(ordenCrudo, columnas, props.ordenPorDefecto);
  const ordenUrl = textoOrden(orden, props.ordenPorDefecto);
  const nuevo = !idSeleccionado && !motivoNoCrear && sp.get(PARAM_NUEVO) !== null;

  const hrefLista = hrefAdmin(entidad, null, q, ordenUrl);
  const hrefDetalle = (id: string) => hrefAdmin(entidad, id, q, ordenUrl);

  const buscar = (valor: string) => {
    setQ(valor);
    reescribirUrl({ [PARAM_BUSQUEDA]: valor });
  };

  const ordenar = (clave: string) => {
    const siguiente: Orden = { clave, desc: orden.clave === clave ? !orden.desc : false };
    const texto = textoOrden(siguiente, props.ordenPorDefecto);
    setOrdenCrudo(texto);
    reescribirUrl({ [PARAM_ORDEN]: texto });
  };

  const abrirNuevo = () => {
    focoPendiente = "detalle";
    router.push(hrefAdmin(entidad, null, q, ordenUrl, { [PARAM_NUEVO]: "1" }), { scroll: false });
  };

  // Al montarse (o al cambiar de seleccionada), la fila elegida a la vista: volver de un
  // detalle no deja la lista en lo alto con la fila perdida doscientas filas más abajo.
  const alMontarSeleccionada = useCallback((fila: HTMLTableRowElement | null) => {
    fila?.scrollIntoView?.({ block: "nearest" });
  }, []);

  const aguja = normalizarBusqueda(q);
  const columnaOrden = columnas.find((c) => c.clave === orden.clave) ?? columnas[0];
  const visibles = (filas ?? [])
    .filter((f) => !aguja || normalizarBusqueda(props.textoBusqueda(f)).includes(aguja))
    .sort((a, b) => {
      const r = comparar(columnaOrden.valor(a), columnaOrden.valor(b), locale) || comparar(idDe(a), idDe(b), locale);
      return orden.desc ? -r : r;
    });

  const seleccionada = idSeleccionado !== undefined ? filas?.find((f) => idDe(f) === idSeleccionado) : undefined;

  let detalle: ReactNode;
  if (nuevo) {
    detalle = (
      <DetalleCrud key="nuevo" config={props} original={null} hrefLista={hrefLista} hrefDetalle={hrefDetalle} />
    );
  } else if (idSeleccionado !== undefined && seleccionada) {
    detalle = (
      <DetalleCrud
        key={idSeleccionado}
        config={props}
        original={seleccionada}
        hrefLista={hrefLista}
        hrefDetalle={hrefDetalle}
      />
    );
  } else if (idSeleccionado !== undefined && !filas && !props.errorCarga) {
    detalle = <EsqueletoDetalle />;
  } else if (idSeleccionado !== undefined && filas) {
    detalle = (
      <CajaDetalle>
        <EmptyState
          icon={SearchX}
          title={t("admin.crud.noExiste", { id: idSeleccionado })}
          hint={t("admin.crud.noExistePista")}
          action={<EnlaceBoton href={hrefLista}>{t("admin.crud.volver")}</EnlaceBoton>}
        />
      </CajaDetalle>
    );
  } else {
    detalle = (
      <CajaDetalle>
        <EmptyState
          icon={MousePointerClick}
          title={t("admin.crud.elige")}
          hint={motivoNoCrear ? undefined : t("admin.crud.eligePista")}
        />
      </CajaDetalle>
    );
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)]">
      <section aria-label={textos.titulo} className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle"
            />
            <input
              ref={busqueda}
              type="search"
              value={q}
              onChange={(e) => buscar(e.target.value)}
              aria-label={textos.buscar}
              placeholder={textos.buscar}
              className={cn(CLASE_CONTROL, "pl-7")}
            />
          </div>
          <Button variant="primary" aria-label={textos.nuevo} motivoDeshabilitado={motivoNoCrear} onClick={abrirNuevo}>
            <Plus aria-hidden className="h-3.5 w-3.5" />
            {t("admin.crud.nuevo")}
          </Button>
          <p role="status" className="num min-w-24 text-xs text-fg-muted">
            {filas ? t("admin.crud.resultados", { count: visibles.length, n: formatearNumero(visibles.length, undefined, locale) }) : ""}
          </p>
        </div>

        {props.errorCarga ? (
          <div className="rounded-md border border-border bg-surface-1">
            <EmptyState
              icon={CircleAlert}
              title={t("admin.crud.falloCarga")}
              hint={detalleError(props.errorCarga, t)}
              action={
                <Button size="sm" onClick={props.recargar}>
                  {t("admin.crud.reintentar")}
                </Button>
              }
            />
          </div>
        ) : !filas ? (
          <div
            role="status"
            aria-busy="true"
            aria-label={t("admin.crud.cargando")}
            className="flex flex-col gap-1 rounded-md border border-border bg-surface-1 p-2"
          >
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-5 w-full" />
            ))}
          </div>
        ) : filas.length === 0 ? (
          <div className="rounded-md border border-border bg-surface-1">
            <EmptyState icon={Inbox} title={textos.vacio} />
          </div>
        ) : visibles.length === 0 ? (
          <div className="rounded-md border border-border bg-surface-1">
            <EmptyState
              icon={SearchX}
              title={t("admin.crud.sinResultados", { q: q.trim() })}
              hint={t("admin.crud.sinResultadosPista")}
              action={
                <Button size="sm" onClick={() => buscar("")}>
                  {t("admin.crud.borrarBusqueda")}
                </Button>
              }
            />
          </div>
        ) : (
          <div className="overflow-auto rounded-md border border-border bg-surface-1 lg:max-h-[calc(100vh-11rem)]">
            <table className="w-full border-collapse text-xs">
              <caption className="sr-only">{textos.titulo}</caption>
              <thead>
                <tr>
                  {columnas.map((c) => {
                    const activa = c.clave === orden.clave;
                    const Icono = !activa ? ArrowUpDown : orden.desc ? ArrowDown : ArrowUp;
                    return (
                      <th
                        key={c.clave}
                        scope="col"
                        aria-sort={activa ? (orden.desc ? "descending" : "ascending") : undefined}
                        className={cn(
                          "sticky top-0 z-10 border-b border-border bg-surface-1 px-2 py-1 font-medium text-fg-muted",
                          c.numerica ? "text-right" : "text-left",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => ordenar(c.clave)}
                          className={cn(
                            "inline-flex h-6 items-center gap-1 rounded-sm hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
                            activa && "text-fg",
                          )}
                        >
                          {c.etiqueta}
                          <Icono aria-hidden className={cn("h-3 w-3", !activa && "text-fg-subtle")} />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {visibles.map((f) => {
                  const id = idDe(f);
                  const sel = id === idSeleccionado;
                  const href = hrefDetalle(id);
                  return (
                    <tr
                      key={id}
                      ref={sel ? alMontarSeleccionada : undefined}
                      onClick={(e) => {
                        // Comodidad del ratón: toda la fila abre el detalle. Con teclado, el enlace.
                        if ((e.target as HTMLElement).closest("a, button, input, select, textarea")) return;
                        if (!sel) focoPendiente = "detalle";
                        router.push(href, { scroll: false });
                      }}
                      className={cn(
                        "h-7 cursor-pointer border-b border-border last:border-b-0",
                        sel ? "bg-accent-soft" : "hover:bg-surface-2",
                      )}
                    >
                      {columnas.map((c, i) => {
                        const contenido = c.celda ? c.celda(f) : c.valor(f);
                        return (
                          <td
                            key={c.clave}
                            className={cn(
                              "px-2 py-1 align-middle",
                              c.numerica && "num text-right",
                              c.mono && "font-mono",
                              i > 0 && "text-fg-muted",
                            )}
                          >
                            {i === 0 ? (
                              <Link
                                href={href}
                                scroll={false}
                                prefetch={false}
                                aria-current={sel ? "page" : undefined}
                                onClick={(e) => {
                                  if (!sel && esClicNormal(e)) focoPendiente = "detalle";
                                }}
                                className={cn(
                                  "rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
                                  sel ? "font-semibold text-accent" : "font-medium text-fg hover:underline",
                                )}
                              >
                                {contenido}
                              </Link>
                            ) : (
                              contenido
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">{detalle}</div>
    </div>
  );
}

// ── El detalle ───────────────────────────────────────────────────────────────

function CajaDetalle({ children }: { children: ReactNode }) {
  return <div className="rounded-md border border-border bg-surface-1">{children}</div>;
}

/** Un enlace con aspecto de botón (`default`, `sm`). */
function EnlaceBoton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      className="inline-flex h-7 items-center rounded-md border border-border bg-surface-2 px-2 text-xs font-medium text-fg hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
    >
      {children}
    </Link>
  );
}

function EsqueletoDetalle() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3 rounded-md border border-border bg-surface-1 p-3">
      <Skeleton className="h-5 w-1/2" />
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-8 w-full" />
      ))}
    </div>
  );
}

/** El armazón mientras la página espera a `useSearchParams` (Suspense del prerender). */
export function EsqueletoCrud() {
  return (
    <div aria-busy="true" className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)]">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-full" />
        <div className="flex flex-col gap-1 rounded-md border border-border bg-surface-1 p-2">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-5 w-full" />
          ))}
        </div>
      </div>
      <EsqueletoDetalle />
    </div>
  );
}

/** ¿Cuenta el campo con este formulario? */
function esVisible<K extends string>(c: CampoCrud<K>, b: Borrador<K>): boolean {
  return c.visible ? c.visible(b) : true;
}

/**
 * Lo que se compara para saber si hay cambios: los valores recortados, en el orden de los
 * campos. Un campo oculto no cuenta (su valor no se guarda).
 */
function huella<K extends string>(b: Borrador<K>, campos: readonly CampoCrud<K>[]): string {
  return campos.map((c) => (esVisible(c, b) ? (b[c.clave] ?? "").trim() : "\u0001")).join("\u0000");
}

function recortar<K extends string>(b: Borrador<K>, campos: readonly CampoCrud<K>[]): Borrador<K> {
  const r = { ...b };
  for (const c of campos) r[c.clave] = (b[c.clave] ?? "").trim();
  return r;
}

function errorDe<K extends string>(campo: CampoCrud<K>, b: Borrador<K>, t: TFn): string | null {
  const valor = (b[campo.clave] ?? "").trim();
  if (!valor) return campo.obligatorio ? t("admin.crud.validacion.obligatorio") : null;
  if (campo.maximo !== undefined && valor.length > campo.maximo) {
    return t("admin.crud.validacion.largo", { max: campo.maximo });
  }
  if (campo.tipo === "numero" && !/^-?\d+$/.test(valor)) return t("admin.crud.validacion.entero");
  if (campo.tipo === "color" && !/^#[0-9a-fA-F]{6}$/.test(valor)) return t("admin.crud.validacion.color");
  return campo.validar?.(valor, b) ?? null;
}

/** «Deshacer» de una edición: volver a guardar lo de antes. Vive fuera del detalle, que puede ya no estar. */
async function deshacer<T, K extends string>(
  config: PlantillaCrudProps<T, K>,
  idAviso: string,
  previo: Borrador<K>,
  original: T,
  t: TFn,
): Promise<void> {
  const nombre = config.nombreDe(previo);
  try {
    await config.guardar(previo, original);
    await config.refrescar();
    avisar({ id: idAviso, tono: "ok", mensaje: t("admin.crud.deshecho", { nombre }) });
  } catch (e) {
    avisar({
      id: idAviso,
      tono: "error",
      alerta: true,
      mensaje: t("admin.crud.falloDeshacer", { nombre, detalle: detalleError(e, t) }),
      accion: { etiqueta: t("admin.crud.reintentar"), alPulsar: () => void deshacer(config, idAviso, previo, original, t) },
    });
  }
}

function DetalleCrud<T, K extends string>({
  config,
  original,
  hrefLista,
  hrefDetalle,
}: {
  config: PlantillaCrudProps<T, K>;
  original: T | null;
  hrefLista: string;
  hrefDetalle: (id: string) => string;
}) {
  const { campos } = config;
  const t = useT();
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const idTitulo = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const alta = original === null;
  const idAviso = `admin:${config.entidad}:${alta ? "nuevo" : config.idDe(original)}`;

  // El formulario parte de la fila; si la fila cambia por debajo (se guardó, se deshizo,
  // llegó una versión nueva) y el formulario no tenía cambios, la sigue. Si los tenía, se
  // conservan: no se pisa lo que el usuario está escribiendo.
  const base = config.borradorDe(original);
  const huellaBase = huella(base, campos);
  const [estado, setEstado] = useState(() => ({ borrador: base, huellaBase }));
  if (estado.huellaBase !== huellaBase) {
    const teniaCambios = huella(estado.borrador, campos) !== estado.huellaBase;
    setEstado({ borrador: teniaCambios ? estado.borrador : base, huellaBase });
  }
  const borrador = estado.borrador;
  const [tocados, setTocados] = useState<ReadonlySet<K>>(() => new Set());
  const [ocupado, setOcupado] = useState<"guardar" | "borrar" | null>(null);

  useEffect(() => {
    if (focoPendiente !== "detalle") return;
    focoPendiente = null;
    titulo.current?.focus();
  }, []);

  const editables = campos.filter((c) => (alta || !c.soloAlta) && esVisible(c, borrador));
  const faltan = editables.filter((c) => c.obligatorio && !(borrador[c.clave] ?? "").trim());
  const conError = editables.filter((c) => !faltan.includes(c) && errorDe(c, borrador, t));
  const hayCambios = huella(borrador, campos) !== estado.huellaBase;
  const nombres = (lista: readonly CampoCrud<K>[]) => lista.map((c) => c.etiqueta).join(", ");
  const motivoGuardar = faltan.length
    ? t("admin.crud.motivo.faltan", { count: faltan.length, campos: nombres(faltan) })
    : conError.length
      ? t("admin.crud.motivo.errores", { count: conError.length, campos: nombres(conError) })
      : !alta && !hayCambios
        ? t("admin.crud.motivo.sinCambios")
        : undefined;

  const impacto = original !== null ? config.impacto?.(original) : undefined;

  const cambiar = (campo: CampoCrud<K>, valor: string) => {
    const v = campo.normalizar ? campo.normalizar(valor) : valor;
    setEstado((e) => ({ ...e, borrador: { ...e.borrador, [campo.clave]: v } as Borrador<K> }));
  };
  const tocar = (clave: K) => setTocados((s) => (s.has(clave) ? s : new Set(s).add(clave)));

  async function guardar(b: Borrador<K>) {
    const nombre = config.nombreDe(b);
    setOcupado("guardar");
    try {
      const id = await config.guardar(b, original);
      await config.refrescar();
      if (original === null) {
        avisar({ id: idAviso, tono: "ok", mensaje: t("admin.crud.creado", { nombre }) });
        focoPendiente = "detalle";
        router.replace(hrefDetalle(id), { scroll: false });
      } else {
        const fila: T = original;
        const previo = recortar(config.borradorDe(fila), campos);
        avisar({
          id: idAviso,
          tono: "ok",
          mensaje: t("admin.crud.guardado", { nombre }),
          duracionMs: DURACION_DESHACER_MS,
          accion: {
            etiqueta: t("admin.crud.deshacer"),
            alPulsar: () => void deshacer(config, idAviso, previo, fila, t),
          },
        });
      }
    } catch (e) {
      avisar({
        id: idAviso,
        tono: "error",
        alerta: true,
        mensaje: t("admin.crud.falloGuardar", { nombre, detalle: detalleError(e, t) }),
        accion: { etiqueta: t("admin.crud.reintentar"), alPulsar: () => void guardar(b) },
      });
    } finally {
      setOcupado(null);
    }
  }

  async function borrar(fila: T, nombre: string) {
    if (!config.borrar) return;
    setOcupado("borrar");
    try {
      await config.borrar(fila);
      avisar({ id: idAviso, tono: "ok", mensaje: t("admin.crud.borrado", { nombre }) });
      focoPendiente = "busqueda";
      router.replace(hrefLista, { scroll: false });
      void config.refrescar();
    } catch (e) {
      avisar({
        id: idAviso,
        tono: "error",
        alerta: true,
        mensaje: t("admin.crud.falloBorrar", { nombre, detalle: detalleError(e, t) }),
        // Reintentar no vuelve a preguntar: ya se confirmó.
        accion: { etiqueta: t("admin.crud.reintentar"), alPulsar: () => void borrar(fila, nombre) },
      });
    } finally {
      setOcupado(null);
    }
  }

  async function pedirBorrar() {
    if (original === null || impacto?.bloquea) return;
    const nombre = config.nombreDe(base);
    const ok = await confirm({
      title: config.textos.borrarTitulo(nombre),
      message: impacto?.aviso,
      danger: true,
      confirmLabel: t("admin.crud.borrar"),
      cancelLabel: t("admin.crud.cancelar"),
    });
    if (ok) await borrar(original, nombre);
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (motivoGuardar || ocupado) return;
    void guardar(recortar(borrador, campos));
  };

  const hayObligatorios = editables.some((c) => c.obligatorio);

  return (
    <section aria-labelledby={idTitulo} className="flex flex-col rounded-md border border-border bg-surface-1">
      <header className="flex items-center gap-2 border-b border-border px-3 py-2">
        <h2
          id={idTitulo}
          ref={titulo}
          tabIndex={-1}
          className="min-w-0 flex-1 truncate rounded-sm text-sm font-semibold text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          {alta ? config.textos.nuevo : t("admin.crud.editar", { nombre: config.nombreDe(base) })}
        </h2>
        <Link
          href={hrefLista}
          scroll={false}
          aria-label={t("admin.crud.cerrar")}
          title={t("admin.crud.cerrar")}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-fg-muted hover:bg-surface-2 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <X aria-hidden className="h-4 w-4" />
        </Link>
      </header>

      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-3 p-3">
        {config.nota && <p className="text-xs text-fg-subtle">{config.nota}</p>}
        {hayObligatorios && <p className="text-xs text-fg-subtle">{t("admin.crud.obligatorios")}</p>}

        {campos.filter((c) => esVisible(c, borrador)).map((c) => (
          <Campo
            key={c.clave}
            campo={c}
            valor={borrador[c.clave] ?? ""}
            soloLectura={!alta && c.soloAlta === true}
            error={tocados.has(c.clave) && (alta || !c.soloAlta) ? errorDe(c, borrador, t) : null}
            alCambiar={(v) => cambiar(c, v)}
            alSalir={() => tocar(c.clave)}
          />
        ))}

        {impacto && (
          <dl className="flex gap-1.5 text-xs">
            <dt className="font-medium text-fg-muted">{t("admin.crud.uso")}:</dt>
            <dd className="text-fg">{impacto.resumen}</dd>
          </dl>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {original !== null && config.borrar && (
            <Button
              type="button"
              variant="danger"
              motivoDeshabilitado={ocupado === "borrar" ? t("admin.crud.borrando") : impacto?.bloquea}
              onClick={() => void pedirBorrar()}
            >
              <Trash2 aria-hidden className="h-3.5 w-3.5" />
              {ocupado === "borrar" ? t("admin.crud.borrando") : t("admin.crud.borrar")}
            </Button>
          )}
          <span className="flex-1" />
          <Button type="button" variant="ghost" onClick={() => router.push(hrefLista, { scroll: false })}>
            {t("admin.crud.cancelar")}
          </Button>
          <Button
            type="submit"
            variant="primary"
            motivoDeshabilitado={ocupado === "guardar" ? t("admin.crud.guardando") : motivoGuardar}
          >
            {ocupado === "guardar" ? t("admin.crud.guardando") : t("admin.crud.guardar")}
          </Button>
        </div>
      </form>

      {original !== null && config.extra && <div className="px-3 pb-3">{config.extra(original)}</div>}
      {dialog}
    </section>
  );
}

// ── Un campo del formulario ──────────────────────────────────────────────────

function Campo<K extends string>({
  campo,
  valor,
  soloLectura,
  error,
  alCambiar,
  alSalir,
}: {
  campo: CampoCrud<K>;
  valor: string;
  soloLectura: boolean;
  error: string | null;
  alCambiar: (valor: string) => void;
  alSalir: () => void;
}) {
  const t = useT();
  const id = useId();
  const idAyuda = `${id}-ayuda`;
  const idError = `${id}-error`;
  const idContraste = `${id}-contraste`;
  const ayuda = soloLectura ? t("admin.crud.soloLectura") : campo.ayuda;
  const tipo = campo.tipo ?? "texto";
  const describe =
    [ayuda && idAyuda, tipo === "color" && idContraste, error && idError].filter(Boolean).join(" ") || undefined;
  const comunes = {
    id,
    "aria-describedby": describe,
    "aria-invalid": error ? true : undefined,
    "aria-required": campo.obligatorio && !soloLectura ? true : undefined,
    onBlur: alSalir,
  } as const;
  const clase = cn(CLASE_CONTROL, campo.mono && "font-mono", error && "border-danger");

  let control: ReactNode;
  if (soloLectura) {
    control = (
      <input {...comunes} value={valor} readOnly className={cn(clase, "bg-surface-2 text-fg-muted")} />
    );
  } else if (tipo === "area") {
    control = (
      <textarea
        {...comunes}
        value={valor}
        rows={3}
        placeholder={campo.ejemplo}
        onChange={(e) => alCambiar(e.target.value)}
        className={cn(clase, "h-auto py-1.5 leading-snug")}
      />
    );
  } else if (tipo === "propio") {
    control = campo.control?.({ id, valor, alCambiar, alSalir, describe }) ?? null;
  } else if (tipo === "seleccion") {
    control = (
      <select {...comunes} value={valor} onChange={(e) => alCambiar(e.target.value)} className={clase}>
        {(campo.opciones ?? []).map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.etiqueta}
          </option>
        ))}
      </select>
    );
  } else if (tipo === "color") {
    control = (
      <div className="flex items-center gap-2">
        <input
          {...comunes}
          type="color"
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
          className="h-8 w-12 shrink-0 cursor-pointer rounded-md border border-border-control bg-surface-1 p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        />
        <span className="font-mono text-xs text-fg-muted">{valor}</span>
      </div>
    );
  } else {
    control = (
      <input
        {...comunes}
        type={tipo === "numero" ? "number" : "text"}
        step={tipo === "numero" ? 1 : undefined}
        value={valor}
        placeholder={campo.ejemplo}
        onChange={(e) => alCambiar(e.target.value)}
        className={clase}
      />
    );
  }

  const rotulo = (
    <>
      {campo.etiqueta}
      {campo.obligatorio && !soloLectura && (
        <span aria-hidden className="text-danger">
          {" *"}
        </span>
      )}
    </>
  );
  const pie = (
    <>
      {tipo === "color" && <IndicadorContraste id={idContraste} color={valor} />}
      {ayuda && (
        <p id={idAyuda} className="text-xs text-fg-subtle">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={idError} className="flex items-start gap-1 text-xs text-danger">
          <CircleAlert aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}
    </>
  );

  // Un grupo de controles: lo nombra la leyenda, no una etiqueta de un solo control.
  if (tipo === "propio" && !soloLectura) {
    return (
      <fieldset aria-describedby={describe} className="flex min-w-0 flex-col gap-1">
        <legend className="mb-1 text-xs font-medium text-fg-muted">{rotulo}</legend>
        {control}
        {pie}
      </fieldset>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-fg-muted">
        {rotulo}
      </label>
      {control}
      {pie}
    </div>
  );
}

const TEMA: Record<TemaMapa, ClaveI18n> = {
  claro: "admin.crud.contraste.claro",
  oscuro: "admin.crud.contraste.oscuro",
};

/**
 * «Contraste con el fondo (mín. 3:1): claro 4,7:1 ✓ · oscuro 2,1:1 ⚠ bajo». No solo color:
 * cada tema lleva icono y, si no llega, la palabra. La cifra se trunca (no se redondea) a
 * un decimal: 2,96 no puede leerse «3,0» junto a un «bajo».
 */
function IndicadorContraste({ id, color }: { id: string; color: string }) {
  const t = useT();
  const locale = useLocale();
  const temas = contrasteEnTemas(color);
  if (!temas) return null;
  return (
    <p id={id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-fg-muted">
      <span>{t("admin.crud.contraste.titulo", { minimo: CONTRASTE_MINIMO_COLOR })}</span>
      {temas.map((r) => {
        const Icono = r.cumple ? Check : TriangleAlert;
        const cifra = formatearNumero(
          Math.floor(r.razon * 10) / 10,
          { minimumFractionDigits: 1, maximumFractionDigits: 1 },
          locale,
        );
        return (
          <span
            key={r.tema}
            data-tema={r.tema}
            className={cn("inline-flex items-center gap-1", r.cumple ? "text-fg-muted" : "text-warning")}
          >
            {t(TEMA[r.tema])}
            <span className="num">{`${cifra}:1`}</span>
            <Icono aria-hidden className="h-3.5 w-3.5" />
            <span className={r.cumple ? "sr-only" : undefined}>
              {t(r.cumple ? "admin.crud.contraste.suficiente" : "admin.crud.contraste.bajo")}
            </span>
          </span>
        );
      })}
    </p>
  );
}
