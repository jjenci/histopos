"use client";

// GESTOR DE DATOS ACTIVOS — una versión activa en cada momento para toda la app.
//
// Todo lo que decide qué números se ven estaba repartido en cuatro sitios sin
// relación: el dato aquí, el escenario en la cabecera, el periodo en el timeline y
// el proveedor en un sub-selector que solo aparecía cuando había más de uno. Ahora
// hay un único sitio, ordenado por las preguntas que se hace quien analiza:
//
//   1. Dato       — qué se mide (una selección de datos; uno pinta el mapa)
//   2. Recorte    — de qué variante y de qué periodo
//   3. Fuente     — de qué dataset y de qué EDICIÓN de ese dataset
//   4. Escenario  — bajo qué simulación
//   5. Pintado    — cómo se colorea (esto no es el dato, pero es donde se espera)
//
// Al final, lo que el dominio que se mira pone en su hueco (`huecos.gestor`): con una
// elección, los bloques de partidos.
//
// El mapa, la tabla, el inspector, las series y los grupos leen todos de aquí:
// ninguna superficie puede mirar un dato distinto.

import { NIVEL_DATO_PUNTOS } from "@/lib/core/puntos";
import { Layers3, Database, Sigma, Crop, GitBranch, Boxes, Calculator } from "lucide-react";
import { useHuecoDominio } from "@/lib/hooks/useHuecoDominio";
import { useCartografia } from "@/lib/query/useCartografias";
import { lentesOfrecidas, mismaLente, type DescriptorLente } from "@/lib/core/medida";
import { metricaAlElegirLente, metricaCoropleta } from "@/lib/core/datoActivo";
import { useAppStore } from "@/lib/store";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { destacadasDe, destacadaDe } from "@/lib/core/destacadas";
import { useVersionMetaDato } from "@/lib/hooks/useMetaDato";
import { marcasLicencia, puedeDerivar } from "@/lib/core/licencias";
import { periodosElegibles, soloEnNivel } from "@/lib/core/serie";
import { cartografiaDe } from "@/lib/core/cartografia";
import { NIVEL_MUNDO } from "@/lib/core/sujeto";
import { Tooltip } from "@/components/ui/Tooltip";
import { Select } from "@/components/ui/Select";
import { Aviso } from "@/components/ui/Aviso";
import { EtiquetaBeta } from "@/components/ui/EtiquetaBeta";
import { IconoPorId } from "@/components/ui/iconos";
import MetricsPanel from "./MetricsPanel";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { rotuloGuardado } from "@/lib/store/rotulos";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { conMarcas, listaNiveles, nombreNivel, useIndicadoresPintados } from "./pintadoDatos";
import type { DatoActivo, Lens } from "@/lib/store/types";
import {
  agruparPorDataset,
  ofrecidasEnElMapa,
  anadirFuente,
  conEdicion,
  edicionDe,
  type DatasetFuente,
  fuenteDeSourceId,
  fuentesCombinables,
  fuentesDe,
  idFuente,
  moverFuente,
  quitarFuente,
  unidadDeFuente,
} from "@/lib/core/fuentes";
import FuentesDato, { type FilaFuenteVista } from "./FuentesDato";
import SeleccionDatos from "./SeleccionDatos";
import EditorParametro from "./EditorParametro";
import CalculosSeccion from "./calculos/CalculosSeccion";
import SelectorExpresion from "./SelectorExpresion";
import { anioDeEtiqueta } from "@/lib/core/etiquetaPeriodo";
import { CHIP_PULSADO, CHIP_SUELTO, opcionGestor as item } from "@/components/ui/chips";
import {
  clavesPublicadas,
  expresionesDeDataset,
  publicaActiva,
  saltoAlElegirFuente,
} from "@/lib/core/expresionesFuente";

