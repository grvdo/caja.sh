# caja.sh

Un libro contable local para negocios pequeños que venden por varios canales. Registra ventas, compras y gastos como asientos de partida doble, y muestra caja, inventario y margen desde el mismo lugar.

Lo armé para no repartir esas cuentas entre hojas y aplicaciones distintas. Los datos se quedan en el navegador y puedes sacar un respaldo cifrado cuando lo necesites.

## Cómo funciona

La interfaz usa React y TypeScript. El núcleo contable no depende de React: guarda importes como centavos enteros, valida que cada asiento cuadre y calcula el inventario por costo promedio ponderado a partir de sus movimientos. Dexie persiste los datos en IndexedDB. Los respaldos usan PBKDF2 y AES-GCM.

No hay servidor ni sincronización entre dispositivos; tampoco se necesita cuenta o configuración externa. La contraseña del respaldo no se guarda en la aplicación.

## Requisitos e instalación

Necesitas Node.js 18 o posterior y npm.

```sh
git clone https://github.com/grvdo/caja.sh.git
cd caja.sh
npm ci
npm run dev
```

Vite imprime la dirección local al arrancar; ábrela en un navegador moderno. Para generar y probar el build de producción: `npm run build` y luego `npm run preview`.

No se requiere `.env`: caja.sh no depende de servicios externos.

## Uso

Al entrar puedes cargar datos de ejemplo desde **Respaldos y ajustes** para recorrer el panel y los reportes. Para empezar con tus propios datos, crea un producto, registra una compra y añade ventas por canal. Los atajos `v`, `c`, `p` y `r` abren ventas, compras, pauta y reportes.

En **Respaldos y ajustes** puedes exportar una copia cifrada o descargar datos CSV.

```sh
npm test
npm run typecheck
npm run build
```

## Estructura

```text
src/
  core/       reglas contables, dinero, inventario y respaldos
  db/         IndexedDB y repositorio
  state/      estado de la aplicación
  ui/         componentes y vistas
  lib/        utilidades de interfaz
tests/        pruebas contables y de persistencia
```

## Licencia

MIT; ver [`LICENSE`](LICENSE).
