/**
 * Regla de precios de la panadería: todo precio de venta y todo renglón de una
 * venta se redondea hacia arriba al múltiplo de $100 más próximo ($1.350 → $1.400).
 */
export function roundUpTo100(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  const valueInCents = Math.round(value * 100) / 100
  return Math.ceil(valueInCents / 100) * 100
}

/** Precio de venta según la receta: costo por unidad + margen, redondeado hacia arriba a $100. */
export function priceFromMarkup(perUnit: number, markupPct: number): number {
  return roundUpTo100(perUnit * (1 + markupPct / 100))
}

/**
 * Margen (con hasta dos decimales, como lo guarda la base) que lleva el costo
 * por unidad a un precio deseado, ya redondeado a $100. Prueba los centésimos
 * vecinos para no pasarse al siguiente múltiplo. Devuelve null si falta el
 * costo o el precio.
 */
export function markupForPrice(perUnit: number, target: number): number | null {
  if (!(perUnit > 0) || !(target > 0)) return null
  const base = Math.round((target / perUnit - 1) * 10000) / 100
  const wanted = roundUpTo100(target)
  for (const step of [0, 0.01, -0.01, 0.02, -0.02, 0.03, -0.03]) {
    const markup = Math.round((base + step) * 100) / 100
    if (priceFromMarkup(perUnit, markup) === wanted) return markup
  }
  return base
}

/** Importe de un renglón de venta (por kilo, unidad o presentación), redondeado hacia arriba a $100. */
export function lineSubtotal(quantity: number, unitPrice: number): number {
  return roundUpTo100(quantity * unitPrice)
}