export default function GestorDatosPanel() {
  const t = useT();
  const locale = useLocale();
  const hierarchy = useAppStore((s) => s.hierarchy);
  const lens = useAppStore((s) => s.lens);
  const setLens = useAppStore((s) => s.setLens);
  const simVersions = useAppStore((s) => s.simVersions);
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  const setActiveVersion = useAppStore((s) => s.setActiveVersion);
  const dato = useAppStore((s) => s.dato);
  const setDato = useAppStore((s) => s.setDato);
  // El periodo del dato es tiempo de la vista: lo escribe su único escritor (`setTiempo`).
  const setTiempo = useAppStore((s) => s.setTiempo);
  const nivel = useAppStore((s) => s.nivel);
  const representacion = useAppStore((s) => s.representacion);
  const autocompletar = useAppStore((s) => s.autocompletar);
  const setAutocompletar = useAppStore((s) => s.setAutocompletar);
  const { indicadores, vocabulario, nivelesTerritoriales: territoriales } = useIndicadoresPintados();

  const metrica = dato.metrica;
  // Lo del dominio que se mira (con una elección, los bloques de partidos y cómo volver a sus
  // lentes desde una coropleta). Sin él (un indicador, sin dato), nada: antes los bloques se
  // pintaban siempre y pulsables, mientras la ficha «Codificación» sí los bloqueaba.
  const hueco = useHuecoDominio("gestor");
  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);
  // La cartografía de la vista, por sus capacidades: ¿pinta algún dato?
  const sinDatoEnCartografia = useCartografia(fuenteFronteras)?.dato === "ninguno";

  const codigoSel = metrica?.kind === "indicador" ? metrica.codigo : null;
  const indicadorSel = codigoSel ? indicadores.find((i) => i.codigo === codigoSel) : undefined;
  const esIndicador = !!indicadorSel;

  // Variante activa: la elegida, o la primera del catálogo (la más "total").
  const variantes = indicadorSel?.variantes ?? [];
  const claveDe = (md: Record<string, string>) => JSON.stringify(md, Object.keys(md).sort());
  const varianteActiva = dato.variante ? claveDe(dato.variante) : "";
  const varianteResuelta = variantes[0];

  // Expresiones (moneda, precios, año base, conversión, normalización). Eje
  // ortogonal a la variante: aquella recorta metadata cruda del proveedor.
  // El selector por ejes (`SelectorExpresion`) decide qué enseña; aquí solo hace
  // falta saber si hay algo que elegir.
  const expresiones = indicadorSel?.expresiones ?? [];
  // Las expresiones destacadas del catálogo, de cualquier indicador que las tenga: los chips de
  // atajo. Llegan con el bloque `meta`, quizá después del primer pintado.
  useVersionMetaDato();
  const destacadas = codigoSel ? destacadasDe(codigoSel, locale) : [];
  const destacadaActiva = codigoSel ? destacadaDe(codigoSel, dato.dimensiones, locale) : null;

  // Periodos con dato al NIVEL ACTIVO para la variante en uso. Un dato que solo existe
  // para el mundo (un precio internacional) enseña los suyos. Es la misma lista que
  // ofrece el chip «Tiempo» de la cabecera (`periodosElegibles`).
  const soloMundoSel = soloEnNivel(indicadorSel, NIVEL_MUNDO);
  const periodos = periodosElegibles(indicadorSel, dato.variante, nivel, NIVEL_MUNDO);
  const periodoResuelto = periodos[periodos.length - 1];

  // El nombre del dataset se pinta traducido si no es un nombre propio; se elige por su código.
  const nombreDeDataset = (codigo: string | null, nombre: string) => etiquetaCatalogo("dataset", codigo, "nombre", nombre, locale);
  // Solo las que publican en algún nivel territorial (o la ya elegida): `ofrecidasEnElMapa` (D14). Con
  // los puntos a la vista, también las del nivel de los puntos: ahí sí se ven.
  const ofrecidos = territoriales && representacion === "puntos" ? [...territoriales, NIVEL_DATO_PUNTOS] : territoriales;
  const datasets = ofrecidasEnElMapa(agruparPorDataset(indicadorSel?.fuentes ?? []), ofrecidos, {
    dataset: dato.dataset,
    sourceId: dato.vintage.modo === "fijado" ? dato.vintage.sourceId : null,
  }).map((d) => ({
    ...d,
    nombre: nombreDeDataset(d.codigo, d.nombre),
  }));
  // Licencia de la fuente que está sirviendo el dato (la respuesta de la API, no una
  // deducción del catálogo): `null` = permisiva. Apaga «Completar» y avisa aquí.
  const { licenciaActiva, combinacion, fuenteResuelta, resolucionActiva, periodoActivo } = useDatoActivo();
  // La fuente elegida aquí es una PREFERENCIA: si no cubre el año de la línea
  // temporal, el servidor sirve otra y lo cuenta (`resolucion`). Se avisa aquí, junto
  // al selector, para que elegir un dataset y ver el dato de otro no sea un misterio.
  const sustitucion = resolucionActiva?.explicita ? resolucionActiva.sustitucion : null;
  const nombreDataset = (codigo: string) => datasets.find((d) => d.codigo === codigo)?.nombre ?? codigo;
  const marcasActivas = licenciaActiva ? marcasLicencia(licenciaActiva, undefined, locale) : [];
  const fijado = dato.vintage.modo === "fijado" ? dato.vintage.sourceId : null;
  const datasetActivo =
    datasets.find((d) => d.codigo === dato.dataset) ??
    (fijado ? datasets.find((d) => d.ediciones.some((e) => e.sourceId === fijado)) : undefined);
  const edicionFijada = fijado
    ? datasetActivo?.ediciones.find((e) => e.sourceId === fijado)
    : undefined;
  // Avisos: una edición histórica y un dataset que no cubre el nivel que se mira.
  const usandoHistorico = edicionFijada && edicionFijada.vintageEstado !== "vigente";
  const nivelSinCobertura =
    !soloMundoSel && datasetActivo && datasetActivo.niveles.length > 0 && !datasetActivo.niveles.includes(nivel);
  // Varias fuentes a la vez (`lib/core/fuentes.ts`). La lista vacía es «automático»;
  // la fuente a la que resolvió el servidor es la que se materializa como primaria al
  // añadir la primera extra.
  const listaFuentes = fuentesDe(dato);
  // Contrastando por fuente, la A es la primaria sola: las extras quedan en pausa.
  const comparacionActiva = useAppStore((s) => s.comparacion);
  const contrastandoFuente = comparacionActiva?.eje === "fuente";
  const resuelta = fuenteDeSourceId(indicadorSel?.fuentes ?? [], fuenteResuelta);
  // El año que se mira: una fuente sin dato ese año no se ofrece (no aportaría nada).
  const anioActivo = anioDeEtiqueta(dato.periodo ?? periodoActivo);
  const opcionesFuentes = fuentesCombinables(
    indicadorSel, dato.dimensiones, nivel, listaFuentes[0] ?? resuelta, listaFuentes, anioActivo, locale,
  ).map((o) => ({ ...o, nombre: nombreDeDataset(o.fuente.dataset, o.nombre) }));
  const filasFuentes: FilaFuenteVista[] = listaFuentes.map((f) => {
    const x = edicionDe(datasets, f);
    const id = idFuente(f);
    const c = combinacion?.fuentes.find((r) => r.id === id);
    return {
      id,
      nombre: x?.dataset.nombre ?? id,
      niveles: x?.dataset.niveles ?? [],
      unidad: unidadDeFuente(indicadorSel, dato.dimensiones, nivel, f),
      licencia: c?.licencia ?? x?.edicion.licencia ?? null,
      ediciones: (x?.dataset.ediciones ?? []).map((ed) => ({
        sourceId: ed.sourceId,
        etiqueta: `${ed.vintage ?? ed.sourceId}${ed.vintageEstado && ed.vintageEstado !== "vigente" ? ` · ${t(`panelesDatos.fuentes.vintageEstado.${ed.vintageEstado}`)}` : ""}`,
      })),
      edicion: f.sourceId ?? null,
      ...(c ? { estado: c.estado, recuento: c.recuento, ...(c.motivo ? { motivo: c.motivo } : {}) } : {}),
    };
  });
  // Qué EXPRESIONES publica cada fuente (`lib/core/expresionesFuente.ts`): Maddison da
  // la población solo como «estimación histórica». Con una sola expresión en el
  // indicador no hay nada que contar.
  const nivelExpresion = soloMundoSel ? NIVEL_MUNDO : nivel;
  const hayExpresiones = !!indicadorSel && expresiones.length > 1;
  const expresionesDe = (d: DatasetFuente) =>
    hayExpresiones ? expresionesDeDataset(indicadorSel!, d, dato.dimensiones, nivelExpresion) : [];
  const expresionesFuente = datasetActivo ? expresionesDe(datasetActivo) : [];
  const sinExpresion = new Set(
    datasets
      .filter((d) => {
        const l = expresionesDe(d);
        return l.length > 0 && !publicaActiva(l);
      })
      .map((d) => d.codigo),
  );
  // Elegir una fuente que no publica la expresión activa: si una sola de las suyas es la
  // más parecida, se pasa a ella en el mismo cambio (una entrada en el historial).
  const elegirDataset = (codigo: string | null) => {
    const d = codigo ? datasets.find((x) => x.codigo === codigo) : undefined;
    const salto = d && indicadorSel ? saltoAlElegirFuente(indicadorSel, expresionesDe(d), dato.dimensiones) : undefined;
    setDato({ dataset: codigo, ...(salto ? { dimensiones: salto } : {}) });
  };
  // Toda la lista de una vez: dataset, edición y extras van juntos. El periodo no se
  // toca: la línea temporal es una y cambiar de fuente ya no lo reinicia.
  const aplicarFuentes = (d: DatoActivo) =>
    setDato({ dataset: d.dataset, vintage: d.vintage, fuentesExtra: d.fuentesExtra });

  // Las lentes de las listas, del catálogo. Las que pintan una medida, solo las que admite la
  // cartografía de la vista.
  const { sinMedida, conMedida } = lentesOfrecidas();
  const conMedidaAdmitidas = conMedida.filter((d) => d.admiteCartografia(cartografiaDe(fuenteFronteras)));
  // Activa = la que pinta el mapa: sin coropleta (sin dato, o el resultado electoral).
  const lenteActiva = (l: Lens) => !metricaCoropleta(metrica) && mismaLente(lens, l);
  const elegirLente = (l: Lens) => {
    const m = metricaAlElegirLente(l, metrica);
    if (m !== metrica) setDato({ metrica: m });
    setLens(l);
  };
  const locales = simVersions.filter((v) => v.ambito !== "global");

  return (
    <div className="h-full p-3 flex flex-col gap-4 overflow-y-auto">
      {/* ── 1 · Dato ───────────────────────────────────────────────── */}
      <section className="space-y-1.5">
        <Titulo icon={Database}>{t("panelesDatos.gestor.seccion.dato")}</Titulo>
        {/* La selección de datos activos: varios elegidos, uno en el mapa. La misma
            lista son las columnas de dato de la tabla. */}
        <SeleccionDatos />
        {/* El parámetro del dato del mapa (la sigla del «% de votos»): lo edita lo que registra
            su dominio. */}
        {metrica && <EditorParametro medida={metrica} onChange={(m) => setDato({ metrica: m })} variante="bloque" />}
        {metricaCoropleta(metrica) && (
          <p className="text-2xs text-fg-subtle leading-snug">
            {t(hueco?.claveAyudaCoropleta ?? "panelesDatos.gestor.datoCoropleta")}
          </p>
        )}
        {/* Aquí se elige el dato: es donde hay que decir que estas lindes no lo van a pintar. */}
        {sinDatoEnCartografia && (
          <p className="text-2xs text-fg-subtle leading-snug" data-testid="gestor-sin-indicadores">
            {t("fronterasHist.gestor.sinIndicadores")}
          </p>
        )}
      </section>

      {/* ── 1b · Cálculos: fórmulas compuestas de indicadores (tarea 10) ── */}
      <section className="space-y-1.5" aria-label={t("panelesDatos.gestor.seccion.calculos")}>
        <Titulo icon={Calculator}>{t("panelesDatos.gestor.seccion.calculos")}</Titulo>
        <CalculosSeccion />
      </section>

      {/* ── 2 · Recorte: variante y periodo ────────────────────────── */}
      {esIndicador && (
        <section className="space-y-1.5">
          <Titulo icon={Crop}>{t("panelesDatos.gestor.seccion.recorte")}</Titulo>
          {destacadas.length > 0 && (
            <div className="flex flex-wrap gap-1">
              <Tooltip
                content={t("panelesDatos.gestor.automaticaAyuda")}
                placement="right"
              >
                <button
                  type="button"
                  onClick={() => setDato({ dimensiones: null })}
                  aria-pressed={!dato.dimensiones}
                  className={`rounded px-2 py-1 text-2xs border transition-colors ${
                    !dato.dimensiones ? CHIP_PULSADO : CHIP_SUELTO
                  }`}
                >
                  {t("panelesDatos.gestor.automatica")}
                </button>
              </Tooltip>
              {destacadas.map((d) => (
                <Tooltip key={d.id} content={d.ayuda} placement="right">
                  <button
                    type="button"
                    onClick={() => setDato({ dimensiones: { ...d.dimensiones } })}
                    aria-pressed={destacadaActiva?.id === d.id}
                    className={`rounded px-2 py-1 text-2xs border transition-colors ${
                      destacadaActiva?.id === d.id ? CHIP_PULSADO : CHIP_SUELTO
                    }`}
                  >
                    {d.rotulo}
                  </button>
                </Tooltip>
              ))}
            </div>
          )}
          {indicadorSel && expresiones.length > 1 && (
            // Cómo se expresa el dato (moneda, precios, año base, per cápita): un
            // desplegable por eje. No cambia el indicador, cambia la forma de medirlo.
            <SelectorExpresion
              modo="filas"
              indicador={indicadorSel}
              vocabulario={vocabulario}
              dimensiones={dato.dimensiones}
              nivel={nivelExpresion}
              publicadas={expresionesFuente.length > 0 ? clavesPublicadas(expresionesFuente) : null}
              nombreFuente={datasetActivo?.nombre ?? null}
              onChange={(d) => setDato({ dimensiones: d })}
            />
          )}
          {variantes.length > 1 && (
            <Tooltip content={t("panelesDatos.gestor.varianteAyuda")} placement="right">
              <Select
                className="w-full"
                value={varianteActiva}
                onChange={(e) => {
                  const v = variantes.find((x) => claveDe(x.metadata) === e.target.value);
                  setDato({ variante: v ? v.metadata : null });
                }}
              >
                <option value="">
                  {varianteResuelta
                    ? t("panelesDatos.gestor.varianteAutomaticaCon", { variante: varianteResuelta.label })
                    : t("panelesDatos.gestor.varianteAutomatica")}
                </option>
                {variantes.map((v) => (
                  <option key={v.clave} value={claveDe(v.metadata)}>{v.label}</option>
                ))}
              </Select>
            </Tooltip>
          )}
          <Tooltip content={t("panelesDatos.gestor.periodoAyuda")} placement="right">
            <Select
              className="w-full"
              value={dato.periodo ?? ""}
              onChange={(e) => setTiempo({ tipo: "periodo", periodo: e.target.value || null })}
            >
              <option value="">
                {periodoResuelto
                  ? t("panelesDatos.gestor.periodoAutomaticoCon", { periodo: periodoResuelto })
                  : t("panelesDatos.gestor.periodoAutomatico")}
              </option>
              {[...periodos].reverse().map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </Select>
          </Tooltip>
          {periodos.length === 0 && (
            <p className="text-2xs text-fg-subtle leading-snug">
              {t("panelesDatos.gestor.noPublicaNivel", { nivel: nombreNivel(nivel, locale, hierarchy) })}
            </p>
          )}
        </section>
      )}

      {/* ── 3 · Fuente: dataset y EDICIÓN ──────────────────────────── */}
      {esIndicador && datasets.length > 0 && (
        <section className="space-y-1.5">
          <Titulo icon={Boxes}>
            {listaFuentes.length > 1 ? t("panelesDatos.gestor.seccion.fuentes") : t("panelesDatos.gestor.seccion.fuentePreferida")}
          </Titulo>
          <FuentesDato
            datasets={datasets}
            dataset={dato.dataset}
            fijado={fijado}
            filas={filasFuentes}
            pausadas={contrastandoFuente}
            opciones={opcionesFuentes}
            puedeAnadir={!soloMundoSel}
            expresiones={listaFuentes.length > 1 ? [] : expresionesFuente}
            nivel={nivelExpresion}
            sinExpresion={sinExpresion}
            onExpresion={(d) => setDato({ dimensiones: d })}
            onDataset={elegirDataset}
            onVintage={(sid) => setDato({ vintage: sid ? { modo: "fijado", sourceId: sid } : { modo: "vigente" } })}
            onEdicion={(id, sid) => aplicarFuentes(conEdicion(dato, id, sid))}
            onAnadir={(f) => aplicarFuentes(anadirFuente(dato, f, resuelta))}
            onQuitar={(id) => aplicarFuentes(quitarFuente(dato, id))}
            onMover={(id, delta) => aplicarFuentes(moverFuente(dato, id, delta))}
          />
          {usandoHistorico && (
            <AvisoFuente>
              {conMarcas(t("panelesDatos.gestor.aviso.historica", { vintage: edicionFijada?.vintage ?? "" }))}
            </AvisoFuente>
          )}
          {soloMundoSel && (
            <AvisoFuente>
              {conMarcas(t("panelesDatos.gestor.aviso.mundial"))}
            </AvisoFuente>
          )}
          {sustitucion && resolucionActiva?.usada && (
            <AvisoFuente>
              {conMarcas(
                sustitucion.motivo === "no_cubre_nivel"
                  ? t("panelesDatos.gestor.aviso.sustitucionNivel", {
                      fuente: nombreDataset(sustitucion.de.dataset),
                      nivel: nombreNivel(nivel, locale, hierarchy),
                      usada: nombreDataset(resolucionActiva.usada.dataset),
                    })
                  : sustitucion.motivo === "no_disponible"
                    ? t("panelesDatos.gestor.aviso.sustitucionRetirada", {
                        fuente: nombreDataset(sustitucion.de.dataset),
                        usada: nombreDataset(resolucionActiva.usada.dataset),
                      })
                    : t("panelesDatos.gestor.aviso.sustitucionAnio", {
                        fuente: nombreDataset(sustitucion.de.dataset),
                        anio: resolucionActiva.anio ?? "",
                        usada: nombreDataset(resolucionActiva.usada.dataset),
                      }),
              )}
            </AvisoFuente>
          )}
          {resolucionActiva?.referencia && (
            <AvisoFuente>
              {conMarcas(t("panelesDatos.gestor.aviso.referencia"))}
            </AvisoFuente>
          )}
          {nivelSinCobertura && !sustitucion && (
            <AvisoFuente>
              {t("panelesDatos.gestor.aviso.sinCobertura", {
                nivel: nombreNivel(nivel, locale, hierarchy),
                niveles: listaNiveles(datasetActivo?.niveles ?? [], locale, hierarchy),
              })}
            </AvisoFuente>
          )}
          {marcasActivas.length > 0 && (
            <AvisoFuente>
              {conMarcas(
                t(
                  listaFuentes.length > 1 && !contrastandoFuente
                    ? "panelesDatos.gestor.aviso.licenciaCombinada"
                    : "panelesDatos.gestor.aviso.licencia",
                  { marcas: marcasActivas.join(" · ") },
                ),
              )}
              {licenciaActiva && !puedeDerivar(licenciaActiva) && ` ${t("panelesDatos.gestor.aviso.noDerivable")}`}
            </AvisoFuente>
          )}
        </section>
      )}

      {/* ── 4 · Escenario (en los dos dominios: con un dato, lleva las ediciones) ── */}
      <section className="space-y-1.5">
        <Titulo icon={GitBranch}>{t("panelesDatos.gestor.seccion.escenario")}</Titulo>
        <Tooltip content={t("panelesDatos.gestor.escenarioAyuda")} placement="right">
          <Select
            className="w-full"
            value={activeVersionId}
            onChange={(e) => setActiveVersion(e.target.value)}
          >
            <option value="real">{t("panelesDatos.gestor.escenarioReal")}</option>
            {locales.map((v) => (
              <option key={v.id} value={v.id}>{rotuloGuardado(v.label, locale)}</option>
            ))}
          </Select>
        </Tooltip>
        <p className="text-2xs text-fg-subtle leading-snug">
          {t("panelesDatos.gestor.escenarioGestion")}
        </p>
      </section>

      {/* ── Métricas derivadas ─────────────────────────────────────── */}
      <section className="space-y-1.5">
        <Titulo icon={Sigma}>{t("panelesDatos.gestor.seccion.metricas")}</Titulo>
        <MetricsPanel />
      </section>

      {/* ── 5 · Cómo se pinta ──────────────────────────────────────── */}
      <section className="space-y-1.5">
        <h2 className="text-2xs font-semibold uppercase tracking-wide text-fg-subtle">
          {t("panelesDatos.gestor.seccion.comoColorea")}
        </h2>
        {/* Autocompletado de abajo a arriba: rellena las ubicaciones sin dato propio
            agregando el de sus ubicaciones inferiores, siempre marcado como
            reconstruido. Afecta a mapa, tabla, inspector y grupos a la vez. */}
        {esIndicador && (
          <Tooltip
            content={
              licenciaActiva && !puedeDerivar(licenciaActiva)
                ? t("panelesDatos.gestor.completarNoDerivable")
                : t("procedencia.autocompletarAyuda")
            }
            placement="right"
          >
            <button
              type="button"
              className={item(autocompletar)}
              aria-pressed={autocompletar}
              disabled={!!licenciaActiva && !puedeDerivar(licenciaActiva)}
              onClick={() => setAutocompletar(!autocompletar)}
            >
              <Layers3 className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="flex-1">{t("panelesDatos.gestor.completar")}</span>
            </button>
          </Tooltip>
        )}
        {/* Las lentes salen del catálogo (`lentesOfrecidas`, `lib/core/medida.ts`). Las que no
            pintan ningún dato (el mapa político, Gobierno) se ofrecen siempre, y con un dato
            activo elegirlas lo retira (la coropleta manda sobre la lente). Salvo en el mapa de
            países de una cartografía que no admiten: Gobierno sobre una interpretación, cuyas
            unidades no casan con nada (`lenteParaFuente`). */}
        {sinMedida.map((d) =>
          nivel === "pais" && !d.admiteCartografia(cartografiaDe(fuenteFronteras)) ? null : (
            <OpcionesLente key={d.kind} d={d} activa={lenteActiva} elegir={elegirLente} />
          ),
        )}
        {/* Las que pintan una medida (el resultado electoral) solo sin coropleta: con una el mapa
            es su gradiente y no se usan. Se OCULTAN en vez de dejarse pulsables: pulsarlas no
            cambiaba nada visible. Sin dato sí se ofrecen, y elegir una pone su medida. Las que
            esta cartografía no admite (las electorales sobre fronteras históricas) tampoco se
            ofrecen, y se dice por qué. */}
        {!metricaCoropleta(metrica) && conMedidaAdmitidas.length < conMedida.length && (
          <p className="text-2xs text-fg-subtle leading-snug">
            {t("panelesDatos.gestor.lente.historicoSinLentes")}
          </p>
        )}
        {!metricaCoropleta(metrica) &&
          conMedidaAdmitidas.map((d) => (
            <OpcionesLente key={d.kind} d={d} activa={lenteActiva} elegir={elegirLente} />
          ))}
      </section>

      {/* ── Lo del dominio que se mira (con una elección, los bloques) ── */}
      {hueco && <hueco.Componente />}
    </div>
  );
}

