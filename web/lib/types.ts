// Tipos compartidos entre API routes y componentes.

import type { TramoAnios } from "@/lib/core/aniosDelCatalogo";
import type { Procedencia } from "@/lib/core/procedencia";
import type { FlagsLicencia } from "@/lib/core/licencias";
import type { CamposFuenteHistorica } from "@/lib/core/asOf";
import type { Magnitud, ModoAgregacion } from "@/lib/core/metaDato";

export type { Procedencia, FlagsLicencia };

export type Eleccion = {
  id: string;
  tipo: string;
  fecha: string;          // ISO date
  denominacion: string;
  /**
   * Quién convoca (`elections.jurisdiccion`, migración 117): 'ES-CD' Congreso,
   * 'DE-BT' Bundestag, 'FR-AN'… `null` solo en filas anteriores a la 117 que no
   * sean generales españolas.
   */
  jurisdiccion_id: string | null;
  /** País de la jurisdicción (ISO-2), para etiquetar el selector. */
  pais: string | null;
  /** Vueltas del sistema (2 en Francia). */
  vueltas: number;
  /**
   * Escaños de la cámara (`elections.eleccion.escanos_totales`): 630 en el Bundestag
   * de 2025, 350 en el Congreso. `null` si la fila no lo trae. Opcionales los cuatro
   * siguientes: los fixtures y los clientes anteriores a la tarea 12 no los traen.
   */
  escanos_totales?: number | null;
  /** Tiers con circunscripciones cargadas (1 distrito, 2 lista); `[1]` en España. */
  tiers?: number[];
  /** País de la jurisdicción en ISO-3, para mostrarlo. */
  pais_iso3?: string | null;
  /** El país de la jurisdicción por su clave (`id:N`), como lo nombra el mapa mundial (fase 3, C3). */
  pais_clave?: string | null;
  /** Sistema electoral de la jurisdicción (`lista_pr`, `mmp`, `dos_vueltas`, `mixto`…). */
  sistema?: string | null;
  /** Nombre de la cámara («Bundestag», «Assemblée nationale»). */
  camara?: string | null;
  /**
   * La regla de reparto de su jurisdicción vigente en la fecha de la elección
   * (`elections.regla_reparto`, migración 156). `null` si la jurisdicción no la declara
   * o la BD no tiene la tabla; ausente en los fixtures y clientes anteriores a la 11.
   */
  regla?: ReglaEleccion | null;
};

/**
 * Cómo reparte escaños una jurisdicción (156). Solo describe: los escaños de verdad son
 * los que publica la fuente, y el simulador del Congreso sigue con su D'Hondt al 3 %.
 */
export type ReglaEleccion = {
  /** `dhondt`, `voto_limitado`, `sainte_lague`, `mayoritario_plurinominal`… */
  metodo: string;
  /** Barrera como fracción (0.03 = 3 %); `null` o 0 = sin barrera. */
  umbral_pct: number | null;
  /** Dónde se mide la barrera: `circunscripcion`, `nacional`, `regional`. */
  umbral_ambito: string | null;
  /** De dónde sale la magnitud: `fija`, `poblacion` (concejales) o `fichero`. */
  magnitud_origen: string;
};

/**
 * Niveles del resultado electoral (los de la ruta vieja `/api/results`, borrada en la fase 5, P11), en el
 * orden en que se piden uno DE otro: los cuatro primeros son la
 * escalera española (cada uno con su tabla; las mesas, solo de una sección, y sin geometría: el
 * desglose del Inspector las pide de la sección seleccionada); `circunscripcion` es el nivel genérico
 * de la 117: la unidad que elige en CUALQUIER país (Wahlkreis, circonscription, collegio, distrito,
 * kraj… y la provincia española, que entra por vista). Qué ámbito acota qué nivel lo dicen el dato y
 * el tope (fase 3, C8).
 */
export const NIVELES_RESULTADOS = ["provincia", "municipio", "seccion", "mesa", "circunscripcion"] as const;
export type NivelResultados = (typeof NIVELES_RESULTADOS)[number];

export type Partido = {
  sigla: string;
  color: string;          // hex '#RRGGBB'
  /** Nombre largo opcional (etiqueta editable en el simulador). */
  nombre?: string;
};

export type VotosPartido = Partido & {
  votos: number;
  pct: number;            // 0..1 sobre votos válidos
  escanos: number;
};

/** Fila editable del catálogo de partidos (`elections.partido`), para el CRUD admin. */
export type PartidoAdmin = {
  id: number;
  sigla: string;
  nombre: string;
  color_hex: string;
  /** Partido canónico de la familia (self = canónico propio). */
  canonico_id: number;
};

/** Bloque del espectro "del sistema" (`elections.bloque`), editable en el admin. */
export type BloqueAdmin = {
  id: string;
  label: string;
  color_hex: string;
  orden: number;
};

/** Asignación vigente familia→bloque (`elections.espectro`, valid_to IS NULL). */
export type EspectroVigente = {
  familia: string;
  bloque_id: string;
};

