// ─────────────────────────────────────────────────────────────────────────────
// Tolerancia, zoom y grosor de un NIVEL sin su nombre (generalización, fase 3, plan § B.3): lo
// que decidían tablas por nivel (la política por nivel y ámbito de la forma vieja de `/api/geom`, los
// cortes de `zoomNav.ts`, el `switch` de `estiloFrontera.ts`) sale aquí de dos números del nivel
// bajo su ámbito, el área y el número de unidades (`geo.nivel_local`, `geo.niveles_de`), y de lo
// que pesa la geometría a cada resolución del catálogo (`geo.puntos_resolucion`, migración 170).
//
//   lado        s_k = √(área / n_unidades), en grados: lo que mide una unidad típica del nivel.
//   tolerancia  t = max(s_k / 200, la resolución más fina cuya suma de vértices quepa en el
//               presupuesto), ajustada al catálogo `geo.resolucion` HACIA ARRIBA (la más fina de
//               las que no bajan de t: `redondearArribaAlCatalogo`). Una unidad típica se dibuja
//               con ~200 tolerancias de lado y una respuesta no pasa de ~120.000 vértices.
//   encuadre    sin bbox (el ámbito o el padre ENTERO), si el lado pide la resolución más fina del
//               catálogo, no más fina que E / 2.560 (E = √área del ámbito, en grados), ajustada
//               hacia arriba: ver «El encuadre» más abajo (fase 3, C11b).
//   tope        400 si ni la resolución más gruesa cabe en el presupuesto, o si se piden más de
//               20.000 unidades sin bbox (el cliente pide entonces por padre o por bbox); con
//               bbox, si en él caben más de 20.000 unidades típicas (área / s_k²) o salen más.
//   zoom        z_k = log2(23 · 360 / (256 · s_k)): el zoom al que una unidad típica mide 23 px.
//               `nivel_local.zoom_min` lo fija como dato cuando está (España: 5 / 7,2 / 10).
//   grosor      rango = clamp(profundidad, 0, 4): el de la línea de frontera de un nivel.
//
// Con el catálogo y los recuentos de la BD del PC (migración 170) la tolerancia da lo que pedían
// las tablas: comunidades 0,01 · provincias 0,005 · municipios de España 0,01 (por el
// presupuesto) · países 0,05 · departamentos de Francia 0,005 · secciones de un municipio o de un
// bbox de pantalla 0,0002 · secciones de una provincia 0,0006 (por el encuadre).
//
// EL ENCUADRE (fase 3, C11b). El lado es el de una unidad MEDIA, y en un nivel denso (las secciones
// de una provincia: 4.479 en Madrid, la mayoría urbanas y diminutas) pide más detalle del que tiene el
// catálogo: cae en la más fina (0,0002), la del detalle de cerca. Con las secciones por id (C8) eso
// llevó las de una provincia entera de 0,0006 a 0,0002: +51 % a +80 % de peso en las grandes (Madrid,
// 63.468 vértices y 433 KB en gzip frente a 40.331 y 286 KB) y entre el 1 % y el 7 % de colores del
// mapa político cambiados por la vecindad. Pero una petición SIN bbox es un ámbito entero, y se ve
// encuadrado: su lado E = √área ocupa a lo sumo `PIXELES_ENCUADRE` píxeles (una pantalla grande), y
// lo que no llega a un píxel ahí no se ve; al acercarse, el detalle lo da la capa por bbox (con bbox
// no hay encuadre). Así que cuando el lado pide la más fina, la petición entera se queda en la del
// encuadre, E / PIXELES_ENCUADRE ajustada hacia arriba (`toleranciaDeEncuadre`): una provincia por
// secciones vuelve a 0,0006 (Madrid 0,805°, Burgos 1,07°: ~0,0003 → 0,0006) y un municipio por
// secciones (Madrid 0,22°, Cáceres 0,38°: < 0,0002) o una pantalla de secciones por bbox siguen a
// 0,0002. Solo donde el lado cae en la más fina: lo que no la pide (municipios, provincias,
// comunidades y países de cualquier ámbito) no cambia. Medido con todos los ámbitos de España en la
// BD del PC (2026-11-24): 47 de las 52 provincias por secciones a 0,0006 (las cinco más pequeñas,
// Álava, Bizkaia, Gipuzkoa, Ceuta y Melilla, de menos de 0,5° de lado, se ven encuadradas a 0,0002)
// y ningún otro nivel de ningún ámbito de España cambia salvo las secciones de las comunidades. Esas
// cambian a propósito, por la misma razón: una comunidad entera por secciones también se ve encuadrada,
// y su lado (más grande) da una del encuadre más gruesa: Andalucía 0,0008 → 0,00125 (111.466 → 84.329
// vértices), Cataluña 0,0006 → 0,0008, la Comunitat Valenciana 0,0002 → 0,0006, Galicia 0,0002 →
// 0,000625; en el encuadre de una pantalla normal siguen por debajo de medio píxel. Castilla y León se
// queda en 0,0008: el lado de sus secciones (las rurales son grandes) ya no cae en la más fina, y la
// manda el presupuesto. Es el salto de aplicar el encuadre solo donde el lado cae en la más fina. Fuera de España, lo mismo con lo que es denso: las comunas de Francia, que se piden por
// departamento, pasan de 0,0002 a 0,0006 (la ruta vieja las servía a 0,000625). Que la regla valga para cualquier nivel por debajo y
// no solo para la más fina movería los municipios de las comunidades grandes (Castilla y León,
// Andalucía: 0,0006 → 0,00125) para nada: ya pesan poco.
//
// DOS REDONDEOS. `geo.resolucion_de` (migración 170, SQL) redondea AL REVÉS: la más gruesa que no
// pasa de la pedida (nunca menos detalle del pedido). Aquí se redondea hacia arriba (nunca más
// detalle del que el nivel necesita). El camino general no llama a `geo.resolucion_de`: la llama
// por dentro `geo.geometria_resolucion`, y siempre recibe una tolerancia EXACTA del catálogo (la que
// sale de aquí), con la que las dos reglas dan la misma. Quien le pase a la lectora una tolerancia
// que no sea del catálogo recibirá la de abajo, no la de `redondearArribaAlCatalogo`: que la
// redondee aquí antes.
//
// Puro: sin React ni `lib/db`; lo usan `/api/geom` y el cliente. Desde la fase 3, C14a, `/api/geom`
// no tiene otro camino: la política por nivel de la forma vieja se fue con ella.
// ─────────────────────────────────────────────────────────────────────────────

