"use client";

// Mapa de /admin/territorios: la entidad abierta, su padre (solo contorno), sus
// hermanos y sus hijos en la fuente y fecha elegidas. Un clic abre otra entidad o,
// en modo «elegir», devuelve el destino a quien lo pidió (mover, transferir).
// MapLibre a pelo y autocontenido: el mapa principal (`ElectionMap`) arrastra todo
// el pipeline de datos y aquí solo hacen falta polígonos con un rol.

import maplibregl, { type Map, type GeoJSONSource, type MapLayerMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { STYLE_URL, estiloReserva } from "@/lib/map/estilo";
import { ATRIBUCIONES_MAPA } from "@/lib/map/atribucion";
import { useTokensMapa, type TokensMapa } from "@/lib/map/tokensMapa";
import { useT } from "@/lib/i18n/navegacion";
import { API, getJSON } from "./datos";
import { useTerritorios } from "./contexto";

type FC = GeoJSON.FeatureCollection<GeoJSON.Geometry, { id: number; nombre: string; rol: string; otra_fuente: boolean }>;

const VACIO: FC = { type: "FeatureCollection", features: [] };
const FUENTE = "territorio";
const RELLENO = "territorio-relleno";
const LINEA = "territorio-linea";
const PADRE = "territorio-padre";

// Colores por rol, de los tokens del tema: MapLibre no lee variables CSS, así que los
// resuelve `useTokensMapa` y se repintan al cambiar de tema. La entidad es la selección,
// los hijos el aguamarina de la paleta categórica, los hermanos texto tenue y el padre
// la frontera del mapa. La leyenda de abajo usa las mismas variables (`COLOR_CSS`).
const colores = (tk: TokensMapa) => ({ sel: tk.seleccion, hijo: tk.cat[2], hermano: tk.fgSubtle, padre: tk.borde });
const COLOR_CSS = { sel: "var(--map-seleccion)", hijo: "var(--cat-3)", hermano: "var(--fg-subtle)" };
const colorPorRol = (tk: TokensMapa) => {
  const c = colores(tk);
  return ["match", ["get", "rol"], "sel", c.sel, "hijo", c.hijo, c.hermano];
};

function caja(fc: FC, roles: string[]): [number, number, number, number] | null {
  let b: [number, number, number, number] | null = null;
  const visitar = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === "number") {
      const [x, y] = c as number[];
      b = b ? [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)] : [x, y, x, y];
    } else if (Array.isArray(c)) c.forEach(visitar);
  };
  for (const f of fc.features) {
    if (roles.includes(f.properties.rol) && f.geometry && "coordinates" in f.geometry) visitar(f.geometry.coordinates);
  }
  return b;
}

