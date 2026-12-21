import { enLaRamaDeLaRaiz } from "@/lib/core/raiz";
import type { MapMode } from "@/components/ElectionMap";
import type { AppState, DatoActivo, Lens, Nivel, VersionEscenario, VersionId } from "./types";
import type { Miembro, SelectionGroup } from "@/lib/types";
import type { Fila } from "@/lib/core/fila";
import {
  agregar,
  agregarJerarquico,
  codigoOficial,
  esFusion,
  nivelDeAgregado,
} from "@/lib/core/ambito";
import type { OperacionAgregado } from "@/lib/core/agregado";
import { codigoRender, codigosRender, miembroDeCodigo } from "@/lib/core/codigoRender";
import type { AmbitoRef } from "@/lib/core/ambitoPeticion";
import { cubiertos, miembrosQueSuman } from "@/lib/core/solape";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { cartografiaDe } from "@/lib/core/cartografia";
import { catalogo } from "@/lib/core/medida";
import type { CapasBase } from "@/lib/map/capasBase";
import { t, type Locale } from "@/lib/i18n";
import { rotuloGuardado } from "./rotulos";

// ─── Lector de la coordenada activa (Fase 1) ───────────────────────────────────

/**
 * Lectura normalizada de LA VERSIÓN ACTIVA: qué dato (con su edición del dataset),
 * de qué ámbito, de qué momento y bajo qué escenario. Es la respuesta única a "¿qué
 * estoy viendo?" y la lee todo el chrome de legibilidad.
 */
export interface ContextoActivo {
  /** Eje Tiempo. */
  eleccionId: string;
  /** Eje Ámbito. */
  nivel: Nivel;
  /** Dónde se está mirando: el ancestro más profundo del drill, con su nivel. */
  ambito: AmbitoRef | null;
  /** Eje Escenario. */
  activeVersionId: VersionId;
  /** EL DATO ACTIVO: qué se mide, con qué recorte y de qué edición del dataset. */
  dato: DatoActivo;
  /** Estilo de representación del mapa (solo aplica con fuente = escenario). */
  lens: Lens;
}

// ─── El ámbito del drill, derivado de la jerarquía (Eje 3 Fase 4) ──────────────
//
// "Dónde estoy" sale del `drillPath` (genérico) + la jerarquía data-driven, SIN asumir
// niveles concretos de España: es el par (nivel, código) que devuelve `selectAmbito`.
//
// Antes vivía partido en dos ROLES FIJOS anclados a la base coroplética española
// —`fetchScope` (la provincia cuyos municipios se cargan) y `clipScope` (la CCAA que
// recorta el mapa)—, más la constante `CHOROPLETH_BASE = "municipio"` de la que ambos
// colgaban. Trece consumidores tenían que saber cuál de los dos les tocaba, y un nivel
// nuevo no encajaba en ninguno. Quien de verdad quiere un nivel CONCRETO —la
// circunscripción provincial del editor, los selectores de la ficha Ámbito— lo pide
// por su nombre con `selectAncestor`, que es lo honesto: no quiere «el ámbito», quiere
// la provincia.

type AncestorState = Pick<AppState, "drillPath">;

/** Código oficial del ancestro de `nivel` en el camino de drill, o null. */
export function selectAncestor(s: AncestorState, nivel: string): string | null {
  return s.drillPath.find((d) => d.nivel === nivel)?.codigo ?? null;
}

/**
 * Ancestros del drill ordenados del MÁS PROFUNDO al más general: la escalera de
 * "ubicaciones por defecto" del ámbito en el que se está. El primero es la ubicación del
 * nivel de ubicación MAYOR que se está observando (entrar en Cataluña y mirar sus
 * provincias ⇒ Cataluña; mirar los municipios de Barcelona ⇒ Barcelona). Se devuelve la
 * escalera entera, no solo el primero, porque un ancestro puede no tener dato agregable
 * (las secciones no cuelgan de aristas: el municipio no resuelve y se cae a su provincia).
 * Sin drill la lista es vacía: el ámbito es la raíz y de ella se ocupa el llamante.
 */