/** Vértices que caben en una respuesta de geometría (~3-4 MB de GeoJSON a 6 decimales). */
export const PRESUPUESTO_VERTICES = 120_000;
/** Unidades que se piden de una vez sin bbox; las mismas que lista `/api/ubicaciones`. */
export const TOPE_UNIDADES = 20_000;
/**
 * Cuántas veces el tope de una petición junta como mucho el cliente cuando pide un nivel por padres
 * (`consultaGeomNivel`, con el tope que dice el servidor en su 400): las comunas de Francia (35.010,
 * lo que la ruta vieja servía de una vez) caben; las aldeas de la India (649.707), no, y de esas se
 * avisa en vez de pedirlas.
 */
export const VECES_TOPE_POR_PADRES = 2;
/** Kilómetros por grado (de latitud, o de longitud en el ecuador): el lado pasa a grados. */
export const KM_POR_GRADO = 111.32;
/** Una unidad típica del nivel mide FRACCION_TOLERANCIA tolerancias de lado. */
export const FRACCION_TOLERANCIA = 200;
/** Píxeles que mide una unidad típica al zoom de su nivel. */
export const PIXELES_UNIDAD = 23;
/**
 * Píxeles que mide como mucho el lado de un ámbito entero encuadrado (una pantalla grande): una
 * petición sin bbox no necesita detalle por debajo de E / PIXELES_ENCUADRE (ver «El encuadre»).
 */
export const PIXELES_ENCUADRE = 2_560;
/** Píxeles de una tesela de MapLibre: a zoom z, el mundo (360°) mide 256 · 2^z px. */
const PIXELES_TESELA = 256;
/** El zoom de MapLibre va de 0 a 24 (como `nivel_local.zoom_min`). */
const ZOOM_MAX = 24;
/** Rangos de grosor de frontera: 0 (país y por encima) … 4 (lo más fino). */
export const RANGO_MAX = 4;
/**
 * Margen relativo al comparar una tolerancia con las del catálogo, el de `geo.resolucion_de`:
 * 0,00059999999 es 0,0006. Las del catálogo se separan un 4 % o más.
 */
const MARGEN = 1e-6;

/** Lo que pesaría servir un conjunto de unidades a una tolerancia (`geo.puntos_resolucion`). */
export interface PuntosResolucion {
  tolerancia: number;
  unidades: number;
  puntos: number;
}

/**
 * s_k en grados: la raíz del área media por unidad. `null` si el nivel no dice área o unidades
 * (un nivel sin frontera en la cartografía).
 */
export function ladoNivel(areaKm2: number | null | undefined, nUnidades: number | null | undefined): number | null {
  if (areaKm2 == null || nUnidades == null || !(areaKm2 > 0) || !(nUnidades > 0)) return null;
  return Math.sqrt(areaKm2 / nUnidades) / KM_POR_GRADO;
}

