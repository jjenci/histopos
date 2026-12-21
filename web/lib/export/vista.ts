/**
 * Sacar la vista de la pestaña: CSV, GeoJSON y PNG.
 *
 * Dos reglas que gobiernan este módulo:
 *
 * 1. **El valor exportado es el valor que se ve.** Todo pasa por
 *    `getMetricValue`, el mismo punto del que sale el color de la coropleta
 *    (`computeGradientColors`). Un export que recalculara por su cuenta podría
 *    divergir del mapa sin que nadie se enterase, que es la peor clase de fallo
 *    en una herramienta de datos.
 * 2. **Lo exportado lleva su atribución.** El catálogo pone
 *    `attribution_required = true` por defecto, y un PNG o un CSV que sale de la
 *    app se separa de la leyenda que acreditaba. Los créditos se queman en el PNG
 *    y encabezan el CSV.
 *
 * La descarga la hace `triggerDownload` de `components/charts/export.ts`, que ya
 * existía para los gráficos: aquí no se duplica ninguna primitiva.
 */

import { exportCSV, exportGeoJSON, triggerDownload } from "@/components/charts/export";
import { CAMPO_CODIGO_EXPORTADO } from "./campoCodigo";
import { bloqueLicencia, licenciaResultante, urlLicencias, type LicenciaExport } from "@/lib/core/exportLicencia";
import { NOMBRE_PRODUCTO } from "@/lib/core/identidad";
import { getMetricValue, type CrossContext } from "@/lib/query/evaluateQuery";
import { obtenerMapa, obtenerMapas } from "@/lib/map/instancia";
import { leerTokensMapa } from "@/lib/map/tokensMapa";
import { comparar, formatCompareResult, type CompareEje } from "@/lib/core/compare";
import { esClaveEntidad } from "@/lib/core/clave";
import { codigoOficial } from "@/lib/core/ambito";
import { codigoDeFila } from "@/lib/core/identidadUbicacion";
import type { MetricTipo } from "@/lib/core/metrics";
import type { QueryMetric } from "@/lib/store/types";
import { etiquetaFuenteMixta, FUENTE_MIXTA } from "@/lib/core/fuentes";
import { localeDelDocumento, t, type Locale } from "@/lib/i18n";
import { lineasDeExportacion, metadatosDeFronteras, type CreditoFronteras } from "@/lib/dominios/historico/atribucionFronteras";
import { celdaDe, claveDeRanura, type Fila } from "@/lib/core/fila";
import { categoriaEn, compararCategorias, esMedidaCategorica, etiquetaDeCategoria } from "@/lib/core/categoria";
import type { Map as MapaLibre } from "maplibre-gl";

/** Lo que hace falta para describir la vista en un fichero. */
export interface VistaExportable {
  items: readonly Fila[];
  /**
   * Los grupos visibles, ya agregados (su clave es la del grupo y su nombre el suyo): una fila por grupo
   * detrás de las ubicaciones, con el valor que pinta el mapa para sus miembros (fase 4, D6b). Sin
   * comparación: con ella, el fichero es el de las ubicaciones.
   */
  grupos?: readonly Fila[];
  /**
   * Lo que el mapa enseña en cada ubicación: la métrica de la coropleta o la medida que pinta la
   * lente (el resultado electoral, que vale su ganador). `null` = sin dato: no hay valor.
   */
  metrica: QueryMetric | null;
  /** Etiqueta legible de la columna de valor. */
  etiquetaValor: string;
  nivel: string;
  /** Créditos ya compuestos (`useCreditos().lineas`). */
  creditos: string[];
  /**
   * Las fuentes históricas de lindes activas (`useCreditos().fronteras`), incluida la segunda
   * opinión. Su texto literal ya viene en `creditos`; de aquí sale lo demás que la licencia
   * pide que viaje con el fichero: su licencia, sus enlaces y sus avisos.
   */
  fronteras?: readonly CreditoFronteras[] | null;
  /**
   * Las fuentes citadas con su licencia (`fuentesCitadasDe`), para la cabecera del fichero
   * (`bloqueLicencia`). Sin ella, el fichero lleva solo las líneas de crédito.
   */
  licencia?: LicenciaExport | null;
  /** Origen público del sitio, para que el enlace a la página de licencias sea absoluto. */
  sitio?: string | null;
  ctx?: CrossContext;
  /** El `FeatureCollection` que está pintando el mapa. */
  geom?: { type: string; features: Array<Record<string, unknown>> } | null;
  /**
   * La comparación activa (Bloque 3). En los ejes que comparten geometría (tiempo,
   * escenario) cada fila lleva además el valor en la B y la Δ; en el eje ubicación las
   * ubicaciones de un lado no existen en el otro, así que se exportan DOS bloques de
   * filas con una columna que dice de qué ámbito es cada una.
   */
  comparacion?: ComparacionExportable | null;
  /**
   * Con varias fuentes para el dato: la clave del dato y el nombre de cada fuente por
   * id. Añade una columna `fuente` (la que aportó el valor de cada fila). Ausente =
   * una sola fuente, y el fichero es el de siempre.
   */
  fuentes?: { clave: string; nombres: Record<string, string> } | null;
  /**
   * El código para mostrar de una unidad por su clave (`Hierarchy.codigoDeClave`): el de la unidad de
   * la que cuelga una feature (`padre`) en el GeoJSON. Sin él, o si no lo sabe, la propiedad no sale:
   * una clave no sale nunca de la aplicación.
   */
  codigoMostrarDe?: (clave: string) => string | null;
}

