/**
 * El registro de dominios (docs/nucleo.md § 8): la lista de los dominios encendidos en este
 * build, en un orden fijo. El núcleo no lo importa; son los dominios y la interfaz quienes le
 * preguntan.
 *
 * Al cargarse instala en el núcleo el catálogo de medidas y lentes de este build
 * (`instalarCatalogo`, `lib/core/medida.ts`): lo importan, por su efecto, el store
 * (`lib/store/index.ts`) y los tests (`setupFiles` de `vitest.config.ts`).
 */
import { idDominioActivo } from "@/lib/core/dominioActivo";
import { LENTES_NUCLEO } from "@/lib/core/lentesNucleo";
import { instalarDominioDeCartografia } from "@/lib/core/cartografia";
import { crearCatalogo, instalarCatalogo, type CatalogoMedidas, type Lens, type QueryMetric } from "@/lib/core/medida";
import { MEDIDAS_NUCLEO } from "@/lib/core/medidasNucleo";
import { dominioElectoral } from "@/lib/dominios/electoral";
import { dominiosApagados } from "@/lib/dominios/encendidos";
import { dominioHistorico } from "@/lib/dominios/historico";
import type { CartografiaDominio, Dominio, IdDominio } from "@/lib/dominios/tipos";
import type { Clasificacion } from "@/lib/clasificacion";

export interface Registro {
  /** Los dominios encendidos, en el orden de la lista de todos. */
  readonly dominios: readonly Dominio[];
  /** Si el dominio está encendido. Un id que no es de ningún dominio: `false`. */
  encendido(id: IdDominio): boolean;
  /**
   * Las medidas de los dominios encendidos, en el orden del registro, y después las del núcleo
   * (el indicador genérico se ofrece tras las de cada dominio); más las identidades que aportan.
   * Las lentes, al revés: las del núcleo primero (el mapa político encabeza las listas) y después
   * las de los dominios encendidos, en el orden del registro. Y los agregadores de bloque de los
   * dominios encendidos (`agregadores`), lo que hace cada uno con su bloque cuando el escenario mueve
   * ubicaciones (`ajustadoresBloque`, `quitadoresBloque`), sus marcadores de fila (`marcadores`), los ids de sus
   * pestañas (`pestanas`) y de sus secciones del Inspector (`seccionesInspector`) y sus selecciones
   * del Inspector (`presetsInspector`, `presetInspector`), en el orden del registro. Un dominio
   * apagado no aporta nada: sus `kind` no se describen, el catálogo solo sabe que son de un
   * dominio apagado (`apagado`) y un agregado no lleva su bloque.
   */
  readonly catalogo: CatalogoMedidas;
  /**
   * El dominio de lo que se mira (`idDominioActivo`, `lib/core/dominioActivo.ts`): el de la
   * medida; sin medida, el de la lente; si no, ninguno. `null` también si es de uno apagado.
   */
  dominioActivo(m: QueryMetric | null, lens: Pick<Lens, "kind">): Dominio | null;
  /**
   * ¿Lo que aporta este dominio lleva la etiqueta «beta» (`EtiquetaBeta`)? Sí si está encendido y
   * su manifiesto dice `estado: "beta"`. `null` (el núcleo), un id que no es de ningún dominio o
   * uno apagado: no.
   */
  enBeta(id: IdDominio | null | undefined): boolean;
  /**
   * El dominio que tiene esta cartografía por propia (`cartografiaPropia`; `null` = la de por
   * defecto): el primero en el orden del registro, o `null` si es de todos (una moderna). Solo para
   * la cartografía que el catálogo no declara de ningún dominio (`instalarDominioDeCartografia`);
   * quien pinta lee `Cartografia.dominio` (`lib/core/cartografia.ts`).
   */
  dominioDeCartografia(fuente: string | null | undefined): Dominio | null;
  /**
   * Las cartografías que aportan los dominios encendidos (`Dominio.cartografia`, fase 3, C13), en el
   * orden del registro. Ninguna si ninguno la aporta (o están apagados): el núcleo no las nombra.
   */
  readonly cartografias: readonly CartografiaDominio[];
  /** La cartografía aportada cuyo nivel de la vista es `nivel`, o `null`. */
  cartografiaDeNivel(nivel: string | null | undefined): CartografiaDominio | null;
  /**
   * Las clasificaciones con que arranca una sesión (`Dominio.clasificaciones`): las de los
   * dominios encendidos, en el orden del registro, recién construidas. Ninguna si ninguno las
   * siembra.
   */
  clasificacionesIniciales(): Clasificacion[];
  /**
   * Lo que los dominios encendidos piden esperar antes de arrancar el lienzo (`Dominio.esperaDeArranque`):
   * una promesa que se resuelve cuando ya no queda nada, o `null` si no hay nada que esperar.
   */
  esperaDeArranque(): Promise<void> | null;
}