/** Fila de la taxonomía de indicadores (`indicadores.indicador`), editable en admin. */
export type IndicadorCatalogo = {
  codigo: string;
  nombre: string;
  unidad_defecto: string;
  descripcion: string;
  /** nº de series que cuelgan de este indicador (read-only, informativo). */
  n_series: number;
  /**
   * La regla de agregación (migración 161 de la ingesta). `null` en `magnitud` y `agregacion`
   * = el indicador aún no tiene regla (BD anterior a la 161, o fila sin rellenar).
   */
  magnitud: Magnitud | null;
  agregacion: ModoAgregacion | null;
  peso_indicador: string | null;
  peso_dimensiones: Record<string, string>;
  peso_hereda: string[];
};

export type Participacion = {
  censo: number;
  votantes: number;
  validos: number;
  blancos: number;
  nulos: number;
  pct: number;            // 0..1, votantes/censo
};

/**
 * Una variante de un indicador: una combinación de metadata no territorial
 * (p. ej. `{Sexo:"Total"}` para población, `{"SALDOS CONTABLES":"Renta neta media
 * por persona"}` para renta). El territorio se reparte entre series; la variante
 * es lo que el usuario elige. `metadata` es el filtro de containment (`@>`).
 */
export type IndicadorVariante = {
  /** clave estable (JSON canónico de `metadata`) para serializar la selección. */
  clave: string;
  label: string;
  metadata: Record<string, string>;
  /** Niveles (claves `geo.nivel`, ya mapeados) con datos y sus periodos. */
  niveles: IndicadorNivel[];
};

/**
 * Los periodos de un indicador en un nivel (de una variante o de una expresión): sus etiquetas,
 * ordenadas por año, y el año de cada una (fase 4, D11b), en tramos (`lib/core/aniosDelCatalogo.ts`),
 * del primer día que da la BD. `anios` falta en un catálogo de un servidor anterior.
 */
export type IndicadorNivel = { nivel: string; periodos: string[]; anios?: TramoAnios[] };

/**
 * Una fuente (proveedor) que provee un indicador: `indicadores.fuente_serie.source_id`
 * enlazado a `raw.raw_sources`. Un mismo dato puede venir de varias fuentes (p. ej.
 * población de INE y del FMI); el usuario puede escoger cuál usar.
 */
export type IndicadorFuente = {
  /** `raw.raw_sources.source_id` — clave estable para serializar la elección. */
  sourceId: string;
  /** Nombre legible de la fuente (`raw.raw_sources.name`). */
  nombre: string;
  /** Niveles (claves `geo.nivel`, ya mapeados) que esta fuente cubre para el indicador. */
  niveles: string[];
  /**
   * Unidad en la que ESTA fuente publica el indicador (`fuente_serie.unidad`), si es
   * una sola. La unidad la fija la EXPRESIÓN (total en personas, per cápita en
   * dólares…), no el proveedor: una fuente que publica varias expresiones mezcla
   * unidades y aquí da `null`. La unidad de cada expresión está en `expresiones`.
   */
  unidad: string | null;
  /**
   * La UNIDAD de cada expresión que publica esta fuente. `clave` es la clave EFECTIVA
   * del cliente (`claveEfectiva(codigo, dimensiones)`): la expresión por defecto es el
   * código a secas. Qué expresión publica a qué nivel y en qué años lo dice
   * `IndicadorDisponible.cobertura`; esto solo añade lo que la cobertura no lleva, la
   * unidad, para no combinar dos fuentes que miden distinto (`lib/core/fuentes.ts`).
   * Ausente = catálogo anterior; se cae a `unidad`.
   */
  expresiones?: { clave: string; unidad: string | null }[];
  /**
   * Dataset al que pertenece esta edición (`indicadores.dataset.codigo`). Varias
   * ediciones del MISMO dataset (WEO abril 2026, WEO octubre 2025) comparten código:
   * es lo que evita que un vintage nuevo aparezca como si fuera otro proveedor.
   * `null` = edición no catalogada todavía.
   */
  dataset: string | null;
  datasetNombre: string | null;
  /** Etiqueta de la edición: '2026-04', o 'continuo' si la fuente es de flujo. */
  vintage: string | null;
  vintageEstado: "vigente" | "historico" | "retirado" | null;
  /** Fecha desde la que rige la edición (ISO), si se conoce. */
  vigenteDesde: string | null;
  /**
   * Los cuatro flags efectivos de esta fuente para este indicador (Bloque 5): lo
   * que permite al selector y al Gestor marcar «no derivable», «SA» o «por
   * confirmar» antes de que el usuario elija. `null` = sin serie clasificable.
   */
  licencia: FlagsLicencia | null;
};

/** Un indicador disponible con sus variantes y fuentes (para el picker). */
/** Un valor de un eje del vocabulario (`indicadores.dimension_valor`). */
export type ValorDimension = {
  valor: string;
  /** Opción del selector («Paridad de poder adquisitivo»). */
  nombre: string;
  /** Fragmento del rótulo compuesto de una expresión («PPA»). */
  abrev: string;
  orden: number;
};

/** Un eje del vocabulario (`indicadores.dimension`, migraciones 084 y 145). */
export type EjeDimension = {
  clave: string;
  /** Rótulo del desplegable del eje («Conversión»). */
  nombre: string;
  /** Texto corto de la AUSENCIA de la clave («ambos sexos», «fronteras actuales»). */
  ausencia: string;
  orden: number;
  /** Ordenados por `orden`. */
  valores: ValorDimension[];
};