/**
 * E en grados: la raíz del área de un ámbito entero (la de todas las unidades de un nivel bajo él).
 * `null` sin área.
 */
export function ladoAmbito(areaKm2: number | null | undefined): number | null {
  return ladoNivel(areaKm2, 1);
}

/**
 * La tolerancia del encuadre de un ámbito de lado `extension` (grados): E / PIXELES_ENCUADRE ajustada
 * hacia arriba al catálogo (ver «El encuadre»). `null` sin lado o sin catálogo.
 */
export function toleranciaDeEncuadre(extension: number | null, catalogo: readonly number[]): number | null {
  return extension === null ? null : redondearArribaAlCatalogo(extension / PIXELES_ENCUADRE, catalogo);
}

/**
 * La tolerancia del catálogo para `t` redondeando HACIA ARRIBA: la más fina de las que no bajan de
 * `t` (nunca más detalle del que el nivel necesita); por encima de todas, la más gruesa. `null` con
 * el catálogo vacío. Ojo: `geo.resolucion_de` (SQL) redondea hacia abajo; ver la cabecera.
 */
export function redondearArribaAlCatalogo(t: number, catalogo: readonly number[]): number | null {
  if (catalogo.length === 0) return null;
  const altas = catalogo.filter((c) => c >= t * (1 - MARGEN));
  return altas.length > 0 ? Math.min(...altas) : Math.max(...catalogo);
}

/**
 * La resolución más fina cuya suma de vértices cabe en el presupuesto, o `null` si ni la más
 * gruesa cabe. Las tolerancias son las del catálogo tal cual (las devuelve la BD).
 */
export function toleranciaPorPresupuesto(
  puntos: readonly PuntosResolucion[],
  presupuesto = PRESUPUESTO_VERTICES,
): number | null {
  const caben = puntos.filter((p) => p.puntos <= presupuesto).map((p) => p.tolerancia);
  return caben.length > 0 ? Math.min(...caben) : null;
}

/**
 * Por qué un nivel no se pide entero (`null` si se puede): más de `TOPE_UNIDADES` unidades sin
 * bbox. Se mira con el recuento del nivel, antes de leer nada.
 */
export function faltaAcotar(nUnidades: number, conBbox: boolean): string | null {
  if (conBbox || nUnidades <= TOPE_UNIDADES) return null;
  return `${nUnidades} unidades: el tope sin bbox es ${TOPE_UNIDADES}; pídelas por padre o por bbox`;
}

/**
 * Las unidades típicas del nivel que caben en un bbox: su área (corregida por la latitud media)
 * entre la de una unidad típica (lado²). Un tope barato, antes de leer nada: el bbox de una
 * pantalla de secciones son cientos; uno de medio continente, cientos de miles.
 */
export function unidadesEnBbox(bbox: readonly [number, number, number, number], lado: number): number {
  const [oeste, sur, este, norte] = bbox;
  const coseno = Math.cos((((sur + norte) / 2) * Math.PI) / 180);
  return ((este - oeste) * (norte - sur) * Math.max(0, coseno)) / (lado * lado);
}

/**
 * Por qué un bbox es demasiado grande para un nivel (`null` si no): caben en él más de
 * `TOPE_UNIDADES` unidades típicas. Sin lado (un nivel sin área), no se sabe y no se para aquí:
 * lo para el tope de unidades leídas.
 */
export function bboxExcesivo(bbox: readonly [number, number, number, number], lado: number | null): string | null {
  if (lado === null) return null;
  const n = unidadesEnBbox(bbox, lado);
  if (n <= TOPE_UNIDADES) return null;
  return `en el bbox caben unas ${Math.round(n)} unidades de este nivel: el tope es ${TOPE_UNIDADES}; pide uno más pequeño`;
}

/**
 * Por qué no se sirven DE UNA VEZ las unidades de un nivel bajo un ámbito (`null` si se pueden): las
 * mismas reglas que el camino general de la geometría (`faltaAcotar`, `bboxExcesivo`) para quien sirve
 * otra cosa de ese nivel (las filas de `/api/results`, fase 3, C8): hasta el tope, todas; más, solo
 * con un bbox en el que no quepan más de `TOPE_UNIDADES` unidades típicas (su lado, el del nivel bajo
 * el ámbito). Sustituye a «las secciones, solo de un municipio, de una provincia o de un bbox de
 * pantalla» (NIV-15, la regla de la forma vieja): lo que acota es cuántas son, no el nombre del nivel.
 */
