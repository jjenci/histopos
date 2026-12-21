// Configuración de SERVIDOR de las licencias: la única lectura de `DATAMAPS_MONETIZA`.
//
// `comercial=false` solo corta cuando el sitio monetiza, y «monetiza» no es una
// constante ni prosa de una nota: es una variable de entorno, ausente = apagado.
// El día que se monetice es una línea en el compose y la API deja de servir lo que
// no permite uso comercial (y lo que no consta). Se lee en cada llamada, no al
// cargar el módulo, para que un contenedor efímero con la variable puesta pruebe
// el corte sin reconstruir nada.
//
// Ojo con `Cache-Control: s-maxage` de `/api/indicadores`: cambiar la variable
// exige reiniciar `web` y purgar la caché.

export function monetiza(): boolean {
  return process.env.DATAMAPS_MONETIZA === "1";
}

/**
 * ¿Se sirven las fronteras históricas no comerciales? `DATAMAPS_PERMITIR_NO_COMERCIAL`.
 *
 * Es otra pregunta que `monetiza`, y por eso otra variable: `monetiza` corta los DATOS cuando
 * el sitio cobra, y esto enciende unas CAPAS que hoy no se sirven porque el sitio va a ser
 * público pronto. CShapes 2.0 (CC BY-NC-SA) e Historical Basemaps, cuyo autor pide no usarlo
 * comercialmente. Apagada por defecto y solo `"true"` la enciende: lo que no se ha decidido a
 * propósito se queda fuera. Se lee en cada llamada, como `monetiza`.
 *
 * Si el sitio monetiza, no se sirven aunque esté encendida: empezar a cobrar corta los datos no
 * comerciales, y estas capas lo son por mucho que alguien encendiera la variable antes.
 *
 * Antes de encenderla en un sitio público: el aviso GPL de Historical Basemaps promete un enlace
 * a su código de transformación (`codigo_url` en la 160), y hoy apunta a un repositorio privado.
 */
export function permiteNoComercial(): boolean {
  return process.env.DATAMAPS_PERMITIR_NO_COMERCIAL === "true" && !monetiza();
}

/**
 * La caché de una respuesta con capas no comerciales (`/api/geom`, `/api/geom/fuentes`,
 * `/api/hist/fuentes-entidad`, `/api/procedencia`): la de un solo navegador y corta.
 *
 * Una caché pública no se puede purgar del todo, y la del navegador de nadie: con `s-maxage` de un
 * día y `max-age` de una hora, apagar la variable no retiraba lo ya servido. Al apagarla hay que
 * reiniciar `web`; lo que quede, se va en cinco minutos.
 */
export const CACHE_NO_COMERCIAL = "private, max-age=300";
