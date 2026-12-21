/**
 * English dictionary. Same shape as `lib/i18n/es` (tsc enforces it, area by area). Glossary and
 * conventions in `docs/i18n.md`. Imported only from the `/en` tree: see `./registro`.
 */
import type { Diccionario } from "..";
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

export const en: Diccionario = {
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
};
