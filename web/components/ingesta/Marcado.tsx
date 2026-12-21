import { Fragment, type ReactNode } from "react";

const MARCAS = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)/g;

/**
 * Una frase del diccionario con marcas dentro: `` `código` ``, `**fuerte**` y `[texto](#destino)`.
 * El orden de las palabras cambia de un idioma a otro, así que la frase entera vive en una clave
 * y el marcado va en ella, en vez de partirla en trozos alrededor del `<code>`.
 */
export function Marcado({ texto, claseFuerte, claseEnlace }: { texto: string; claseFuerte?: string; claseEnlace?: string }) {
  const partes: ReactNode[] = [];
  let desde = 0;
  for (const m of texto.matchAll(MARCAS)) {
    const i = m.index;
    if (i > desde) partes.push(texto.slice(desde, i));
    if (m[1] !== undefined) partes.push(<code key={i}>{m[1]}</code>);
    else if (m[2] !== undefined) partes.push(<strong key={i} className={claseFuerte}>{m[2]}</strong>);
    else partes.push(<a key={i} href={m[4]} className={claseEnlace}>{m[3]}</a>);
    desde = i + m[0].length;
  }
  if (desde < texto.length) partes.push(texto.slice(desde));
  return <Fragment>{partes}</Fragment>;
}
