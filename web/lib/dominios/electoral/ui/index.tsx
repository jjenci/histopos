/**
 * Lo que el dominio electoral aporta a la interfaz (`InterfazDominio`, `lib/dominios/tipos.ts`):
 * las pestañas de la ubicación que solo saben de votos y escaños (Reparto, Pactos y Editar), lo
 * que pone en los huecos de los paneles del núcleo mirando una elección («Bloques» —partidos →
 * bloques— en el clasificador, las Series por elecciones, el reparto de escaños de un grupo en
 * Grupos, las transformaciones globales y las reglas de reparto en Escenarios, los bloques de
 * partidos en el Gestor y, en la barra de la vista, el selector de elección y el nombre de una
 * elección que no se simula en la ficha «Dato»), en el Inspector sus
 * secciones (escaños, partidos, mesas y la última elección de un país), la nota de los votos no
 * sumables de un agregado del Senado y la columna de participación de las listas de ubicaciones,
 * las columnas y el «+ bloques» de la Tabla (`tabla.tsx`), sus plantillas de consulta
 * (`../plantillas.ts`), los editores de los parámetros de sus medidas: sigla, siglas y elección
 * (`EditoresParametro.tsx`), y lo del lienzo: las filas del resultado en la ficha de hover
 * (`../ficha.ts`), las leyendas de sus lentes (`Leyendas.tsx`), el periodo de los avisos (la
 * elección activa, `../periodo.ts`) y los créditos de sus resultados (`../creditos.ts`). Y sus
 * filas en el diff de un escenario: lo que cambian sus operaciones (`CambiosElectorales.tsx`).
 *
 * Va aparte de `dominioElectoral` (`../index.ts`) porque son componentes: ver la cabecera de
 * `lib/dominios/tipos.ts`. Lo junta con el registro `lib/dominios/interfaz.ts`.
 */
import { Handshake, Pencil, PieChart } from "lucide-react";
import { SoloEscritorio } from "@/components/ui/SoloEscritorio";
import { metricaCoropleta } from "@/lib/core/datoActivo";
import type { Fila } from "@/lib/core/fila";
import { useAppStore } from "@/lib/store";
import type { InterfazDominio, NotaInspector, PropsSeccionInspector } from "@/lib/dominios/tipos";
import { consultaDefectoDe } from "../catalogo";
import { eleccionVistaDe } from "../eleccionVista";
import { CREDITOS_ELECTORALES } from "../creditos";
import { fichaElectoral } from "../ficha";
import { nombreFichaDatoElectoral } from "../fichaDato";
import { SECCION_ESCANOS, SECCION_MESAS, SECCION_PARTIDOS, SECCION_ULTIMA_ELECCION } from "../inspector";
import { manifiestoElectoral } from "../manifiesto";
import { PESTANA_EDITAR, PESTANA_PACTOS, PESTANA_REPARTO } from "../pestanas";
import { plantillasElectorales } from "../plantillas";
import { resultadoDe } from "../tipos";
import { EDITORES_ELECTORALES } from "./EditoresParametro";
import { TABLA_ELECTORAL } from "./tabla";
import BloquesGestor from "./BloquesGestor";
import CambiosElectorales from "./CambiosElectorales";
import ClasificadorPartidos from "./ClasificadorPartidos";
import EditorPanel from "./EditorPanel";
import EscenariosElectoral from "./EscenariosElectoral";
import { LEYENDAS_ELECTORALES } from "./Leyendas";
import PactosPanel from "./PactosPanel";
import RepartoGrupos from "./RepartoGrupos";
import RepartoPanel from "./RepartoPanel";
import { ListaPartidos, MesasSeccion, resumenEscanos, TiraEscanos } from "./SeccionesInspector";
import SeccionUltimaEleccion from "./SeccionUltimaEleccion";
import SelectorEleccion from "./SelectorEleccion";
import SeriesElectoral from "./SeriesElectoral";

/** La última elección del país enfocado (con la ficha de otra cosa, lo dice la sección). */
function UltimaEleccion({ ctx }: PropsSeccionInspector) {
  return <SeccionUltimaEleccion codigo={ctx.codigoPais} />;
}

/**
 * La elección que se mira, en la ficha «Dato» (UI-62): país · cámara → elección → vuelta y tier.
 * Sin coropleta (el resultado), elegir una elección es mirarla; con una medida electoral como
 * coropleta (el % de un partido) no se ofrece, porque elegirla la cambiaría por el resultado.
 */
function EleccionFichaDato() {
  const metrica = useAppStore((s) => s.dato.metrica);
  return metricaCoropleta(metrica) ? null : <SelectorEleccion />;
}

/** Un agregado del Senado (tarea 11): sus votos no son la suma de los de dentro. */
function notasElectorales(fila: Fila): readonly NotaInspector[] {
  return resultadoDe(fila)?.votos_sin_sumar
    ? [{ claveRotulo: "panelesDatos.inspector.votosNoSumables", claveTexto: "panelesDatos.inspector.votosNoSumablesNota" }]
    : [];
}