// ── Subcomponentes ──────────────────────────────────────────────────────────

function Titulo({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  children: React.ReactNode;
}) {
  return (
    <h2 className="text-2xs font-semibold uppercase tracking-wide text-fg-subtle flex items-center gap-1.5">
      <Icon className="h-3 w-3 shrink-0" aria-hidden />
      {children}
    </h2>
  );
}

/**
 * Un aviso de la fuente (edición histórica, sustitución, licencia…): en su caja y con icono.
 * La caja va sobre superficie y no sobre un tinte ámbar: en claro, el texto de aviso sobre el
 * tinte se quedaba en ~4:1, por debajo de AA (§4.1).
 */
function AvisoFuente({ children }: { children: React.ReactNode }) {
  return (
    <Aviso tono="warning" compacto className="leading-snug rounded-md border border-warning/40 bg-surface-1 px-2 py-1">
      {children}
    </Aviso>
  );
}


/**
 * Las opciones de una lente en la lista: un botón si no lleva parámetros; si los lleva (los
 * puestos del podio), una fila con su rótulo y un botón por valor. El rótulo lleva la etiqueta
 * «beta» si la lente es de un dominio en beta (Gobierno).
 */
function OpcionesLente({
  d,
  activa,
  elegir,
}: {
  d: DescriptorLente;
  activa: (l: Lens) => boolean;
  elegir: (l: Lens) => void;
}) {
  const t = useT();
  const locale = useLocale();
  if (d.opciones.length === 1) {
    const [l] = d.opciones;
    return (
      <Tooltip content={d.claveAyuda ? t(d.claveAyuda) : null} placement="right">
        <button className={item(activa(l))} aria-pressed={activa(l)} onClick={() => elegir(l)}>
          <IconoPorId id={d.icono} className="h-3.5 w-3.5 shrink-0" />
          {t(d.claveRotulo)}
          <EtiquetaBeta dominio={d.dominio} />
        </button>
      </Tooltip>
    );
  }
  return (
    <div className="flex items-center gap-1 pt-0.5">
      <IconoPorId id={d.icono} className="h-3.5 w-3.5 shrink-0 text-fg-subtle" />
      <span className="text-2xs text-fg-subtle mr-1">
        {t(d.claveRotulo)}
        <EtiquetaBeta dominio={d.dominio} />
      </span>
      {d.opciones.map((l, i) => {
        const active = activa(l);
        return (
          <Tooltip key={i} content={d.ayudaOpcion?.(l, locale)} placement="top">
            <button
              onClick={() => elegir(l)}
              aria-pressed={active}
              className={`flex-1 text-xs rounded-md px-1 py-1 border transition-colors ${
                active
                  ? "bg-accent text-accent-fg border-accent"
                  : "bg-surface-2 text-fg border-border hover:border-border-strong"
              }`}
            >
              {d.rotuloOpcion?.(l, locale) ?? t(d.claveRotulo)}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
