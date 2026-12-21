<!--
BORRADOR para revisar con un profesional. No es asesoramiento jurídico.
Marcadores: {{NOMBRE_PRODUCTO}} {{TITULAR}} {{CONTACTO}} {{LICENCIA_VALOR_ANADIDO}}
Los marcadores y los comentarios «pendiente» señalan lo que hay que decidir o revisar antes de publicar.
Generado desde la BD: la CABECERA que lleva cada fichero (cuadro «Cabecera propuesta»); la regla de
combinación es lógica de flags, no dato. Nada de esto está implementado: hoy los exports
(CSV, GeoJSON, PNG) llevan los créditos y la marca (CC BY-SA)/(ODbL), pero NO declaran licencia.
-->

# Licencia de las exportaciones

Puedes exportar la vista que tienes delante en tres formatos: **CSV** (los números), **GeoJSON**
(la geometría con los números) y **PNG** (el mapa). Cada fichero lleva dentro de qué fuentes sale. Esta
página dice **bajo qué licencia puedes usarlo**.

## Lo esencial

1. **No somos dueños de los datos.** Cada fichero reúne datos de varias fuentes, y cada una
   exige lo suyo. Lo mínimo que se mantiene siempre es **citar la fuente**, tal como aparece
   en el fichero.
2. **Lo nuestro es la selección y el formato.** Lo que añade {{NOMBRE_PRODUCTO}} (qué filas,
   qué columnas, cómo se calcula y se presenta) se ofrece bajo {{LICENCIA_VALOR_ANADIDO}}
   <!-- pendiente: sin decidir; que sea compatible con la más restrictiva de las fuentes -->.
3. **La licencia más restrictiva de las fuentes manda.** Se decide por los cuatro indicadores
   de cada fuente (ver [Licencias y créditos](licencias-y-creditos.md)).

## Qué licencia lleva tu fichero

> **Pendiente de confirmar con el asesor (compatibilidad de licencias y alcance de «modificar»).** La tabla siguiente es una
> *hipótesis de trabajo*, no una afirmación jurídica: no se publica hasta que la revise.


| Si el fichero incluye… | Lo puedes usar así |
|---|---|
| Solo fuentes de atribución (CC BY, reutilización del sector público, dominio público…) | Libremente, incluso con fines comerciales, **citando cada fuente** y diciendo si has modificado los datos. Cada proveedor puede añadir condiciones propias (fecha de actualización, no sugerir apoyo…): están en su licencia |
| Algún dato **CC BY-SA** (marca «(CC BY-SA)» en los créditos) | {{PENDIENTE_ASESOR: ¿el fichero se entrega bajo CC BY-SA 4.0 y quien lo reutiliza debe mantener la misma licencia y los créditos?}} |
| Algún dato **ODbL** (marca «(ODbL)») | {{PENDIENTE_ASESOR: ¿ODbL 1.0 para los datos? ¿Qué obligaciones hay sobre una base derivada y sobre un mapa o imagen producidos a partir de ella?}} |
| **CC BY-SA y ODbL a la vez** | {{PENDIENTE_ASESOR: ¿son compatibles CC BY-SA y ODbL en un solo fichero? Si no, ¿se bloquea, se avisa o se separa?}} {{REGLA_MEZCLA_SA_ODBL}} |
| Una fuente con **sin uso comercial** | No se sirve mientras el servicio cobre. Fuera de eso, **no la uses con fines comerciales** (lo dice la propia licencia de la fuente; lo hace cumplir `DATAMAPS_MONETIZA`) |
| Una fuente **no derivable** | El fichero lleva el valor sin tratar. {{PENDIENTE_ASESOR: ¿colorear, clasificar o exportar el valor junto a otras columnas es «modificar»?}} Sumarlo, combinarlo o calcular con él lo bloquea la app |
| Una fuente **por confirmar** | Úsala con cuidado: aún no hemos comprobado su licencia original |

## Qué lleva dentro cada formato

- **CSV**: arriba, líneas que empiezan por `#` con las fuentes (y la marca de copyleft si
  la hay); abajo, los datos. {{PENDIENTE_ASESOR: ¿quitar las líneas `#` exime de citar las fuentes? Hipótesis: no, la obligación de citar no depende de que la cabecera siga en el fichero.}}
- **GeoJSON**: la sección `metadata` lleva `creditos`, nivel y fecha de exportación.
- **PNG**: los créditos están grabados en la banda de abajo. **No la recortes.**

## Cabecera propuesta (generada desde la BD)

Hoy los ficheros llevan solo las líneas de crédito. Esta es la cabecera propuesta,
que se compone con los datos de cada fuente y con la regla de arriba:

```text
# {{NOMBRE_PRODUCTO}} · exportado el {{FECHA_EXPORTACION}} · vista: {{ETIQUETA_VISTA}}
# Fuentes y licencias:
#   - {{ATRIBUCION_DE_LA_FUENTE}} · {{LICENCIA_LITERAL}} · {{ENLACE_A_LA_LICENCIA}}
#     (una línea por fuente, desde raw_sources + raw_license_evidence)
# Datos tratados por {{NOMBRE_PRODUCTO}}: {{RESUMEN_DEL_TRATAMIENTO}}   <- si hay sumas, repartos o fórmulas
# Última actualización de la fuente: {{FECHA_ORIGEN}}                    <- cuando la fuente la declara
# Este fichero se entrega bajo: {{LICENCIA_RESULTANTE}}
# Más información: {{URL_LICENCIAS_Y_CREDITOS}}
```

`{{LICENCIA_RESULTANTE}}` sale de la tabla de arriba: la más restrictiva entre los flags de las fuentes
involucradas, combinados con la misma lógica que ya usa la app (permitido solo si lo permiten
todas; copyleft si lo es cualquiera; tan confirmada como la menos confirmada).

## Lo que NO es esta página

No es asesoramiento. Cada fuente manda sobre lo suyo. Si vas a publicar, vender o redistribuir
lo que exportes, repasa la licencia de cada fuente y, ante la duda, consúltala con un
profesional.
