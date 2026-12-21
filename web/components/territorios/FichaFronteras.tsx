"use client";

// Pestaña «Fronteras» de /admin/territorios: los contornos de la entidad abierta
// (uno por fuente y periodo) y las operaciones sobre ellos. Un contorno nuevo no
// pisa al anterior: lo cierra en la fecha y abre otro (salvo «corrección»).

import { useState } from "react";
import { Link, useLocale, useT } from "@/lib/i18n/navegacion";
import { formatearFijo, formatearNumero } from "@/lib/i18n/formato";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import {
  MAX_BYTES,
  URL_PROCEDIMIENTO_EDITORIAL,
  esFronteraOhm,
  fuentesSoloLectura,
  formatVigencia,
  nombreFuente,
  ordenarFuentes,
  parseVigencia,
  textoComoCorregir,
  textoSoloLectura,
  textoVigencia,
  validarGeoJSON,
  vigenciaValida,
  vigenteEn,
  type GeoJSONMultiPoligono,
} from "@/lib/core/territorios";
import type { FichaGestion, FronteraFila } from "@/lib/territorios/consulta";
import { API, useFuentes } from "./datos";
import { useTerritorios } from "./contexto";
import { useOperacion } from "./useOperacion";
import { AvisoSoloLectura, EstadoOperacion } from "./Resultado";
import { SelectorEntidad, type EntidadElegida } from "./SelectorEntidad";
import { CabeceraEntidad, Campo, Seccion, inputCls, useEntidadAbierta } from "./comun";

type Op = ReturnType<typeof useOperacion>;
type Modo = "version" | "correccion";

export function FichaFronteras() {
  const t = useT();
  const { sel, ficha } = useTerritorios();
  const op = useOperacion();
  const { contenido } = useEntidadAbierta();
  if (contenido || !ficha) return contenido;
  return (
    <div className="flex flex-col gap-3 max-w-3xl">
      <CabeceraEntidad
        extra={
          <Link href={`/admin/territorios?${sel.qs}`} className="text-xs text-accent hover:underline self-start">
            {t("territorios.fronteras.volver")}
          </Link>
        }
      />
      <EstadoOperacion error={op.error} onCerrarError={() => op.setError(null)} ultimo={op.ultimo} onCerrarUltimo={() => op.setUltimo(null)} />
      <Contornos ficha={ficha} op={op} />
      <Subir ficha={ficha} op={op} />
      <Copiar ficha={ficha} op={op} />
      <Derivar ficha={ficha} op={op} />
      <Transferir ficha={ficha} op={op} />
      {op.dialog}
    </div>
  );
}

/** Fuentes que ofrecer como destino: las de contornos conocidas + las de jerarquía + la abierta. */
function useFuentesFrontera(ficha: FichaGestion): string[] {
  const { sel, fuente, cartografias } = useTerritorios();
  const { data } = useFuentes(sel.fecha);
  return ordenarFuentes([
    ...(fuente ? [fuente] : []),
    ...ficha.fronteras.filter((f) => f.tipo_geom === "MULTIPOLYGON").map((f) => f.fuente_id),
    ...(data?.frontera ?? []),
  ], cartografias);
}

function FuenteInput({ valor, onChange, opciones, etiqueta }: { valor: string; onChange: (v: string) => void; opciones: string[]; etiqueta?: string }) {
  const t = useT();
  const locale = useLocale();
  const { cartografias } = useTerritorios();
  const rotulo = etiqueta ?? t("territorios.arbol.fuente");
  const id = `fuentes-${rotulo.replace(/\W/g, "")}`;
  return (
    <Campo etiqueta={rotulo}>
      <input className={`${inputCls} w-52`} list={id} value={valor} onChange={(ev) => onChange(ev.target.value)} />
      <datalist id={id}>
        {opciones.map((f) => (
          <option key={f} value={f}>{nombreFuente(f, cartografias, locale)}</option>
        ))}
      </datalist>
    </Campo>
  );
}

