// ─────────────────────────────────────────────────────────────────────────────
// La tarjeta OpenGraph de una ficha (1200×630) y su render a PNG con `next/og`.
//
// Oscura, con la marca arriba, el nombre grande, «nivel · padre», el contorno a la derecha
// (si la licencia de la frontera lo deja pasar) y el crédito de los límites abajo. Fuente:
// la Geist que trae `next/og` por defecto; los textos pasan por `textoRenderizable` para no
// pintar cuadrados con lo que la fuente no cubre (griego, árabe, CJK).
//
// Aparte de `seoOg.ts` a propósito: este módulo importa `next/og` (wasm) y los tests de la
// carga y del memo no deben cargarlo.
// ─────────────────────────────────────────────────────────────────────────────

import { ImageResponse } from "next/og";
import type { DatosOg } from "@/lib/agentes/seoOg";
import { contornoASvgPath, textoRenderizable } from "./contorno";
import { acotar } from "./metadatos";
import { OG_ALTO, OG_ANCHO } from "./sitio";
import { t } from "./textos";
import { TEMA_DEFECTO } from "@/lib/marca/topo/elegir";
import { svgTopo } from "@/lib/marca/topo/svg";

const COLOR = {
  fondo: "#0b1220",
  texto: "#f8fafc",
  suave: "#94a3b8",
  tenue: "#64748b",
  trazo: "#7dd3fc",
  relleno: "#1e3a5f",
};

/** El tamaño del nombre según su longitud: que ocupe una o dos líneas, no seis. */
export function tamanoNombre(nombre: string): number {
  const n = nombre.length;
  if (n <= 12) return 110;
  if (n <= 20) return 92;
  if (n <= 32) return 72;
  if (n <= 48) return 58;
  return 46;
}

const PAD = 64;

/** El isotipo, como `<img>` con el SVG en base64: satori lo rasteriza; en línea no lo entiende. */
const TOPO_OG = {
  alto: 64,
  src: `data:image/svg+xml;base64,${Buffer.from(svgTopo(TEMA_DEFECTO, { idPrefijo: "og" })).toString("base64")}`,
};
const CAJA_CONTORNO = { ancho: 460, alto: OG_ALTO - 2 * PAD, margen: 8 };

export function TarjetaOg({ datos, locale }: { datos: DatosOg; locale: string }) {
  const codigo = datos.urnCanonico.split(":").slice(2).join(":");
  const nombre = textoRenderizable(acotar(datos.nombre, 80), codigo);
  const nivel = textoRenderizable(datos.nivel ?? "");
  const padre = textoRenderizable(datos.padre ?? "");
  const subtitulo = nivel && padre ? t("seo.og.subtitulo", { nivel, padre }, locale) : nivel || padre;
  const contorno = datos.contorno ? contornoASvgPath(datos.contorno, CAJA_CONTORNO) : null;
  const credito = contorno && datos.credito ? textoRenderizable(acotar(datos.credito, 110)) : "";

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: COLOR.fondo,
        color: COLOR.texto,
        padding: PAD,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, paddingRight: contorno ? 32 : 0 }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- satori, no el DOM */}
          <img src={TOPO_OG.src} width={Math.round((TOPO_OG.alto * 160) / 116)} height={TOPO_OG.alto} alt="" style={{ marginRight: 18 }} />
          <div style={{ fontSize: 40, color: COLOR.texto }}>{t("seo.og.marca", {}, locale)}</div>
          <div style={{ fontSize: 26, color: COLOR.tenue, marginLeft: 20 }}>{t("seo.og.lema", {}, locale)}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: tamanoNombre(nombre), lineHeight: 1.05, display: "flex" }}>{nombre}</div>
          {subtitulo && <div style={{ fontSize: 36, color: COLOR.suave, marginTop: 20, display: "flex" }}>{subtitulo}</div>}
        </div>
        <div style={{ fontSize: 22, color: COLOR.tenue, display: "flex", minHeight: 28 }}>
          {credito ? t("seo.og.limites", { credito }, locale) : ""}
        </div>
      </div>
      {contorno && (
        <div style={{ display: "flex", width: CAJA_CONTORNO.ancho, alignItems: "center", justifyContent: "center" }}>
          <svg width={contorno.ancho} height={contorno.alto} viewBox={`0 0 ${contorno.ancho} ${contorno.alto}`}>
            <path d={contorno.d} fill={COLOR.relleno} fillRule="evenodd" stroke={COLOR.trazo} strokeWidth={2} strokeLinejoin="round" />
          </svg>
        </div>
      )}
    </div>
  );
}

/** El PNG de la tarjeta. */
export async function renderizarTarjetaOg(datos: DatosOg, locale: string): Promise<Uint8Array> {
  const r = new ImageResponse(<TarjetaOg datos={datos} locale={locale} />, { width: OG_ANCHO, height: OG_ALTO });
  return new Uint8Array(await r.arrayBuffer());
}