export interface ComparacionExportable {
  eje: CompareEje;
  itemsB: readonly Fila[];
  etiquetaA: string;
  etiquetaB: string;
  tipo: MetricTipo;
  /** «A ⇄ B · Δ …», para la banda del PNG. */
  rotulo?: string;
}

export interface FilaExport {
  codigo: string;
  nombre: string;
  valor: number | string | null;
  /** Solo con comparación en tiempo/escenario. `null` = la B no tiene esa ubicación. */
  valorB?: number | string | null;
  /** Δ formateada («+2,3 pp», «PP → PSOE»); guion si no se pudo comparar. */
  delta?: string;
  /** Solo con comparación en el eje ubicación: de qué ámbito es la fila. */
  ambito?: string;
  /** Solo con varias fuentes: de cuál sale el valor (vacío = sin dato o editado). */
  fuente?: string;
}

const hoy = () => new Date().toISOString().slice(0, 10);

const nombreArchivo = (nivel: string, ext: string) => `histopos-${nivel}-${hoy()}.${ext}`;

/**
 * El valor de un item tal y como lo lee el mapa; sin dato, ninguno. El de una medida categórica,
 * con la ETIQUETA de su categoría (fase 6, H5): ni su índice ni su valor interno salen del fichero.
 */
function valorDe(v: VistaExportable, item: Fila): number | string | null {
  if (!v.metrica) return null;
  if (esMedidaCategorica(v.metrica)) {
    const c = categoriaEn(item, v.metrica);
    return c ? etiquetaDeCategoria(c.categoria, c.valor) : null;
  }
  return getMetricValue(item, v.metrica, v.ctx) ?? null;
}

/** El nombre de la fuente que aportó el valor de un item (`""` si ninguna). */
function fuenteDe(f: NonNullable<VistaExportable["fuentes"]>, item: Fila, locale: Locale): string {
  const id = celdaDe(item, claveDeRanura(f.clave))?.fuente;
  if (!id) return "";
  return id === FUENTE_MIXTA ? etiquetaFuenteMixta(locale) : (f.nombres[id] ?? id);
}

/**
 * Valor de cada ubicación, tal y como lo lee el mapa. Con comparación en tiempo o
 * escenario, cada fila añade `valorB` y `delta` casando por código (`null`, nunca 0,
 * si la B no la tiene); en el eje ubicación, un bloque de filas por ámbito.
 */
