"use client";

// Pestaña «Entidades» de /admin/territorios: la ficha de gestión de un país o
// subnivel. Toda escritura se previsualiza (simular) antes de aplicarse.

import { useMemo, useState } from "react";
import { Link, useLocale, useT } from "@/lib/i18n/navegacion";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import {
  formatVigencia,
  nombreFuente,
  ordenarFuentes,
  parseVigencia,
  textoVigencia,
  vigenciaValida,
  vigenteEn,
} from "@/lib/core/territorios";
import type { FichaGestion } from "@/lib/territorios/consulta";
import { API, enviar, useArbol, useFuentes } from "./datos";
import { useTerritorios } from "./contexto";
import { useOperacion } from "./useOperacion";
import { EstadoOperacion } from "./Resultado";
import { SelectorEntidad, type EntidadElegida } from "./SelectorEntidad";
import { CabeceraEntidad, Campo, Seccion, inputCls, useEntidadAbierta } from "./comun";

type Op = ReturnType<typeof useOperacion>;

export function FichaEntidad() {
  const t = useT();
  const sp = useSearchParams();
  const { sel, ficha } = useTerritorios();
  const op = useOperacion((r) => {
    // Una entidad recién creada se abre.
    if (r.id != null && r.id !== sel.entidad && !r.simulado) sel.seleccionar(r.id);
  });
  const { contenido } = useEntidadAbierta();

  if (sp.get("nueva") === "1" && sel.entidad == null) {
    return (
      <div className="flex flex-col gap-3 max-w-2xl">
        <EstadoOperacion error={op.error} onCerrarError={() => op.setError(null)} ultimo={op.ultimo} onCerrarUltimo={() => op.setUltimo(null)} />
        <CrearEntidad op={op} padre={null} />
        {op.dialog}
      </div>
    );
  }
  if (contenido || !ficha) return contenido;

  return (
    <div className="flex flex-col gap-3 max-w-3xl">
      <CabeceraEntidad
        extra={
          <Link href={`/admin/territorios/fronteras?${sel.qs}`} className="text-xs text-accent hover:underline self-start">
            {t("territorios.ficha.gestionarFronteras", { count: ficha.fronteras.length })}
          </Link>
        }
      />
      <EstadoOperacion error={op.error} onCerrarError={() => op.setError(null)} ultimo={op.ultimo} onCerrarUltimo={() => op.setUltimo(null)} />
      <Datos key={`datos-${ficha.entidad.id}-${ficha.entidad.nombre}-${ficha.entidad.vigencia}`} ficha={ficha} op={op} />
      <Jerarquia ficha={ficha} op={op} />
      <Hijos ficha={ficha} op={op} />
      <Codigos ficha={ficha} op={op} />
      <ModeloViejo ficha={ficha} op={op} />
      <CicloDeVida ficha={ficha} op={op} />
      <Cambios ficha={ficha} />
      {op.dialog}
    </div>
  );
}

// ── Datos ───────────────────────────────────────────────────────────────────

