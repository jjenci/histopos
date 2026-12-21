import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, cleanup, act, fireEvent } from "@testing-library/react";
import type { ComponentProps } from "react";
import type { GeoFeatureCollection } from "@/lib/types";

// Si el proveedor de teselas falla antes del primer `load`, el mapa cae a un estilo de
// fallback con `setStyle`, que se lleva las fuentes y capas que ya estuvieran puestas.
// Estas pruebas fijan que se REPONEN solas (antes había que esperar a otra geometría) y
// que al reponerlas no se registran otra vez los manejadores: cada clic contaba dos.
// Sin WebGL: un MapLibre de pega que solo lleva la cuenta de fuentes, capas, oyentes,
// imágenes y `paint`, y que —como el de verdad— descarta EN SILENCIO una capa insertada
// antes de otra que no existe (lo apunta en `errores`).

const h = vi.hoisted(() => {
  type Fn = (e?: unknown) => void;
  type Oyente = { tipo: string; capa?: string; fn: Fn; una: boolean };
  type Capa = { id: string; type?: string; "source-layer"?: string; paint?: Record<string, unknown>; filter?: unknown };
  type Imagen = { width: number; height: number; data: Uint8Array };
  const mapas: MapaFalso[] = [];
  class MapaFalso {
    oyentes: Oyente[] = [];
    fuentes = new Map<string, { setData: () => void }>();
    capas: Capa[] = [];
    imagenes = new Map<string, Imagen>();
    estiloListo = true;
    cambiosDeEstilo = 0;
    capasCreadas = 0;
    pinturas = 0;
    imagenesRepintadas = 0;
    errores: string[] = [];
    // El lienzo (el que enfoca el teclado), con medida: jsdom no maqueta.
    lienzo: HTMLCanvasElement;
    estadosFeature = new Map<string, Record<string, unknown>>();
    // Cámara de pega: 100 px por grado, sin giro, centro en (0, 0) y un lienzo de 800 × 600.
    centro = { lng: 0, lat: 0 };
    camara: Array<{ como: "easeTo" | "jumpTo"; center: [number, number] }> = [];
    /** Con qué opciones nació (el encuadre inicial, `bounds`). */
    opciones: { container?: HTMLElement; bounds?: unknown } | undefined;
    constructor(opts?: { container?: HTMLElement; bounds?: unknown }) {
      mapas.push(this);
      this.opciones = opts;
      this.lienzo = document.createElement("canvas");
      this.lienzo.tabIndex = 0;
      Object.defineProperty(this.lienzo, "clientWidth", { value: 800 });
      Object.defineProperty(this.lienzo, "clientHeight", { value: 600 });
      opts?.container?.appendChild(this.lienzo);
    }
    getCanvas() {
      return this.lienzo;
    }
    setFeatureState(f: { source: string; id: string }, estado: Record<string, unknown>) {
      if (!this.fuentes.has(f.source)) throw new Error(`setFeatureState sin fuente: ${f.source}`);
      const k = `${f.source}:${f.id}`;
      this.estadosFeature.set(k, { ...this.estadosFeature.get(k), ...estado });
    }
    getFeatureState(f: { source: string; id: string }) {
      return this.estadosFeature.get(`${f.source}:${f.id}`) ?? {};
    }
    project([lng, lat]: [number, number]) {
      return { x: 400 + (lng - this.centro.lng) * 100, y: 300 - (lat - this.centro.lat) * 100 };
    }
    getCenter() {
      return this.centro;
    }
    getBearing() {
      return 0;
    }
    // Gestos táctiles: una coropleta no se gira ni se inclina (§8).
    touchZoomRotate = { rotacionApagada: false, disableRotation: () => { this.touchZoomRotate.rotacionApagada = true; } };
    easeTo(o: { center: [number, number] }) {
      this.camara.push({ como: "easeTo", center: o.center });
      this.centro = { lng: o.center[0], lat: o.center[1] };
    }
    jumpTo(o: { center: [number, number] }) {
      this.camara.push({ como: "jumpTo", center: o.center });
      this.centro = { lng: o.center[0], lat: o.center[1] };
    }
    on(tipo: string, a: unknown, b?: unknown) {
      this.oyentes.push(
        b ? { tipo, capa: a as string, fn: b as Fn, una: false } : { tipo, fn: a as Fn, una: false },
      );
    }
    once(tipo: string, fn: Fn) {
      this.oyentes.push({ tipo, fn, una: true });
    }
    off(tipo: string, fn: unknown) {
      this.oyentes = this.oyentes.filter((o) => !(o.tipo === tipo && o.fn === fn));
    }
    emite(tipo: string, evento?: unknown) {
      for (const o of this.oyentes.filter((x) => x.tipo === tipo && !x.capa)) {
        if (o.una) this.oyentes = this.oyentes.filter((x) => x !== o);
        o.fn(evento);
      }
    }
    cuenta(tipo: string, capa?: string) {
      return this.oyentes.filter((o) => o.tipo === tipo && o.capa === capa).length;
    }
    isStyleLoaded() {
      return this.estiloListo;
    }
    setStyle(estilo?: { layers?: Capa[] }) {
      this.cambiosDeEstilo++;
      this.fuentes.clear();
      // Como el de verdad: el estilo nuevo trae sus capas (el de reserva, su fondo).
      this.capas = (estilo?.layers ?? []).map((l) => ({ ...l, paint: { ...(l.paint ?? {}) } }));
      this.imagenes.clear();
      this.estiloListo = false;
    }
    addSource(id: string) {
      if (this.fuentes.has(id)) throw new Error(`fuente repetida: ${id}`);
      this.fuentes.set(id, { setData: () => {} });
    }
    getSource(id: string) {
      return this.fuentes.get(id);
    }
    addLayer(l: Capa, antesDe?: string) {
      if (this.getLayer(l.id)) throw new Error(`capa repetida: ${l.id}`);
      const capa = { ...l, paint: { ...(l.paint ?? {}) } };
      if (antesDe === undefined) this.capas.push(capa);
      else {
        const i = this.capas.findIndex((c) => c.id === antesDe);
        if (i < 0) {
          this.errores.push(`«${l.id}» antes de «${antesDe}», que no existe`);
          return;
        }
        this.capas.splice(i, 0, capa);
      }
      this.capasCreadas++;
    }
    getLayer(id: string) {
      return this.capas.find((l) => l.id === id);
    }
    removeLayer(id: string) {
      this.capas = this.capas.filter((l) => l.id !== id);
    }
    getStyle() {
      return { layers: this.capas };
    }
    hasImage(id: string) {
      return this.imagenes.has(id);
    }
    addImage(id: string, img: Imagen) {
      if (this.imagenes.has(id)) throw new Error(`imagen repetida: ${id}`);
      this.imagenes.set(id, img);
    }
    updateImage(id: string, img: Imagen) {
      const previa = this.imagenes.get(id);
      if (!previa) throw new Error(`updateImage sin imagen: ${id}`);
      if (previa.width !== img.width || previa.height !== img.height) throw new Error(`updateImage cambia el tamaño: ${id}`);
      this.imagenes.set(id, img);
      this.imagenesRepintadas++;
    }
    removeImage(id: string) {
      this.imagenes.delete(id);
    }
    addControl() {}
    getPaintProperty(capa: string, prop: string) {
      return this.getLayer(capa)?.paint?.[prop];
    }
    setPaintProperty(capa: string, prop: string, valor: unknown) {
      const c = this.getLayer(capa);
      if (!c) throw new Error(`setPaintProperty sin capa: ${capa}`);
      c.paint = { ...c.paint, [prop]: valor };
      this.pinturas++;
    }
    setLayoutProperty() {}
    getLayoutProperty() {
      return undefined;
    }
    setFilter(capa: string, filtro: unknown) {
      const c = this.getLayer(capa);
      if (!c) throw new Error(`setFilter sin capa: ${capa}`);
      c.filter = filtro ?? undefined;
    }
    fitBounds() {}
    /** La cámara que encuadraría unos límites (el ancla de la navegación por zoom, fase 3, C11). */
    cameraForBounds() {
      return { zoom: 5 };
    }
    resize() {}
    remove() {}
  }
  const vacio = { type: "FeatureCollection", features: [] };
  const cargarMundo = vi.fn<(...a: unknown[]) => Promise<typeof vacio>>(async () => vacio);
  return { MapaFalso, mapas, cargarMundo };
});

