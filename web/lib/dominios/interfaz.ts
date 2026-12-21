/**
 * Lo que los dominios encendidos aportan a la interfaz (`InterfazDominio`, `lib/dominios/tipos.ts`):
 * paneles, huecos (los de Clasificar, Series, Grupos, Escenarios, el Gestor y la ficha «Dato»),
 * lo del Inspector (secciones, ficha, notas y columnas de las listas), columnas y acciones de la
 * Tabla, plantillas de consulta, editores de los parámetros de sus medidas, y lo del lienzo:
 * filas de la ficha de hover, piezas de la leyenda, el periodo de los avisos y los créditos. Es
 * la otra mitad del registro (`registro.ts`), aparte porque son componentes (ver la cabecera de
 * `tipos.ts`): la importan la interfaz (`components/panels/registry.tsx`, los paneles con hueco,
 * el Inspector, la Tabla, las Consultas, los selectores de medida, el lienzo y su leyenda),
 * nunca el store.
 *
 * Un dominio apagado no aporta nada: ni sus paneles se ven ni sus huecos se rellenan, ni da
 * columnas, plantillas, editores, filas de la ficha, leyendas ni créditos.
 */
import type { ComponentType } from "react";
import type { Fila } from "@/lib/core/fila";
import { RELACIONES_NUCLEO } from "@/lib/core/seccionesInspector";
import type { QueryMetric } from "@/lib/core/medida";
import type { AportacionFicha, CtxFicha } from "@/lib/core/tooltip";
import type { PlantillaConsulta } from "@/lib/query/queryTemplates";
import { interfazElectoral } from "./electoral/ui";
import { interfazHistorica } from "./historico/ui";
import { REGISTRO, TODOS, type Registro } from "./registro";
import type {
  CreditosDominio,
  CtxConsulta,
  EditorParametroProps,
  HuecoPanel,
  HuecosDominio,
  IdDominio,
  InterfazDominio,
  NotaInspector,
  PanelDominio,
  PropsCambiosEscenario,
  PropsLeyendaLente,
  PropsSeccionInspector,
  SeccionInspector,
  TablaDominio,
} from "./tipos";

/**
 * Las interfaces de los dominios que aportan alguna, en el orden del registro (`TODOS`). El que
 * no aporta nada a la interfaz no entra.
 */
export const INTERFACES: readonly InterfazDominio[] = [interfazElectoral, interfazHistorica];

/** Un panel de un dominio, con el id del dominio que lo aporta. */
export interface PanelDeDominio extends PanelDominio {
  dominio: IdDominio;
}

/** Una sección del Inspector de un dominio, con su id y el del dominio que la aporta. */
export interface SeccionDeDominio extends SeccionInspector {
  id: string;
  dominio: IdDominio;
}

/** Lo que un dominio enseña siempre encima de los campos del Inspector, con el id del dominio. */
export interface FichaDeDominio {
  dominio: IdDominio;
  Componente: ComponentType<PropsSeccionInspector>;
}

/** Las filas de un dominio en el diff de un escenario, con el id del dominio. */
export interface CambiosDeDominio {
  dominio: IdDominio;
  Componente: ComponentType<PropsCambiosEscenario>;
}

export interface InterfazRegistrada {
  /** Los paneles de los dominios encendidos, en el orden del registro. */
  readonly paneles: readonly PanelDeDominio[];
  /**
   * Lo que pone en `hueco` el dominio que se mira (`activo`, el de `Registro.dominioActivo`):
   * `null` si no se mira ninguno, si está apagado o si no rellena ese hueco (y entonces el panel
   * pinta lo suyo, el del núcleo). Lo que admite cada hueco, en `HuecosDominio`.
   */
  hueco<H extends HuecoPanel>(hueco: H, activo: IdDominio | null): HuecosDominio[H] | null;
  /** Las secciones del Inspector de los dominios encendidos, en el orden del registro. */
  readonly secciones: readonly SeccionDeDominio[];
  /** La sección `id` de un dominio encendido; `null` si nadie la registra o su dominio está apagado. */
  seccionInspector(id: string): SeccionDeDominio | null;
  /** Lo que los dominios encendidos enseñan siempre encima de los campos, en el orden del registro. */
  readonly fichas: readonly FichaDeDominio[];
  /** Las notas de los dominios encendidos sobre la fila enfocada, en el orden del registro. */
  notas(fila: Fila): readonly NotaInspector[];
  /**
   * Las columnas que el dominio que se mira (`activo`) añade a las listas de ubicaciones; ninguna
   * si no se mira ninguno o no añade nada.
   */
  columnasLista(activo: IdDominio | null): readonly QueryMetric[];
  /**
   * Lo que aporta a la Tabla (y a las coincidencias de una consulta) el dominio `id`: el que se
   * mira, para las columnas de partida y las acciones, o el de una medida, para el ⓘ de su
   * columna. `null` sin dominio, si está apagado o si no aporta nada.
   */
  tabla(id: IdDominio | null): TablaDominio | null;
  /** Las plantillas de consulta del dominio que se mira (`activo`); `[]` si no aporta ninguna. */
  plantillasConsulta(activo: IdDominio | null, ctx: CtxConsulta): readonly PlantillaConsulta[];
  /**
   * El editor del parámetro `param` de una medida del dominio `id` (`DescriptorMedida.param`);
   * `null` si es del núcleo, si el dominio está apagado o si no lo registra.
   */
  editorParametro(id: IdDominio | null, param: string): ComponentType<EditorParametroProps> | null;
  /**
   * Lo que pone en la ficha de hover de `fila` el dominio que se mira (`activo`); `null` si no se
   * mira ninguno, si no aporta a la ficha o si la fila no trae nada suyo.
   */
  ficha(activo: IdDominio | null, fila: Fila, ctx: CtxFicha): AportacionFicha | null;
  /**
   * La pieza de la leyenda de una lente (por su `kind`): la que registra el dominio que aporta la
   * lente (`DescriptorLente.dominio`); `null` si la lente es del núcleo, si nadie la registra o si
   * su dominio está apagado.
   */
  leyendaLente(kind: string): ComponentType<PropsLeyendaLente> | null;
  /** Los créditos del dominio que se mira (`activo`); `null` si no acredita nada propio. */
  creditos(activo: IdDominio | null): CreditosDominio | null;
  /** Las filas de los dominios encendidos en el diff de un escenario, en el orden del registro. */
  readonly cambiosEscenario: readonly CambiosDeDominio[];
}

