// ─────────────────────────────────────────────────────────────────────────────
// LA HERENCIA de `/api/datos` (generalización, fase 4, D2, rondas 1 y 2): donde la regla nueva cambiaría
// una cifra que hoy se ve, la ruta sirve LO DE HOY hasta que decida el dueño. Regla del proyecto:
// las cifras visibles no cambian sin su decisión. Cada interruptor dice qué hace hoy la app, qué haría
// la regla nueva y el caso con sus cifras. Todos valen `true` (lo de hoy) por defecto y los lee
// `servirDatos`; NO son parámetros de la URL, así que la URL canónica y la caché no cambian. Los tests
// los cambian con el tercer argumento de `servirDatosCon`.
//
// Decisión pendiente del dueño n.º 11 del tablero: al decidir, el interruptor se pone en `false` y se
// borra su código (este fichero entero cuando no quede ninguno).
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { filasEnteras } from "@/lib/errorBd";
import { leerEscaleras, nivelesBajo, peldanosDe } from "@/lib/territorios/escaleraDato";
import { condExpresion } from "./leer";
import { memoria } from "./memoria";
import { claveTextos } from "./orden";

export interface Herencia {
  /**
   * HOY, con `completar` en un nivel de la escalera de hoy (las de `geo.ambito_cartografia`, la de
   * España: `enEscaleraDeHoy`, la regla de `esNivelRollup` de la ruta vieja), el orden de las ediciones sale SOLO de la preferencia comodín (`'*'`),
   * no de la del nivel (`candidatosFuente` y `resolverFuente` con nivel nulo), entre todas las
   * ediciones del indicador con esa expresión; y «lo último» es el de la primera de ese orden que tenga
   * algún dato, en el primer nivel de la escalera donde lo tenga.
   *   · Población por comunidades con `completar`: el INE de 2021 reconstruido desde las provincias
   *     (Andalucía 8.472.407). Con la regla nueva (la preferencia de las comunidades, `orden_fuentes`):
   *     Eurostat de 2025, propio (8.676.713).
   *   · `esperanza_vida` y `tasa_paro_oit` por comunidades con `completar`, sin año: hoy 0 filas (la
   *     primera del comodín es el Banco Mundial, que no publica en las comunidades). Con la regla
   *     nueva: las 19 comunidades de Eurostat.
   * Las subregiones y las regiones (sin escalera hoy) se reconstruyen siempre con la regla nueva: es
   * el arreglo previsto en el plan, no depende de esto.
   */
  completarPorComodin: boolean;
  /**
   * HOY, una variante que contiene series de varias frecuencias de la misma edición (la `{}` de
   * `tipo_interes` y `tipo_cambio` nacional contiene la mensual y la diaria; en `tipo_interes` la
   * mensual empieza en 2003-M01 y la diaria en 1979, en `tipo_cambio` al revés: 1979-M01 y 1999):
   *   · sin año, se sirve la del periodo MÁS RECIENTE (`periodoDefecto` ordena por fecha): la diaria,
   *     2026-09-10 (2,4 y 1,1616);
   *   · con año (un corte con `t=AAAA`), la de la etiqueta que elige `etiquetaDeAnio` (`ORDER BY
   *     (p = pedida) DESC, p DESC`: la del año tal cual si la hay, y si no la MAYOR como texto) en la
   *     primera edición que tiene algún periodo ese año: la mensual si ese año la tiene (`2025-M12`,
   *     3,14) y si no la diaria (`tipo_interes` de 1979 a 2002: 1985 → `1985-12-31`, 11,81).
   * Con la regla nueva, la de la variante titular exacta (la mensual) en todos los años: sin año,
   * 2026-M07 (3,21) y 2026-M08 (9,09); `tipo_interes` de 1979 a 2002, sin dato. Sigue siendo UNA
   * frecuencia por medida y nivel en cada respuesta; una ventana o un rango con año siguen con la de la
   * titular (hoy cada año es una petición: en una respuesta no caben dos frecuencias). Solo estos dos
   * indicadores tienen hoy series de dos frecuencias en la misma celda.
   */
  frecuenciaPorUltimoPeriodo: boolean;
  /**
   * HOY, la `resolucion` de un año (la que pintan la barra del tiempo y la leyenda del mapa) se
   * decide entre TODAS las ediciones del indicador con esa expresión, publiquen o no en el nivel
   * (`candidatosFuente`), en el orden de la preferencia del nivel: la preferida puede ser una que no
   * publica a ese nivel («En lugar de INEbase…: no publica a este nivel» en la población por países
   * de 1950 con fronteras de la época), y hay resolución `sinDato` donde nadie publica la expresión en
   * el nivel (la población del Mundo en 2000: «Ninguna fuente lo publica ese año.»). Con la regla
   * nueva, solo las ediciones con dato en el nivel (`orden_fuentes`): la preferida es la titular del
   * nivel, y sin ninguna no hay resolución. Las cifras no cambian: la edición que SIRVE cada año es la
   * misma (la primera que cubre el año en el mismo orden).
   */
  resolucionComoHoy: boolean;
  /**
   * HOY, la lectura de un nivel sirve TODA observación de ese nivel: no hay ámbito. Con el ámbito de la
   * ruta nueva, una entidad con dato que no está en la jerarquía vigente de la cartografía no cuelga de
   * nadie y se quedaría fuera: la renta de 2015 de Cerdedo (568708: 21.238) y Cotobade (568709:
   * 24.525), que se fusionaron en 2016 y no tienen fila en `geo.ubicacion_nivel` (6.762 municipios hoy,
   * 6.760 con la regla nueva). Con el interruptor, lo observado de un nivel también las sirve CUANDO el
   * ámbito es la raíz del nivel: el ámbito de una escalera de hoy que contiene el nivel (España para
   * los suyos) o la raíz de todo (el Mundo, que no filtra: ya lo tiene todo). Con un ámbito más
   * estrecho (una comunidad), no: no hay forma de saber de quién cuelgan. Entran como entidades sueltas
   * del ámbito (`entidadesFueraDeLaJerarquiaDe`: las que tienen un código del esquema del nivel y no
   * están en la jerarquía vigente), en la lectura del nivel y en lo observado de `completar`; la
   * reconstrucción sigue subiendo por `ubicacion_nivel`, como hoy: no alimentan a nadie. Hoy, con dato:
   * 2 municipios (y 670 países históricos, que ya entran con el Mundo de ámbito); 0 en las comunidades,
   * las provincias, `adm1` y las series nacionales.
   */
  entidadesFueraDeLaJerarquia: boolean;
  /**
   * HOY, `completar` solo reconstruye en la escalera de España (`enEscaleraDeHoy`): en `pais`, `adm1` o
   * cualquier nivel del mundo no reconstruye nada. La ruta nueva reconstruye además hacia ARRIBA del
   * país (las subregiones y las regiones M49 desde sus países: eso se queda, es el arreglo previsto
   * de una vista que hoy sale vacía) y, con este interruptor en `false`, también un país (o un `adm1`)
   * desde los niveles de DEBAJO del país: con `cartografia=geoboundaries_cgaz` (la de defecto del
   * mundo), EE. UU. desde sus 51 estados (`pib` constantes de 2017: 23.817.947; hoy, vacío), también
   * en `nacional` (un nivel de la escalera de hoy, pero en otra cartografía: 340.003.797 en 2024). Con
   * el interruptor, solo se reconstruye por los peldaños de la escalera de hoy y hacia arriba del país
   * (la regla, una vez: `peldanosDeHoy`). Antes de apagarlo hay que arreglar lo que salió al barrerlo (722 casos de país
   * con `completar=1` del generador del verificador con `cgaz`: 13 diferencias con hoy, que con
   * `un_m49` no están):
   *   · `poblacion` total de 1950: `bea_regional`, que solo publica estados de EE. UU., cubre 1950
   *     desde `adm1` y `elegirFuente` se lo da al nivel ENTERO: 1 fila (EE. UU. reconstruido) en vez
   *     de 236 (las del WPP). La reconstrucción desde abajo tiene que ser un relleno POR ENTIDAD de lo
   *     que el nivel no observa ese año, sin que una edición que solo publica debajo se lleve el año;
   *   · 9 casos de las series de época (`pib` PPA de 2011 total y per cápita, `poblacion`
   *     `estimacion_historica`, `referencia=epoca`, varios años) pierden la procedencia `repartido` de
   *     lo observado: con peldaños debajo pasan por la reconstrucción, que no la lleva. Hay que
   *     conservar la procedencia de lo observado;
   *   · 3 cambian solo `resolucion` (`bea_regional` entre las alternativas: `poblacion` 2025,
   *     `tasa_paro_mensual` 1983 y 2005).
   */
  sinReconstruirDesdeDebajoDelPais: boolean;
  /**
   * (D3; desde D6a lo lee `servirDatos`, para cualquier llamante.) HOY, una petición sin año (sin
   * `periodo` en la ruta vieja, un corte sin `t`) con un `dataset` que no tiene NINGUNA edición
   * con la expresión pedida (en ningún nivel; también un dataset que no existe) no filtra por edición:
   * se sirve SIN filtro de fuente (`getObservaciones` con `resolverFuente` nulo): la variante por
   * defecto entre TODAS las series del nivel (cualquier expresión), su último periodo entre todas las
   * ediciones con la expresión (retiradas incluidas) y, por código, la serie de MENOR id de cualquier
   * edición; con `completar` en la escalera de hoy, lo mismo bajando por la escalera
   * (`varianteYPeriodo`) y reconstruyendo con las series de todas. La licencia es la de las series del
   * indicador de la clasificación más cerrada, sin fuente (`fuente: null`, también en el 451). Es
   * discutible: mezcla ediciones (una retirada puede ganar por tener el id menor) y no dice cuál sirve
   * cada fila. Es alcanzable sin tocar la URL: el cliente limpia `dataset` al cambiar de indicador,
   * pero no al cambiar de nivel. Casos (barrido del verificador de D3, 27 con otra cifra):
   *   · `pib` por países con `dataset=eurostat_dissemination` (o `ggdc_mpd`, `un_wpp`, uno que no
   *     existe…): hoy la edición RETIRADA `imf_weo_2026_04` (188 filas, la de menor id); con la regla
   *     nueva, la titular `imf_weo_2026_10` (187);
   *   · `poblacion` por países con un dataset así: hoy el WPP de 2100 (236 filas, el último periodo de
   *     todas); con la regla nueva, el WEO de 2031 (189);
   *   · `poblacion` por comunidades con `completar` (`dataset=ggdc_mpd`, `ine`, `eurostat`…): hoy
   *     Eurostat de 2025, propio; con la regla nueva, el INE de 2021 reconstruido desde las provincias;
   *   · `tasa_paro_oit` por comunidades con `dataset=ilo_ilostat` y `completar`: hoy 19 filas; con la
   *     regla nueva, 0.
   * Al apagarlo, ese `dataset` es una preferencia que no aplica, como en `/api/datos`: se sirve la
   * titular del nivel (la de una petición sin `dataset`) con la licencia de la edición servida.
   */
  datasetQueNoAplicaSinFiltro: boolean;
  // ─── Desde D6a: lo que vivía en el adaptador de `/api/indicadores` ───────────────────────────────
  // Hasta D6a estas cinco reglas las aplicaba el adaptador de la ruta vieja ANTES o DESPUÉS de llamar a
  // `servirDatos`; el cliente, que desde D6a pide `/api/datos`, las perdería. Viven aquí para que la
  // misma petición dé lo mismo por las dos rutas, y apagar una cambie las dos a la vez.
  /**
   * (a) HOY `completar` solo reconstruye en los niveles de una escalera de hoy (`enEscaleraDeHoy`, las
   * de `geo.ambito_cartografia`: la de España); en cualquier otro (`pais`, `adm1`, las subregiones y las
   * regiones M49) la ruta vieja no hacía nada y el adaptador ni lo pasaba. Con el interruptor, un
   * `completar` fuera de ellas se lee como si no se hubiera pedido. Casos (D3, decisión A):
   *   · la vista por subregiones SIN escenario sigue «Sin datos» (`poblacion` por subregiones con
   *     `completar`: 0 filas); con la regla nueva, las 22 subregiones y las 5 regiones reconstruidas
   *     desde sus países (las sumas del FMI de 2031: 514.537.350 y 423.747.387 en dos de ellas);
   *   · la vista del escenario «Portugal a Europa Occidental, por subregiones» conserva sus cifras, que
   *     compone el cliente con los países DIBUJADOS (Caribe 30.673.931, Asia oriental 1.579.638.440,
   *     leyenda «WPP»); con la regla nueva, la reconstrucción del servidor con todos los países
   *     (33.958.018 y 1.588.150.540; leyenda «World Economic Outlook · También en 2031: WPP»), y cambian
   *     también su Tabla y su Inspector.
   * Al apagarlo (decisión 12 del dueño), las subregiones y las regiones se reconstruyen en el servidor
   * (`sinReconstruirDesdeDebajoDelPais` sigue cortando lo que hay por debajo del país).
   */
  completarSoloEnEscaleraDeHoy: boolean;
  /**
   * (b) HOY, sin año (sin `periodo`; un corte sin `t`), una `fuente` FIJA la edición (aunque esté
   * retirada) y un `dataset` la de ese dataset (la primera del orden de hoy con la expresión en
   * cualquier nivel, `edicionDeHoy`): si lo que se serviría es de OTRA edición, la respuesta va vacía
   * (sin filas, sin periodo y con la licencia de la fijada), y si la otra está bloqueada no hay 451
   * (vacía igual). Con el contrato, `fuente` y `dataset` son una preferencia: si no publican en el
   * nivel, se sirve la siguiente y se dice. Casos (producción, 2026-11-30):
   *   · `poblacion` por comunidades con `fuente=imf_weo_2026_10` (una edición de países) sin año: hoy
   *     0 filas y la licencia del FMI; con año (2021) es una preferencia: las 19 comunidades de
   *     Eurostat. Con la regla nueva, sin año también las de Eurostat;
   *   · `pib` por comunidades con `dataset=wb_wdi` (el Banco Mundial solo publica países) sin año: hoy
   *     0 filas y la licencia de `wb_wdi_2026_07`; con la regla nueva, la titular de las comunidades.
   * Es alcanzable sin tocar la URL: el Gestor guarda `dataset` y la edición fijada al cambiar de nivel.
   * Al apagarlo, sin año se sirve lo mismo que con año: la preferencia si cubre, si no la siguiente.
   */
  edicionFijadaSinAnio: boolean;
  /**
   * (d) HOY `periodo=` es una ETIQUETA (`2024-M06`, `2024-T2`, `2014-06-30`): se resolvía el AÑO (qué
   * edición tiene dato ese año, en cualquier frecuencia), se servía la etiqueta pedida si esa edición
   * la tenía y, si no, el ÚLTIMO periodo de ese año; la de un día se buscaba en la serie diaria o
   * semanal que la tiene (`frecuenciaDeDia`). Con el interruptor, un corte con día y `frecuencia` (la de
   * la etiqueta, como la escribe `tiempoDeEtiqueta`: la de un día viaja como `diaria`) se lee así: la
   * frecuencia dice QUÉ etiqueta se pidió, no qué series se sirven; si lo servido no es esa etiqueta, se
   * resuelve el año. Casos: `poblacion` por países con `periodo=2020-M06` (la población que pondera un
   * dato mensual, con la cinta en un mes): hoy 192 países de 2020 (anual, FMI); un mes que la edición de
   * un dato mensual no tiene: hoy el último mes de ese año. Con la regla nueva (el contrato: el periodo de
   * esa frecuencia que contiene el día), sin dato en los dos.
   */
  etiquetaComoHoy: boolean;
  /**
   * (e) HOY el cliente pide la raíz de una escalera de hoy como UNA sola unidad (España entera) con el
   * nombre de un nivel PROPIO de esa escalera que no tiene series (`nacion`, peldaño 0) y la ruta vieja
   * lo servía con el propio del mismo esquema que es otro nombre de un nivel (`nacional`, alias de
   * `pais`, 172): la población de España 47.385.107 (INE, 2021). Con la regla nueva ese nivel no tiene
   * series: «Sin dato». Desde D14 el cliente ya no lo manda (pide el nivel del dato que le declara
   * `/api/ubicaciones`, `AmbitoPropio.nivelDato`, con la regla `unidadDeLaRaiz`); queda para quien aún
   * lo pida (una pestaña con el código de antes, una URL de la API guardada). Se va con la ruta vieja (D12).
   */
  nivelDeLaRaizComoUnidad: boolean;
  /**
   * (e) HOY `/api/indicadores` declara UNA licencia por respuesta (`licencia`), la de TODAS las series
   * del indicador en la edición servida (`getLicenciaDeConsulta`); sin filas, la de la edición que hoy
   * la habría servido (la de la resolución del año, la fijada o la titular); sin ninguna, la de la
   * clasificación más cerrada, sin fuente. De ella sale qué fuente sirvió un dato sin año
   * (`fuenteResuelta`: el Gestor, la traza de una fórmula) y el aviso de licencia que apaga
   * «Completar». La pone `servirDatos` en `MedidaEnNivel.hoy.licencia`. Con la regla nueva (la de la
   * serie que sirve la primera fila): con filas, igual hoy (en cada edición todas las series de un
   * indicador tienen los mismos flags efectivos); sin filas, ninguna: `renta` por comunidades en 2023
   * sin `completar` (el INE no publica a ese nivel: 0 filas) hoy nombra `ine_datos_abiertos`, la
   * preferida del año, y con la regla nueva no nombraría ninguna.
   */
  licenciaComoHoy: boolean;
  /**
   * (e) HOY, con `referencia=epoca` (las fronteras de la época), la sustitución que la respuesta DICE
   * (`referencia`, la que lee el aviso «fronteras actuales») se decide con la regla de la ruta vieja:
   * ninguna celda del catálogo con esa expresión y esa variante en el nivel o, con `completar` en la
   * escalera de hoy, en los de debajo de esa escalera POR NOMBRE (`nivelYDebajo`); con esa expresión se
   * deciden también la licencia y la edición de hoy. Dentro de cada `resolucion` va la que decide el
   * resolvedor (con los peldaños de debajo en la cartografía pedida). Hoy coinciden en los casos del
   * barrido; con la regla nueva la dicha sería la del resolvedor (`MedidaEnNivel.referencia`).
   */
  referenciaComoHoy: boolean;
  /**
   * (e) HOY un nivel que no es del dato (no está en `indicadores.nivel_esquema`: el de la cartografía
   * de un dominio, como las circunscripciones de una elección de fuera) daba 200 vacío, con la
   * resolución del año pedido (`sinDato`: «Ninguna fuente lo publica ese año.») y la licencia de la
   * edición de hoy. Con la regla nueva es un 400 (`nivel del dato desconocido`): el cliente vería un
   * error en vez de «Sin dato».
   */
  nivelSinDatoComoHoy: boolean;
}