vi.mock("maplibre-gl", () => ({ default: { Map: h.MapaFalso, NavigationControl: class {} } }));
vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));
vi.mock("@/lib/map/contextoMundial", () => ({
  cargarContextoMundial: (...a: unknown[]) => h.cargarMundo(...a),
}));

import ElectionMap from "@/components/ElectionMap";
import { NO_DATA } from "@/lib/colors";
import { TOKENS_POR_DEFECTO, rgbaDe } from "@/lib/map/tokensMapa";
import { COLORES_PAIS } from "@/lib/core/coloresPais";
import { colorEnTema } from "@/lib/core/paletaPolitica";
import { CAPA_FONDO_RESERVA } from "@/lib/map/estilo";
import { publicarOrdenTabla, useCanalUbicaciones } from "@/lib/map/modoUbicaciones";

const geom = (...codigos: string[]): GeoFeatureCollection =>
  ({
    type: "FeatureCollection",
    features: codigos.map((codigo) => ({
      type: "Feature",
      properties: { clave: codigo, nombre: codigo },
      geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
    })),
  }) as unknown as GeoFeatureCollection;

const RELLENO = "ambitos-fill";
const MUNDO = "world-paises";
const mapa = () => h.mapas[h.mapas.length - 1];
/** Deja correr la descarga (simulada) del contexto mundial y lo que cuelga de ella. */
const asentar = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

beforeEach(() => {
  h.mapas.length = 0;
  useCanalUbicaciones.setState({ anuncio: null, ordenTabla: null });
  document.documentElement.className = "";
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.className = "";
});

describe("ElectionMap: los países del fondo (NIV-86)", () => {
  it("con el fondo en espera no se pide el mundo; al saberse la cartografía se pide una vez, la buena", async () => {
    h.cargarMundo.mockClear();
    const ne = { fuente: "natural_earth", asOf: null };
    const { rerender } = render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} contextoEnEspera />);
    await asentar();
    expect(h.cargarMundo).not.toHaveBeenCalled();
    expect(mapa().getSource(MUNDO)).toBeUndefined();
    rerender(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} cartografiaContexto={ne} />);
    await asentar();
    expect(h.cargarMundo).toHaveBeenCalledTimes(1);
    expect(h.cargarMundo.mock.calls[0][1]).toEqual(ne);
    expect(mapa().getSource(MUNDO)).toBeTruthy();
  });

  it("sin decir nada del fondo, el de defecto de hoy, una vez", async () => {
    h.cargarMundo.mockClear();
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    expect(h.cargarMundo).toHaveBeenCalledTimes(1);
    expect(h.cargarMundo.mock.calls[0][1]).toBeUndefined();
  });
});

