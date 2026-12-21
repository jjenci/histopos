/**
 * El modo «Ubicaciones» del mapa (diseño §9.3, punto 2): con el lienzo enfocado, el mapa
 * tiene dos modos.
 *
 * - *Desplazar* (el de siempre): MapLibre atiende las flechas (desplazar) y +/− (acercar).
 * - *Ubicaciones*: se entra con `Enter` o `U` y se sale con `Esc`. Las flechas saltan a la
 *   vecina más cercana en esa dirección, `Tab` / `Mayús+Tab` siguen el orden de la Tabla
 *   (sin atrapar el foco: en la última, Tab sale del mapa), `Enter` selecciona, `Espacio`
 *   alterna en el grupo activo y `Mayús+F10` / `Menú` abren el menú contextual. La
 *   enfocada se pinta con `--map-foco` (la capa `ambitos-foco` de `ElectionMap`, por el
 *   feature-state `foco`) y la cámara se mueve si se sale de la vista.
 *
 * Qué ubicación es cada salto lo decide el núcleo puro (`navegacionTeclado.ts`); aquí solo
 * se engancha al lienzo de MapLibre y se avisa. Los avisos NO los redacta el mapa, que no
 * sabe de datos ni de fuentes: los publica en un canal (`useCanalUbicaciones`) y los dice
 * la región `status` del lienzo (`AvisosVista`), la misma de los cambios de periodo.
 *
 * El canal es un store de zustand PROPIO, como el de los toasts (`toastSlice.ts`): un aviso
 * de teclado no es estado del análisis y no puede colarse en el workspace ni en la URL.
 * Lleva también el orden de la Tabla, que la Tabla publica mientras está abierta.
 */
import type { Map as MapaLibre } from "maplibre-gl";
import { create } from "zustand";
import { adyacencia } from "@/lib/core/coloreadoPolitico";
import type { GeoFeatureCollection } from "@/lib/types";
import {
  codigosDe,
  direccionDeTecla,
  fueraDeVista,
  masCercana,
  ordenTabla,
  puntosDeNavegacion,
  siguienteEnOrden,
  vecinoEnDireccion,
  type GrafoVecindad,
  type Lugar,
} from "./navegacionTeclado";

// ── El canal: avisos y orden de la Tabla ─────────────────────────────────────────────

/** Lo que pasa en el modo «Ubicaciones», para que lo diga la región de avisos del lienzo. */
export type AnuncioUbicaciones =
  /** El foco llegó a una ubicación. `entrada`: además, se acaba de entrar en el modo. */
  | {
      tipo: "ubicacion";
      codigo: string;
      nombre: string;
      /** Las `properties` de su feature: dicen su nivel en una frontera de detalle. */
      props: Record<string, unknown> | null;
      /** Su puesto en el orden de Tab (desde 1) y de cuántas. */
      indice: number;
      total: number;
      entrada: boolean;
    }
  | { tipo: "salir" }
  /** No hay nada pintado a lo que ir. */
  | { tipo: "sinUbicaciones" }
  /** El mapa por asentamientos no tiene áreas que recorrer. */
  | { tipo: "noDisponible" }
  /** Ninguna ubicación en la dirección de la flecha. */
  | { tipo: "sinVecina" }
  | { tipo: "seleccion"; codigo: string; nombre: string }
  /** Se alternó en el grupo activo: si entró o salió lo dice quien lo lee, ya hecho. */
  | { tipo: "grupo"; codigo: string; nombre: string };

interface CanalUbicaciones {
  /** El último aviso, con una serie que cambia en cada uno (dos iguales seguidos cuentan). */
  anuncio: (AnuncioUbicaciones & { serie: number }) | null;
  /** El orden de las filas de la Tabla mientras está abierta; `null` si no lo está. */
  ordenTabla: readonly string[] | null;
}

export const useCanalUbicaciones = create<CanalUbicaciones>(() => ({ anuncio: null, ordenTabla: null }));

let serie = 0;

export function anunciarUbicaciones(anuncio: AnuncioUbicaciones): void {
  serie += 1;
  useCanalUbicaciones.setState({ anuncio: { ...anuncio, serie } });
}

/** La Tabla publica aquí el orden de sus filas (y `null` al cerrarse). */
export function publicarOrdenTabla(orden: readonly string[] | null): void {
  useCanalUbicaciones.setState({ ordenTabla: orden });
}

// ── El enganche al lienzo ────────────────────────────────────────────────────────────

/** El feature-state que lee la capa `ambitos-foco`. */
export const ESTADO_FOCO = "foco";

/** Margen del borde del lienzo por debajo del cual se mueve la cámara (el del encuadre). */
const MARGEN_VISTA = 40;
const DURACION_CAMARA_MS = 300;
/** Un `contextmenu` tan pegado a un botón derecho del ratón es del ratón, no del teclado. */
const VENTANA_BOTON_DERECHO_MS = 1000;

