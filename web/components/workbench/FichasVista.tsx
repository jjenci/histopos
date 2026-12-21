"use client";

// La barra de la vista: las seis decisiones que definen QUÉ SE ESTÁ MIRANDO —dato,
// ámbito, granularidad, tiempo, codificación y, desde el Bloque 3, con qué se
// compara—, cada una una ficha con su editor.
//
// Antes era una frase corrida en la que tres trozos eran `Select bare` que sí
// escribían en el store y otros tres eran texto informativo, sin que NADA
// distinguiese lo pulsable de lo que no lo era. Aquí toda ficha se pulsa y se edita.
//
// No hay estado nuevo: cada editor llama a las mismas acciones que ya usaban el
// breadcrumb y el gestor de la sección «Datos activos» (`setDato`, `setLens`,
// `setTiempo`, `verNivel`, `drillDown`/`drillUp`). El gestor sigue siendo el
// dueño del dato activo; la ficha es otra vista del mismo estado, no una copia.

import { useId, useMemo, useState, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { useAmbito } from "@/lib/query/useAmbito";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { partidosDeVista } from "@/lib/dominios/electoral/vista";
import { enLaRamaDeLaRaiz } from "@/lib/core/raiz";
import { useElecciones } from "@/lib/dominios/electoral/useElecciones";
import type { OpcionesTiempo } from "@/lib/dominios/tipos";
import { useIndicadores } from "@/lib/query/useIndicadores";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { useEntraAlElegir, usePasosAmbito } from "@/lib/query/territorio/usePasosAmbito";
import { etiquetaDeNivel, nivelesPorDebajo, type Hierarchy } from "@/lib/core/hierarchy";
import { periodosElegibles } from "@/lib/core/serie";
import { NIVEL_MUNDO } from "@/lib/core/sujeto";
import { useEjeTiempo } from "@/lib/query/useEjeTiempo";
import { gruposComparables, type PasoAmbito } from "@/lib/core/pasosAmbito";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { rotuloGuardado } from "@/lib/store/rotulos";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { etiquetaNivel } from "@/lib/map/nombresMapa";
import { textoAnio } from "@/lib/core/historico";
import { lensLabel } from "@/lib/core/lens";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { useCapacidadesDominio } from "@/lib/hooks/useCapacidadesDominio";
import { lentesOfrecidas, mismaLente, type DescriptorLente } from "@/lib/core/medida";
import { nivelAdmiteFuente } from "@/lib/core/vistaHistorica";
import { propsDeshabilitado } from "@/components/ui/deshabilitadoConMotivo";
import { nombreMetrica } from "@/lib/core/nombreMetrica";
import { metricaDelDato } from "@/lib/query/useDatoActivo";
import { etiquetaFuentes } from "@/lib/core/fuentes";
import { useFuentesComparables } from "@/lib/query/useFuentesComparables";
import { useFuentesNombradas } from "@/lib/query/useFuentesNombradas";
import { metricaDeValor, valorDeMetrica } from "@/lib/core/datoValor";
import { medidasDeLenteOfrecidas, metricaAlElegirLente, metricaCoropleta, pintaPorLente } from "@/lib/core/datoActivo";
import { cartografiaDe } from "@/lib/core/cartografia";
import { Popover } from "@/components/ui/Popover";
import { EtiquetaBeta } from "@/components/ui/EtiquetaBeta";
import EditorComparar, { type EditorCompararProps } from "./EditorComparar";
import { nuevaComparacion, type CompareEje } from "@/lib/core/compare";
import { Select } from "@/components/ui/Select";
import { OpcionesDato, nombreDato, useFormulasConDato } from "@/components/panels/SeleccionDatos";
import EditorParametro from "@/components/panels/EditorParametro";
import { useHuecoDominio } from "@/lib/hooks/useHuecoDominio";
import { etiquetaVuelta, opcionesCompararEleccion } from "@/lib/core/eleccion";
import { etiquetaTier } from "@/lib/dominios/electoral/rotulos";
import { coordenadaBATexto } from "@/lib/vista/urlVista";
import { cn } from "@/components/ui/cn";
import { OBJETIVO_TACTIL } from "@/components/ui/objetivoTactil";
import type { Lens, Nivel } from "@/lib/store/types";
import type { Fila } from "@/lib/core/fila";
import type { Miembro } from "@/lib/types";
import { useEleccionVista } from "@/lib/dominios/electoral/useEleccionVista";
import { bDeEleccion, eleccionDeB } from "@/lib/dominios/electoral/comparacion";
import { tierDeResultado, vueltaDeResultado } from "@/lib/dominios/electoral/resultado";

const SIN_MIEMBROS: Miembro[] = [];

export default function FichasVista() {
  const t = useT();
  const locale = useLocale();
  const fuentesNombradas = useFuentesNombradas();
  const comparables = useFuentesComparables();
  const nivel = useAppStore((s) => s.nivel);
  const lens = useAppStore((s) => s.lens);
  const dato = useAppStore((s) => s.dato);
  const setDato = useAppStore((s) => s.setDato);
  const datosSeleccion = useAppStore((s) => s.datosSeleccion);
  const datoEnMapa = useAppStore((s) => s.datoEnMapa);
  const mostrarDatoSeleccion = useAppStore((s) => s.mostrarDatoSeleccion);
  const otrosDatos = datosSeleccion.length - (datoEnMapa === null ? 0 : 1);
  const setLens = useAppStore((s) => s.setLens);
  const eleccionId = useEleccionVista();
  // La vuelta y el tier del resultado que se mira: los de su medida (fase 5, P8a2).
  const vuelta = useAppStore((s) => vueltaDeResultado(s.resultado));
  const tier = useAppStore((s) => tierDeResultado(s.resultado));
  const drillPath = useAppStore((s) => s.drillPath);
  const drillDown = useAppStore((s) => s.drillDown);
  const drillUp = useAppStore((s) => s.drillUp);
  const verNivel = useAppStore((s) => s.verNivel);
  const setWbSeccion = useAppStore((s) => s.setWbSeccion);
  // El eje de comparación (Bloque 3): la sexta decisión de la vista.
  const comparacion = useAppStore((s) => s.comparacion);
  const setComparacion = useAppStore((s) => s.setComparacion);
  const quitarComparacion = useAppStore((s) => s.quitarComparacion);
  const simVersions = useAppStore((s) => s.simVersions);
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  // El eje que se está editando en la ficha antes de elegir la B; arranca en el de la
  // comparación activa, o en tiempo, que es el que sirve en los dos dominios.
  const [ejeEditando, setEjeEditando] = useState<CompareEje | null>(null);

  // La ficha «Ámbito» es una cascada de peldaños que sale de la jerarquía (fase 3, C12a: ya no siete
  // fijos): uno por nivel, de lo más alto a donde se está, cada uno con las unidades de su nivel bajo
  // la elegida en el anterior, de `/api/ubicaciones` para cualquier nivel. El valor de cada peldaño y
  // el nombre de lo que se mira salen de la ubicación en la que se está y de sus antepasados
  // (`usePasosAmbito`), sin listas propias de comunidades ni provincias.
  const { ambito } = useAmbito();
  const territorio = useTerritoryData();
  const { itemsBase } = territorio;
  const partidos = partidosDeVista(territorio);
  const { elecciones } = useElecciones();
  const { indicadores } = useIndicadores();
  const formulas = useFormulasConDato();
  const { hierarchy } = useHierarchy();
  const select = useAppStore((s) => s.select);

  const metrica = dato.metrica;
  // Con su expresión, para nombrarla («PIB PPA per cápita», no «Indicador pib»).
  const metricaConExpresion = metricaDelDato(dato);
  // «Otra simulación» compara con otro escenario de lo que se mira: solo si su dominio dice que se
  // simula (`Dominio.capacidades`; el electoral, una elección con su regla de reparto modelada).
  // Sin dominio, o uno que no declara capacidades, no hay simulación con la que comparar.
  const dominioActivo = useDominioActivo();
  const capacidades = useCapacidadesDominio();
  const simulable = !!dominioActivo?.capacidades && capacidades.simulable;
  // Las lentes de la ficha «Codificación», del catálogo. Las que pintan una medida, solo las que
  // admite la cartografía de la vista (con fronteras históricas no hay lentes electorales).
  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);
  // Lo que el dominio que se mira pone en el editor de la ficha «Dato», bajo el selector de
  // dato (con una elección, cuál: país · cámara → elección → vuelta y tier).
  const huecoDato = useHuecoDominio("fichaDato");
  // Cómo se llama lo que pintan las lentes del dominio, si no es «Escenario» (con una elección que
  // no se simula, ella misma, con su tier y su vuelta): lo dice el hueco, con el estado.
  const nombreSinCoropleta = useAppStore((s) => huecoDato?.nombreSinCoropleta?.({ estado: s, locale }) ?? null);
  const { sinMedida, conMedida } = lentesOfrecidas();
  const conMedidaAdmitidas = conMedida.filter((d) => d.admiteCartografia(cartografiaDe(fuenteFronteras)));
  // Activa = la que pinta el mapa: sin coropleta (sin dato, o el resultado electoral).
  const lenteActiva = (l: Lens) => !metricaCoropleta(metrica) && mismaLente(lens, l);
  const elegirLente = (l: Lens) => {
    const m = metricaAlElegirLente(l, metrica);
    if (m !== metrica) setDato({ metrica: m });
    setLens(l);
  };
  const idMotivoNivel = useId();

  // La otra ubicación de la comparación, para nombrarla por su clave como las del camino.
  const otraUbicacion = comparacion && "ambito" in comparacion.b ? comparacion.b.ambito : null;
  const otras = useMemo(() => (otraUbicacion ? [otraUbicacion] : SIN_MIEMBROS), [otraUbicacion]);
  // Sin opciones: solo los valores de los peldaños y los nombres (las unidades las pide el editor).
  const { pasos, nombreDe } = usePasosAmbito({ conOpciones: false, itemsVista: itemsBase, otras });
  const denominacion = (e: { id: string; denominacion: string }) =>
    etiquetaCatalogo("eleccion", e.id, "denominacion", e.denominacion, locale);
  const nivelPlural = (key: string) => etiquetaNivel(key, etiquetaDeNivel(hierarchy, key, "plur", locale), "plur", locale);
  // Elegir una unidad de un peldaño: se conservan los ancestros de ese nivel (`verNivel`)
  // y se entra en ella (`drillDown`), las mismas dos acciones que el mapa. Una unidad sin
  // nivel por debajo no se puede «entrar», ni una cuyos niveles no valen en el año de un mapa
  // histórico (`useEntraAlElegir`): se enfoca, que es lo único que admite.
  const entraAlElegir = useEntraAlElegir();
  const elegir = async (paso: PasoAmbito, codigo: string) => {
    if (!codigo) {
      // Vaciar un peldaño = quedarse en el de arriba, viendo este nivel entero.
      return verNivel(paso.nivel as Nivel);
    }
    const entra = await entraAlElegir(paso.nivel, codigo);
    verNivel(paso.nivel as Nivel);
    if (entra) drillDown(codigo);
    else select(codigo);
  };
  // «Todo el mundo»: el nivel de la raíz (los países) sin ámbito. `verNivel` sólo conserva los
  // ancestros de los que cuelga el objetivo: pasar antes por el más alto vacía el camino.
  const nivelMundo = hierarchy.raiz?.nivel ?? hierarchy.baseLevel;
  const verTodoElMundo = () => {
    if (hierarchy.baseLevel) verNivel(hierarchy.baseLevel as Nivel);
    if (nivelMundo) verNivel(nivelMundo as Nivel);
  };

  // El nombre de una unidad por su clave (`usePasosAmbito`) o, mientras no llega, el rótulo de su
  // nivel: nunca la clave, ni un nombre que no es el suyo.
  const nombreONivel = (m: Miembro) => nombreDe(m) ?? etiquetaDeNivel(hierarchy, m.nivel, "sing", locale);
  // El nombre de lo que se está mirando: el del peldaño más hondo elegido (la ubicación en la que se
  // está); si su nivel no es un peldaño, el ámbito; sin ninguno, el mundo entero.
  const elegido = [...pasos].reverse().find((p) => p.valor !== null);
  const nombreAmbito = elegido
    ? nombreONivel({ nivel: elegido.nivel, codigo: elegido.valor! })
    : ambito
      ? nombreONivel(ambito)
      : t("workbench.fichas.todoElMundo");

  const niveles = nivelesPorDebajo(hierarchy, drillPath);
  // A dónde sube `drillUp`: el paso anterior del camino o, si no lo hay, la vista entera del nivel del
  // paso: la de la raíz si es de su rama (por la jerarquía, no por ser «un nivel bajo los países»);
  // si no, el mundo. Por su nombre (UI-61: sin el literal «España»).
  const volverA = (() => {
    if (drillPath.length === 0) return null;
    const anterior = drillPath[drillPath.length - 2];
    if (anterior) return nombreONivel(anterior);
    const raiz = hierarchy.raiz;
    return raiz && enLaRamaDeLaRaiz(drillPath[0].nivel, hierarchy)
      ? nombreONivel({ nivel: raiz.nivel, codigo: raiz.codigo })
      : t("workbench.fichas.todoElMundoMinuscula");
  })();
  const eleccion = elecciones.find((e) => e.id === eleccionId);

  // Los periodos son del dato, no de la elección: un indicador tiene su propia
  // serie temporal y es el otro eje de «cuándo».
  const indicador =
    metrica?.kind === "indicador" ? indicadores.find((i) => i.codigo === metrica.codigo) : undefined;
  // La misma lista que ofrece el Gestor (`periodosElegibles`): antes cada uno la
  // sacaba del catálogo a su manera y podían no coincidir.
  const periodos = periodosElegibles(indicador, dato.variante, nivel, NIVEL_MUNDO);
  // Lo que se está viendo de verdad: el año de la línea temporal y, en un dato, el
  // periodo que la fuente sirve para él («2024-M12» cuando se pide 2024). Y el dominio que lleva
  // el cursor, si lo lleva uno (con una elección, el electoral): él configura la ficha «Tiempo».
  const { anio: anioEje, periodoServido, cursor } = useEjeTiempo();
  // La ficha «Tiempo»: un solo editor, configurado por el dominio que lleva el cursor o, sin él,
  // con los periodos que publica el dato (los del Gestor), el más reciente arriba.
  const opcionesTiempo: OpcionesTiempo = cursor
    ? cursor.fichaTiempo(locale)
    : {
        // El año como lo dice la cinta («100 a. C.», no «-100»).
        valor: periodoServido ?? dato.periodo ?? textoAnio(anioEje, locale),
        seleccion: dato.periodo ?? "",
        opciones:
          periodos.length > 0
            ? [
                { valor: "", texto: t("workbench.fichas.periodoAutomatico", { periodo: periodos[periodos.length - 1] }) },
                ...[...periodos].reverse().map((p) => ({ valor: p, texto: p })),
              ]
            : [],
        vacio: t("workbench.fichas.sinPeriodos"),
        elegir: (valor, s) => s.setTiempo({ tipo: "periodo", periodo: valor || null }),
      };

  // Cómo se llama la B, para la ficha. Es la misma regla que la barra del mapa.
  const nombreB = ((): string | null => {
    if (!comparacion) return null;
    const b = comparacion.b;
    // Otro periodo del dominio electoral: otra elección (fase 5, P8c1).
    const otra = eleccionDeB(b);
    if (otra) {
      const e = elecciones.find((x) => x.id === otra.eleccionId);
      const nombre = e ? denominacion(e) : otra.eleccionId;
      // Con su vuelta o su tier, si los dice (una elección de fuera).
      if (!e || (otra.vuelta === undefined && otra.tier === undefined)) return nombre;
      return [nombre, otra.vuelta === 2 ? etiquetaVuelta(2, locale) : null, otra.tier === 2 ? etiquetaTier(e, 2, locale) : null]
        .filter(Boolean)
        .join(" · ");
    }
    if ("periodo" in b) return b.periodo;
    if ("versionId" in b)
      return b.versionId === "real" ? t("workbench.fichas.real") : (simVersions.find((v) => v.id === b.versionId)?.label ?? b.versionId);
    if ("fuente" in b) return comparables.nombreDe(b.fuente);
    return nombreONivel(b.ambito);
  })();
  const ejeFicha: CompareEje = ejeEditando ?? comparacion?.eje ?? "tiempo";

  return (
    // Por debajo de 640 px las fichas son un carrusel que se recorre con el dedo
    // (§8). Por encima no hace falta: si no caben junto a los controles, la cabecera
    // les da una fila entera (`WorkbenchHeader`), y si ni así, se recortan. El
    // carrusel ocupa el alto de su fila y recorta en vertical: el objetivo táctil de
    // cada ficha (44 px) sobresale, y sin eso le daría scroll vertical.
    <div className="flex items-center gap-1 min-w-0 max-sm:h-full max-sm:overflow-x-auto max-sm:overflow-y-hidden max-sm:snap-x">
      <Ficha
        etiqueta={t("workbench.fichas.dato")}
        // El ancla del primer paso del onboarding (§6.3).
        id="dato"
        // El nombre legible del catálogo cuando se conoce; si no, la etiqueta
        // genérica (`Indicador <codigo>`). Importa sobre todo en un enlace frío: el
        // receptor no tiene el catálogo todavía y el código crudo no le dice nada.
        // Con varias fuentes se nombran todas, por prioridad: «Población · Eurostat + INE».
        valor={
          (metricaConExpresion
            ? nombreMetrica(metricaConExpresion, indicadores, locale)
            : pintaPorLente(metrica)
              ? (nombreSinCoropleta ?? t("workbench.fichas.escenario"))
              : t("workbench.fichas.sinDato")) +
          (fuentesNombradas.length > 1 ? ` · ${etiquetaFuentes(fuentesNombradas.map((f) => f.nombre))}` : "") +
          // Los demás datos elegidos, que esperan su turno para el mapa.
          (otrosDatos > 0 ? ` (+${otrosDatos})` : "")
        }
        editor={() => (
          <Editor
            titulo={t("workbench.fichas.queSeMide")}
            pie={
              <AbrirGestor
                onClick={() => setWbSeccion("datos")}
                texto={t("workbench.fichas.abrirGestor")}
              />
            }
          >
            <Select
              className="w-full"
              value={valorDeMetrica(metrica)}
              onChange={(e) => setDato({ metrica: metricaDeValor(e.target.value, partidos, formulas) })}
            >
              <option value="">{t("workbench.fichas.sinDato")}</option>
              {/* Las medidas que pintan las lentes (el resultado electoral), de cada dominio. */}
              {medidasDeLenteOfrecidas(fuenteFronteras).map((d) => (
                <option key={d.kind} value={`met:${d.kind}`}>{d.optionLabel(locale)}</option>
              ))}
              <OpcionesDato indicadores={indicadores} formulas={formulas} />
            </Select>
            {/* Lo del dominio que se mira (con una elección, cuál de cualquier país). */}
            {huecoDato && <huecoDato.Componente />}
            {/* El parámetro del dato (la sigla del «% de votos»): lo edita lo que registra su dominio. */}
            {metrica && (
              <EditorParametro medida={metrica} onChange={(m) => setDato({ metrica: m })} variante="bloque" />
            )}
            {otrosDatos > 0 && (
              // Los datos de la selección, para cambiar cuál pinta el mapa sin ir al
              // gestor. El desplegable de arriba cambia el del mapa.
              <div className="flex flex-col gap-0.5 pt-1 border-t border-border">
                <span className="text-2xs text-fg-subtle uppercase tracking-wide">{t("workbench.fichas.datosElegidos")}</span>
                <div className="flex flex-wrap gap-1">
                  {datosSeleccion.map((d, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => mostrarDatoSeleccion(i)}
                      aria-pressed={datoEnMapa === i}
                      className={cn(
                        "text-2xs rounded border px-1.5 py-0.5",
                        datoEnMapa === i
                          ? "border-accent bg-accent/10 text-fg"
                          : "border-border text-fg-subtle hover:bg-surface-2",
                      )}
                    >
                      {nombreDato(d, indicadores, locale)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Editor>
        )}
      />

      {volverA && (
        <button
          type="button"
          onClick={drillUp}
          // Las migas que lee el gancho del comparador de dos builds (`exponerVista.ts`).
          data-ficha="subir"
          title={t("workbench.fichas.volverA", { destino: volverA })}
          aria-label={t("workbench.fichas.subirAmbito", { destino: volverA })}
          className="shrink-0 rounded-md border border-transparent p-1 text-fg-muted hover:border-border-strong hover:bg-surface-2 hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}

      <Ficha
        etiqueta={t("workbench.fichas.ambito")}
        id="ambito"
        valor={nombreAmbito}
        editor={() => (
          <Editor titulo={t("workbench.fichas.queTrozo")}>
            <button className={opcion(drillPath.length === 0 && nivel === nivelMundo)} onClick={verTodoElMundo}>
              {t("workbench.fichas.todoElMundo")}
            </button>
            <PeldanosAmbito itemsVista={itemsBase} nivelPlural={nivelPlural} nombreONivel={nombreONivel} elegir={elegir} />
          </Editor>
        )}
      />

      <Ficha
        etiqueta={t("workbench.fichas.granularidad")}
        id="granularidad"
        valor={nivelPlural(nivel)}
        editor={(cerrar) => (
          <Editor titulo={t("workbench.fichas.conQueUnidades")}>
            {niveles.map((key) => {
              // Apagada con motivo (D6): las subregiones no existen con una fuente histórica.
              const motivo = nivelAdmiteFuente(key, fuenteFronteras) ? undefined : t("fronterasHist.selector.sinSubregiones");
              return (
                <button
                  key={key}
                  className={cn(opcion(key === nivel), motivo && "cursor-not-allowed text-fg-subtle")}
                  title={motivo}
                  {...propsDeshabilitado(motivo, `${idMotivoNivel}-${key}`, {
                    onClick: () => {
                      verNivel(key as Nivel);
                      // Una elección de una sola opción: el menú se cierra al elegirla.
                      cerrar();
                    },
                  })}
                  aria-pressed={key === nivel}
                >
                  {nivelPlural(key)}
                  {motivo && <span id={`${idMotivoNivel}-${key}`} className="sr-only">{motivo}</span>}
                </button>
              );
            })}
          </Editor>
        )}
      />

      <Ficha
        etiqueta={t("workbench.fichas.tiempo")}
        // Cada dominio tiene SU eje de tiempo: la elección o el periodo de la serie.
        // Enseñar el de elecciones mirando el PIB del FMI era el caso más visible de
        // la mezcla —se ofrecían elecciones españolas para un dato mundial—.
        valor={opcionesTiempo.valor}
        editor={(cerrar) => (
          <Editor titulo={t("workbench.fichas.deCuando")}>
            <EditorTiempo
              opciones={opcionesTiempo}
              onElegir={(valor) => {
                opcionesTiempo.elegir(valor, useAppStore.getState());
                cerrar();
              }}
            />
          </Editor>
        )}
      />

      <Ficha
        etiqueta={t("workbench.fichas.codificacion")}
        valor={metricaConExpresion ? nombreMetrica(metricaConExpresion, indicadores, locale) : lensLabel(lens, locale)}
        editor={() => (
          <Editor titulo={t("workbench.fichas.comoAColor")}>
            {/* Las lentes salen del catálogo (`lentesOfrecidas`, `lib/core/medida.ts`). Las que
                no pintan ningún dato (el mapa político, Gobierno) se ofrecen SIEMPRE: con un dato
                activo elegirlas lo retira (la coropleta manda sobre la lente). Salvo en el mapa
                de países de una cartografía que no admiten: Gobierno vale con OHM, pero no con
                una interpretación, cuyas unidades no casan con nada. */}
            {sinMedida.map((d) =>
              nivel === nivelMundo && !d.admiteCartografia(cartografiaDe(fuenteFronteras)) ? null : (
                <OpcionesLente key={d.kind} d={d} activa={lenteActiva} elegir={elegirLente} />
              ),
            )}
            {/* Las que pintan una medida solo aplican sin dato: con un dato concreto el mapa es
                una coropleta y la lente es estado muerto. Antes se pintaban siempre,
                deshabilitadas, incluso mirando un indicador —enseñar «Ganador» y «Podio»
                apagados junto al PIB no informa de nada—. Las que esta cartografía no admite
                (las electorales sobre fronteras históricas) se ocultan, con su motivo. */}
            {metricaCoropleta(metrica) ? (
              <p className="text-2xs leading-snug text-fg-subtle">
                {t(huecoDato?.claveAyudaCoropleta ?? "workbench.fichas.coropleta")}
              </p>
            ) : (
              <>
                {conMedidaAdmitidas.length < conMedida.length && (
                  <p className="text-2xs leading-snug text-fg-subtle">
                    {t("workbench.fichas.sinLentesHistorico")}
                  </p>
                )}
                {conMedidaAdmitidas.map((d) => (
                  <OpcionesLente key={d.kind} d={d} activa={lenteActiva} elegir={elegirLente} />
                ))}
              </>
            )}
          </Editor>
        )}
      />

      <Ficha
        etiqueta={t("workbench.fichas.comparar")}
        id="comparar"
        valor={
          comparacion && "fuente" in comparacion.b && nombreB
            ? t("workbench.fichas.compararFuentes", {
                a: comparables.a?.nombre ?? t("workbench.fichas.principal"),
                b: nombreB,
              })
            : nombreB
              ? t("workbench.fichas.compararCon", { nombre: nombreB })
              : "—"
        }
        editor={() => (
          <EditorCompararUbicaciones
            itemsVista={itemsBase}
            hierarchy={hierarchy}
            comparacion={comparacion}
            // Comparar en el tiempo (fuera de D10): por la coordenada del dominio que lleva el
            // cursor (la elección) o por el periodo del dato.
            tiempoPor={cursor ? "eleccion" : "periodo"}
            simulable={simulable}
            eje={ejeFicha}
            onEje={setEjeEditando}
            elecciones={elecciones.map((e) => ({ id: e.id, nombre: denominacion(e) }))}
            opcionesB={opcionesCompararEleccion(elecciones, eleccion, vuelta, tier, etiquetaTier, locale)?.map((o) => {
              const b = bDeEleccion(o.b);
              return { id: coordenadaBATexto(b) ?? o.b.eleccionId, nombre: o.nombre, b };
            })}
            bDeEleccion={(id) => bDeEleccion({ eleccionId: id })}
            eleccionActiva={eleccionId}
            periodos={periodos}
            periodoActivo={dato.periodo}
            simulaciones={simVersions
              .filter((v) => v.ambito !== "global")
              .map((v) => ({ id: v.id, nombre: rotuloGuardado(v.label, locale) }))}
            versionActiva={activeVersionId}
            fuentes={comparables.candidatas}
            onComparar={(b) => setComparacion(nuevaComparacion(b, comparacion?.modo ?? "lado_a_lado"))}
            onModo={(modo) => comparacion && setComparacion({ ...comparacion, modo })}
            onQuitar={() => {
              quitarComparacion();
              setEjeEditando(null);
            }}
          />
        )}
      />
    </div>
  );
}

// ── Subcomponentes ──────────────────────────────────────────────────────────

/**
 * Los peldaños de la ficha «Ámbito» con sus unidades. Montado solo con el editor abierto: es entonces
 * cuando se piden las unidades de cada peldaño (`usePasosAmbito` con opciones).
 */
function PeldanosAmbito({
  itemsVista,
  nivelPlural,
  nombreONivel,
  elegir,
}: {
  itemsVista: readonly Fila[];
  nivelPlural: (nivel: string) => string;
  nombreONivel: (m: Miembro) => string;
  elegir: (paso: PasoAmbito, codigo: string) => void;
}) {
  const t = useT();
  const { pasos } = usePasosAmbito({ conOpciones: true, itemsVista });
  const opcion = (o: { codigo: string; nombre: string }) => (
    <option key={o.codigo} value={o.codigo}>
      {o.nombre}
    </option>
  );
  return (
    // `Select` envuelve el <select> en un span inline: sin estirar el span, el `w-full` sólo llena el
    // span y cada peldaño medía lo que su texto.
    <div className="grid gap-1.5 [&>span]:flex">
      {pasos.map((paso) => {
        // La elegida, aunque su lista aún no haya llegado: el desplegable la enseña desde el principio.
        const fuera =
          paso.valor !== null && !paso.opciones.some((o) => o.codigo === paso.valor)
            ? [{ codigo: paso.valor, nombre: nombreONivel({ nivel: paso.nivel, codigo: paso.valor }) }]
            : [];
        // Con el padre heredado, la lista entera: primero las de su padre; luego las demás.
        const padreDelGrupo = paso.delPadre !== undefined ? paso.padre : null;
        return (
          <Select
            key={paso.nivel}
            className="w-full"
            value={paso.valor ?? ""}
            disabled={fuera.length + paso.opciones.length === 0}
            title={nivelPlural(paso.nivel)}
            data-peldano={paso.nivel}
            onChange={(e) => void elegir(paso, e.target.value)}
          >
            <option value="">{paso.etiqueta}…</option>
            {fuera.map(opcion)}
            {padreDelGrupo ? (
              <>
                <optgroup label={nombreONivel(padreDelGrupo)}>{paso.opciones.slice(0, paso.delPadre).map(opcion)}</optgroup>
                <optgroup label={t("workbench.fichas.enOtrosSitios")}>{paso.opciones.slice(paso.delPadre).map(opcion)}</optgroup>
              </>
            ) : (
              paso.opciones.map(opcion)
            )}
          </Select>
        );
      })}
    </div>
  );
}

/**
 * El editor de «Comparar» con las ubicaciones con las que se puede comparar (UI-59): las de los
 * peldaños de la ficha «Ámbito», de cualquier nivel y país (`gruposComparables`). Las unidades se piden
 * solo con el eje «otra ubicación» a la vista.
 */
function EditorCompararUbicaciones({
  itemsVista,
  hierarchy,
  ...p
}: Omit<EditorCompararProps, "ubicaciones"> & { itemsVista: readonly Fila[]; hierarchy: Hierarchy }) {
  const locale = useLocale();
  const nivel = useAppStore((s) => s.nivel);
  // Las del nivel de la vista, del servidor: con una comparación hecha, sus filas pueden no ser las de su
  // nivel (las provincias se colapsan en sus comunidades) y la elegida desaparecería del desplegable.
  const { pasos, unidadesVista } = usePasosAmbito({ conOpciones: p.eje === "ubicacion", itemsVista, unidadesDeLaVista: true });
  const ubicaciones = useMemo(
    () => gruposComparables(hierarchy, pasos, { nivel, unidades: unidadesVista }, locale),
    [hierarchy, pasos, nivel, unidadesVista, locale],
  );
  return <EditorComparar {...p} ubicaciones={ubicaciones} />;
}

/** Una decisión de la vista: se lee de un vistazo y se pulsa para cambiarla. */
function Ficha({
  etiqueta,
  valor,
  editor,
  id,
}: {
  etiqueta: string;
  valor: string;
  /**
   * Para encontrarla desde fuera (`data-ficha`): el onboarding se ancla a la ficha Dato, y el
   * gancho del comparador de dos builds lee Dato, Ámbito y Granularidad.
   */
  id?: string;
  /** Recibe con qué cerrar el menú: el editor de una sola elección lo cierra al elegir. */
  editor: (cerrar: () => void) => ReactNode;
}) {
  const t = useT();
  return (
    <Popover placement="bottom" content={editor}>
      <button
        type="button"
        data-ficha={id}
        title={`${etiqueta}: ${valor}`}
        // Las cinco fichas no tenían NI UN aria-label: un lector de pantalla leía
        // dos textos sueltos («DATO», «PIB per cápita») sin decir que eran un
        // control ni qué hacía. `Popover` ya pone `aria-expanded` por su cuenta.
        aria-label={t("workbench.fichas.nombreFicha", { etiqueta, valor })}
        className={cn(
          "group flex items-baseline gap-1.5 min-w-0 max-sm:shrink-0 max-sm:snap-start max-w-[13rem] rounded-md border border-transparent px-1.5 py-0.5 hover:border-border-strong hover:bg-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent transition-colors",
          // Una ficha mide ~22 px de alto; con el dedo, 44 (§4.4).
          OBJETIVO_TACTIL,
        )}
      >
        {/* La etiqueta no encoge (se recorta antes el valor), pero nunca pasa del ancho de
            la ficha: a 11 px (§4.3) desbordaba sobre la de al lado («GRANULARIDADTIEMPO»). */}
        <span className="shrink-0 max-w-full truncate text-2xs uppercase tracking-wide text-fg-subtle">
          {etiqueta}
        </span>
        <span data-ficha-valor className="truncate text-xs font-medium text-fg">
          {valor}
        </span>
      </button>
    </Popover>
  );
}

function Editor({
  titulo,
  children,
  pie,
}: {
  titulo: string;
  children: ReactNode;
  pie?: ReactNode;
}) {
  return (
    <div className="w-64 space-y-1.5">
      <p className="text-2xs uppercase tracking-wide text-fg-subtle">{titulo}</p>
      {children}
      {pie}
    </div>
  );
}

/**
 * El editor de la ficha «Tiempo»: uno solo, configurado con sus opciones (`OpcionesTiempo`: las del
 * dominio que lleva el cursor —las elecciones— o los periodos del dato). Sin opciones y con un texto
 * para ese caso, el texto; si no, el desplegable.
 */
function EditorTiempo({ opciones, onElegir }: { opciones: OpcionesTiempo; onElegir: (valor: string) => void }) {
  if (opciones.opciones.length === 0 && opciones.vacio !== null) {
    return <p className="text-2xs leading-snug text-fg-subtle">{opciones.vacio}</p>;
  }
  return (
    <Select className="w-full" value={opciones.seleccion} onChange={(e) => onElegir(e.target.value)}>
      {opciones.opciones.map((o) => (
        <option key={o.valor} value={o.valor}>
          {o.texto}
        </option>
      ))}
    </Select>
  );
}

/**
 * Las opciones de una lente en la ficha: un botón si no lleva parámetros; si los lleva (los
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
      <button className={opcion(activa(l))} aria-pressed={activa(l)} onClick={() => elegir(l)}>
        {t(d.claveRotulo)}
        <EtiquetaBeta dominio={d.dominio} />
      </button>
    );
  }
  return (
    <div className="flex items-center gap-1">
      <span className="text-2xs text-fg-subtle pr-1">
        {t(d.claveRotulo)}
        <EtiquetaBeta dominio={d.dominio} />
      </span>
      {d.opciones.map((l, i) => (
        <button key={i} className={cn(opcion(activa(l)), "flex-1 justify-center")} onClick={() => elegir(l)}>
          {d.rotuloOpcion?.(l, locale) ?? t(d.claveRotulo)}
        </button>
      ))}
    </div>
  );
}

function AbrirGestor({ onClick, texto }: { onClick: () => void; texto: string }) {
  return (
    <button
      className="text-left text-2xs leading-snug text-fg-subtle underline decoration-dotted underline-offset-2 hover:text-fg"
      onClick={onClick}
    >
      {texto}
    </button>
  );
}

function opcion(activa: boolean): string {
  return cn(
    "w-full flex items-center gap-2 text-left text-xs rounded-md px-2 py-1.5 border transition-colors",
    activa
      ? "bg-accent text-accent-fg border-accent"
      : "bg-surface-2 text-fg border-border hover:border-border-strong",
  );
}
