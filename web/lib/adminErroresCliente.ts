// ─────────────────────────────────────────────────────────────────────────────
// El mensaje de un error de /api/admin y /api/ingesta, en el idioma de la página.
//
// La API responde siempre en español y esa forma no cambia (`{ error, message, codigo? }`):
// la consumen tests y herramientas. Es el cliente el que traduce al pintar, reconociendo el
// mensaje por su código. Un mismo `error` («conflict») cubre muchos mensajes, de ahí que
// cada regla lleve el patrón del español; el `codigo` (42501, OHM_ESPEJO), cuando lo hay, ya
// lo dice todo.
//
// Lo que no se reconoce sale como llega: el detalle técnico de Postgres (`server_error`, los
// avisos DM* de `geo.gestion_*`) no se traduce. En español no se mira nada: sale el `message`.
//
// Puro, sin `next/server` (por eso no vive en `lib/adminErrores.ts`, que es de servidor).
// ─────────────────────────────────────────────────────────────────────────────

import { localeDelDocumento, t, type ClaveI18n, type Locale } from "@/lib/i18n";
import { mensajeSoloLectura } from "@/lib/core/territorios";

export interface CuerpoError {
  error?: unknown;
  codigo?: unknown;
  message?: unknown;
}

/** Patrón del mensaje en español → su clave y, en orden, el parámetro de cada grupo. */
type Regla = readonly [patron: RegExp, clave: ClaveI18n, parametros?: readonly string[]];

