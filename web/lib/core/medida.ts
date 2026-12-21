/**
 * Medidas y dominios vistos desde el núcleo (docs/nucleo.md § 8). El núcleo no sabe qué dominios
 * hay: solo conoce su id, que es una cadena cualquiera. Cada dominio se registra desde
 * `lib/dominios/` y el núcleo no importa nada de allí (frontera en `eslint.config.mjs`).
 *
 * `QueryMetric` (qué se mide) y `Lens` (cómo se pinta) son uniones ABIERTAS: el núcleo declara
 * sus variantes y deja dos interfaces vacías, `MedidasDeDominio` y `LentesDeDominio`, que cada
 * dominio amplía desde su módulo con `declare module "@/lib/core/medida"` (una entrada por
 * dominio, con su id como clave). Las ampliaciones son solo de tipos: el bundle no las importa.
 * Las engancha `lib/store/types.ts`, que reexporta las dos uniones al resto de la app.
 *
 * Lo que se sabe de cada medida en ejecución está en su DESCRIPTOR (`DescriptorMedida`): cómo se
 * lee de una fila, cómo viaja en un enlace, cómo se valida, en qué vistas se ofrece… Y de cada
 * lente, en el suyo (`DescriptorLente`): qué medida pinta, cómo viaja, cómo la pinta el mapa y
 * sobre qué cartografías vale. El núcleo pregunta al CATÁLOGO por el `kind` en vez de repartir
 * `switch` y tablas por la app. El catálogo lo arma el registro de dominios
 * (`lib/dominios/registro.ts`) con las medidas y lentes del núcleo y las de los dominios
 * encendidos (y lo demás que estos aportan al núcleo: identidades del solver, agregadores de su
 * bloque), y lo instala aquí con `instalarCatalogo` al cargarse: inversión de dependencia, el
 * núcleo no importa el registro. Sin instalar, el catálogo tiene solo el núcleo.
 */
import type { ClaveI18n, Locale } from "@/lib/i18n";
import type { AgregadorDominio, AjustadorBloque, QuitadorBloque } from "./agregado";
import type { Cartografia } from "./cartografia";
import type { DiccionarioCategorias } from "./categoria";
import type { ClaseDato } from "./clasesDato";
import type { OperacionesEscenario } from "./escenario";
import type { Fila, MarcadorDominio } from "./fila";
import type { Formula } from "./formula";
import type { PresetInspectorDominio } from "./inspectorFields";
import { LENTES_NUCLEO } from "./lentesNucleo";
import { MEDIDAS_NUCLEO } from "./medidasNucleo";
import type { Procedencia } from "./procedencia";
import type { GobiernoFicha } from "./tooltip";
import type { CeldaDeUnidad } from "./unidadesDeLente";
import type { MetaCampo, Relacion } from "./relaciones";
import { SEP_MEDIDA } from "./textoMedida";

/** Id de un dominio registrado. */
export type IdDominio = string;

/** Las medidas que el núcleo sabe leer sin ningún dominio. */
export type MedidaNucleo =
  // ─ Indicador (esquema `indicadores`): dato por ubicación ─
  // `variante`/`periodo` opcionales → el backend resuelve el agregado total y el
  // periodo más reciente. `fuente` (source_id) opcional escoge el proveedor cuando
  // un mismo dato lo dan varias fuentes (INE, FMI…). Se enriquece en `item.indicadores[codigo]`.
  // `dimensiones` es la EXPRESIÓN controlada pedida (migración 084): qué moneda,
  // a qué precios, con qué año base, y si va per cápita. Ortogonal a `variante`,
  // que es el recorte de metadata cruda del proveedor. Opcional: sin ella se
  // sirve la expresión por defecto del indicador, que es lo que pasaba siempre.
  | { kind: "indicador"; codigo: string; variante?: Record<string, string>; dimensiones?: Record<string, string>; periodo?: string; fuente?: string; dataset?: string }
  // ─ Fórmula (tarea 10): una métrica compuesta de indicadores con un conjunto CERRADO
  // de operadores (`lib/core/formula.ts`). Lleva su definición DENTRO, como una medida
  // de dominio puede llevar sus parámetros: un escenario que la pinta se reproduce
  // aunque se borre del catálogo de fórmulas. Un build anterior la lee como métrica
  // desconocida (`sanearMetrica` → null) y cae a «sin dato».
  | { kind: "formula"; formula: Formula };

/** Las lentes que el núcleo pinta sin ningún dominio. */
export type LenteNucleo =
  | { kind: "politico" } // mapa político: color plano que distingue vecinas, sin dato detrás
  | { kind: "query"; queryId: string }; // resalta territorios que pasan una QueryDef