export function selectAmbitosDefecto(
  s: AncestorState,
  h: Hierarchy,
): Array<{ nivel: string; codigo: string }> {
  return [...s.drillPath].sort(
    (a, b) => (h.level(b.nivel)?.depth ?? -1) - (h.level(a.nivel)?.depth ?? -1),
  );
}

/**
 * EL ÁMBITO: dónde se está mirando, como un par (nivel, código) y no como un rol fijo.
 * Es el ancestro más profundo del drill —la CCAA si sólo se ha entrado en una, la
 * provincia si se ha entrado en ella, el municipio cuyas secciones se ven—, y `null`
 * en la raíz, donde el ámbito es «todo».
 *
 * Sustituye a la pareja `clipScope`/`fetchScope`, que decía lo mismo repartido en dos
 * roles anclados a la base coroplética española: quien pide datos no necesita saber si
 * el ámbito es «el que recorta» o «el que acota», sino de qué nivel es y cuál es.
 */
export function selectAmbito(s: AncestorState, h: Hierarchy): AmbitoRef | null {
  return selectAmbitosDefecto(s, h)[0] ?? null;
}

/**
 * Ficha de la ubicación por defecto del ámbito: el primer ancestro del drill (de dentro
 * a fuera) que resuelve a un dato, directo o agregado desde abajo. `lookup` DEBE respetar
 * el nivel: los códigos colisionan entre niveles (la CCAA "09" es Cataluña y la provincia
 * "09" es Burgos) y buscar solo por código devuelve la ficha equivocada.
 */
export function resolverAmbitoDefecto<T extends Fila>(
  s: AncestorState,
  h: Hierarchy,
  lookup: (nivel: string, codigo: string) => T | undefined,
  nombreDe?: (nivel: string, codigo: string) => string | undefined,
): T | null {
  return resolverAmbitoDefectoConNivel(s, h, lookup, nombreDe)?.item ?? null;
}

/**
 * Igual que `resolverAmbitoDefecto` pero diciendo TAMBIÉN de qué nivel salió la ficha.
 * Lo necesita quien tenga que seguir preguntando por la jerarquía a partir del foco
 * (el desglose por ubicaciones inferiores: sin saber el nivel del ámbito no se sabe
 * cuál es el nivel de sus hijas). Deducirlo aparte volvería a recorrer la escalera y
 * las dos respuestas podrían divergir; por eso hay UNA implementación y la otra
 * función es su envoltorio.
 */
export function resolverAmbitoDefectoConNivel<T extends Fila>(
  s: AncestorState,
  h: Hierarchy,
  lookup: (nivel: string, codigo: string) => T | undefined,
  nombreDe?: (nivel: string, codigo: string) => string | undefined,
): { item: T; nivel: string } | null {
  for (const anc of selectAmbitosDefecto(s, h)) {
    const codigo = codigoOficial(anc.codigo);
    // La raíz misma (entrar en España desde el mundo) no es un ámbito: de ella se ocupa el llamante
    // (su agregado por defecto, compuesto de la base). Desde la fase 3 (C9a) sus hijas cuelgan de su
    // clave, la del drill, y se agregaría por otro camino (de sus comunidades, no de la base).
    if (h.raiz && codigo.trim() === h.raiz.codigo.trim()) continue;
    const agg = agregarJerarquico(codigo, anc.nivel, h, lookup, {
      nombre: lookup(anc.nivel, codigo)?.nombre ?? nombreDe?.(anc.nivel, codigo) ?? codigo,
    });
    if (agg) return { item: agg, nivel: anc.nivel };
  }
  return null;
}

/**
 * ¿Tiene la vista actual una ubicación por defecto a la que caer cuando no hay ninguna
 * seleccionada? Sí siempre que se haya entrado en un ámbito (el ancestro del drill) o que
 * el nivel observado cuelgue de la raíz España (su agregado). En los niveles del MUNDO
 * NO: ni entre ~200 países ni entre las 23 subregiones ONU hay uno que sea "el de por
 * defecto" (por eso el Inspector pide un clic explícito allí). Lo consulta el clic en el
 * fondo del mapa para decidir si puede soltar la ubicación fijada o le conviene
 * conservarla.
 */
