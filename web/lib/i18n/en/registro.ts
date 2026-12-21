/**
 * Registra el diccionario inglés. Se importa por su efecto, y solo desde el árbol `/en`
 * (`IdiomaIngles` en cliente, el layout y las rutas de servidor), para que el JavaScript de las
 * páginas en español no lo lleve.
 */
import { en } from ".";
import { registrarDiccionario } from "..";
import { pseudolocalizar } from "../pseudo";

registrarDiccionario("en", process.env.NEXT_PUBLIC_I18N_PSEUDO === "1" ? pseudolocalizar(en) : en);