function ModoInput({ modo, setModo }: { modo: Modo; setModo: (m: Modo) => void }) {
  const t = useT();
  return (
    <Campo
      etiqueta={t("territorios.fronteras.modo")}
      ayuda={modo === "version" ? t("territorios.fronteras.modoVersionAyuda") : t("territorios.fronteras.modoCorreccionAyuda")}
    >
      <Select value={modo} onChange={(ev) => setModo(ev.target.value as Modo)}>
        <option value="version">{t("territorios.fronteras.modoVersion")}</option>
        <option value="correccion">{t("territorios.fronteras.modoCorreccion")}</option>
      </Select>
    </Campo>
  );
}

// ── Tabla de contornos ──────────────────────────────────────────────────────

function Contornos({ ficha, op }: { ficha: FichaGestion; op: Op }) {
  const t = useT();
  const { sel, cartografias } = useTerritorios();
  const [editando, setEditando] = useState<number | null>(null);
  // Por prioridad de fuente; dentro de cada una, como llegan (la más reciente primero).
  const orden = ordenarFuentes(ficha.fronteras.map((f) => f.fuente_id), cartografias);
  const filas = [...ficha.fronteras].sort((a, b) => orden.indexOf(a.fuente_id) - orden.indexOf(b.fuente_id));
  return (
    <Seccion titulo={t("territorios.fronteras.contornos", { n: ficha.fronteras.length })}>
      {filas.length === 0 ? (
        <p className="text-xs text-fg-subtle">{t("territorios.fronteras.sinContornos")}</p>
      ) : (
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-fg-subtle">
              <th className="font-medium py-1">{t("territorios.arbol.fuente")}</th>
              <th className="font-medium">{t("territorios.codigos.vigencia")}</th>
              <th className="font-medium">{t("territorios.fronteras.origen")}</th>
              <th className="font-medium text-right">{t("territorios.fronteras.km2")}</th>
              <th className="font-medium text-right">{t("territorios.fronteras.puntos")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const vivo = vigenteEn(parseVigencia(f.vigencia), sel.fecha);
              return (
                <FilaContorno
                  key={f.id}
                  f={f}
                  vivo={vivo}
                  editando={editando === f.id}
                  setEditando={(b) => setEditando(b ? f.id : null)}
                  op={op}
                />
              );
            })}
          </tbody>
        </table>
      )}
    </Seccion>
  );
}