/**
 * Lo que se ve del mapa base ahora: la selección de la cartografía histórica si es la
 * vigente, la del presente si no (ver `mapaBase` en `types.ts`). Devuelve el objeto
 * guardado, no una copia: estable entre renders mientras no cambie.
 */
export function capasBaseVigentes(
  s: Pick<AppState, "fuenteFronteras" | "mapaBase" | "mapaBaseHist">,
): CapasBase {
  return cartografiaDe(s.fuenteFronteras)?.conFecha === true ? s.mapaBaseHist : s.mapaBase;
}

/**
 * ¿Enseña el Inspector una ficha sin hover ni selección? La del ámbito del drill o, en los niveles
 * de la rama de la raíz (las comunidades y lo de debajo: `enLaRamaDeLaRaiz`, por la jerarquía), el
 * agregado de la raíz: es el criterio con el que `InspectorPanel` resuelve su foco (`raiz` de
 * `resolverFocoInspector`), y el que usa `inspectorConFoco` (`lib/hooks/useInspectorVista.ts`) para no
 * pedir campos sin ficha. Que los dos casen lo vigila `lib/__tests__/focoInspector.test.ts`. Desde la
 * fase 3 (C6b; NIV-69) por la jerarquía, no por el nombre del nivel: en el mapa mundial (los países,
 * las subregiones) y en las divisiones de otro país no hay una ubicación «de por defecto» (antes, las
 * subregiones y las divisiones caían en la raíz, España).
 */
export function inspectorTieneFichaPorDefecto(s: Pick<AppState, "nivel" | "drillPath" | "hierarchy">): boolean {
  if (s.drillPath.length > 0) return true;
  return enLaRamaDeLaRaiz(s.nivel, s.hierarchy);
}

export function hayUbicacionPorDefecto(s: Pick<AppState, "nivel" | "drillPath" | "hierarchy">): boolean {
  // Lo mismo que la ficha por defecto del Inspector (ver la cabecera, arriba).
  return inspectorTieneFichaPorDefecto(s);
}

/** Campos del store que componen la coordenada activa. */
type ContextState = Pick<
  AppState,
  | "eleccionId"
  | "nivel"
  | "drillPath"
  | "activeVersionId"
  | "dato"
  | "lens"
>;

export function selectContextoActivo(s: ContextState, h: Hierarchy): ContextoActivo {
  return {
    eleccionId: s.eleccionId,
    nivel: s.nivel,
    ambito: selectAmbito(s, h),
    activeVersionId: s.activeVersionId,
    dato: s.dato,
    lens: s.lens,
  };
}

/** Etiqueta legible de un escenario por id (Real = identidad). */
export function escenarioLabel(simVersions: readonly VersionEscenario[], id: VersionId, locale: Locale = "es"): string {
  const real = t("datos.rotulos.real", undefined, locale);
  if (id === "real") return real;
  const label = simVersions.find((v) => v.id === id)?.label;
  return label ? rotuloGuardado(label, locale) : real;
}

/**
 * Traduce la `lens` del store al modo de coloreado que entiende ElectionMap: lo declara la
 * lente (`modoMapa` de su descriptor, `lib/core/medida.ts`). Una lente que el catálogo no
 * describe (de un dominio apagado, o persistida por un build más nuevo) se pinta como el mapa
 * político, que no lee ningún dato.
 */
export function lensToMapMode(lens: Lens): MapMode {
  return (catalogo().lente(lens.kind)?.modoMapa(lens) ?? { kind: "politico" }) as MapMode;
}

/**
 * Agrega las filas de los territorios de un grupo sumando lo que ya
 * trae cada miembro en el escenario activo (real o simulación): participación,
 * votos por partido y **escaños** (no recalcula un D'Hondt propio del grupo; los
 * escaños se reparten por circunscripción, así que el grupo solo los agrega).
 *
 * Para reflejar una simulación, pásale los items del escenario activo (con el
 * swing/edits y el reparto de esa versión ya aplicados), no los reales.
 *
 * `reparto`: la operación del escenario sobre el agregado del grupo (`OperacionAgregado`; hoy, el
 * «distrito único» del electoral, que re-reparte el voto combinado): la construye su dominio y aquí se
 * aplica sin saber qué es. Sin ella, la suma.
 *
 * Devuelve null si ningún miembro del grupo aparece en los items.
 */