export function filas(v: VistaExportable, locale: Locale = "es"): FilaExport[] {
  const base = (item: Fila): FilaExport => ({
    // Una ubicación nombrada por su clave (`id:N`, C3; también la de un agregado, una subregión
    // agrupada, C4) se exporta con su código para mostrar (el ISO-3 de un país, el M49 de una
    // subregión) o sin código: la clave no es estable entre entornos ni dice nada a nadie.
    codigo: esClaveEntidad(codigoOficial(item.clave).trim())
      ? (codigoDeFila(item, null)?.codigo ?? "")
      : item.clave,
    nombre: item.nombre ?? "",
    // Con el resultado electoral lo que se ve en cada ubicación es su ganador; sin dato, nada.
    valor: valorDe(v, item),
    ...(v.fuentes ? { fuente: fuenteDe(v.fuentes, item, locale) } : {}),
  });
  const cmp = v.comparacion;
  // Un grupo no tiene código: su fila lleva su nombre y su valor.
  if (!cmp) return [...v.items.map(base), ...(v.grupos ?? []).map((g) => ({ ...base(g), codigo: "" }))];
  if (cmp.eje === "ubicacion") {
    return [
      ...v.items.map((it) => ({ ...base(it), ambito: cmp.etiquetaA })),
      ...cmp.itemsB.map((it) => ({ ...base(it), ambito: cmp.etiquetaB })),
    ];
  }
  const porB = new Map(cmp.itemsB.map((it) => [it.clave, it]));
  return v.items.map((it) => {
    const b = porB.get(it.clave);
    const valorB = b ? valorDe(v, b) : null;
    // Una categórica se compara por su valor (la identidad) y se dice con sus etiquetas.
    const m = v.metrica;
    const r =
      m && esMedidaCategorica(m)
        ? compararCategorias(categoriaEn(it, m), b ? categoriaEn(b, m) : null)
        : comparar(valorDe(v, it), valorB, cmp.tipo);
    return { ...base(it), valorB, delta: formatCompareResult(r, cmp.tipo, undefined, locale) };
  });
}

/**
 * Las líneas que encabezan el fichero. Siempre, las de crédito de siempre y lo que las lindes
 * históricas exigen que viaje con él (`lineasDeExportacion`). Con `licencia`, además, el bloque
 * completo (`bloqueLicencia`: producto, fecha y vista, las fuentes con su licencia y su enlace,
 * la licencia resultante y dónde leer más).
 */
export function cabeceraLicencia(
  v: Pick<VistaExportable, "creditos" | "fronteras" | "licencia" | "sitio" | "etiquetaValor" | "nivel">,
  locale: Locale = "es",
): string[] {
  const creditos = [...v.creditos, ...lineasDeExportacion(v.fronteras ?? [], locale)];
  if (!v.licencia) return creditos;
  return bloqueLicencia(
    { licencia: v.licencia, creditos, vista: `${v.etiquetaValor} · ${v.nivel}`, fecha: hoy(), sitio: v.sitio },
    locale,
  );
}

/**
 * CSV de la vista. Los créditos van en líneas de comentario `#` por delante: es
 * texto plano, sobrevive a que alguien reenvíe el fichero suelto, y las hojas de
 * cálculo lo tratan como filas que se pueden borrar si estorban.
 *
 * Las cabeceras van en el idioma de la página; se llama al pulsar, fuera del render.
 */
export function exportarCsvVista(v: VistaExportable, locale: Locale = localeDelDocumento()) {
  const cmp = v.comparacion;
  const fs = filas(v, locale);
  const codigo = t("datos.exportar.codigo", undefined, locale);
  const nombre = t("datos.exportar.nombre", undefined, locale);
  let cabecera: string[];
  let cuerpo: unknown[][];
  if (!cmp) {
    cabecera = [codigo, nombre, v.etiquetaValor];
    cuerpo = fs.map((f) => [f.codigo, f.nombre, f.valor]);
  } else if (cmp.eje === "ubicacion") {
    cabecera = [t("datos.exportar.ambito", undefined, locale), codigo, nombre, v.etiquetaValor];
    cuerpo = fs.map((f) => [f.ambito, f.codigo, f.nombre, f.valor]);
  } else {
    cabecera = [
      codigo,
      nombre,
      `${v.etiquetaValor} (${cmp.etiquetaA})`,
      `${v.etiquetaValor} (${cmp.etiquetaB})`,
      t("datos.exportar.delta", undefined, locale),
    ];
    cuerpo = fs.map((f) => [f.codigo, f.nombre, f.valor, f.valorB ?? null, f.delta ?? ""]);
  }
  // Con varias fuentes, una columna más al final: de cuál sale cada valor.
  if (v.fuentes) {
    cabecera = [...cabecera, t("datos.exportar.fuente", undefined, locale)];
    cuerpo = cuerpo.map((fila, i) => [...fila, fs[i].fuente ?? ""]);
  }
  const creditos = cabeceraLicencia(v, locale).map((l) => [`# ${l}`]);
  exportCSV(nombreArchivo(v.nivel, "csv"), cabecera, [...creditos, ...cuerpo]);
}

/**
 * Lo que el cliente pone a una unidad nombrada por su clave para pintarla y no le dice nada a quien
 * se lleva el fichero (`adaptarFeature`, `lib/query/territorio/nivelServido.ts`): su entidad, su
 * profundidad, cuántas hijas tiene y su código con su esquema (que ya va en la clave exportada).
 */