export const interfazElectoral: InterfazDominio = {
  id: manifiestoElectoral.id,
  tabla: TABLA_ELECTORAL,
  // Con los valores por defecto de la jurisdicción de la elección que se mira (catálogo, P10b).
  plantillasConsulta: (ctx) => plantillasElectorales(ctx.locale, consultaDefectoDe(eleccionVistaDe(useAppStore.getState()))),
  editoresParametro: EDITORES_ELECTORALES,
  // Entre el Inspector y la pestaña JSON del núcleo (`orden` 10 y 90).
  paneles: [
    {
      id: PESTANA_REPARTO,
      claveTitulo: "paneles.registro.reparto.titulo",
      claveBlurb: "paneles.registro.reparto.blurb",
      icon: PieChart,
      zona: "ubicacion",
      orden: 20,
      render: () => <RepartoPanel />,
    },
    {
      id: PESTANA_PACTOS,
      claveTitulo: "paneles.registro.pactos.titulo",
      claveBlurb: "paneles.registro.pactos.blurb",
      icon: Handshake,
      zona: "ubicacion",
      orden: 30,
      render: () => <PactosPanel />,
    },
    {
      id: PESTANA_EDITAR,
      claveTitulo: "paneles.registro.editar.titulo",
      claveBlurb: "paneles.registro.editar.blurb",
      icon: Pencil,
      zona: "ubicacion",
      orden: 40,
      // Sin edición por debajo de 1024 px (§8, regla 4).
      render: () => (
        <SoloEscritorio>
          <EditorPanel />
        </SoloEscritorio>
      ),
    },
  ],
  huecos: {
    // Con una elección se clasifican PARTIDOS en bloques, y el hueco se llama «Bloques».
    clasificar: { Componente: ClasificadorPartidos, claveTitulo: "secciones.bloques" },
    series: { Componente: SeriesElectoral },
    // Los escaños de un grupo de ubicaciones: la suma de los suyos o un distrito único (UI-39).
    grupos: { Componente: RepartoGrupos },
    // Las transformaciones globales antes del árbol y las reglas de reparto después; el árbol
    // habla de simulaciones de esta elección y se edita en «Editar» (UI-47).
    escenarios: {
      Componente: EscenariosElectoral,
      claveArbol: "paneles.escenarios.localTitulo",
      claveNuevo: "paneles.escenarios.nuevaSimulacion",
      claveSinCambios: "paneles.escenarios.cambios.sinCambiosElectoral",
    },
    // Los bloques de partidos como transformación global, y cómo volver a las lentes
    // electorales desde una coropleta (UI-43).
    gestor: { Componente: BloquesGestor, claveAyudaCoropleta: "panelesDatos.gestor.datoCoropletaElectoral" },
    // En la barra de la vista: el selector de elección en el editor de la ficha «Dato», el nombre
    // de una elección que no se simula como su valor, y cómo volver a las lentes electorales
    // desde una coropleta en la ficha «Codificación».
    fichaDato: {
      Componente: EleccionFichaDato,
      nombreSinCoropleta: nombreFichaDatoElectoral,
      claveAyudaCoropleta: "workbench.fichas.coropletaElecciones",
    },
  },
  // Su `orden` las intercala con la del núcleo (las inferiores, 40) como estaban: las de la
  // ubicación antes; la del país, entre las del histórico.
  seccionesInspector: {
    [SECCION_ESCANOS]: {
      claveRotulo: "nucleo.inspector.relacion.escanos.label",
      claveDescripcion: "nucleo.inspector.relacion.escanos.descripcion",
      orden: 10,
      resumen: resumenEscanos,
      Componente: TiraEscanos,
    },
    [SECCION_PARTIDOS]: {
      claveRotulo: "nucleo.inspector.relacion.partidos.label",
      claveDescripcion: "nucleo.inspector.relacion.partidos.descripcion",
      orden: 20,
      Componente: ListaPartidos,
    },
    [SECCION_MESAS]: {
      claveRotulo: "nucleo.inspector.relacion.mesas.label",
      claveDescripcion: "nucleo.inspector.relacion.mesas.descripcion",
      orden: 30,
      Componente: MesasSeccion,
    },
    [SECCION_ULTIMA_ELECCION]: {
      claveRotulo: "nucleo.inspector.relacion.ultimaEleccion.label",
      claveDescripcion: "nucleo.inspector.relacion.ultimaEleccion.descripcion",
      orden: 60,
      Componente: UltimaEleccion,
    },
  },
  notasInspector: notasElectorales,
  // Mirando una elección, las listas de ubicaciones llevan la participación de cada una.
  columnasLista: [{ kind: "participacion" }],
  // El lienzo: el resultado de la ubicación en la ficha de hover, las leyendas de sus lentes, la
  // elección como periodo de los avisos y la fuente de sus resultados en los créditos.
  ficha: (fila, ctx) => fichaElectoral(fila, ctx),
  leyendas: LEYENDAS_ELECTORALES,
  creditos: CREDITOS_ELECTORALES,
  // En el diff de un escenario: swing, votos y escaños editados y partidos (E18).
  cambiosEscenario: CambiosElectorales,
};
