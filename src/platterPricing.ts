export type PlatterPriceComponent = {
  quantity: number
  includedQuantity: number | null
  baseUnitPrice: number
  unitPrice: number
}

export function getPlatterComponentSurcharge(component: PlatterPriceComponent) {
  const quantity = Math.max(0, component.quantity)
  const upgradePerIncludedItem = Math.max(0, component.unitPrice - component.baseUnitPrice)
  if (component.includedQuantity === null) {
    return upgradePerIncludedItem * quantity
  }

  const included = Math.min(quantity, Math.max(0, component.includedQuantity))
  const extra = Math.max(0, quantity - included)
  return upgradePerIncludedItem * included + component.unitPrice * extra
}

export function getPlatterSurcharge(contents: PlatterPriceComponent[] = []) {
  return contents.reduce((total, component) => total + getPlatterComponentSurcharge(component), 0)
}