describe("ElectionMap: caída al estilo de fallback", () => {
  it("repone las capas que `setStyle` borró y no duplica los manejadores", async () => {
    const { rerender } = render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    const m = mapa();
    expect(m.getLayer(RELLENO)).toBeTruthy();
    expect(m.getSource(MUNDO)).toBeTruthy();
    expect(m.cuenta("click", RELLENO)).toBe(1);
    expect(m.cuenta("click")).toBe(1);

    // Falla una tesela ANTES del primer `load`, con el estilo ocupado.
    m.estiloListo = false;
    act(() => m.emite("error"));
    expect(m.cambiosDeEstilo).toBe(1);
    expect(m.getLayer(RELLENO)).toBeUndefined();

    // Los errores de teselas llegan en ráfaga: el segundo no vuelve a cambiar el estilo.
    act(() => m.emite("error"));
    expect(m.cambiosDeEstilo).toBe(1);

    // El estilo de fallback termina de cargar: las capas vuelven SIN geometría nueva.
    m.estiloListo = true;
    act(() => m.emite("styledata"));
    await asentar();
    expect(m.getLayer(RELLENO)).toBeTruthy();
    expect(m.getSource(MUNDO)).toBeTruthy();
    expect(m.cuenta("click", RELLENO)).toBe(1);
    expect(m.cuenta("click")).toBe(1);
    expect(m.cuenta("contextmenu", RELLENO)).toBe(1);

    // Y una geometría nueva actualiza la fuente en vez de registrar otra tanda.
    rerender(<ElectionMap geom={geom("08")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    expect(m.cuenta("click", RELLENO)).toBe(1);
  });

  it("después de `load` un error suelto ya no cambia el estilo", async () => {
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    const m = mapa();
    act(() => m.emite("load"));
    m.estiloListo = false;
    act(() => m.emite("error"));
    expect(m.cambiosDeEstilo).toBe(0);
  });
});

// ── Tema, «sin dato», selección y hover (docs/diseno-producto.md §4.2) ──────────

const LINEA = "ambitos-line";
const SIN_DATO = "ambitos-sin-dato-line";
const HOVER = "ambitos-hover";
const HALO = "ambitos-selected-halo";
const SELECCION = "ambitos-selected";
const MUNDO_RELLENO = "world-paises-fill";
const MUNDO_LINEA = "world-paises-line";
const MUNDO_ROTULO = "world-paises-label";
/** Las tres tramas de FUENTE (2.ª, 3.ª y 4.ª fuente): imagen y capa de cada una. */
const PATRONES = ["puntos", "horizontal", "cruz"] as const;
const IMAGENES_FUENTE = PATRONES.map((p) => `trama-fuente-${p}`);
const CAPAS_FUENTE = PATRONES.map((p) => `ambitos-fuente-${p}`);
const CLARO = TOKENS_POR_DEFECTO.claro;
const OSCURO = TOKENS_POR_DEFECTO.oscuro;

const capa = (id: string) => mapa().getLayer(id)!;
const pinta = (id: string, prop: string) => mapa().getPaintProperty(id, prop);
const posicion = (id: string) => mapa().capas.findIndex((c) => c.id === id);
/** RGB del primer píxel entintado de una trama (el (0, 0) lo está en todas). */
const tinta = (id: string) => [...mapa().imagenes.get(id)!.data.slice(0, 3)];
const rgb = (color: string) => rgbaDe(color)!.slice(0, 3);
// Los colores de cada unidad, calculados fuera del mapa (`coloresOverride`, el modo de colores
// propios): el mapa ya no lee el resultado electoral de las filas (fase 5, P6b).
const colores = (pares: Array<[string, string]>) => pares.map(([clave, color]) => ({ clave, color }));

/** Evalúa los filtros que usa el mapa (`get`, `literal`, `in`, `!`, `==`, `match`) sobre
 *  las propiedades de una feature. Sin filtro, la capa pinta todas. */
function casa(filtro: unknown, props: Record<string, unknown>): boolean {
  const ev = (e: unknown): unknown => {
    if (!Array.isArray(e)) return e;
    switch (e[0]) {
      case "get": return props[e[1] as string] ?? null;
      case "literal": return e[1];
      case "!": return !ev(e[1]);
      case "==": return ev(e[1]) === ev(e[2]);
      case "in": return (ev(e[2]) as unknown[]).includes(ev(e[1]));
      case "match": {
        const v = ev(e[1]);
        for (let i = 2; i < e.length - 1; i += 2) {
          const etiquetas = Array.isArray(e[i]) ? (e[i] as unknown[]) : [e[i]];
          if (etiquetas.includes(v)) return ev(e[i + 1]);
        }
        return ev(e[e.length - 1]);
      }
      default: throw new Error(`filtro no soportado: ${String(e[0])}`);
    }
  };
  return filtro === undefined || filtro === null ? true : Boolean(ev(filtro));
}

/** Lo que MapLibre rechaza EN SILENCIO (la capa no llega a existir): una `match` sin pares,
 *  sin resto, con una etiqueta vacía o repetida. Se busca en todo `paint` y `filter`. */
function matchesInvalidas(e: unknown, out: string[] = []): string[] {
  if (!Array.isArray(e)) {
    if (e && typeof e === "object") for (const v of Object.values(e)) matchesInvalidas(v, out);
    return out;
  }
  if (e[0] === "match") {
    if (e.length < 5 || (e.length - 3) % 2 !== 0) out.push(`match mal formada: ${JSON.stringify(e).slice(0, 80)}`);
    const vistas = new Set<unknown>();
    for (let i = 2; i < e.length - 1; i += 2) {
      const etiquetas = Array.isArray(e[i]) ? (e[i] as unknown[]) : [e[i]];
      if (etiquetas.length === 0) out.push("match con una etiqueta vacía");
      for (const x of etiquetas) {
        if (vistas.has(x)) out.push(`etiqueta repetida: ${String(x)}`);
        vistas.add(x);
      }
    }
  }
  for (const x of e) matchesInvalidas(x, out);
  return out;
}

const cambiarTema = (oscuro: boolean) =>
  act(async () => {
    document.documentElement.classList.toggle("dark", oscuro);
    await Promise.resolve(); // el MutationObserver avisa en una microtarea
  });

describe("ElectionMap: capas nuevas y «sin dato»", () => {
  it("todas las capas nacen y son válidas aunque no haya ningún dato", async () => {
    render(<ElectionMap geom={geom("28", "08")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    const m = mapa();
    for (const id of [RELLENO, LINEA, SIN_DATO, HOVER, HALO, SELECCION]) expect(m.getLayer(id), id).toBeTruthy();
    expect(m.errores).toEqual([]);
    for (const c of m.capas) expect(matchesInvalidas([c.paint, c.filter]), c.id).toEqual([]);
    // Nada tiene color: relleno transparente, y todas con el borde discontinuo.
    expect(pinta(RELLENO, "fill-color")).toBe(NO_DATA);
    expect(pinta(SIN_DATO, "line-dasharray")).toEqual([2, 2]);
    for (const clave of ["28", "08"]) {
      expect(casa(capa(SIN_DATO).filter, { clave })).toBe(true);
      expect(casa(capa(LINEA).filter, { clave })).toBe(false);
    }
  });

  it("lo que tiene color lleva el borde continuo; lo demás, el discontinuo, y sigue a los datos", async () => {
    const { rerender } = render(
      <ElectionMap geom={geom("28", "08")} results={[]} mode={{ kind: "simulado" }} coloresOverride={colores([["28", "#123456"]])} />,
    );
    await asentar();
    const m = mapa();
    expect(casa(capa(LINEA).filter, { clave: "28" })).toBe(true);
    expect(casa(capa(SIN_DATO).filter, { clave: "28" })).toBe(false);
    expect(casa(capa(LINEA).filter, { clave: "08" })).toBe(false);
    expect(casa(capa(SIN_DATO).filter, { clave: "08" })).toBe(true);

    const creadas = m.capasCreadas;
    rerender(
      <ElectionMap
        geom={geom("28", "08")}
        results={[]}
        mode={{ kind: "simulado" }}
        coloresOverride={colores([["28", "#123456"], ["08", "#654321"]])}
      />,
    );
    await asentar();
    expect(casa(capa(SIN_DATO).filter, { clave: "08" })).toBe(false);
    expect(casa(capa(LINEA).filter, { clave: "08" })).toBe(true);
    expect(m.capasCreadas).toBe(creadas);
    for (const c of m.capas) expect(matchesInvalidas([c.paint, c.filter]), c.id).toEqual([]);
  });

  it("la consulta resaltada: lo que no cumple va en el gris de contexto y sin borde de «sin dato»", async () => {
    render(
      <ElectionMap
        geom={geom("28", "08")}
        results={[]}
        mode={{ kind: "simulado" }}
        coloresOverride={[{ clave: "28", color: "#ff0000" }]}
        resto="no-cumple"
      />,
    );
    await asentar();
    const color = pinta(RELLENO, "fill-color") as unknown[];
    expect(color[color.length - 1]).toBe(CLARO.fuera);
    expect(casa(capa(SIN_DATO).filter, { clave: "08" })).toBe(false);
    expect(casa(capa(LINEA).filter, { clave: "08" })).toBe(true);
  });

  it("con el mapa por puntos no se marca «sin dato»: el relleno no se ve", async () => {
    render(<ElectionMap geom={geom("28", "08")} results={[]} mode={{ kind: "simulado" }} soloPuntos />);
    await asentar();
    expect(casa(capa(SIN_DATO).filter, { clave: "08" })).toBe(false);
    expect(casa(capa(LINEA).filter, { clave: "08" })).toBe(true);
  });
});

describe("ElectionMap: selección y hover", () => {
  it("selección: contorno de 2,5 px sobre un halo de 4,5 px, los dos siguen a la selección", async () => {
    const { rerender } = render(
      <ElectionMap geom={geom("28", "08")} results={[]} mode={{ kind: "simulado" }} selectedCodigo="28" />,
    );
    await asentar();
    expect(pinta(SELECCION, "line-width")).toBe(2.5);
    expect(pinta(SELECCION, "line-color")).toBe(CLARO.seleccion);
    expect(pinta(HALO, "line-width")).toBe(4.5);
    expect(pinta(HALO, "line-color")).toBe(CLARO.bordeSobre);
    expect(pinta(HALO, "line-opacity")).toBe(CLARO.bordeSobreOpacidad);
    for (const id of [HALO, SELECCION]) {
      expect(casa(capa(id).filter, { clave: "28" }), id).toBe(true);
      expect(casa(capa(id).filter, { clave: "08" }), id).toBe(false);
    }
    rerender(<ElectionMap geom={geom("28", "08")} results={[]} mode={{ kind: "simulado" }} selectedCodigo="08" />);
    for (const id of [HALO, SELECCION]) {
      expect(casa(capa(id).filter, { clave: "08" }), id).toBe(true);
      expect(casa(capa(id).filter, { clave: "28" }), id).toBe(false);
    }
  });

  it("orden: bordes, «sin dato», hover, halo, selección y foco del teclado, de abajo arriba", async () => {
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    const orden = [RELLENO, LINEA, SIN_DATO, HOVER, HALO, SELECCION, "ambitos-foco"].map(posicion);
    expect(orden.every((p) => p >= 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
    // Las fronteras superiores (y los grupos) quedan por debajo del hover y la selección.
    expect(posicion("padres-line")).toBeGreaterThan(posicion(SIN_DATO));
    expect(posicion("padres-line")).toBeLessThan(posicion(HOVER));
  });

  it("hover: contorno de 1,5 px en --fg, visible solo con el feature-state", async () => {
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    expect(pinta(HOVER, "line-width")).toBe(1.5);
    expect(pinta(HOVER, "line-color")).toBe(CLARO.fg);
    expect(pinta(HOVER, "line-opacity")).toEqual(["case", ["boolean", ["feature-state", "hover"], false], 1, 0]);
  });
});

describe("ElectionMap: tema", () => {
  it("cambiar de tema repinta capas y tramas sin re-crear ninguna, y solo cuando cambia algo", async () => {
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    const m = mapa();
    const ids = m.capas.map((c) => c.id);
    const creadas = m.capasCreadas;
    expect(pinta(LINEA, "line-color")).toBe(CLARO.borde);
    expect(pinta(LINEA, "line-opacity")).toBe(CLARO.bordeOpacidad);
    expect(pinta(MUNDO_RELLENO, "fill-color")).toBe(CLARO.fuera);
    expect(tinta("trama-fuente-horizontal")).toEqual(rgb(CLARO.trama));
    expect(tinta("trama-fuente-puntos")).toEqual(rgb(CLARO.trama));

    await cambiarTema(true);
    expect(m.capasCreadas).toBe(creadas);
    expect(m.capas.map((c) => c.id)).toEqual(ids);
    expect(pinta(LINEA, "line-color")).toBe(OSCURO.borde);
    expect(pinta(LINEA, "line-opacity")).toBe(OSCURO.bordeOpacidad);
    expect(pinta(SIN_DATO, "line-color")).toBe(OSCURO.borde);
    expect(pinta(HOVER, "line-color")).toBe(OSCURO.fg);
    expect(pinta(HALO, "line-color")).toBe(OSCURO.bordeSobre);
    expect(pinta(SELECCION, "line-color")).toBe(OSCURO.seleccion);
    expect(pinta("padres-line", "line-color")).toBe(OSCURO.borde);
    expect(pinta(MUNDO_RELLENO, "fill-color")).toBe(OSCURO.fuera);
    expect(pinta(MUNDO_LINEA, "line-color")).toBe(OSCURO.borde);
    expect(pinta(MUNDO_ROTULO, "text-color")).toBe(OSCURO.fgMuted);
    expect(pinta(MUNDO_ROTULO, "text-halo-color")).toBe(OSCURO.halo);
    // Las tres tramas de fuente (puntos, rayas y cuadrícula), con `updateImage`.
    expect(m.imagenesRepintadas).toBe(3);
    expect(tinta("trama-fuente-horizontal")).toEqual(rgb(OSCURO.trama));
    expect(tinta("trama-fuente-cruz")).toEqual(rgb(OSCURO.trama));

    // Una clase ajena en <html>: nada cambia, nada se repinta.
    const pinturas = m.pinturas;
    await act(async () => {
      document.documentElement.classList.add("otra");
      await Promise.resolve();
    });
    expect(m.pinturas).toBe(pinturas);
    expect(m.imagenesRepintadas).toBe(3);

    await cambiarTema(false);
    expect(pinta(LINEA, "line-color")).toBe(CLARO.borde);
    expect(tinta("trama-fuente-horizontal")).toEqual(rgb(CLARO.trama));
    expect(m.capasCreadas).toBe(creadas);
    expect(m.errores).toEqual([]);
  });

  it("con el estilo ocupado espera a que cargue para repintar", async () => {
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    const m = mapa();
    m.estiloListo = false;
    await cambiarTema(true);
    expect(pinta(SIN_DATO, "line-color")).toBe(CLARO.borde);
    expect(pinta(SELECCION, "line-color")).toBe(CLARO.seleccion);
    m.estiloListo = true;
    act(() => m.emite("idle"));
    expect(pinta(SIN_DATO, "line-color")).toBe(OSCURO.borde);
    expect(pinta(SELECCION, "line-color")).toBe(OSCURO.seleccion);
    // La frontera de las unidades con relleno va con su color (`fill-color`): basta con que
    // la capa exista, como para el relleno; tras un `setStyle` no existe y `apply()` la repone.
    expect(pinta(LINEA, "line-color")).toBe(OSCURO.borde);
  });

  it("tras el estilo de reserva las capas y las tramas renacen con el tema vigente", async () => {
    document.documentElement.classList.add("dark");
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    const m = mapa();
    m.estiloListo = false;
    act(() => m.emite("error"));
    expect(m.getLayer(LINEA)).toBeUndefined();
    m.estiloListo = true;
    act(() => m.emite("styledata"));
    await asentar();
    expect(pinta(LINEA, "line-color")).toBe(OSCURO.borde);
    expect(pinta(SELECCION, "line-color")).toBe(OSCURO.seleccion);
    expect(pinta(MUNDO_RELLENO, "fill-color")).toBe(OSCURO.fuera);
    for (const id of IMAGENES_FUENTE) expect(tinta(id), id).toEqual(rgb(OSCURO.trama));
    expect(m.errores).toEqual([]);
  });
});

// ── Sin trama de reconstruido (retirada a petición del usuario); las de fuente siguen ──

describe("ElectionMap: sin trama de reconstruido", () => {
  /** Ni la capa ni la imagen de la diagonal, y ninguna imagen sin capa ni capa sin imagen. */
  const sinHuerfanas = () => {
    const m = mapa();
    expect(m.getLayer("ambitos-reconstruido")).toBeUndefined();
    expect(m.hasImage("trama-reconstruido")).toBe(false);
    expect([...m.imagenes.keys()].sort()).toEqual([...IMAGENES_FUENTE].sort());
    const patrones = m.capas.map((c) => c.paint?.["fill-pattern"]).filter((p) => p !== undefined);
    expect([...patrones].sort()).toEqual([...IMAGENES_FUENTE].sort());
    expect(m.errores).toEqual([]);
  };

  it("el mapa no tiene la capa ni la imagen de reconstruido; las tres tramas de fuente siguen, con su filtro", async () => {
    render(
      <ElectionMap
        geom={geom("28", "08", "13", "41")}
        results={[]}
        mode={{ kind: "simulado" }}
        tramas={[
          { id: "f2", patron: "puntos", codigos: ["08"] },
          { id: "f3", patron: "horizontal", codigos: ["13"] },
          { id: "f4", patron: "cruz", codigos: ["41"] },
        ]}
      />,
    );
    await asentar();
    sinHuerfanas();
    CAPAS_FUENTE.forEach((id, i) => expect(pinta(id, "fill-pattern")).toBe(IMAGENES_FUENTE[i]));
    expect(casa(capa("ambitos-fuente-puntos").filter, { clave: "08" })).toBe(true);
    expect(casa(capa("ambitos-fuente-puntos").filter, { clave: "28" })).toBe(false);
    expect(casa(capa("ambitos-fuente-horizontal").filter, { clave: "13" })).toBe(true);
    expect(casa(capa("ambitos-fuente-cruz").filter, { clave: "41" })).toBe(true);
    // Encima del color y debajo de los contornos.
    for (const id of CAPAS_FUENTE) {
      expect(posicion(id)).toBeGreaterThan(posicion(RELLENO));
      expect(posicion(id)).toBeLessThan(posicion(LINEA));
    }
  });

  it("tras el estilo de reserva, `apply()` repone las tramas de fuente y nada más", async () => {
    render(
      <ElectionMap
        geom={geom("28")}
        results={[]}
        mode={{ kind: "simulado" }}
        tramas={[{ id: "f2", patron: "puntos", codigos: ["28"] }]}
      />,
    );
    await asentar();
    const m = mapa();
    m.estiloListo = false;
    act(() => m.emite("error"));
    expect(m.imagenes.size).toBe(0);
    m.estiloListo = true;
    act(() => m.emite("styledata"));
    await asentar();
    sinHuerfanas();
    expect(casa(capa("ambitos-fuente-puntos").filter, { clave: "28" })).toBe(true);
  });
});

describe("ElectionMap: el mapa base sigue al tema", () => {
  /** Unas capas de Positron (teselas vectoriales: llevan `source-layer`), debajo de las propias. */
  const ponPositron = () =>
    mapa().capas.unshift(
      { id: "background", type: "background", paint: { "background-color": "rgb(242,243,240)" } },
      { id: "water", type: "fill", "source-layer": "water", paint: { "fill-color": "rgb(194, 200, 202)" } },
      { id: "label_city", type: "symbol", "source-layer": "place", paint: { "text-color": "#000", "text-halo-color": "#fff" } },
    );

  it("se tiñe en cuanto carga su estilo y vuelve a ser Positron en claro, sin re-crear capas", async () => {
    document.documentElement.classList.add("dark");
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    const m = mapa();
    ponPositron();
    const creadas = m.capasCreadas;
    // `style.load`: el estilo está listo y aún no han llegado las teselas.
    act(() => m.emite("style.load"));
    expect(pinta("background", "background-color")).toBe(OSCURO.fuera);
    expect(pinta("water", "fill-color")).toBe(OSCURO.fondo);
    expect(pinta("label_city", "text-color")).toBe(OSCURO.fgSubtle);
    expect(pinta("label_city", "text-halo-color")).toBe(OSCURO.surface0);
    // Las propias siguen con su propio tema.
    expect(pinta(MUNDO_RELLENO, "fill-color")).toBe(OSCURO.fuera);
    expect(pinta(SELECCION, "line-color")).toBe(OSCURO.seleccion);

    await cambiarTema(false);
    expect(pinta("background", "background-color")).toBe("rgb(242,243,240)");
    expect(pinta("water", "fill-color")).toBe("rgb(194, 200, 202)");
    expect(pinta("label_city", "text-color")).toBe("#000");
    expect(pinta("label_city", "text-halo-color")).toBe("#fff");
    expect(pinta(SELECCION, "line-color")).toBe(CLARO.seleccion);

    await cambiarTema(true);
    expect(pinta("water", "fill-color")).toBe(OSCURO.fondo);
    expect(m.capasCreadas).toBe(creadas);
    expect(m.errores).toEqual([]);
  });

  it("también tras `load`, y en claro no lo toca", async () => {
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    const m = mapa();
    ponPositron();
    const pinturas = m.pinturas;
    act(() => m.emite("load"));
    expect(m.pinturas).toBe(pinturas);
    expect(pinta("water", "fill-color")).toBe("rgb(194, 200, 202)");
  });

  it("con el estilo ocupado, el cambio de tema espera a que cargue", async () => {
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    const m = mapa();
    ponPositron();
    m.estiloListo = false;
    await cambiarTema(true);
    expect(pinta("water", "fill-color")).toBe("rgb(194, 200, 202)");
    m.estiloListo = true;
    act(() => m.emite("idle"));
    expect(pinta("water", "fill-color")).toBe(OSCURO.fondo);
  });

  it("el estilo de reserva nace con --map-fondo del tema y lo sigue al cambiar de tema", async () => {
    document.documentElement.classList.add("dark");
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    const m = mapa();
    m.estiloListo = false;
    act(() => m.emite("error"));
    expect(pinta(CAPA_FONDO_RESERVA, "background-color")).toBe(OSCURO.fondo);
    m.estiloListo = true;
    act(() => m.emite("styledata"));
    await asentar();
    await cambiarTema(false);
    expect(pinta(CAPA_FONDO_RESERVA, "background-color")).toBe(CLARO.fondo);
    expect(m.errores).toEqual([]);
  });
});

describe("ElectionMap: frontera por contraste con el relleno", () => {
  const PASTEL = "#ffffb3";
  const OSCURO_RELLENO = "#053e3c";
  const datos = colores([["28", PASTEL], ["08", OSCURO_RELLENO]]);
  const match = (codigos: string[], si: unknown, no: unknown) => ["match", ["get", "clave"], codigos, si, no];

  it("la capa de borde recibe la elección por unidad y la repinta al cambiar de tema", async () => {
    render(<ElectionMap geom={geom("28", "08")} results={[]} mode={{ kind: "simulado" }} coloresOverride={datos} />);
    await asentar();
    const m = mapa();
    const creadas = m.capasCreadas;
    // Claro: el relleno oscuro pide la frontera clara; el pastel, la normal (oscura).
    expect(pinta(LINEA, "line-color")).toEqual(match(["08"], CLARO.bordeInverso, CLARO.borde));
    expect(pinta(LINEA, "line-opacity")).toEqual(match(["08"], CLARO.bordeInversoOpacidad, CLARO.bordeOpacidad));
    expect(pinta(HOVER, "line-color")).toEqual(match(["08"], CLARO.bordeInverso, CLARO.fg));

    // Oscuro: al revés, el pastel pide la frontera oscura.
    await cambiarTema(true);
    expect(pinta(LINEA, "line-color")).toEqual(match(["28"], OSCURO.bordeInverso, OSCURO.borde));
    expect(pinta(LINEA, "line-opacity")).toEqual(match(["28"], OSCURO.bordeInversoOpacidad, OSCURO.bordeOpacidad));
    expect(pinta(HOVER, "line-color")).toEqual(match(["28"], OSCURO.bordeInverso, OSCURO.fg));
    expect(m.capasCreadas).toBe(creadas);
    for (const c of m.capas) expect(matchesInvalidas([c.paint, c.filter]), c.id).toEqual([]);
  });

  it("la frontera de «sin dato» no cambia: no hay relleno contra el que contrastar", async () => {
    document.documentElement.classList.add("dark");
    render(<ElectionMap geom={geom("28", "08")} results={[]} mode={{ kind: "simulado" }} coloresOverride={colores([["28", PASTEL]])} />);
    await asentar();
    expect(pinta(SIN_DATO, "line-color")).toBe(OSCURO.borde);
    expect(pinta(LINEA, "line-color")).toEqual(match(["28"], OSCURO.bordeInverso, OSCURO.borde));
  });

  it("también con los colores de una lente calculada (consulta, gobierno, gradiente…)", async () => {
    document.documentElement.classList.add("dark");
    render(
      <ElectionMap
        geom={geom("28", "08")}
        results={[]}
        mode={{ kind: "simulado" }}
        coloresOverride={[{ clave: "28", color: PASTEL }, { clave: "08", color: OSCURO_RELLENO }]}
      />,
    );
    await asentar();
    expect(pinta(LINEA, "line-color")).toEqual(match(["28"], OSCURO.bordeInverso, OSCURO.borde));
  });

  it("mapa político: la frontera va a 0,9 y, con la paleta oscura, en oscuro es la normal", async () => {
    // En oscuro el político pinta con su paleta oscura (`paletaPolitica.ts`): la frontera
    // clara del tema se lee sobre todos sus rellenos y la frontera por contraste no tiene
    // nada que invertir (antes, con los pasteles claros, los invertía todos).
    document.documentElement.classList.add("dark");
    render(<ElectionMap geom={geom("28", "08")} results={[]} mode={{ kind: "politico" }} />);
    await asentar();
    expect(pinta(LINEA, "line-color")).toBe(OSCURO.borde);
    expect(pinta(LINEA, "line-opacity")).toBe(0.9);
    for (const c of mapa().capas) expect(matchesInvalidas([c.paint, c.filter]), c.id).toEqual([]);
  });

  it("mapa político a nivel país: colores de atlas, y al cambiar de tema su variante oscura sin re-crear capas", async () => {
    render(<ElectionMap geom={geom("ESP", "FRA")} results={[]} mode={{ kind: "politico" }} />);
    await asentar();
    const m = mapa();
    const creadas = m.capasCreadas;
    const relleno = () => JSON.stringify(pinta(RELLENO, "fill-color"));
    for (const a3 of ["ESP", "FRA"]) expect(relleno()).toContain(COLORES_PAIS[a3]);
    expect(pinta(LINEA, "line-color")).toBe(CLARO.borde);

    await cambiarTema(true);
    for (const a3 of ["ESP", "FRA"]) {
      expect(relleno()).toContain(colorEnTema(COLORES_PAIS[a3], "oscuro"));
      expect(relleno()).not.toContain(COLORES_PAIS[a3]);
    }
    expect(pinta(LINEA, "line-color")).toBe(OSCURO.borde);
    expect(m.capasCreadas).toBe(creadas);

    await cambiarTema(false);
    for (const a3 of ["ESP", "FRA"]) expect(relleno()).toContain(COLORES_PAIS[a3]);
    expect(m.capasCreadas).toBe(creadas);
    // Las dependencias ya no llevan capa propia de borde discontinuo.
    expect(m.getLayer("ambitos-dependencia")).toBeUndefined();
    expect(m.errores).toEqual([]);
  });

  it("las fronteras del nivel superior toman la polaridad que pide la mayoría de los rellenos", async () => {
    document.documentElement.classList.add("dark");
    const { rerender } = render(
      <ElectionMap
        geom={geom("28", "08", "45")}
        results={[]}
        mode={{ kind: "simulado" }}
        coloresOverride={colores([["28", PASTEL], ["08", PASTEL], ["45", OSCURO_RELLENO]])}
      />,
    );
    await asentar();
    expect(pinta("padres-line", "line-color")).toBe(OSCURO.bordeInverso);
    rerender(
      <ElectionMap
        geom={geom("28", "08", "45")}
        results={[]}
        mode={{ kind: "simulado" }}
        coloresOverride={colores([["28", PASTEL], ["08", OSCURO_RELLENO], ["45", OSCURO_RELLENO]])}
      />,
    );
    await asentar();
    expect(pinta("padres-line", "line-color")).toBe(OSCURO.borde);
  });

  it("sin ningún relleno que lo pida, valores planos (nunca una match sin pares)", async () => {
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} coloresOverride={colores([["28", PASTEL]])} />);
    await asentar();
    expect(pinta(LINEA, "line-color")).toBe(CLARO.borde);
    expect(pinta(LINEA, "line-opacity")).toBe(CLARO.bordeOpacidad);
    expect(pinta(HOVER, "line-color")).toBe(CLARO.fg);
  });

  it("con el mapa por puntos el relleno no se ve: la frontera normal para todas", async () => {
    document.documentElement.classList.add("dark");
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} coloresOverride={colores([["28", PASTEL]])} soloPuntos />);
    await asentar();
    expect(pinta(LINEA, "line-color")).toBe(OSCURO.borde);
  });
});

// ── Lo heredado de la lente Gobierno (§4.2.4): tinte + contorno discontinuo, sin puntos ──

describe("ElectionMap: lo heredado (lente Gobierno)", () => {
  const HEREDADO = "ambitos-heredado-line";
  const PUNTOS = "ambitos-fuente-puntos";
  const marca = (bordes: Array<[string, string]>) => ({
    tipo: "heredado" as const,
    codigos: bordes.map(([c]) => c),
    bordes: bordes.map(([clave, color]) => ({ clave, color })),
  });
  /** Valor de una expresión de pintura (`get`, `match`) para unas propiedades. */
  const valor = (e: unknown, props: Record<string, unknown>): unknown => {
    if (!Array.isArray(e)) return e;
    if (e[0] === "get") return props[e[1] as string] ?? null;
    if (e[0] !== "match") throw new Error(`expresión no soportada: ${String(e[0])}`);
    const v = valor(e[1], props);
    for (let i = 2; i < e.length - 1; i += 2) {
      const etiquetas = Array.isArray(e[i]) ? (e[i] as unknown[]) : [e[i]];
      if (etiquetas.includes(v)) return e[i + 1];
    }
    return e[e.length - 1];
  };
  const todasValidas = () => {
    expect(mapa().errores).toEqual([]);
    for (const c of mapa().capas) expect(matchesInvalidas([c.paint, c.filter]), c.id).toEqual([]);
  };

  it("sin heredados la capa existe, es válida y no pinta nada", async () => {
    render(<ElectionMap geom={geom("28", "08")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    expect(capa(HEREDADO)).toBeTruthy();
    expect(pinta(HEREDADO, "line-dasharray")).toEqual([4, 2]);
    expect(pinta(HEREDADO, "line-color")).toBe(CLARO.borde);
    for (const clave of ["28", "08"]) expect(casa(capa(HEREDADO).filter, { clave })).toBe(false);
    todasValidas();

    // La marca vacía de la lente (sin ninguna unidad heredada) es lo mismo.
    cleanup();
    h.mapas.length = 0;
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} tramas={[marca([])]} />);
    await asentar();
    expect(pinta(HEREDADO, "line-color")).toBe(CLARO.borde);
    expect(casa(capa(HEREDADO).filter, { clave: "28" })).toBe(false);
    todasValidas();
  });

  it("con heredados: contorno discontinuo 4-2 del color de su gobierno oscurecido, solo en ellos, y sin trama de puntos", async () => {
    render(
      <ElectionMap
        geom={geom("28", "08", "13")}
        results={[]}
        mode={{ kind: "simulado" }}
        coloresOverride={[
          { clave: "28", color: "#74baed" },
          { clave: "08", color: "#fb5861" },
          { clave: "13", color: "#1f8fe2" },
        ]}
        tramas={[marca([["28", "#104871"], ["08", "#72030a"]])]}
      />,
    );
    await asentar();
    expect(pinta(HEREDADO, "line-dasharray")).toEqual([4, 2]);
    const color = pinta(HEREDADO, "line-color");
    expect(valor(color, { clave: "28" })).toBe("#104871");
    expect(valor(color, { clave: "08" })).toBe("#72030a");
    expect(casa(capa(HEREDADO).filter, { clave: "28" })).toBe(true);
    expect(casa(capa(HEREDADO).filter, { clave: "08" })).toBe(true);
    expect(casa(capa(HEREDADO).filter, { clave: "13" })).toBe(false);
    // «Puntos» queda libre para la 2.ª fuente: lo heredado no entra en ninguna trama.
    for (const clave of ["28", "08", "13"]) {
      for (const p of ["puntos", "horizontal", "cruz"]) {
        expect(casa(capa(`ambitos-fuente-${p}`).filter, { clave }), `${p} ${clave}`).toBe(false);
      }
    }
    // Encima de las dos fronteras y debajo del hover y la selección.
    expect(posicion(HEREDADO)).toBeGreaterThan(posicion(SIN_DATO));
    expect(posicion(HEREDADO)).toBeGreaterThan(posicion(LINEA));
    expect(posicion(HEREDADO)).toBeLessThan(posicion(HOVER));
    expect(posicion(HEREDADO)).toBeLessThan(posicion(SELECCION));
    todasValidas();
  });

  it("sigue a los datos sin re-crear la capa", async () => {
    const props = { geom: geom("28", "08"), results: [], mode: { kind: "simulado" } as const };
    const { rerender } = render(<ElectionMap {...props} tramas={[marca([["28", "#104871"]])]} />);
    await asentar();
    const m = mapa();
    const creadas = m.capasCreadas;
    rerender(<ElectionMap {...props} tramas={[marca([["08", "#72030a"]])]} />);
    await asentar();
    expect(casa(capa(HEREDADO).filter, { clave: "28" })).toBe(false);
    expect(casa(capa(HEREDADO).filter, { clave: "08" })).toBe(true);
    expect(valor(pinta(HEREDADO, "line-color"), { clave: "08" })).toBe("#72030a");
    // Fuera de la lente (las tramas de fuente, o ninguna): nada heredado.
    rerender(<ElectionMap {...props} tramas={[{ id: "f2", patron: "puntos", codigos: ["28"] }]} />);
    await asentar();
    expect(casa(capa(HEREDADO).filter, { clave: "08" })).toBe(false);
    expect(pinta(HEREDADO, "line-color")).toBe(CLARO.borde);
    expect(casa(capa(PUNTOS).filter, { clave: "28" })).toBe(true);
    expect(m.capasCreadas).toBe(creadas);
    todasValidas();
  });

  it("se repinta al cambiar de tema sin re-crear nada; el color de cada gobierno no cambia", async () => {
    render(<ElectionMap geom={geom("28", "08")} results={[]} mode={{ kind: "simulado" }} tramas={[marca([["28", "#104871"]])]} />);
    await asentar();
    const m = mapa();
    const creadas = m.capasCreadas;
    expect(valor(pinta(HEREDADO, "line-color"), { clave: "08" })).toBe(CLARO.borde);
    await cambiarTema(true);
    expect(valor(pinta(HEREDADO, "line-color"), { clave: "08" })).toBe(OSCURO.borde);
    expect(valor(pinta(HEREDADO, "line-color"), { clave: "28" })).toBe("#104871");
    expect(m.capasCreadas).toBe(creadas);
    await cambiarTema(false);
    expect(valor(pinta(HEREDADO, "line-color"), { clave: "08" })).toBe(CLARO.borde);
    todasValidas();
  });

  it("tras el estilo de reserva renace con lo heredado vigente y el tema", async () => {
    document.documentElement.classList.add("dark");
    render(<ElectionMap geom={geom("28", "08")} results={[]} mode={{ kind: "simulado" }} tramas={[marca([["28", "#104871"]])]} />);
    await asentar();
    const m = mapa();
    m.estiloListo = false;
    act(() => m.emite("error"));
    expect(m.getLayer(HEREDADO)).toBeUndefined();
    m.estiloListo = true;
    act(() => m.emite("styledata"));
    await asentar();
    expect(casa(capa(HEREDADO).filter, { clave: "28" })).toBe(true);
    expect(valor(pinta(HEREDADO, "line-color"), { clave: "28" })).toBe("#104871");
    expect(valor(pinta(HEREDADO, "line-color"), { clave: "08" })).toBe(OSCURO.borde);
    todasValidas();
  });
});

// ── Teclado entre ubicaciones: el modo «Ubicaciones» (§9.3, punto 2) ──────────────────

describe("ElectionMap: modo «Ubicaciones» con el teclado", () => {
  const FOCO = "ambitos-foco";
  /** Rejilla 3 × 3 de casillas de 1°, código «columna fila» (00 abajo a la izquierda). */
  const rejilla = (): GeoFeatureCollection =>
    ({
      type: "FeatureCollection",
      features: ["0", "1", "2"].flatMap((c) =>
        ["0", "1", "2"].map((f) => {
          const [x, y] = [Number(c), Number(f)];
          return {
            type: "Feature",
            properties: { clave: `${c}${f}`, nombre: `Casilla ${c}${f}` },
            geometry: { type: "Polygon", coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]] },
          };
        }),
      ),
    }) as unknown as GeoFeatureCollection;
  const lienzo = () => mapa().lienzo;
  /** Pulsa una tecla en el lienzo; `true` si nadie la frenó (sigue al navegador o a MapLibre). */
  const pulsa = (key: string, extra: Partial<KeyboardEventInit> = {}) => fireEvent.keyDown(lienzo(), { key, ...extra });
  const anuncio = () => useCanalUbicaciones.getState().anuncio;
  const enfocada = (codigo: string) => mapa().getFeatureState({ source: "ambitos", id: codigo }).foco === true;
  const pintadas = () =>
    [...mapa().estadosFeature.entries()].filter(([, e]) => e.foco === true).map(([k]) => k.replace("ambitos:", ""));

  async function montar(props: Partial<ComponentProps<typeof ElectionMap>> = {}) {
    const r = render(<ElectionMap geom={rejilla()} results={[]} mode={{ kind: "simulado" }} {...props} />);
    await asentar();
    return r;
  }

  it("la capa de foco: 2 px, discontinua 3-2, en --map-foco, por feature-state y con el tema", async () => {
    await montar();
    const m = mapa();
    expect(pinta(FOCO, "line-width")).toBe(2);
    expect(pinta(FOCO, "line-dasharray")).toEqual([3, 2]);
    expect(pinta(FOCO, "line-color")).toBe(CLARO.foco);
    expect(pinta(FOCO, "line-opacity")).toEqual(["case", ["boolean", ["feature-state", "foco"], false], 1, 0]);
    // Distinta de la seleccionada por la forma: discontinua y sin halo. (En claro `--focus` y
    // `--accent` son el mismo azul, así que el color no basta para distinguirlas.)
    expect(pinta(SELECCION, "line-dasharray")).toBeUndefined();
    expect(capa(HALO)).toBeTruthy();
    expect(OSCURO.foco).not.toBe(OSCURO.seleccion);
    const creadas = m.capasCreadas;
    await cambiarTema(true);
    expect(pinta(FOCO, "line-color")).toBe(OSCURO.foco);
    expect(m.capasCreadas).toBe(creadas);
    expect(m.errores).toEqual([]);
  });

  it("en Desplazar las flechas son de MapLibre; Enter entra, lo anuncia y pinta la más cercana al centro", async () => {
    await montar();
    expect(pulsa("ArrowRight")).toBe(true);
    expect(anuncio()).toBeNull();

    expect(pulsa("Enter")).toBe(false);
    // El centro de la cámara es (0, 0): la casilla 00. Sin Tabla, el orden es el de la geometría.
    expect(anuncio()).toMatchObject({ tipo: "ubicacion", codigo: "00", nombre: "Casilla 00", indice: 1, total: 9, entrada: true });
    expect(pintadas()).toEqual(["00"]);

    // Las flechas ya no llegan a MapLibre: saltan a la vecina.
    expect(pulsa("ArrowRight")).toBe(false);
    expect(anuncio()).toMatchObject({ codigo: "10", indice: 4, entrada: false });
    pulsa("ArrowUp");
    expect(anuncio()).toMatchObject({ codigo: "11" });
    expect(pintadas()).toEqual(["11"]);
    expect(enfocada("10")).toBe(false);

    // Contra el borde no se mueve y lo dice.
    pulsa("ArrowUp");
    pulsa("ArrowUp");
    expect(anuncio()).toMatchObject({ tipo: "sinVecina" });
    expect(pintadas()).toEqual(["12"]);

    // Con Mayús siguen siendo de MapLibre (girar e inclinar).
    expect(pulsa("ArrowLeft", { shiftKey: true })).toBe(true);

    // Esc vuelve a Desplazar: sin contorno y las flechas, otra vez de MapLibre.
    expect(pulsa("Escape")).toBe(false);
    expect(anuncio()).toMatchObject({ tipo: "salir" });
    expect(pintadas()).toEqual([]);
    expect(pulsa("ArrowRight")).toBe(true);

    // U también entra, y vuelve a donde estaba (sigue a la vista).
    expect(pulsa("u")).toBe(false);
    expect(anuncio()).toMatchObject({ codigo: "12", entrada: true });
  });

  it("entra por la seleccionada si se ve", async () => {
    await montar({ selectedCodigo: "21" });
    pulsa("Enter");
    expect(anuncio()).toMatchObject({ codigo: "21" });
  });

  it("Tab sigue el orden de la Tabla y en la última deja salir el foco del mapa", async () => {
    await montar();
    // La Tabla abierta, ordenada: la casilla 00 queda la última.
    publicarOrdenTabla(["01", "02", "10", "11", "12", "20", "21", "22", "00"]);
    pulsa("Enter");
    expect(anuncio()).toMatchObject({ codigo: "00", indice: 9, total: 9 });
    const antes = anuncio();
    // Tab en la última: no se frena, el navegador lleva el foco fuera del mapa.
    expect(pulsa("Tab")).toBe(true);
    expect(anuncio()).toBe(antes);
    // Mayús+Tab vuelve hacia atrás en el orden.
    expect(pulsa("Tab", { shiftKey: true })).toBe(false);
    expect(anuncio()).toMatchObject({ codigo: "22", indice: 8 });
    // Sin Tabla, el de las filas del mapa.
    publicarOrdenTabla(null);
    expect(pulsa("Tab")).toBe(true);
    expect(pulsa("Tab", { shiftKey: true })).toBe(false);
    expect(anuncio()).toMatchObject({ codigo: "21", indice: 8 });
  });

  it("Enter selecciona, Espacio alterna en el grupo activo y Mayús+F10 / Menú abren el menú", async () => {
    const onClickFeature = vi.fn();
    const onGroupToggle = vi.fn();
    const onContextMenuFeature = vi.fn();
    await montar({ onClickFeature, onGroupToggle, onContextMenuFeature });
    pulsa("Enter");
    pulsa("ArrowRight");

    expect(pulsa("Enter")).toBe(false);
    expect(onClickFeature).toHaveBeenCalledWith("10");
    expect(anuncio()).toMatchObject({ tipo: "seleccion", codigo: "10", nombre: "Casilla 10" });

    expect(pulsa(" ")).toBe(false);
    expect(onGroupToggle).toHaveBeenCalledWith("10");
    expect(anuncio()).toMatchObject({ tipo: "grupo", codigo: "10" });

    // El menú se abre sobre la ubicación: en su punto, en coordenadas del contenedor.
    expect(pulsa("F10", { shiftKey: true })).toBe(false);
    expect(onContextMenuFeature).toHaveBeenCalledTimes(1);
    const [codigo, punto, props] = onContextMenuFeature.mock.calls[0];
    expect(codigo).toBe("10");
    expect(punto.x).toBeGreaterThan(500);
    expect(punto.x).toBeLessThan(600);
    expect(props).toMatchObject({ clave: "10" });
    pulsa("ContextMenu");
    expect(onContextMenuFeature).toHaveBeenCalledTimes(2);

    // El `contextmenu` que el navegador lanza después no llega a MapLibre; el del ratón, sí.
    expect(fireEvent.contextMenu(lienzo())).toBe(false);
    fireEvent.mouseDown(lienzo(), { button: 2 });
    expect(fireEvent.contextMenu(lienzo(), { button: 2 })).toBe(true);
  });

  it("si la enfocada se sale de la vista, la cámara la sigue (easeTo, o jumpTo con movimiento reducido)", async () => {
    await montar();
    pulsa("Enter"); // 00, a la vista
    expect(mapa().camara).toEqual([]);
    // Se desplaza la cámara lejos y se salta: la casilla nueva queda fuera.
    mapa().centro = { lng: -6, lat: 0 };
    pulsa("ArrowRight");
    expect(anuncio()).toMatchObject({ codigo: "10" });
    expect(mapa().camara).toHaveLength(1);
    expect(mapa().camara[0].como).toBe("easeTo");
    expect(mapa().camara[0].center[0]).toBeGreaterThan(1);
    expect(mapa().camara[0].center[0]).toBeLessThan(2);

    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), media: q })) as never;
    try {
      mapa().centro = { lng: -6, lat: 0 };
      pulsa("ArrowRight");
      expect(anuncio()).toMatchObject({ codigo: "20" });
      expect(mapa().camara[1].como).toBe("jumpTo");
    } finally {
      window.matchMedia = original;
    }
  });

  it("fuera del lienzo no se pinta el foco; al volver se pinta y se dice dónde está", async () => {
    await montar();
    act(() => lienzo().focus());
    pulsa("Enter");
    pulsa("ArrowUp");
    expect(pintadas()).toEqual(["01"]);
    act(() => lienzo().blur());
    expect(pintadas()).toEqual([]);
    act(() => lienzo().focus());
    expect(pintadas()).toEqual(["01"]);
    expect(anuncio()).toMatchObject({ codigo: "01", entrada: true });
  });

  it("el espejo no se maneja con el teclado, y el mapa por puntos no tiene áreas que recorrer", async () => {
    await montar({ principal: false, interactivo: false });
    expect(pulsa("Enter")).toBe(true);
    expect(anuncio()).toBeNull();
    cleanup();
    h.mapas.length = 0;

    await montar({ soloPuntos: true });
    pulsa("Enter");
    expect(anuncio()).toMatchObject({ tipo: "noDisponible" });
    expect(pintadas()).toEqual([]);
  });

  it("sin ubicaciones pintadas no entra", async () => {
    render(<ElectionMap geom={{ type: "FeatureCollection", features: [] } as unknown as GeoFeatureCollection} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    pulsa("Enter");
    expect(anuncio()).toMatchObject({ tipo: "sinUbicaciones" });
    expect(pulsa("ArrowRight")).toBe(true);
  });
});

