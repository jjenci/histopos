// Trinquete «nada nuevo a medida» (docs/nucleo.md § 9, informe de generalización § 7).
//
// Cinco reglas del plugin propio `nucleo`, todas `no-restricted-syntax` con otro nombre (el mismo
// truco que el plugin `diseno` de eslint.config.mjs: dos bloques que configuran la MISMA regla
// no se suman, el último pisa al primero):
// - `nucleo/literal-indicador`: un código de indicador (o un alias) escrito a mano.
// - `nucleo/literal-nivel`: un nivel territorial escrito a mano.
// - `nucleo/rama-dominio`: una rama por dominio (`dominio === "elecciones"`, `esElectoral`…).
// - `nucleo/literal-electoral` (fase 5, P0): un literal del catálogo electoral escrito a mano —el id
//   de una jurisdicción (`"ES-CD"`), la sigla de un partido (`"PP"`), un método de reparto
//   (`"dhondt"`), la barrera por defecto (`0.03`) o el tamaño y la mayoría del Congreso (`350`,
//   `176`, solo donde deciden: en una comparación o una cuenta, como valor de una propiedad o por
//   defecto)—. Cuenta también DENTRO del módulo electoral: es la deuda que la fase 5 baja a 0 (lo
//   que distingue a una elección pasa a ser dato de la BD: jurisdicción, regla de reparto,
//   vocabulario y partidos).
// - `nucleo/literal-fuente` (fase 6, H0): el id de una fuente o de una cartografía escrito a mano
//   (`"openhistoricalmap"`, `"geoboundaries_cgaz"`…), como cadena, plantilla sin huecos o clave, o
//   entre comillas simples dentro de una plantilla (un SQL: `WHERE source_id = 'cliopatria'`). Fuera
//   de los módulos de dominio (`lib/dominios/**`): lo que distingue a una fuente o a una cartografía
//   es dato del registro (`geo.cartografia`, `raw.raw_sources`) o de su dominio.
//
// Van en error en todo el código de la app salvo en los tests, los diccionarios de i18n y los
// ficheros de `a-medida.json`, la lista de los casos que ya existían. Esa lista solo encoge:
// la genera y la baja `scripts/nucleo/trinquete.mjs`, y la vigilan
// `lib/__tests__/inventarioAMedida.test.ts` (recuento por fichero) y el paso del CI
// `--comprobar-base` (el JSON contra el de `main` antes del push).
//
// Este módulo lo importan eslint.config.mjs, el script y los tests: nada de dependencias pesadas.
import { existsSync, readFileSync } from "node:fs";
import { builtinRules } from "eslint/use-at-your-own-risk";

const leerJson = (url) => JSON.parse(readFileSync(url, "utf8"));

export const URL_VOCABULARIO = new URL("./vocabulario.json", import.meta.url);
export const URL_A_MEDIDA = new URL("./a-medida.json", import.meta.url);

/** Vocabulario de las reglas: códigos de indicador (con alias), niveles, el catálogo electoral y las fuentes. */
export const VOCABULARIO = leerJson(URL_VOCABULARIO);

/** Diccionarios de i18n: el texto de un nivel o un dominio está ahí a propósito. */
export const DICCIONARIOS = ["lib/i18n/es/**", "lib/i18n/en/**"];

/**
 * Lo que cada regla deja fuera además de los tests y los diccionarios: `literal-fuente`, los módulos
 * de dominio (una fuente que solo usa un dominio se nombra en su módulo).
 */
export const FUERA_DE_REGLA = { "literal-fuente": ["lib/dominios/**"] };

/**
 * La lista de casos a medida, `{regla: {fichero: recuento}}`. Si falta, vacía: entonces las
 * reglas saltan en todos los ficheros y el lint se pone en rojo, que es lo que debe pasar.
 */
export function leerAMedida() {
  return existsSync(URL_A_MEDIDA) ? leerJson(URL_A_MEDIDA) : {};
}

