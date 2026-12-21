"use client";

import { createElement } from "react";
import { catalogo } from "@/lib/core/medida";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import type { EditorParametroProps } from "@/lib/dominios/tipos";

/**
 * El editor del parámetro de una medida de dominio (la sigla del «% de votos», la elección de un
 * Δ…): el que registra su dominio para su `param` (`InterfazDominio.editoresParametro`). Nada si
 * la medida no lleva parámetro, si es del núcleo (el indicador lo edita quien lo ofrece: el
 * `MetricPicker`, el Gestor) o si su dominio no registra editor. Es lo que pintan el selector de
 * medida, el Gestor y la ficha «Dato», sin saber de qué dominio es la medida.
 *
 * Se pinta con `createElement`, como `IconoPorId`: buscar el componente y escribir `<Editor />`
 * en el render, el compilador de React lo toma por un componente creado al pintar.
 */
export default function EditorParametro(props: EditorParametroProps) {
  const d = catalogo().medida(props.medida.kind);
  const editor = d ? INTERFAZ.editorParametro(d.dominio, d.param) : null;
  return editor ? createElement(editor, props) : null;
}