describe("ElectionMap: táctil (§8)", () => {
  it("sin rotación ni inclinación con dos dedos; la pulsación larga escucha los toques", async () => {
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "simulado" }} />);
    await asentar();
    const m = h.mapas.at(-1)!;
    expect(m.touchZoomRotate.rotacionApagada).toBe(true);
    expect(m.cuenta("touchstart", "ambitos-fill")).toBe(1);
    expect(m.cuenta("touchend")).toBe(1);
  });
});

describe("encuadre de un mapa sin lindes", () => {
  const MUNDO_ENCUADRE: [[number, number], [number, number]] = [[-170, -58], [180, 78]];

  it("sin features mira a donde le digan, no al encuadre inicial de España", () => {
    const fit = vi.spyOn(h.MapaFalso.prototype, "fitBounds");
    render(<ElectionMap geom={geom()} results={[]} mode={{ kind: "politico" }} fitKey="x" encuadreVacio={MUNDO_ENCUADRE} />);
    expect(fit).toHaveBeenCalledWith(MUNDO_ENCUADRE, expect.anything());
    fit.mockRestore();
  });

  it("con features manda la geometría, y sin encuadre pedido no se mueve", () => {
    const fit = vi.spyOn(h.MapaFalso.prototype, "fitBounds");
    const { unmount } = render(<ElectionMap geom={geom()} results={[]} mode={{ kind: "politico" }} fitKey="x" />);
    expect(fit).not.toHaveBeenCalled();
    unmount();
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "politico" }} fitKey="y" encuadreVacio={MUNDO_ENCUADRE} />);
    expect(fit).toHaveBeenCalledTimes(1);
    expect((fit.mock.calls[0] as unknown[])[0]).not.toEqual(MUNDO_ENCUADRE);
    fit.mockRestore();
  });
});

