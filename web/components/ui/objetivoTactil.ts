/**
 * Objetivo táctil de 44 × 44 por debajo de `md` (diseño §4.4 y §8): un `::after` centrado
 * sobre el control, al menos de 44 px de lado, que amplía la zona que recibe el dedo SIN
 * cambiar lo que se ve (ni el tamaño de la caja, ni su borde, ni su foco). Por encima de
 * `md` no se aplica: con ratón basta el mínimo de 24 de WCAG 2.5.8.
 *
 * Va en controles pequeños: `IconButton` (28/32) y las fichas de la cabecera. El control
 * pasa a `relative` solo por debajo de `md`, para no pisar a quien lo posicione.
 *
 * Ojo dentro de un contenedor con scroll: el `::after` que sobresale cuenta como
 * desbordamiento y le daría scroll en el otro eje; ahí el contenedor debe recortar ese eje
 * (ver el carrusel de `FichasVista`).
 */
export const OBJETIVO_TACTIL =
  "max-md:relative max-md:after:absolute max-md:after:left-1/2 max-md:after:top-1/2 " +
  "max-md:after:h-full max-md:after:min-h-11 max-md:after:w-full max-md:after:min-w-11 " +
  "max-md:after:-translate-x-1/2 max-md:after:-translate-y-1/2";
