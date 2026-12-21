/**
 * Diccionario español: la fuente de verdad de los textos de la interfaz y del núcleo.
 *
 * Claves jerárquicas (`ambito.concepto`). Plurales con sufijos `_one` / `_other`
 * (`Intl.PluralRules`). Interpolación con `{nombre}`. Va partido por áreas para que dos
 * ramas que añaden textos a zonas distintas no choquen: cada área es un fichero aquí y
 * su gemelo en `lib/i18n/en/` (ver `docs/i18n.md`).
 */
import { nucleo } from "./nucleo";
import { datos } from "./datos";
import { dominios } from "./dominios";
import { paneles } from "./paneles";
import { panelesDatos } from "./panelesDatos";
import { explorar } from "./explorar";
import { territorios } from "./territorios";
import { ingestaUi } from "./ingestaUi";
import { admin } from "./admin";
import { analisis } from "./analisis";
import { ingesta } from "./ingesta";
import { legal } from "./legal";
import { mapa } from "./mapa";
import { fronterasHist } from "./fronterasHist";
import { portada } from "./portada";
import { seo } from "./seo";
import { shell } from "./shell";
import { workbench } from "./workbench";

export const es = {
  ...nucleo,
  ...datos,
  ...dominios,
  ...paneles,
  ...panelesDatos,
  ...explorar,
  ...territorios,
  ...ingestaUi,
  ...mapa,
  ...fronterasHist,
  ...analisis,
  ...workbench,
  ...shell,
  ...admin,
  ...ingesta,
  ...legal,
  ...seo,
  ...portada,
} as const;