const INTERNAS_DE_CLAVE = new Set(["entidad_id", "profundidad", "n_hijos", "codigo", "esquema"]);

/**
 * Las propiedades de una feature como salen de la aplicación. Una unidad nombrada por su clave
 * (`id:N`, también agrupada) sale con su código para mostrar en su clave (el de la fila, como en
 * el CSV) y sin lo interno; una propiedad que es una clave (su `padre`), traducida a su código para
 * mostrar si se sabe (`codigoMostrarDe`) y, si no, fuera: ninguna clave sale de la aplicación (fase 3,
 * C4, C5a y C6a). Las demás, tal cual. La clave del mapa (`clave` dentro de la app desde C14b) sale
 * siempre con el nombre de siempre, `CAMPO_CODIGO_EXPORTADO`, y en su sitio.
 */
function propiedadesExportables(
  props: Record<string, unknown>,
  codigo: string | null,
  codigoMostrarDe: VistaExportable["codigoMostrarDe"],
): Record<string, unknown> {
  const propio = typeof props.clave === "string" ? props.clave : "";
  const out: Record<string, unknown> = {};
  if (!esClaveEntidad(codigoOficial(propio).trim())) {
    for (const [k, v] of Object.entries(props)) out[k === "clave" ? CAMPO_CODIGO_EXPORTADO : k] = v;
    return out;
  }
  for (const [k, v] of Object.entries(props)) {
    if (k === "clave") out[CAMPO_CODIGO_EXPORTADO] = codigo;
    else if (INTERNAS_DE_CLAVE.has(k)) continue;
    else if (typeof v === "string" && esClaveEntidad(codigoOficial(v).trim())) {
      const mostrar = codigoMostrarDe?.(codigoOficial(v).trim()) ?? null;
      if (mostrar) out[k] = mostrar;
    } else out[k] = v;
  }
  return out;
}

/**
 * GeoJSON de la vista: la geometría que ya está en memoria (la que sirvió
 * `/api/geom`, cacheada por React Query) con el valor de cada ubicación añadido a
 * sus propiedades. No hace falta ningún endpoint nuevo. Una unidad nombrada por su clave sale por
 * su código para mostrar, en el `id` de la feature y en sus propiedades (`propiedadesExportables`).
 */
export function construirGeoJsonVista(v: VistaExportable, locale: Locale = "es") {
  if (!v.geom) return null;
  // La geometría es la de A: en el eje ubicación la B es otro sitio y no cabe aquí
  // (sus filas van en el CSV); en tiempo/escenario sí, casando por código.
  const cmp = v.comparacion && v.comparacion.eje !== "ubicacion" ? v.comparacion : null;
  // Cada feature casa con la fila de su item por el código con que se pinta (`clave`), no por
  // el que se exporta: el de una unidad nombrada por su clave es su código para mostrar (un país, su
  // ISO-3; una provincia, su INE, fase 3, C6a), que no es el de su feature. Las primeras filas son las
  // de los items, en su orden (con la comparación por ubicación, las de A).
  const fs = filas(v, locale);
  const porCodigo = new Map(v.items.map((it, i) => [it.clave, fs[i]]));
  const features = v.geom.features.map((f) => {
    const props = (f.properties ?? {}) as Record<string, unknown>;
    const codigo = String(props.clave ?? props.codigo ?? "");
    const fila = porCodigo.get(codigo);
    const porClave = esClaveEntidad(codigoOficial(codigo).trim());
    // Su código para mostrar: el de su fila (el del CSV) o, sin fila, el de la feature.
    const mostrar = porClave
      ? fila?.codigo || (typeof props.codigo === "string" && props.codigo ? props.codigo : null)
      : codigo;
    const { id: _id, ...resto } = f;
    void _id;
    return {
      ...resto,
      // El `id` de la feature, si lo lleva: el código para mostrar de una unidad por su clave.
      ...("id" in f ? (porClave ? (mostrar ? { id: mostrar } : {}) : { id: f.id }) : {}),
      properties: {
        ...propiedadesExportables(props, mostrar, v.codigoMostrarDe),
        [v.etiquetaValor]: fila ? fila.valor : null,
        ...(v.fuentes ? { fuente: fila?.fuente || null } : {}),
        ...(cmp
          ? {
              [`${v.etiquetaValor}_B`]: fila ? (fila.valorB ?? null) : null,
              [`${v.etiquetaValor}_delta`]: fila ? (fila.delta ?? null) : null,
            }
          : {}),
      },
    };
  });
  return {
    type: "FeatureCollection",
    // Los créditos viajan en el propio fichero: un GeoJSON suelto no lleva leyenda.
    metadata: {
      fuente: NOMBRE_PRODUCTO,
      creditos: v.creditos,
      ...(v.fronteras?.length ? { fronteras: metadatosDeFronteras(v.fronteras, locale) } : {}),
      // Con qué licencia se entrega el fichero y dónde leer más (`lib/core/exportLicencia.ts`).
      ...(v.licencia
        ? {
            licencia: {
              fuentes: v.licencia.fuentes.map((f) => ({ credito: f.credito, licencia: f.licencia, url: f.url })),
              resultante: licenciaResultante(v.licencia.fuentes, locale),
            },
            creditosUrl: urlLicencias(v.sitio),
          }
        : {}),
      nivel: v.nivel,
      exportado: hoy(),
      ...(cmp ? { comparacion: { eje: cmp.eje, a: cmp.etiquetaA, b: cmp.etiquetaB } } : {}),
    },
    features,
  };
}