/** Lo de hoy en todos los puntos: el valor por defecto. */
export const HERENCIA: Readonly<Herencia> = Object.freeze({
  completarPorComodin: true,
  frecuenciaPorUltimoPeriodo: true,
  resolucionComoHoy: true,
  entidadesFueraDeLaJerarquia: true,
  sinReconstruirDesdeDebajoDelPais: true,
  datasetQueNoAplicaSinFiltro: true,
  completarSoloEnEscaleraDeHoy: true,
  edicionFijadaSinAnio: true,
  etiquetaComoHoy: true,
  nivelDeLaRaizComoUnidad: true,
  licenciaComoHoy: true,
  referenciaComoHoy: true,
  nivelSinDatoComoHoy: true,
});

/** Los interruptores efectivos: los de defecto con lo que se pida encima (los tests). */
export function herenciaCon(p: Partial<Herencia> = {}): Herencia {
  return { ...HERENCIA, ...p };
}

/**
 * ¿Está el nivel en una escalera de hoy (las de `geo.ambito_cartografia`)? Es la regla de `esNivelRollup`
 * de `lib/queries.ts`, que se fue con la ruta vieja en D3: el adaptador de `/api/indicadores` la usa
 * para reconstruir solo donde hoy se reconstruía.
 */
export async function enEscaleraDeHoy(nivel: string): Promise<boolean> {
  return peldanosDe(await leerEscaleras(), nivel).length > 0;
}