/**
 * Las medidas que aporta cada dominio, por id de dominio. Vacía en el núcleo: la amplía cada
 * dominio con `declare module "@/lib/core/medida" { interface MedidasDeDominio { <id>: … } }`.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- la amplía cada dominio con declare module
export interface MedidasDeDominio {}

/** Las lentes que aporta cada dominio, por id de dominio. Vacía en el núcleo, como `MedidasDeDominio`. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- la amplía cada dominio con declare module
export interface LentesDeDominio {}

/** Qué campo medir en cada territorio: las medidas del núcleo más las de los dominios. */
export type QueryMetric = MedidaNucleo | MedidasDeDominio[keyof MedidasDeDominio];

/**
 * Qué representa el coloreado del mapa (lente base): las lentes del núcleo más las de los
 * dominios. Eje ortogonal al nivel territorial y a la versión.
 */
export type Lens = LenteNucleo | LentesDeDominio[keyof LentesDeDominio];

// ─── Descriptores ────────────────────────────────────────────────────────────

/**
 * Identidad canónica de una medida: su clave en la selección de datos y, para las de dominio,
 * el texto del `d=` del enlace (`pct_votos:PSOE`). La da `claveMedida`.
 */
export type ClaveMedida = string;

/**
 * Tipo del valor que produce la medida. Gobierna formato y comparabilidad. `categoria` (fase 6,
 * H5): el valor es una categoría de un diccionario (`lib/core/categoria.ts`), con etiqueta y color;
 * como el texto, no se resta ni se clasifica: se filtra por pertenencia y se compara cambió / igual.
 */
export type TipoMedida = "numero" | "porcentaje" | "entero" | "texto" | "categoria";

/**
 * Cómo se combina la medida al agregar varias ubicaciones en una:
 * - `suma`          votos, censo, escaños, un indicador extensivo → sumar.
 * - `recomponer`    porcentajes, medias ponderadas → recalcular sobre los totales agregados.
 * - `no_agregable`  ganador, deltas, un índice → sin agregado directo.
 * - `heredar`       una categoría (quién gobierna): hacia arriba no se agrega (como `no_agregable`);
 *                   hacia abajo, una unidad sin valor toma el de la que la contiene, marcado como
 *                   heredado (`heredarHaciaAbajo`, `lib/core/agregacion.ts`).
 * Lo que un dominio hace sobre el agregado ya compuesto (el re-reparto electoral) no es una regla de la
 * medida: es una operación del escenario (`OperacionAgregado`, `lib/core/agregado.ts`).
 */
export type AgregacionMedida = "suma" | "recomponer" | "no_agregable" | "heredar";

/**
 * Con qué rampa se pinta la medida en una coropleta (docs/diseno-producto.md §4.2):
 * - `secuencial`  magnitud que solo crece: `--seq-*` (por defecto).
 * - `divergente`  cambio con signo (Δ): `--div-*`, simétrica alrededor de un punto medio
 *                 declarado (0 = sin cambio).
 */
export type EscalaMedida = "secuencial" | "divergente";

/**
 * Dónde se ofrece una medida para elegirla. Sustituye a las listas de `kind` que tenía cada vista:
 * - `dato`      el selector del dato activo (lo que el mapa pinta como coropleta).
 * - `tabla`     las columnas de la Tabla.
 * - `dispersion` los ejes de la Dispersión.
 * - `consulta`  las condiciones de una consulta (el gradiente: las de `consulta` que no son texto).
 * - `inspector` el «+» de campos del Inspector (los indicadores se ofrecen aparte).
 * - `operando`  los operandos A y B de una métrica guardada (Δ y ratio).
 */
export type VistaQueOfrece = "dato" | "tabla" | "dispersion" | "consulta" | "inspector" | "operando";

/**
 * Lo que una medida necesita leer además de su fila, por id de dominio: el núcleo no lo mira y
 * cada descriptor lee solo lo de su dominio (el electoral: las filas de otras elecciones).
 */
export type ContextoLectura = Readonly<Partial<Record<IdDominio, unknown>>>;

/**
 * Todo lo que el núcleo sabe de un `kind` de medida. Lo aporta el núcleo (`indicador`, `formula`,
 * en `medidasNucleo.ts`) o el dominio que registra la medida.
 */