/** Reglas de cada `error`. El prefijo opcional `campo: ` es el que pone `leerCuerpo` a los fallos de zod (vacío si son del cuerpo entero). */
const REGLAS: Readonly<Record<string, readonly Regla[]>> = {
  bad_request: [
    [/^JSON inválido$/, "admin.errores.jsonInvalido"],
    [/^id inválido$/, "admin.errores.idInvalido"],
    [/^El id no es válido$/, "admin.errores.idInvalido"],
    [/^nivel inválido$/, "admin.errores.nivelInvalido"],
    [/^nivel no reasignable$/, "admin.errores.nivelNoReasignable"],
    [/^municipio requiere provincia$/, "admin.errores.municipioRequiereProvincia"],
    [/^falta fuente$/, "admin.errores.faltaFuente"],
    [/^(?:\w*: )?nada que cambiar$/, "admin.errores.nadaQueCambiar"],
    [/^padre inválido$/, "admin.errores.padreInvalido"],
    [/^familia requerida$/, "admin.errores.familiaRequerida"],
    [/^hace falta `id` o `codigo` de la ubicación$/, "admin.errores.faltaUbicacion"],
    [/^(?:\w*: )?con padre hace falta la fuente de la jerarquía$/, "admin.errores.padreSinFuente"],
    [/^(?:\w*: )?origen y destino son la misma fuente$/, "admin.errores.mismaFuente"],
    [/^(?:\w*: )?origen y destino son la misma entidad$/, "admin.errores.mismaEntidad"],
    [/^(?:\w*: )?falta la parte a transferir$/, "admin.errores.faltaParte"],
    [/^tipo desconocido: (.+)$/, "admin.errores.tipoDesconocido", ["tipo"]],
    [/^limite entre 1 y (\d+)$/, "admin.errores.limiteFuera", ["max"]],
    [/^Cambios no válidos$/, "admin.errores.cambiosNoValidos"],
    [/^Registro no válido$/, "admin.errores.registroNoValido"],
    [/^Tipo no válido$/, "admin.errores.tipoNoValido"],
    [/^Relación no válida$/, "admin.errores.relacionNoValida"],
    [/^Petición no válida$/, "admin.errores.peticionNoValida"],
    [/^Objeto no válido$/, "admin.errores.objetoNoValido"],
    [/^Evidencia no válida$/, "admin.errores.evidenciaNoValida"],
    [/^Campo no válido$/, "admin.errores.campoNoValido"],
    [/^Argumentos no válidos$/, "admin.errores.argumentosNoValidos"],
    [/^Falta `entity` o `q`$/, "admin.errores.faltaEntityOQ"],
    [/^Algún parámetro no tiene el formato esperado$/, "admin.errores.parametroFormato"],
    [/^Algún valor no es válido para ese campo\.$/, "admin.errores.valorNoValido"],
    [/^El registro no trae ningún campo$/, "admin.errores.registroVacio"],
    [/^La licencia no puede quedar vacía$/, "admin.errores.licenciaVacia"],
    [/^El comando "(.+)" no existe o está desactivado$/, "admin.errores.comandoNoExiste", ["comando"]],
    [/^El comando no tiene el parámetro "(.+)"$/, "admin.errores.parametroDesconocido", ["param"]],
    [/^Falta el parámetro "(.+)"$/, "admin.errores.parametroFalta", ["param"]],
    [/^"(.+)" tiene que ser un número entero$/, "admin.errores.parametroEntero", ["param"]],
    [/^"(.+)" tiene que ser sí o no$/, "admin.errores.parametroBooleano", ["param"]],
    [/^"(.+)" tiene que ser texto$/, "admin.errores.parametroTexto", ["param"]],
    [/^"(.+)" no es una fuente con adaptador$/, "admin.errores.parametroFuente", ["valor"]],
    [/^"(.+)" no es una opción de "(.+)"$/, "admin.errores.parametroOpcion", ["valor", "param"]],
    [/^El campo "(.+)" no existe en este objeto$/, "admin.errores.campoNoExisteEnObjeto", ["campo"]],
    [/^"(.*)" no es un booleano válido para el campo "(.+)"$/, "admin.errores.filtroBooleano", ["valor", "campo"]],
    [/^"(.*)" no es un entero válido para el campo "(.+)"$/, "admin.errores.filtroEntero", ["valor", "campo"]],
    [/^"(.*)" no es un número válido para el campo "(.+)"$/, "admin.errores.filtroNumero", ["valor", "campo"]],
    [/^"(.*)" no es una fecha válida para el campo "(.+)"$/, "admin.errores.filtroFecha", ["valor", "campo"]],
    [/^"(.*)" no es un identificador válido para el campo "(.+)"$/, "admin.errores.filtroUuid", ["valor", "campo"]],
    [/^limite no es un número$/, "admin.errores.limiteNoNumero"],
    [/^cursor inválido$/, "admin.errores.cursorInvalido"],
    [/^"(.+)" no tiene por qué campo ordenarse$/, "admin.errores.sinOrden", ["objeto"]],
    [/^"(.+)" no declara clave primaria$/, "admin.errores.sinClavePrimaria", ["objeto"]],
    [/^Falta la clave (.+)$/, "admin.errores.faltaClave", ["clave"]],
  ],
  conflict: [
    [/^Otros registros dependen de este; no se puede borrar ni cambiar así\.$/, "admin.errores.otrosDependen"],
    [/^Ya existe un registro con ese valor\.$/, "admin.errores.registroRepetido"],
    [/^Choca en el tiempo con otro registro \(código o relación ya vigente en esas fechas\)\.$/, "admin.errores.chocaEnElTiempo"],
    [/^Tiene familias asignadas; reasígnalas antes de borrar\.$/, "admin.errores.tieneFamilias"],
    [/^Tiene series de datos; no se puede borrar\.$/, "admin.errores.tieneSeries"],
    [/^Es el partido canónico de otras siglas; reasígnalas antes de borrar\.$/, "admin.errores.esCanonico"],
    [/^no se pudo crear$/, "admin.errores.noSePudoCrear"],
    [/^no se pudo actualizar$/, "admin.errores.noSePudoActualizar"],
    [/^no se pudo asignar$/, "admin.errores.noSePudoAsignar"],
    [/^Ya existe un objeto con la clave "(.+)"$/, "admin.errores.objetoRepetido", ["clave"]],
    [/^Ya existe el tipo "(.+)"$/, "admin.errores.tipoRepetido", ["clave"]],
    [/^Ya existe un campo con esa clave en este objeto$/, "admin.errores.campoRepetido"],
    [/^La relación ya estaba cerrada$/, "admin.errores.relacionCerrada"],
    [/^El job ya había terminado$/, "admin.errores.jobTerminado"],
    [/^Una entidad no puede relacionarse consigo misma$/, "admin.errores.relacionConsigo"],
    [/^El tipo de relación "(.+)" no existe$/, "admin.errores.tipoRelacionNoExiste", ["tipo"]],
    [/^El tipo "(.+)" está desactivado$/, "admin.errores.tipoDesactivado", ["tipo"]],
    [
      /^Ya hay una relación "(.+)" abierta desde esta entidad\. Ciérrala antes de crear otra: la cardinalidad es (.+)\.$/,
      "admin.errores.relacionAbiertaDesde", ["tipo", "cardinalidad"],
    ],
    [
      /^Ya hay una relación "(.+)" abierta hacia esta entidad\. Ciérrala antes de crear otra: la cardinalidad es (.+)\.$/,
      "admin.errores.relacionAbiertaHacia", ["tipo", "cardinalidad"],
    ],
    [/^No se puede activar una fuente sin licencia trazable\./, "admin.errores.activarSinLicencia"],
    [/^No se puede activar una fuente con la licencia sin clasificar\./, "admin.errores.activarSinClasificar"],
    [/^Esta fuente está descartada en el catálogo\./, "admin.errores.fuenteDescartada"],
    [
      /^En un objeto mapeado no se puede cambiar (.+): el SQL generado depende de ello\. Hazlo con una migración\.$/,
      "admin.errores.campoProtegido", ["campos"],
    ],
    [/^En un objeto mapeado los campos salen de la tabla real/, "admin.errores.campoMapeado"],
    [/^Ya hay una ejecución de "(.+)" en curso para (.+)$/, "admin.errores.enCursoFuente", ["comando", "fuente"]],
    [/^Ya hay una ejecución de "(.+)" en curso$/, "admin.errores.enCurso", ["comando"]],
  ],
  not_found: [
    [/^El objeto "(.+)" no existe$/, "admin.errores.objetoNoExiste", ["clave"]],
    [/^La fuente "(.+)" no existe$/, "admin.errores.fuenteNoExiste", ["fuente"]],
    [/^La relación no existe$/, "admin.errores.relacionNoExiste"],
    [/^El tipo de relación no existe$/, "admin.errores.tipoRelacionGenericoNoExiste"],
    [/^El campo no existe$/, "admin.errores.campoNoExiste"],
    [/^No se encontró el registro a actualizar$/, "admin.errores.registroNoEncontrado"],
    [/^La observación no existe$/, "admin.errores.observacionNoExiste"],
    [/^ubicación o padre inexistente$/, "admin.errores.ubicacionInexistente"],
    [/^no existe$/, "admin.errores.noExiste"],
  ],
  no_editable: [
    [/^"(.+)" no es editable desde la app\./, "admin.errores.noEditable", ["objeto"]],
    [/^"(.+)" no tiene ningún campo escribible$/, "admin.errores.sinCampoEscribible", ["objeto"]],
    [/^No hay ningún cambio aplicable$/, "admin.errores.sinCambioAplicable"],
    [/^"(.+)" no se puede borrar desde la app$/, "admin.errores.noBorrable", ["objeto"]],
  ],
  filtro_requerido: [[/^Este objeto exige filtrar por (.+) antes de consultar$/, "admin.errores.filtroRequerido", ["campos"]]],
  esquema_pendiente: [
    [/^Faltan migraciones de la BD \((\d+)\+\)\. Ejecuta/, "admin.errores.migracionesEjecuta", ["desde"]],
    [/^Faltan migraciones de la BD \((\d+)\+\)$/, "admin.errores.migraciones", ["desde"]],
  ],
  unavailable: [
    [/^Falta aplicar la migración de gestión de territorios \(132\)/, "admin.errores.falta132"],
    [/^Falta la migración 154/, "admin.errores.falta154"],
  ],
  timeout: [[/^El cálculo del backlog tardó más de 60 s/, "admin.errores.backlogTimeout"]],
};