/**
 * El vocabulario de dimensiones, ordenado por `dimension.orden`. Es la ÚNICA fuente de
 * los textos de una expresión: la app no guarda copia. Vacío = BD sin vocabulario
 * (los rótulos caen a las claves y valores crudos, nunca se omiten).
 */
export type VocabularioDimensiones = EjeDimension[];

/**
 * Una EXPRESIÓN de un indicador: su combinación de dimensiones controladas
 * (`fuente_serie.dimensiones`, migración 084). Ortogonal a `IndicadorVariante`,
 * que es el recorte de metadata CRUDA del proveedor. El PIB tiene una por celda
 * del cubo: total o per cápita × mercado o PPA × corrientes o constantes × moneda.
 */
export type IndicadorExpresion = {
  /** JSON canónico de `dimensiones` (claves ordenadas). Vacío = sin expresión. */
  clave: string;
  /** «Per cápita · PPA · precios constantes · base 2011 · int$». */
  label: string;
  dimensiones: Record<string, string>;
  /** Unidad en la que se publica ESTA expresión (`fuente_serie.unidad`). */
  unidad: string | null;
  niveles: IndicadorNivel[];
};

/**
 * Qué años cubre UNA edición para una celda del indicador (nivel × variante ×
 * expresión): `indicadores.catalogo_cobertura`, migración 106. Es lo que permite a
 * la línea temporal pintar qué fuentes hay cada año y cuál se usaría, sin preguntar
 * al servidor año a año.
 *
 * Viajan TRAMOS de años y no etiquetas de periodo: una serie diaria tiene miles de
 * etiquetas y la barra habla en años.
 */
export type IndicadorCobertura = {
  sourceId: string;
  /** `indicadores.dataset.codigo`. */
  dataset: string;
  estado: "vigente" | "historico" | "retirado" | null;
  /** Nivel (clave `geo.nivel`, ya mapeado). */
  nivel: string;
  /** `IndicadorVariante.clave` de la celda. */
  variante: string;
  /** `IndicadorExpresion.clave` de la celda. */
  expresion: string;
  /** Tramos `[desde, hasta]` de años con dato, ordenados. */
  rangos: [number, number][];
  /**
   * Puesto de esta edición entre las que sirven la misma celda, según la política
   * del servidor (0 = la que se sirve por defecto). Sirve para PREDECIR en la barra;
   * la fuente del año seleccionado la dice siempre la respuesta de la API.
   */
  orden: number;
};

export type IndicadorDisponible = {
  codigo: string;
  nombre: string;
  unidad: string | null;
  variantes: IndicadorVariante[];
  /** Vacío = el indicador no declara dimensiones (retrocompatible). */
  expresiones: IndicadorExpresion[];
  /**
   * Valor que toma cada dimensión que una petición no nombra
   * (`indicador.expresion_defecto`, migración 097). Es lo que la API sirve al pedir
   * el dato «a secas»; vacío = sin defecto.
   */
  expresionDefecto?: Record<string, string | null>;
  /** Fuentes que proveen este dato. Si hay >1, el usuario puede escoger. */
  fuentes: IndicadorFuente[];
  /** Años que cubre cada edición en cada celda. Vacío = catálogo anterior a la 106. */
  cobertura?: IndicadorCobertura[];
};

/** Valor de un indicador en una ubicación (`indicadores.observacion`). */
export type ObservacionUbicacion = {
  clave: string;
  /**
   * La entidad (`geo.entidad.id`) del dato, con `entidad=1` (fase 3, S6): la de la observación
   * (`indicadores.observacion.entidad_id`) y, en un valor reconstruido, la del código en el
   * esquema del nivel. La canónica desde la migración 171; hasta entonces, la entidad tal cual.
   */
  entidad_id?: number;
  valor: number;
  /**
   * Presente solo cuando el valor NO es una observación de esta ubicación sino la
   * agregación de sus ubicaciones inferiores (autocompletado de abajo a arriba).
   * Ausente = observado, así que los consumidores previos no notan el cambio.
   */
  procedencia?: Procedencia;
  /**
   * Serie (`indicadores.fuente_serie.id`) que sirvió este valor. Se emite solo
   * cuando más de una serie contribuye a la respuesta, que es cuando saber cuál
   * fue añade información; con una sola, la de la respuesta ya lo dice.
   */
  serieId?: number;

};

// ── Procedencia: de dónde sale un dato ───────────────────────────────────────

/**
 * La licencia bajo la que se muestra un dato, tal y como está registrada. El
 * texto va VERBATIM: varias fuentes tienen condiciones provisionales ("confirmar
 * condiciones del dataset antes de activar") y resumirlas las daría por cerradas.
 */
export type Licencia = {
  texto: string;
  /** Crédito exigido, si la fuente lo registra. */
  atribucion: string | null;
  /** `raw.raw_sources.attribution_required` — por defecto `true` en la BD. */
  requerida: boolean;
  /**
   * Los cuatro ejes tri-estado y de dónde sale la clasificación (migración 078).
   * `null` cuando la tabla de origen no los lleva (`world.source`, geometrías del
   * mundo), que la interfaz lee como «no consta».
   */
  flags: FlagsLicencia | null;
};