export interface ContextoModoUbicaciones {
  /** La fuente GeoJSON de las unidades (con `promoteId: "clave"`). */
  fuente: string;
  /** Lo que se pinta ahora mismo, y sus filas (el orden sin Tabla abierta). */
  geom: () => GeoFeatureCollection | null;
  resultados: () => ReadonlyArray<{ clave: string }>;
  seleccionada: () => string | null | undefined;
  /** Falso con el mapa por asentamientos: sus áreas no se ven ni se tocan. */
  disponible: () => boolean;
  seleccionar: (codigo: string) => void;
  alternarGrupo: (codigo: string) => void;
  /** Abre el menú contextual de la ubicación en `punto` (coordenadas del contenedor). */
  abrirMenu: (codigo: string, punto: { x: number; y: number }, props: Record<string, unknown>) => void;
}

/** Lo que se sabe de la geometría vigente, calculado una vez por colección. */
interface Indice {
  fc: GeoFeatureCollection;
  codigos: string[];
  puntos: Map<string, Lugar>;
  props: Map<string, Record<string, unknown>>;
  /** El grafo de vecindad: `undefined` = aún sin calcular (es lo caro, va a la primera flecha). */
  grafo?: GrafoVecindad;
}

function movimientoReducido(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
}

/**
 * Engancha el modo «Ubicaciones» al lienzo del mapa. Devuelve la función que lo suelta.
 * Lo que necesita del componente lo pide con funciones (`ctx`), así siempre lee lo
 * vigente sin volver a engancharse.
 */
