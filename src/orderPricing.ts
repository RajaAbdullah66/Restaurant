export function calculateOrderTotal(subtotal: number, discount: number, taxRate: number) {
  const safeSubtotal = Math.max(0, Number.isFinite(subtotal) ? subtotal : 0)
  const safeDiscount = Math.min(safeSubtotal, Math.max(0, Number.isFinite(discount) ? discount : 0))
  const safeTaxRate = Math.min(100, Math.max(0, Number.isFinite(taxRate) ? taxRate : 0))
  const discountedSubtotal = safeSubtotal - safeDiscount
  return discountedSubtotal + Math.round(discountedSubtotal * safeTaxRate / 100)
}

export function calculateDiscountForCustomerTotal(subtotal: number, taxRate: number, customerTotal: number) {
  const safeSubtotal = Math.max(0, Number.isFinite(subtotal) ? subtotal : 0)
  const safeCustomerTotal = Math.max(0, Number.isFinite(customerTotal) ? customerTotal : 0)
  if (!safeSubtotal || safeCustomerTotal >= calculateOrderTotal(safeSubtotal, 0, taxRate)) return 0
  if (safeCustomerTotal <= 0) return safeSubtotal

  let low = 0
  let high = safeSubtotal
  for (let iteration = 0; iteration < 48; iteration += 1) {
    const midpoint = (low + high) / 2
    if (calculateOrderTotal(safeSubtotal, midpoint, taxRate) > safeCustomerTotal) {
      low = midpoint
    } else {
      high = midpoint
    }
  }

  const candidates = [low, high].map((value) => Math.round(value * 100) / 100)
  return candidates.reduce((best, candidate) =>
    Math.abs(calculateOrderTotal(safeSubtotal, candidate, taxRate) - safeCustomerTotal) <
    Math.abs(calculateOrderTotal(safeSubtotal, best, taxRate) - safeCustomerTotal)
      ? candidate
      : best,
  )
}