/** El detalle entre paréntesis es de Postgres y se conserva tal cual. */
const SIN_PERMISO = /^La base de datos no deja al rol de la web \(app_web\) hacer esta escritura(?: \((.*)\))?\. Si debería poder/;

function traducir(cuerpo: CuerpoError, mensaje: string, locale: Locale): string {
  if (cuerpo.codigo === "OHM_ESPEJO") return mensajeSoloLectura(locale);
  if (cuerpo.codigo === "42501") {
    const m = SIN_PERMISO.exec(mensaje);
    if (!m) return mensaje;
    return m[1]
      ? t("admin.errores.sinPermisoDetalle", { detalle: m[1] }, locale)
      : t("admin.errores.sinPermiso", undefined, locale);
  }
  for (const [patron, clave, parametros = []] of REGLAS[String(cuerpo.error)] ?? []) {
    const m = patron.exec(mensaje);
    if (m) return t(clave, Object.fromEntries(parametros.map((nombre, i) => [nombre, m[i + 1]])), locale);
  }
  return mensaje;
}

/**
 * El mensaje de una respuesta fallida. Sin `message`, el `HTTP <status>` de siempre.
 *
 * El idioma, por defecto, de `<html lang>`: se llama desde `queryFn` y `mutationFn`, que corren
 * fuera del render. En un render hay que pasarlo.
 */
export function mensajeDeError(cuerpo: CuerpoError, status: number, locale: Locale = localeDelDocumento()): string {
  const mensaje = typeof cuerpo.message === "string" ? cuerpo.message : "";
  if (!mensaje) return `HTTP ${status}`;
  return locale === "es" ? mensaje : traducir(cuerpo, mensaje, locale);
}