/**
 * Los niveles de debajo de un nivel en las escaleras de hoy, del más cercano al más hondo (`nivelYDebajo`
 * de la ruta vieja sin el nivel): de dónde reconstruía hoy `completar`. Vacío fuera de ellas.
 */
export async function nivelesDebajoDeHoy(nivel: string): Promise<string[]> {
  return nivelesBajo(peldanosDe(await leerEscaleras(), nivel)).filter((n) => n !== nivel);
}

/**
 * Herencia `sinReconstruirDesdeDebajoDelPais`: los peldaños por los que `completar` reconstruye un
 * nivel (`todos`: los de debajo en su cartografía, contiguos). Solo dos caminos:
 *   (a) la escalera de HOY (`geo.ambito_cartografia`: la de España en `ign_es`): si el nivel está en
 *       ella y el grupo está en SU cartografía, los peldaños que son los suyos, en su orden (los
 *       mismos pares padre-hijo que hoy; uno que no lo sea corta ahí);
 *   (b) hacia arriba del país: un nivel por encima del país (profundidad < 0: subregiones y regiones)
 *       se reconstruye desde los de encima del país, hasta el país incluido.
 * Nada más: un nivel de la escalera de hoy en otra cartografía (`nacional` con `cgaz` y el Mundo de
 * ámbito: EE. UU. desde sus estados) o un país, o un `adm1`, no se reconstruyen.
 */