/**
 * Bloque `licencia` de una respuesta de `/api/indicadores`: la licencia efectiva de
 * la fuente que sirvió la consulta. Con ella el cliente decide sin volver a preguntar.
 */
export type LicenciaConsulta = FlagsLicencia & {
  /** Fuente resuelta (`raw_sources.source_id`), o null si no hubo que resolver. */
  fuente: string | null;
};

/** Acumuladores en crudo de una ubicación del rollup; `lib/core/rollup.ts` los combina. */
export type ObservacionRollup = {
  clave: string;
  /** La entidad del código en el esquema del nivel (`getObservacionesRollup`); ausente o `null` = no se sabe. */
  entidad_id?: number | null;
  /** Σ(valor·peso) sobre los hijos con peso conocido. */
  wnum: number;
  /** Σ(peso) sobre los hijos con peso conocido. */
  wden: number;
  /** Σ(valor) — el total de las magnitudes extensivas y la reserva de media simple. */
  snum: number;
  /** nº de ubicaciones que aportaron valor. */
  scnt: number;
  /** null = observación propia; si no, nivel del que se agregó. */
  nivel_origen: string | null;
  n_hijos: number;
  n_hijos_total: number;
  cobertura_peso: number | null;
};

/**
 * El dataset del que sale un dato (`raw.raw_sources`). Común a indicadores,
 * resultados electorales y geometrías: los tres cuelgan de la misma tabla.
 */
export type FuenteDataset = {
  sourceId: string;
  /** `raw.raw_sources.name`. */
  nombre: string | null;
  /** Quién publica (`provider`): INE, FMI, Ministerio del Interior… */
  proveedor: string | null;
  urlOficial: string | null;
  /**
   * `ingestion_status`. Distinto de `active` significa que la fuente está
   * catalogada pero no en ingesta, y su licencia puede seguir sin confirmar.
   */
  estado: string | null;
  licencia: Licencia;
} & CamposFuenteHistorica & {
  /** Solo las fuentes históricas: enlace al texto de su licencia, que hay que dar con ella. */
  licenciaUrl?: string | null;
};

/**
 * Lo que dice una fuente de una entidad en una fecha (`/api/hist/fuentes-entidad`), para la
 * ficha. Sin geometrías. Las fechas, como en el mapa: `AAAA-MM-DD`, con ` BC` detrás.
 */
export type FuenteHistDeEntidad = {
  /** El identificador con el que se pide ese mapa (`fr=`): la clave de la interpretación, o `openhistoricalmap`. */
  interpretacion: string;
  /** El nombre de la fuente. */
  fuente: string;
  /** Cómo llama esa fuente a su unidad; el rótulo va tal cual, sin traducir. */
  nombre: string | null;
  codigo: string | null;
  vigenciaDesde: string | null;
  vigenciaHasta: string | null;
  precision: string | null;
  certainty: string | null;
  /** Referencia de la linde; `null` si la fuente la reconoce en esa fecha y no tiene linde. */
  srcRef: string | null;
  locator: string | null;
  /** SPDX. Se enseña con `licenciaUrl`, `atribucion` y `aviso`. */
  licencia: string;
  licenciaUrl: string | null;
  atribucion: string;
  aviso: string | null;
  origenUrl: string | null;
  /** Por qué se dice que es la misma entidad (`hist.equivalencia`); todo `null` en OHM. */
  relacion: string | null;
  metodo: string | null;
  evidencia: string | null;
  iou: number | null;
  confidence: string | null;
};

/**
 * Fuente que está sirviendo un dato en pantalla, agrupada. Un mismo indicador
 * puede venir de DECENAS de series de la misma fuente —el INE publica la población
 * como una serie por provincia—, así que para acreditar y para explicar «quién
 * publica esto» el grano correcto es la fuente, no la serie. La serie exacta de una
 * ubicación concreta se pide aparte (`SerieProcedencia`).
 */
export type FuenteEnUso = FuenteDataset & {
  /** Cuántas series de esta fuente alimentan la consulta. */
  nSeries: number;
  /** Unidad, solo si todas esas series coinciden. */
  unidad: string | null;
  periodo: string | null;
};

/**
 * Cómo se calculó una serie DERIVADA: la que no publica ninguna fuente sino que
 * sale de operar otras dos de la misma captura (migración 048). Hoy solo el PIB
 * real histórico del Maddison Project, que es `poblacion_historica` ×
 * `pib_per_capita_ppa_2011` (los códigos de cuando se acuñó; hoy son alias).
 */
export type SerieDerivacion = {
  operacion: string;
  /** Códigos de indicador de los operandos, en orden. */
  operandos: string[];
  /** Fórmula legible, ya escrita para la ficha («población × PIB per cápita»). */
  formula: string;
  /** Constante de conversión de unidad YA aplicada al valor guardado. */
  factor?: number;
};

/**
 * Ficha completa de procedencia de UNA observación: la serie concreta que la
 * sirvió, su fuente y su captura. Sale de `indicadores.v_observacion`, que
 * resuelve las tres tablas de un tirón (migraciones 019 y 042).
 */
