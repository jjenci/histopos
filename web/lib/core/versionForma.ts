/**
 * VERSIÓN DE FORMA DE LA API (fase 7, R12). Un entero que entra, sumado a la versión de los
 * territorios, en el `gv=` de las URLs cacheables que pide el cliente (`conVersionGeo`,
 * `lib/query/versionGeo.ts`: geometría, ubicaciones, contornos).
 *
 * Esas respuestas se guardan en la caché HTTP del navegador (`max-age` de una hora; más con una CDN).
 * Si un despliegue cambia la FORMA de una de ellas (un campo que se quita, se renombra o cambia de
 * tipo), el navegador seguiría sirviendo la vieja con la misma URL hasta que caduque, y el cliente
 * nuevo no la entendería (C14b: Cliopatria 1500 se quedaba en «Cargando…» tras renombrar un campo).
 *
 * **Se sube en uno cada vez que cambia la forma de una respuesta cacheable que pasa por `gv=`.** Un
 * campo nuevo que el cliente viejo ignora y el nuevo tolera ausente no hace falta. Solo crece: la suma
 * con la versión de los territorios (que también solo crece) no repite un valor ya servido.
 *
 * Fuera de esto, el módulo electoral (`/api/results`, simulador), que no pasa por `gv=`.
 */
export const VERSION_FORMA_API = 1;