export async function peldanosDeHoy<T extends { nivel: string; profundidad: number }>(
  todos: readonly T[],
  g: { nivel: string; cartografia: string; profundidad: number | null },
): Promise<T[]> {
  for (const p of peldanosDe(await leerEscaleras(), g.nivel)) {
    if (p.escalera.cartografia !== g.cartografia) continue;
    const suyos = p.escalera.niveles.slice(p.k);
    const out: T[] = [];
    for (const [i, e] of todos.entries()) {
      if (e.nivel !== suyos[i]) break;
      out.push(e);
    }
    return out;
  }
  return g.profundidad !== null && g.profundidad < 0 ? todos.filter((e) => e.profundidad <= 0) : [];
}

/** ¿Es `ambito` el de una escalera de hoy que contiene el nivel (la raíz del nivel: España para los suyos)? */
export async function esRaizDeEscaleraDeHoy(ambito: number, nivel: string): Promise<boolean> {
  return peldanosDe(await leerEscaleras(), nivel).some((p) => p.escalera.ambito === ambito);
}

/**
 * Herencia `entidadesFueraDeLaJerarquia`: las entidades con un código del esquema del nivel que no
 * están en la jerarquía vigente de la cartografía, ni como unidad ni (con unidades ajenas, 171) como
 * canónica de una unidad. Son las que hoy sirve la lectura de un nivel y el ámbito de la ruta nueva
 * dejaría fuera (en `ign_es`, Cerdedo y Cotobade entre los municipios). Una lista corta: se pasa como
 * entidades sueltas del filtro del ámbito (un `= ANY` más), no como una subconsulta por fila, que
 * cambiaba el plan de la lectura grande (paro municipal × 60 meses: de 1,1 s a 6,6 s).
 */
