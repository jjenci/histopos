import type { ReactNode } from "react";

const MARCA = /<(b|code)>(.*?)<\/\1>/g;

/**
 * Un texto del diccionario con trozos marcados, `<b>…</b>` o `<code>…</code>`: la frase va entera
 * en una sola clave (el orden de las palabras cambia entre idiomas) y aquí se parte para pintarla.
 * El texto es nuestro; aun así se pinta como texto, sin interpretar nada más que esas marcas.
 */
export function TextoMarcado({ texto, claseNegrita }: { texto: string; claseNegrita?: string }) {
  const partes: ReactNode[] = [];
  let desde = 0;
  for (const m of texto.matchAll(MARCA)) {
    partes.push(texto.slice(desde, m.index));
    partes.push(
      m[1] === "b" ? (
        <b key={m.index} className={claseNegrita}>
          {m[2]}
        </b>
      ) : (
        <code key={m.index}>{m[2]}</code>
      ),
    );
    desde = m.index + m[0].length;
  }
  partes.push(texto.slice(desde));
  return <>{partes}</>;
}