export interface DescriptorMedida<M extends QueryMetric = QueryMetric> {
  kind: M["kind"];
  /** El dominio que la aporta; `null` = el núcleo. */
  dominio: IdDominio | null;
  tipo: TipoMedida;
  /** El tipo de una medida concreta, cuando no es el de su `kind` (una fórmula «% de»). */
  tipoDe?(m: M): TipoMedida;
  agregacion: AgregacionMedida;
  /** La regla de una medida concreta, cuando no es la de su `kind` (la de un indicador es dato). */
  agregacionDe?(m: M): AgregacionMedida;
  /** La regla de agregación en palabras; sin ella, la genérica de `agregacion`. */
  reglaAgregacion?(m: M, locale: Locale): string;
  /** Rampa de la coropleta. Ausente = `secuencial`. */
  escala?: EscalaMedida;
  /**
   * Con `tipo: "categoria"`: su diccionario, si lo sabe sin datos. Ausente, o `null`, = lo trae el
   * dato servido en cada celda (`Celda.categoria`, de `SerieServida.categorias`). Lo leen
   * `categoriaEn` y la leyenda (`lib/core/categoria.ts`).
   */
  categorias?(m: M): DiccionarioCategorias | null;
  /**
   * `coropleta`: el mapa la pinta como dato (gradiente); `lente`: la pintan las lentes que la
   * codifican (`DescriptorLente.codifica`), como el resultado electoral. Una medida de lente no
   * es una columna de la selección de datos ni una coropleta: es «lo que se mira» del dominio.
   */
  pintado: "coropleta" | "lente";
  /** Con `pintado: "lente"`, el `kind` de la lente con que se pinta si la vista no trae una suya. */
  lenteDefecto?: string;
  /**
   * ¿Vale sobre esta cartografía, por sus capacidades (`lib/core/cartografia.ts`; `null` = una que
   * el catálogo no tiene: sin fecha, la de hoy)? Ausente = sobre cualquiera. Si no vale, la vista
   * cae a «sin dato» con el mapa político (`vistaParaCartografia`, `datoActivo.ts`).
   */
  admiteCartografia?(c: Cartografia | null): boolean;
  /** Dónde se ofrece para elegirla. */
  ofrecidaEn: ReadonlySet<VistaQueOfrece>;
  /** Qué parámetro lleva (gobierna el editor del selector): `none`, `indicador`, `formula` o el del dominio. */
  param: string;
  /** Lee filas de OTRA coordenada (otra elección): las recibe en su `ContextoLectura`. */
  cruzada?: boolean;
  /** Con `cruzada`: el periodo de su dominio contra el que lee (la elección de `ganador_en`); `""` si ninguno. */
  periodoCruzado?(m: M): string;
  /**
   * La forma GUARDADA de la medida, si no es la de memoria: la que escriben el escenario, las vistas,
   * las consultas guardadas y el almacén del navegador, para que un build anterior la abra igual (las
   * cruzadas: `periodo` en memoria, `eleccionId` guardada; fase 5, P8c1). Lo lee `validar`.
   */
  aGuardada?(m: M): Record<string, unknown>;
  /**
   * Es un campo editable de la ubicación: entra en las identidades del solver
   * (`lib/core/relaciones.ts`) y en las ediciones del escenario.
   */
  campo?: MetaCampo;
  /** Etiqueta legible con sus parámetros (ejes, tooltips). */
  label(m: M, locale: Locale): string;
  /** Etiqueta genérica sin parámetros (la opción del desplegable). */
  optionLabel(locale: Locale): string;
  /**
   * Cómo se llama lo que vale en cada ubicación, cuando no es su etiqueta: el resultado
   * electoral vale su ganador. Es la cabecera de la columna de valor de la exportación. Ausente
   * = su etiqueta (`label`).
   */
  rotuloValor?(m: M, locale: Locale): string;
  /** Con qué empieza su texto (`ind` para el indicador). Ausente = el `kind`. */
  prefijo?: string;
  /** Texto de la medida (`pct_votos:PSOE`); `null` = no cabe en un enlace. */
  aTexto(m: M): string | null;
  /** Medida de un texto: `resto` es lo que va tras `<prefijo>:`, `null` si no hay separador. */
  deTexto(resto: string | null): M | undefined;
  /** Su clave de identidad (`claveMedida`); ausente = su texto. */
  clave?(m: M, dims?: Record<string, string> | null): ClaveMedida;
  /** La medida de un payload persistido, con su forma comprobada; `null` si no es utilizable. */
  validar(raw: Record<string, unknown>): M | null;
  /**
   * Una medida de este `kind` que conserva los parámetros compatibles de `prev`. `categorias`:
   * las del dato desglosado que se mira (los partidos de la elección activa), para el defecto.
   * `null` si no se llega a esta medida así (una fórmula sale del catálogo de cálculos).
   */
  crear(prev: QueryMetric | null, categorias?: readonly string[]): M | null;
  /**
   * Su valor en una fila (`lib/core/fila.ts`). Se lee siempre a través de `valorDe` o `celdaDe`.
   * Una medida de dominio lee el bloque que su dominio añade a la fila; si la fila no lo trae, no
   * tiene valor.
   */
  leer(fila: Fila, m: M, ctx?: ContextoLectura): number | string | null;
  /**
   * La clave bajo la que su valor se guarda en las columnas de valores de la fila (`indicadores`,
   * `indicadoresProcedencia`, `licencias`…): la de un indicador es su clave efectiva. Ausente = no
   * se guarda, se calcula al leer (una fórmula, una medida de dominio). La usa `celdaDe`.
   */
  ranura?(m: M): string;
  /**
   * El origen de su valor en una fila cuando no tiene `ranura` (el de un resultado electoral
   * agregado desde sus inferiores). Ausente, o `undefined`, = observado. La usa `celdaDe`.
   */
  origen?(fila: Fila, m: M): Procedencia | undefined;
}