function FilaContorno({ f, vivo, editando, setEditando, op }: { f: FronteraFila; vivo: boolean; editando: boolean; setEditando: (b: boolean) => void; op: Op }) {
  const t = useT();
  const locale = useLocale();
  const { cartografias } = useTerritorios();
  const v = parseVigencia(f.vigencia) ?? { desde: null, hasta: null };
  const vc = parseVigencia(f.vigencia_cierta);
  const [desde, setDesde] = useState(v.desde ?? "");
  const [hasta, setHasta] = useState(v.hasta ?? "");
  const [certeza, setCerteza] = useState(f.certeza ?? "");
  const nueva = { desde: desde || null, hasta: hasta || null };
  // Espejo de hist.territory_shape: el sync lo reescribe, no se edita ni se borra aquí.
  const soloLectura = esFronteraOhm(f.origen_modelo);
  return (
    <>
      <tr className={`border-t border-border/60 ${vivo ? "" : "text-fg-subtle"}`}>
        <td className="py-1">
          {nombreFuente(f.fuente_id, cartografias, locale)} {f.tipo_geom === "POINT" && <Badge>{t("territorios.fronteras.punto")}</Badge>}
          {soloLectura && <Badge tono="aviso">{textoSoloLectura(locale)}</Badge>}
        </td>
        <td>
          {textoVigencia(parseVigencia(f.vigencia), locale)}
          {vc && <span className="text-fg-subtle">{t("territorios.fronteras.seguro", { vigencia: textoVigencia(vc, locale) })}</span>}
          {f.certeza && <span className="text-fg-subtle"> · {f.certeza}</span>}
        </td>
        <td className="font-mono text-2xs">{f.origen_modelo ?? "—"}</td>
        <td className="text-right num">{f.area_km2 != null ? formatearNumero(f.area_km2, { maximumFractionDigits: 1 }, locale) : "—"}</td>
        <td className="text-right num">{f.n_puntos != null ? formatearNumero(f.n_puntos, undefined, locale) : "—"}</td>
        <td className="text-right whitespace-nowrap pl-2">
          {soloLectura ? (
            <a className="text-fg-subtle hover:text-fg mr-2" href={URL_PROCEDIMIENTO_EDITORIAL} target="_blank" rel="noreferrer">
              {textoComoCorregir(locale)}
            </a>
          ) : (
            <button className="text-fg-subtle hover:text-fg mr-2" onClick={() => setEditando(!editando)}>
              {editando ? t("territorios.fronteras.cancelar") : t("territorios.fronteras.fechas")}
            </button>
          )}
          <a className="text-fg-subtle hover:text-fg mr-2" href={`${API}/fronteras/${f.id}`} download>
            {t("territorios.fronteras.descargar")}
          </a>
          {!soloLectura && (
            <button
              className="text-danger hover:underline"
              onClick={() =>
                op.ejecutar({
                  titulo: t("territorios.fronteras.borrarTitulo", {
                    id: f.id,
                    fuente: nombreFuente(f.fuente_id, cartografias, locale),
                    vigencia: textoVigencia(parseVigencia(f.vigencia), locale),
                  }),
                  url: `${API}/fronteras/${f.id}`,
                  method: "DELETE",
                  peligro: true,
                  confirmar: t("territorios.fronteras.borrarConfirmar"),
                })
              }
            >
              {t("territorios.fronteras.borrar")}
            </button>
          )}
        </td>
      </tr>
      {editando && !soloLectura && (
        <tr>
          <td colSpan={6} className="pb-2">
            <div className="flex flex-wrap items-end gap-2 rounded bg-surface-2/50 p-2">
              <Campo etiqueta={t("territorios.comun.desde")}>
                <input type="date" className={inputCls} value={desde} onChange={(ev) => setDesde(ev.target.value)} />
              </Campo>
              <Campo etiqueta={t("territorios.fronteras.hasta")}>
                <input type="date" className={inputCls} value={hasta} onChange={(ev) => setHasta(ev.target.value)} />
              </Campo>
              <Campo etiqueta={t("territorios.fronteras.certeza")}>
                <input className={`${inputCls} w-28`} value={certeza} onChange={(ev) => setCerteza(ev.target.value)} placeholder={t("territorios.fronteras.certezaEjemplo")} />
              </Campo>
              <Button
                size="sm"
                variant="primary"
                disabled={!vigenciaValida(nueva) || op.ocupado}
                onClick={async () => {
                  const r = await op.ejecutar({
                    titulo: t("territorios.fronteras.fechasTitulo", { id: f.id }),
                    url: `${API}/fronteras/${f.id}`,
                    method: "PATCH",
                    body: { vigencia: formatVigencia(nueva), ...(certeza.trim() ? { certeza: certeza.trim() } : {}) },
                  });
                  if (r) setEditando(false);
                }}
              >
                {t("territorios.comun.guardar")}
              </Button>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// ── Subir GeoJSON ───────────────────────────────────────────────────────────

function useFicheroGeoJSON() {
  const t = useT();
  const locale = useLocale();
  const [geo, setGeo] = useState<{ nombre: string; g: GeoJSONMultiPoligono; resumen: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const leer = async (file: File | undefined) => {
    setError(null);
    setGeo(null);
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError(t("territorios.fronteras.ficheroPesado", { pesa: formatearFijo(file.size / 1024 / 1024, 1, locale), max: MAX_BYTES / 1024 / 1024 }));
      return;
    }
    try {
      const v = validarGeoJSON(JSON.parse(await file.text()), locale);
      if (!v.ok) setError(v.error);
      else setGeo({ nombre: file.name, g: v.geometria, resumen: t("territorios.fronteras.resumen", { count: v.poligonos, vertices: formatearNumero(v.vertices, undefined, locale) }) });
    } catch {
      setError(t("territorios.fronteras.jsonInvalido"));
    }
  };
  return { geo, error, leer, limpiar: () => setGeo(null) };
}

function Subir({ ficha, op }: { ficha: FichaGestion; op: Op }) {
  const t = useT();
  const locale = useLocale();
  const { sel, fuente, cartografias } = useTerritorios();
  const opciones = useFuentesFrontera(ficha);
  const [fuenteSel, setFuenteSel] = useState(fuente ?? "");
  const [desde, setDesde] = useState(sel.fecha);
  const [modo, setModo] = useState<Modo>("version");
  const [certeza, setCerteza] = useState("");
  const fichero = useFicheroGeoJSON();
  const bloqueada = fuentesSoloLectura(ficha.fronteras).has(fuenteSel.trim());
  return (
    <Seccion titulo={t("territorios.fronteras.subir")}>
      <div className="flex flex-wrap items-end gap-3">
        <Campo etiqueta={t("territorios.fronteras.fichero")} ayuda={t("territorios.fronteras.ficheroAyuda")}>
          <input type="file" accept=".geojson,.json,application/geo+json,application/json" className="text-xs" onChange={(ev) => fichero.leer(ev.target.files?.[0])} />
        </Campo>
        <FuenteInput valor={fuenteSel} onChange={setFuenteSel} opciones={opciones} />
        <Campo etiqueta={t("territorios.comun.desde")}>
          <input type="date" className={inputCls} value={desde} onChange={(ev) => setDesde(ev.target.value)} />
        </Campo>
        <ModoInput modo={modo} setModo={setModo} />
        <Campo etiqueta={t("territorios.fronteras.certezaOpcional")}>
          <input className={`${inputCls} w-24`} value={certeza} onChange={(ev) => setCerteza(ev.target.value)} />
        </Campo>
      </div>
      {fichero.error && <p className="text-xs text-danger">{fichero.error}</p>}
      {fichero.geo && <p className="text-xs text-fg-muted">{fichero.geo.nombre}: {fichero.geo.resumen}</p>}
      {bloqueada && <AvisoSoloLectura />}
      <div>
        <Button
          size="sm"
          variant="primary"
          disabled={!fichero.geo || !fuenteSel.trim() || bloqueada || op.ocupado}
          onClick={async () => {
            const r = await op.ejecutar({
              titulo: t("territorios.fronteras.ponerTitulo", { nombre: ficha.entidad.nombre, fuente: nombreFuente(fuenteSel.trim(), cartografias, locale) }),
              url: `${API}/fronteras`,
              method: "POST",
              body: { entidad: ficha.entidad.id, fuente: fuenteSel.trim(), geojson: fichero.geo!.g, desde, modo, certeza: certeza.trim() || null },
            });
            if (r) fichero.limpiar();
          }}
        >
          {t("territorios.fronteras.previsualizarSubir")}
        </Button>
      </div>
    </Seccion>
  );
}

// ── Copiar de otra fuente ───────────────────────────────────────────────────

function Copiar({ ficha, op }: { ficha: FichaGestion; op: Op }) {
  const t = useT();
  const locale = useLocale();
  const { sel, cartografias } = useTerritorios();
  const conForma = ordenarFuentes(
    ficha.fronteras.filter((f) => f.tipo_geom === "MULTIPOLYGON" && vigenteEn(parseVigencia(f.vigencia), sel.fecha)).map((f) => f.fuente_id),
    cartografias,
  );
  const opciones = useFuentesFrontera(ficha);
  const [origen, setOrigen] = useState(conForma[0] ?? "");
  const [destino, setDestino] = useState("");
  const [modo, setModo] = useState<Modo>("version");
  if (conForma.length === 0) return null;
  const bloqueada = fuentesSoloLectura(ficha.fronteras).has(destino.trim());
  return (
    <Seccion titulo={t("territorios.fronteras.copiar")}>
      <div className="flex flex-wrap items-end gap-3">
        <Campo etiqueta={t("territorios.fronteras.de")}>
          <Select value={origen} onChange={(ev) => setOrigen(ev.target.value)}>
            {conForma.map((f) => <option key={f} value={f}>{nombreFuente(f, cartografias, locale)}</option>)}
          </Select>
        </Campo>
        <FuenteInput etiqueta={t("territorios.fronteras.a")} valor={destino} onChange={setDestino} opciones={opciones.filter((f) => f !== origen)} />
        <ModoInput modo={modo} setModo={setModo} />
        <Button
          size="sm"
          variant="primary"
          disabled={!origen || !destino.trim() || destino.trim() === origen || bloqueada || op.ocupado}
          onClick={() =>
            op.ejecutar({
              titulo: t("territorios.fronteras.copiarTitulo", { origen: nombreFuente(origen, cartografias, locale), destino: nombreFuente(destino.trim(), cartografias, locale) }),
              url: `${API}/fronteras/copiar`,
              method: "POST",
              body: { entidad: ficha.entidad.id, origen, destino: destino.trim(), desde: sel.fecha, modo },
            })
          }
        >
          {t("territorios.fronteras.previsualizarCopiar")}
        </Button>
      </div>
      {bloqueada && <AvisoSoloLectura />}
    </Seccion>
  );
}

// ── Derivar de los hijos ────────────────────────────────────────────────────

function Derivar({ ficha, op }: { ficha: FichaGestion; op: Op }) {
  const t = useT();
  const locale = useLocale();
  const { sel, fuente, cartografias } = useTerritorios();
  const conHijos = ordenarFuentes(ficha.hijos.map((h) => h.fuente_id), cartografias);
  const opciones = useFuentesFrontera(ficha);
  const [fj, setFj] = useState(fuente && conHijos.includes(fuente) ? fuente : (conHijos[0] ?? ""));
  const [ff, setFf] = useState("");
  const [modo, setModo] = useState<Modo>("version");
  if (conHijos.length === 0) return null;
  // Escribe en la fuente de los contornos; vacío = la de la jerarquía.
  const bloqueada = fuentesSoloLectura(ficha.fronteras).has(ff.trim() || fj);
  return (
    <Seccion titulo={t("territorios.fronteras.derivar")}>
      <p className="text-xs text-fg-muted">{t("territorios.fronteras.derivarExplicacion", { fecha: sel.fecha })}</p>
      <div className="flex flex-wrap items-end gap-3">
        <Campo etiqueta={t("territorios.fronteras.hijosSegun")}>
          <Select value={fj} onChange={(ev) => setFj(ev.target.value)}>
            {conHijos.map((f) => (
              <option key={f} value={f}>
                {nombreFuente(f, cartografias, locale)} ({ficha.hijos.find((h) => h.fuente_id === f)!.n})
              </option>
            ))}
          </Select>
        </Campo>
        <FuenteInput etiqueta={t("territorios.fronteras.contornosDe")} valor={ff} onChange={setFf} opciones={opciones} />
        <ModoInput modo={modo} setModo={setModo} />
        <Button
          size="sm"
          variant="primary"
          disabled={!fj || bloqueada || op.ocupado}
          onClick={() =>
            op.ejecutar({
              titulo: t("territorios.fronteras.derivarTitulo", { nombre: ficha.entidad.nombre, fuente: nombreFuente(fj, cartografias, locale) }),
              url: `${API}/fronteras/derivar`,
              method: "POST",
              body: { entidad: ficha.entidad.id, fuenteJerarquia: fj, fuenteFrontera: ff.trim() || null, desde: sel.fecha, modo },
            })
          }
        >
          {t("territorios.fronteras.previsualizarDerivar")}
        </Button>
      </div>
      {bloqueada && <AvisoSoloLectura />}
    </Seccion>
  );
}

// ── Transferir territorio ───────────────────────────────────────────────────

function Transferir({ ficha, op }: { ficha: FichaGestion; op: Op }) {
  const t = useT();
  const { sel, fuente } = useTerritorios();
  const opciones = useFuentesFrontera(ficha);
  const [destino, setDestino] = useState<EntidadElegida | null>(null);
  const [tipoParte, setTipoParte] = useState<"entidad" | "fichero">("entidad");
  const [parte, setParte] = useState<EntidadElegida | null>(null);
  const [fuenteSel, setFuenteSel] = useState(fuente ?? "");
  const [propagar, setPropagar] = useState(true);
  const fichero = useFicheroGeoJSON();
  const bloqueada = fuentesSoloLectura(ficha.fronteras).has(fuenteSel.trim());
  const listo = destino && fuenteSel.trim() && !bloqueada && (tipoParte === "entidad" ? parte : fichero.geo);
  return (
    <Seccion titulo={t("territorios.fronteras.transferir")}>
      <p className="text-xs text-fg-muted">
        {t("territorios.fronteras.transferirExplicacion", { nombre: ficha.entidad.nombre })}
      </p>
      <SelectorEntidad
        etiqueta={t("territorios.fronteras.destino")}
        valor={destino}
        onChange={setDestino}
        excluir={new Set([ficha.entidad.id])}
        mensajeMapa={t("territorios.fronteras.destinoDe", { nombre: ficha.entidad.nombre })}
      />
      <div className="flex gap-3 text-xs">
        <label className="inline-flex items-center gap-1">
          <input type="radio" checked={tipoParte === "entidad"} onChange={() => setTipoParte("entidad")} /> {t("territorios.fronteras.parteEntidad")}
        </label>
        <label className="inline-flex items-center gap-1">
          <input type="radio" checked={tipoParte === "fichero"} onChange={() => setTipoParte("fichero")} /> {t("territorios.fronteras.parteFichero")}
        </label>
      </div>
      {tipoParte === "entidad" ? (
        <SelectorEntidad etiqueta={t("territorios.fronteras.parte")} valor={parte} onChange={setParte} mensajeMapa={t("territorios.fronteras.parteMapa")} />
      ) : (
        <>
          <input type="file" accept=".geojson,.json" className="text-xs" onChange={(ev) => fichero.leer(ev.target.files?.[0])} aria-label={t("territorios.fronteras.parteGeojson")} />
          {fichero.error && <p className="text-xs text-danger">{fichero.error}</p>}
          {fichero.geo && <p className="text-xs text-fg-muted">{fichero.geo.resumen}</p>}
        </>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <FuenteInput valor={fuenteSel} onChange={setFuenteSel} opciones={opciones} />
        <label className="inline-flex items-center gap-1 text-xs" title={t("territorios.fronteras.propagarAyuda")}>
          <input type="checkbox" checked={propagar} onChange={(ev) => setPropagar(ev.target.checked)} /> {t("territorios.fronteras.propagar")}
        </label>
        <Button
          size="sm"
          variant="primary"
          disabled={!listo || op.ocupado}
          onClick={() =>
            op.ejecutar({
              titulo: t("territorios.fronteras.transferirTitulo", { nombre: ficha.entidad.nombre, destino: destino!.nombre }),
              url: `${API}/fronteras/transferir`,
              method: "POST",
              body: {
                de: ficha.entidad.id,
                a: destino!.id,
                fuente: fuenteSel.trim(),
                parteEntidad: tipoParte === "entidad" ? parte!.id : null,
                parteGeojson: tipoParte === "fichero" ? fichero.geo!.g : undefined,
                fecha: sel.fecha,
                propagar,
              },
            })
          }
        >
          {t("territorios.fronteras.previsualizarTransferir")}
        </Button>
      </div>
      {bloqueada && <AvisoSoloLectura />}
    </Seccion>
  );
}
