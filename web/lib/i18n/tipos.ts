/** Tipos del diccionario, en módulo aparte para que cada área de `en/` los use sin ciclos. */

/** La misma forma que `T`, con los valores como `string`: lo que otro idioma tiene que rellenar. */
export type DeepString<T> = { -readonly [K in keyof T]: T[K] extends string ? string : DeepString<T[K]> };

/** Rutas hoja de un diccionario. */
export type Rutas<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Rutas<T[K], `${P}${K}.`>;
}[keyof T & string];

/** Una ruta sin el sufijo de plural. */
export type SinPlural<S extends string> = S extends `${infer B}_${"one" | "other"}` ? B : S;
