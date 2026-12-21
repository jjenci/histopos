/**
 * El dominio electoral (docs/nucleo.md § 8): su manifiesto más lo que aporta al núcleo. Hoy,
 * sus medidas (`descriptores.ts`), sus lentes (`descriptoresLente.ts`), las identidades entre
 * sus campos (`relaciones.ts`), el agregador de su bloque (`agregar.ts`), lo que le hace a su bloque
 * una reasignación (`rereparto.ts`), la marca de una fila
 * con resultado (`tipos.ts`: el color y la sigla del ganador), los ids de sus pestañas
 * (`pestanas.ts`) y, del Inspector, los ids de sus secciones, su selección «Elecciones» y el
 * bloqueo de sus campos en un agregado (`inspector.ts`), y qué se puede hacer mirando una
 * elección (`capacidades.ts`), sus marcas y su cursor en la cinta (`tiempo.ts`), las clasificaciones de los
 * partidos con que arranca la sesión y sus operaciones de escenario (`escenario.ts`: swing,
 * trasvases, reparto y ediciones en `ops.electoral`) y la cartografía de las circunscripciones de la
 * elección activa (`cartografia.ts`). Lo que aporta a la interfaz, con React, va en `ui/index.tsx`.
 */
import { buildClasificacionPactometro, buildClasificacionSistema } from "@/lib/clasificacion";
import type { Dominio } from "@/lib/dominios/tipos";
import { agregarElectoral } from "./agregar";
import { capacidadesElectorales } from "./capacidades";
import { CARTOGRAFIA_ELECTORAL } from "./cartografia";
import { escenarioElectoral } from "./escenario";
import { MEDIDAS_ELECTORALES } from "./descriptores";
import { LENTES_ELECTORALES } from "./descriptoresLente";
import {
  bloqueoEdicionElectoral,
  PRESET_ELECCIONES,
  PRESETS_INSPECTOR_ELECTORALES,
  SECCIONES_ELECTORALES,
} from "./inspector";
import { manifiestoElectoral } from "./manifiesto";
import { PESTANAS_ELECTORALES } from "./pestanas";
import { RELACIONES_ELECTORALES } from "./relaciones";
import { ajustarBloqueElectoral } from "./rereparto";
import { marcaFilaElectoral, sinBloqueElectoral } from "./tipos";
import { CONSULTA_ELECCIONES, marcasTiempoElectoral } from "./tiempo";
import { esperaDeArranqueElectoral } from "./catalogo";
import { eleccionVistaDe } from "./eleccionVista";
// La forma guardada de la B de otra elección (la instala en el núcleo al cargarse; fase 5, P8c1).
import "./comparacion";

export const dominioElectoral: Dominio = {
  ...manifiestoElectoral,
  medidas: MEDIDAS_ELECTORALES,
  lentes: LENTES_ELECTORALES,
  relaciones: RELACIONES_ELECTORALES,
  agregar: agregarElectoral,
  // Lo que hace con su bloque una reasignación: el delta de votos, escaños y participación de un padre
  // que gana o pierde piezas, y la fila sin él (`rereparto.ts`; fase 5, P7c).
  reasignacion: { ajustarBloque: ajustarBloqueElectoral, sinBloque: sinBloqueElectoral },
  marcaFila: marcaFilaElectoral,
  // Los ids de Reparto, Pactos y Editar; sus paneles, en la interfaz del dominio (`ui/index.tsx`).
  pestanas: PESTANAS_ELECTORALES,
  // Del Inspector: sus secciones (los componentes, en `ui/index.tsx`), «Elecciones» mirando una
  // elección y el bloqueo de sus cifras en un agregado.
  seccionesInspector: SECCIONES_ELECTORALES,
  presetsInspector: PRESETS_INSPECTOR_ELECTORALES,
  presetInspector: PRESET_ELECCIONES,
  bloqueoEdicion: bloqueoEdicionElectoral,
  // Una elección sin regla de reparto modelada no se simula ni se edita (Escenarios lo pregunta).
  capacidades: capacidadesElectorales,
  // La cinta: sus convocatorias como marcas y, mirando una elección, el cursor salta de
  // convocatoria en convocatoria (`tiempo.ts`; fase 4, D10). La lista, con la consulta de
  // `useElecciones`; la activa, la que se ve (`eleccionVista.ts`).
  consultaTiempo: CONSULTA_ELECCIONES,
  estadoTiempo: (s) => eleccionVistaDe(s),
  marcasTiempo: marcasTiempoElectoral,
  // Los partidos por espectro (la del sistema, que `useSyncSistemaClasificacion` trae de la BD) y
  // el pactómetro: con el dominio apagado, ninguna (ELL-28).
  clasificaciones: () => [buildClasificacionSistema(), buildClasificacionPactometro()],
  // El lienzo no arranca sin su catálogo: trae las reglas de familia de siglas (P10b).
  esperaDeArranque: esperaDeArranqueElectoral,
  // Sus operaciones de escenario (`ops.electoral`): la procedencia que dejan, qué hereda una
  // derivada (la regla de reparto) y cómo se guarda la participación editada (E18).
  escenario: escenarioElectoral,
  // Las circunscripciones de la elección activa: un nivel bajo su país, pedido por el camino general
  // con su cartografía (`cartografia.ts`; fase 3, C13).
  cartografia: CARTOGRAFIA_ELECTORAL,
};