export function exportarGeoJsonVista(v: VistaExportable, locale: Locale = localeDelDocumento()) {
  const fc = construirGeoJsonVista(v, locale);
  if (fc) exportGeoJSON(nombreArchivo(v.nivel, "geojson"), fc);
}

/** Altura de la banda de créditos al pie del PNG, en píxeles de imagen. */
const ALTO_CREDITOS = 44;
/** Con avisos de licencia, la banda crece por líneas de este alto. */
const ALTO_LINEA_AVISO = 22;

/**
 * Parte un texto en líneas que quepan en `ancho`. Solo por espacios: una URL no se corta, y
 * si es más larga que la línea, sale sola en la suya aunque se pase.
 */
function partirEnLineas(ctx: Pick<CanvasRenderingContext2D, "measureText">, texto: string, ancho: number): string[] {
  const out: string[] = [];
  let actual = "";
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (actual && ctx.measureText(prueba).width > ancho) {
      out.push(actual);
      actual = palabra;
    } else {
      actual = prueba;
    }
  }
  if (actual) out.push(actual);
  return out;
}

/**
 * PNG del mapa, con los créditos quemados al pie.
 *
 * **Por qué `once("render")` y no `preserveDrawingBuffer`.** MapLibre limpia el
 * buffer de WebGL tras cada composición, así que `toDataURL()` en frío devuelve una
 * imagen vacía. La solución habitual —`preserveDrawingBuffer: true` al crear el
 * mapa— cobra su precio en CADA fotograma de paneo, con miles de polígonos y en un
 * servidor justo, para una función que se usa una vez cada mil interacciones.
 * Leyendo el canvas DENTRO del evento `render`, el buffer todavía no se ha limpiado
 * y la lectura sale bien sin coste permanente.
 */
/** Lee el canvas de un mapa DENTRO de su siguiente `render` (ver arriba). */
function leerCanvas(mapa: MapaLibre): Promise<HTMLCanvasElement | null> {
  return new Promise((resolve) => {
    mapa.once("render", () => {
      try {
        const origen = mapa.getCanvas();
        const copia = document.createElement("canvas");
        copia.width = origen.width;
        copia.height = origen.height;
        const ctx = copia.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.drawImage(origen, 0, 0);
        resolve(copia);
      } catch {
        // Canvas contaminado (`SecurityError`) si algún recurso del estilo remoto
        // llegara sin CORS. Se informa arriba en vez de dejar un fallo mudo.
        resolve(null);
      }
    });
    mapa.triggerRepaint();
  });
}

/**
 * Compone los canvas ya leídos: uno solo, o los dos de una comparación pegados como
 * están en pantalla (lado a lado en escritorio, uno sobre otro en móvil). Puro sobre
 * canvas: se prueba sin MapLibre.
 */