describe("un solo encuadre, el mismo siempre (fase 3, C11, ronda 1)", () => {
  // El observador de tamaño del contenedor, a mano: jsdom no maqueta.
  let redimensionar: () => void = () => {};
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          redimensionar = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
  });
  const conMedida = () => {
    const el = document.querySelector('[data-mapa="principal"]') as HTMLElement;
    Object.defineProperty(el, "clientWidth", { value: 1200, configurable: true });
    Object.defineProperty(el, "clientHeight", { value: 800, configurable: true });
  };
  const caja = [[0, 0], [1, 1]];

  it("nace con la caja de lo que pinta y el primer encuadre es ese mismo, sin animar", () => {
    const fit = vi.spyOn(h.MapaFalso.prototype, "fitBounds");
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "politico" }} fitKey="a" />);
    expect(mapa().opciones?.bounds).toEqual(caja);
    expect(fit).toHaveBeenCalledTimes(1);
    expect(fit.mock.calls[0]).toEqual([caja, { padding: 40, duration: 0 }]);
    fit.mockRestore();
  });

  it("si el contenedor cambia de tamaño antes de que nadie mueva el mapa, se vuelve a encuadrar igual", () => {
    const fit = vi.spyOn(h.MapaFalso.prototype, "fitBounds");
    render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "politico" }} fitKey="a" />);
    conMedida();
    act(() => redimensionar());
    expect(fit).toHaveBeenCalledTimes(2);
    expect(fit.mock.calls[1]).toEqual([caja, { padding: 40, duration: 0 }]);
    // Un movimiento del programa (sin evento del usuario) no lo suelta…
    act(() => mapa().emite("zoomstart", {}));
    act(() => redimensionar());
    expect(fit).toHaveBeenCalledTimes(3);
    // …uno del usuario sí: desde entonces la cámara es suya.
    act(() => mapa().emite("dragstart", { originalEvent: new MouseEvent("mousedown") }));
    act(() => redimensionar());
    expect(fit).toHaveBeenCalledTimes(3);
    fit.mockRestore();
  });

  it("navegar sí anima, y el encuadre nuevo pasa a ser el vigente", () => {
    const fit = vi.spyOn(h.MapaFalso.prototype, "fitBounds");
    const { rerender } = render(<ElectionMap geom={geom("28")} results={[]} mode={{ kind: "politico" }} fitKey="a" />);
    act(() => mapa().emite("zoomstart", { originalEvent: new WheelEvent("wheel") }));
    rerender(<ElectionMap geom={geom("09")} results={[]} mode={{ kind: "politico" }} fitKey="b" />);
    expect(fit).toHaveBeenCalledTimes(2);
    expect(fit.mock.calls[1]).toEqual([caja, { padding: 40, duration: 800 }]);
    conMedida();
    act(() => redimensionar());
    expect(fit).toHaveBeenCalledTimes(3);
    expect(fit.mock.calls[2]).toEqual([caja, { padding: 40, duration: 0 }]);
    fit.mockRestore();
  });
});