/**
 * Cómo pinta el mapa una lente: el `kind` de su modo y sus parámetros (el `MapMode` de
 * `components/ElectionMap.tsx`). El núcleo no conoce los modos: los declara cada lente.
 */
export type ModoMapa = { readonly kind: string } & Readonly<Record<string, unknown>>;

/**
 * Lo que una lente necesita del tema del mapa para dar color (`TokensMapa`, `lib/map/tokensMapa.ts`):
 * el gris de contexto (`--map-fuera`) y la rampa secuencial (`--seq-*`) vigentes.
 */
export interface TemaLente {
  fuera: string;
  seq: readonly string[];
}

/**
 * El icono de una lente en las listas, por su id: el nombre del icono en kebab-case (`map`,
 * `trophy`). El núcleo es TypeScript puro y no importa componentes: el id lo resuelve la interfaz
 * (`iconoDe`, `components/ui/iconos.tsx`).
 */
export type IdIcono = string;

/**
 * Todo lo que el núcleo sabe de un `kind` de lente. Lo aporta el núcleo (`politico`, `query`, en
 * `lentesNucleo.ts`) o el dominio que registra la lente.
 */
export interface DescriptorLente<L extends Lens = Lens> {
  kind: L["kind"];
  /** El dominio que la aporta; `null` = el núcleo. */
  dominio: IdDominio | null;
  /**
   * El `kind` de la medida que pinta; `null` = no pinta ninguna (el mapa político, una consulta,
   * el Gobierno). Las que no pintan medida se ofrecen siempre y, al elegirlas, quitan el dato; las
   * que pintan una, solo sin dato activo (con un dato, el mapa es su coropleta).
   */
  codifica: string | null;
  /** Su rótulo en las listas de lentes (el Gestor, la ficha «Codificación»). */
  claveRotulo: ClaveI18n;
  /** Su ayuda en el Gestor. */
  claveAyuda?: ClaveI18n;
  /** Su icono en el Gestor (`IdIcono`). */
  icono?: IdIcono;
  /**
   * Las lentes concretas que ofrecen las listas, en orden: la del `kind` si no lleva parámetros,
   * una por valor si los lleva (los tres puestos del podio). Vacía = no se elige de una lista (la
   * de consulta se pone desde Consultas).
   */
  opciones: readonly L[];
  /** Con varias opciones, el rótulo corto de cada una («2º»). */
  rotuloOpcion?(l: L, locale: Locale): string;
  /** Con varias opciones, la ayuda de cada una. */
  ayudaOpcion?(l: L, locale: Locale): string;
  /** Su texto en el `l=` del enlace (`podio:2`); `null` = no cabe (la de consulta es local). */
  aTexto(l: L): string | null;
  /** Lente de un texto: `resto` es lo que va tras `<kind>:`, `null` si no hay separador. */
  deTexto(resto: string | null): L | undefined;
  /** La lente de un payload persistido, solo con sus campos; `null` si no es utilizable. */
  validar(raw: Record<string, unknown>): L | null;
  /** Cómo la pinta el mapa. */
  modoMapa(l: L): ModoMapa;
  /**
   * Los colores con que pinta cada unidad (fase 5, P6b: un solo camino de color): {clave → color}
   * de las filas que se miran, calculados fuera del mapa por quien aporta la lente. El mapa los pinta
   * por el camino general (`coloresOverride`, `coloresDeLente` en `lib/core/lens.ts`), como los de un
   * dato. Ausente, y sin `clases`, = no da colores desde las filas (el mapa político colorea la
   * geometría; la consulta y el Gobierno los calcula el lienzo).
   */
  colores?(l: L, filas: readonly Fila[], tema: TemaLente): Array<{ clave: string; color: string }>;
  /**
   * Si pinta una medida NUMÉRICA por clases (la participación): la medida y su clasificación por
   * defecto. Se pinta con el mecanismo general de clases (`coloresPorClase`, `lib/core/clasesDato.ts`).
   */
  clases?(l: L): { medida: QueryMetric; clases: readonly ClaseDato[] };
  /**
   * ¿La fila tiene un valor que la lente enseñe? Decide si el valor de un grupo ya se ve en el mapa
   * (y su relleno de identidad sobra). Ausente = si la lente le da color.
   */
  conValor?(fila: Fila): boolean;
  /**
   * La medida cuyo valor pinta en cada ubicación, para decirlo con palabras (los avisos del modo
   * «Ubicaciones» del lienzo): el ganador con la lente del ganador, la participación con la suya.
   * Ausente = no pinta un valor que se pueda decir (el mapa político, el podio, el Gobierno).
   */
  valor?(l: L): QueryMetric;
  /**
   * Se pinta ENCIMA del dato que se mira, sin sustituirlo (la consulta resaltada): vale con
   * cualquier dato, también con una medida de lente, y elegirla no cambia el dato.
   */
  superpuesta?: boolean;
  /**
   * ¿Vale sobre esta cartografía (la de la `fuenteFronteras` de la vista, por sus capacidades;
   * `null` = una que el catálogo no tiene: sin fecha, la de hoy)? Si no, la vista cae al mapa
   * político (`lenteParaFuente`, `lib/core/datoActivo.ts`).
   */
  admiteCartografia(c: Cartografia | null): boolean;
  /**
   * (Fase 6, H7.) Pinta una medida CATEGÓRICA que no viaja en las filas de la vista: el mapa la pide
   * por `/api/datos` para las unidades pintadas (`u=`), en la fecha del mapa y con `regla=vigente`, y
   * la pinta por el camino general de las categóricas (color, marca de lo heredado y leyenda;
   * `lib/core/unidadesDeLente.ts`). Lo que la lente añade es suyo: los textos, la atribución y la
   * línea del hover. La lente Gobierno del módulo histórico.
   */
  deUnidades?: LenteDeUnidades;
}