/** El nivel común a todos los miembros, o `null` si los mezclan. */
function nivelUnicoDe(group: SelectionGroup): string | null {
  const [primero, ...resto] = group.miembros;
  if (!primero) return null;
  return resto.every((m) => m.nivel === primero.nivel) ? primero.nivel : null;
}

export function selectGroupAggregate<T extends Fila>(
  items: readonly T[],
  group: SelectionGroup,
  reparto?: OperacionAgregado | null,
  /** Activa el fallback jerárquico (Falta 4): un miembro sin dato directo agrega los
   *  de sus unidades inferiores. `nivel` = nivel del RENDER, es decir el de `items`;
   *  el de cada miembro viaja ya en el propio miembro. */
  fallback?: { hierarchy: Hierarchy; nivel: string },
): T | null {
  const resueltos = selectGroupMembers(items, group, fallback);
  const members = resueltos
    .filter((m) => !m.cubiertoPor)
    .map((m) => m.item)
    .filter((r): r is T => r !== null);
  // Los miembros absorbidos por otro no cuentan tampoco en el DENOMINADOR: no es que
  // les falte el dato, es que sumarlos sería contarlos dos veces. Decir «2 de 3»
  // haría pensar que falta uno.
  const nMiembrosTotal = resueltos.filter((m) => !m.cubiertoPor).length;
  // Adaptador fino sobre `agregar()` (capa Ámbito, Fase 4): un grupo es un CONJUNTO superpuesto
  // (`conjunto`), no una unidad. Lo que el escenario le haga encima (un re-reparto) es su operación.
  const agregado = agregar(members, {
    id: -1,
    clave: group.id,
    nombre: group.label,
    conjunto: true,
    // El agregado de un grupo es, por construcción, un valor RECONSTRUIDO: no hay
    // observación propia de esa unidad, sale de sus miembros. Informarlo hace que el
    // Inspector lo marque igual que una CCAA compuesta de provincias (badge «≈») y que
    // la ficha de linaje diga «3 de 5». Solo con `fallback`, porque es quien conoce el
    // nivel de los miembros; sin él, los llamantes históricos no cambian de conducta.
    // Un grupo MULTINIVEL no tiene un «nivel de sus miembros»: decir que lo tiene
    // haría que la ficha de linaje afirmase «reconstruido desde N provincias» sobre
    // una mezcla de provincias y municipios. Se informa sólo la cobertura.
    ...(fallback ? { nivelMiembros: nivelUnicoDe(group), nMiembrosTotal } : {}),
  });
  return agregado && reparto ? reparto.sobreAgregado(agregado, members, { conjunto: true }) : agregado;
}

/**
 * Resuelve los miembros de un grupo EN EL ORDEN en que se añadieron: el dato directo
 * si existe y, con `fallback`, el agregado de sus unidades inferiores. `item: null`
 * significa "ese código no tiene datos en el nivel actual".
 *
 * Es la ÚNICA vía de resolución: `selectGroupAggregate` agrega justo lo que devuelve
 * esta función, de modo que la lista de miembros de la pestaña Grupos y la ficha
 * agregada del Inspector no pueden divergir.
 */