export function excesoDeUnidades(
  nUnidades: number,
  areaKm2: number | null,
  bbox: readonly [number, number, number, number] | null,
): string | null {
  if (nUnidades <= TOPE_UNIDADES) return null;
  if (bbox === null) return faltaAcotar(nUnidades, false);
  return bboxExcesivo(bbox, ladoNivel(areaKm2, nUnidades));
}

/**
 * Cómo se piden las unidades de un nivel bajo un ámbito según cuántas son (plan § B.3; C2b, C7, C8):
 * todas de una vez hasta el tope (`entera`); por padres hasta `VECES_TOPE_POR_PADRES` veces el tope
 * (`porPadres`: cada padre, una petición que cabe); más, ni así (`excede`: el cliente lo avisa; por el
 * bbox del encuadre, C11). Sin recuento, `entera`: el servidor lo dirá al pedirlas.
 */
export function modoDePeticion(nUnidades: number | null | undefined): "entera" | "porPadres" | "excede" {
  if (nUnidades == null || nUnidades <= TOPE_UNIDADES) return "entera";
  return nUnidades <= TOPE_UNIDADES * VECES_TOPE_POR_PADRES ? "porPadres" : "excede";
}

/** La tolerancia de una petición, o por qué no se sirve. */
export type ToleranciaGeom =
  | { ok: true; tolerancia: number }
  | { ok: false; mensaje: string; puntos: number; tope: number };

/**
 * t = max(s_k / 200 ajustada al catálogo, la más fina que cabe en el presupuesto). Sin
 * `puntos` (geometría que no se materializa: las cartografías con fecha), solo el lado; sin
 * lado, solo el presupuesto; sin nada, la más gruesa del catálogo. `catalogo` son las
 * tolerancias de `geo.resolucion`; la que sale es una de ellas, exacta.
 *
 * `extension`: el lado E del ámbito ENTERO de la petición (`ladoAmbito`), solo sin bbox (`null` o
 * ausente con bbox). Si el lado del nivel cae en la más fina del catálogo, la del encuadre manda sobre
 * él (`toleranciaDeEncuadre`, ver «El encuadre» en la cabecera).
 */
export function toleranciaGeom(args: {
  lado: number | null;
  catalogo: readonly number[];
  puntos: readonly PuntosResolucion[] | null;
  presupuesto?: number;
  extension?: number | null;
}): ToleranciaGeom {
  const { lado, catalogo, puntos, presupuesto = PRESUPUESTO_VERTICES, extension = null } = args;
  if (catalogo.length === 0) throw new Error("toleranciaGeom: catálogo de resoluciones vacío");
  let porLado = lado === null ? null : redondearArribaAlCatalogo(lado / FRACCION_TOLERANCIA, catalogo);
  if (porLado !== null && porLado === Math.min(...catalogo)) {
    porLado = Math.max(porLado, toleranciaDeEncuadre(extension, catalogo) ?? porLado);
  }
  let porPresupuesto: number | null = null;
  if (puntos !== null && puntos.length > 0) {
    porPresupuesto = toleranciaPorPresupuesto(puntos, presupuesto);
    if (porPresupuesto === null) {
      const gruesa = puntos.reduce((a, b) => (b.tolerancia > a.tolerancia ? b : a));
      return {
        ok: false,
        mensaje: `${gruesa.puntos} vértices aun a ${gruesa.tolerancia}: el presupuesto es ${presupuesto}; pídelas por padre o por bbox`,
        puntos: gruesa.puntos,
        tope: presupuesto,
      };
    }
  }
  const candidatas = [porLado, porPresupuesto].filter((x): x is number => x !== null);
  return { ok: true, tolerancia: candidatas.length > 0 ? Math.max(...candidatas) : Math.max(...catalogo) };
}

/** z_k = log2(23 · 360 / (256 · s_k)), entre 0 y 24. */
export function zoomDeLado(lado: number): number {
  const z = Math.log2((PIXELES_UNIDAD * 360) / (PIXELES_TESELA * lado));
  return Math.min(ZOOM_MAX, Math.max(0, z));
}

/** El zoom desde el que se enseña un nivel: el del catálogo si lo dice; si no, el de su lado. */
export function zoomNivel(n: { zoomMin: number | null | undefined; lado: number | null }): number | null {
  if (n.zoomMin != null) return n.zoomMin;
  return n.lado === null ? null : zoomDeLado(n.lado);
}

/** El rango de grosor de la frontera de una profundidad: clamp(profundidad, 0, 4). */
export function rangoFrontera(profundidad: number): number {
  return Math.min(RANGO_MAX, Math.max(0, Math.trunc(profundidad)));
}
