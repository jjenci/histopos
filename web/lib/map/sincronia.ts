import type { Map } from "maplibre-gl";

/**
 * Mantiene dos mapas con la MISMA cámara: lo que se mueve en uno se mueve en el otro.
 * Es lo que hace comparables dos mapas de la misma geometría (ejes tiempo y escenario);
 * en el eje ubicación, con dos sitios distintos, no se usa.
 *
 * El cerrojo evita la realimentación: `jumpTo` en B dispara su `move`, que sin cerrojo
 * volvería a mover A, y así hasta el infinito. Devuelve la función que deshace la
 * sincronía.
 */
export function sincronizarCamaras(a: Map, b: Map): () => void {
  let moviendo = false;
  const seguir = (origen: Map, destino: Map) => () => {
    if (moviendo) return;
    moviendo = true;
    destino.jumpTo({
      center: origen.getCenter(),
      zoom: origen.getZoom(),
      bearing: origen.getBearing(),
      pitch: origen.getPitch(),
    });
    moviendo = false;
  };
  const aSigueB = seguir(b, a);
  const bSigueA = seguir(a, b);
  a.on("move", bSigueA);
  b.on("move", aSigueB);
  // Arranque: el espejo se coloca donde esté el principal.
  bSigueA();
  return () => {
    a.off("move", bSigueA);
    b.off("move", aSigueB);
  };
}