export type SerieProcedencia = {
  serieId: number;
  indicador: string;
  /** Nombre de la serie tal y como la publica la fuente. */
  serieNombre: string | null;
  /** Identificador de la serie en el proveedor (p. ej. la tabla del INE). */
  serieExterna: string | null;
  /** Metadata no territorial que distingue esta serie (`{Sexo:"Total"}`…). */
  variante: Record<string, string> | null;
  /**
   * Unidad de ESTA serie (`fuente_serie.unidad`), no la de defecto del indicador.
   * Importa: el FMI publica población en millones y PIB en miles de millones bajo
   * el mismo `indicador.unidad_defecto`.
   */
  unidad: string | null;
  nivel: string;
  periodo: string | null;
  /** 'Definitivo' | 'Provisional' | 'Avance', cuando la fuente lo declara. */
  tipoDato: string | null;
  /**
   * Cómo se obtuvo la serie (migración 048): `observado` = la publica la fuente tal
   * cual; `derivado` = la calculamos nosotros a partir de otras series de la misma
   * captura; `repartido` (143) = la serie de país actual repartida a las fronteras de
   * la época. Es lo que impide que un dato calculado se presente como observado. El
   * `estimado` del CHECK de la BD no lo emite ninguna serie hoy: se lee como observado.
   */
  calculo: "observado" | "derivado" | "repartido";
  /** Solo si `calculo === "derivado"`: con qué fórmula y a partir de qué. */
  derivacion: SerieDerivacion | null;
  /** URL de la serie concreta en el proveedor. */
  url: string | null;
  fuente: FuenteDataset;
  /** Captura del raw lake de la que salió el dato. */
  captura: { snapshotId: string | null; fetchedAt: string | null } | null;
};

export type CircunscripcionBase = {
  /**
   * La entidad de la circunscripción (la de su provincia, canónica), con `entidad=1` (fase 3, C6a):
   * el cliente la nombra por su clave (`id:N`, en `clave`) y deja su código en `codigoMostrar`.
   */
  entidad_id?: number;
  clave: string;
  /** El código que se enseña de una circunscripción que va por su clave (su INE). */
  codigoMostrar?: { esquema: string; codigo: string };
  nombre: string;
  escanos: number;
  votos_validos: number;
  votos_por_partido: Record<string, number>;
  /** Participación (editable como what-if). Opcionales: no toda fuente las trae. */
  censo?: number;
  votantes?: number;
  blancos?: number;
  nulos?: number;
};

/**
 * Una ubicación con SU nivel. Es la unidad de la que se componen los ámbitos.
 *
 * Existe porque una `clave` desnuda no basta: la CCAA «09» es Cataluña y la
 * provincia «09» es Burgos. Hasta ahora eso se sorteaba interpretando los códigos
 * contra el nivel que se estuviese pintando, adivinando (`esAgregado(c) ? "ccaa" : …`)
 * y tirando el estado en cada navegación. Misma forma que `DrillStep`, a propósito: un
 * paso del drill y un miembro de un grupo son la misma clase de cosa.
 */
export type Miembro = { nivel: string; codigo: string };

/** Grupo de unidades territoriales seleccionadas manualmente por el usuario. */
export type SelectionGroup = {
  id: string;
  label: string;
  color: string;      // hex '#RRGGBB' — uno de GROUP_COLORS (cíclico)
  /**
   * Los miembros del grupo, cada uno con su nivel. La única fuente de verdad.
   *
   * Durante el Bloque 2 convivió con un espejo plano `codigos` para que los consumidores
   * —filtros del mapa, contornos, persistencia— migraran de uno en uno en vez de en un
   * commit que no se podría desplegar. Ese espejo ya no existe en memoria: quien necesite
   * el código con el que un miembro SE PINTA lo pide con `codigoRender`/`codigosRender`,
   * que es lo único que sabe la respuesta, porque depende del nivel que se esté viendo.
   *
   * El payload PERSISTIDO sí sigue llevándolo (`AmbitoPayload.codigos`, derivado de aquí):
   * es lo que deja legibles los grupos ya guardados para un build anterior.
   */
  miembros: Miembro[];
};

/**
 * Ubicación creada por el usuario FUSIONANDO varias ubicaciones en una sola. A
 * diferencia de un grupo —que es una lectura superpuesta de N unidades— una fusión
 * SUSTITUYE a sus miembros: el mapa pinta una única pieza, con su código propio
 * (`fusionCode`), su ficha en el Inspector y su fila en Tabla/Series/Consultas.
 *
 * Guarda el `nivel` de sus miembros, cosa que `SelectionGroup` NO hace a propósito
 * (los códigos de un grupo se interpretan contra lo que se esté pintando). Una fusión
 * sí lo necesita: para declarar su procedencia («reconstruido desde N provincias») y
 * para saber cuáles son sus ubicaciones inferiores.
 */
export type UbicacionFusionada = {
  id: string;
  label: string;
  /** Identidad (borde y chip). El relleno del mapa lo manda el dato activo. */
  color: string;
  /** Nivel de los miembros en el momento de fusionar. */
  nivel: string;
  /** `clave` de los miembros, en el orden en que se añadieron. */
  codigos: string[];
};