function Datos({ ficha, op }: { ficha: FichaGestion; op: Op }) {
  const t = useT();
  const e = ficha.entidad;
  const v0 = parseVigencia(e.vigencia) ?? { desde: null, hasta: null };
  const [nombre, setNombre] = useState(e.nombre);
  const [tipo, setTipo] = useState(e.tipo);
  const [desde, setDesde] = useState(v0.desde ?? "");
  const [hasta, setHasta] = useState(v0.hasta ?? "");
  const vig = { desde: desde || null, hasta: hasta || null };
  const vigCambia = formatVigencia(vig) !== formatVigencia(v0);
  const sucio = nombre.trim() !== e.nombre || tipo !== e.tipo || vigCambia;
  const valida = nombre.trim() !== "" && vigenciaValida(vig);

  return (
    <Seccion titulo={t("territorios.ficha.datos")}>
      <div className="grid grid-cols-1 sm:grid-cols-[2fr_1fr] gap-2">
        <Campo etiqueta={t("territorios.ficha.nombre")}>
          <input className={inputCls} value={nombre} onChange={(ev) => setNombre(ev.target.value)} />
        </Campo>
        <Campo etiqueta={t("territorios.ficha.tipo")}>
          <Select value={tipo} onChange={(ev) => setTipo(ev.target.value)} className="w-full">
            <option value="territorio">{t("territorios.ficha.tipoTerritorio")}</option>
            <option value="agrupacion">{t("territorios.ficha.tipoAgrupacion")}</option>
            <option value="asentamiento">{t("territorios.ficha.tipoAsentamiento")}</option>
          </Select>
        </Campo>
        <Campo etiqueta={t("territorios.ficha.existeDesde")} ayuda={t("territorios.ficha.existeDesdeAyuda")}>
          <input type="date" className={inputCls} value={desde} onChange={(ev) => setDesde(ev.target.value)} />
        </Campo>
        <Campo etiqueta={t("territorios.ficha.dejaDeExistir")} ayuda={t("territorios.ficha.dejaDeExistirAyuda")}>
          <input type="date" className={inputCls} value={hasta} onChange={(ev) => setHasta(ev.target.value)} />
        </Campo>
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="primary"
          disabled={!sucio || !valida || op.ocupado}
          onClick={() =>
            op.ejecutar({
              titulo: t("territorios.ficha.guardarTitulo", { nombre: nombre.trim() }),
              url: `${API}/entidades/${e.id}`,
              method: "PATCH",
              body: {
                ...(nombre.trim() !== e.nombre ? { nombre: nombre.trim() } : {}),
                ...(tipo !== e.tipo ? { tipo } : {}),
                ...(vigCambia ? { vigencia: formatVigencia(vig) } : {}),
              },
            })
          }
        >
          {t("territorios.comun.guardar")}
        </Button>
        {!valida && <span className="text-xs text-danger">{t("territorios.ficha.finPosterior")}</span>}
      </div>
    </Seccion>
  );
}

// ── Jerarquía (padres por fuente) ───────────────────────────────────────────

function Jerarquia({ ficha, op }: { ficha: FichaGestion; op: Op }) {
  const t = useT();
  const locale = useLocale();
  const { sel, fuente, cartografias } = useTerritorios();
  const [moviendo, setMoviendo] = useState<string | null>(null);
  const porFuente = useMemo(() => {
    const m = new Map<string, FichaGestion["padres"]>();
    for (const p of ficha.padres) m.set(p.fuente_id, [...(m.get(p.fuente_id) ?? []), p]);
    return m;
  }, [ficha.padres]);
  const fuentes = ordenarFuentes(porFuente.keys(), cartografias);

  return (
    <Seccion
      titulo={t("territorios.ficha.perteneceA")}
      acciones={
        <Button size="sm" variant="ghost" onClick={() => setMoviendo(moviendo === "" ? null : "")}>
          {moviendo === "" ? t("territorios.comun.cancelar") : t("territorios.ficha.colgar")}
        </Button>
      }
    >
      {fuentes.length === 0 && <p className="text-xs text-fg-subtle">{t("territorios.ficha.raiz")}</p>}
      {fuentes.map((f) => {
        const aristas = porFuente.get(f)!;
        const vigente = aristas.find((a) => vigenteEn(parseVigencia(a.vigencia), sel.fecha));
        return (
          <div key={f} className={`rounded border px-2 py-1.5 ${f === fuente ? "border-accent/40" : "border-border"}`}>
            <div className="flex items-center gap-2 text-sm">
              <button className="text-xs text-fg-subtle hover:text-fg w-40 text-left truncate" onClick={() => sel.setFuente(f)} title={t("territorios.ficha.verFuente")}>
                {nombreFuente(f, cartografias, locale)}
              </button>
              {vigente ? (
                <button className="text-fg hover:underline" onClick={() => sel.seleccionar(vigente.padre_id)}>
                  {vigente.padre_nombre}
                </button>
              ) : (
                <span className="text-fg-subtle">{t("territorios.ficha.sinPadre", { fecha: sel.fecha })}</span>
              )}
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setMoviendo(moviendo === f ? null : f)}>
                {moviendo === f ? t("territorios.comun.cancelar") : t("territorios.ficha.mover")}
              </Button>
            </div>
            {aristas.length > 1 && (
              <ul className="mt-1 text-2xs text-fg-subtle pl-40">
                {aristas.map((a) => (
                  <li key={a.id}>
                    {a.padre_nombre} · {textoVigencia(parseVigencia(a.vigencia), locale)}
                  </li>
                ))}
              </ul>
            )}
            {moviendo === f && <Mover ficha={ficha} op={op} fuenteInicial={f} onHecho={() => setMoviendo(null)} />}
          </div>
        );
      })}
      {moviendo === "" && <Mover ficha={ficha} op={op} fuenteInicial={null} onHecho={() => setMoviendo(null)} />}
    </Seccion>
  );
}