/** Lo que declara una lente que pinta una medida categórica por unidad (`DescriptorLente.deUnidades`). */
export interface LenteDeUnidades {
  /** El indicador que se pide (`MedidaPedida.indicador` de `/api/datos`). */
  indicador: string;
  /**
   * Valores que la leyenda cuenta como «sin categoría conocida» (con su muestra gris, al final), no
   * como una entrada más (`OpcionesLeyendaCategorica.sinCategoria`).
   */
  sinCategoria?: readonly string[];
  /** Los textos de su leyenda (`LeyendaCategorica`). */
  leyenda: TextosLeyendaCategorica;
  /** De dónde salen los datos (la línea «Fuente: …» de la leyenda), de los detalles de las celdas pintadas. */
  atribucion?(detalles: readonly unknown[], locale: Locale): string[];
  /** La línea de la ficha de hover de una unidad: su celda (sin ella, `undefined`) y si aún se está pidiendo. */
  ficha?(celda: CeldaDeUnidad | undefined, cargando: boolean, locale: Locale): GobiernoFicha;
}

/** Los textos de una leyenda categórica que no son los de por defecto (claves de i18n). */
export interface TextosLeyendaCategorica {
  titulo: ClaveI18n;
  /** «y N más», con `count`. */
  mas: ClaveI18n;
  sinCategoria: ClaveI18n;
  sinDato: ClaveI18n;
  heredado: ClaveI18n;
  /** Sin ninguna entrada ni «sin categoría»: mientras se pide y cuando ya llegó. */
  cargando: ClaveI18n;
  vacia: ClaveI18n;
  /** «Fuente: {fuentes}». */
  fuente: ClaveI18n;
}

/**
 * Las medidas y lentes que se pueden pintar y elegir: las del núcleo y las de los dominios
 * encendidos.
 */
