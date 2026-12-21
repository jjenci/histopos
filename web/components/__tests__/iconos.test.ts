import { describe, expect, it } from "vitest";
import { IDS_ICONO, iconoDe } from "@/components/ui/iconos";
import { LENTES_NUCLEO } from "@/lib/core/lentesNucleo";
import { TODOS } from "@/lib/dominios/registro";

// Los descriptores piden su icono por id (`IdIcono`, enmienda 12 de la fase 2: el núcleo no
// importa componentes) y la interfaz lo pinta (`iconoDe`). Ningún descriptor, del núcleo o de un
// dominio del build (encendido o no), pide un icono que la interfaz no sepa pintar.

describe("iconos por id", () => {
  const lentes = [...LENTES_NUCLEO, ...TODOS.flatMap((d) => d.lentes ?? [])];

  it("cada lente con icono pide uno que la interfaz pinta", () => {
    const conIcono = lentes.filter((l) => l.icono !== undefined);
    expect(conIcono.length).toBeGreaterThanOrEqual(6);
    for (const l of conIcono) expect(iconoDe(l.icono), `${l.kind} → ${l.icono}`).not.toBeNull();
  });

  it("un id que no está, o ninguno, no pinta icono", () => {
    expect(iconoDe(undefined)).toBeNull();
    expect(iconoDe("no-existe")).toBeNull();
    expect(iconoDe("toString")).toBeNull();
    expect(IDS_ICONO).toContain("map");
  });
});
