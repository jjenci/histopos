# Histopos: instrucciones para asistentes de código

Punto de entrada: [`docs/guia.md`](docs/guia.md). El esquema de la BD es de `jjenci/histopos-ingest`.

## Regla de equipo: nada nuevo a medida

> **Nada nuevo a medida.** Si un dato, un nivel, un país, una fuente o un dominio necesita algo especial, se generaliza el núcleo o se registra en un módulo de dominio. Si no cabe en ninguna de las dos, no entra.

Antes de tocar código lee [`docs/nucleo.md`](docs/nucleo.md): vocabulario y contrato del núcleo. Los casos a medida que ya existen están en [`docs/generalizacion-inventario.md`](docs/generalizacion-inventario.md) y el plan para quitarlos en [`docs/generalizacion.md`](docs/generalizacion.md) § 6. Un literal de indicador, nivel, país, fuente o dominio fuera de un módulo de dominio es un caso a medida nuevo.

Lo vigilan las reglas `nucleo/*` del lint y la lista `web/trinquete/a-medida.json`, que solo encoge: si quitas casos, `node scripts/nucleo/trinquete.mjs --bajar` (desde `web/`) y sube el JSON; si mueves un fichero de la lista, `--renombrar <viejo> <nuevo>`; `--medir` da los totales ([`docs/nucleo.md`](docs/nucleo.md) § 9).
