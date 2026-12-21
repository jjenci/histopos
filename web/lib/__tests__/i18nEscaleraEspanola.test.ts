// Lo que queda de la «escalera española» en los textos del núcleo, los paneles de datos, el mapa y
// el workbench (fase 7, M2 · UI-86, UI-87, UI-89, UI-91): las claves cuyo texto nombra España, una
// comunidad, provincia, municipio o sección censal, las CCAA o una fuente de fronteras concreta.
// Cada una está medida y clasificada (tabla en el informe del paso); este test es un trinquete:
// una clave nueva que nombre la escalera tiene que entrar aquí con su motivo, o mejor, no entrar.
import { describe, expect, it } from "vitest";
import { nucleo } from "@/lib/i18n/es/nucleo";
import { panelesDatos } from "@/lib/i18n/es/panelesDatos";
import { mapa } from "@/lib/i18n/es/mapa";
import { workbench } from "@/lib/i18n/es/workbench";

const ESCALERA =
  /españ|comunidad|provincia|municip|secci[oó]n(es)? censal|\bCCAA\b|\bIGN\b|\bINE\b|\bMIR\b|\bOHM\b|OpenHistoricalMap|Natural Earth/i;

/** Por qué se queda cada una. `electoral`: vocabulario o uso del dominio electoral (M3) o de un
 * fichero vetado; `sin-nivel`: en ese punto no hay etiqueta de nivel servida; `no-identico`: con la
 * etiqueta de la BD el texto de España cambiaría; `respaldo`: ya es plantilla y esto es el respaldo
 * de cuando la jerarquía no nombra el nivel; `fuente`: nombra una fuente por lo que es. */
const QUEDAN: Record<string, "electoral" | "sin-nivel" | "no-identico" | "respaldo" | "fuente"> = {
  "nucleo.proxies.pibNota": "sin-nivel",
  "nucleo.proxies.poblacionNota": "sin-nivel",
  "nucleo.procedencia.niveles.ccaa": "respaldo",
  "nucleo.procedencia.niveles.provincias": "respaldo",
  "nucleo.procedencia.niveles.municipios": "respaldo",
  "nucleo.procedencia.niveles.secciones": "respaldo",
  "nucleo.procedencia.imputadas_one": "sin-nivel",
  "nucleo.procedencia.imputadas_other": "sin-nivel",
  "nucleo.procedencia.imputadasDensidad_one": "sin-nivel",
  "nucleo.procedencia.imputadasDensidad_other": "sin-nivel",
  "nucleo.linaje.creditoBasemap": "fuente",
  "nucleo.eleccion.motivo.municipales": "electoral",
  "nucleo.eleccion.pactos.europeas": "electoral",
  "nucleo.eleccion.regla.barreraMunicipio": "electoral",
  "nucleo.territorios.fuente.ine_cartografia_seccionado": "fuente",
  "nucleo.territorios.fuente.mir_infoelectoral_resultados": "fuente",
  "nucleo.territorios.fuente.ign_cnig_nomenclator": "fuente",
  "nucleo.territorios.fuente.ohm_openhistoricalmap": "fuente",
  "nucleo.territorios.soloLectura": "fuente",
  "nucleo.territorios.avisoFuente": "fuente",
  "nucleo.territorios.mensajeSoloLectura": "fuente",
  "nucleo.inspector.relacion.mesas.descripcion": "electoral",
  "nucleo.inspector.relacion.inferiores.descripcion": "sin-nivel",
  "nucleo.huecosOhm.ayuda.rechazo": "fuente",
  "nucleo.huecosOhm.ayuda.sinLinde": "fuente",
  "nucleo.lindeEditorial.pendiente": "fuente",
  "nucleo.lindeEditorial.enviada": "fuente",
  "panelesDatos.inspector.mesas.grupo": "electoral",
  "panelesDatos.inspector.mesas.seleccionar": "electoral",
  "panelesDatos.series.filtroTitulo": "electoral",
  "panelesDatos.series.comunidades": "electoral",
  "panelesDatos.series.provincias": "electoral",
  "panelesDatos.series.pieProvincias": "electoral",
  "panelesDatos.series.vacio.anadirObjeto": "electoral",
  "panelesDatos.fuentes.fuenteAyuda": "fuente",
  "mapa.controles.zoom.activa": "no-identico",
  "workbench.buscador.placeholder": "no-identico",
  "workbench.fichas.espana": "electoral",
};

function hojas(o: unknown, prefijo = ""): [string, string][] {
  if (typeof o === "string") return [[prefijo, o]];
  if (!o || typeof o !== "object") return [];
  return Object.entries(o).flatMap(([k, v]) => hojas(v, prefijo ? `${prefijo}.${k}` : k));
}

describe("textos con la escalera española (fase 7, M2)", () => {
  it("solo quedan las claves medidas, cada una con su motivo", () => {
    const encontradas = [nucleo, panelesDatos, mapa, workbench]
      .flatMap((area) => hojas(area))
      .filter(([, texto]) => ESCALERA.test(texto))
      .map(([clave]) => clave)
      .sort();
    expect(encontradas).toEqual(Object.keys(QUEDAN).sort());
  });
});