function Mover({ ficha, op, fuenteInicial, onHecho }: { ficha: FichaGestion; op: Op; fuenteInicial: string | null; onHecho: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { sel, cartografias } = useTerritorios();
  const { data: fuentesDisp } = useFuentes(sel.fecha);
  const [destino, setDestino] = useState<EntidadElegida | null>(null);
  const [fuentes, setFuentes] = useState<string[]>(fuenteInicial ? [fuenteInicial] : []);
  const [otra, setOtra] = useState("");
  const [fecha, setFecha] = useState(sel.fecha);
  const [transferir, setTransferir] = useState(false);
  const candidatas = ordenarFuentes([
    ...ficha.padres.map((p) => p.fuente_id),
    ...(fuenteInicial ? [fuenteInicial] : []),
    ...(fuentesDisp?.jerarquia.map((f) => f.fuente_id) ?? []),
  ], cartografias).slice(0, 8);
  const lista = otra.trim() ? [...fuentes, otra.trim()] : fuentes;
  const tieneContorno = ficha.fronteras.some((f) => lista.includes(f.fuente_id) && f.tipo_geom === "MULTIPOLYGON");

  return (
    <div className="mt-2 flex flex-col gap-2 rounded bg-surface-2/50 p-2">
      <SelectorEntidad
        etiqueta={t("territorios.mover.nuevoPadre")}
        valor={destino}
        onChange={setDestino}
        excluir={new Set([ficha.entidad.id])}
        mensajeMapa={t("territorios.mover.nuevoPadreDe", { nombre: ficha.entidad.nombre })}
      />
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <span className="text-fg-subtle">{t("territorios.mover.enFuentes")}</span>
        {candidatas.map((f) => (
          <label key={f} className="inline-flex items-center gap-1">
            <input
              type="checkbox"
              checked={fuentes.includes(f)}
              onChange={(ev) => setFuentes(ev.target.checked ? [...fuentes, f] : fuentes.filter((x) => x !== f))}
            />
            {nombreFuente(f, cartografias, locale)}
          </label>
        ))}
        <input className={`${inputCls} w-40`} placeholder={t("territorios.mover.otraFuente")} value={otra} onChange={(ev) => setOtra(ev.target.value)} aria-label={t("territorios.mover.otraFuenteEtiqueta")} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Campo etiqueta={t("territorios.comun.desde")}>
          <input type="date" className={inputCls} value={fecha} onChange={(ev) => setFecha(ev.target.value)} />
        </Campo>
        <label className="inline-flex items-center gap-1 text-xs" title={t("territorios.mover.transferirAyuda")}>
          <input type="checkbox" checked={transferir} disabled={!tieneContorno} onChange={(ev) => setTransferir(ev.target.checked)} />
          {t("territorios.mover.transferir")} {tieneContorno ? "" : t("territorios.mover.sinContorno")}
        </label>
        <Button
          size="sm"
          variant="primary"
          disabled={!destino || lista.length === 0 || op.ocupado}
          onClick={async () => {
            const r = await op.ejecutar({
              titulo: t("territorios.mover.titulo", { nombre: ficha.entidad.nombre, destino: destino!.nombre }),
              url: `${API}/entidades/${ficha.entidad.id}/mover`,
              method: "POST",
              body: { padre: destino!.id, fuentes: lista, fecha, transferir: transferir && tieneContorno },
            });
            if (r) onHecho();
          }}
        >
          {t("territorios.mover.previsualizar")}
        </Button>
      </div>
    </div>
  );
}

// ── Hijos ───────────────────────────────────────────────────────────────────

function Hijos({ ficha, op }: { ficha: FichaGestion; op: Op }) {
  const t = useT();
  const locale = useLocale();
  const { sel, fuente, cartografias } = useTerritorios();
  const [creando, setCreando] = useState(false);
  const n = ficha.hijos.find((h) => h.fuente_id === fuente)?.n ?? 0;
  const { data } = useArbol(ficha.entidad.id, fuente, sel.fecha, n > 0);
  return (
    <Seccion
      titulo={fuente ? t("territorios.hijos.contieneFuente", { fuente: nombreFuente(fuente, cartografias, locale) }) : t("territorios.hijos.contiene")}
      acciones={
        <Button size="sm" variant="ghost" onClick={() => setCreando(!creando)}>
          {creando ? t("territorios.comun.cancelar") : t("territorios.hijos.crear")}
        </Button>
      }
    >
      {ficha.hijos.length > 0 && (
        <div className="flex flex-wrap gap-1 text-xs">
          {ordenarFuentes(ficha.hijos.map((h) => h.fuente_id), cartografias).map((f) => (
            <button
              key={f}
              onClick={() => sel.setFuente(f)}
              className={`rounded px-2 py-0.5 border ${f === fuente ? "border-accent text-fg" : "border-border text-fg-subtle hover:text-fg"}`}
            >
              {nombreFuente(f, cartografias, locale)} · {ficha.hijos.find((h) => h.fuente_id === f)!.n}
            </button>
          ))}
        </div>
      )}
      {creando && <CrearEntidad op={op} padre={{ id: ficha.entidad.id, nombre: ficha.entidad.nombre }} onHecho={() => setCreando(false)} />}
      {n === 0 ? (
        <p className="text-xs text-fg-subtle">{t("territorios.hijos.sinHijos", { fecha: sel.fecha })}</p>
      ) : (
        <ul className="columns-1 sm:columns-2 text-sm max-h-64 overflow-auto">
          {data?.nodos.map((h) => (
            <li key={h.id}>
              <button className="hover:underline text-left" onClick={() => sel.seleccionar(h.id)}>
                {h.nombre}
                {h.n_hijos > 0 && <span className="text-2xs text-fg-subtle"> · {h.n_hijos}</span>}
              </button>
            </li>
          ))}
          {data?.truncado && <li className="text-xs text-fg-subtle">{t("territorios.hijos.yMas")}</li>}
        </ul>
      )}
    </Seccion>
  );
}

const ESQUEMAS = [
  "iso_3166_1_alpha2",
  "iso_3166_1_alpha3",
  "iso_3166_1_numeric",
  "iso_3166_2",
  "ine_ccaa",
  "ine_provincia",
  "ine_municipio",
  "nuts",
  "wikidata",
  "un_m49",
];

function CrearEntidad({ op, padre, onHecho }: { op: Op; padre: EntidadElegida | null; onHecho?: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { sel, fuente, cartografias } = useTerritorios();
  const { data: fuentesDisp } = useFuentes(sel.fecha);
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState("territorio");
  const [desde, setDesde] = useState("");
  const [padreSel, setPadreSel] = useState<EntidadElegida | null>(padre);
  const [fuenteSel, setFuenteSel] = useState(fuente ?? "");
  const [codigos, setCodigos] = useState<{ esquema: string; codigo: string; primario: boolean }[]>([
    { esquema: "", codigo: "", primario: true },
  ]);
  const validos = codigos.filter((c) => c.esquema.trim() && c.codigo.trim());
  const listo = nombre.trim() !== "" && (!padreSel || fuenteSel.trim() !== "");

  return (
    <div className="flex flex-col gap-2 rounded border border-border bg-surface-1 p-3">
      <h3 className="text-sm font-semibold text-fg">{padre ? t("territorios.crear.nuevoHijo", { nombre: padre.nombre }) : t("territorios.arbol.nueva")}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Campo etiqueta={t("territorios.ficha.nombre")}>
          <input className={inputCls} value={nombre} onChange={(ev) => setNombre(ev.target.value)} autoFocus />
        </Campo>
        <Campo etiqueta={t("territorios.ficha.tipo")}>
          <Select value={tipo} onChange={(ev) => setTipo(ev.target.value)} className="w-full">
            <option value="territorio">{t("territorios.ficha.tipoTerritorio")}</option>
            <option value="agrupacion">{t("territorios.ficha.tipoAgrupacion")}</option>
          </Select>
        </Campo>
        <Campo etiqueta={t("territorios.ficha.existeDesde")} ayuda={t("territorios.ficha.existeDesdeAyuda")}>
          <input type="date" className={inputCls} value={desde} onChange={(ev) => setDesde(ev.target.value)} />
        </Campo>
      </div>
      {!padre && <SelectorEntidad etiqueta={t("territorios.crear.padreOpcional")} valor={padreSel} onChange={setPadreSel} />}
      {padreSel && (
        <Campo etiqueta={t("territorios.crear.fuenteJerarquia")}>
          <input className={inputCls} list="fuentes-jerarquia" value={fuenteSel} onChange={(ev) => setFuenteSel(ev.target.value)} />
          <datalist id="fuentes-jerarquia">
            {ordenarFuentes(fuentesDisp?.jerarquia.map((f) => f.fuente_id) ?? [], cartografias).map((f) => (
              <option key={f} value={f}>{nombreFuente(f, cartografias, locale)}</option>
            ))}
          </datalist>
        </Campo>
      )}
      <div className="flex flex-col gap-1">
        <span className="text-xs text-fg-subtle">
          {t("territorios.crear.codigosAyuda")}
        </span>
        {codigos.map((c, i) => (
          <div key={i} className="flex gap-1 items-center">
            <input
              className={`${inputCls} w-44`}
              list="esquemas-codigo"
              placeholder={t("territorios.codigos.esquemaEjemplo")}
              value={c.esquema}
              onChange={(ev) => setCodigos(codigos.map((x, j) => (j === i ? { ...x, esquema: ev.target.value } : x)))}
              aria-label={t("territorios.codigos.esquemaDelCodigo")}
            />
            <input
              className={`${inputCls} w-36`}
              placeholder={t("territorios.codigos.codigoEjemplo")}
              value={c.codigo}
              onChange={(ev) => setCodigos(codigos.map((x, j) => (j === i ? { ...x, codigo: ev.target.value } : x)))}
              aria-label={t("territorios.codigos.codigo")}
            />
            <label className="text-xs inline-flex items-center gap-1">
              <input
                type="checkbox"
                checked={c.primario}
                onChange={(ev) => setCodigos(codigos.map((x, j) => (j === i ? { ...x, primario: ev.target.checked } : x)))}
              />
              {t("territorios.codigos.primario")}
            </label>
            <button className="text-xs text-fg-subtle hover:text-fg" onClick={() => setCodigos(codigos.filter((_, j) => j !== i))} aria-label={t("territorios.codigos.quitarCodigo")}>
              ×
            </button>
          </div>
        ))}
        <datalist id="esquemas-codigo">
          {ESQUEMAS.map((e) => <option key={e} value={e} />)}
        </datalist>
        <button className="self-start text-xs text-accent hover:underline" onClick={() => setCodigos([...codigos, { esquema: "", codigo: "", primario: false }])}>
          {t("territorios.codigos.anadirCodigo")}
        </button>
      </div>
      <div>
        <Button
          size="sm"
          variant="primary"
          disabled={!listo || op.ocupado}
          onClick={async () => {
            const r = await op.ejecutar({
              titulo: t("territorios.crear.titulo", { nombre: nombre.trim() }),
              url: `${API}/entidades`,
              method: "POST",
              confirmar: t("territorios.crear.confirmar"),
              body: {
                nombre: nombre.trim(),
                tipo,
                desde: desde || null,
                padre: padreSel?.id ?? null,
                fuente: padreSel ? fuenteSel.trim() : null,
                codigos: validos.map((c) => ({ esquema: c.esquema.trim(), codigo: c.codigo.trim(), primario: c.primario })),
              },
            });
            if (r) onHecho?.();
          }}
        >
          {t("territorios.crear.previsualizar")}
        </Button>
      </div>
    </div>
  );
}

// ── Códigos ─────────────────────────────────────────────────────────────────

function Codigos({ ficha, op }: { ficha: FichaGestion; op: Op }) {
  const t = useT();
  const locale = useLocale();
  const { sel } = useTerritorios();
  const [esquema, setEsquema] = useState("");
  const [codigo, setCodigo] = useState("");
  const [primario, setPrimario] = useState(false);
  const id = ficha.entidad.id;
  return (
    <Seccion titulo={t("territorios.codigos.titulo")}>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-fg-subtle">
            <th className="font-medium py-1">{t("territorios.codigos.esquema")}</th>
            <th className="font-medium">{t("territorios.codigos.codigo")}</th>
            <th className="font-medium">{t("territorios.codigos.vigencia")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {ficha.codigos.map((c) => {
            const v = parseVigencia(c.vigencia);
            const vivo = vigenteEn(v, sel.fecha);
            return (
              <tr key={`${c.esquema}:${c.codigo}`} className={`border-t border-border/60 ${vivo ? "" : "text-fg-subtle"}`}>
                <td className="py-1 font-mono">{c.esquema}</td>
                <td className="font-mono">
                  {c.codigo} {c.primario && <Badge tono="acento">{t("territorios.codigos.primario")}</Badge>}
                </td>
                <td>{textoVigencia(v, locale)}</td>
                <td className="text-right whitespace-nowrap">
                  {vivo && (
                    <button
                      className="text-fg-subtle hover:text-fg mr-2"
                      title={t("territorios.codigos.cerrarAyuda", { fecha: sel.fecha })}
                      onClick={() =>
                        op.ejecutar({
                          titulo: t("territorios.codigos.cerrarTitulo", { codigo: `${c.esquema}:${c.codigo}`, fecha: sel.fecha }),
                          url: `${API}/entidades/${id}/codigos`,
                          method: "DELETE",
                          body: { esquema: c.esquema, codigo: c.codigo, fecha: sel.fecha },
                          directo: true,
                        })
                      }
                    >
                      {t("territorios.codigos.cerrar")}
                    </button>
                  )}
                  <button
                    className="text-danger hover:underline"
                    title={t("territorios.codigos.quitarAyuda")}
                    onClick={() =>
                      op.ejecutar({
                        titulo: t("territorios.codigos.quitarTitulo", { codigo: `${c.esquema}:${c.codigo}` }),
                        url: `${API}/entidades/${id}/codigos`,
                        method: "DELETE",
                        body: { esquema: c.esquema, codigo: c.codigo, fecha: null },
                        peligro: true,
                        confirmar: t("territorios.codigos.quitarConfirmar"),
                      })
                    }
                  >
                    {t("territorios.codigos.quitar")}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="flex flex-wrap gap-1 items-center">
        <input className={`${inputCls} w-44`} list="esquemas-codigo-ficha" placeholder={t("territorios.codigos.esquemaEjemplo")} value={esquema} onChange={(ev) => setEsquema(ev.target.value)} aria-label={t("territorios.codigos.esquema")} />
        <datalist id="esquemas-codigo-ficha">{ESQUEMAS.map((e) => <option key={e} value={e} />)}</datalist>
        <input className={`${inputCls} w-36`} placeholder={t("territorios.codigos.codigoEjemplo")} value={codigo} onChange={(ev) => setCodigo(ev.target.value)} aria-label={t("territorios.codigos.codigoNuevo")} />
        <label className="text-xs inline-flex items-center gap-1">
          <input type="checkbox" checked={primario} onChange={(ev) => setPrimario(ev.target.checked)} /> {t("territorios.codigos.primario")}
        </label>
        <Button
          size="sm"
          disabled={!esquema.trim() || !codigo.trim() || op.ocupado}
          onClick={async () => {
            const r = await op.ejecutar({
              titulo: t("territorios.codigos.anadirTitulo", { codigo: `${esquema.trim()}:${codigo.trim()}` }),
              url: `${API}/entidades/${id}/codigos`,
              method: "POST",
              body: { esquema: esquema.trim(), codigo: codigo.trim(), primario },
              directo: true,
            });
            if (r) {
              setEsquema("");
              setCodigo("");
              setPrimario(false);
            }
          }}
        >
          {t("territorios.codigos.anadir")}
        </Button>
      </div>
    </Seccion>
  );
}

// ── Modelo viejo (espejo) ───────────────────────────────────────────────────

const NIVEL_LEGACY: Record<string, "provincia" | "municipio"> = { "geo.provincia": "provincia", "geo.municipio": "municipio" };

function ModeloViejo({ ficha, op }: { ficha: FichaGestion; op: Op }) {
  const t = useT();
  const qc = useQueryClient();
  const [extra, setExtra] = useState<string | null>(null);
  const [errorExtra, setErrorExtra] = useState<string | null>(null);
  if (ficha.contrapartes == null) return null;
  const conExtra = ficha.contrapartes.find((c) => NIVEL_LEGACY[c.tabla]);
  const nivel = conExtra ? NIVEL_LEGACY[conExtra.tabla] : null;
  return (
    <Seccion
      titulo={t("territorios.espejo.titulo")}
      acciones={
        <Button
          size="sm"
          variant="ghost"
          disabled={op.ocupado}
          title={t("territorios.espejo.reespejarAyuda")}
          onClick={() => op.ejecutar({ titulo: t("territorios.espejo.reespejar"), url: `${API}/entidades/${ficha.entidad.id}/espejar`, method: "POST" })}
        >
          {t("territorios.espejo.reespejar")}
        </Button>
      }
    >
      {ficha.contrapartes.length === 0 ? (
        <p className="text-xs text-fg-subtle">
          {t("territorios.espejo.soloModeloUnico")}
        </p>
      ) : (
        <ul className="text-xs font-mono text-fg-muted">
          {ficha.contrapartes.map((c) => (
            <li key={`${c.tabla}:${c.clave}`}>
              {c.tabla} #{c.clave}
              {c.fuente_id && <span className="text-fg-subtle"> · {c.fuente_id}</span>}
            </li>
          ))}
        </ul>
      )}
      {conExtra && nivel && (
        <div className="flex items-end gap-2">
          <Campo etiqueta={nivel === "provincia" ? t("territorios.espejo.escanos") : t("territorios.espejo.poblacion")}>
            <input
              type="number"
              min={0}
              className={`${inputCls} w-32`}
              value={extra ?? conExtra.extra ?? ""}
              onChange={(ev) => setExtra(ev.target.value)}
            />
          </Campo>
          <Button
            size="sm"
            disabled={extra == null}
            onClick={async () => {
              setErrorExtra(null);
              try {
                await enviar(`/api/admin/ubicaciones`, "PATCH", {
                  nivel,
                  id: Number(conExtra.clave),
                  nombre: ficha.entidad.nombre,
                  extra: extra === "" ? null : Number(extra),
                });
                setExtra(null);
                await qc.invalidateQueries({ queryKey: ["territorios"] });
              } catch (e) {
                setErrorExtra(e instanceof Error ? e.message : t("territorios.comun.errorDesconocido"));
              }
            }}
          >
            {t("territorios.comun.guardar")}
          </Button>
          {errorExtra && <span className="text-xs text-danger">{errorExtra}</span>}
        </div>
      )}
    </Seccion>
  );
}

// ── Cerrar / eliminar ───────────────────────────────────────────────────────

function CicloDeVida({ ficha, op }: { ficha: FichaGestion; op: Op }) {
  const t = useT();
  const locale = useLocale();
  const { sel } = useTerritorios();
  const [fecha, setFecha] = useState(sel.fecha);
  const [cascada, setCascada] = useState(false);
  const e = ficha.entidad;
  const v = parseVigencia(e.vigencia);
  const cerrada = v?.hasta != null;
  return (
    <Seccion titulo={t("territorios.ciclo.titulo")}>
      <p className="text-xs text-fg-muted">
        {t("territorios.ciclo.explicacion")}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Campo etiqueta={t("territorios.ciclo.cerrarEl")}>
          <input type="date" className={inputCls} value={fecha} onChange={(ev) => setFecha(ev.target.value)} />
        </Campo>
        <label className="inline-flex items-center gap-1 text-xs" title={t("territorios.ciclo.cascadaAyuda")}>
          <input type="checkbox" checked={cascada} onChange={(ev) => setCascada(ev.target.checked)} /> {t("territorios.ciclo.cascada")}
        </label>
        <Button
          size="sm"
          variant="danger"
          disabled={cerrada || op.ocupado}
          onClick={() =>
            op.ejecutar({
              titulo: t("territorios.ciclo.cerrarTitulo", { nombre: e.nombre, fecha }),
              url: `${API}/entidades/${e.id}/cerrar`,
              method: "POST",
              body: { fecha, cascada },
              peligro: true,
              confirmar: t("territorios.ciclo.cerrarConfirmar"),
            })
          }
        >
          {t("territorios.ciclo.cerrar")}
        </Button>
        <Button
          size="sm"
          variant="danger"
          disabled={op.ocupado}
          onClick={async () => {
            const r = await op.ejecutar({
              titulo: t("territorios.ciclo.eliminarTitulo", { nombre: e.nombre }),
              url: `${API}/entidades/${e.id}`,
              method: "DELETE",
              peligro: true,
              confirmar: t("territorios.ciclo.eliminarConfirmar"),
              borra: e.id,
            });
            if (r) sel.seleccionar(null);
          }}
        >
          {t("territorios.ciclo.eliminar")}
        </Button>
      </div>
      {cerrada && <p className="text-xs text-fg-subtle">{t("territorios.ciclo.yaCerrada", { vigencia: textoVigencia(v, locale) })}</p>}
    </Seccion>
  );
}

// ── Registro ────────────────────────────────────────────────────────────────

function Cambios({ ficha }: { ficha: FichaGestion }) {
  const t = useT();
  if (!ficha.cambios || ficha.cambios.length === 0) return null;
  return (
    <Seccion titulo={t("territorios.cambios.titulo")}>
      <ul className="text-xs text-fg-muted">
        {ficha.cambios.map((c) => (
          <li key={c.id} className="flex gap-2">
            <span className="text-fg-subtle w-36 shrink-0">{c.en.slice(0, 16)}</span>
            <span className="text-fg w-28 shrink-0">{c.operacion}</span>
            <span className="truncate" title={JSON.stringify(c.params)}>
              {resumenParams(c.params)}
            </span>
            {c.avisos > 0 && <Badge tono="aviso">{t("territorios.cambios.avisos", { count: c.avisos })}</Badge>}
          </li>
        ))}
      </ul>
    </Seccion>
  );
}

function resumenParams(p: Record<string, unknown>): string {
  return Object.entries(p)
    .filter(([, v]) => v != null && v !== "" && !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" · ");
}