/** Alternativa de regex para esquery. Sin `/` (esquery corta la regex en la primera barra). */
function alternativa(lista) {
  for (const v of lista) {
    if (!/^[a-z0-9_]+$/.test(v)) throw new Error(`trinquete: «${v}» no es un código válido`);
  }
  return `^(${lista.join("|")})$`;
}

/**
 * Alternativa de regex para esquery con cualquier texto (siglas como `NA+`, `C'S` o `¡TERUEL EXI`):
 * cada uno escapado. Sin `/` (esquery corta la regex en la primera barra).
 */
export function alternativaEscapada(lista) {
  for (const v of lista) {
    if (!v || v.includes("/") || v.includes("\n")) throw new Error(`trinquete: «${v}» no se puede buscar como literal`);
  }
  return `^(${lista.map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})$`;
}

/** Los tres sitios donde un literal es un literal: cadena, plantilla sin huecos y clave. */
function selectoresLiteral(lista, mensaje, re = alternativa(lista)) {
  return [
    { selector: `Literal[value=/${re}/]`, message: mensaje },
    {
      selector: `TemplateLiteral[expressions.length=0] > TemplateElement[value.raw=/${re}/]`,
      message: mensaje,
    },
    {
      selector: `ObjectExpression > Property[computed=false] > Identifier.key[name=/${re}/]`,
      message: mensaje,
    },
  ];
}

const PIE =
  " Generaliza el núcleo o regístralo en un módulo de dominio (docs/nucleo.md § 9). " +
  "Si el fichero sale de la lista, baja el trinquete: node scripts/nucleo/trinquete.mjs --bajar.";

const MENSAJE_INDICADOR =
  "Código de indicador escrito a mano: es un caso a medida nuevo. Lo que distingue a un " +
  "indicador va en el catálogo (indicadores.catalogo) o en un módulo de dominio." + PIE;
const MENSAJE_NIVEL =
  "Nivel territorial escrito a mano: es un caso a medida nuevo. Lo que distingue a un nivel " +
  "va en la jerarquía (geo.nivel, useHierarchy) o en un módulo de dominio." + PIE;
const MENSAJE_ELECTORAL =
  "Literal del catálogo electoral escrito a mano (jurisdicción, sigla de partido, método de reparto, " +
  "barrera o tamaño de la cámara): es un caso a medida nuevo. Lo que distingue a una elección es dato " +
  "(elections.jurisdiccion, regla_reparto, el vocabulario electoral y los partidos)." + PIE;

/**
 * `nucleo/literal-electoral`: los textos del vocabulario (`VOCABULARIO.electoral`: jurisdicciones,
 * siglas y métodos) en los tres sitios de un literal; la barrera en cualquier sitio; el tamaño y la
 * mayoría de la cámara solo donde deciden (una dimensión de un dibujo, `const H = 176`, no cuenta).
 */
function selectoresElectoral(v) {
  const textos = [...v.jurisdicciones, ...v.siglas, ...v.metodos];
  const deciden = ["BinaryExpression", "LogicalExpression", "AssignmentPattern", "SwitchCase", "Property"];
  return [
    ...selectoresLiteral(textos, MENSAJE_ELECTORAL, alternativaEscapada(textos)),
    ...v.barreras.map((n) => ({ selector: `Literal[value=${n}]`, message: MENSAJE_ELECTORAL })),
    ...v.camaras.map((n) => ({
      selector: `:matches(${deciden.join(",")}) > Literal[value=${n}]`,
      message: MENSAJE_ELECTORAL,
    })),
  ];
}

const MENSAJE_FUENTE =
  "Id de una fuente o de una cartografía escrito a mano: es un caso a medida nuevo. Lo que distingue " +
  "a una fuente es dato del registro (geo.cartografia, raw.raw_sources, world.source, " +
  "hist.interpretation) o va en un módulo de dominio (lib/dominios/)." + PIE;

/**
 * `nucleo/literal-fuente`: los ids del vocabulario (`VOCABULARIO.fuentes.ids`, de la BD) en los tres
 * sitios de un literal y, entre comillas simples, en el texto de una plantilla (un SQL).
 */