export interface CatalogoMedidas {
  /** El descriptor de un `kind`; `null` si nadie lo registra (o su dominio está apagado). */
  medida(kind: string): DescriptorMedida | null;
  /** El descriptor por el prefijo de su texto (`ind`, `pct_votos`…). */
  medidaPorPrefijo(prefijo: string): DescriptorMedida | null;
  /** Todas, en orden de oferta. */
  medidas(): readonly DescriptorMedida[];
  /** Las identidades entre campos que aportan los dominios (las del núcleo, en `relaciones.ts`). */
  relaciones(): readonly Relacion[];
  /** El descriptor de una lente; `null` si nadie la registra (o su dominio está apagado). */
  lente(kind: string): DescriptorLente | null;
  /** Todas las lentes, en orden de oferta. */
  lentes(): readonly DescriptorLente[];
  /**
   * ¿El `kind` (de medida o de lente) es de un dominio que este build trae pero tiene apagado?
   * No es desconocido: lo guardado con él se lee como «sin dato» (su lente, el mapa político).
   */
  apagado(kind: string): boolean;
  /**
   * Los agregadores de bloque de los dominios encendidos (`Dominio.agregar`), en el orden del
   * registro: `agregar()` (`lib/core/ambito.ts`) los compone con las columnas generales.
   */
  agregadores(): readonly AgregadorDominio[];
  /**
   * Los ajustes del bloque de los dominios encendidos en un padre al que el escenario le quita y le
   * añade piezas (`Dominio.reasignacion.ajustarBloque`), en el orden del registro:
   * `ajustarPorReasignacion` (`lib/core/reasignacion.ts`) los compone con el delta de los indicadores.
   */
  ajustadoresBloque(): readonly AjustadorBloque[];
  /**
   * Cómo quita cada dominio encendido su bloque de una fila (`Dominio.reasignacion.sinBloque`), en el
   * orden del registro (`sinBloquesDeDominio`, `lib/core/reasignacion.ts`).
   */
  quitadoresBloque(): readonly QuitadorBloque[];
  /**
   * Los marcadores de fila de los dominios encendidos (`Dominio.marcaFila`), en el orden del
   * registro: `marcaDeFila` (`lib/core/fila.ts`) da el primero que señale la fila.
   */
  marcadores(): readonly MarcadorDominio[];
  /**
   * Los ids de las pestañas del panel de datos que registran los dominios encendidos
   * (`Dominio.pestanas`; sus paneles van en su interfaz, con React). Con ellos se valida una
   * pestaña persistida sin cargar componentes (`esPestanaRegistrada`).
   */
  pestanas(): readonly string[];
  /**
   * Los ids de las secciones del Inspector que registran los dominios encendidos
   * (`Dominio.seccionesInspector`; sus componentes van en su interfaz). Con ellos se valida una
   * selección persistida sin cargar componentes (`esRelacionInspector`, `inspectorFields.ts`).
   */
  seccionesInspector(): readonly string[];
  /**
   * Las selecciones predeterminadas del Inspector que registran los dominios encendidos
   * (`Dominio.presetsInspector`), en el orden del registro: `inspectorPresets` las pone delante
   * de las del núcleo.
   */
  presetsInspector(): readonly PresetInspectorDominio[];
  /**
   * La selección del Inspector que aporta un dominio encendido cuando lo que se mira es suyo
   * (`Dominio.presetInspector`); `null` si no aporta ninguna, si está apagado o sin dominio.
   */
  presetInspector(dominio: IdDominio | null): string | null;
  /**
   * Lo que el núcleo necesita de las operaciones de escenario de los dominios encendidos
   * (`Dominio.escenario`), en el orden del registro: la procedencia de un valor
   * (`lib/core/origen.ts`).
   */
  operacionesEscenario(): readonly OperacionesEscenario[];
}

/** Lo que el catálogo lleva además de las medidas. */
export interface PiezasCatalogo {
  /** Las identidades entre campos que aportan los dominios. */
  relaciones?: readonly Relacion[];
  /** Las lentes, en orden de oferta. */
  lentes?: readonly DescriptorLente[];
  /** Los `kind` de los dominios apagados (`apagado`). */
  apagados?: Iterable<string>;
  /** Los agregadores de bloque de los dominios, en orden. */
  agregadores?: readonly AgregadorDominio[];
  /** Los ajustes del bloque de los dominios por una reasignación, en orden. */
  ajustadoresBloque?: readonly AjustadorBloque[];
  /** Cómo quita cada dominio su bloque de una fila, en orden. */
  quitadoresBloque?: readonly QuitadorBloque[];
  /** Los marcadores de fila de los dominios, en orden. */
  marcadores?: readonly MarcadorDominio[];
  /** Los ids de las pestañas que registran los dominios. */
  pestanas?: readonly string[];
  /** Los ids de las secciones del Inspector que registran los dominios. */
  seccionesInspector?: readonly string[];
  /** Las selecciones del Inspector que registran los dominios, en orden. */
  presetsInspector?: readonly PresetInspectorDominio[];
  /** La selección del Inspector de cada dominio que aporta una. */
  presetInspector?: ReadonlyMap<IdDominio, string>;
  /** Las operaciones de escenario de los dominios, en orden. */
  operacionesEscenario?: readonly OperacionesEscenario[];
}

/**
 * El catálogo de unas medidas y unas lentes, en el orden dado (es el orden en que se ofrecen).
 * Un `kind` o un prefijo repetido es un error de programación y lanza.
 */