export function instalarModoUbicaciones(map: MapaLibre, ctx: ContextoModoUbicaciones): () => void {
  const lienzo = map.getCanvas();
  let modo: "desplazar" | "ubicaciones" = "desplazar";
  /** La ubicación enfocada (se recuerda aunque el lienzo pierda el foco). */
  let foco: string | null = null;
  /** La que lleva pintado el contorno de foco. */
  let pintada: string | null = null;
  let indice: Indice | null = null;
  let botonDerecho = -Infinity;

  const leer = (): Indice | null => {
    const fc = ctx.geom();
    if (!fc) return null;
    if (indice?.fc !== fc) {
      const props = new Map<string, Record<string, unknown>>();
      for (const f of fc.features) {
        const codigo = f.properties?.clave;
        if (typeof codigo === "string" && !props.has(codigo)) props.set(codigo, f.properties);
      }
      indice = { fc, codigos: codigosDe(fc), puntos: puntosDeNavegacion(fc), props };
    }
    return indice;
  };
  const grafoDe = (i: Indice): GrafoVecindad => (i.grafo ??= adyacencia(i.fc));
  const orden = (i: Indice) => ordenTabla(ctx.resultados(), i.codigos, useCanalUbicaciones.getState().ordenTabla);
  const nombreDe = (i: Indice, codigo: string) => {
    const n = i.props.get(codigo)?.nombre;
    return typeof n === "string" && n.length > 0 ? n : codigo;
  };

  // ── El contorno ──
  const marcar = (codigo: string, valor: boolean) => {
    // Tras un cambio de estilo la fuente tarda en volver: sin ella no hay nada que marcar
    // (y MapLibre lo contaría como error del estilo).
    if (!map.getSource(ctx.fuente)) return;
    map.setFeatureState({ source: ctx.fuente, id: codigo }, { [ESTADO_FOCO]: valor });
  };
  const pintar = (codigo: string | null) => {
    if (pintada !== null && pintada !== codigo) marcar(pintada, false);
    if (codigo !== null) marcar(codigo, true);
    pintada = codigo;
  };

  // ── La cámara ──
  const enPantalla = (lugar: Lugar, margen: number) =>
    !fueraDeVista(map.project(lugar as [number, number]), lienzo.clientWidth, lienzo.clientHeight, margen);
  const mantenerVisible = (lugar: Lugar) => {
    if (enPantalla(lugar, MARGEN_VISTA)) return;
    const centro = lugar as [number, number];
    if (movimientoReducido()) map.jumpTo({ center: centro });
    else map.easeTo({ center: centro, duration: DURACION_CAMARA_MS });
  };

  const enfocar = (i: Indice, codigo: string, { entrada = false, mover = true } = {}) => {
    foco = codigo;
    pintar(codigo);
    const lugar = i.puntos.get(codigo);
    if (lugar && mover) mantenerVisible(lugar);
    const o = orden(i);
    anunciarUbicaciones({
      tipo: "ubicacion",
      codigo,
      nombre: nombreDe(i, codigo),
      props: i.props.get(codigo) ?? null,
      indice: o.indexOf(codigo) + 1,
      total: o.length,
      entrada,
    });
  };

  /** Dónde empieza el foco: donde estaba si sigue a la vista; si no, la seleccionada si se
   *  ve; si no, la más cercana al centro de la vista (lo que se está mirando). */
  const inicial = (i: Indice): string | null => {
    for (const c of [foco, ctx.seleccionada() ?? null]) {
      const lugar = c !== null ? i.puntos.get(c) : undefined;
      if (c !== null && lugar && enPantalla(lugar, 0)) return c;
    }
    const centro = map.getCenter();
    return masCercana([centro.lng, centro.lat], i.puntos) ?? orden(i)[0] ?? null;
  };

  const entrar = () => {
    if (!ctx.disponible()) return anunciarUbicaciones({ tipo: "noDisponible" });
    const i = leer();
    const destino = i ? inicial(i) : null;
    if (!i || destino === null) return anunciarUbicaciones({ tipo: "sinUbicaciones" });
    modo = "ubicaciones";
    enfocar(i, destino, { entrada: true });
  };

  const salir = (anunciar = true) => {
    modo = "desplazar";
    pintar(null);
    if (anunciar) anunciarUbicaciones({ tipo: "salir" });
  };

  /** La tecla es del modo: ni MapLibre (desplazar) ni el navegador (tabular) la ven. */
  const tragar = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const alTeclear = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (modo === "desplazar") {
      if (e.key !== "Enter" && e.key.toLowerCase() !== "u") return;
      tragar(e);
      entrar();
      return;
    }
    if (e.key === "Escape") {
      tragar(e);
      salir();
      return;
    }
    // Se pasó al mapa por asentamientos con el modo puesto: ya no hay áreas a las que ir.
    if (!ctx.disponible()) return salir();
    const i = leer();
    if (!i) return;
    // La enfocada pudo desaparecer (otro nivel, otra frontera): se vuelve a empezar.
    const actual = foco !== null && i.puntos.has(foco) ? foco : null;

    // Con Mayús, las flechas siguen siendo de MapLibre (girar e inclinar).
    const dir = e.shiftKey ? null : direccionDeTecla(e.key);
    if (dir) {
      tragar(e);
      if (actual === null) {
        const d = inicial(i);
        if (d !== null) enfocar(i, d);
        return;
      }
      const destino = vecinoEnDireccion(actual, dir, i.puntos, grafoDe(i), map.getBearing());
      if (destino !== null) enfocar(i, destino);
      else anunciarUbicaciones({ tipo: "sinVecina" });
      return;
    }

    if (e.key === "Tab") {
      const destino = siguienteEnOrden(orden(i), actual, e.shiftKey ? -1 : 1);
      // En los extremos no se atrapa el foco: el navegador lo lleva al control siguiente.
      if (destino === null) return;
      tragar(e);
      enfocar(i, destino);
      return;
    }

    const menu = e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey);
    const espacio = e.key === " " || e.key === "Spacebar";
    if (e.key !== "Enter" && !espacio && !menu) return;
    tragar(e);
    if (actual === null) {
      const d = inicial(i);
      if (d !== null) enfocar(i, d);
      return;
    }
    const nombre = nombreDe(i, actual);
    if (e.key === "Enter") {
      ctx.seleccionar(actual);
      anunciarUbicaciones({ tipo: "seleccion", codigo: actual, nombre });
    } else if (espacio) {
      ctx.alternarGrupo(actual);
      anunciarUbicaciones({ tipo: "grupo", codigo: actual, nombre });
    } else {
      const lugar = i.puntos.get(actual);
      const p = lugar ? map.project(lugar as [number, number]) : { x: lienzo.clientWidth / 2, y: lienzo.clientHeight / 2 };
      ctx.abrirMenu(actual, { x: p.x, y: p.y }, i.props.get(actual) ?? {});
    }
  };

  // El `contextmenu` que el navegador lanza tras `Menú` o `Mayús+F10` ya lo atendió el
  // teclado: que no llegue a MapLibre, que lo leería como un clic derecho en un punto
  // cualquiera (y abriría el menú de otra ubicación, o cerraría el nuestro).
  const alPulsarRaton = (e: MouseEvent) => {
    if (e.button === 2) botonDerecho = performance.now();
  };
  const alMenuNativo = (e: MouseEvent) => {
    if (modo !== "ubicaciones" || performance.now() - botonDerecho < VENTANA_BOTON_DERECHO_MS) return;
    tragar(e);
  };

  // Fuera del lienzo el contorno no se pinta (sería un segundo foco), pero el modo y la
  // ubicación se recuerdan: al volver se sigue donde se estaba, y se dice dónde.
  const alEnfocar = () => {
    if (modo !== "ubicaciones") return;
    const i = leer();
    if (!i) return;
    const c = foco !== null && i.puntos.has(foco) ? foco : inicial(i);
    // Sin mover la cámara: el foco puede volver con un clic del ratón.
    if (c !== null) enfocar(i, c, { entrada: true, mover: false });
  };
  const alDesenfocar = () => pintar(null);

  lienzo.addEventListener("keydown", alTeclear);
  lienzo.addEventListener("mousedown", alPulsarRaton);
  lienzo.addEventListener("contextmenu", alMenuNativo, true);
  lienzo.addEventListener("focus", alEnfocar);
  lienzo.addEventListener("blur", alDesenfocar);
  return () => {
    lienzo.removeEventListener("keydown", alTeclear);
    lienzo.removeEventListener("mousedown", alPulsarRaton);
    lienzo.removeEventListener("contextmenu", alMenuNativo, true);
    lienzo.removeEventListener("focus", alEnfocar);
    lienzo.removeEventListener("blur", alDesenfocar);
    salir(false);
  };
}
