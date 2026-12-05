import type { Order } from './data'

function getTicketLineId(item: Order['items'][number]) {
  return item.lineId ?? item.menuItemId
}

function getContentsFingerprint(item: Order['items'][number]) {
  return JSON.stringify(item.platterContents ?? [])
}

export function getKitchenTicketUpdate(previous: Order | undefined, current: Order): Order | null {
  const sentItems = previous?.kitchenSentItems ?? previous?.items.map((item) => ({
    lineId: getTicketLineId(item),
    quantity: item.quantity,
    contents: getContentsFingerprint(item),
  })) ?? []
  const sentByLine = new Map(sentItems.map((item) => [item.lineId, item]))
  const addedItems = current.items.flatMap((item) => {
    const sent = sentByLine.get(getTicketLineId(item))
    const contents = getContentsFingerprint(item)
    if (sent && sent.contents !== contents) return [item]
    const quantity = item.quantity - (sent?.quantity ?? 0)
    return quantity > 0 ? [{ ...item, quantity }] : []
  })

  if (!addedItems.length) return null
  return { ...current, items: addedItems, kitchenUpdate: Boolean(previous) }
}

export function getKitchenSentItems(order: Order) {
  return order.items.map((item) => ({
    lineId: getTicketLineId(item),
    quantity: item.quantity,
    contents: getContentsFingerprint(item),
  }))
}
