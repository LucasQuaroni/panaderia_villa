/**
 * Tests de precios: todo precio y todo renglón se redondea hacia arriba a $100.
 *
 * Correr con:  npm run test:precios
 *
 * Caso real: si por el aumento de la harina un producto pasa a $1.350, el
 * mostrador tiene que mostrar y cobrar $1.400.
 */

import { lineSubtotal, markupForPrice, priceFromMarkup, roundUpTo100 } from '../lib/money.ts'

let pass = 0
let fail = 0

function t(nombre: string, obtuvo: unknown, esperado: unknown) {
  const g = JSON.stringify(obtuvo)
  const e = JSON.stringify(esperado)
  if (g === e) {
    pass++
    console.log('  ok   ' + nombre)
  } else {
    fail++
    console.log(`  FALLA ${nombre}\n        esperado ${e}\n        obtuvo   ${g}`)
  }
}

console.log('Redondeo hacia arriba a $100')
t('$1.350 → $1.400', roundUpTo100(1350), 1400)
t('$1.301 → $1.400', roundUpTo100(1301), 1400)
t('$1.400 queda en $1.400', roundUpTo100(1400), 1400)
t('$1.400,004 no salta a $1.500', roundUpTo100(1400.004), 1400)
t('valores inválidos dan 0', [roundUpTo100(-5), roundUpTo100(Number.NaN), roundUpTo100(0)], [0, 0, 0])

console.log('Precio por margen')
t('300% sobre $337,50 da $1.400', priceFromMarkup(337.5, 300), 1400)
t('300% sobre $50 da $200 justo', priceFromMarkup(50, 300), 200)
t('300% sobre $55 da $300', priceFromMarkup(55, 300), 300)
t('margen 0 redondea el costo', priceFromMarkup(120, 0), 200)
t('sin costo no hay precio', priceFromMarkup(0, 300), 0)

console.log('Margen para llegar a un precio')
for (const [cost, target, price] of [[88.87, 400, 400], [337.5, 1350, 1400], [123.45, 500, 500], [731.2, 2700, 2700], [3.33, 100, 100], [15999.99, 48000, 48000]]) {
  const markup = markupForPrice(cost, target)
  t(`costo $${cost} → pide $${target}, queda $${price}`, markup !== null && priceFromMarkup(cost, markup), price)
}
t('sin costo no hay margen', markupForPrice(0, 400), null)
t('sin precio no hay margen', markupForPrice(88.87, 0), null)
t('precio menor al costo da margen negativo', (markupForPrice(100, 80) ?? 0) < 0, true)

console.log('Importe por renglón')
t('1 unidad de $1.400 cobra $1.400', lineSubtotal(1, 1400), 1400)
t('3 unidades de $700 cobran $2.100', lineSubtotal(3, 700), 2100)
t('media unidad de $700 cobra $400', lineSubtotal(0.5, 700), 400)
t('0,437 kg a $3.300 cobra $1.500', lineSubtotal(0.437, 3300), 1500)
t('1 kg justo de $3.300 cobra $3.300', lineSubtotal(1, 3300), 3300)
t('cantidad 0 cobra 0', lineSubtotal(0, 700), 0)

console.log(`\n${pass} ok, ${fail} con falla`)
if (fail > 0) process.exit(1)