export function crearCatalogo(medidas: readonly DescriptorMedida[], piezas: PiezasCatalogo = {}): CatalogoMedidas {
  const porKind = new Map<string, DescriptorMedida>();
  const porPrefijo = new Map<string, DescriptorMedida>();
  for (const d of medidas) {
    const prefijo = d.prefijo ?? d.kind;
    if (porKind.has(d.kind)) throw new Error(`Catálogo de medidas: el kind «${d.kind}» está repetido.`);
    if (porPrefijo.has(prefijo)) throw new Error(`Catálogo de medidas: el prefijo «${prefijo}» está repetido.`);
    porKind.set(d.kind, d);
    porPrefijo.set(prefijo, d);
  }
  const lentesPorKind = new Map<string, DescriptorLente>();
  for (const d of piezas.lentes ?? []) {
    if (lentesPorKind.has(d.kind)) throw new Error(`Catálogo de medidas: la lente «${d.kind}» está repetida.`);
    lentesPorKind.set(d.kind, d);
  }
  const lista = Object.freeze([...medidas]);
  const rels = Object.freeze([...(piezas.relaciones ?? [])]);
  const lentes = Object.freeze([...lentesPorKind.values()]);
  const apagados = new Set(piezas.apagados ?? []);
  const agregadores = Object.freeze([...(piezas.agregadores ?? [])]);
  const ajustadoresBloque = Object.freeze([...(piezas.ajustadoresBloque ?? [])]);
  const quitadoresBloque = Object.freeze([...(piezas.quitadoresBloque ?? [])]);
  const marcadores = Object.freeze([...(piezas.marcadores ?? [])]);
  const pestanas = Object.freeze([...(piezas.pestanas ?? [])]);
  const seccionesInspector = Object.freeze([...(piezas.seccionesInspector ?? [])]);
  const presetsInspector = Object.freeze([...(piezas.presetsInspector ?? [])]);
  const presetPorDominio = new Map(piezas.presetInspector ?? []);
  const operacionesEscenario = Object.freeze([...(piezas.operacionesEscenario ?? [])]);
  return {
    medida: (kind) => porKind.get(kind) ?? null,
    medidaPorPrefijo: (prefijo) => porPrefijo.get(prefijo) ?? null,
    medidas: () => lista,
    relaciones: () => rels,
    lente: (kind) => lentesPorKind.get(kind) ?? null,
    lentes: () => lentes,
    apagado: (kind) => apagados.has(kind),
    agregadores: () => agregadores,
    ajustadoresBloque: () => ajustadoresBloque,
    quitadoresBloque: () => quitadoresBloque,
    marcadores: () => marcadores,
    pestanas: () => pestanas,
    seccionesInspector: () => seccionesInspector,
    presetsInspector: () => presetsInspector,
    presetInspector: (dominio) => (dominio === null ? null : (presetPorDominio.get(dominio) ?? null)),
    operacionesEscenario: () => operacionesEscenario,
  };
}

let instalado: CatalogoMedidas | null = null;
let soloNucleo: CatalogoMedidas | null = null;

/** Instala el catálogo de la app. Lo llama el registro de dominios al cargarse. */
export function instalarCatalogo(c: CatalogoMedidas): void {
  instalado = c;
}

/** El catálogo instalado; sin instalar, el del núcleo solo. */
export function catalogo(): CatalogoMedidas {
  return instalado ?? (soloNucleo ??= crearCatalogo(MEDIDAS_NUCLEO, { lentes: LENTES_NUCLEO }));
}

// ─── Lo que se pregunta al catálogo ──────────────────────────────────────────

const esPlano = (x: unknown): x is Record<string, unknown> => {
  if (!x || typeof x !== "object") return false;
  const proto = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
};

/**
 * Lo que se va a guardar (un escenario, una vista, una consulta, el almacén del navegador), con cada
 * medida en su forma guardada (`DescriptorMedida.aGuardada`): recorre objetos planos y listas, y cada
 * objeto con un `kind` cuyo descriptor declara forma guardada se escribe en ella. Devuelve lo mismo
 * (la misma referencia) donde no cambia nada.
 */
export function medidasAGuardar<T>(x: T): T {
  if (Array.isArray(x)) {
    let cambio = false;
    const r = x.map((v) => {
      const w = medidasAGuardar(v);
      if (w !== v) cambio = true;
      return w;
    });
    return (cambio ? r : x) as T;
  }
  if (!esPlano(x)) return x;
  if (typeof x.kind === "string") {
    const d = catalogo().medida(x.kind);
    if (d?.aGuardada) return d.aGuardada(x as never) as T;
  }
  let cambio = false;
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x)) {
    const w = medidasAGuardar(v);
    if (w !== v) cambio = true;
    r[k] = w;
  }
  return (cambio ? r : x) as T;
}

/**
 * Identidad canónica de una medida: `ind:<clave efectiva>` para un indicador (con `dims` si se
 * dan, que son las del dato activo; si no, las de la métrica), `fx:<id>` para una fórmula y el
 * texto de su descriptor para una de dominio (`pct_votos:PSOE`). Una medida sin texto (un grupo
 * con colores embebidos) o desconocida se identifica por su forma entera.
 */
