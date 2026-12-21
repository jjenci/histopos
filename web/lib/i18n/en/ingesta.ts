import type { ingesta as Es } from "../es/ingesta";
import type { DeepString } from "../tipos";

export const ingesta: DeepString<typeof Es> = {
  ingesta: {
    lanzar: {
      motivo: {
        sinComando: "Choose a command first",
        faltan_one: "The required field {campos} is missing",
        faltan_other: "{count} required fields are missing: {campos}",
      },
    },
  },
};