export function selectGroupMembers<T extends Fila>(
  items: readonly T[],
  group: SelectionGroup,
  fallback?: { hierarchy: Hierarchy; nivel: string },
  locale: Locale = "es",
): Array<{
  codigo: string;
  nivel: string;
  item: T | null;
  /** Presente si otro miembro del ámbito ya lo contiene: no suma (ver `core/solape`). */
  cubiertoPor?: Miembro;
  /** Por qué esta ubicación no aporta cifra, cuando se sabe. La lista lo enseña en
   *  lugar del genérico «sin datos aquí»: una fila sin número y sin explicación es lo
   *  que hace dudar de todo el agregado. */
  motivo?: string;
}> {
  const byCode = new Map(items.map((it) => [it.clave, it] as const));
  // Quién queda absorbido por quién. Sin jerarquía no se puede saber, y entonces se
  // comporta como siempre: todos suman.
  const absorbidos = fallback
    ? new Map(
        cubiertos(group.miembros, fallback.hierarchy).map(
          (c) => [`${c.miembro.nivel}:${c.miembro.codigo}`, c.por] as const,
        ),
      )
    : null;
  // El lookup HONRA su nivel: traduce el par a la forma con la que la ubicación
  // aparece en estos items y busca esa. Antes ignoraba el argumento y buscaba el
  // código a secas, de modo que `agregarJerarquico` bajaba un nivel y volvía a
  // preguntar por la misma cadena.
  const lookup = (nivel: string, codigo: string): T | undefined => {
    if (!fallback) return byCode.get(codigo);
    const flat = codigoRender({ nivel, codigo }, fallback.nivel, fallback.hierarchy);
    return flat === null ? undefined : byCode.get(flat);
  };

  return group.miembros.map((m) => {
    // El código con el que ESTE miembro aparece en el render actual. Sin jerarquía no se
    // puede saber si le toca ir agregado, así que queda su código a secas: un miembro de
    // otro nivel no casará con nada hasta que la jerarquía llegue, que es exactamente lo
    // que hace la selección desde el paso 10 —no pintar es preferible a pintar mal—.
    const codigo = fallback
      ? (codigoRender(m, fallback.nivel, fallback.hierarchy) ?? m.codigo)
      : m.codigo;

    const cubiertoPor = absorbidos?.get(`${m.nivel}:${m.codigo}`);
    // Un miembro absorbido se devuelve SIN dato y diciendo quién lo absorbe: la lista
    // lo sigue enseñando (el usuario lo puso ahí) y la suma no lo cuenta dos veces.
    if (cubiertoPor) {
      const codigoPor = fallback
        ? codigoRender(cubiertoPor, fallback.nivel, fallback.hierarchy)
        : null;
      const nombrePor = (codigoPor ? byCode.get(codigoPor)?.nombre : null) ?? cubiertoPor.codigo;
      return {
        codigo,
        nivel: m.nivel,
        item: null,
        cubiertoPor,
        motivo: t("datos.grupos.yaCuentaDentro", { nombre: nombrePor }, locale),
      };
    }

    const direct = byCode.get(codigo) ?? null;
    if (direct || !fallback) return { codigo, nivel: m.nivel, item: direct };

    // Sin dato directo: se agrega hacia abajo desde SU nivel, que ahora está guardado
    // en vez de deducirse del prefijo del código o del nivel que se esté pintando.
    return {
      codigo,
      nivel: m.nivel,
      item: agregarJerarquico(m.codigo, m.nivel, fallback.hierarchy, lookup, {
        nombre: codigo,
        conjunto: true,
        codigoIne: codigo,
      }),
    };
  });
}

// ─── Foco del Inspector ───────────────────────────────────────────────────────

/** De dónde sale la ubicación que pinta el Inspector. */
export type FocoFuente = "grupo" | "ubicacion" | "ambito" | "raiz";

/**
 * Precedencia del foco del Inspector, en función pura para poder testearla sin React:
 *
 *   grupo FIJADO  (el usuario clicó su chip: manda sobre todo, ni el hover ni la
 *                  selección del mapa lo pisan; se suelta explícitamente)
 *   > grupo DE LA UBICACIÓN (el mapa ya la está pintando con el valor de su grupo:
 *                  ver `grupoQuePinta`)
 *   > ubicación   (bajo el cursor o seleccionada)
 *   > grupo implícito (modo libre: el mapa solo enseña grupos, caer al agregado de la
 *                  raíz mentiría sobre lo que se está viendo)
 *   > ámbito      (la provincia del drill)
 *   > raíz        (agregado del país)
 *
 * `fuente` es lo que apaga drill, «volver», el badge de simulación y la edición.
 */