function selectoresFuente(v) {
  const re = alternativa(v.ids);
  return [
    ...selectoresLiteral(v.ids, MENSAJE_FUENTE, re),
    { selector: `TemplateElement[value.raw=/'${re.slice(1, -1)}'/]`, message: MENSAJE_FUENTE },
  ];
}

const MENSAJE_DOMINIO =
  "Rama por dominio: es un caso a medida nuevo. Lo que hace un dominio lo aporta su módulo " +
  "registrado en el núcleo; el núcleo no pregunta qué dominio hay." + PIE;

/**
 * Funciones que deciden el dominio: importarlas fuera del módulo es abrir una rama. Las de
 * `lib/core/dominio.ts` (fase 2, E5) y el adaptador binario `useDominio`/`dominioUI` (E16) ya no
 * existen, y se quedan en la lista para que no vuelvan.
 */
export const DECISORES_DOMINIO = [
  "useDominio",
  "dominioUI",
  "dominioDeMetrica",
  "dominioDeVista",
  "dominioEnMapa",
  "dominioDelDato",
  "dominioDeMetricas",
  "esEleccionExtranjera",
];

const COMPARACION = "BinaryExpression[operator=/^[!=]==?$/]";
const LADO_DOMINIO = ["left", "right"]
  .flatMap((lado) => [
    `[${lado}.name=/^dominio$/]`,
    `[${lado}.property.name=/^dominio$/]`,
    `[${lado}.callee.name=/^dominioDe/]`,
  ])
  .join(",");

/** `{regla: [{selector, message}]}`: las opciones de cada `no-restricted-syntax`. */
export const REGLAS_NUCLEO = {
  "literal-indicador": selectoresLiteral(VOCABULARIO.indicadores, MENSAJE_INDICADOR),
  "literal-nivel": selectoresLiteral(VOCABULARIO.niveles, MENSAJE_NIVEL),
  "rama-dominio": [
    { selector: `${COMPARACION} > Literal[value="elecciones"]`, message: MENSAJE_DOMINIO },
    {
      selector: `${COMPARACION}:matches(${LADO_DOMINIO}) > Literal[value="datos"]`,
      message: MENSAJE_DOMINIO,
    },
    { selector: `SwitchCase > Literal.test[value="elecciones"]`, message: MENSAJE_DOMINIO },
    {
      selector: "Identifier[name=/^(esElectoral|esEleccionExtranjera)$/]",
      message: MENSAJE_DOMINIO,
    },
    {
      selector: `ImportSpecifier[imported.name=/^(${DECISORES_DOMINIO.join("|")})$/]`,
      message: MENSAJE_DOMINIO,
    },
  ],
  "literal-electoral": selectoresElectoral(VOCABULARIO.electoral),
  "literal-fuente": selectoresFuente(VOCABULARIO.fuentes),
};

/** El plugin: cada regla es la `no-restricted-syntax` del núcleo con su propio nombre. */
export const PLUGIN_NUCLEO = {
  rules: Object.fromEntries(
    Object.keys(REGLAS_NUCLEO).map((r) => [r, builtinRules.get("no-restricted-syntax")]),
  ),
};

/**
 * Ruta → glob literal. En un glob `[entidad]` es una clase de caracteres y `(es)` un grupo:
 * sin escapar, el fichero se quedaría fuera de la lista sin avisar.
 */
export const escaparGlob = (ruta) => ruta.replace(/[[\]()*?{}!+@]/g, "\\$&");

/**
 * Un bloque de flat config por regla: error en `archivos` salvo en `excluidos`, los
 * diccionarios y los ficheros que la lista permite para ESA regla.
 */
export function bloquesNucleo(aMedida, { archivos, excluidos }) {
  return Object.entries(REGLAS_NUCLEO).map(([regla, opciones]) => ({
    name: `nucleo/${regla}`,
    files: archivos,
    ignores: [
      ...excluidos,
      ...DICCIONARIOS,
      ...(FUERA_DE_REGLA[regla] ?? []),
      ...Object.keys(aMedida[regla] ?? {}).map(escaparGlob),
    ],
    rules: { [`nucleo/${regla}`]: ["error", ...opciones] },
  }));
}