/** Sin plantillas (identidad estable). */
const SIN_PLANTILLAS: readonly PlantillaConsulta[] = Object.freeze([]);
/** Sin columnas añadidas (identidad estable: la usan memos y dependencias). */
const SIN_COLUMNAS: readonly QueryMetric[] = Object.freeze([]);

/**
 * La interfaz de los dominios encendidos en `registro`. Pura. `todos`: los ids de todos los
 * dominios del build, encendidos o no. Una interfaz de un dominio que no está entre ellos, dos
 * para el mismo dominio o una sección del Inspector con el id de otra (de otro dominio o del
 * núcleo) son un error de programación y lanzan; la de uno apagado no cuenta.
 */
export function crearInterfaz(
  registro: Registro,
  todos: readonly IdDominio[],
  interfaces: readonly InterfazDominio[] = INTERFACES,
): InterfazRegistrada {
  const porId = new Map<IdDominio, InterfazDominio>();
  for (const i of interfaces) {
    if (!todos.includes(i.id)) throw new Error(`Interfaz de dominios: «${i.id}» no es un dominio del registro.`);
    if (porId.has(i.id)) throw new Error(`Interfaz de dominios: la de «${i.id}» está repetida.`);
    porId.set(i.id, i);
  }
  const idsSeccion = new Set(Object.keys(RELACIONES_NUCLEO));
  for (const i of interfaces) {
    for (const id of Object.keys(i.seccionesInspector ?? {})) {
      if (idsSeccion.has(id)) throw new Error(`Interfaz de dominios: la sección del Inspector «${id}» está repetida.`);
      idsSeccion.add(id);
    }
  }
  const encendidas = registro.dominios.flatMap((d) => porId.get(d.id) ?? []);
  const paneles = Object.freeze(
    encendidas.flatMap((i) => (i.paneles ?? []).map((p): PanelDeDominio => ({ ...p, dominio: i.id }))),
  );
  const deActivo = new Map(encendidas.map((i) => [i.id, i] as const));
  const de = (id: IdDominio | null) => (id === null ? undefined : deActivo.get(id));
  const secciones = Object.freeze(
    encendidas.flatMap((i) =>
      Object.entries(i.seccionesInspector ?? {}).map(([id, s]): SeccionDeDominio => ({ ...s, id, dominio: i.id })),
    ),
  );
  const seccionPorId = new Map(secciones.map((s) => [s.id, s] as const));
  const fichas = Object.freeze(
    encendidas.flatMap((i) => (i.fichaInspector ? [{ dominio: i.id, Componente: i.fichaInspector }] : [])),
  );
  const conNotas = encendidas.flatMap((i) => (i.notasInspector ? [i.notasInspector] : []));
  const cambiosEscenario = Object.freeze(
    encendidas.flatMap((i) => (i.cambiosEscenario ? [{ dominio: i.id, Componente: i.cambiosEscenario }] : [])),
  );
  return {
    paneles,
    hueco: <H extends HuecoPanel>(hueco: H, activo: IdDominio | null): HuecosDominio[H] | null =>
      de(activo)?.huecos?.[hueco] ?? null,
    secciones,
    seccionInspector: (id) => seccionPorId.get(id) ?? null,
    fichas,
    notas: (fila) => conNotas.flatMap((n) => n(fila)),
    columnasLista: (activo) => (activo === null ? SIN_COLUMNAS : (deActivo.get(activo)?.columnasLista ?? SIN_COLUMNAS)),
    tabla: (id) => de(id)?.tabla ?? null,
    plantillasConsulta: (activo, ctx) => de(activo)?.plantillasConsulta?.(ctx) ?? SIN_PLANTILLAS,
    editorParametro: (id, param) => de(id)?.editoresParametro?.[param] ?? null,
    ficha: (activo, fila, ctx) => de(activo)?.ficha?.(fila, ctx) ?? null,
    leyendaLente: (kind) => {
      const dominio = registro.catalogo.lente(kind)?.dominio ?? null;
      return de(dominio)?.leyendas?.[kind] ?? null;
    },
    creditos: (activo) => de(activo)?.creditos ?? null,
    cambiosEscenario,
  };
}

/** La interfaz de este build: la de los dominios que el registro tiene encendidos. */
export const INTERFAZ: InterfazRegistrada = crearInterfaz(
  REGISTRO,
  TODOS.map((d) => d.id),
);