export default function MapaTerritorio() {
  const t = useT();
  const { sel, fuente, eleccion } = useTerritorios();
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<Map | null>(null);
  const [listo, setListo] = useState(false);
  const [sinWebGL, setSinWebGL] = useState(false);
  const [hover, setHover] = useState<{ nombre: string; otraFuente: boolean } | null>(null);
  const ultimoEncuadre = useRef<string | null>(null);
  const tokens = useTokensMapa();
  const tokensRef = useRef(tokens);
  // Los manejadores de MapLibre se registran una vez: leen el estado vigente de refs.
  const eleccionRef = useRef(eleccion);
  const seleccionarRef = useRef(sel.seleccionar);
  useEffect(() => {
    eleccionRef.current = eleccion;
    seleccionarRef.current = sel.seleccionar;
  });

  const { data, isFetching } = useQuery({
    queryKey: ["territorios", "mapa", sel.entidad, fuente, sel.fecha],
    queryFn: () => getJSON<FC>(`${API}/entidades/${sel.entidad}/mapa?fuente=${encodeURIComponent(fuente!)}&fecha=${sel.fecha}`),
    enabled: sel.entidad != null && !!fuente,
  });

  useEffect(() => {
    if (!contenedor.current || mapa.current) return;
    let m: Map;
    try {
      m = new maplibregl.Map({
        container: contenedor.current,
        style: STYLE_URL,
        center: [0, 30],
        zoom: 1.2,
        attributionControl: { compact: true, customAttribution: [...ATRIBUCIONES_MAPA] },
      });
    } catch {
      // Camino de error puntual al montar (sin WebGL).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSinWebGL(true);
      return;
    }
    mapa.current = m;
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    // La columna del mapa se dimensiona después del montaje (rejilla, import dinámico):
    // MapLibre solo escucha la ventana, así que se le avisa de cada cambio del contenedor.
    const observador = new ResizeObserver(() => m.resize());
    observador.observe(contenedor.current);

    const montarCapas = () => {
      if (m.getSource(FUENTE)) return;
      const tk = tokensRef.current;
      m.addSource(FUENTE, { type: "geojson", data: VACIO, promoteId: "id" });
      m.addLayer({
        id: RELLENO,
        type: "fill",
        source: FUENTE,
        filter: ["!=", ["get", "rol"], "padre"],
        paint: {
          "fill-color": colorPorRol(tk) as never,
          "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.5,
            ["match", ["get", "rol"], "sel", 0.3, "hijo", 0.22, 0.12]],
        },
      });
      m.addLayer({
        id: LINEA,
        type: "line",
        source: FUENTE,
        filter: ["!=", ["get", "rol"], "padre"],
        paint: {
          "line-color": colorPorRol(tk) as never,
          "line-width": ["match", ["get", "rol"], "sel", 2.5, 1],
        },
      });
      m.addLayer({
        id: PADRE,
        type: "line",
        source: FUENTE,
        filter: ["==", ["get", "rol"], "padre"],
        paint: { "line-color": colores(tk).padre, "line-width": 1.5, "line-dasharray": [3, 2] },
      });
      setListo(true);
    };
    let base = false;
    let fallback = false;
    m.on("load", () => {
      base = true;
      montarCapas();
    });
    m.on("error", () => {
      if (base || fallback || m.isStyleLoaded()) return;
      fallback = true;
      m.setStyle(estiloReserva(tokensRef.current.fondo));
      m.once("styledata", montarCapas);
    });

    let hoverId: number | null = null;
    m.on("mousemove", RELLENO, (e: MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      if (hoverId != null) m.setFeatureState({ source: FUENTE, id: hoverId }, { hover: false });
      hoverId = f.id as number;
      m.setFeatureState({ source: FUENTE, id: hoverId }, { hover: true });
      m.getCanvas().style.cursor = eleccionRef.current ? "crosshair" : "pointer";
      setHover({ nombre: String(f.properties?.nombre), otraFuente: Boolean(f.properties?.otra_fuente) });
    });
    m.on("mouseleave", RELLENO, () => {
      if (hoverId != null) m.setFeatureState({ source: FUENTE, id: hoverId }, { hover: false });
      hoverId = null;
      m.getCanvas().style.cursor = "";
      setHover(null);
    });
    m.on("click", RELLENO, (e: MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      const id = Number(f.properties?.id);
      const nombre = String(f.properties?.nombre ?? id);
      if (eleccionRef.current) eleccionRef.current.elegir(id, nombre);
      else seleccionarRef.current(id);
    });

    return () => {
      observador.disconnect();
      m.remove();
      mapa.current = null;
    };
  }, []);

  // Tema nuevo: se repintan las tres capas, sin re-crearlas. Solo con las capas puestas
  // (`listo`) y el estilo cargado: nunca a mitad del `setStyle` de reserva. Si está
  // ocupado (teselas en vuelo) se espera a que `styledata`/`idle` lo den por cargado.
  useEffect(() => {
    tokensRef.current = tokens;
    const m = mapa.current;
    if (!m || !listo) return;
    const aplicar = () => {
      const pon = (capa: string, prop: string, valor: unknown) => {
        if (m.getLayer(capa)) m.setPaintProperty(capa, prop, valor as never);
      };
      pon(RELLENO, "fill-color", colorPorRol(tokens));
      pon(LINEA, "line-color", colorPorRol(tokens));
      pon(PADRE, "line-color", colores(tokens).padre);
    };
    if (m.isStyleLoaded()) {
      aplicar();
      return;
    }
    const reintenta = () => {
      if (!m.isStyleLoaded()) return;
      soltar();
      aplicar();
    };
    const soltar = () => {
      m.off("styledata", reintenta);
      m.off("idle", reintenta);
    };
    m.on("styledata", reintenta);
    m.on("idle", reintenta);
    return soltar;
  }, [tokens, listo]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const fc = sel.entidad == null ? VACIO : (data ?? VACIO);
    (m.getSource(FUENTE) as GeoJSONSource | undefined)?.setData(fc);
    // Encuadrar solo al cambiar de entidad o fuente, no en cada recarga tras una edición.
    const clave = `${sel.entidad}|${fuente}`;
    if (data && clave !== ultimoEncuadre.current) {
      const b = caja(data, ["sel", "hijo"]) ?? caja(data, ["padre", "hermano"]);
      if (b) {
        ultimoEncuadre.current = clave;
        m.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40, maxZoom: 12, duration: 400 });
      }
    }
  }, [data, listo, sel.entidad, fuente]);

  const selSinForma = data && !data.features.some((f) => f.properties.rol === "sel");

  return (
    <div className="absolute inset-0">
      {/* h-full, no absolute: la hoja de MapLibre fuerza position: relative en el contenedor. */}
      <div ref={contenedor} className="h-full w-full" />
      {sinWebGL && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-fg-subtle bg-surface-1">
          {t("territorios.mapa.sinWebGL")}
        </div>
      )}
      {eleccion && (
        <div className="absolute top-2 left-2 right-12 rounded bg-accent text-accent-fg text-xs px-2 py-1 shadow">
          {t("territorios.mapa.eleccion", { mensaje: eleccion.mensaje })}
        </div>
      )}
      <div className="absolute bottom-2 left-2 flex flex-col gap-1 pointer-events-none">
        {hover && (
          <div className="rounded bg-surface-1/90 text-fg text-xs px-2 py-1 shadow">
            {hover.otraFuente ? t("territorios.mapa.hoverOtraFuente", { nombre: hover.nombre }) : hover.nombre}
          </div>
        )}
        {isFetching && <div className="rounded bg-surface-1/90 text-fg-subtle text-xs px-2 py-1">{t("territorios.mapa.cargando")}</div>}
        {selSinForma && <div className="rounded bg-surface-1/90 text-warning text-xs px-2 py-1">{t("territorios.mapa.sinContorno")}</div>}
        <div className="rounded bg-surface-1/90 text-2xs text-fg-muted px-2 py-1 flex gap-2">
          <span><span className="inline-block w-2 h-2 mr-1" style={{ background: COLOR_CSS.sel }} />{t("territorios.mapa.entidad")}</span>
          <span><span className="inline-block w-2 h-2 mr-1" style={{ background: COLOR_CSS.hijo }} />{t("territorios.mapa.hijos")}</span>
          <span><span className="inline-block w-2 h-2 mr-1" style={{ background: COLOR_CSS.hermano }} />{t("territorios.mapa.hermanos")}</span>
          <span>{t("territorios.mapa.padre")}</span>
        </div>
      </div>
    </div>
  );
}