export function componerPng(
  partes: HTMLCanvasElement[],
  opts: {
    creditos: string[];
    rotulo?: string;
    apilado?: boolean;
    /**
     * Líneas de licencia que la fuente exige que viajen con la imagen. Con ellas la banda
     * crece y parte el texto en vez de apretarlo en una línea: `fillText` con `maxWidth`
     * comprime lo que no cabe, y una atribución ilegible no es una atribución.
     */
    avisos?: readonly string[];
    /** Colores de la banda de créditos; por defecto, los del tema activo (el PNG sale como se ve). */
    colores?: { fondo: string; texto: string };
    /** Dónde leer las licencias (`urlLicencias`), al final de la banda. */
    url?: string | null;
  },
): HTMLCanvasElement | null {
  if (partes.length === 0) return null;
  const apilado = opts.apilado ?? false;
  const ancho = apilado ? Math.max(...partes.map((c) => c.width)) : partes.reduce((s, c) => s + c.width, 0);
  const altoMapa = apilado ? partes.reduce((s, c) => s + c.height, 0) : Math.max(...partes.map((c) => c.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = altoMapa + ALTO_CREDITOS;
  const ctx = lienzo.getContext("2d");
  if (!ctx) return null;
  const FUENTE_BANDA = "16px system-ui, -apple-system, sans-serif";
  const texto = [opts.rotulo, ...opts.creditos, opts.url].filter(Boolean).join(" · ");
  let lineasBanda: string[] | null = null;
  if (opts.avisos?.length) {
    ctx.font = FUENTE_BANDA;
    lineasBanda = [texto, ...opts.avisos].flatMap((l) => partirEnLineas(ctx, l, ancho - 24));
  }
  const altoBanda = lineasBanda ? lineasBanda.length * ALTO_LINEA_AVISO + 16 : ALTO_CREDITOS;
  // Cambiar el tamaño de un canvas borra lo pintado y restablece su estado: va antes de pintar.
  lienzo.height = altoMapa + altoBanda;
  let x = 0;
  let y = 0;
  for (const c of partes) {
    ctx.drawImage(c, x, y);
    if (apilado) y += c.height;
    else x += c.width;
  }
  // Banda de créditos: fondo sólido para que se lea sobre cualquier mapa, en el tema
  // activo (`--surface-0` y `--fg-muted`, que pasan AA juntos en los dos). Con
  // comparación, el rótulo (A ⇄ B · Δ) va delante: es lo que dice qué es cada mitad.
  const colores = opts.colores ?? (() => {
    const t = leerTokensMapa();
    return { fondo: t.surface0, texto: t.fgMuted };
  })();
  ctx.fillStyle = colores.fondo;
  ctx.fillRect(0, altoMapa, lienzo.width, altoBanda);
  ctx.fillStyle = colores.texto;
  ctx.font = FUENTE_BANDA;
  ctx.textBaseline = "middle";
  if (lineasBanda) {
    lineasBanda.forEach((l, i) => ctx.fillText(l, 12, altoMapa + 8 + ALTO_LINEA_AVISO * (i + 0.5)));
  } else {
    ctx.fillText(texto, 12, altoMapa + ALTO_CREDITOS / 2, lienzo.width - 24);
  }
  return lienzo;
}

export async function exportarPngMapa(v: VistaExportable): Promise<boolean> {
  const { principal, espejo } = obtenerMapas();
  const mapa = principal ?? obtenerMapa();
  if (!mapa) return false;

  const partes: HTMLCanvasElement[] = [];
  const a = await leerCanvas(mapa);
  if (!a) return false;
  partes.push(a);
  let apilado = false;
  if (espejo) {
    const b = await leerCanvas(espejo);
    if (b) {
      partes.push(b);
      // Como en pantalla: si el espejo está debajo del principal, se apila.
      const ra = mapa.getContainer().getBoundingClientRect();
      const rb = espejo.getContainer().getBoundingClientRect();
      apilado = rb.top >= ra.bottom - 1;
    }
  }
  const lienzo = componerPng(partes, {
    creditos: v.creditos,
    rotulo: v.comparacion?.rotulo,
    apilado,
    avisos: lineasDeExportacion(v.fronteras ?? [], localeDelDocumento()),
    url: v.licencia ? urlLicencias(v.sitio) : null,
  });
  if (!lienzo) return false;
  return new Promise((resolve) => {
    lienzo.toBlob((blob) => {
      if (!blob) return resolve(false);
      triggerDownload(blob, nombreArchivo(v.nivel, "png"));
      resolve(true);
    }, "image/png");
  });
}

/** Une los créditos de A y de B sin repetir líneas (la geometría suele ser común). */
export function unirCreditos(a: string[], b: string[]): string[] {
  return [...new Set([...a, ...b])];
}