export function entidadesFueraDeLaJerarquiaDe(cartografia: string, nivel: string, canonicas: boolean): Promise<number[]> {
  return memoriaFuera.leer(JSON.stringify([cartografia, nivel, canonicas]), async () => {
    const filas = await sql<{ id: number }[]>`
      SELECT DISTINCT k.entidad_id::float8 AS id
        FROM indicadores.nivel_esquema ne
        JOIN geo.entidad_codigo k ON k.esquema = ne.esquema
       WHERE ne.nivel = ${nivel}
         AND NOT EXISTS (
           SELECT 1 FROM geo.ubicacion_nivel u
            WHERE u.cartografia_id = ${cartografia} AND u.entidad_id = k.entidad_id AND u.vigencia @> current_date)
         ${canonicas ? sql`AND NOT EXISTS (
           SELECT 1 FROM geo.ubicacion_nivel u JOIN geo.entidad e ON e.id = u.entidad_id
            WHERE u.cartografia_id = ${cartografia} AND e.canonica_id = k.entidad_id AND u.vigencia @> current_date)` : sql``}
       ORDER BY 1`;
    return filas.map((f) => Number(f.id));
  });
}

const memoriaFuera = memoria<number[]>(64);
const memoriaComodin = memoria<string[]>(512);

/**
 * El orden de las ediciones de hoy (`completarPorComodin`, `resolucionComoHoy`): copia de
 * `ctePreferencia` + `ORDEN_FUENTE` de `lib/queries.ts`, entre todas las ediciones del indicador con
 * esa expresión en cualquier nivel (no retiradas, o la fijada). La preferencia es la del nivel o la
 * comodín (`'*'`), compatible con la expresión PEDIDA; con `nivel` nulo, solo la comodín (la de hoy
 * con `completar`).
 */