export function resolverFocoInspector<T extends Fila>(c: {
  grupoFijado: T | null;
  /** Agregado del grupo que ya pinta la ubicación enfocada, si lo hay. */
  grupoDeUbicacion?: T | null;
  ubicacion: T | null;
  grupoImplicito: T | null;
  ambito: T | null;
  raiz: T | null;
}): { item: T | null; fuente: FocoFuente | null } {
  if (c.grupoFijado) return { item: c.grupoFijado, fuente: "grupo" };
  if (c.grupoDeUbicacion) return { item: c.grupoDeUbicacion, fuente: "grupo" };
  if (c.ubicacion) return { item: c.ubicacion, fuente: "ubicacion" };
  if (c.grupoImplicito) return { item: c.grupoImplicito, fuente: "grupo" };
  if (c.ambito) return { item: c.ambito, fuente: "ambito" };
  if (c.raiz) return { item: c.raiz, fuente: "raiz" };
  return { item: null, fuente: null };
}

// ─── Pintado por grupo: el grupo se lee como UNA sola unidad ──────────────────

/** Lo que un grupo aporta a cada uno de sus miembros a la hora de pintarlos. */
export interface PintadoGrupo<T extends Fila = Fila> {
  grupo: SelectionGroup;
  /** Agregado del grupo (el mismo que enseña el Inspector al fijar su chip). */
  agregado: T;
}

export interface PintadoPorGrupo<T extends Fila = Fila> {
  /** Los items con los miembros de cada grupo ya sustituidos por su agregado. */
  items: readonly T[];
  /** `clave` → grupo que lo pinta y con qué agregado (para la ficha/leyenda). */
  porCodigo: Map<string, PintadoGrupo<T>>;
}

/**
 * Sustituye el valor de cada miembro de un grupo por el AGREGADO DEL GRUPO, dejando
 * intacta su identidad (`id`/`clave`/`nombre`) y su geometría.
 *
 * Un grupo es una selección de ubicaciones que se mira COMO SI FUESE UNA: el
 * Inspector ya enseñaba su ficha agregada, pero el mapa seguía coloreando cada
 * miembro por su propio dato, así que el grupo no se veía por ningún sitio como una
 * pieza. Al pasar por aquí, todos sus miembros comparten el color que corresponde al
 * valor del grupo —sea la coropleta del dato activo, el ganador o la participación—,
 * porque comparten el valor.
 *
 * Es la MISMA agregación que usa el Inspector (`selectGroupAggregate`, que a su vez
 * agrega justo lo que lista `selectGroupMembers`): mapa y ficha no pueden divergir.
 *
 * Reglas:
 *  - los agregados se calculan SIEMPRE sobre los items originales, así que el orden
 *    de los grupos no altera ningún valor;
 *  - si una ubicación está en varios grupos, la pinta el PRIMERO de la lista (el
 *    solapamiento es legítimo y el empate tiene que resolverse de forma estable);
 *  - un grupo sin ningún miembro con dato (`agregado === null`) no pinta nada: sus
 *    ubicaciones conservan su propio valor.
 */
export function pintarPorGrupo<T extends Fila>(
  items: readonly T[],
  grupos: SelectionGroup[],
  opts?: {
    /** La operación del escenario sobre el agregado de cada grupo (ver `selectGroupAggregate`). */
    reparto?: OperacionAgregado | null;
    /** Fallback jerárquico: un miembro sin dato directo agrega los de sus inferiores. */
    fallback?: { hierarchy: Hierarchy; nivel: string };
  },
): PintadoPorGrupo<T> {
  const porCodigo = new Map<string, PintadoGrupo<T>>();
  if (grupos.length === 0 || items.length === 0) return { items, porCodigo };

  for (const grupo of grupos) {
    if (grupo.miembros.length === 0) continue;
    const agregado = selectGroupAggregate(items, grupo, opts?.reparto, opts?.fallback);
    if (!agregado) continue;
    // Con la jerarquía a mano, cada miembro se traduce al código con el que SE PINTA en
    // este nivel; sin ella queda su código a secas (ver `selectGroupMembers`).
    const codigos = opts?.fallback
      ? codigosRender(
          // Un miembro absorbido por otro no aporta al valor del ámbito: pintarlo con
          // el color del grupo diría que sí. Lo pinta su contenedor, que sí suma.
          miembrosQueSuman(grupo.miembros, opts.fallback.hierarchy),
          opts.fallback.nivel,
          opts.fallback.hierarchy,
        )
      : grupo.miembros.map((m) => m.codigo);
    for (const codigo of codigos) {
      if (!porCodigo.has(codigo)) porCodigo.set(codigo, { grupo, agregado });
    }
  }
  if (porCodigo.size === 0) return { items, porCodigo };

  const pintados = items.map((it) => {
    const p = porCodigo.get(it.clave);
    if (!p) return it;
    // La identidad es la de la ubicación (la ficha sigue diciendo "Cataluña"); el
    // valor, el del grupo.
    return { ...p.agregado, id: it.id, clave: it.clave, nombre: it.nombre };
  });
  return { items: pintados, porCodigo };
}