/**
 * Ubicación que, SOLO en este escenario, cuelga de otro padre. Es el espejo en memoria
 * de «Mover…» de /admin/territorios (`geo.gestion_mover`): la misma pregunta —de quién
 * es Burgos— respondida sin tocar la base de datos. Vive en el workspace, como las
 * fusiones, y no dentro de una simulación: vale en los dos dominios y sobrevive al
 * cambio de elección.
 *
 * La ubicación movida NUNCA cambia de nivel. El nivel decide la tabla de origen, el
 * espacio de códigos (09 es Burgos y Cataluña), si es circunscripción y qué datos
 * existen; subirla de nivel rompería todo eso. Cuando el destino está más de un nivel
 * arriba se crea una `UbicacionVirtual` intermedia (una «comunidad» de una sola
 * provincia, como Madrid o Murcia) y el hijo cuelga de ella.
 *
 * `desde`/`hasta` acotan en años la vigencia del movimiento; sin ellos vale siempre.
 * `hasta` es EXCLUSIVO, como el `daterange [)` con el que la base versiona la
 * pertenencia, para que «1980 → 2000» y «desde 2000» no se solapen en 2000.
 */
export type UbicacionReasignada = {
  id: string;
  /** La ubicación movida, por su código OFICIAL (sin `AGG:`) y su nivel. */
  hijo: Miembro;
  /**
   * El padre nuevo. Su nivel es exactamente `parentLevel(hijo.nivel)` (con ramas:
   * una comunidad para una provincia, una subregión para un país). Su código puede
   * ser el de una `UbicacionVirtual` (`VIR:<id>`).
   */
  padre: Miembro;
  /**
   * De quién colgaba cuando se movió, si la jerarquía del cliente no lo sabe: las
   * divisiones del mundo (`adm1`…) no tienen aristas base y su padre solo viaja en la
   * feature (`padre`/`pais_iso3`). Sin esto el núcleo no sabría a qué ámbito pedir la
   * pieza movida ni que ya cuelga de ese padre. Para provincias y países sobra: la base
   * lo resuelve sola y manda sobre este campo.
   */
  origen?: Miembro;
  /** Primer año en que rige (inclusivo). Ausente o `null` = desde siempre. */
  desde?: number | null;
  /** Primer año en que YA NO rige (exclusivo). Ausente o `null` = sin fin. */
  hasta?: number | null;
  /** Nota libre del usuario (por qué se movió). */
  label?: string;
  /**
   * Los nombres de hijo y padre tal como se veían al crearla. Solo para NOMBRAR: los
   * niveles que se piden por padre (municipios, secciones, divisiones) no están siempre
   * cargados, y el chip de la tarjeta diría «24089 → 24» en cuanto el usuario cambia de
   * vista. La identidad sigue siendo `hijo`/`padre`; si el dato cargado trae otro nombre,
   * manda el cargado.
   */
  nombres?: { hijo?: string; padre?: string };
};

/**
 * Unidad intermedia inventada en el escenario, de cualquier nivel con nivel superior o
 * del más alto: una provincia, una «comunidad», un país o una subregión nuevos que solo
 * existen aquí. Sus hijos son las `UbicacionReasignada` que apuntan a ella y las otras
 * virtuales que cuelgan de ella (anidadas), todos de UN nivel; su valor es el agregado
 * de esos hijos. Se nombra en el mapa con el código sintético `VIR:<id>` (ver
 * `virtualCode`). Moverla de padre es reescribir `padre`: no hay reasignación cuyo hijo
 * sea una virtual (ver la cabecera de `core/reasignacion.ts`).
 */
export type UbicacionVirtual = {
  id: string;
  /** Nivel del catálogo que ocupa (ccaa, pais, provincia…). */
  nivel: string;
  label: string;
  /** Identidad (borde y chip), como en las fusiones. El relleno lo manda el dato. */
  color: string;
  /**
   * De quién cuelga, al nivel `parentLevel(nivel)`. Puede ser otra virtual. `null` SOLO
   * en el nivel más alto del catálogo (una subregión virtual hecha de países), que no
   * tiene de quién colgar: inventar un padre «mundo» obligaría a todo el núcleo a
   * reconocerlo como excepción, y `null` lo dice sin trampa.
   */
  padre: Miembro | null;
};

/**
 * Descriptor de un nivel territorial (catálogo `geo.nivel`, migración 022). El orden
 * de la jerarquía es el `depth` (0 = más agregado), dirigido por dato, no hardcodeado.
 */
