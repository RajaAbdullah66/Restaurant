export const orderQuantityStep = 0.125

export function getMenuOrderQuantityStep(item: { name: string; category: string }) {
  if (item.category.toLocaleLowerCase().includes('mundi kabab')) return 0.125
  if (/\(half\)/i.test(item.name)) return 0.5
  return 1
}

export function roundOrderQuantity(value: number) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000
}

export function stepOrderQuantity(quantity: number, direction: -1 | 1, step = orderQuantityStep) {
  return Math.max(0, roundOrderQuantity(quantity + direction * step))
}

export function formatOrderQuantity(value: number) {
  return new Intl.NumberFormat('en-PK', {
    maximumFractionDigits: 3,
  }).format(roundOrderQuantity(value))
}