/**
 * El registro de `todos` menos los `apagados`. Puro: no lee el entorno ni toca sus argumentos.
 * Conserva el orden de `todos`; un id apagado que no está en `todos` no cuenta. Dos dominios con
 * el mismo id, o una medida, una lente o unas operaciones de escenario que declaran otro dominio
 * que el que las aporta, son un error de programación y lanzan.
 */
export function crearRegistro(todos: readonly Dominio[], apagados: ReadonlySet<IdDominio>): Registro {
  const ids = new Set<IdDominio>();
  for (const d of todos) {
    if (ids.has(d.id)) throw new Error(`Registro de dominios: el id «${d.id}» está repetido.`);
    ids.add(d.id);
    for (const m of d.medidas ?? []) {
      if (m.dominio !== d.id)
        throw new Error(`Registro de dominios: la medida «${m.kind}» de «${d.id}» declara el dominio «${m.dominio}».`);
    }
    for (const l of d.lentes ?? []) {
      if (l.dominio !== d.id)
        throw new Error(`Registro de dominios: la lente «${l.kind}» de «${d.id}» declara el dominio «${l.dominio}».`);
    }
    if (d.escenario && d.escenario.dominio !== d.id)
      throw new Error(`Registro de dominios: las operaciones de escenario de «${d.id}» declaran el dominio «${d.escenario.dominio}».`);
  }
  const dominios = Object.freeze(todos.filter((d) => !apagados.has(d.id)));
  const encendidos = new Set(dominios.map((d) => d.id));
  const kindsApagados = todos
    .filter((d) => !encendidos.has(d.id))
    .flatMap((d) => [...(d.medidas ?? []), ...(d.lentes ?? [])].map((x) => x.kind));
  const catalogo = crearCatalogo([...dominios.flatMap((d) => d.medidas ?? []), ...MEDIDAS_NUCLEO], {
    relaciones: dominios.flatMap((d) => d.relaciones ?? []),
    lentes: [...LENTES_NUCLEO, ...dominios.flatMap((d) => d.lentes ?? [])],
    apagados: kindsApagados,
    agregadores: dominios.flatMap((d) => (d.agregar ? [d.agregar] : [])),
    ajustadoresBloque: dominios.flatMap((d) => (d.reasignacion ? [d.reasignacion.ajustarBloque] : [])),
    quitadoresBloque: dominios.flatMap((d) => (d.reasignacion ? [d.reasignacion.sinBloque] : [])),
    marcadores: dominios.flatMap((d) => (d.marcaFila ? [d.marcaFila] : [])),
    pestanas: dominios.flatMap((d) => d.pestanas ?? []),
    seccionesInspector: dominios.flatMap((d) => d.seccionesInspector ?? []),
    presetsInspector: dominios.flatMap((d) => d.presetsInspector ?? []),
    presetInspector: new Map(dominios.flatMap((d) => (d.presetInspector ? [[d.id, d.presetInspector] as const] : []))),
    operacionesEscenario: dominios.flatMap((d) => (d.escenario ? [d.escenario] : [])),
  });
  const porId = new Map(dominios.map((d) => [d.id, d] as const));
  const cartografias = Object.freeze(dominios.flatMap((d) => (d.cartografia ? [d.cartografia] : [])));
  return {
    dominios,
    encendido: (id) => encendidos.has(id),
    catalogo,
    dominioActivo(m, lens) {
      const id = idDominioActivo(m, lens, catalogo);
      return id === null ? null : (porId.get(id) ?? null);
    },
    enBeta: (id) => id != null && porId.get(id)?.estado === "beta",
    dominioDeCartografia: (fuente) => dominios.find((d) => d.cartografiaPropia?.(fuente ?? null)) ?? null,
    cartografias,
    cartografiaDeNivel: (nivel) => (nivel ? (cartografias.find((c) => c.nivel === nivel) ?? null) : null),
    clasificacionesIniciales: () => dominios.flatMap((d) => d.clasificaciones?.() ?? []),
    esperaDeArranque() {
      const esperas = dominios.flatMap((d) => {
        const e = d.esperaDeArranque?.() ?? null;
        return e ? [e] : [];
      });
      if (esperas.length <= 1) return esperas[0] ?? null;
      return Promise.all(esperas).then(() => undefined);
    },
  };
}

/**
 * Todos los dominios, en el orden fijo del registro: el mismo que `MANIFIESTOS` (lo comprueba
 * `registro.test.ts`). El que todavía no aporta nada entra con su manifiesto.
 */
export const TODOS: readonly Dominio[] = [dominioElectoral, dominioHistorico];

/** El registro de este build: todos menos los que apaga `NEXT_PUBLIC_DOMINIOS_APAGADOS`. */
export const REGISTRO: Registro = crearRegistro(TODOS, dominiosApagados());

instalarCatalogo(REGISTRO.catalogo);
// El dominio de una cartografía que el catálogo no declara (`Cartografia.dominio`, fase 6, H1).
instalarDominioDeCartografia((id) => REGISTRO.dominioDeCartografia(id)?.id ?? null);