export type NivelDesc = {
  key: string;
  depth: number;
  entityType: string;
  labelSing: string;
  labelPlur: string;
  /** Si el nivel tiene geometría que el mapa pinta/drillea. Niveles solo-dato (mesa) = false. */
  tieneGeom?: boolean;
  /**
   * Nivel del que cuelga éste. Ausente = se deduce de la profundidad, tomando el nivel
   * inmediatamente por encima —el de la mayor `depth` menor que la suya, que NO tiene por
   * qué ser `depth - 1`: el catálogo tiene huecos—. Es como funcionó la jerarquía mientras
   * fue una escalera lineal, y como siguen funcionando los fixtures que no lo declaran.
   * Se declara cuando hay RAMAS: dos niveles a la misma profundidad colgando del mismo
   * padre, que la profundidad sola no sabe distinguir.
   */
  padre?: string;
  /**
   * Este nivel sólo cuelga de la ubicación RAÍZ de la jerarquía, no de cualquier unidad de
   * su padre. Es lo que separa las dos ramas bajo "Países": las comunidades autónomas son
   * hijas de España y de nadie más, mientras que las divisiones (`adm1`) lo son de todos
   * los demás países. Sin esto, `childLevel("pais")` tendría que adivinar.
   */
  soloRaiz?: boolean;
  /**
   * Este nivel sólo cuelga de UNOS países concretos (sus códigos: la clave del mapa y, si se
   * saben, el ISO-3 y el ISO-2). Es la rama de un nivel que aporta la cartografía de un dominio
   * (`cartografia`): bajo «Países», un país baja a él mientras el dominio lo aporta, y cualquier
   * otro país sigue bajando a sus divisiones.
   */
  soloPais?: string[];
  /**
   * La profundidad DECLARADA del nivel (fase 3, § 0.2: el país 0, la subregión −1, el primer
   * nivel bajo el país 1). La llevan los niveles del catálogo (relativa a la raíz) y los
   * servidos por `/api/ubicaciones`; un nivel que aporta la cartografía de un dominio no la tiene
   * (no está en el árbol del núcleo). De ella sale el grosor de su frontera.
   */
  profundidad?: number;
  /**
   * Solo en un nivel que aporta la CARTOGRAFÍA DE UN DOMINIO (fase 3, C13; `conNivelAportado`): cómo
   * se piden sus unidades por el camino general, `/api/geom?ambito=<país>&nivel=<nivel>&cartografia=<id
   * de la cartografía de la coordenada>` (el id lo pone quien pide: depende de la coordenada). `nivel`
   * es el suyo en esa cartografía; `contenedoras`, el de las unidades que contienen a las suyas (su
   * frontera superior), o `null` si no tiene.
   */
  cartografia?: { nivel: string; contenedoras: string | null };
  /**
   * Solo en los niveles servidos: el nivel del dato (`niveles[].nivelDato` de
   * `/api/ubicaciones`), el token opaco con el que se piden sus valores a `/api/indicadores`.
   * `null` = el nivel no tiene dato que pedir.
   */
  nivelDato?: string | null;
  /**
   * Sus unidades se nombran por su entidad (`id:N`) en el mapa, el dato y el escenario: los
   * niveles servidos (C2b), el de los países (C3, el de la profundidad del país) y los de encima
   * (las subregiones, C4). Su dato se pide con la entidad de cada fila (`entidad=1`). Los niveles de
   * la escalera de España, desde C5a–C8; desde C9b, todos los de `jerarquiaDeUbicaciones`.
   */
  porEntidad?: boolean;
  /**
   * Cuántas unidades tiene el nivel bajo su raíz (los de la rama de la raíz: bajo España) o bajo el
   * país del drill (los niveles servidos), según `/api/ubicaciones` (`niveles[].nUnidades`). Con el
   * tope del servidor dice cómo se pide entero (`modoDePeticion`, `lib/core/resolucion.ts`; fase 3,
   * C8). Ausente = no se sabe.
   */
  nUnidades?: number;
};

/** Arista de pertenencia hijo→padre del grafo (`relationships.belongs_to`). */
export type HierarchyEdge = {
  hijoCodigo: string;
  hijoNivel: string;
  padreCodigo: string;
  padreNivel: string;
};

/** Raíz de la jerarquía: la ubicación que es padre pero no hijo (p. ej. España). */
export type RaizDesc = {
  /**
   * Su clave (`id:N`, su entidad): la de su feature en el mapa mundial y como una sola unidad, la de
   * su fila de dato, la de sus aristas y la de su agregado. Desde la fase 3 (C9a) la nación es el
   * país España, un país más, con UNA identidad; antes vivía en su escalera con el ISO-2 de su
   * esquema (`ES`) y en el mapa con su clave (un segundo campo, `codigoMapa`, hasta C14b).
   */
  codigo: string;
  nombre: string;
  nivel: string;
  /**
   * La clave de nivel de la vista de la raíz como UNA SOLA UNIDAD (el país entero, en su escalera). No
   * es un nivel de la jerarquía (la raíz está en el de los países del mapa mundial): la declara
   * `/api/ubicaciones` para cada ámbito propio (`AmbitoPropio.nivel`, fase 4, D14; hasta entonces, un
   * literal del cliente). Sin ella, la raíz no tiene esa vista.
   */
  nivelComoUnidad?: string;
  /**
   * El nivel del DATO con que se piden los valores de esa vista (`AmbitoPropio.nivelDato`: el de las
   * series del país entero, que no es el de los países del mundo). Va con `nivelComoUnidad`.
   */
  nivelDato?: string;
  /** El nombre de esa vista, singular y plural: el del nivel de los países, tal como lo sirve el mundo. */
  etiqueta?: string;
  etiquetaPlural?: string;
  /**
   * Su código de país para MOSTRARLO (el ISO-3 del esquema del nivel país, `ESP`): con él se
   * traduce su nombre y lo reconoce un módulo de dominio que conoce países por su ISO-3 (los
   * proxies del reparto). No es identidad: el mapa la nombra por `codigo`.
   */
  codigoPais?: string;
};