export function claveMedida(m: QueryMetric, dims?: Record<string, string> | null): ClaveMedida {
  const d = catalogo().medida(m.kind);
  return d?.clave?.(m, dims) ?? d?.aTexto(m) ?? JSON.stringify(m);
}

/** Medida → texto. `null` = no cabe en un texto (o nadie la registra). */
export function medidaATexto(m: QueryMetric): string | null {
  return catalogo().medida(m.kind)?.aTexto(m) ?? null;
}

/** Texto → medida. `undefined` si no se reconoce (un enlace editado a mano, un dominio apagado). */
export function medidaDeTexto(txt: string): QueryMetric | undefined {
  if (!txt) return undefined;
  const i = txt.indexOf(SEP_MEDIDA);
  const prefijo = i === -1 ? txt : txt.slice(0, i);
  const resto = i === -1 ? null : txt.slice(i + 1);
  return catalogo().medidaPorPrefijo(prefijo)?.deTexto(resto);
}

/** Lente → texto (el `l=` del enlace). `null` = no cabe en un texto (o nadie la registra). */
export function lenteATexto(l: Lens): string | null {
  return catalogo().lente(l.kind)?.aTexto(l) ?? null;
}

/** Texto → lente. `undefined` si no se reconoce (un enlace editado a mano, un dominio apagado). */
export function lenteDeTexto(txt: string): Lens | undefined {
  if (!txt) return undefined;
  const i = txt.indexOf(SEP_MEDIDA);
  const kind = i === -1 ? txt : txt.slice(0, i);
  const resto = i === -1 ? null : txt.slice(i + 1);
  return catalogo().lente(kind)?.deTexto(resto);
}

/** ¿Son la misma lente? El mismo `kind` con los mismos parámetros. */
export function mismaLente(a: Lens, b: Lens): boolean {
  if (a.kind !== b.kind) return false;
  const txt = lenteATexto(a);
  return txt !== null ? txt === lenteATexto(b) : JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Las lentes que se eligen de una lista (el Gestor, la ficha «Codificación»), en el orden del
 * catálogo y partidas por lo que pintan: `sinMedida` (se ofrecen siempre y quitan el dato al
 * elegirlas) y `conMedida` (solo sin dato activo). Las de una cartografía que no admiten las
 * filtra quien pinta la lista con `admiteCartografia`.
 */
export interface LentesOfrecidas {
  sinMedida: readonly DescriptorLente[];
  conMedida: readonly DescriptorLente[];
}

const lentesEnLista = new WeakMap<CatalogoMedidas, LentesOfrecidas>();

/** Las lentes que se eligen de una lista (`LentesOfrecidas`). */
export function lentesOfrecidas(): LentesOfrecidas {
  const c = catalogo();
  let oferta = lentesEnLista.get(c);
  if (!oferta) {
    const enLista = c.lentes().filter((d) => d.opciones.length > 0);
    oferta = {
      sinMedida: Object.freeze(enLista.filter((d) => d.codifica === null)),
      conMedida: Object.freeze(enLista.filter((d) => d.codifica !== null)),
    };
    lentesEnLista.set(c, oferta);
  }
  return oferta;
}

const ofertas = new WeakMap<CatalogoMedidas, Map<VistaQueOfrece, readonly QueryMetric["kind"][]>>();

/**
 * La medida con que arranca un selector de `kinds` (una condición nueva, el gradiente, una
 * columna nueva): `preferida` (lo que se mira) si se ofrece; si no, la primera de `kinds` que
 * su descriptor sepa crear sin nada previo. `null` si ninguna. Ningún dominio es el de
 * reserva: sin dato, la primera ofrecida es la del núcleo.
 */
export function medidaPorDefecto(
  kinds: readonly QueryMetric["kind"][],
  preferida: QueryMetric | null = null,
): QueryMetric | null {
  if (preferida && kinds.includes(preferida.kind)) return preferida;
  for (const k of kinds) {
    const m = catalogo().medida(k)?.crear(null);
    if (m) return m;
  }
  return null;
}

/** Los `kind` que se ofrecen en una vista, en el orden del catálogo. */
export function kindsOfrecidosEn(vista: VistaQueOfrece): readonly QueryMetric["kind"][] {
  const c = catalogo();
  let porVista = ofertas.get(c);
  if (!porVista) ofertas.set(c, (porVista = new Map()));
  let kinds = porVista.get(vista);
  if (!kinds) {
    kinds = Object.freeze(c.medidas().filter((d) => d.ofrecidaEn.has(vista)).map((d) => d.kind));
    porVista.set(vista, kinds);
  }
  return kinds;
}