export function ordenDeHoy(
  indicador: string,
  dimensiones: Record<string, string> | undefined,
  fijada: string | null,
  nivel: string | null,
): Promise<string[]> {
  const clave = JSON.stringify([indicador, claveTextos(dimensiones ?? {}), fijada, nivel]);
  return memoriaComodin.leer(clave, async () => {
    const dims = sql.json((dimensiones ?? {}) as never);
    const filas = filasEnteras(
      await sql<{ source_id: string }[]>`
        WITH pref AS (
          SELECT p.dataset, p.fijar_version
            FROM indicadores.preferencia_dato p
           WHERE p.indicador = ${indicador} AND (p.nivel = ${nivel ?? "*"} OR p.nivel = '*')
             AND NOT EXISTS (
               SELECT 1 FROM jsonb_each_text(p.dimensiones) pd
                WHERE (${dims}::jsonb ->> pd.key) IS NOT NULL
                  AND (${dims}::jsonb ->> pd.key) <> pd.value)
           ORDER BY (p.nivel <> '*') DESC,
                    (SELECT count(*) FROM jsonb_each_text(p.dimensiones) pd
                      WHERE (${dims}::jsonb ->> pd.key) = pd.value) DESC,
                    p.prioridad ASC,
                    (SELECT count(*) FROM jsonb_object_keys(p.dimensiones)) ASC,
                    p.dataset ASC
           LIMIT 1
        )
        SELECT dv.source_id
          FROM indicadores.fuente_serie fs
          JOIN indicadores.dataset_version dv ON dv.source_id = fs.source_id
          JOIN indicadores.dataset d ON d.codigo = dv.dataset
          LEFT JOIN pref ON true
         WHERE fs.indicador = ${indicador}
           AND (dv.estado <> 'retirado' OR dv.source_id = ${fijada ?? ""})
           AND ${condExpresion(sql`fs.dimensiones`, dimensiones, indicador)}
         GROUP BY dv.source_id, dv.dataset, dv.id, dv.estado, dv.vigente_desde,
                  d.prioridad, pref.dataset, pref.fijar_version
         ORDER BY (pref.dataset IS NOT NULL AND dv.dataset = pref.dataset) DESC,
                  (pref.fijar_version IS NOT NULL AND dv.id = pref.fijar_version) DESC,
                  d.prioridad ASC,
                  (dv.estado = 'vigente') DESC,
                  dv.vigente_desde DESC NULLS LAST,
                  dv.source_id ASC`,
      "orden de hoy (herencia)",
    );
    return filas.map((f) => f.source_id);
  });
}