/**
 * El código PROPIO de una unidad que la jerarquía nombra por su clave (`id:N`): el de su nivel en
 * su esquema (el INE de una provincia, `09`). No es identidad: con él se casa lo que nombra la
 * unidad por su código (un enlace o una vista de antes) y se enseña.
 */
export type CodigoPropio = { nivel: string; clave: string; codigo: string };

/**
 * La jerarquía del cliente: niveles ordenados + aristas + raíz (data-driven). La compone
 * `jerarquiaDeUbicaciones` (`lib/core/hierarchy.ts`) de las respuestas de `/api/ubicaciones` (fase 3,
 * C9b; antes era el payload de `/api/hierarchy`).
 */
export type HierarchyData = {
  niveles: NivelDesc[];
  edges: HierarchyEdge[];
  /**
   * El código propio de las unidades bajo la raíz que las aristas nombran por su clave (las
   * comunidades desde la fase 3, C5a; las provincias desde C6a). Opcional: los fixtures y los
   * clientes antiguos no lo traen, y entonces un código por prefijo se queda como está.
   */
  codigos?: CodigoPropio[];
  /** Raíz única de la jerarquía, o null si hay varias (o ninguna). Opcional: los
   *  fixtures/clientes antiguos pueden omitirla (`buildHierarchy` cae a null). */
  raiz?: RaizDesc | null;
  /**
   * Niveles HIJO cuyas aristas están COMPLETAS en `edges` (todas las provincias de cada
   * comunidad, todos los países de cada subregión…). Solo para esos responde
   * `childrenOf`. Hace falta en cuanto el escenario reasigna (`core/reasignacion.ts`):
   * mover un municipio añade UNA arista municipio→provincia, y sin esta lista
   * `childrenOf(provincia)` devolvería ese único municipio como si fueran todos —el
   * desglose diría «1 de 1» y `agregarJerarquico` reconstruiría una provincia entera
   * desde un municipio—. Ausente = todos los niveles con aristas cuentan como
   * completos, que es lo que el payload del servidor ha sido siempre.
   */
  nivelesEnumerados?: string[];
  /**
   * Códigos que, ADEMÁS de la raíz, bajan por la rama de la raíz cuando el nivel se
   * bifurca (bajo «Países»: comunidades para España, divisiones para el resto). Una
   * unidad virtual de nivel país que contiene comunidades (`VIR:<id>`, «Cataluña
   * independiente») tiene que bajar a ellas; sin esto `childLevel` la mandaría a las
   * divisiones del mundo, que no tiene, y su drill quedaría vacío en silencio.
   */
  ramaRaiz?: string[];
};

/**
 * Qué guarda una fila de `analysis.escenario` (columna `tipo`, migración 165): un escenario (el
 * análisis entero) o una vista con nombre (la pregunta y sus muebles, tarea 15).
 */
export type TipoEscenario = "escenario" | "vista";

/** Cabecera de un escenario-workspace (analysis.escenario, migración 032). */
export type EscenarioResumen = {
  id: string;
  nombre: string;
  tipo: TipoEscenario;
  descripcion: string | null;
  version_actual: number;
  created_at: string;
  updated_at: string;
};

/** Una versión (snapshot inmutable) de un escenario. */
export type EscenarioVersionInfo = { numero: number; created_at: string };

/** Cabecera + payload de la versión pedida (o la actual). */
export type EscenarioConPayload = EscenarioResumen & { numero: number; payload: unknown };

/** Vista de análisis guardada en BD (query, grupo, métrica derivada o frontera).
 *  El kind 'scenario' se retiró (migraciones 032-034): los escenarios viven en
 *  analysis.escenario como workspaces versionados. */
export type SavedViewKind = "query" | "group" | "metric" | "frontera";
export type SavedView = {
  id: string;
  kind: SavedViewKind;
  label: string;
  /** QueryDef ('query'); { color, codigos } ('group'); { def } ('metric'). */
  payload: unknown;
  created_at: string;
  updated_at: string;
};

export type GeoFeatureCollection = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    id: string;
    properties: { clave: string; nombre: string; [k: string]: unknown };
    geometry: GeoJSON.Geometry;
  }>;
  /**
   * La unidad a la que está recortada la colección, con su nombre, cuando la geometría
   * del ámbito no viaja con ella (las divisiones del mundo: `/api/geom?nivel=adm2&…`).
   * Es un miembro ajeno a GeoJSON, que los permite; sin él, el rótulo del ámbito sólo
   * podría decir `ADM:493`.
   */
  ambito?: { codigo: string; nombre: string } | null;
  /**
   * La tolerancia (grados) con la que el servidor simplificó la colección (`/api/geom` por el camino
   * general). Con ella se pide el contorno efectivo de una unidad que el escenario cambia, para que
   * case con la capa (`useContornoEfectivo`, fase 3, C11b). Ausente si la colección junta varias.
   */
  tolerancia?: number | null;
};