/**
 * El grupo que YA está pintando esta ubicación, si el mapa la pinta por grupo.
 *
 * Es la puerta del criterio «clicar un miembro de un grupo enseña la ficha del grupo».
 * No basta con que la ubicación esté en un grupo: si el mapa la sigue pintando con su
 * propio valor (grupos ocultos, o un grupo sin dato en ninguno de sus miembros), la
 * ficha del grupo no explicaría lo que se ve. Cuando el mapa SÍ la ha teñido con el
 * color del grupo, en cambio, lo que se está mirando es el grupo: enseñar la provincia
 * a secas obliga a adivinar de dónde salió ese color.
 *
 * Una FUSIÓN nunca se promueve: es una ubicación por derecho propio (tiene su ficha,
 * su desglose en miembros y su borrado) y llega al foco por la rama `ubicacion`.
 */
export function grupoQuePinta<T extends Fila>(
  codigo: string | null,
  pintado: PintadoPorGrupo<T> | null,
): PintadoGrupo<T> | null {
  if (!codigo || !pintado || esFusion(codigo)) return null;
  return pintado.porCodigo.get(codigo) ?? null;
}

/**
 * ¿Este grupo contiene la unidad que el mapa llama `codigo`?
 *
 * Casa por el PAR (nivel, código), igual que `toggleInGroup`, y por eso necesita saber
 * qué nivel se está viendo: la provincia «09» es Burgos y la comunidad «09» es Cataluña.
 * Cuando esto se preguntaba al espejo plano, las dos eran la misma.
 */
export function grupoContiene(
  grupo: SelectionGroup | null | undefined,
  codigo: string | null | undefined,
  nivelVista: string,
): boolean {
  if (!grupo || !codigo) return false;
  const m = miembroDeCodigo(codigo, nivelVista);
  return grupo.miembros.some((x) => x.nivel === m.nivel && x.codigo === m.codigo);
}

/**
 * Los códigos de los miembros que están EN `nivel`.
 *
 * Es lo que necesita una fusión, que guarda un solo nivel a propósito
 * (`UbicacionFusionada`): un miembro de otro nivel no tiene un código con el que
 * fusionarse aquí, y meterlo con el suyo a secas era lo que hacía el espejo plano.
 */
export function codigosDelNivel(grupo: SelectionGroup, nivel: string): string[] {
  return grupo.miembros.filter((m) => m.nivel === nivel).map((m) => m.codigo);
}

/**
 * Nombre de cada unidad de `nivel` presente en `items`, por su código OFICIAL (el que
 * guardan los miembros y las fusiones).
 *
 * Hace falta porque los items no llevan nivel y los códigos se repiten entre niveles:
 * buscar el «09» de una CCAA en una lista de provincias devuelve Burgos. Un item con
 * código de agregado declara su nivel (`AGG:ccaa:id:N` es la comunidad): si es el pedido manda
 * sobre un código desnudo homónimo, y si es de otro nivel no cuenta.
 */
export function nombresDelNivel(
  items: readonly Fila[],
  nivel: string,
): Map<string, string> {
  const desnudos = new Map<string, string>();
  const declarados = new Map<string, string>();
  for (const it of items) {
    const n = nivelDeAgregado(it.clave);
    if (n === null) desnudos.set(it.clave, it.nombre);
    else if (n === nivel) declarados.set(codigoOficial(it.clave), it.nombre);
  }
  return new Map([...desnudos, ...declarados]);
}
