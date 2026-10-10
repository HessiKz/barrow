export type OrderStatus =
  | 'placed'
  | 'matched'
  | 'picked_up'
  | 'weight_dispute_pending'
  | 'in_transit'
  | 'delivered'
  | 'paid'
  | 'closed'
  | 'cancelled';

const validTransitions: Record<OrderStatus, OrderStatus[]> = {
  placed: ['matched', 'cancelled'],
  matched: ['picked_up', 'weight_dispute_pending', 'cancelled'],
  picked_up: ['weight_dispute_pending', 'in_transit', 'cancelled'],
  weight_dispute_pending: ['in_transit', 'cancelled'],
  in_transit: ['delivered', 'weight_dispute_pending', 'cancelled'],
  delivered: ['paid', 'closed'],
  paid: ['closed'],
  closed: [],
  cancelled: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return validTransitions[from]?.includes(to) ?? false;
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`Invalid transition: ${from} → ${to}`);
  }
}
