// El lado típico de las secciones censales de España (plan § B.3: √(área / unidades)), con lo que sirve
// `/api/ubicaciones` de la raíz grabada (`fixtures/api/ubicaciones__ambito=id_281531.json`): de él salen
// la rejilla y el recorte del bbox de la capa del encuadre (`core/zoomNav`, fase 3, C11).
import { readFileSync } from "node:fs";
import path from "node:path";
import { ladoNivel } from "@/lib/core/resolucion";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";

const raiz = JSON.parse(
  readFileSync(path.join(__dirname, "fixtures", "api", "ubicaciones__ambito=id_281531.json"), "utf8"),
) as RespuestaUbicaciones;
const secciones = raiz.niveles.reduce((a, b) => (b.nUnidades > a.nUnidades ? b : a));

export const LADO_SECCIONES: number = ladoNivel(secciones.areaKm2, secciones.nUnidades)!;
